/**
 * Express Rate Limiter Gateway Middleware
 *
 * 1. Extracts `x-api-key` header (or `?apiKey=` query param for easy browser testing).
 * 2. Looks up the client's policy in `keyStore`.
 * 3. Evaluates the request via `limiterEngine` (Token Bucket or Sliding Window).
 * 4. Sets standard HTTP headers:
 *    - X-RateLimit-Limit
 *    - X-RateLimit-Remaining
 *    - X-RateLimit-Reset
 *    - Retry-After (only on HTTP 429)
 * 5. Records the request outcome & latency in `analyticsTracker`.
 */
export function createRateLimitMiddleware({ keyStore, limiterEngine, analyticsTracker }) {
  return function rateLimitMiddleware(req, res, next) {
    const startNs = process.hrtime.bigint();
    const apiKey = (req.header("x-api-key") || req.query.apiKey || "").toString().trim();

    if (!apiKey) {
      return res.status(401).json({
        error: "Missing API key",
        hint: "Pass your key in the x-api-key header (e.g. demo-free-tier).",
      });
    }

    const policy = keyStore.get(apiKey);
    if (!policy) {
      return res.status(403).json({
        error: "Invalid API key",
        apiKey,
      });
    }

    if (!policy.enabled) {
      return res.status(403).json({
        error: "API key is disabled",
        apiKey,
      });
    }

    const result = limiterEngine.check(apiKey, policy);
    const elapsedMs = Number(process.hrtime.bigint() - startNs) / 1e6;

    // Attach standard rate-limit headers
    res.setHeader("X-RateLimit-Limit", String(result.limit));
    res.setHeader("X-RateLimit-Remaining", String(result.remaining));
    res.setHeader("X-RateLimit-Reset", String(result.resetAfterSec));
    res.setHeader("X-RateLimit-Algorithm", policy.algorithm);

    if (!result.allowed) {
      res.setHeader("Retry-After", String(result.retryAfterSec));

      analyticsTracker.record({
        apiKey,
        route: req.path,
        method: req.method,
        algorithm: policy.algorithm,
        status: 429,
        allowed: false,
        remaining: 0,
        limit: result.limit,
        latencyMs: elapsedMs,
      });

      return res.status(429).json({
        error: "Too Many Requests",
        algorithm: policy.algorithm,
        limit: result.limit,
        remaining: 0,
        retryAfterSec: result.retryAfterSec,
      });
    }

    // Allowed: record after response finishes so we capture full gateway latency
    res.on("finish", () => {
      const totalMs = Number(process.hrtime.bigint() - startNs) / 1e6;
      analyticsTracker.record({
        apiKey,
        route: req.path,
        method: req.method,
        algorithm: policy.algorithm,
        status: res.statusCode,
        allowed: true,
        remaining: result.remaining,
        limit: result.limit,
        latencyMs: totalMs,
      });
    });

    next();
  };
}
