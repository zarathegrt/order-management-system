package com.example.order_service.repository;

import com.example.order_service.Order;
import com.example.order_service.entity.OrderStatus;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.Collection;
import java.util.List;
import java.util.Optional;

public interface OrderRepository extends JpaRepository<Order, Long> {

    List<Order> findByProducerIdOrderByCreatedAtDescIdDesc(Long producerId);

    Page<Order> findByProducerId(Long producerId, Pageable pageable);

    @Query("""
            SELECT o FROM Order o
            WHERE o.producer.id = :producerId
              AND (:status IS NULL OR o.status = :status)
              AND (:search IS NULL OR :search = ''
                   OR LOWER(o.product) LIKE LOWER(CONCAT('%', :search, '%'))
                   OR CAST(o.id AS string) LIKE CONCAT('%', :search, '%'))
            """)
    Page<Order> searchProducerOrders(
            @Param("producerId") Long producerId,
            @Param("status") OrderStatus status,
            @Param("search") String search,
            Pageable pageable
    );

    Optional<Order> findByIdAndProducerId(Long id, Long producerId);

    Optional<Order> findByIdempotencyKey(String idempotencyKey);

    List<Order> findAllByIdempotencyKeyIn(Collection<String> idempotencyKeys);

    long countByProducerId(Long producerId);

    long countByProducerIdAndStatus(Long producerId, OrderStatus status);

    @Query("SELECT COALESCE(SUM(o.quantity), 0) FROM Order o WHERE o.producer.id = :producerId")
    long sumQuantityByProducerId(@Param("producerId") Long producerId);

    long countByStatus(OrderStatus status);
}
