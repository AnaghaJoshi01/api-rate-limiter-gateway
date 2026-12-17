/**
 * Sliding Window Log Rate Limiter
 *
 * Concept:
 * - Stores timestamps of recent allowed requests per API key.
 * - On each request, evicts timestamps older than `windowMs` from `nowMs`.
 * - If the number of remaining timestamps is `< limit`, the request is allowed and recorded.
 * - Otherwise, the request is rejected (429) with `Retry-After` based on the oldest timestamp.
 *
 * Why interviewers like it:
 * - Eliminates the "boundary spike" bug of Fixed Window counters (where 2x limit can pass at a window edge).
 * - Exact per-request precision; O(k) memory where k <= limit.
 */
export class SlidingWindowLimiter {
  constructor() {
    /** @type {Map<string, number[]>} */
    this.logs = new Map();
  }

  /**
   * Check whether a request for `key` should be allowed.
   * @param {string} key - Identifier (e.g., API key)
   * @param {{ limit: number, windowMs: number }} policy
   * @param {number} [nowMs=Date.now()]
   */
  consume(key, policy, nowMs = Date.now()) {
    const limit = Math.max(1, Number(policy.limit) || 10);
    const windowMs = Math.max(1000, Number(policy.windowMs) || 10000);
    const windowStart = nowMs - windowMs;

    let timestamps = this.logs.get(key);
    if (!timestamps) {
      timestamps = [];
      this.logs.set(key, timestamps);
    }

    // Evict timestamps that have fallen outside the sliding window
    while (timestamps.length > 0 && timestamps[0] <= windowStart) {
      timestamps.shift();
    }

    if (timestamps.length < limit) {
      timestamps.push(nowMs);
      const remaining = limit - timestamps.length;
      const oldest = timestamps[0];
      const resetAfterSec = Math.ceil((oldest + windowMs - nowMs) / 1000);
      return {
        allowed: true,
        limit,
        remaining,
        resetAfterSec: Math.max(1, resetAfterSec),
        retryAfterSec: 0,
      };
    }

    // Window is full: next slot opens when the oldest timestamp expires
    const oldest = timestamps[0];
    const waitMs = Math.max(0, oldest + windowMs - nowMs);
    const retryAfterSec = Math.max(1, Math.ceil(waitMs / 1000));

    return {
      allowed: false,
      limit,
      remaining: 0,
      resetAfterSec: retryAfterSec,
      retryAfterSec,
    };
  }

  reset(key) {
    if (key) {
      this.logs.delete(key);
    } else {
      this.logs.clear();
    }
  }
}
