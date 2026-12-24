package com.example.order_service.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Index;
import jakarta.persistence.Table;
import jakarta.persistence.UniqueConstraint;

import java.time.Instant;

/**
 * Persisted record of every Kafka event consumed from the "orders" topic,
 * including order metadata, producer identity, Kafka offset metadata, raw JSON payload,
 * and processing status/timing metrics.
 */
@Entity
@Table(
        name = "order_events",
        uniqueConstraints = {
                @UniqueConstraint(
                        name = "uk_order_events_topic_part_offset",
                        columnNames = {"kafka_topic", "kafka_partition", "kafka_offset"}
                )
        },
        indexes = {
                @Index(name = "idx_order_events_status", columnList = "status"),
                @Index(name = "idx_order_events_received_at", columnList = "received_at"),
                @Index(name = "idx_order_events_producer", columnList = "producer_username")
        }
)
public class OrderEvent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "order_id")
    private Integer orderId;

    @Column(name = "product", length = 200)
    private String product;

    @Column(name = "quantity")
    private Integer quantity;

    @Column(name = "producer_id")
    private Long producerId;

    @Column(name = "producer_username", length = 80)
    private String producerUsername;

    @Column(name = "producer_name", length = 120)
    private String producerName;

    @Column(name = "kafka_topic", nullable = false, length = 120)
    private String topic;

    @Column(name = "kafka_partition", nullable = false)
    private int partitionNum;

    @Column(name = "kafka_offset", nullable = false)
    private long kafkaOffset;

    @Column(name = "message", nullable = false, length = 1000)
    private String message;

    @Column(name = "payload_json", columnDefinition = "TEXT")
    private String payloadJson;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 20)
    private EventProcessingStatus status = EventProcessingStatus.PENDING;

    @Column(name = "error_message", length = 1000)
    private String errorMessage;

    @Column(name = "processing_time_ms")
    private Long processingTimeMs;

    @Column(name = "received_at", nullable = false)
    private Instant receivedAt;

    @Column(name = "processed_at")
    private Instant processedAt;

    public OrderEvent() {
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
    }

    public Integer getOrderId() {
        return orderId;
    }

    public void setOrderId(Integer orderId) {
        this.orderId = orderId;
    }

    public String getProduct() {
        return product;
    }

    public void setProduct(String product) {
        this.product = product;
    }

    public Integer getQuantity() {
        return quantity;
    }

    public void setQuantity(Integer quantity) {
        this.quantity = quantity;
    }

    public Long getProducerId() {
        return producerId;
    }

    public void setProducerId(Long producerId) {
        this.producerId = producerId;
    }

    public String getProducerUsername() {
        return producerUsername;
    }

    public void setProducerUsername(String producerUsername) {
        this.producerUsername = producerUsername;
    }

    public String getProducerName() {
        return producerName;
    }

    public void setProducerName(String producerName) {
        this.producerName = producerName;
    }

    public String getTopic() {
        return topic;
    }

    public void setTopic(String topic) {
        this.topic = topic;
    }

    public int getPartitionNum() {
        return partitionNum;
    }

    public void setPartitionNum(int partitionNum) {
        this.partitionNum = partitionNum;
    }

    public long getKafkaOffset() {
        return kafkaOffset;
    }

    public void setKafkaOffset(long kafkaOffset) {
        this.kafkaOffset = kafkaOffset;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }

    public String getPayloadJson() {
        return payloadJson;
    }

    public void setPayloadJson(String payloadJson) {
        this.payloadJson = payloadJson;
    }

    public EventProcessingStatus getStatus() {
        return status;
    }

    public void setStatus(EventProcessingStatus status) {
        this.status = status;
    }

    public String getErrorMessage() {
        return errorMessage;
    }

    public void setErrorMessage(String errorMessage) {
        this.errorMessage = errorMessage;
    }

    public Long getProcessingTimeMs() {
        return processingTimeMs;
    }

    public void setProcessingTimeMs(Long processingTimeMs) {
        this.processingTimeMs = processingTimeMs;
    }

    public Instant getReceivedAt() {
        return receivedAt;
    }

    public void setReceivedAt(Instant receivedAt) {
        this.receivedAt = receivedAt;
    }

    public Instant getProcessedAt() {
        return processedAt;
    }

    public void setProcessedAt(Instant processedAt) {
        this.processedAt = processedAt;
    }
}
