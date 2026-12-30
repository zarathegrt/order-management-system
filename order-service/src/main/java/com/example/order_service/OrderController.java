package com.example.order_service;

import com.example.order_service.dto.BulkOrderRequest;
import com.example.order_service.dto.BulkOrderResponse;
import com.example.order_service.dto.CreateOrderRequest;
import com.example.order_service.dto.OrderResponse;
import com.example.order_service.entity.OrderStatus;
import com.example.order_service.security.CustomUserDetails;
import com.example.order_service.service.OrderService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * REST controller exposing database-backed single & bulk order endpoints for authenticated Producers.
 */
@RestController
@PreAuthorize("hasRole('PRODUCER')")
public class OrderController {

    private final OrderService orderService;
    private final OrderProducer orderProducer;

    public OrderController(OrderService orderService, OrderProducer orderProducer) {
        this.orderService = orderService;
        this.orderProducer = orderProducer;
    }

    /**
     * GET /orders - Retrieve all orders belonging to the logged-in producer.
     */
    @GetMapping("/orders")
    public List<OrderResponse> getOrders(Authentication authentication) {
        CustomUserDetails producer = requireProducer(authentication);
        return orderService.getOrdersForProducer(producer.getId());
    }

    /**
     * GET /orders/paged - Paginated, searchable, and status-filterable orders for large datasets.
     */
    @GetMapping("/orders/paged")
    public Map<String, Object> getPagedOrders(
            @RequestParam(defaultValue = "0") int page,
            @RequestParam(defaultValue = "20") int size,
            @RequestParam(required = false) OrderStatus status,
            @RequestParam(required = false) String search,
            Authentication authentication) {
        CustomUserDetails producer = requireProducer(authentication);
        return orderService.getPagedOrdersForProducer(producer.getId(), page, size, status, search);
    }

    /**
     * GET /orders/stats - Aggregated order counts and units for the logged-in producer.
     */
    @GetMapping("/orders/stats")
    public Map<String, Object> getOrderStats(Authentication authentication) {
        CustomUserDetails producer = requireProducer(authentication);
        return orderService.getProducerStats(producer.getId());
    }

    /**
     * POST /orders - Persist a single order + outbox event atomically and dispatch to Kafka asynchronously.
     */
    @PostMapping("/orders")
    public ResponseEntity<OrderResponse> createOrder(
            @Valid @RequestBody CreateOrderRequest request,
            @RequestHeader(value = "Idempotency-Key", required = false) String idempotencyKeyHeader,
            Authentication authentication) {

        CustomUserDetails producer = requireProducer(authentication);
        OrderService.OrderCreationResult result =
                orderService.createOrder(request, producer.getId(), idempotencyKeyHeader);

        if (result.duplicate()) {
            return ResponseEntity.ok(result.order());
        }
        return ResponseEntity.status(HttpStatus.CREATED).body(result.order());
    }

    /**
     * POST /orders/bulk - Validate and persist multiple orders + outbox events in one request.
     * Invalid rows are rejected individually without rejecting valid orders in the batch.
     */
    @PostMapping("/orders/bulk")
    public ResponseEntity<BulkOrderResponse> createBulkOrders(
            @RequestBody BulkOrderRequest request,
            Authentication authentication) {

        CustomUserDetails producer = requireProducer(authentication);
        BulkOrderResponse response = orderService.createBulkOrders(request, producer.getId());
        return ResponseEntity.status(HttpStatus.ACCEPTED).body(response);
    }

    /**
     * POST /orders/{id}/cancel - Cancel an eligible order and restore reserved stock idempotently.
     */
    @PostMapping("/orders/{id}/cancel")
    public OrderResponse cancelOrder(
            @PathVariable Long id,
            Authentication authentication) {
        CustomUserDetails producer = requireProducer(authentication);
        return orderService.cancelOrderForProducer(id, producer.getId());
    }

    /**
     * DELETE /orders/{id} - Permanently delete an order owned by the logged-in producer.
     */
    @DeleteMapping("/orders/{id}")
    public ResponseEntity<Map<String, Object>> deleteOrder(
            @PathVariable Long id,
            Authentication authentication) {

        CustomUserDetails producer = requireProducer(authentication);
        orderService.deleteOrderForProducer(id, producer.getId());

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("message", "Order " + id + " deleted successfully.");
        response.put("id", id);
        return ResponseEntity.ok(response);
    }

    /**
     * GET /orders/kafka-status - Verify live connectivity to the Kafka broker.
     */
    @GetMapping("/orders/kafka-status")
    public Map<String, Object> getKafkaStatus() {
        return orderProducer.checkKafkaStatus();
    }

    private CustomUserDetails requireProducer(Authentication authentication) {
        if (authentication == null || !(authentication.getPrincipal() instanceof CustomUserDetails details)) {
            throw new ResponseStatusException(HttpStatus.UNAUTHORIZED, "Authentication required.");
        }
        return details;
    }
}
