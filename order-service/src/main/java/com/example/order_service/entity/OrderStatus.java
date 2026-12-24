package com.example.order_service.entity;

/**
 * Lifecycle status tracking database persistence and confirmed Kafka event delivery.
 */
public enum OrderStatus {
    /** Saved to database, awaiting Kafka broker acknowledgment. */
    PENDING,
    /** Saved to database and confirmed delivered to the Kafka topic. */
    PUBLISHED,
    /** Saved to database, but Kafka broker delivery failed or timed out. */
    FAILED
}
