import { TokenBucketLimiter } from "./tokenBucket.js";
import { SlidingWindowLimiter } from "./slidingWindow.js";

export const ALGORITHMS = {
  TOKEN_BUCKET: "token-bucket",
  SLIDING_WINDOW: "sliding-window",
};

export class RateLimiterEngine {
  constructor() {
    this.tokenBucket = new TokenBucketLimiter();
    this.slidingWindow = new SlidingWindowLimiter();
  }

  /**
   * Evaluate a request against the configured algorithm and policy.
   * @param {string} key
   * @param {object} policy
   * @param {number} [nowMs]
   */
  check(key, policy, nowMs = Date.now()) {
    if (policy.algorithm === ALGORITHMS.SLIDING_WINDOW) {
      return this.slidingWindow.consume(key, policy, nowMs);
    }
    return this.tokenBucket.consume(key, policy, nowMs);
  }

  resetKey(key) {
    this.tokenBucket.reset(key);
    this.slidingWindow.reset(key);
  }
}
