package com.example.order_service.repository;

import com.example.order_service.entity.EventProcessingStatus;
import com.example.order_service.entity.OrderEvent;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.List;
import java.util.Optional;

public interface OrderEventRepository extends JpaRepository<OrderEvent, Long> {

    Optional<OrderEvent> findByTopicAndPartitionNumAndKafkaOffset(
            String topic,
            int partitionNum,
            long kafkaOffset
    );

    List<OrderEvent> findAllByOrderByReceivedAtDescIdDesc();

    List<OrderEvent> findTop10ByOrderByReceivedAtDescIdDesc();

    Optional<OrderEvent> findTopByOrderByReceivedAtDescIdDesc();

    long countByStatus(EventProcessingStatus status);
}
