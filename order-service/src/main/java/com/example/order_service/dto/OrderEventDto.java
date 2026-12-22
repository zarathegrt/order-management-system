package com.example.order_service.dto;

/**
 * Real-time order message payload broadcast over Server-Sent Events (SSE) to Consumer dashboards.
 */
public record OrderEventDto(
        long eventId,
        String message,
        String topic,
        int partition,
        long offset,
        String receivedAt
) {
}
