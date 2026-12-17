# api-rate-limiter-gateway

An HTTP API gateway and rate-limiting service built with Node.js, Express, and React. It sits in front of upstream routes, enforces per-API-key quotas using **Token Bucket** or **Sliding Window Log** algorithms, attaches standard `X-RateLimit-*` headers, and exposes traffic metrics in a local web console.

## Why This Exists

Most beginner rate-limiter tutorials wrap `express-rate-limit` in 5 lines of code. This project implements the core limiting algorithms from scratch to explore:
- **Burst tolerance vs. strictness:** Token Bucket allows short bursts up to `capacity` while smoothing long-term throughput; Sliding Window Log prevents the 2x boundary-spike bug of Fixed Window counters.
- **Lazy O(1) refill:** Instead of running `setInterval` timers for every API key, Token Bucket computes refilled tokens on-demand from `(now - lastRefillMs) * refillRatePerSec`.
- **Standard HTTP backpressure:** Rejected requests return `429 Too Many Requests` with `Retry-After` so clients know how long to back off.

## Architecture

```
Client Request (x-api-key)
        │
        ▼
┌───────────────────────────────┐
│   rateLimitMiddleware         │
│   1. Validate key & policy    │
│   2. Run TokenBucket /        │
│      SlidingWindow check      │
│   3. Set X-RateLimit-*        │
└───────┬───────────────┬───────┘
        │ Allowed       │ Quota Exceeded
        ▼               ▼
  Upstream Route     429 Too Many Requests
  (/gateway/*)       (+ Retry-After header)
        │               │
        └───────┬───────┘
                ▼
     TrafficAnalyticsTracker
     (p50/p95 latency, per-key &
      30s rolling window stats)
```

## Quick Start

Requires Node.js 20+.

**1. Start the gateway server (port 4000)**
```bash
cd backend
npm install
npm start
```

**2. Start the web console (port 5173)**
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

## Example Request

```bash
curl -i -H "x-api-key: demo-free-tier" http://localhost:4000/gateway/orders
```

Response headers:
```http
HTTP/1.1 200 OK
X-RateLimit-Limit: 10
X-RateLimit-Remaining: 9
X-RateLimit-Reset: 1
X-RateLimit-Algorithm: token-bucket
```

When the quota is exhausted:
```http
HTTP/1.1 429 Too Many Requests
Retry-After: 1
```
```json
{
  "error": "Too Many Requests",
  "algorithm": "token-bucket",
  "limit": 10,
  "remaining": 0,
  "retryAfterSec": 1
}
```

## Tests & Benchmark

Run unit tests (`node --test`):
```bash
cd backend
npm test
```

Run the concurrent load benchmark (with the backend running on port 4000):
```bash
cd backend
npm run benchmark
```

Measured locally on Windows 11 (Node.js v26.15.0, `500` requests, `25` concurrent workers, key `demo-free-tier` with capacity `10`):

| Metric | Value |
| :--- | :--- |
| Duration | 0.15 s |
| Throughput | 3,280 req/sec |
| Allowed (`200`) | 10 |
| Rate-Limited (`429`) | 490 |
| Errors | 0 |
| p50 Latency | 4.37 ms |
| p95 Latency | 21.97 ms |
| p99 Latency | 35.40 ms |

## Limitations & Trade-offs

- **Single-node state:** Rate-limit buckets, sliding window logs, and API keys are stored in-memory (`Map`). Restarting the server resets counters.
- **Horizontal scaling:** Running multiple gateway instances behind a load balancer would require moving state to **Redis** using atomic Lua scripts (to avoid read-modify-write race conditions).
- **Sliding Window memory:** Sliding Window Log stores up to `limit` timestamps per active key (`O(limit)` memory), whereas Token Bucket is `O(1)` per key.
