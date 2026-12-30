package com.example.order_service;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.kafka.clients.admin.AdminClient;
import org.apache.kafka.clients.admin.AdminClientConfig;
import org.apache.kafka.clients.admin.DescribeClusterResult;
import org.apache.kafka.clients.admin.ListTopicsResult;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.core.KafkaTemplate;
import org.springframework.kafka.support.SendResult;
import org.springframework.stereotype.Service;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Properties;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;

/**
 * Publishes structured order-created JSON payloads to the Apache Kafka "orders" topic
 * and verifies live broker health.
 */
@Service
public class OrderProducer {

    public static final String TOPIC = "orders";

    private final KafkaTemplate<String, String> kafkaTemplate;
    private final ObjectMapper objectMapper;
    private final String bootstrapServers;

    private volatile String lastSentMessage;
    private volatile String lastSentAt;
    private volatile String lastError;

    public OrderProducer(
            KafkaTemplate<String, String> kafkaTemplate,
            ObjectMapper objectMapper,
            @Value("${spring.kafka.bootstrap-servers}") String bootstrapServers) {
        this.kafkaTemplate = kafkaTemplate;
        this.objectMapper = objectMapper;
        this.bootstrapServers = bootstrapServers;
    }

    public String buildOrderPayloadJson(
            Long orderId,
            String product,
            int quantity,
            Long producerId,
            String producerUsername,
            String producerName,
            Instant createdAt) {

        String summary = String.format(
                "New Order: ID=%d, Product=%s, Quantity=%d",
                orderId,
                product,
                quantity
        );

        Map<String, Object> envelope = new LinkedHashMap<>();
        envelope.put("orderId", orderId);
        envelope.put("product", product);
        envelope.put("quantity", quantity);
        envelope.put("producerId", producerId);
        envelope.put("producerUsername", producerUsername != null ? producerUsername : "system");
        envelope.put("producerName", producerName != null ? producerName : "System Producer");
        envelope.put("createdAt", (createdAt != null ? createdAt : Instant.now()).toString());
        envelope.put("message", summary);

        try {
            return objectMapper.writeValueAsString(envelope);
        } catch (Exception ex) {
            throw new IllegalStateException("Failed to serialize order event payload: " + ex.getMessage(), ex);
        }
    }

    /**
     * Sends an already-serialized outbox payload to Kafka using the order ID as partition key.
     */
    public CompletableFuture<SendResult<String, String>> sendRawPayload(
            String topic,
            String key,
            String payloadJson) {

        CompletableFuture<SendResult<String, String>> future;
        try {
            future = kafkaTemplate.send(topic, key, payloadJson);
        } catch (Exception ex) {
            lastError = ex.getMessage();
            return CompletableFuture.failedFuture(ex);
        }

        future.whenComplete((result, ex) -> {
            if (ex == null) {
                lastSentMessage = "Order key=" + key;
                lastSentAt = Instant.now().toString();
                lastError = null;
            } else {
                lastError = ex.getMessage();
            }
        });

        return future;
    }

    /**
     * Verifies real broker connectivity using a short-lived AdminClient check.
     */
    public Map<String, Object> checkKafkaStatus() {
        Map<String, Object> status = new LinkedHashMap<>();
        status.put("broker", bootstrapServers);
        status.put("topic", TOPIC);
        status.put("lastSentMessage", lastSentMessage);
        status.put("lastSentAt", lastSentAt);
        status.put("lastError", lastError);
        status.put("checkedAt", Instant.now().toString());

        Properties props = new Properties();
        props.put(AdminClientConfig.BOOTSTRAP_SERVERS_CONFIG, bootstrapServers);
        props.put(AdminClientConfig.REQUEST_TIMEOUT_MS_CONFIG, 1500);
        props.put(AdminClientConfig.DEFAULT_API_TIMEOUT_MS_CONFIG, 1500);

        try (AdminClient adminClient = AdminClient.create(props)) {
            DescribeClusterResult cluster = adminClient.describeCluster();
            String clusterId = cluster.clusterId().get(2, TimeUnit.SECONDS);

            ListTopicsResult topicsResult = adminClient.listTopics();
            Set<String> topics = topicsResult.names().get(2, TimeUnit.SECONDS);
            boolean topicExists = topics.contains(TOPIC);

            status.put("connected", true);
            status.put("topicExists", topicExists);
            status.put("clusterId", clusterId);
            status.put("state", topicExists ? "connected" : "topic-missing");
        } catch (Exception ex) {
            status.put("connected", false);
            status.put("topicExists", false);
            status.put("state", "disconnected");
            status.put("connectionError", ex.getMessage());
        }

        return status;
    }
}
