package com.example.order_service;

import com.example.order_service.security.CustomUserDetails;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RestController;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * REST controller exposing CRUD endpoints for orders and publishing events to Kafka.
 */
@RestController
public class OrderController {

    private final List<Order> orders = new ArrayList<>();
    private final AtomicInteger nextId = new AtomicInteger(4);
    private final OrderProducer orderProducer;

    public OrderController(OrderProducer orderProducer) {
        this.orderProducer = orderProducer;

        // Initialize with three sample orders
        orders.add(new Order(1, "Laptop", 2));
        orders.add(new Order(2, "Keyboard", 1));
        orders.add(new Order(3, "Mouse", 3));
    }

    /**
     * GET /orders - Retrieve all orders.
     */
    @GetMapping("/orders")
    public List<Order> getOrders() {
        synchronized (orders) {
            return new ArrayList<>(orders);
        }
    }

    /**
     * POST /orders - Create a new order and publish an event to Kafka.
     */
    @PostMapping("/orders")
    public ResponseEntity<?> createOrder(@RequestBody Order request, Authentication authentication) {
        if (request == null || request.getProduct() == null || request.getProduct().trim().isEmpty()) {
            return ResponseEntity.badRequest().body(Map.of("error", "Product name is required."));
        }
        if (request.getQuantity() <= 0) {
            return ResponseEntity.badRequest().body(Map.of("error", "Quantity must be at least 1."));
        }

        Order newOrder = new Order(
                nextId.getAndIncrement(),
                request.getProduct().trim(),
                request.getQuantity()
        );

        synchronized (orders) {
            orders.add(newOrder);
        }

        CustomUserDetails producer = (authentication != null
                && authentication.getPrincipal() instanceof CustomUserDetails details)
                ? details
                : null;

        // Publish structured order-created event to Kafka topic "orders"
        orderProducer.sendOrderEvent(newOrder, producer);

        return ResponseEntity.status(HttpStatus.CREATED).body(newOrder);
    }

    /**
     * DELETE /orders/{id} - Delete an order by its ID.
     */
    @DeleteMapping("/orders/{id}")
    public ResponseEntity<Map<String, Object>> deleteOrder(@PathVariable int id) {
        boolean removed;
        synchronized (orders) {
            removed = orders.removeIf(order -> order.getId() == id);
        }

        if (!removed) {
            Map<String, Object> notFound = new LinkedHashMap<>();
            notFound.put("error", "Order not found with ID " + id + ".");
            return ResponseEntity.status(HttpStatus.NOT_FOUND).body(notFound);
        }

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
}
