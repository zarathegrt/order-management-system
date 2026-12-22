package com.example.order_service.dto;

import com.example.order_service.entity.AuthProvider;
import com.example.order_service.entity.Role;
import com.example.order_service.entity.User;

import java.time.Instant;

/**
 * Safe public user representation returned to the frontend (never exposes password hashes).
 */
public record UserResponse(
        Long id,
        String name,
        String username,
        String email,
        Role role,
        AuthProvider provider,
        boolean needsRoleSelection,
        Instant createdAt
) {
    public static UserResponse from(User user) {
        return new UserResponse(
                user.getId(),
                user.getName(),
                user.getUsername(),
                user.getEmail(),
                user.getRole(),
                user.getProvider(),
                user.getRole() == null,
                user.getCreatedAt()
        );
    }
}
