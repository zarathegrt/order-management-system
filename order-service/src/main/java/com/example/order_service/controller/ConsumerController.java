package com.example.order_service.controller;

import com.example.order_service.dto.OrderEventDto;
import com.example.order_service.service.OrderConsumer;
import com.example.order_service.service.OrderEventBroadcaster;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.util.List;
import java.util.Map;

/**
 * Consumer-only endpoints for receiving Kafka order events in real time via SSE.
 * Protected by SecurityConfig: only users with ROLE_CONSUMER may access these routes.
 */
@RestController
@RequestMapping("/api/consumer")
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
     * GET /api/consumer/events/history - Recent messages already consumed from Kafka.
     */
    @GetMapping("/events/history")
    public List<OrderEventDto> getEventHistory() {
        return broadcaster.getRecentEvents();
    }

    /**
     * GET /api/consumer/status - Summary of Kafka consumer group metrics.
     */
    @GetMapping("/status")
    public Map<String, Object> getConsumerStatus() {
        return orderConsumer.getConsumerStatus();
    }
}
