/**
 * Real-time Traffic Analytics Tracker
 *
 * Tracks:
 * - Total, allowed (2xx), and blocked (429) request counts
 * - Per-API-key and per-route breakdowns
 * - Latency samples (avg, p50, p95)
 * - Per-second time-series buckets (last 60 seconds)
 * - Recent request log ring buffer (last 100 requests)
 */
export class TrafficAnalyticsTracker {
  constructor() {
    this.reset();
  }

  reset() {
    this.totalRequests = 0;
    this.allowedRequests = 0;
    this.blockedRequests = 0;
    this.latencySamples = []; // keep last 500 samples for percentile calculation
    this.byKey = new Map();
    this.byRoute = new Map();
    this.perSecondBuckets = new Map(); // epochSec -> { ts, allowed, blocked }
    this.recentLogs = [];
  }

  record({ apiKey, route, method, algorithm, status, allowed, remaining, limit, latencyMs }) {
    const nowMs = Date.now();
    const epochSec = Math.floor(nowMs / 1000);

    this.totalRequests += 1;
    if (allowed) {
      this.allowedRequests += 1;
    } else {
      this.blockedRequests += 1;
    }

    // Track latency (bounded ring buffer of 500)
    this.latencySamples.push(latencyMs);
    if (this.latencySamples.length > 500) {
      this.latencySamples.shift();
    }

    // Per-key aggregation
    const keyStat = this.byKey.get(apiKey) || {
      apiKey,
      total: 0,
      allowed: 0,
      blocked: 0,
    };
    keyStat.total += 1;
    if (allowed) keyStat.allowed += 1;
    else keyStat.blocked += 1;
    this.byKey.set(apiKey, keyStat);

    // Per-route aggregation
    const routeStat = this.byRoute.get(route) || {
      route,
      total: 0,
      allowed: 0,
      blocked: 0,
    };
    routeStat.total += 1;
    if (allowed) routeStat.allowed += 1;
    else routeStat.blocked += 1;
    this.byRoute.set(route, routeStat);

    // Per-second time series (keep last 60 seconds)
    const bucket = this.perSecondBuckets.get(epochSec) || {
      epochSec,
      label: new Date(epochSec * 1000).toLocaleTimeString("en-US", {
        hour12: false,
        minute: "2-digit",
        second: "2-digit",
      }),
      allowed: 0,
      blocked: 0,
    };
    if (allowed) bucket.allowed += 1;
    else bucket.blocked += 1;
    this.perSecondBuckets.set(epochSec, bucket);

    // Prune buckets older than 60s
    const cutoffSec = epochSec - 60;
    for (const sec of this.perSecondBuckets.keys()) {
      if (sec < cutoffSec) {
        this.perSecondBuckets.delete(sec);
      }
    }

    // Recent log entry (newest first, capped at 100)
    this.recentLogs.unshift({
      id: `${nowMs}-${Math.random().toString(36).slice(2, 7)}`,
      timestamp: new Date(nowMs).toISOString(),
      apiKey,
      method,
      route,
      algorithm,
      status,
      allowed,
      remaining,
      limit,
      latencyMs: Number(latencyMs.toFixed(2)),
    });
    if (this.recentLogs.length > 100) {
      this.recentLogs.pop();
    }
  }

  getLatencyStats() {
    if (this.latencySamples.length === 0) {
      return { avgMs: 0, p50Ms: 0, p95Ms: 0 };
    }
    const sorted = [...this.latencySamples].sort((a, b) => a - b);
    const sum = sorted.reduce((acc, v) => acc + v, 0);
    const p50Index = Math.floor(sorted.length * 0.5);
    const p95Index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));

    return {
      avgMs: Number((sum / sorted.length).toFixed(2)),
      p50Ms: Number(sorted[p50Index].toFixed(2)),
      p95Ms: Number(sorted[p95Index].toFixed(2)),
    };
  }

  getSummary() {
    const nowSec = Math.floor(Date.now() / 1000);
    const timeline = [];
    // Build a continuous 30-second window so the chart never has gaps
    for (let sec = nowSec - 29; sec <= nowSec; sec += 1) {
      const existing = this.perSecondBuckets.get(sec);
      timeline.push(
        existing || {
          epochSec: sec,
          label: new Date(sec * 1000).toLocaleTimeString("en-US", {
            hour12: false,
            minute: "2-digit",
            second: "2-digit",
          }),
          allowed: 0,
          blocked: 0,
        }
      );
    }

    const blockRate =
      this.totalRequests > 0
        ? Number(((this.blockedRequests / this.totalRequests) * 100).toFixed(1))
        : 0;

    return {
      totals: {
        totalRequests: this.totalRequests,
        allowedRequests: this.allowedRequests,
        blockedRequests: this.blockedRequests,
        blockRatePercent: blockRate,
      },
      latency: this.getLatencyStats(),
      byKey: Array.from(this.byKey.values()),
      byRoute: Array.from(this.byRoute.values()),
      timeline,
      recentLogs: this.recentLogs.slice(0, 40),
    };
  }
}
