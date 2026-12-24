package com.example.order_service.entity;

/**
 * Lifecycle processing state for each Kafka order event consumed by OrderFlow.
 */
public enum EventProcessingStatus {
    PENDING,
    PROCESSED,
    FAILED
}
