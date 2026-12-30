package com.example.order_service.service;

import com.example.order_service.Order;
import com.example.order_service.OrderProducer;
import com.example.order_service.dto.BulkOrderRequest;
import com.example.order_service.dto.BulkOrderResponse;
import com.example.order_service.dto.CreateOrderRequest;
import com.example.order_service.dto.OrderResponse;
import com.example.order_service.entity.OrderOutbox;
import com.example.order_service.entity.OrderStatus;
import com.example.order_service.entity.OutboxStatus;
import com.example.order_service.entity.Product;
import com.example.order_service.entity.StockAdjustment;
import com.example.order_service.entity.StockAdjustmentType;
import com.example.order_service.entity.User;
import com.example.order_service.repository.OrderOutboxRepository;
import com.example.order_service.repository.OrderRepository;
import com.example.order_service.repository.ProductRepository;
import com.example.order_service.repository.StockAdjustmentRepository;
import com.example.order_service.repository.UserRepository;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Sort;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.support.TransactionTemplate;
import org.springframework.web.server.ResponseStatusException;

import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;

/**
 * Manages permanent order persistence, concurrency-safe inventory stock deduction/restoration,
 * and transactional outbox creation for single and bulk order submissions.
 */
@Service
public class OrderService {

    private static final int MAX_QUANTITY = 100_000;

    private final OrderRepository orderRepository;
    private final OrderOutboxRepository outboxRepository;
    private final ProductRepository productRepository;
    private final StockAdjustmentRepository stockAdjustmentRepository;
    private final UserRepository userRepository;
    private final OrderProducer orderProducer;
    private final OutboxPublisherService outboxPublisherService;
    private final TransactionTemplate transactionTemplate;
    private final int bulkMaxSize;

    public OrderService(
            OrderRepository orderRepository,
            OrderOutboxRepository outboxRepository,
            ProductRepository productRepository,
            StockAdjustmentRepository stockAdjustmentRepository,
            UserRepository userRepository,
            OrderProducer orderProducer,
            OutboxPublisherService outboxPublisherService,
            TransactionTemplate transactionTemplate,
            @Value("${app.orders.bulk-max-size:2000}") int bulkMaxSize) {
        this.orderRepository = orderRepository;
        this.outboxRepository = outboxRepository;
        this.productRepository = productRepository;
        this.stockAdjustmentRepository = stockAdjustmentRepository;
        this.userRepository = userRepository;
        this.orderProducer = orderProducer;
        this.outboxPublisherService = outboxPublisherService;
        this.transactionTemplate = transactionTemplate;
        this.bulkMaxSize = Math.max(100, bulkMaxSize);
    }

    @Transactional(readOnly = true)
    public List<OrderResponse> getOrdersForProducer(Long producerId) {
        return orderRepository.findByProducerIdOrderByCreatedAtDescIdDesc(producerId)
                .stream()
                .map(OrderResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getPagedOrdersForProducer(
            Long producerId,
            int page,
            int size,
            OrderStatus statusFilter,
            String search) {

        int safePage = Math.max(0, page);
        int safeSize = Math.min(Math.max(1, size), 100);
        PageRequest pageable = PageRequest.of(
                safePage,
                safeSize,
                Sort.by(Sort.Direction.DESC, "createdAt").and(Sort.by(Sort.Direction.DESC, "id"))
        );

        String trimmedSearch = search == null ? "" : search.trim();
        Page<Order> result = orderRepository.searchProducerOrders(producerId, statusFilter, trimmedSearch, pageable);

        Map<String, Object> body = new LinkedHashMap<>();
        body.put("content", result.getContent().stream().map(OrderResponse::from).toList());
        body.put("page", result.getNumber());
        body.put("size", result.getSize());
        body.put("totalElements", result.getTotalElements());
        body.put("totalPages", result.getTotalPages());
        body.put("hasNext", result.hasNext());
        body.put("hasPrevious", result.hasPrevious());
        return body;
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getProducerStats(Long producerId) {
        Map<String, Object> stats = new LinkedHashMap<>();
        stats.put("totalOrders", orderRepository.countByProducerId(producerId));
        stats.put("totalUnits", orderRepository.sumQuantityByProducerId(producerId));
        stats.put("pending", orderRepository.countByProducerIdAndStatus(producerId, OrderStatus.PENDING));
        stats.put("published", orderRepository.countByProducerIdAndStatus(producerId, OrderStatus.PUBLISHED));
        stats.put("processing", orderRepository.countByProducerIdAndStatus(producerId, OrderStatus.PROCESSING));
        stats.put("completed", orderRepository.countByProducerIdAndStatus(producerId, OrderStatus.COMPLETED));
        stats.put("failed", orderRepository.countByProducerIdAndStatus(producerId, OrderStatus.FAILED));
        stats.put("cancelled", orderRepository.countByProducerIdAndStatus(producerId, OrderStatus.CANCELLED));
        return stats;
    }

    public OrderCreationResult createOrder(
            CreateOrderRequest request,
            Long producerId,
            String headerIdempotencyKey) {

        if (request == null) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Order request is required.");
        }
        String productName = request.getProduct() == null ? "" : request.getProduct().trim();
        if (request.getProductId() == null && productName.isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "Please select a product from the catalogue.");
        }
        if (request.getQuantity() == null || request.getQuantity() < 1 || request.getQuantity() > MAX_QUANTITY) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Quantity must be between 1 and " + MAX_QUANTITY + "."
            );
        }

        String idempotencyKey = resolveIdempotencyKey(request.getIdempotencyKey(), headerIdempotencyKey);
        if (idempotencyKey == null) {
            idempotencyKey = "ord-" + UUID.randomUUID();
        }

        OrderCreationResult result = persistSingleOrderWithStockAndOutbox(
                request.getProductId(),
                productName,
                request.getQuantity(),
                producerId,
                idempotencyKey
        );

        if (!result.duplicate()) {
            outboxPublisherService.triggerAsyncDispatch();
        }
        return result;
    }

    /**
     * Validates each item in a bulk request against the product catalogue with pessimistic locking,
     * deducts stock only for accepted orders, and persists orders + outbox + stock adjustments atomically.
     */
    public BulkOrderResponse createBulkOrders(BulkOrderRequest request, Long producerId) {
        if (request == null || request.getOrders() == null || request.getOrders().isEmpty()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "At least one order is required.");
        }
        if (request.getOrders().size() > bulkMaxSize) {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Bulk submission exceeds maximum batch size of " + bulkMaxSize + " orders."
            );
        }

        List<BulkOrderRequest.BulkOrderItem> items = request.getOrders();
        List<BulkOrderResponse.RejectedOrder> rejected = new ArrayList<>();
        List<ValidatedItem> validCandidates = new ArrayList<>();
        Set<String> seenKeysInBatch = new HashSet<>();
        List<String> keysToCheck = new ArrayList<>();
        Set<Long> requestedProductIds = new TreeSet<>();
        Set<String> requestedLowerNames = new TreeSet<>();

        for (int i = 0; i < items.size(); i++) {
            BulkOrderRequest.BulkOrderItem item = items.get(i);
            if (item == null) {
                rejected.add(new BulkOrderResponse.RejectedOrder(i, null, null, "Order entry is null."));
                continue;
            }
            Long prodId = item.getProductId();
            String product = item.getProduct() == null ? "" : item.getProduct().trim();
            Integer qty = item.getQuantity();

            if (prodId == null && product.isEmpty()) {
                rejected.add(new BulkOrderResponse.RejectedOrder(i, item.getProduct(), qty, "Product ID or product name is required."));
                continue;
            }
            if (product.length() > 200) {
                rejected.add(new BulkOrderResponse.RejectedOrder(i, product.substring(0, 40) + "...", qty, "Product name exceeds 200 characters."));
                continue;
            }
            if (qty == null || qty < 1 || qty > MAX_QUANTITY) {
                rejected.add(new BulkOrderResponse.RejectedOrder(i, product, qty, "Quantity must be between 1 and " + MAX_QUANTITY + "."));
                continue;
            }

            String key = resolveIdempotencyKey(item.getIdempotencyKey(), null);
            if (key == null) {
                key = "bulk-" + UUID.randomUUID();
            } else if (!seenKeysInBatch.add(key)) {
                rejected.add(new BulkOrderResponse.RejectedOrder(i, product, qty, "Duplicate idempotency key within the same batch."));
                continue;
            }

            if (prodId != null) {
                requestedProductIds.add(prodId);
            } else {
                requestedLowerNames.add(product.toLowerCase(Locale.ROOT));
            }
            keysToCheck.add(key);
            validCandidates.add(new ValidatedItem(i, prodId, product, qty, key));
        }

        List<OrderResponse> accepted = new ArrayList<>();
        int duplicateCount = 0;

        if (!validCandidates.isEmpty()) {
            BulkPersistResult persistResult = persistBulkWithStockAndOutbox(
                    producerId,
                    validCandidates,
                    keysToCheck,
                    requestedProductIds,
                    requestedLowerNames,
                    rejected
            );
            accepted.addAll(persistResult.accepted());
            duplicateCount = persistResult.duplicateCount();
            if (!accepted.isEmpty()) {
                outboxPublisherService.triggerAsyncDispatch();
            }
        }

        return new BulkOrderResponse(
                items.size(),
                accepted.size(),
                duplicateCount,
                rejected.size(),
                accepted,
                rejected
        );
    }

    private OrderCreationResult persistSingleOrderWithStockAndOutbox(
            Long productId,
            String productName,
            int quantity,
            Long producerId,
            String idempotencyKey) {
        try {
            return transactionTemplate.execute(status -> {
                Optional<Order> existing = orderRepository.findByIdempotencyKey(idempotencyKey);
                if (existing.isPresent()) {
                    Order found = existing.get();
                    if (!found.getProducer().getId().equals(producerId)) {
                        throw new ResponseStatusException(
                                HttpStatus.CONFLICT,
                                "This idempotency key has already been used by another account."
                        );
                    }
                    return new OrderCreationResult(OrderResponse.from(found), true);
                }

                User producer = userRepository.findById(producerId)
                        .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Producer account not found."));

                Product product = resolveAndLockProduct(productId, productName);
                if (!product.isActive()) {
                    throw new ResponseStatusException(
                            HttpStatus.BAD_REQUEST,
                            "Product '" + product.getName() + "' is currently inactive and cannot be ordered."
                    );
                }
                if (product.getStockQuantity() <= 0) {
                    throw new ResponseStatusException(
                            HttpStatus.CONFLICT,
                            "Product '" + product.getName() + "' is Out of Stock."
                    );
                }
                if (product.getStockQuantity() < quantity) {
                    throw new ResponseStatusException(
                            HttpStatus.CONFLICT,
                            "Insufficient stock for '" + product.getName() + "': requested " + quantity
                                    + ", available " + product.getStockQuantity() + "."
                    );
                }

                int prevStock = product.getStockQuantity();
                int newStock = prevStock - quantity;
                product.setStockQuantity(newStock);
                productRepository.saveAndFlush(product);

                Order order = new Order(product.getName(), quantity, producer);
                order.setProductRef(product);
                order.setIdempotencyKey(idempotencyKey);
                order.setStatus(OrderStatus.PENDING);

                Order saved = orderRepository.saveAndFlush(order);

                StockAdjustment adj = new StockAdjustment();
                adj.setProduct(product);
                adj.setOrder(saved);
                adj.setAdjustedBy(producer);
                adj.setAdjustmentType(StockAdjustmentType.ORDER_DEDUCTION);
                adj.setQuantityDelta(-quantity);
                adj.setPreviousStock(prevStock);
                adj.setNewStock(newStock);
                adj.setReason("Reserved on order creation");
                stockAdjustmentRepository.save(adj);

                OrderOutbox outbox = buildOutboxEntry(saved, producer);
                outboxRepository.save(outbox);

                return new OrderCreationResult(OrderResponse.from(saved), false);
            });
        } catch (DataIntegrityViolationException ex) {
            Order existing = transactionTemplate.execute(status ->
                    orderRepository.findByIdempotencyKey(idempotencyKey).orElse(null)
            );
            if (existing != null && existing.getProducer().getId().equals(producerId)) {
                OrderResponse dto = transactionTemplate.execute(status ->
                        OrderResponse.from(orderRepository.findById(existing.getId()).orElse(existing))
                );
                return new OrderCreationResult(dto, true);
            }
            throw ex;
        }
    }

    private Product resolveAndLockProduct(Long productId, String productName) {
        if (productId != null) {
            return productRepository.findByIdForUpdate(productId)
                    .orElseThrow(() -> new ResponseStatusException(
                            HttpStatus.NOT_FOUND,
                            "Selected product (ID " + productId + ") was not found in the catalogue."
                    ));
        }

        Product byName = productRepository.findByNameIgnoreCase(productName)
                .orElseThrow(() -> new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Product '" + productName + "' does not exist in the inventory catalogue."
                ));
        return productRepository.findByIdForUpdate(byName.getId())
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found."));
    }

    private BulkPersistResult persistBulkWithStockAndOutbox(
            Long producerId,
            List<ValidatedItem> candidates,
            List<String> keysToCheck,
            Set<Long> requestedProductIds,
            Set<String> requestedLowerNames,
            List<BulkOrderResponse.RejectedOrder> rejected) {

        return transactionTemplate.execute(status -> {
            User producer = userRepository.findById(producerId)
                    .orElseThrow(() -> new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Producer account not found."));

            Map<String, Order> existingByKey = new HashMap<>();
            if (!keysToCheck.isEmpty()) {
                for (Order existing : orderRepository.findAllByIdempotencyKeyIn(keysToCheck)) {
                    existingByKey.put(existing.getIdempotencyKey(), existing);
                }
            }

            // Acquire pessimistic locks in deterministic id ASC order to prevent deadlocks
            Map<Long, Product> lockedById = new HashMap<>();
            Map<String, Product> lockedByLowerName = new HashMap<>();

            if (!requestedProductIds.isEmpty()) {
                for (Product p : productRepository.findAllByIdInForUpdate(requestedProductIds)) {
                    lockedById.put(p.getId(), p);
                    lockedByLowerName.put(p.getName().toLowerCase(Locale.ROOT), p);
                }
            }
            if (!requestedLowerNames.isEmpty()) {
                for (Product p : productRepository.findAllByLowerNameInForUpdate(requestedLowerNames)) {
                    lockedById.putIfAbsent(p.getId(), p);
                    lockedByLowerName.put(p.getName().toLowerCase(Locale.ROOT), p);
                }
            }

            List<PendingBulkRow> rowsToPersist = new ArrayList<>();
            List<OrderResponse> accepted = new ArrayList<>();
            int duplicateCount = 0;

            for (ValidatedItem item : candidates) {
                Order existing = existingByKey.get(item.idempotencyKey());
                if (existing != null) {
                    if (!existing.getProducer().getId().equals(producerId)) {
                        rejected.add(new BulkOrderResponse.RejectedOrder(
                                item.index(), item.productName(), item.quantity(),
                                "Idempotency key belongs to another account."
                        ));
                    } else {
                        accepted.add(OrderResponse.from(existing));
                        duplicateCount++;
                    }
                    continue;
                }

                Product prod = item.productId() != null
                        ? lockedById.get(item.productId())
                        : lockedByLowerName.get(item.productName().toLowerCase(Locale.ROOT));

                if (prod == null) {
                    rejected.add(new BulkOrderResponse.RejectedOrder(
                            item.index(), item.productName(), item.quantity(),
                            "Product not found in catalogue."
                    ));
                    continue;
                }
                if (!prod.isActive()) {
                    rejected.add(new BulkOrderResponse.RejectedOrder(
                            item.index(), prod.getName(), item.quantity(),
                            "Product is currently inactive."
                    ));
                    continue;
                }
                if (prod.getStockQuantity() <= 0) {
                    rejected.add(new BulkOrderResponse.RejectedOrder(
                            item.index(), prod.getName(), item.quantity(),
                            "Out of stock (0 available)."
                    ));
                    continue;
                }
                if (prod.getStockQuantity() < item.quantity()) {
                    rejected.add(new BulkOrderResponse.RejectedOrder(
                            item.index(), prod.getName(), item.quantity(),
                            "Insufficient stock: requested " + item.quantity() + ", available " + prod.getStockQuantity() + "."
                    ));
                    continue;
                }

                int prevStock = prod.getStockQuantity();
                int newStock = prevStock - item.quantity();
                prod.setStockQuantity(newStock);

                Order order = new Order(prod.getName(), item.quantity(), producer);
                order.setProductRef(prod);
                order.setIdempotencyKey(item.idempotencyKey());
                order.setStatus(OrderStatus.PENDING);

                rowsToPersist.add(new PendingBulkRow(order, prod, prevStock, newStock));
            }

            if (!rowsToPersist.isEmpty()) {
                productRepository.saveAll(lockedById.values());

                List<Order> toSaveOrders = rowsToPersist.stream().map(PendingBulkRow::order).toList();
                List<Order> savedOrders = orderRepository.saveAllAndFlush(toSaveOrders);

                List<OrderOutbox> outboxEntries = new ArrayList<>(savedOrders.size());
                List<StockAdjustment> adjustments = new ArrayList<>(savedOrders.size());

                for (int i = 0; i < savedOrders.size(); i++) {
                    Order saved = savedOrders.get(i);
                    PendingBulkRow meta = rowsToPersist.get(i);

                    StockAdjustment adj = new StockAdjustment();
                    adj.setProduct(meta.product());
                    adj.setOrder(saved);
                    adj.setAdjustedBy(producer);
                    adj.setAdjustmentType(StockAdjustmentType.ORDER_DEDUCTION);
                    adj.setQuantityDelta(-saved.getQuantity());
                    adj.setPreviousStock(meta.prevStock());
                    adj.setNewStock(meta.newStock());
                    adj.setReason("Reserved on bulk order creation");
                    adjustments.add(adj);

                    outboxEntries.add(buildOutboxEntry(saved, producer));
                    accepted.add(OrderResponse.from(saved));
                }

                stockAdjustmentRepository.saveAll(adjustments);
                outboxRepository.saveAll(outboxEntries);
            }

            return new BulkPersistResult(accepted, duplicateCount);
        });
    }

    /**
     * Cancels an eligible order owned by the producer and restores inventory stock idempotently.
     */
    @Transactional
    public OrderResponse cancelOrderForProducer(Long orderId, Long producerId) {
        Order order = orderRepository.findById(orderId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Order not found with ID " + orderId + "."));

        if (!order.getProducer().getId().equals(producerId)) {
            throw new ResponseStatusException(HttpStatus.FORBIDDEN, "You do not have permission to cancel another producer's order.");
        }
        if (order.getStatus() == OrderStatus.COMPLETED) {
            throw new ResponseStatusException(HttpStatus.CONFLICT, "Completed orders cannot be cancelled.");
        }

        // Idempotent replay: already cancelled
        if (order.getStatus() == OrderStatus.CANCELLED) {
            return OrderResponse.from(order);
        }

        order.setStatus(OrderStatus.CANCELLED);
        order.setCancelledAt(Instant.now());

        if (!order.isStockRestored() && order.getProductRef() != null) {
            Product prod = productRepository.findByIdForUpdate(order.getProductRef().getId())
                    .orElse(null);
            if (prod != null) {
                int prev = prod.getStockQuantity();
                int next = prev + order.getQuantity();
                prod.setStockQuantity(next);
                productRepository.save(prod);

                StockAdjustment adj = new StockAdjustment();
                adj.setProduct(prod);
                adj.setOrder(order);
                adj.setAdjustedBy(order.getProducer());
                adj.setAdjustmentType(StockAdjustmentType.ORDER_RESTORATION);
                adj.setQuantityDelta(order.getQuantity());
                adj.setPreviousStock(prev);
                adj.setNewStock(next);
                adj.setReason("Order #" + order.getId() + " cancelled by producer");
                stockAdjustmentRepository.save(adj);
            }
            order.setStockRestored(true);
        }

        return OrderResponse.from(orderRepository.saveAndFlush(order));
    }

    @Transactional
    public void deleteOrderForProducer(Long orderId, Long producerId) {
        Optional<Order> owned = orderRepository.findByIdAndProducerId(orderId, producerId);
        if (owned.isPresent()) {
            Order order = owned.get();
            if (!order.isStockRestored()
                    && order.getStatus() != OrderStatus.COMPLETED
                    && order.getStatus() != OrderStatus.CANCELLED
                    && order.getProductRef() != null) {
                Product prod = productRepository.findByIdForUpdate(order.getProductRef().getId()).orElse(null);
                if (prod != null) {
                    int prev = prod.getStockQuantity();
                    int next = prev + order.getQuantity();
                    prod.setStockQuantity(next);
                    productRepository.save(prod);

                    StockAdjustment adj = new StockAdjustment();
                    adj.setProduct(prod);
                    adj.setAdjustedBy(order.getProducer());
                    adj.setAdjustmentType(StockAdjustmentType.ORDER_RESTORATION);
                    adj.setQuantityDelta(order.getQuantity());
                    adj.setPreviousStock(prev);
                    adj.setNewStock(next);
                    adj.setReason("Order #" + order.getId() + " deleted before completion");
                    stockAdjustmentRepository.save(adj);
                }
                order.setStockRestored(true);
            }
            orderRepository.delete(order);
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

    private OrderOutbox buildOutboxEntry(Order savedOrder, User producer) {
        String payload = orderProducer.buildOrderPayloadJson(
                savedOrder.getId(),
                savedOrder.getProduct(),
                savedOrder.getQuantity(),
                producer.getId(),
                producer.getUsername(),
                producer.getName(),
                savedOrder.getCreatedAt()
        );

        OrderOutbox outbox = new OrderOutbox();
        outbox.setOrderId(savedOrder.getId());
        outbox.setAggregateType("ORDER");
        outbox.setTopic(OrderProducer.TOPIC);
        outbox.setMessageKey(String.valueOf(savedOrder.getId()));
        outbox.setPayloadJson(payload);
        outbox.setStatus(OutboxStatus.PENDING);
        outbox.setRetryCount(0);
        outbox.setMaxRetries(5);
        outbox.setNextRetryAt(Instant.now());
        return outbox;
    }

    private String resolveIdempotencyKey(String bodyKey, String headerKey) {
        String candidate = (headerKey != null && !headerKey.isBlank()) ? headerKey : bodyKey;
        if (candidate == null || candidate.isBlank()) {
            return null;
        }
        String trimmed = candidate.trim();
        return trimmed.length() <= 100 ? trimmed : trimmed.substring(0, 100);
    }

    public record OrderCreationResult(OrderResponse order, boolean duplicate) {
    }

    private record ValidatedItem(int index, Long productId, String productName, int quantity, String idempotencyKey) {
    }

    private record PendingBulkRow(Order order, Product product, int prevStock, int newStock) {
    }

    private record BulkPersistResult(List<OrderResponse> accepted, int duplicateCount) {
    }
}
