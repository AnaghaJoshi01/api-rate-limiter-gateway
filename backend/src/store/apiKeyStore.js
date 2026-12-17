import { ALGORITHMS } from "../limiters/index.js";

/**
 * In-memory API Key & Policy Store.
 * Pre-seeded with 3 realistic client keys so the gateway works immediately out of the box.
 */
export class ApiKeyStore {
  constructor() {
    this.keys = new Map();
    this.seedDefaults();
  }

  seedDefaults() {
    const defaults = [
      {
        apiKey: "demo-free-tier",
        name: "Free Tier Client",
        enabled: true,
        algorithm: ALGORITHMS.TOKEN_BUCKET,
        capacity: 10,
        refillRatePerSec: 1,
        limit: 10,
        windowMs: 10000,
        createdAt: new Date().toISOString(),
      },
      {
        apiKey: "demo-pro-tier",
        name: "Pro Tier Client",
        enabled: true,
        algorithm: ALGORITHMS.TOKEN_BUCKET,
        capacity: 30,
        refillRatePerSec: 5,
        limit: 30,
        windowMs: 10000,
        createdAt: new Date().toISOString(),
      },
      {
        apiKey: "demo-sliding-strict",
        name: "Strict Auth Service",
        enabled: true,
        algorithm: ALGORITHMS.SLIDING_WINDOW,
        capacity: 5,
        refillRatePerSec: 1,
        limit: 5,
        windowMs: 10000,
        createdAt: new Date().toISOString(),
      },
    ];

    for (const entry of defaults) {
      this.keys.set(entry.apiKey, entry);
    }
  }

  list() {
    return Array.from(this.keys.values());
  }

  get(apiKey) {
    return this.keys.get(apiKey) || null;
  }

  create(payload) {
    const apiKey = (payload.apiKey || "").trim();
    if (!apiKey) {
      throw new Error("apiKey is required");
    }
    if (this.keys.has(apiKey)) {
      throw new Error(`API key "${apiKey}" already exists`);
    }

    const record = {
      apiKey,
      name: (payload.name || apiKey).trim(),
      enabled: payload.enabled !== false,
      algorithm:
        payload.algorithm === ALGORITHMS.SLIDING_WINDOW
          ? ALGORITHMS.SLIDING_WINDOW
          : ALGORITHMS.TOKEN_BUCKET,
      capacity: Math.max(1, Number(payload.capacity) || 10),
      refillRatePerSec: Math.max(0.1, Number(payload.refillRatePerSec) || 2),
      limit: Math.max(1, Number(payload.limit) || 10),
      windowMs: Math.max(1000, Number(payload.windowMs) || 10000),
      createdAt: new Date().toISOString(),
    };

    this.keys.set(apiKey, record);
    return record;
  }

  update(apiKey, patch) {
    const existing = this.keys.get(apiKey);
    if (!existing) return null;

    const updated = {
      ...existing,
      name: patch.name !== undefined ? String(patch.name).trim() : existing.name,
      enabled: patch.enabled !== undefined ? Boolean(patch.enabled) : existing.enabled,
      algorithm:
        patch.algorithm === ALGORITHMS.SLIDING_WINDOW ||
        patch.algorithm === ALGORITHMS.TOKEN_BUCKET
          ? patch.algorithm
          : existing.algorithm,
      capacity:
        patch.capacity !== undefined
          ? Math.max(1, Number(patch.capacity) || existing.capacity)
          : existing.capacity,
      refillRatePerSec:
        patch.refillRatePerSec !== undefined
          ? Math.max(0.1, Number(patch.refillRatePerSec) || existing.refillRatePerSec)
          : existing.refillRatePerSec,
      limit:
        patch.limit !== undefined
          ? Math.max(1, Number(patch.limit) || existing.limit)
          : existing.limit,
      windowMs:
        patch.windowMs !== undefined
          ? Math.max(1000, Number(patch.windowMs) || existing.windowMs)
          : existing.windowMs,
    };

    this.keys.set(apiKey, updated);
    return updated;
  }

  delete(apiKey) {
    return this.keys.delete(apiKey);
  }
}
