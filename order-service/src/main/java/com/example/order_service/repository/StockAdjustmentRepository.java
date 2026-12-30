package com.example.order_service.repository;

import com.example.order_service.entity.StockAdjustment;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;

public interface StockAdjustmentRepository extends JpaRepository<StockAdjustment, Long> {

    @Query("""
            SELECT s FROM StockAdjustment s
            JOIN FETCH s.product p
            LEFT JOIN FETCH s.adjustedBy u
            LEFT JOIN FETCH s.order o
            WHERE (:productId IS NULL OR p.id = :productId)
            ORDER BY s.createdAt DESC, s.id DESC
            """)
    List<StockAdjustment> findRecentHistory(@Param("productId") Long productId, Pageable pageable);
}
