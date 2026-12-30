package com.example.order_service.entity;

/**
 * Application roles for role-based access control (RBAC).
 * Each registered user is permanently assigned one role.
 */
public enum Role {
    PRODUCER,
    CONSUMER,
    ADMIN
}
