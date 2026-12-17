/**
 * Token Bucket Rate Limiter
 *
 * Concept:
 * - Each API key has a "bucket" that holds up to `capacity` tokens.
 * - Tokens are added continuously at `refillRatePerSec` tokens/second.
 * - Each incoming request consumes 1 token.
 * - If at least 1 token is available, the request is allowed; otherwise it is rejected (429).
 *
 * Why interviewers like it:
 * - Allows short bursts up to `capacity` while enforcing a steady long-term average rate.
 * - O(1) time and O(1) memory per key (lazy refill calculated on demand—no background timers needed).
 */
export class TokenBucketLimiter {
  constructor() {
    /** @type {Map<string, { tokens: number, lastRefillMs: number }>} */
    this.buckets = new Map();
  }

  /**
   * Check whether a request for `key` should be allowed.
   * @param {string} key - Identifier (e.g., API key or IP)
   * @param {{ capacity: number, refillRatePerSec: number }} policy
   * @param {number} [nowMs=Date.now()]
   */
  consume(key, policy, nowMs = Date.now()) {
    const capacity = Math.max(1, Number(policy.capacity) || 10);
    const refillRatePerSec = Math.max(0.01, Number(policy.refillRatePerSec) || 2);

    let bucket = this.buckets.get(key);
    if (!bucket) {
      bucket = { tokens: capacity, lastRefillMs: nowMs };
      this.buckets.set(key, bucket);
    }

    // Lazily refill tokens based on elapsed time since last request
    const elapsedSec = Math.max(0, (nowMs - bucket.lastRefillMs) / 1000);
    const refilled = bucket.tokens + elapsedSec * refillRatePerSec;
    bucket.tokens = Math.min(capacity, refilled);
    bucket.lastRefillMs = nowMs;

    if (bucket.tokens >= 1) {
      bucket.tokens -= 1;
      const remaining = Math.floor(bucket.tokens);
      const secondsToFull = (capacity - bucket.tokens) / refillRatePerSec;
      return {
        allowed: true,
        limit: capacity,
        remaining,
        resetAfterSec: Math.ceil(secondsToFull),
        retryAfterSec: 0,
      };
    }

    // Not enough tokens: compute how long until 1 full token is available
    const missingTokens = 1 - bucket.tokens;
    const retryAfterSec = Math.ceil(missingTokens / refillRatePerSec);

    return {
      allowed: false,
      limit: capacity,
      remaining: 0,
      resetAfterSec: retryAfterSec,
      retryAfterSec,
    };
  }

  reset(key) {
    if (key) {
      this.buckets.delete(key);
    } else {
      this.buckets.clear();
    }
  }
}
