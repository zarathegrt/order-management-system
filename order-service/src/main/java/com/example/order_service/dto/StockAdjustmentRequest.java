package com.example.order_service.dto;

import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/**
 * Request payload for increasing or decreasing product stock quantity.
 */
public class StockAdjustmentRequest {

    @NotBlank(message = "Adjustment operation is required (INCREASE or DECREASE).")
    private String operation;

    @NotNull(message = "Quantity is required.")
    @Min(value = 1, message = "Adjustment quantity must be at least 1.")
    @Max(value = 1000000, message = "Adjustment quantity cannot exceed 1,000,000.")
    private Integer quantity;

    @Size(max = 500, message = "Reason must be at most 500 characters.")
    private String reason;

    public String getOperation() {
        return operation;
    }

    public void setOperation(String operation) {
        this.operation = operation;
    }

    public Integer getQuantity() {
        return quantity;
    }

    public void setQuantity(Integer quantity) {
        this.quantity = quantity;
    }

    public String getReason() {
        return reason;
    }

    public void setReason(String reason) {
        this.reason = reason;
    }
}
