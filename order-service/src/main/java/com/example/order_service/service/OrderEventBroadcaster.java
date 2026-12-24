package com.example.order_service.service;

import com.example.order_service.dto.OrderEventDto;
import org.springframework.stereotype.Service;
import org.springframework.web.servlet.mvc.method.annotation.SseEmitter;

import java.io.IOException;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Deque;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ConcurrentLinkedDeque;
import java.util.concurrent.CopyOnWriteArrayList;

/**
 * Manages live Server-Sent Events (SSE) subscriptions for authenticated Consumer dashboards
 * and broadcasts order events consumed from Kafka topic "orders".
 */
@Service
public class OrderEventBroadcaster {

    private static final int MAX_HISTORY = 100;

    private final List<SseEmitter> emitters = new CopyOnWriteArrayList<>();
    private final Deque<OrderEventDto> recentEvents = new ConcurrentLinkedDeque<>();

    public SseEmitter subscribe() {
        // 0L disables server-side timeout so the live consumer dashboard stays connected
        SseEmitter emitter = new SseEmitter(0L);
        emitters.add(emitter);

        emitter.onCompletion(() -> emitters.remove(emitter));
        emitter.onTimeout(() -> {
            emitters.remove(emitter);
            emitter.complete();
        });
        emitter.onError(ex -> emitters.remove(emitter));

        try {
            emitter.send(SseEmitter.event()
                    .name("connected")
                    .data(Map.of(
                            "status", "connected",
                            "timestamp", Instant.now().toString()
                    )));
        } catch (IOException | IllegalStateException ex) {
            emitters.remove(emitter);
        }

        return emitter;
    }

    public void broadcast(OrderEventDto event) {
        recentEvents.removeIf(existing -> existing.eventId() == event.eventId());
        recentEvents.addFirst(event);
        while (recentEvents.size() > MAX_HISTORY) {
            recentEvents.pollLast();
        }

        for (SseEmitter emitter : emitters) {
            try {
                emitter.send(SseEmitter.event()
                        .name("order-event")
                        .id(String.valueOf(event.eventId()))
                        .data(event));
            } catch (IOException | IllegalStateException ex) {
                emitters.remove(emitter);
                emitter.complete();
            }
        }
    }

    public List<OrderEventDto> getRecentEvents() {
        return new ArrayList<>(recentEvents);
    }

    public int getActiveSubscriberCount() {
        return emitters.size();
    }
}
