package com.example.order_service.controller;

import com.example.order_service.dto.OrderEventDto;
import com.example.order_service.service.OrderConsumer;
import com.example.order_service.service.OrderEventBroadcaster;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.security.access.prepost.PreAuthorize;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.Map;

/**
 * Consumer-only endpoints for receiving Kafka order events in real time via SSE,
 * querying persisted event history, inspecting event details, and loading analytics.
 * Protected by both SecurityConfig and @PreAuthorize so only ROLE_CONSUMER may access.
 */
@RestController
@RequestMapping("/api/consumer")
@PreAuthorize("hasRole('CONSUMER')")
public class ConsumerController {

    private final OrderEventBroadcaster broadcaster;
    private final OrderConsumer orderConsumer;

    public ConsumerController(OrderEventBroadcaster broadcaster, OrderConsumer orderConsumer) {
        this.broadcaster = broadcaster;
        this.orderConsumer = orderConsumer;
    }

    /**
     * GET /api/consumer/events - Real-time Server-Sent Events (SSE) stream.
     */
    @GetMapping(value = "/events", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
    public SseEmitter streamOrderEvents() {
        return broadcaster.subscribe();
    }

    /**
     * GET /api/consumer/events/history - Persisted Kafka events with optional search, filter, and sorting.
     */
    @GetMapping("/events/history")
    public List<OrderEventDto> getEventHistory(
            @RequestParam(required = false) String search,
            @RequestParam(required = false) String status,
            @RequestParam(required = false) String producer,
            @RequestParam(required = false, defaultValue = "receivedAt") String sortBy,
            @RequestParam(required = false, defaultValue = "desc") String sortDir,
            @RequestParam(required = false) Integer limit) {
        return orderConsumer.getEvents(search, status, producer, sortBy, sortDir, limit);
    }

    /**
     * GET /api/consumer/events/{eventId} - Full details and raw JSON payload for a single event.
     */
    @GetMapping("/events/{eventId}")
    public ResponseEntity<?> getEventDetails(@PathVariable long eventId) {
        return orderConsumer.getEventById(eventId)
                .<ResponseEntity<?>>map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.status(HttpStatus.NOT_FOUND)
                        .body(Map.of("error", "Order event not found with ID " + eventId + ".")));
    }

    /**
     * GET /api/consumer/status - Summary of Kafka consumer group metrics and persisted counts.
     */
    @GetMapping("/status")
    public Map<String, Object> getConsumerStatus() {
        return orderConsumer.getConsumerStatus();
    }

    /**
     * GET /api/consumer/analytics - Dynamic DB-backed analytics for dashboard KPIs and charts.
     */
    @GetMapping("/analytics")
    public Map<String, Object> getAnalytics() {
        return orderConsumer.getAnalytics();
    }
}
