package com.example.order_service.service;

import com.example.order_service.Order;
import com.example.order_service.OrderProducer;
import com.example.order_service.dto.CreateOrderRequest;
import com.example.order_service.dto.OrderResponse;
import com.example.order_service.entity.OrderStatus;
import com.example.order_service.entity.User;
import com.example.order_service.repository.OrderRepository;
import com.example.order_service.repository.UserRepository;
import org.apache.kafka.clients.producer.RecordMetadata;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.kafka.support.SendResult;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.List;
import java.util.Optional;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;

/**
 * Manages permanent order persistence in PostgreSQL/H2 and coordinates
 * confirmed Apache Kafka event publishing outside long-running DB transactions.
 */
@Service
public class OrderService {

    private static final long KAFKA_CONFIRM_TIMEOUT_SECONDS = 6L;

    private final OrderRepository orderRepository;
    private final UserRepository userRepository;
    private final OrderProducer orderProducer;
    private final TransactionTemplate transactionTemplate;

    public OrderService(
            OrderRepository orderRepository,
            UserRepository userRepository,
            OrderProducer orderProducer,
            TransactionTemplate transactionTemplate) {
        this.orderRepository = orderRepository;
        this.userRepository = userRepository;
        this.orderProducer = orderProducer;
        this.transactionTemplate = transactionTemplate;
    }

    @Transactional(readOnly = true)
    public List<OrderResponse> getOrdersForProducer(Long producerId) {
        return orderRepository.findByProducerIdOrderByCreatedAtDescIdDesc(producerId)
                .stream()
                .map(OrderResponse::from)
                .toList();
    }

    public OrderCreationResult createOrder(
            CreateOrderRequest request,
            Long producerId,
            String headerIdempotencyKey) {

        String product = request.getProduct() == null ? "" : request.getProduct().trim();
        if (product.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Product name is required.");
        }
        if (request.getQuantity() == null || request.getQuantity() < 1) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Quantity must be at least 1.");
        }

        String idempotencyKey = resolveIdempotencyKey(request.getIdempotencyKey(), headerIdempotencyKey);

        // Step 1: Persist order as PENDING inside a short DB transaction (idempotent on key).
        PendingOrderResult pending = persistPendingOrder(product, request.getQuantity(), producerId, idempotencyKey);
        if (pending.duplicate()) {
            return new OrderCreationResult(pending.response(), true);
        }

        // Step 2: Publish to Kafka OUTSIDE the DB transaction and wait for broker acknowledgment.
        try {
            SendResult<String, String> sendResult = orderProducer.sendOrderEvent(
                    pending.orderId(),
                    pending.product(),
                    pending.quantity(),
                    pending.producerId(),
                    pending.producerUsername(),
                    pending.producerName(),
                    pending.createdAt()
            ).get(KAFKA_CONFIRM_TIMEOUT_SECONDS, TimeUnit.SECONDS);

            RecordMetadata meta = sendResult.getRecordMetadata();
            OrderResponse published = markPublished(
                    pending.orderId(),
                    meta.topic(),
                    meta.partition(),
                    meta.offset()
            );
            return new OrderCreationResult(published, false);
        } catch (TimeoutException ex) {
            OrderResponse failed = markFailed(
                    pending.orderId(),
                    "Kafka broker did not confirm delivery within " + KAFKA_CONFIRM_TIMEOUT_SECONDS + " seconds."
            );
            return new OrderCreationResult(failed, false);
        } catch (InterruptedException ex) {
            Thread.currentThread().interrupt();
            OrderResponse failed = markFailed(pending.orderId(), "Kafka publish was interrupted before confirmation.");
            return new OrderCreationResult(failed, false);
        } catch (ExecutionException ex) {
            Throwable cause = ex.getCause() != null ? ex.getCause() : ex;
            String message = cause.getMessage() != null ? cause.getMessage() : "Kafka broker rejected the order event.";
            OrderResponse failed = markFailed(pending.orderId(), message);
            return new OrderCreationResult(failed, false);
        } catch (Exception ex) {
            String message = ex.getMessage() != null ? ex.getMessage() : "Unexpected error publishing order to Kafka.";
            OrderResponse failed = markFailed(pending.orderId(), message);
            return new OrderCreationResult(failed, false);
        }
    }

    private PendingOrderResult persistPendingOrder(
            String product,
            int quantity,
            Long producerId,
            String idempotencyKey) {
        try {
            return transactionTemplate.execute(status -> {
                if (idempotencyKey != null) {
                    Optional<Order> existing = orderRepository.findByIdempotencyKey(idempotencyKey);
                    if (existing.isPresent()) {
                        Order found = existing.get();
                        if (!found.getProducer().getId().equals(producerId)) {
                            throw new ResponseStatusException(
                                    HttpStatus.CONFLICT,
                                    "This idempotency key has already been used by another account."
                            );
                        }
                        return PendingOrderResult.duplicateOf(OrderResponse.from(found));
                    }
                }

                User producer = userRepository.findById(producerId)
                        .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Producer account not found."));

                Order order = new Order(product, quantity, producer);
                order.setIdempotencyKey(idempotencyKey);
                order.setStatus(OrderStatus.PENDING);

                Order saved = orderRepository.saveAndFlush(order);
                return new PendingOrderResult(
                        false,
                        saved.getId(),
                        saved.getProduct(),
                        saved.getQuantity(),
                        producer.getId(),
                        producer.getUsername(),
                        producer.getName(),
                        saved.getCreatedAt(),
                        OrderResponse.from(saved)
                );
            });
        } catch (DataIntegrityViolationException ex) {
            // Concurrent duplicate submit hit uk_orders_idempotency_key: return existing record cleanly
            if (idempotencyKey != null) {
                Order existing = transactionTemplate.execute(status ->
                        orderRepository.findByIdempotencyKey(idempotencyKey).orElse(null)
                );
                if (existing != null && existing.getProducer().getId().equals(producerId)) {
                    return PendingOrderResult.duplicateOf(
                            transactionTemplate.execute(status -> OrderResponse.from(
                                    orderRepository.findById(existing.getId()).orElse(existing)
                            ))
                    );
                }
            }
            throw ex;
        }
    }

    private OrderResponse markPublished(Long orderId, String topic, int partition, long offset) {
        return transactionTemplate.execute(status -> {
            Order order = orderRepository.findById(orderId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found."));
            order.setStatus(OrderStatus.PUBLISHED);
            order.setKafkaTopic(topic);
            order.setKafkaPartition(partition);
            order.setKafkaOffset(offset);
            order.setKafkaError(null);
            return OrderResponse.from(orderRepository.saveAndFlush(order));
        });
    }

    private OrderResponse markFailed(Long orderId, String errorMessage) {
        return transactionTemplate.execute(status -> {
            Order order = orderRepository.findById(orderId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found."));
            order.setStatus(OrderStatus.FAILED);
            order.setKafkaError(truncate(errorMessage, 950));
            return OrderResponse.from(orderRepository.saveAndFlush(order));
        });
    }

    @Transactional
    public void deleteOrderForProducer(Long orderId, Long producerId) {
        Optional<Order> owned = orderRepository.findByIdAndProducerId(orderId, producerId);
        if (owned.isPresent()) {
            orderRepository.delete(owned.get());
            return;
        }

        if (orderRepository.existsById(orderId)) {
            throw new ResponseStatusException(
                    HttpStatus.FORBIDDEN,
                    "You do not have permission to delete another producer's order."
            );
        }

        throw new ResponseStatusException(
                HttpStatus.NOT_FOUND,
                "Order not found with ID " + orderId + "."
        );
    }

    private String resolveIdempotencyKey(String bodyKey, String headerKey) {
        String candidate = (headerKey != null && !headerKey.isBlank()) ? headerKey : bodyKey;
        if (candidate == null || candidate.isBlank()) {
            return null;
        }
        String trimmed = candidate.trim();
        return trimmed.length() <= 100 ? trimmed : trimmed.substring(0, 100);
    }

    private String truncate(String value, int maxLen) {
        if (value == null) return "";
        return value.length() <= maxLen ? value : value.substring(0, maxLen);
    }

    public record OrderCreationResult(OrderResponse order, boolean duplicate) {
    }

    private record PendingOrderResult(
            boolean duplicate,
            Long orderId,
            String product,
            int quantity,
            Long producerId,
            String producerUsername,
            String producerName,
            Instant createdAt,
            OrderResponse response
    ) {
        static PendingOrderResult duplicateOf(OrderResponse existing) {
            return new PendingOrderResult(
                    true,
                    existing.id(),
                    existing.product(),
                    existing.quantity(),
                    existing.producerId(),
                    existing.producerUsername(),
                    existing.producerName(),
                    existing.createdAt(),
                    existing
            );
        }
    }
}
