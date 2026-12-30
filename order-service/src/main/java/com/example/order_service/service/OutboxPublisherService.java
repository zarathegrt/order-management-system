package com.example.order_service.service;

import com.example.order_service.Order;
import com.example.order_service.OrderProducer;
import com.example.order_service.entity.OrderOutbox;
import com.example.order_service.entity.OrderStatus;
import com.example.order_service.entity.OutboxStatus;
import com.example.order_service.entity.Product;
import com.example.order_service.entity.StockAdjustment;
import com.example.order_service.entity.StockAdjustmentType;
import com.example.order_service.repository.OrderOutboxRepository;
import com.example.order_service.repository.OrderRepository;
import com.example.order_service.repository.ProductRepository;
import com.example.order_service.repository.StockAdjustmentRepository;
import org.apache.kafka.clients.producer.RecordMetadata;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.PageRequest;
import org.springframework.kafka.support.SendResult;
import org.springframework.scheduling.annotation.Async;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Reliably dispatches transactional outbox records to Apache Kafka in configurable batches,
 * with exponential backoff retries and failure tracking.
 */
@Service
public class OutboxPublisherService {

    private final OrderOutboxRepository outboxRepository;
    private final OrderRepository orderRepository;
    private final ProductRepository productRepository;
    private final StockAdjustmentRepository stockAdjustmentRepository;
    private final OrderProducer orderProducer;
    private final TransactionTemplate transactionTemplate;
    private final int batchSize;
    private final AtomicBoolean dispatching = new AtomicBoolean(false);

    public OutboxPublisherService(
            OrderOutboxRepository outboxRepository,
            OrderRepository orderRepository,
            ProductRepository productRepository,
            StockAdjustmentRepository stockAdjustmentRepository,
            OrderProducer orderProducer,
            TransactionTemplate transactionTemplate,
            @Value("${app.outbox.batch-size:100}") int batchSize) {
        this.outboxRepository = outboxRepository;
        this.orderRepository = orderRepository;
        this.productRepository = productRepository;
        this.stockAdjustmentRepository = stockAdjustmentRepository;
        this.orderProducer = orderProducer;
        this.transactionTemplate = transactionTemplate;
        this.batchSize = Math.max(10, batchSize);
    }

    @Async("outboxExecutor")
    public void triggerAsyncDispatch() {
        dispatchPendingEvents();
    }

    @Scheduled(fixedDelayString = "${app.outbox.poll-interval-ms:2000}")
    public void scheduledDispatch() {
        dispatchPendingEvents();
    }

    public void dispatchPendingEvents() {
        if (!dispatching.compareAndSet(false, true)) {
            return;
        }
        try {
            while (true) {
                List<OrderOutbox> batch = outboxRepository
                        .findByStatusAndNextRetryAtLessThanEqualOrderByCreatedAtAscIdAsc(
                                OutboxStatus.PENDING,
                                Instant.now(),
                                PageRequest.of(0, batchSize)
                        );
                if (batch.isEmpty()) {
                    break;
                }

                List<PendingSend> pendingSends = new ArrayList<>(batch.size());
                for (OrderOutbox entry : batch) {
                    CompletableFuture<SendResult<String, String>> future =
                            orderProducer.sendRawPayload(entry.getTopic(), entry.getMessageKey(), entry.getPayloadJson());
                    pendingSends.add(new PendingSend(entry, future));
                }

                for (PendingSend send : pendingSends) {
                    handleSendOutcome(send.outbox(), send.future());
                }

                if (batch.size() < batchSize) {
                    break;
                }
            }
        } finally {
            dispatching.set(false);
        }
    }

    private void handleSendOutcome(OrderOutbox outbox, CompletableFuture<SendResult<String, String>> future) {
        try {
            SendResult<String, String> result = future.get(6, TimeUnit.SECONDS);
            RecordMetadata meta = result.getRecordMetadata();

            transactionTemplate.executeWithoutResult(status -> {
                OrderOutbox freshOutbox = outboxRepository.findById(outbox.getId()).orElse(null);
                if (freshOutbox != null && freshOutbox.getStatus() == OutboxStatus.PENDING) {
                    freshOutbox.setStatus(OutboxStatus.PUBLISHED);
                    freshOutbox.setPublishedAt(Instant.now());
                    freshOutbox.setLastError(null);
                    outboxRepository.save(freshOutbox);
                }

                Order order = orderRepository.findById(outbox.getOrderId()).orElse(null);
                if (order != null) {
                    order.setKafkaTopic(meta.topic());
                    order.setKafkaPartition(meta.partition());
                    order.setKafkaOffset(meta.offset());
                    order.setKafkaError(null);
                    if (order.getStatus() == OrderStatus.PENDING) {
                        order.setStatus(OrderStatus.PUBLISHED);
                    }
                    orderRepository.save(order);
                }
            });
        } catch (Exception ex) {
            if (ex instanceof InterruptedException) {
                Thread.currentThread().interrupt();
            }
            String errMsg = ex.getCause() != null && ex.getCause().getMessage() != null
                    ? ex.getCause().getMessage()
                    : (ex.getMessage() != null ? ex.getMessage() : "Kafka delivery failed.");

            transactionTemplate.executeWithoutResult(status -> {
                OrderOutbox freshOutbox = outboxRepository.findById(outbox.getId()).orElse(null);
                if (freshOutbox == null || freshOutbox.getStatus() != OutboxStatus.PENDING) {
                    return;
                }

                int nextRetries = freshOutbox.getRetryCount() + 1;
                freshOutbox.setRetryCount(nextRetries);
                freshOutbox.setLastError(truncate(errMsg, 950));

                if (nextRetries >= freshOutbox.getMaxRetries()) {
                    freshOutbox.setStatus(OutboxStatus.FAILED);
                    Order order = orderRepository.findById(freshOutbox.getOrderId()).orElse(null);
                    if (order != null && order.getStatus() == OrderStatus.PENDING) {
                        order.setStatus(OrderStatus.FAILED);
                        order.setKafkaError(truncate(errMsg, 950));
                        if (!order.isStockRestored() && order.getProductRef() != null) {
                            Product prod = productRepository.findByIdForUpdate(order.getProductRef().getId()).orElse(null);
                            if (prod != null) {
                                int prev = prod.getStockQuantity();
                                int next = prev + order.getQuantity();
                                prod.setStockQuantity(next);
                                productRepository.save(prod);

                                StockAdjustment adj = new StockAdjustment();
                                adj.setProduct(prod);
                                adj.setOrder(order);
                                adj.setAdjustmentType(StockAdjustmentType.ORDER_RESTORATION);
                                adj.setQuantityDelta(order.getQuantity());
                                adj.setPreviousStock(prev);
                                adj.setNewStock(next);
                                adj.setReason("Automatic restoration after permanent Kafka outbox failure");
                                stockAdjustmentRepository.save(adj);

                                order.setStockRestored(true);
                            }
                        }
                        orderRepository.save(order);
                    }
                } else {
                    long backoffSeconds = Math.min(60L, (long) Math.pow(2, nextRetries));
                    freshOutbox.setNextRetryAt(Instant.now().plusSeconds(backoffSeconds));
                }
                outboxRepository.save(freshOutbox);
            });
        }
    }

    private String truncate(String value, int maxLen) {
        if (value == null) return "";
        return value.length() <= maxLen ? value : value.substring(0, maxLen);
    }

    private record PendingSend(OrderOutbox outbox, CompletableFuture<SendResult<String, String>> future) {
    }
}
