package com.example.order_service.entity;

/**
 * Audit classification for every change to a product's stock_quantity.
 */
public enum StockAdjustmentType {
    INITIAL_STOCK,
    ADMIN_INCREASE,
    ADMIN_DECREASE,
    ORDER_DEDUCTION,
    ORDER_RESTORATION
}
