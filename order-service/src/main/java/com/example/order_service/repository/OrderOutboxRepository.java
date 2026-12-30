package com.example.order_service.repository;

import com.example.order_service.entity.OrderOutbox;
import com.example.order_service.entity.OutboxStatus;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;

import java.time.Instant;
import java.util.List;

public interface OrderOutboxRepository extends JpaRepository<OrderOutbox, Long> {

    List<OrderOutbox> findByStatusAndNextRetryAtLessThanEqualOrderByCreatedAtAscIdAsc(
            OutboxStatus status,
            Instant now,
            Pageable pageable
    );

    long countByStatus(OutboxStatus status);
}
