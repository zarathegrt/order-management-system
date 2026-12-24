import { useState } from "react";

/**
 * Dependency-free responsive SVG charts tuned to OrderFlow's navy & blue SaaS palette.
 * All values come directly from backend /api/consumer/analytics responses.
 */

export function EventsOverTimeChart({ data = [], height = 220 }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!data || data.length === 0) {
    return (
      <div className="chart-empty" style={{ height }}>
        <p className="chart-empty-title">No time-series data yet</p>
        <p className="chart-empty-desc">
          Incoming Kafka order events will populate this trend automatically.
        </p>
      </div>
    );
  }

  const width = 640;
  const padLeft = 40;
  const padRight = 20;
  const padTop = 18;
  const padBottom = 34;
  const innerW = width - padLeft - padRight;
  const innerH = height - padTop - padBottom;

  const maxVal = Math.max(1, ...data.map((d) => d.total || 0));
  const yTicks = 4;
  const stepX = data.length === 1 ? 0 : innerW / (data.length - 1);

  const points = data.map((d, i) => {
    const x = data.length === 1 ? padLeft + innerW / 2 : padLeft + i * stepX;
    const y = padTop + innerH - ((d.total || 0) / maxVal) * innerH;
    return { x, y, ...d };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(" ");

  const areaPath =
    points.length === 1
      ? `M ${(points[0].x - 24).toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${(points[0].x - 24).toFixed(1)} ${points[0].y.toFixed(1)} L ${(points[0].x + 24).toFixed(1)} ${points[0].y.toFixed(1)} L ${(points[0].x + 24).toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`
      : `${linePath} L ${points[points.length - 1].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} L ${points[0].x.toFixed(1)} ${(padTop + innerH).toFixed(1)} Z`;

  const labelStep = Math.max(1, Math.ceil(data.length / 7));

  return (
    <div className="chart-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="chart-svg"
        role="img"
        aria-label="Events received over time"
      >
        <defs>
          <linearGradient id="orderflowAreaGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#2563eb" stopOpacity="0.22" />
            <stop offset="100%" stopColor="#2563eb" stopOpacity="0.01" />
          </linearGradient>
        </defs>

        {/* Horizontal gridlines & Y labels */}
        {Array.from({ length: yTicks + 1 }).map((_, idx) => {
          const val = Math.round((maxVal * (yTicks - idx)) / yTicks);
          const y = padTop + (innerH * idx) / yTicks;
          return (
            <g key={idx}>
              <line
                x1={padLeft}
                y1={y}
                x2={width - padRight}
                y2={y}
                stroke="#e2e8f0"
                strokeDasharray={idx === yTicks ? undefined : "3 4"}
              />
              <text
                x={padLeft - 8}
                y={y + 4}
                textAnchor="end"
                className="chart-axis-text"
              >
                {val}
              </text>
            </g>
          );
        })}

        {/* Area fill */}
        <path d={areaPath} fill="url(#orderflowAreaGrad)" />

        {/* Main line */}
        {points.length > 1 && (
          <path
            d={linePath}
            fill="none"
            stroke="#2563eb"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Data points & interactive targets */}
        {points.map((p, i) => {
          const isHovered = hoveredIdx === i;
          return (
            <g
              key={p.bucket || i}
              onMouseEnter={() => setHoveredIdx(i)}
              onMouseLeave={() => setHoveredIdx(null)}
              style={{ cursor: "pointer" }}
            >
              {isHovered && (
                <line
                  x1={p.x}
                  y1={padTop}
                  x2={p.x}
                  y2={padTop + innerH}
                  stroke="#93c5fd"
                  strokeDasharray="3 3"
                />
              )}
              <circle
                cx={p.x}
                cy={p.y}
                r={isHovered ? 6 : 4}
                fill={isHovered ? "#1d4ed8" : "#2563eb"}
                stroke="#ffffff"
                strokeWidth="2"
              />
              <circle cx={p.x} cy={p.y} r="14" fill="transparent" />
              {(i % labelStep === 0 || i === points.length - 1) && (
                <text
                  x={p.x}
                  y={height - 10}
                  textAnchor="middle"
                  className="chart-axis-text"
                >
                  {p.label}
                </text>
              )}
            </g>
          );
        })}
      </svg>

      {hoveredIdx !== null && points[hoveredIdx] && (
        <div className="chart-tooltip-bar">
          <strong>{points[hoveredIdx].label}</strong>
          <span>Total: {points[hoveredIdx].total}</span>
          <span className="text-success">Processed: {points[hoveredIdx].processed}</span>
          {points[hoveredIdx].failed > 0 && (
            <span className="text-danger">Failed: {points[hoveredIdx].failed}</span>
          )}
        </div>
      )}
    </div>
  );
}

export function StatusBreakdownChart({ breakdown = {}, total = 0 }) {
  const processed = breakdown.PROCESSED || 0;
  const pending = breakdown.PENDING || 0;
  const failed = breakdown.FAILED || 0;

  const items = [
    { label: "Processed", value: processed, color: "#2563eb" },
    { label: "Pending", value: pending, color: "#f59e0b" },
    { label: "Failed", value: failed, color: "#dc2626" },
  ];

  const radius = 56;
  const strokeWidth = 14;
  const circumference = 2 * Math.PI * radius;

  let cumulative = 0;

  return (
    <div className="donut-layout">
      <div className="donut-svg-wrap">
        <svg viewBox="0 0 144 144" className="donut-svg" role="img" aria-label="Event status breakdown">
          <circle
            cx="72"
            cy="72"
            r={radius}
            fill="none"
            stroke="#e2e8f0"
            strokeWidth={strokeWidth}
          />
          {total > 0 &&
            items.map((item) => {
              if (item.value <= 0) return null;
              const fraction = item.value / total;
              const dash = fraction * circumference;
              const offset = -cumulative * circumference;
              cumulative += fraction;
              return (
                <circle
                  key={item.label}
                  cx="72"
                  cy="72"
                  r={radius}
                  fill="none"
                  stroke={item.color}
                  strokeWidth={strokeWidth}
                  strokeDasharray={`${dash} ${circumference}`}
                  strokeDashoffset={offset}
                  transform="rotate(-90 72 72)"
                  strokeLinecap="butt"
                />
              );
            })}
        </svg>
        <div className="donut-center">
          <span className="donut-total">{total}</span>
          <span className="donut-caption">Events</span>
        </div>
      </div>

      <div className="donut-legend">
        {items.map((item) => {
          const pct = total > 0 ? Math.round((item.value / total) * 1000) / 10 : 0;
          return (
            <div className="donut-legend-row" key={item.label}>
              <div className="donut-legend-label">
                <span
                  className="donut-legend-dot"
                  style={{ backgroundColor: item.color }}
                />
                <span>{item.label}</span>
              </div>
              <div className="donut-legend-val">
                <strong>{item.value}</strong>
                <span>{pct}%</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function OrdersByProducerChart({ producers = [] }) {
  if (!producers || producers.length === 0) {
    return (
      <div className="chart-empty" style={{ height: 180 }}>
        <p className="chart-empty-title">No producer activity yet</p>
        <p className="chart-empty-desc">
          Orders published by Producers will be grouped and ranked here.
        </p>
      </div>
    );
  }

  const maxCount = Math.max(1, ...producers.map((p) => p.count || 0));

  return (
    <div className="bar-chart-list">
      {producers.map((p) => {
        const pct = Math.max(4, ((p.count || 0) / maxCount) * 100);
        return (
          <div className="bar-row" key={p.producerUsername}>
            <div className="bar-row-head">
              <div className="bar-producer-info">
                <span className="bar-producer-name">{p.producerName}</span>
                <span className="bar-producer-user">@{p.producerUsername}</span>
              </div>
              <div className="bar-producer-stats">
                <strong>{p.count}</strong> {p.count === 1 ? "event" : "events"}
                <span className="bar-sep">·</span>
                <span>{p.totalQuantity} units</span>
              </div>
            </div>
            <div className="bar-track">
              <div className="bar-fill" style={{ width: `${pct}%` }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function ProcessingTimeMetrics({ metrics = {} }) {
  const avgMs = metrics.avgMs ?? 0;
  const minMs = metrics.minMs ?? 0;
  const maxMs = metrics.maxMs ?? 0;
  const samples = metrics.sampleCount ?? 0;

  const avgPct = maxMs > minMs ? Math.min(100, Math.max(0, ((avgMs - minMs) / (maxMs - minMs)) * 100)) : 50;

  return (
    <div className="latency-panel">
      <div className="latency-kpi-grid">
        <div className="latency-kpi">
          <span className="latency-label">Average</span>
          <span className="latency-val">{samples > 0 ? `${avgMs} ms` : "--"}</span>
        </div>
        <div className="latency-kpi">
          <span className="latency-label">Minimum</span>
          <span className="latency-val">{samples > 0 ? `${minMs} ms` : "--"}</span>
        </div>
        <div className="latency-kpi">
          <span className="latency-label">Maximum</span>
          <span className="latency-val">{samples > 0 ? `${maxMs} ms` : "--"}</span>
        </div>
      </div>

      <div className="latency-bar-wrap">
        <div className="latency-track">
          <div className="latency-range" style={{ width: samples > 0 ? "100%" : "0%" }} />
          {samples > 0 && (
            <span
              className="latency-marker"
              style={{ left: `${avgPct}%` }}
              title={`Average: ${avgMs} ms`}
            />
          )}
        </div>
        <div className="latency-axis">
          <span>Min: {samples > 0 ? `${minMs} ms` : "--"}</span>
          <span>{samples} processed {samples === 1 ? "sample" : "samples"}</span>
          <span>Max: {samples > 0 ? `${maxMs} ms` : "--"}</span>
        </div>
      </div>
    </div>
  );
}
