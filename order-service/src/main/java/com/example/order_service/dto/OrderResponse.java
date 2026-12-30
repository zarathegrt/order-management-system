package com.example.order_service.dto;

import com.example.order_service.Order;
import com.example.order_service.entity.OrderStatus;
import com.example.order_service.entity.Product;
import com.example.order_service.entity.User;

import java.time.Instant;

/**
 * Public order representation returned by /orders endpoints (never exposes JPA entity internals).
 */
public record OrderResponse(
        Long id,
        Long productId,
        String product,
        int quantity,
        Long producerId,
        String producerUsername,
        String producerName,
        OrderStatus status,
        boolean kafkaDelivered,
        boolean stockRestored,
        String kafkaTopic,
        Integer kafkaPartition,
        Long kafkaOffset,
        String kafkaError,
        Instant cancelledAt,
        Instant createdAt,
        Instant updatedAt
) {
    public static OrderResponse from(Order order) {
        User producer = order.getProducer();
        Product prod = order.getProductRef();
        return new OrderResponse(
                order.getId(),
                prod != null ? prod.getId() : null,
                order.getProduct(),
                order.getQuantity(),
                producer != null ? producer.getId() : null,
                producer != null ? producer.getUsername() : null,
                producer != null ? producer.getName() : null,
                order.getStatus(),
                order.getStatus() == OrderStatus.PUBLISHED || order.getStatus() == OrderStatus.COMPLETED,
                order.isStockRestored(),
                order.getKafkaTopic(),
                order.getKafkaPartition(),
                order.getKafkaOffset(),
                order.getKafkaError(),
                order.getCancelledAt(),
                order.getCreatedAt(),
                order.getUpdatedAt()
        );
    }
}
