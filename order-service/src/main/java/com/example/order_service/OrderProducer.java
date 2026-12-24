package com.example.order_service;

import com.example.order_service.security.CustomUserDetails;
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
 * Publishes order-created events as structured JSON to the Apache Kafka "orders" topic.
 */
@Service
public class OrderProducer {

    public static final String TOPIC = "orders";

    private final KafkaTemplate<String, String> kafkaTemplate;
    private final ObjectMapper objectMapper;
    private final String bootstrapServers;

    // Track the outcome of the most recent publish attempt for status reporting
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

    /**
     * Backwards-compatible overload without explicit producer metadata.
     */
    public CompletableFuture<SendResult<String, String>> sendOrderEvent(Order order) {
        return sendOrderEvent(order, null);
    }

    /**
     * Publishes a structured JSON order-created event to the Kafka "orders" topic
     * containing order fields, producer identity (no secrets/emails), and timestamp.
     */
    public CompletableFuture<SendResult<String, String>> sendOrderEvent(Order order, CustomUserDetails producer) {
        String summary = String.format(
                "New Order: ID=%d, Product=%s, Quantity=%d",
                order.getId(),
                order.getProduct(),
                order.getQuantity()
        );

        Map<String, Object> envelope = new LinkedHashMap<>();
        envelope.put("orderId", order.getId());
        envelope.put("product", order.getProduct());
        envelope.put("quantity", order.getQuantity());
        envelope.put("producerId", producer != null ? producer.getId() : null);
        envelope.put("producerUsername", producer != null ? producer.getUsername() : "system");
        envelope.put("producerName", producer != null ? producer.getName() : "System Producer");
        envelope.put("createdAt", Instant.now().toString());
        envelope.put("message", summary);

        String payload;
        try {
            payload = objectMapper.writeValueAsString(envelope);
        } catch (Exception ex) {
            payload = summary;
        }

        String key = String.valueOf(order.getId());
        CompletableFuture<SendResult<String, String>> future = kafkaTemplate.send(TOPIC, key, payload);

        future.whenComplete((result, ex) -> {
            if (ex == null) {
                lastSentMessage = summary;
                lastSentAt = Instant.now().toString();
                lastError = null;
                System.out.printf(
                        "[Kafka] Message sent to topic '%s' (partition=%d, offset=%d): %s%n",
                        TOPIC,
                        result.getRecordMetadata().partition(),
                        result.getRecordMetadata().offset(),
                        summary
                );
            } else {
                lastError = ex.getMessage();
                System.err.printf(
                        "[Kafka] Failed to send message to topic '%s': %s | Error: %s%n",
                        TOPIC,
                        summary,
                        ex.getMessage()
                );
            }
        });

        return future;
    }

    /**
     * Verifies real broker connectivity using a short-lived AdminClient check.
     * The frontend uses this so it never claims Kafka is connected without verification.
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
