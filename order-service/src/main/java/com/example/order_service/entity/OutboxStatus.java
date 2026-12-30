package com.example.order_service.entity;

/**
 * Delivery state for records in the transactional outbox table (order_outbox).
 */
public enum OutboxStatus {
    PENDING,
    PUBLISHED,
    FAILED
}
