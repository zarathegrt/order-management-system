package com.example.order_service.controller;

import com.example.order_service.dto.ProductRequest;
import com.example.order_service.dto.ProductResponse;
import com.example.order_service.dto.StockAdjustmentRequest;
import com.example.order_service.dto.StockAdjustmentResponse;
import com.example.order_service.security.CustomUserDetails;
import com.example.order_service.service.InventoryService;
import jakarta.validation.Valid;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.security.core.Authentication;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Map;

/**
 * Admin-only REST controller for managing the product catalogue, stock quantities,
 * active/inactive status, and stock adjustment audit history.
 */
@RestController
@RequestMapping("/api/admin")
@PreAuthorize("hasRole('ADMIN')")
public class AdminInventoryController {

    private final InventoryService inventoryService;

    public AdminInventoryController(InventoryService inventoryService) {
        this.inventoryService = inventoryService;
    }

    @GetMapping("/products")
    public List<ProductResponse> listAllProducts() {
        return inventoryService.listAllProducts();
    }

    @GetMapping("/inventory/summary")
    public Map<String, Object> getSummary() {
        return inventoryService.getInventorySummary();
    }

    @PostMapping("/products")
    public ResponseEntity<ProductResponse> createProduct(
            @Valid @RequestBody ProductRequest request,
            Authentication authentication) {
        Long adminId = extractUserId(authentication);
        return ResponseEntity.status(HttpStatus.CREATED)
                .body(inventoryService.createProduct(request, adminId));
    }

    @PutMapping("/products/{id}")
    public ProductResponse updateProduct(
            @PathVariable Long id,
            @Valid @RequestBody ProductRequest request) {
        return inventoryService.updateProduct(id, request);
    }

    @PostMapping("/products/{id}/activate")
    public ProductResponse activateProduct(@PathVariable Long id) {
        return inventoryService.setProductActive(id, true);
    }

    @PostMapping("/products/{id}/deactivate")
    public ProductResponse deactivateProduct(@PathVariable Long id) {
        return inventoryService.setProductActive(id, false);
    }

    @PostMapping("/products/{id}/adjust-stock")
    public ProductResponse adjustStock(
            @PathVariable Long id,
            @Valid @RequestBody StockAdjustmentRequest request,
            Authentication authentication) {
        Long adminId = extractUserId(authentication);
        return inventoryService.adjustStock(id, request, adminId);
    }

    @GetMapping("/inventory/adjustments")
    public List<StockAdjustmentResponse> getAdjustments(
            @RequestParam(required = false) Long productId,
            @RequestParam(defaultValue = "50") int limit) {
        return inventoryService.getAdjustmentHistory(productId, limit);
    }

    private Long extractUserId(Authentication authentication) {
        if (authentication != null && authentication.getPrincipal() instanceof CustomUserDetails details) {
            return details.getId();
        }
        return null;
    }
}
