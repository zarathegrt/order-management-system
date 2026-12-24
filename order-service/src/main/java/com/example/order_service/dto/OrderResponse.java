package com.example.order_service.dto;

import com.example.order_service.Order;
import com.example.order_service.entity.OrderStatus;
import com.example.order_service.entity.User;

import java.time.Instant;

/**
 * Public order representation returned by /orders endpoints (never exposes JPA User entity internals).
 */
public record OrderResponse(
        Long id,
        String product,
        int quantity,
        Long producerId,
        String producerUsername,
        String producerName,
        OrderStatus status,
        boolean kafkaDelivered,
        String kafkaTopic,
        Integer kafkaPartition,
        Long kafkaOffset,
        String kafkaError,
        Instant createdAt,
        Instant updatedAt
) {
    public static OrderResponse from(Order order) {
        User producer = order.getProducer();
        return new OrderResponse(
                order.getId(),
                order.getProduct(),
                order.getQuantity(),
                producer != null ? producer.getId() : null,
                producer != null ? producer.getUsername() : null,
                producer != null ? producer.getName() : null,
                order.getStatus(),
                order.getStatus() == OrderStatus.PUBLISHED,
                order.getKafkaTopic(),
                order.getKafkaPartition(),
                order.getKafkaOffset(),
                order.getKafkaError(),
                order.getCreatedAt(),
                order.getUpdatedAt()
        );
    }
}
