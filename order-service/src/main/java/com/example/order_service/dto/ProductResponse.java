package com.example.order_service.dto;

import com.example.order_service.entity.Product;

import java.time.Instant;

/**
 * Public product representation returned by inventory and catalogue endpoints.
 */
public record ProductResponse(
        Long id,
        String name,
        String description,
        int stockQuantity,
        int lowStockThreshold,
        boolean active,
        String stockStatus,
        Instant createdAt,
        Instant updatedAt
) {
    public static ProductResponse from(Product product) {
        String status;
        if (product.getStockQuantity() <= 0) {
            status = "OUT_OF_STOCK";
        } else if (product.getStockQuantity() <= product.getLowStockThreshold()) {
            status = "LOW_STOCK";
        } else {
            status = "IN_STOCK";
        }
        return new ProductResponse(
                product.getId(),
                product.getName(),
                product.getDescription(),
                product.getStockQuantity(),
                product.getLowStockThreshold(),
                product.isActive(),
                status,
                product.getCreatedAt(),
                product.getUpdatedAt()
        );
    }
}
