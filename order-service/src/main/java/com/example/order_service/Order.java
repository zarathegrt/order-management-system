package com.example.order_service;

/**
 * Simple domain model representing a customer order.
 */
public class Order {

    private int id;
    private String product;
    private int quantity;

    // Default constructor required by Jackson when deserializing JSON requests
    public Order() {
    }

    public Order(int id, String product, int quantity) {
        this.id = id;
        this.product = product;
        this.quantity = quantity;
    }

    public int getId() {
        return id;
    }

    public void setId(int id) {
        this.id = id;
    }

    public String getProduct() {
        return product;
    }

    public void setProduct(String product) {
        this.product = product;
    }

    public int getQuantity() {
        return quantity;
    }

    public void setQuantity(int quantity) {
        this.quantity = quantity;
    }
}
