package com.example.order_service.service;

import com.example.order_service.dto.ProductRequest;
import com.example.order_service.dto.ProductResponse;
import com.example.order_service.dto.StockAdjustmentRequest;
import com.example.order_service.dto.StockAdjustmentResponse;
import com.example.order_service.entity.Product;
import com.example.order_service.entity.StockAdjustment;
import com.example.order_service.entity.StockAdjustmentType;
import com.example.order_service.entity.User;
import com.example.order_service.repository.ProductRepository;
import com.example.order_service.repository.StockAdjustmentRepository;
import com.example.order_service.repository.UserRepository;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpStatus;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Manages the PostgreSQL product catalogue, concurrency-safe admin stock adjustments,
 * and immutable stock adjustment audit history.
 */
@Service
public class InventoryService {

    private final ProductRepository productRepository;
    private final StockAdjustmentRepository stockAdjustmentRepository;
    private final UserRepository userRepository;

    public InventoryService(
            ProductRepository productRepository,
            StockAdjustmentRepository stockAdjustmentRepository,
            UserRepository userRepository) {
        this.productRepository = productRepository;
        this.stockAdjustmentRepository = stockAdjustmentRepository;
        this.userRepository = userRepository;
    }

    @Transactional(readOnly = true)
    public List<ProductResponse> listAllProducts() {
        return productRepository.findAllByOrderByNameAsc()
                .stream()
                .map(ProductResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public List<ProductResponse> listActiveProducts() {
        return productRepository.findByActiveTrueOrderByNameAsc()
                .stream()
                .map(ProductResponse::from)
                .toList();
    }

    @Transactional(readOnly = true)
    public Map<String, Object> getInventorySummary() {
        List<Product> all = productRepository.findAll();
        long total = all.size();
        long active = 0;
        long lowStock = 0;
        long outOfStock = 0;
        long totalUnits = 0;

        for (Product p : all) {
            if (p.isActive()) active++;
            totalUnits += Math.max(0, p.getStockQuantity());
            if (p.getStockQuantity() <= 0) {
                outOfStock++;
            } else if (p.getStockQuantity() <= p.getLowStockThreshold()) {
                lowStock++;
            }
        }

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("totalProducts", total);
        summary.put("activeProducts", active);
        summary.put("inactiveProducts", total - active);
        summary.put("lowStockCount", lowStock);
        summary.put("outOfStockCount", outOfStock);
        summary.put("totalStockUnits", totalUnits);
        return summary;
    }

    @Transactional
    public ProductResponse createProduct(ProductRequest request, Long adminUserId) {
        String name = request.getName().trim();
        if (productRepository.existsByNameIgnoreCase(name)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "A product named '" + name + "' already exists."
            );
        }

        Product product = new Product();
        product.setName(name);
        product.setDescription(request.getDescription() != null ? request.getDescription().trim() : "");
        product.setStockQuantity(request.getStockQuantity() != null ? request.getStockQuantity() : 0);
        product.setLowStockThreshold(request.getLowStockThreshold() != null ? request.getLowStockThreshold() : 10);
        product.setActive(request.getActive() == null || request.getActive());

        Product saved = productRepository.saveAndFlush(product);

        if (saved.getStockQuantity() > 0) {
            User admin = adminUserId != null ? userRepository.findById(adminUserId).orElse(null) : null;
            StockAdjustment adj = new StockAdjustment();
            adj.setProduct(saved);
            adj.setAdjustedBy(admin);
            adj.setAdjustmentType(StockAdjustmentType.INITIAL_STOCK);
            adj.setQuantityDelta(saved.getStockQuantity());
            adj.setPreviousStock(0);
            adj.setNewStock(saved.getStockQuantity());
            adj.setReason("Initial product stock");
            stockAdjustmentRepository.save(adj);
        }

        return ProductResponse.from(saved);
    }

    @Transactional
    public ProductResponse updateProduct(Long productId, ProductRequest request) {
        Product product = productRepository.findByIdForUpdate(productId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found."));

        String name = request.getName().trim();
        if (productRepository.existsByNameIgnoreCaseAndIdNot(name, productId)) {
            throw new ResponseStatusException(
                    HttpStatus.CONFLICT,
                    "Another product named '" + name + "' already exists."
            );
        }

        product.setName(name);
        product.setDescription(request.getDescription() != null ? request.getDescription().trim() : "");
        if (request.getLowStockThreshold() != null) {
            product.setLowStockThreshold(request.getLowStockThreshold());
        }
        if (request.getActive() != null) {
            product.setActive(request.getActive());
        }

        return ProductResponse.from(productRepository.saveAndFlush(product));
    }

    @Transactional
    public ProductResponse setProductActive(Long productId, boolean active) {
        Product product = productRepository.findByIdForUpdate(productId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found."));
        product.setActive(active);
        return ProductResponse.from(productRepository.saveAndFlush(product));
    }

    @Transactional
    public ProductResponse adjustStock(Long productId, StockAdjustmentRequest request, Long adminUserId) {
        Product product = productRepository.findByIdForUpdate(productId)
                .orElseThrow(() -> new ResponseStatusException(HttpStatus.NOT_FOUND, "Product not found."));

        String op = request.getOperation() == null ? "" : request.getOperation().trim().toUpperCase(Locale.ROOT);
        int qty = request.getQuantity();
        int prev = product.getStockQuantity();
        int delta;
        StockAdjustmentType type;

        if ("INCREASE".equals(op)) {
            delta = qty;
            type = StockAdjustmentType.ADMIN_INCREASE;
        } else if ("DECREASE".equals(op)) {
            if (prev - qty < 0) {
                throw new ResponseStatusException(
                        HttpStatus.BAD_REQUEST,
                        "Cannot decrease stock below 0 (current stock: " + prev + ", requested decrease: " + qty + ")."
                );
            }
            delta = -qty;
            type = StockAdjustmentType.ADMIN_DECREASE;
        } else {
            throw new ResponseStatusException(
                    HttpStatus.BAD_REQUEST,
                    "Operation must be INCREASE or DECREASE."
            );
        }

        int next = prev + delta;
        product.setStockQuantity(next);
        Product saved = productRepository.saveAndFlush(product);

        User admin = adminUserId != null ? userRepository.findById(adminUserId).orElse(null) : null;
        StockAdjustment adj = new StockAdjustment();
        adj.setProduct(saved);
        adj.setAdjustedBy(admin);
        adj.setAdjustmentType(type);
        adj.setQuantityDelta(delta);
        adj.setPreviousStock(prev);
        adj.setNewStock(next);
        adj.setReason(
                request.getReason() != null && !request.getReason().isBlank()
                        ? request.getReason().trim()
                        : (delta > 0 ? "Admin stock increase" : "Admin stock decrease")
        );
        stockAdjustmentRepository.save(adj);

        return ProductResponse.from(saved);
    }

    @Transactional(readOnly = true)
    public List<StockAdjustmentResponse> getAdjustmentHistory(Long productId, int limit) {
        int safeLimit = Math.min(Math.max(1, limit), 200);
        return stockAdjustmentRepository.findRecentHistory(productId, PageRequest.of(0, safeLimit))
                .stream()
                .map(StockAdjustmentResponse::from)
                .toList();
    }
}
