package com.example.order_service.dto;

import com.example.order_service.entity.OrderEvent;

/**
 * Real-time order message payload broadcast over Server-Sent Events (SSE)
 * and returned from Consumer REST endpoints.
 */
public record OrderEventDto(
        long eventId,
        Integer orderId,
        String product,
        Integer quantity,
        Long producerId,
        String producerUsername,
        String producerName,
        String message,
        String topic,
        int partition,
        long offset,
        String status,
        String errorMessage,
        Long processingTimeMs,
        String payloadJson,
        String receivedAt,
        String processedAt
) {
    public static OrderEventDto from(OrderEvent entity) {
        return new OrderEventDto(
                entity.getId(),
                entity.getOrderId(),
                entity.getProduct(),
                entity.getQuantity(),
                entity.getProducerId(),
                entity.getProducerUsername(),
                entity.getProducerName(),
                entity.getMessage(),
                entity.getTopic(),
                entity.getPartitionNum(),
                entity.getKafkaOffset(),
                entity.getStatus().name(),
                entity.getErrorMessage(),
                entity.getProcessingTimeMs(),
                entity.getPayloadJson(),
                entity.getReceivedAt() != null ? entity.getReceivedAt().toString() : null,
                entity.getProcessedAt() != null ? entity.getProcessedAt().toString() : null
        );
    }
}
