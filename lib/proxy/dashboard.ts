/**
 * Renders a self-contained dark-mode HTML status dashboard for `GET /ui` on the
 * FreeBench Gen 2 Dynamic Auto-Router Proxy. Polls `GET /health` every 2 seconds
 * and surfaces live cascade roles, Gen 2 scores, quarantined dead/<1% endpoints,
 * runtime circuit-breaker telemetry, and per-request prompt classification.
 */
export function renderProxyDashboardHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FreeBench Gen 2 Auto-Router – Live Status</title>
  <style>
    :root { color-scheme: dark; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      font-family: ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
      background: #09090b;
      color: #f4f4f5;
      padding: 24px;
      line-height: 1.45;
    }
    .wrap { max-width: 1200px; margin: 0 auto; display: grid; gap: 18px; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; }
    .title-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
    h1 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.01em; }
    .gen-tag {
      display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 11px; font-weight: 700;
      color: #34d399; background: rgba(52, 211, 153, 0.12); border: 1px solid rgba(52, 211, 153, 0.35);
    }
    .sub { color: #a1a1aa; font-size: 13px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; margin-top: 2px; }
    .pill {
      display: inline-flex; align-items: center; gap: 8px;
      padding: 6px 12px; border-radius: 999px;
      border: 1px solid #27272a; background: #18181b;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #34d399;
    }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(165px, 1fr)); gap: 12px; }
    .two-col { display: grid; grid-template-columns: repeat(auto-fit, minmax(360px, 1fr)); gap: 16px; }
    .card {
      border: 1px solid #27272a; background: #111113; border-radius: 10px; padding: 14px;
      overflow-x: auto;
    }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #a1a1aa; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .val { margin-top: 6px; font-size: 22px; font-weight: 700; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .green { color: #34d399; }
    .cyan { color: #22d3ee; }
    .amber { color: #fbbf24; }
    .red { color: #f87171; }
    .purple { color: #c084fc; }
    .section-head { display: flex; justify-content: space-between; align-items: center; gap: 10px; margin-bottom: 10px; flex-wrap: wrap; }
    .section-title { margin: 0; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #a1a1aa; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .hint { font-size: 11px; color: #71717a; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    th, td { text-align: left; padding: 7px 9px; border-bottom: 1px solid #27272a; white-space: nowrap; }
    th { color: #a1a1aa; font-weight: 600; }
    .empty { color: #71717a; font-size: 12px; padding: 8px 0; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .badge { display: inline-block; padding: 2px 7px; border-radius: 6px; font-size: 11px; border: 1px solid #27272a; }
    .badge.ok { color: #34d399; border-color: rgba(52, 211, 153, 0.35); background: rgba(52, 211, 153, 0.08); }
    .badge.info { color: #22d3ee; border-color: rgba(34, 211, 238, 0.35); background: rgba(34, 211, 238, 0.08); }
    .badge.warn { color: #fbbf24; border-color: rgba(251, 191, 36, 0.35); background: rgba(251, 191, 36, 0.08); }
    .badge.err { color: #f87171; border-color: rgba(248, 113, 113, 0.35); background: rgba(248, 113, 113, 0.08); }
    .pills-row { display: flex; flex-wrap: wrap; gap: 8px; }
    .task-pill {
      padding: 4px 10px; border-radius: 999px; font-size: 11px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      border: 1px solid #27272a; background: #18181b; color: #e4e4e7;
    }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <div class="title-row">
          <h1>FreeBench Auto-Router</h1>
          <span class="gen-tag" id="router-ver">GEN 2 DYNAMIC</span>
        </div>
        <div class="sub">Running locally on your machine – prompts &amp; API keys never leave localhost.</div>
        <div class="sub" id="meta">Connecting to /health...</div>
      </div>
      <div class="pill" id="status-pill">● Live · 2s polling</div>
    </header>

    <div class="grid">
      <div class="card"><div class="label">Requests</div><div class="val" id="kpi-req">0</div></div>
      <div class="card"><div class="label">Success Rate</div><div class="val green" id="kpi-rate">-</div></div>
      <div class="card"><div class="label">Auto-Switches</div><div class="val amber" id="kpi-fail">0</div></div>
      <div class="card"><div class="label">Dead Endpoints Pruned</div><div class="val red" id="kpi-pruned">0</div></div>
      <div class="card"><div class="label">Hedged / Verified</div><div class="val purple" id="kpi-adv">0 / 0</div></div>
      <div class="card"><div class="label">Est. Money Saved</div><div class="val green" id="kpi-usd">$0.00</div></div>
    </div>

    <div class="card">
      <div class="section-head">
        <h2 class="section-title">Dynamic Task Distribution</h2>
        <span class="hint" id="policy-hint">Reliability floor: loading...</span>
      </div>
      <div class="pills-row" id="task-dist">
        <span class="empty">No classified requests yet.</span>
      </div>
    </div>

    <div class="card">
      <div class="section-head">
        <h2 class="section-title">Active Gen 2 Cascade Order (freebench/auto baseline)</h2>
        <span class="hint">Provider- &amp; family-diverse · dead/&lt;1% models excluded</span>
      </div>
      <table>
        <thead>
          <tr><th>#</th><th>Role</th><th>Model</th><th>Provider</th><th>Route ID</th><th>Gen2 Score</th><th>7d Uptime</th><th>TTFT</th><th>Status</th></tr>
        </thead>
        <tbody id="routes-body"></tbody>
      </table>
      <div class="empty" id="routes-empty" hidden>No healthy routes match your current providers/filters.</div>
    </div>

    <div class="two-col">
      <div class="card">
        <div class="section-head">
          <h2 class="section-title">Quarantined / Pruned Dead Endpoints</h2>
          <span class="hint" id="quarantine-count">0 blocked</span>
        </div>
        <table>
          <thead>
            <tr><th>Endpoint</th><th>7d Uptime</th><th>Reason</th></tr>
          </thead>
          <tbody id="quarantine-body"></tbody>
        </table>
        <div class="empty" id="quarantine-empty">No dead or chronically failing endpoints detected in active providers.</div>
      </div>

      <div class="card">
        <div class="section-head">
          <h2 class="section-title">Live Runtime Circuit &amp; Telemetry</h2>
          <span class="hint">25-call rolling window</span>
        </div>
        <table>
          <thead>
            <tr><th>Endpoint</th><th>Circuit</th><th>Win Rate</th><th>Samples</th><th>EWMA TTFT</th></tr>
          </thead>
          <tbody id="telemetry-body"></tbody>
        </table>
        <div class="empty" id="telemetry-empty">No live upstream calls recorded yet.</div>
      </div>
    </div>

    <div class="card">
      <div class="section-head">
        <h2 class="section-title">Recent Dynamic Routing Activity</h2>
        <span class="hint">Per-prompt task, complexity &amp; cascade strategy</span>
      </div>
      <table>
        <thead>
          <tr><th>Time</th><th>Proto</th><th>Task / Tier</th><th>Strategy</th><th>Served By</th><th>Score</th><th>Pruned</th><th>Status</th><th>Switches</th><th>Latency</th></tr>
        </thead>
        <tbody id="events-body"></tbody>
      </table>
      <div class="empty" id="events-empty">Waiting for your first request from Cursor, Claude Code, Cline, or SDK.</div>
    </div>

    <div class="card">
      <div class="section-head">
        <h2 class="section-title">Prompt Routing Simulator (Dry-Run /v1/explain)</h2>
        <span class="hint">Zero-cost preview of prompt classification &amp; Gen 2 cascade</span>
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
        <input id="explain-prompt" type="text" placeholder="Enter a test prompt (e.g. Refactor auth.ts and fix TypeError)" style="flex:1;min-width:240px;padding:8px 10px;border-radius:8px;border:1px solid #27272a;background:#09090b;color:#f4f4f5;font-size:12px;" />
        <select id="explain-model" style="padding:8px 10px;border-radius:8px;border:1px solid #27272a;background:#09090b;color:#f4f4f5;font-size:12px;">
          <option value="freebench/auto">freebench/auto</option>
          <option value="freebench/fast">freebench/fast</option>
          <option value="freebench/verified">freebench/verified</option>
          <option value="freebench/quota-saver">freebench/quota-saver</option>
        </select>
        <button id="explain-btn" type="button" style="padding:8px 14px;border-radius:8px;border:1px solid rgba(16,185,129,0.4);background:rgba(16,185,129,0.14);color:#6ee7b7;font-family:ui-monospace,monospace;font-size:12px;font-weight:700;cursor:pointer;">Explain Route</button>
      </div>
      <pre id="explain-out" style="display:none;margin:0;padding:10px;border-radius:8px;border:1px solid #27272a;background:#09090b;color:#a1a1aa;font-size:11px;overflow:auto;max-height:220px;"></pre>
    </div>
  </div>

  <script>
    function cell(text, cls) {
      var td = document.createElement('td');
      if (cls) td.className = cls;
      td.textContent = text;
      return td;
    }

    function badgeCell(text, variant) {
      var td = document.createElement('td');
      var span = document.createElement('span');
      span.className = 'badge ' + variant;
      span.textContent = text;
      td.appendChild(span);
      return td;
    }

    function roleVariant(role) {
      if (role === 'primary') return 'ok';
      if (role === 'secondary_diverse' || role === 'workhorse_safety') return 'info';
      return 'warn';
    }

    function render(data) {
      var s = data.stats || {};
      var total = s.totalRequests || 0;
      var ok = s.succeededRequests || 0;
      var rate = total > 0 ? Math.round((ok / total) * 100) + '%' : '-';
      var prunedList = data.pruned_dead_endpoints || [];
      var policy = data.reliability_policy || {};

      document.getElementById('router-ver').textContent = 'GEN ' + (data.router_version || 2) + ' DYNAMIC';
      document.getElementById('meta').textContent =
        'catalog=' + (data.catalog_source || 'unknown') +
        ' · default_task=' + (data.default_task || 'auto') +
        ' · providers=' + ((data.active_providers || []).join(', ') || 'none') +
        (data.report_429_enabled ? ' · --report-429 ON' : '');

      document.getElementById('policy-hint').textContent =
        'Min 7d Uptime: ' + (policy.minUptime7dPct != null ? policy.minUptime7dPct : 15) + '% · ' +
        'Min Live Win Rate: ' + Math.round((policy.minRuntimeSuccessRate != null ? policy.minRuntimeSuccessRate : 0.2) * 100) + '% · ' +
        'Circuit Trip: ' + (policy.consecutiveFailureTrip || 3) + ' fails';

      document.getElementById('kpi-req').textContent = String(total);
      document.getElementById('kpi-rate').textContent = rate;
      document.getElementById('kpi-fail').textContent = String(s.failovers || 0);
      document.getElementById('kpi-pruned').textContent = String(prunedList.length);
      document.getElementById('kpi-adv').textContent = String(s.hedgedWins || 0) + ' / ' + String(s.verifyCascades || 0);
      document.getElementById('kpi-usd').textContent = '$' + Number(s.estimatedSavedUsd || 0).toFixed(4);

      // Task distribution
      var distEl = document.getElementById('task-dist');
      distEl.replaceChildren();
      var dist = s.taskDistribution || {};
      var distKeys = Object.keys(dist);
      if (distKeys.length === 0) {
        var emptySpan = document.createElement('span');
        emptySpan.className = 'empty';
        emptySpan.textContent = 'No classified requests yet.';
        distEl.appendChild(emptySpan);
      } else {
        distKeys.sort(function (a, b) { return dist[b] - dist[a]; }).forEach(function (k) {
          var pill = document.createElement('span');
          pill.className = 'task-pill';
          pill.textContent = k + ': ' + dist[k];
          distEl.appendChild(pill);
        });
      }

      // Active cascade routes
      var routesBody = document.getElementById('routes-body');
      var routesEmpty = document.getElementById('routes-empty');
      routesBody.replaceChildren();
      var routes = data.top_routes || [];
      routesEmpty.hidden = routes.length > 0;
      routes.forEach(function (r, idx) {
        var tr = document.createElement('tr');
        tr.appendChild(cell(String(idx + 1)));
        tr.appendChild(badgeCell(r.role || (idx === 0 ? 'primary' : 'fallback'), roleVariant(r.role || 'fallback')));
        tr.appendChild(cell(r.display_name || r.canonical_id));
        tr.appendChild(cell(r.provider_slug));
        tr.appendChild(cell(r.provider_model_id));
        var scoreCell = cell(r.gen2_score != null ? Number(r.gen2_score).toFixed(1) : '-', 'cyan');
        if (r.score_breakdown) {
          var b = r.score_breakdown;
          scoreCell.title =
            'Q:' + b.quality + ' R:' + b.reliability + ' S:' + b.speed + ' Quota:' + b.quotaHeadroom + ' Ctx:' + b.contextFit;
        }
        tr.appendChild(scoreCell);
        tr.appendChild(cell(r.uptime_7d != null ? r.uptime_7d + '%' : '-'));
        tr.appendChild(cell(r.ttft_ms != null ? r.ttft_ms + 'ms' : '-'));
        tr.appendChild(
          r.remaining_cooldown_ms > 0
            ? badgeCell(Math.ceil(r.remaining_cooldown_ms / 1000) + 's cool', 'warn')
            : badgeCell('ready', 'ok')
        );
        routesBody.appendChild(tr);
      });

      // Quarantined / dead endpoints
      var qBody = document.getElementById('quarantine-body');
      var qEmpty = document.getElementById('quarantine-empty');
      qBody.replaceChildren();
      document.getElementById('quarantine-count').textContent = prunedList.length + ' blocked';
      qEmpty.hidden = prunedList.length > 0;
      prunedList.forEach(function (q) {
        var tr = document.createElement('tr');
        tr.appendChild(cell(q.key || (q.providerSlug + ':' + q.providerModelId)));
        tr.appendChild(cell(q.uptime7d != null ? Number(q.uptime7d).toFixed(1) + '%' : '-', 'red'));
        tr.appendChild(badgeCell(q.reason || q.source || 'quarantined', 'err'));
        qBody.appendChild(tr);
      });

      // Runtime circuit & telemetry
      var tBody = document.getElementById('telemetry-body');
      var tEmpty = document.getElementById('telemetry-empty');
      tBody.replaceChildren();
      var telemetry = data.endpoint_telemetry || [];
      tEmpty.hidden = telemetry.length > 0;
      telemetry.forEach(function (t) {
        var tr = document.createElement('tr');
        tr.appendChild(cell(t.key));
        var stVar = t.state === 'CLOSED' ? 'ok' : t.state === 'HALF_OPEN' ? 'warn' : 'err';
        tr.appendChild(badgeCell(t.state, stVar));
        tr.appendChild(cell(t.successRate != null ? Math.round(t.successRate * 100) + '%' : '-'));
        tr.appendChild(cell(String(t.sampleCount || 0)));
        tr.appendChild(cell(t.ewmaTtftMs != null ? t.ewmaTtftMs + 'ms' : '-'));
        tBody.appendChild(tr);
      });

      // Recent events
      var eventsBody = document.getElementById('events-body');
      var eventsEmpty = document.getElementById('events-empty');
      eventsBody.replaceChildren();
      var events = s.recentEvents || [];
      eventsEmpty.hidden = events.length > 0;
      events.forEach(function (ev) {
        var tr = document.createElement('tr');
        tr.appendChild(cell(new Date(ev.timestamp).toLocaleTimeString()));
        tr.appendChild(cell(ev.protocol || 'openai'));
        tr.appendChild(cell((ev.detectedTask || '-') + ' · ' + (ev.complexity || '-')));
        tr.appendChild(badgeCell(ev.strategy || 'adaptive', 'info'));
        var targetCell = cell(ev.provider ? ev.provider + ':' + ev.model : '-');
        if (ev.errorSummary) targetCell.title = ev.errorSummary;
        tr.appendChild(targetCell);
        tr.appendChild(cell(ev.score != null ? Number(ev.score).toFixed(1) : '-', 'cyan'));
        tr.appendChild(cell(String(ev.prunedCount || 0), 'red'));
        var stVar = ev.status >= 200 && ev.status < 300 ? 'ok' : ev.status === 429 ? 'warn' : 'err';
        var stCell = badgeCell(String(ev.status), stVar);
        if (ev.errorSummary) stCell.title = ev.errorSummary;
        tr.appendChild(stCell);
        tr.appendChild(cell(String(ev.failovers || 0)));
        tr.appendChild(cell((ev.latencyMs || 0) + 'ms'));
        eventsBody.appendChild(tr);
      });
    }

    async function poll() {
      if (document.hidden) return;
      try {
        var res = await fetch('/health');
        if (!res.ok) throw new Error('HTTP ' + res.status);
        var data = await res.json();
        render(data);
        document.getElementById('status-pill').textContent = '● Live · 2s polling';
      } catch (err) {
        document.getElementById('status-pill').textContent = '○ Disconnected';
      }
    }

    document.getElementById('explain-btn').addEventListener('click', async function () {
      var promptInput = document.getElementById('explain-prompt').value || 'hi';
      var model = document.getElementById('explain-model').value || 'freebench/auto';
      var out = document.getElementById('explain-out');
      out.style.display = 'block';
      out.textContent = 'Analyzing...';
      try {
        var res = await fetch('/v1/explain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: model, messages: [{ role: 'user', content: promptInput }] }),
        });
        var data = await res.json();
        out.textContent = JSON.stringify(data, null, 2);
      } catch (err) {
        out.textContent = 'Explain failed: ' + String(err);
      }
    });

    poll();
    setInterval(poll, 2000);
  </script>
</body>
</html>`;
}
