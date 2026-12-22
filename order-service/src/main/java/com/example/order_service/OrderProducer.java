package com.example.order_service;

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
 * Publishes order-created events to the Apache Kafka "orders" topic.
 */
@Service
public class OrderProducer {

    public static final String TOPIC = "orders";

    private final KafkaTemplate<String, String> kafkaTemplate;
    private final String bootstrapServers;

    // Track the outcome of the most recent publish attempt for status reporting
    private volatile String lastSentMessage;
    private volatile String lastSentAt;
    private volatile String lastError;

    public OrderProducer(
            KafkaTemplate<String, String> kafkaTemplate,
            @Value("${spring.kafka.bootstrap-servers}") String bootstrapServers) {
        this.kafkaTemplate = kafkaTemplate;
        this.bootstrapServers = bootstrapServers;
    }

    /**
     * Publishes an event message to the Kafka "orders" topic using the format:
     * New Order: ID=4, Product=Monitor, Quantity=1
     */
    public CompletableFuture<SendResult<String, String>> sendOrderEvent(Order order) {
        String message = String.format(
                "New Order: ID=%d, Product=%s, Quantity=%d",
                order.getId(),
                order.getProduct(),
                order.getQuantity()
        );

        CompletableFuture<SendResult<String, String>> future = kafkaTemplate.send(TOPIC, message);

        future.whenComplete((result, ex) -> {
            if (ex == null) {
                lastSentMessage = message;
                lastSentAt = Instant.now().toString();
                lastError = null;
                System.out.printf(
                        "[Kafka] Message sent to topic '%s' (partition=%d, offset=%d): %s%n",
                        TOPIC,
                        result.getRecordMetadata().partition(),
                        result.getRecordMetadata().offset(),
                        message
                );
            } else {
                lastError = ex.getMessage();
                System.err.printf(
                        "[Kafka] Failed to send message to topic '%s': %s | Error: %s%n",
                        TOPIC,
                        message,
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
