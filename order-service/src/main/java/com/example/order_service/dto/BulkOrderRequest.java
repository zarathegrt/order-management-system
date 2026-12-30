package com.example.order_service.dto;

import java.util.List;

/**
 * Payload accepted by POST /orders/bulk.
 * Individual items are validated per-row against the product catalogue so one invalid item never rejects valid items.
 */
public class BulkOrderRequest {

    private List<BulkOrderItem> orders;
    private String batchId;

    public List<BulkOrderItem> getOrders() {
        return orders;
    }

    public void setOrders(List<BulkOrderItem> orders) {
        this.orders = orders;
    }

    public String getBatchId() {
        return batchId;
    }

    public void setBatchId(String batchId) {
        this.batchId = batchId;
    }

    public static class BulkOrderItem {
        private Long productId;
        private String product;
        private Integer quantity;
        private String idempotencyKey;

        public Long getProductId() {
            return productId;
        }

        public void setProductId(Long productId) {
            this.productId = productId;
        }

        public String getProduct() {
            return product;
        }

        public void setProduct(String product) {
            this.product = product;
        }

        public Integer getQuantity() {
            return quantity;
        }

        public void setQuantity(Integer quantity) {
            this.quantity = quantity;
        }

        public String getIdempotencyKey() {
            return idempotencyKey;
        }

        public void setIdempotencyKey(String idempotencyKey) {
            this.idempotencyKey = idempotencyKey;
        }
    }
}
