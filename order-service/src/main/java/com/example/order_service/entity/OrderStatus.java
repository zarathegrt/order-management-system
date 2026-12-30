package com.example.order_service.entity;

/**
 * End-to-end lifecycle status of a persisted order across database, Kafka outbox, and consumer processing.
 */
public enum OrderStatus {
    /** Saved to PostgreSQL alongside its outbox event, awaiting Kafka publication. */
    PENDING,
    /** Confirmed published to the Kafka orders topic. */
    PUBLISHED,
    /** Picked up by a Kafka consumer worker and currently being processed. */
    PROCESSING,
    /** Successfully processed by the Kafka consumer pipeline. */
    COMPLETED,
    /** Failed either during Kafka publication (after max outbox retries) or consumer processing (routed to DLT). */
    FAILED,
    /** Cancelled by the producer/system with inventory stock restored idempotently. */
    CANCELLED
}
