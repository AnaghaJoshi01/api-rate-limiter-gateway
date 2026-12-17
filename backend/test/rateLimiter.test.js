import test from "node:test";
import assert from "node:assert/strict";
import { TokenBucketLimiter } from "../src/limiters/tokenBucket.js";
import { SlidingWindowLimiter } from "../src/limiters/slidingWindow.js";

test("TokenBucketLimiter allows burst up to capacity, then blocks and refills", () => {
  const limiter = new TokenBucketLimiter();
  const policy = { capacity: 3, refillRatePerSec: 1 };
  const t0 = 1_000_000;

  assert.equal(limiter.consume("k1", policy, t0).allowed, true);
  assert.equal(limiter.consume("k1", policy, t0).allowed, true);
  assert.equal(limiter.consume("k1", policy, t0).allowed, true);

  // 4th request at same timestamp should be blocked
  const blocked = limiter.consume("k1", policy, t0);
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.remaining, 0);
  assert.ok(blocked.retryAfterSec >= 1);

  // After 1.1 seconds, 1 token has refilled
  const afterRefill = limiter.consume("k1", policy, t0 + 1100);
  assert.equal(afterRefill.allowed, true);
});

test("SlidingWindowLimiter enforces exact window limit without boundary spikes", () => {
  const limiter = new SlidingWindowLimiter();
  const policy = { limit: 2, windowMs: 5000 };
  const t0 = 2_000_000;

  assert.equal(limiter.consume("k2", policy, t0).allowed, true);
  assert.equal(limiter.consume("k2", policy, t0 + 2000).allowed, true);

  // 3rd request at t0 + 4000 is still inside 5s window -> blocked
  const blocked = limiter.consume("k2", policy, t0 + 4000);
  assert.equal(blocked.allowed, false);

  // At t0 + 5001, the first request (t0) has expired -> allowed!
  const allowedAgain = limiter.consume("k2", policy, t0 + 5001);
  assert.equal(allowedAgain.allowed, true);
});
