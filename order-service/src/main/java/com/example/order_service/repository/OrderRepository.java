package com.example.order_service.repository;

import com.example.order_service.Order;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface OrderRepository extends JpaRepository<Order, Long> {

    List<Order> findByProducerIdOrderByCreatedAtDescIdDesc(Long producerId);

    Optional<Order> findByIdAndProducerId(Long id, Long producerId);

    Optional<Order> findByIdempotencyKey(String idempotencyKey);

    long countByProducerId(Long producerId);
}
