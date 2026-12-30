package com.example.order_service.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Validated payload accepted by POST /orders.
 * Producers select a product from the catalogue (by productId, or by exact catalogue name).
 */
public class CreateOrderRequest {

    private Long productId;

    @Size(max = 200, message = "Product name must be at most 200 characters.")
    private String product;

    @NotNull(message = "Quantity is required.")
    @Min(value = 1, message = "Quantity must be at least 1.")
    @Max(value = 100000, message = "Quantity cannot exceed 100,000.")
    private Integer quantity;

    @Size(max = 100, message = "Idempotency key must be at most 100 characters.")
    private String idempotencyKey;

    public CreateOrderRequest() {
    }

    public CreateOrderRequest(Long productId, String product, Integer quantity) {
        this.productId = productId;
        this.product = product;
        this.quantity = quantity;
    }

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
