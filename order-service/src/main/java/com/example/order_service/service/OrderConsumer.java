package com.example.order_service.service;

import com.example.order_service.OrderProducer;
import com.example.order_service.dto.OrderEventDto;
import com.example.order_service.entity.EventProcessingStatus;
import com.example.order_service.entity.OrderEvent;
import com.example.order_service.repository.OrderEventRepository;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.apache.kafka.clients.consumer.ConsumerRecord;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.kafka.annotation.KafkaListener;
import org.springframework.stereotype.Service;

import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Optional;
import java.util.TreeMap;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Listens to the Apache Kafka "orders" topic, persists every event with full processing
 * status/timing metrics to the database, broadcasts live updates via SSE, and serves
 * dynamic query/analytics data to authenticated Consumer dashboards.
 */
@Service
public class OrderConsumer {

    private static final Pattern LEGACY_ORDER_PATTERN = Pattern.compile(
            "^New Order:\\s*ID=(\\d+),\\s*Product=(.+?),\\s*Quantity=(\\d+)$"
    );

    private static final DateTimeFormatter MINUTE_FMT = DateTimeFormatter.ofPattern("HH:mm").withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter HOUR_FMT = DateTimeFormatter.ofPattern("MM/dd HH:00").withZone(ZoneOffset.UTC);
    private static final DateTimeFormatter DAY_FMT = DateTimeFormatter.ofPattern("MMM dd").withZone(ZoneOffset.UTC);

    private final OrderEventBroadcaster broadcaster;
    private final OrderEventRepository orderEventRepository;
    private final ObjectMapper objectMapper;
    private final String bootstrapServers;
    private final String groupId;

    public OrderConsumer(
            OrderEventBroadcaster broadcaster,
            OrderEventRepository orderEventRepository,
            ObjectMapper objectMapper,
            @Value("${spring.kafka.bootstrap-servers}") String bootstrapServers,
            @Value("${spring.kafka.consumer.group-id:order-consumer-group}") String groupId) {
        this.broadcaster = broadcaster;
        this.orderEventRepository = orderEventRepository;
        this.objectMapper = objectMapper;
        this.bootstrapServers = bootstrapServers;
        this.groupId = groupId;
    }

    @KafkaListener(
            topics = OrderProducer.TOPIC,
            groupId = "${spring.kafka.consumer.group-id:order-consumer-group}"
    )
    public void consumeOrderEvent(ConsumerRecord<String, String> record) {
        Optional<OrderEvent> existing = orderEventRepository.findByTopicAndPartitionNumAndKafkaOffset(
                record.topic(),
                record.partition(),
                record.offset()
        );
        if (existing.isPresent()) {
            return;
        }

        long startNanos = System.nanoTime();
        Instant receivedAt = Instant.now();
        String rawValue = record.value() == null ? "" : record.value().trim();

        OrderEvent event = new OrderEvent();
        event.setTopic(record.topic());
        event.setPartitionNum(record.partition());
        event.setKafkaOffset(record.offset());
        event.setMessage(rawValue.isEmpty() ? "(empty payload)" : truncate(rawValue, 950));
        event.setPayloadJson(rawValue);
        event.setStatus(EventProcessingStatus.PENDING);
        event.setReceivedAt(receivedAt);

        // Persist immediately as PENDING and push to live subscribers
        event = orderEventRepository.save(event);
        broadcaster.broadcast(OrderEventDto.from(event));

        try {
            parseAndPopulateOrder(event, rawValue);
            long elapsedMs = Math.max(1L, (System.nanoTime() - startNanos) / 1_000_000L);
            event.setStatus(EventProcessingStatus.PROCESSED);
            event.setErrorMessage(null);
            event.setProcessedAt(Instant.now());
            event.setProcessingTimeMs(elapsedMs);
        } catch (Exception ex) {
            long elapsedMs = Math.max(1L, (System.nanoTime() - startNanos) / 1_000_000L);
            event.setStatus(EventProcessingStatus.FAILED);
            event.setErrorMessage(truncate(ex.getMessage() != null ? ex.getMessage() : "Failed to parse order payload.", 950));
            event.setProcessedAt(Instant.now());
            event.setProcessingTimeMs(elapsedMs);
        }

        event = orderEventRepository.save(event);
        OrderEventDto dto = OrderEventDto.from(event);

        System.out.printf(
                "[Kafka Consumer] %s topic='%s' (partition=%d, offset=%d, id=%d, %dms): %s%n",
                event.getStatus(),
                event.getTopic(),
                event.getPartitionNum(),
                event.getKafkaOffset(),
                event.getId(),
                event.getProcessingTimeMs(),
                event.getMessage()
        );

        broadcaster.broadcast(dto);
    }

    private void parseAndPopulateOrder(OrderEvent event, String rawValue) throws Exception {
        if (rawValue.isEmpty()) {
            throw new IllegalArgumentException("Kafka message payload is empty.");
        }

        if (rawValue.startsWith("{")) {
            JsonNode root = objectMapper.readTree(rawValue);
            Integer orderId = root.hasNonNull("orderId") ? root.get("orderId").asInt() : null;
            String product = root.hasNonNull("product") ? root.get("product").asText().trim() : null;
            Integer quantity = root.hasNonNull("quantity") ? root.get("quantity").asInt() : null;

            if (product == null || product.isEmpty()) {
                throw new IllegalArgumentException("Missing or blank 'product' field in order payload.");
            }
            if (quantity == null || quantity <= 0) {
                throw new IllegalArgumentException("Order 'quantity' must be a positive integer.");
            }

            Long producerId = root.hasNonNull("producerId") ? root.get("producerId").asLong() : null;
            String producerUsername = root.hasNonNull("producerUsername")
                    ? root.get("producerUsername").asText().trim()
                    : "system";
            String producerName = root.hasNonNull("producerName")
                    ? root.get("producerName").asText().trim()
                    : producerUsername;
            String summary = root.hasNonNull("message")
                    ? root.get("message").asText()
                    : String.format("New Order: ID=%s, Product=%s, Quantity=%d",
                            orderId == null ? "N/A" : orderId, product, quantity);

            event.setOrderId(orderId);
            event.setProduct(truncate(product, 200));
            event.setQuantity(quantity);
            event.setProducerId(producerId);
            event.setProducerUsername(truncate(producerUsername, 80));
            event.setProducerName(truncate(producerName, 120));
            event.setMessage(truncate(summary, 950));
            // Store pretty-formatted JSON for consistent viewing
            event.setPayloadJson(objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(root));
            return;
        }

        Matcher matcher = LEGACY_ORDER_PATTERN.matcher(rawValue);
        if (matcher.matches()) {
            int orderId = Integer.parseInt(matcher.group(1));
            String product = matcher.group(2).trim();
            int quantity = Integer.parseInt(matcher.group(3));
            if (product.isEmpty() || quantity <= 0) {
                throw new IllegalArgumentException("Legacy order message contains invalid product or quantity.");
            }

            event.setOrderId(orderId);
            event.setProduct(truncate(product, 200));
            event.setQuantity(quantity);
            event.setProducerUsername("legacy");
            event.setProducerName("Legacy Producer");
            event.setMessage(rawValue);

            Map<String, Object> normalized = new LinkedHashMap<>();
            normalized.put("format", "legacy");
            normalized.put("orderId", orderId);
            normalized.put("product", product);
            normalized.put("quantity", quantity);
            normalized.put("rawMessage", rawValue);
            event.setPayloadJson(objectMapper.writerWithDefaultPrettyPrinter().writeValueAsString(normalized));
            return;
        }

        throw new IllegalArgumentException("Unrecognized order event format. Expected JSON or legacy order text.");
    }

    public List<OrderEventDto> getEvents(
            String search,
            String statusFilter,
            String producerFilter,
            String sortBy,
            String sortDir,
            Integer limit) {

        List<OrderEvent> all = orderEventRepository.findAllByOrderByReceivedAtDescIdDesc();
        String query = search == null ? "" : search.trim().toLowerCase(Locale.ROOT);
        String statusNorm = statusFilter == null ? "" : statusFilter.trim().toUpperCase(Locale.ROOT);
        String producerNorm = producerFilter == null ? "" : producerFilter.trim().toLowerCase(Locale.ROOT);

        List<OrderEvent> filtered = new ArrayList<>();
        for (OrderEvent e : all) {
            if (!statusNorm.isEmpty() && !"ALL".equals(statusNorm)) {
                if (!e.getStatus().name().equals(statusNorm)) {
                    continue;
                }
            }
            if (!producerNorm.isEmpty() && !"all".equals(producerNorm)) {
                String pUser = e.getProducerUsername() == null ? "" : e.getProducerUsername().toLowerCase(Locale.ROOT);
                if (!pUser.equals(producerNorm)) {
                    continue;
                }
            }
            if (!query.isEmpty()) {
                boolean matches =
                        contains(String.valueOf(e.getId()), query) ||
                        contains(e.getOrderId() == null ? "" : String.valueOf(e.getOrderId()), query) ||
                        contains(e.getProduct(), query) ||
                        contains(e.getProducerName(), query) ||
                        contains(e.getProducerUsername(), query) ||
                        contains(e.getMessage(), query) ||
                        contains(String.valueOf(e.getKafkaOffset()), query) ||
                        contains(e.getStatus().name(), query);
                if (!matches) {
                    continue;
                }
            }
            filtered.add(e);
        }

        Comparator<OrderEvent> comparator = buildComparator(sortBy);
        if ("asc".equalsIgnoreCase(sortDir)) {
            filtered.sort(comparator);
        } else {
            filtered.sort(comparator.reversed());
        }

        int maxItems = (limit == null || limit <= 0) ? 250 : Math.min(limit, 500);
        if (filtered.size() > maxItems) {
            filtered = filtered.subList(0, maxItems);
        }

        return filtered.stream().map(OrderEventDto::from).toList();
    }

    public Optional<OrderEventDto> getEventById(long eventId) {
        return orderEventRepository.findById(eventId).map(OrderEventDto::from);
    }

    public Map<String, Object> getConsumerStatus() {
        long total = orderEventRepository.count();
        long processed = orderEventRepository.countByStatus(EventProcessingStatus.PROCESSED);
        long pending = orderEventRepository.countByStatus(EventProcessingStatus.PENDING);
        long failed = orderEventRepository.countByStatus(EventProcessingStatus.FAILED);

        Optional<OrderEvent> latest = orderEventRepository.findTopByOrderByReceivedAtDescIdDesc();
        Double avgMs = computeAverageProcessingTime(orderEventRepository.findAll());

        Map<String, Object> status = new LinkedHashMap<>();
        status.put("broker", bootstrapServers);
        status.put("topic", OrderProducer.TOPIC);
        status.put("groupId", groupId);
        status.put("totalReceived", total);
        status.put("processedCount", processed);
        status.put("pendingCount", pending);
        status.put("failedCount", failed);
        status.put("avgProcessingTimeMs", avgMs);
        status.put("activeSubscribers", broadcaster.getActiveSubscriberCount());
        status.put("lastMessage", latest.map(OrderEvent::getMessage).orElse(null));
        status.put("lastReceivedAt", latest.map(e -> e.getReceivedAt().toString()).orElse(null));
        status.put("checkedAt", Instant.now().toString());
        return status;
    }

    public Map<String, Object> getAnalytics() {
        List<OrderEvent> all = orderEventRepository.findAllByOrderByReceivedAtDescIdDesc();

        long total = all.size();
        long processed = 0;
        long pending = 0;
        long failed = 0;
        long totalQuantity = 0;

        long minMs = Long.MAX_VALUE;
        long maxMs = 0;
        long sumMs = 0;
        int timeSamples = 0;

        Map<String, ProducerAgg> producerMap = new LinkedHashMap<>();

        for (OrderEvent e : all) {
            switch (e.getStatus()) {
                case PROCESSED -> processed++;
                case PENDING -> pending++;
                case FAILED -> failed++;
            }
            if (e.getQuantity() != null && e.getQuantity() > 0) {
                totalQuantity += e.getQuantity();
            }
            if (e.getProcessingTimeMs() != null) {
                long ms = e.getProcessingTimeMs();
                minMs = Math.min(minMs, ms);
                maxMs = Math.max(maxMs, ms);
                sumMs += ms;
                timeSamples++;
            }

            String pKey = (e.getProducerUsername() == null || e.getProducerUsername().isBlank())
                    ? "unknown"
                    : e.getProducerUsername();
            String pName = (e.getProducerName() == null || e.getProducerName().isBlank())
                    ? pKey
                    : e.getProducerName();

            ProducerAgg agg = producerMap.computeIfAbsent(pKey, k -> new ProducerAgg(k, pName));
            agg.count++;
            if (e.getQuantity() != null && e.getQuantity() > 0) {
                agg.totalQuantity += e.getQuantity();
            }
            if (e.getStatus() == EventProcessingStatus.PROCESSED) {
                agg.processed++;
            } else if (e.getStatus() == EventProcessingStatus.FAILED) {
                agg.failed++;
            }
        }

        double successRate = total == 0 ? 100.0 : Math.round((processed * 1000.0) / total) / 10.0;
        double avgMs = timeSamples == 0 ? 0.0 : Math.round((sumMs * 10.0) / timeSamples) / 10.0;

        Map<String, Object> summary = new LinkedHashMap<>();
        summary.put("totalEvents", total);
        summary.put("processedEvents", processed);
        summary.put("pendingEvents", pending);
        summary.put("failedEvents", failed);
        summary.put("totalQuantity", totalQuantity);
        summary.put("successRate", successRate);

        Map<String, Object> processingMetrics = new LinkedHashMap<>();
        processingMetrics.put("avgMs", avgMs);
        processingMetrics.put("minMs", timeSamples == 0 ? 0 : minMs);
        processingMetrics.put("maxMs", timeSamples == 0 ? 0 : maxMs);
        processingMetrics.put("sampleCount", timeSamples);

        Map<String, Long> statusBreakdown = new LinkedHashMap<>();
        statusBreakdown.put("PROCESSED", processed);
        statusBreakdown.put("PENDING", pending);
        statusBreakdown.put("FAILED", failed);

        List<Map<String, Object>> ordersByProducer = producerMap.values().stream()
                .sorted(Comparator.comparingLong((ProducerAgg a) -> a.count).reversed())
                .map(a -> {
                    Map<String, Object> row = new LinkedHashMap<>();
                    row.put("producerUsername", a.username);
                    row.put("producerName", a.name);
                    row.put("count", a.count);
                    row.put("totalQuantity", a.totalQuantity);
                    row.put("processed", a.processed);
                    row.put("failed", a.failed);
                    return row;
                })
                .toList();

        List<Map<String, Object>> producersList = producerMap.values().stream()
                .sorted(Comparator.comparing(a -> a.name.toLowerCase(Locale.ROOT)))
                .map(a -> {
                    Map<String, Object> p = new LinkedHashMap<>();
                    p.put("username", a.username);
                    p.put("name", a.name);
                    return p;
                })
                .toList();

        List<Map<String, Object>> eventsOverTime = buildTimeSeries(all);

        List<OrderEventDto> recentActivity = all.stream()
                .limit(8)
                .map(OrderEventDto::from)
                .toList();

        Map<String, Object> response = new LinkedHashMap<>();
        response.put("summary", summary);
        response.put("processingMetrics", processingMetrics);
        response.put("statusBreakdown", statusBreakdown);
        response.put("eventsOverTime", eventsOverTime);
        response.put("ordersByProducer", ordersByProducer);
        response.put("producers", producersList);
        response.put("recentActivity", recentActivity);
        response.put("generatedAt", Instant.now().toString());
        return response;
    }

    private List<Map<String, Object>> buildTimeSeries(List<OrderEvent> events) {
        if (events.isEmpty()) {
            return List.of();
        }

        Instant minTime = events.stream().map(OrderEvent::getReceivedAt).min(Instant::compareTo).orElse(Instant.now());
        Instant maxTime = events.stream().map(OrderEvent::getReceivedAt).max(Instant::compareTo).orElse(Instant.now());
        long spanMinutes = Math.max(0, Duration.between(minTime, maxTime).toMinutes());

        ChronoUnit unit;
        DateTimeFormatter fmt;
        if (spanMinutes <= 120) {
            unit = ChronoUnit.MINUTES;
            fmt = MINUTE_FMT;
        } else if (spanMinutes <= 48 * 60) {
            unit = ChronoUnit.HOURS;
            fmt = HOUR_FMT;
        } else {
            unit = ChronoUnit.DAYS;
            fmt = DAY_FMT;
        }

        Map<Instant, long[]> buckets = new TreeMap<>();
        for (OrderEvent e : events) {
            Instant key = e.getReceivedAt().truncatedTo(unit);
            long[] counts = buckets.computeIfAbsent(key, k -> new long[3]); // [total, processed, failed]
            counts[0]++;
            if (e.getStatus() == EventProcessingStatus.PROCESSED) {
                counts[1]++;
            } else if (e.getStatus() == EventProcessingStatus.FAILED) {
                counts[2]++;
            }
        }

        List<Map<String, Object>> series = new ArrayList<>();
        for (Map.Entry<Instant, long[]> entry : buckets.entrySet()) {
            Map<String, Object> point = new LinkedHashMap<>();
            point.put("bucket", entry.getKey().toString());
            point.put("label", fmt.format(entry.getKey()));
            point.put("total", entry.getValue()[0]);
            point.put("processed", entry.getValue()[1]);
            point.put("failed", entry.getValue()[2]);
            series.add(point);
        }
        return series;
    }

    private Comparator<OrderEvent> buildComparator(String sortBy) {
        String key = sortBy == null ? "receivedAt" : sortBy.trim().toLowerCase(Locale.ROOT);
        return switch (key) {
            case "eventid", "id" -> Comparator.comparing(OrderEvent::getId, Comparator.nullsLast(Comparator.naturalOrder()));
            case "orderid" -> Comparator.comparing(OrderEvent::getOrderId, Comparator.nullsLast(Comparator.naturalOrder()));
            case "product" -> Comparator.comparing(e -> e.getProduct() == null ? "" : e.getProduct().toLowerCase(Locale.ROOT));
            case "quantity" -> Comparator.comparing(OrderEvent::getQuantity, Comparator.nullsLast(Comparator.naturalOrder()));
            case "producer" -> Comparator.comparing(e -> e.getProducerName() == null ? "" : e.getProducerName().toLowerCase(Locale.ROOT));
            case "status" -> Comparator.comparing(e -> e.getStatus().name());
            case "offset" -> Comparator.comparingLong(OrderEvent::getKafkaOffset);
            default -> Comparator.comparing(OrderEvent::getReceivedAt).thenComparing(OrderEvent::getId);
        };
    }

    private Double computeAverageProcessingTime(List<OrderEvent> events) {
        long sum = 0;
        int count = 0;
        for (OrderEvent e : events) {
            if (e.getProcessingTimeMs() != null) {
                sum += e.getProcessingTimeMs();
                count++;
            }
        }
        return count == 0 ? 0.0 : Math.round((sum * 10.0) / count) / 10.0;
    }

    private boolean contains(String haystack, String needle) {
        return haystack != null && haystack.toLowerCase(Locale.ROOT).contains(needle);
    }

    private String truncate(String value, int maxLen) {
        if (value == null) return "";
        return value.length() <= maxLen ? value : value.substring(0, maxLen);
    }

    private static final class ProducerAgg {
        final String username;
        final String name;
        long count;
        long totalQuantity;
        long processed;
        long failed;

        ProducerAgg(String username, String name) {
            this.username = username;
            this.name = name;
        }
    }
}
