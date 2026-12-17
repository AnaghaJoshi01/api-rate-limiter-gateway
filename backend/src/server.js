import express from "express";
import cors from "cors";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { RateLimiterEngine } from "./limiters/index.js";
import { ApiKeyStore } from "./store/apiKeyStore.js";
import { TrafficAnalyticsTracker } from "./analytics/tracker.js";
import { createRateLimitMiddleware } from "./middleware/rateLimitMiddleware.js";

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json());

  const keyStore = new ApiKeyStore();
  const limiterEngine = new RateLimiterEngine();
  const analyticsTracker = new TrafficAnalyticsTracker();

  // Health check
  app.get("/health", (_req, res) => {
    res.json({ status: "ok", uptimeSec: Math.round(process.uptime()) });
  });

  // ---------------------------------------------------------------------------
  // Admin & Analytics API (used by the React Dashboard)
  // ---------------------------------------------------------------------------
  app.get("/api/analytics", (_req, res) => {
    res.json(analyticsTracker.getSummary());
  });

  app.post("/api/analytics/reset", (_req, res) => {
    analyticsTracker.reset();
    res.json({ ok: true });
  });

  app.get("/api/keys", (_req, res) => {
    res.json({ keys: keyStore.list() });
  });

  app.post("/api/keys", (req, res) => {
    try {
      const created = keyStore.create(req.body || {});
      res.status(201).json({ key: created });
    } catch (err) {
      res.status(400).json({ error: err.message });
    }
  });

  app.patch("/api/keys/:apiKey", (req, res) => {
    const updated = keyStore.update(req.params.apiKey, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: "API key not found" });
    }
    // Reset limiter state for this key so new policy takes effect cleanly
    limiterEngine.resetKey(req.params.apiKey);
    res.json({ key: updated });
  });

  app.delete("/api/keys/:apiKey", (req, res) => {
    const deleted = keyStore.delete(req.params.apiKey);
    if (!deleted) {
      return res.status(404).json({ error: "API key not found" });
    }
    limiterEngine.resetKey(req.params.apiKey);
    res.json({ ok: true });
  });

  // ---------------------------------------------------------------------------
  // Rate-Limited Gateway Routes (protected by our Rate Limiter Middleware)
  // ---------------------------------------------------------------------------
  const gatewayRouter = express.Router();
  gatewayRouter.use(
    createRateLimitMiddleware({ keyStore, limiterEngine, analyticsTracker })
  );

  // Simulated upstream microservice endpoints
  gatewayRouter.get("/orders", (req, res) => {
    res.json({
      service: "orders-service",
      data: [
        { id: "ORD-101", item: "Mechanical Keyboard", amount: 3499 },
        { id: "ORD-102", item: "USB-C Hub", amount: 1299 },
      ],
      apiKey: req.header("x-api-key") || req.query.apiKey,
    });
  });

  gatewayRouter.get("/users", (req, res) => {
    res.json({
      service: "users-service",
      data: { activeUsers: 1420, region: "ap-south-1" },
      apiKey: req.header("x-api-key") || req.query.apiKey,
    });
  });

  gatewayRouter.get("/search", (req, res) => {
    res.json({
      service: "search-service",
      query: req.query.q || "default",
      hits: 42,
    });
  });

  // Catch-all for any custom /gateway/* path
  gatewayRouter.all("/*", (req, res) => {
    res.json({
      service: "upstream-echo",
      method: req.method,
      path: req.path,
      timestamp: new Date().toISOString(),
    });
  });

  app.use("/gateway", gatewayRouter);

  return { app, keyStore, limiterEngine, analyticsTracker };
}

// Start server only when executed directly (not when imported in tests)
const isMainModule =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  const PORT = Number(process.env.PORT) || 4000;
  const { app } = createApp();
  app.listen(PORT, () => {
    console.log(`API Rate Limiter Gateway running on http://localhost:${PORT}`);
  });
}
