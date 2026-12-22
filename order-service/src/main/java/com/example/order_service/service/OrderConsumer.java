package com.example.order_service.service;

import com.example.order_service.OrderProducer;
import com.example.order_service.dto.OrderEventDto;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Listens to the Apache Kafka "orders" topic and forwards every message
 * to OrderEventBroadcaster so authenticated Consumer dashboards update in real time.
 */
@Service
public class OrderConsumer {

    private final OrderEventBroadcaster broadcaster;
    private final String bootstrapServers;
    private final String groupId;

    private final AtomicLong eventCounter = new AtomicLong(0);
    private volatile String lastMessage;
    private volatile String lastReceivedAt;

    public OrderConsumer(
            OrderEventBroadcaster broadcaster,
            @Value("${spring.kafka.bootstrap-servers}") String bootstrapServers,
            @Value("${spring.kafka.consumer.group-id:order-consumer-group}") String groupId) {
        this.broadcaster = broadcaster;
        this.bootstrapServers = bootstrapServers;
        this.groupId = groupId;
    }

    @KafkaListener(
            topics = OrderProducer.TOPIC,
            groupId = "${spring.kafka.consumer.group-id:order-consumer-group}"
    )
    public void consumeOrderEvent(ConsumerRecord<String, String> record) {
        String now = Instant.now().toString();
        long eventId = eventCounter.incrementAndGet();

        OrderEventDto dto = new OrderEventDto(
                eventId,
                record.value(),
                record.topic(),
                record.partition(),
                record.offset(),
                now
        );

        lastMessage = record.value();
        lastReceivedAt = now;

        System.out.printf(
                "[Kafka Consumer] Received from topic '%s' (partition=%d, offset=%d): %s%n",
                record.topic(),
                record.partition(),
                record.offset(),
                record.value()
        );

        broadcaster.broadcast(dto);
    }

    public Map<String, Object> getConsumerStatus() {
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("broker", bootstrapServers);
        status.put("topic", OrderProducer.TOPIC);
        status.put("groupId", groupId);
        status.put("totalReceived", eventCounter.get());
        status.put("activeSubscribers", broadcaster.getActiveSubscriberCount());
        status.put("lastMessage", lastMessage);
        status.put("lastReceivedAt", lastReceivedAt);
        status.put("checkedAt", Instant.now().toString());
        return status;
    }
}
