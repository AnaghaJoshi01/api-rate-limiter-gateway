import React, { useEffect, useState } from "react";

export default function App() {
  const [activeTab, setActiveTab] = useState("overview");
  const [analytics, setAnalytics] = useState(null);
  const [keys, setKeys] = useState([]);
  const [selectedKey, setSelectedKey] = useState("demo-free-tier");
  const [selectedRoute, setSelectedRoute] = useState("/gateway/orders");
  const [simResult, setSimResult] = useState(null);
  const [simBusy, setSimBusy] = useState(false);
  const [copiedCurl, setCopiedCurl] = useState(false);

  const [newKeyId, setNewKeyId] = useState("");
  const [newKeyName, setNewKeyName] = useState("");
  const [newAlgo, setNewAlgo] = useState("token-bucket");
  const [newLimit, setNewLimit] = useState(10);
  const [newRefill, setNewRefill] = useState(2);

  async function fetchDashboard() {
    try {
      const [aRes, kRes] = await Promise.all([
        fetch("/api/analytics"),
        fetch("/api/keys"),
      ]);
      if (aRes.ok) setAnalytics(await aRes.json());
      if (kRes.ok) {
        const data = await kRes.json();
        setKeys(data.keys || []);
      }
    } catch {
      // Server may be restarting
    }
  }

  useEffect(() => {
    fetchDashboard();
    const id = setInterval(fetchDashboard, 1000);
    return () => clearInterval(id);
  }, []);

  async function sendTraffic(count) {
    setSimBusy(true);
    try {
      let allowed = 0;
      let blocked = 0;
      let lastHeaders = {};
      let lastStatus = 200;

      const requests = Array.from({ length: count }, async () => {
        const res = await fetch(selectedRoute, {
          headers: { "x-api-key": selectedKey },
        });
        lastStatus = res.status;
        lastHeaders = {
          limit: res.headers.get("X-RateLimit-Limit"),
          remaining: res.headers.get("X-RateLimit-Remaining"),
          reset: res.headers.get("X-RateLimit-Reset"),
          retryAfter: res.headers.get("Retry-After"),
          algorithm: res.headers.get("X-RateLimit-Algorithm"),
        };
        if (res.status === 200) allowed += 1;
        else if (res.status === 429) blocked += 1;
      });

      await Promise.all(requests);
      setSimResult({ count, allowed, blocked, lastStatus, lastHeaders });
      await fetchDashboard();
    } finally {
      setSimBusy(false);
    }
  }

  async function handleCreateKey(e) {
    e.preventDefault();
    if (!newKeyId.trim()) return;
    const res = await fetch("/api/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        apiKey: newKeyId.trim(),
        name: newKeyName.trim() || newKeyId.trim(),
        algorithm: newAlgo,
        capacity: Number(newLimit),
        limit: Number(newLimit),
        refillRatePerSec: Number(newRefill),
        windowMs: 10000,
      }),
    });
    if (res.ok) {
      setSelectedKey(newKeyId.trim());
      setNewKeyId("");
      setNewKeyName("");
      await fetchDashboard();
    }
  }

  async function toggleAlgorithm(keyObj) {
    const nextAlgo =
      keyObj.algorithm === "token-bucket" ? "sliding-window" : "token-bucket";
    await fetch(`/api/keys/${encodeURIComponent(keyObj.apiKey)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ algorithm: nextAlgo }),
    });
    await fetchDashboard();
  }

  async function toggleEnabled(keyObj) {
    await fetch(`/api/keys/${encodeURIComponent(keyObj.apiKey)}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled: !keyObj.enabled }),
    });
    await fetchDashboard();
  }

  async function resetAnalytics() {
    await fetch("/api/analytics/reset", { method: "POST" });
    setSimResult(null);
    await fetchDashboard();
  }

  function copyCurl() {
    const cmd = `curl -i -H "x-api-key: ${selectedKey}" http://localhost:4000${selectedRoute}`;
    navigator.clipboard?.writeText(cmd);
    setCopiedCurl(true);
    setTimeout(() => setCopiedCurl(false), 1500);
  }

  const totals = analytics?.totals || {
    totalRequests: 0,
    allowedRequests: 0,
    blockedRequests: 0,
    blockRatePercent: 0,
  };
  const latency = analytics?.latency || { avgMs: 0, p50Ms: 0, p95Ms: 0 };
  const timeline = analytics?.timeline || [];
  const maxBar = Math.max(
    1,
    ...timeline.map((b) => (b.allowed || 0) + (b.blocked || 0))
  );
  const curlCommand = `curl -i -H "x-api-key: ${selectedKey}" http://localhost:4000${selectedRoute}`;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div>
          <h1>API Rate Limiter Gateway</h1>
          <p className="topbar-sub">
            Local console for quota policies, HTTP 429 enforcement, and request latency
          </p>
        </div>
        <div className="topbar-actions">
          <button className="btn" onClick={resetAnalytics}>
            Clear Metrics
          </button>
        </div>
      </header>

      <nav className="tabs">
        <button
          className={`tab-btn ${activeTab === "overview" ? "active" : ""}`}
          onClick={() => setActiveTab("overview")}
        >
          Overview
        </button>
        <button
          className={`tab-btn ${activeTab === "keys" ? "active" : ""}`}
          onClick={() => setActiveTab("keys")}
        >
          API Keys ({keys.length})
        </button>
        <button
          className={`tab-btn ${activeTab === "logs" ? "active" : ""}`}
          onClick={() => setActiveTab("logs")}
        >
          Request Log ({analytics?.recentLogs?.length || 0})
        </button>
      </nav>

      {activeTab === "overview" && (
        <>
          <section className="metrics-grid">
            <div className="panel">
              <div className="metric-label">Total Requests</div>
              <div className="metric-value">{totals.totalRequests}</div>
              <div className="metric-meta">All /gateway/* routes</div>
            </div>
            <div className="panel">
              <div className="metric-label">Allowed (200)</div>
              <div className="metric-value" style={{ color: "var(--green)" }}>
                {totals.allowedRequests}
              </div>
              <div className="metric-meta">Forwarded to upstream</div>
            </div>
            <div className="panel">
              <div className="metric-label">Rate-Limited (429)</div>
              <div className="metric-value" style={{ color: "var(--red)" }}>
                {totals.blockedRequests}
              </div>
              <div className="metric-meta">{totals.blockRatePercent}% rejected</div>
            </div>
            <div className="panel">
              <div className="metric-label">Gateway Latency</div>
              <div className="metric-value">{latency.p50Ms} ms</div>
              <div className="metric-meta">
                avg {latency.avgMs} ms · p95 {latency.p95Ms} ms
              </div>
            </div>
          </section>

          <section className="grid-2">
            <div className="panel">
              <div className="panel-header">
                <span className="panel-title">Requests / Second (Last 30s)</span>
                <span className="panel-note">1s buckets</span>
              </div>
              <div className="chart-wrap">
                {timeline.map((bucket) => {
                  const allowedPct = ((bucket.allowed || 0) / maxBar) * 100;
                  const blockedPct = ((bucket.blocked || 0) / maxBar) * 100;
                  return (
                    <div
                      className="chart-col"
                      key={bucket.epochSec}
                      title={`${bucket.label} — 200: ${bucket.allowed}, 429: ${bucket.blocked}`}
                    >
                      <div
                        className="bar-blocked"
                        style={{ height: `${blockedPct}%` }}
                      />
                      <div
                        className="bar-allowed"
                        style={{ height: `${allowedPct}%` }}
                      />
                    </div>
                  );
                })}
              </div>
              <div className="chart-legend">
                <span>
                  <span className="swatch" style={{ background: "#16a34a" }} />
                  200 OK
                </span>
                <span>
                  <span className="swatch" style={{ background: "#dc2626" }} />
                  429 Too Many Requests
                </span>
              </div>
            </div>

            <div className="panel">
              <div className="panel-header">
                <span className="panel-title">Test Client</span>
                <button className="btn btn-sm" onClick={copyCurl}>
                  {copiedCurl ? "Copied" : "Copy cURL"}
                </button>
              </div>
              <div className="form-grid">
                <label>
                  API Key
                  <select
                    value={selectedKey}
                    onChange={(e) => setSelectedKey(e.target.value)}
                  >
                    {keys.map((k) => (
                      <option key={k.apiKey} value={k.apiKey}>
                        {k.apiKey} ({k.algorithm})
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Route
                  <select
                    value={selectedRoute}
                    onChange={(e) => setSelectedRoute(e.target.value)}
                  >
                    <option value="/gateway/orders">/gateway/orders</option>
                    <option value="/gateway/users">/gateway/users</option>
                    <option value="/gateway/search">/gateway/search</option>
                  </select>
                </label>
              </div>

              <div className="btn-group">
                <button
                  className="btn btn-primary"
                  disabled={simBusy}
                  onClick={() => sendTraffic(1)}
                >
                  Send 1
                </button>
                <button
                  className="btn"
                  disabled={simBusy}
                  onClick={() => sendTraffic(15)}
                >
                  Burst 15
                </button>
                <button
                  className="btn"
                  disabled={simBusy}
                  onClick={() => sendTraffic(40)}
                >
                  Burst 40
                </button>
              </div>

              <div className="code-box">{curlCommand}</div>

              {simResult && (
                <div className="code-box">
                  {`Batch (${simResult.count} req): ${simResult.allowed} allowed (200), ${simResult.blocked} blocked (429)\n`}
                  {`Algorithm: ${simResult.lastHeaders.algorithm} | Limit: ${simResult.lastHeaders.limit} | Remaining: ${simResult.lastHeaders.remaining}`}
                  {simResult.lastHeaders.retryAfter
                    ? ` | Retry-After: ${simResult.lastHeaders.retryAfter}s`
                    : ""}
                </div>
              )}
            </div>
          </section>
        </>
      )}

      {activeTab === "keys" && (
        <section className="panel">
          <div className="panel-header">
            <span className="panel-title">API Keys &amp; Quota Policies</span>
          </div>
          <form className="form-grid" onSubmit={handleCreateKey}>
            <label>
              Key ID
              <input
                placeholder="mobile-app-v1"
                value={newKeyId}
                onChange={(e) => setNewKeyId(e.target.value)}
              />
            </label>
            <label>
              Label
              <input
                placeholder="Mobile Client"
                value={newKeyName}
                onChange={(e) => setNewKeyName(e.target.value)}
              />
            </label>
            <label>
              Algorithm
              <select
                value={newAlgo}
                onChange={(e) => setNewAlgo(e.target.value)}
              >
                <option value="token-bucket">token-bucket</option>
                <option value="sliding-window">sliding-window</option>
              </select>
            </label>
            <label>
              Limit / Capacity
              <input
                type="number"
                min="1"
                value={newLimit}
                onChange={(e) => setNewLimit(e.target.value)}
              />
            </label>
            <label>
              Refill / sec
              <input
                type="number"
                min="0.1"
                step="0.5"
                value={newRefill}
                onChange={(e) => setNewRefill(e.target.value)}
              />
            </label>
            <div style={{ display: "flex", alignItems: "flex-end" }}>
              <button type="submit" className="btn btn-primary">
                Add Key
              </button>
            </div>
          </form>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>API Key</th>
                  <th>Label</th>
                  <th>Algorithm</th>
                  <th>Policy</th>
                  <th>State</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.apiKey}>
                    <td>
                      <code>{k.apiKey}</code>
                    </td>
                    <td>{k.name}</td>
                    <td>
                      <span className="tag tag-info">{k.algorithm}</span>
                    </td>
                    <td>
                      {k.algorithm === "token-bucket"
                        ? `capacity=${k.capacity}, refill=${k.refillRatePerSec}/s`
                        : `limit=${k.limit} per ${k.windowMs / 1000}s`}
                    </td>
                    <td>
                      <span className={`tag ${k.enabled ? "tag-ok" : "tag-err"}`}>
                        {k.enabled ? "active" : "disabled"}
                      </span>
                    </td>
                    <td style={{ display: "flex", gap: 6 }}>
                      <button
                        className="btn btn-sm"
                        onClick={() => toggleAlgorithm(k)}
                      >
                        Switch Algo
                      </button>
                      <button
                        className="btn btn-sm"
                        onClick={() => toggleEnabled(k)}
                      >
                        {k.enabled ? "Disable" : "Enable"}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {activeTab === "logs" && (
        <section className="panel">
          <div className="panel-header">
            <span className="panel-title">Recent Requests</span>
            <span className="panel-note">Most recent 40</span>
          </div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>API Key</th>
                  <th>Route</th>
                  <th>Algorithm</th>
                  <th>Status</th>
                  <th>Remaining</th>
                  <th>Latency</th>
                </tr>
              </thead>
              <tbody>
                {(analytics?.recentLogs || []).length === 0 ? (
                  <tr>
                    <td colSpan="7" style={{ color: "var(--text-subtle)" }}>
                      No requests recorded yet. Send traffic from the Overview tab.
                    </td>
                  </tr>
                ) : (
                  analytics.recentLogs.map((log) => (
                    <tr key={log.id}>
                      <td>{new Date(log.timestamp).toLocaleTimeString()}</td>
                      <td>
                        <code>{log.apiKey}</code>
                      </td>
                      <td>
                        <code>
                          {log.method} {log.route}
                        </code>
                      </td>
                      <td>{log.algorithm}</td>
                      <td>
                        <span
                          className={`tag ${
                            log.status === 200 ? "tag-ok" : "tag-err"
                          }`}
                        >
                          {log.status}
                        </span>
                      </td>
                      <td>
                        {log.remaining} / {log.limit}
                      </td>
                      <td>{log.latencyMs} ms</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
