package com.example.order_service.dto;

import java.util.List;

/**
 * Summary returned by POST /orders/bulk containing accepted orders and rejected rows with reasons.
 */
public record BulkOrderResponse(
        int total,
        int acceptedCount,
        int duplicateCount,
        int rejectedCount,
        List<OrderResponse> accepted,
        List<RejectedOrder> rejected
) {
    public record RejectedOrder(
            int index,
            String product,
            Integer quantity,
            String reason
    ) {
    }
}
