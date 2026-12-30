package com.example.order_service.dto;

import com.example.order_service.entity.StockAdjustment;

import java.time.Instant;

/**
 * Audit history entry returned to the Admin Inventory Dashboard.
 */
public record StockAdjustmentResponse(
        Long id,
        Long productId,
        String productName,
        Long orderId,
        String adjustedByUsername,
        String adjustedByName,
        String adjustmentType,
        int quantityDelta,
        int previousStock,
        int newStock,
        String reason,
        Instant createdAt
) {
    public static StockAdjustmentResponse from(StockAdjustment adj) {
        return new StockAdjustmentResponse(
                adj.getId(),
                adj.getProduct().getId(),
                adj.getProduct().getName(),
                adj.getOrder() != null ? adj.getOrder().getId() : null,
                adj.getAdjustedBy() != null ? adj.getAdjustedBy().getUsername() : null,
                adj.getAdjustedBy() != null ? adj.getAdjustedBy().getName() : null,
                adj.getAdjustmentType().name(),
                adj.getQuantityDelta(),
                adj.getPreviousStock(),
                adj.getNewStock(),
                adj.getReason(),
                adj.getCreatedAt()
        );
    }
}
