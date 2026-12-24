package com.example.order_service;

import com.example.order_service.dto.CreateOrderRequest;
import com.example.order_service.dto.OrderResponse;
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
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * REST controller exposing database-backed order CRUD endpoints for authenticated Producers
 * and publishing confirmed order events to Apache Kafka.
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
     * GET /orders - Retrieve orders belonging to the currently logged-in producer.
     */
    @GetMapping("/orders")
    public List<OrderResponse> getOrders(Authentication authentication) {
        CustomUserDetails producer = requireProducer(authentication);
        return orderService.getOrdersForProducer(producer.getId());
    }

    /**
     * POST /orders - Permanently store a new order and wait for Kafka broker confirmation.
     * Returns 201 Created when Kafka delivery is confirmed, 202 Accepted if stored in DB
     * while Kafka delivery failed/timed out, or 200 OK when replaying an idempotent request.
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

        HttpStatus status = result.order().kafkaDelivered()
                ? HttpStatus.CREATED
                : HttpStatus.ACCEPTED;
        return ResponseEntity.status(status).body(result.order());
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
