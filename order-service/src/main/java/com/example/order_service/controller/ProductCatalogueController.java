package com.example.order_service.controller;

import com.example.order_service.dto.ProductResponse;
import com.example.order_service.service.InventoryService;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

/**
 * Exposes active product catalogue items and live stock counts to authenticated Producers (and Admins).
 */
@RestController
@RequestMapping("/api/products")
@PreAuthorize("hasAnyRole('PRODUCER', 'ADMIN')")
public class ProductCatalogueController {

    private final InventoryService inventoryService;

    public ProductCatalogueController(InventoryService inventoryService) {
        this.inventoryService = inventoryService;
    }

    @GetMapping
    public List<ProductResponse> listActiveProducts() {
        return inventoryService.listActiveProducts();
    }
}
