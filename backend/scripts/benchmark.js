/**
 * Load & Benchmark Script for API Rate Limiter Gateway
 *
 * Usage:
 *   1. Start the backend server: npm start
 *   2. In another terminal: npm run benchmark
 *
 * Measures:
 * - Total requests sent & concurrency
 * - Allowed (200) vs Rate-Limited (429) counts
 * - Throughput (requests/sec)
 * - Latency percentiles (p50, p95, p99)
 */
const BASE_URL = process.env.GATEWAY_URL || "http://localhost:4000";
const TOTAL_REQUESTS = Number(process.env.TOTAL_REQUESTS) || 500;
const CONCURRENCY = Number(process.env.CONCURRENCY) || 25;
const API_KEY = process.env.API_KEY || "demo-free-tier";

async function sendOne() {
  const start = performance.now();
  const res = await fetch(`${BASE_URL}/gateway/orders`, {
    headers: { "x-api-key": API_KEY },
  });
  await res.text();
  const elapsedMs = performance.now() - start;
  return { status: res.status, elapsedMs };
}

async function runBenchmark() {
  console.log(`\nRunning benchmark against ${BASE_URL}/gateway/orders`);
  console.log(`API Key: ${API_KEY} | Total: ${TOTAL_REQUESTS} | Concurrency: ${CONCURRENCY}\n`);

  const latencies = [];
  let allowed = 0;
  let blocked = 0;
  let errors = 0;

  const tStart = performance.now();
  let index = 0;

  async function worker() {
    while (index < TOTAL_REQUESTS) {
      index += 1;
      try {
        const { status, elapsedMs } = await sendOne();
        latencies.push(elapsedMs);
        if (status === 200) allowed += 1;
        else if (status === 429) blocked += 1;
        else errors += 1;
      } catch {
        errors += 1;
      }
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  const totalSec = (performance.now() - tStart) / 1000;

  latencies.sort((a, b) => a - b);
  const pct = (p) => latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * p))] || 0;
  const rps = Math.round(TOTAL_REQUESTS / totalSec);

  console.log("=== Benchmark Results ===");
  console.log(`Duration      : ${totalSec.toFixed(2)} s`);
  console.log(`Throughput    : ${rps} req/sec`);
  console.log(`Allowed (200) : ${allowed}`);
  console.log(`Blocked (429) : ${blocked}`);
  console.log(`Other/Errors  : ${errors}`);
  console.log(`p50 Latency   : ${pct(0.5).toFixed(2)} ms`);
  console.log(`p95 Latency   : ${pct(0.95).toFixed(2)} ms`);
  console.log(`p99 Latency   : ${pct(0.99).toFixed(2)} ms\n`);
}

runBenchmark();
