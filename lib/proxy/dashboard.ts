/**
 * Renders a self-contained dark-mode HTML status dashboard for `GET /ui` on the
 * FreeBench Local Failover Proxy. Polls `GET /health` every 2 seconds.
 */
export function renderProxyDashboardHtml(): string {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>FreeBench Auto-Router — Live Status</title>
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
    .wrap { max-width: 1100px; margin: 0 auto; display: grid; gap: 20px; }
    header { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 12px; }
    h1 { margin: 0; font-size: 20px; font-weight: 700; letter-spacing: -0.01em; }
    .sub { color: #a1a1aa; font-size: 13px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .pill {
      display: inline-flex; align-items: center; gap: 8px;
      padding: 6px 12px; border-radius: 999px;
      border: 1px solid #27272a; background: #18181b;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12px; color: #34d399;
    }
    .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; }
    .card {
      border: 1px solid #27272a; background: #111113; border-radius: 10px; padding: 14px;
    }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.06em; color: #a1a1aa; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .val { margin-top: 6px; font-size: 24px; font-weight: 700; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    .green { color: #34d399; }
    .cyan { color: #22d3ee; }
    .amber { color: #fbbf24; }
    .section-title { margin: 0 0 10px; font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: #a1a1aa; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; }
    th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid #27272a; }
    th { color: #a1a1aa; font-weight: 600; }
    .empty { color: #71717a; font-size: 13px; padding: 8px 0; }
    .badge { display: inline-block; padding: 2px 7px; border-radius: 6px; font-size: 11px; border: 1px solid #27272a; background: #18181b; }
    .badge.ok { color: #34d399; border-color: rgba(52, 211, 153, 0.35); }
    .badge.warn { color: #fbbf24; border-color: rgba(251, 191, 36, 0.35); }
    .badge.err { color: #f87171; border-color: rgba(248, 113, 113, 0.35); }
  </style>
</head>
<body>
  <div class="wrap">
    <header>
      <div>
        <h1>FreeBench Auto-Router</h1>
        <div class="sub">Running locally on your computer — your prompts and API keys stay private.</div>
        <div class="sub" id="meta">Connecting to /health...</div>
      </div>
      <div class="pill" id="status-pill">● Live · 2s polling</div>
    </header>

    <div class="grid">
      <div class="card"><div class="label">Requests</div><div class="val" id="kpi-req">0</div></div>
      <div class="card"><div class="label">Success Rate</div><div class="val green" id="kpi-rate">—</div></div>
      <div class="card"><div class="label">Auto-Switches</div><div class="val amber" id="kpi-fail">0</div></div>
      <div class="card"><div class="label">Tokens Used</div><div class="val cyan" id="kpi-tok">0</div></div>
      <div class="card"><div class="label">Est. Money Saved</div><div class="val green" id="kpi-usd">$0.00</div></div>
    </div>

    <div class="card">
      <h2 class="section-title">Backup Model Order (freebench/auto)</h2>
      <table>
        <thead>
          <tr><th>#</th><th>Model</th><th>Provider</th><th>Route ID</th><th>7d Uptime</th><th>TTFT</th><th>Status</th></tr>
        </thead>
        <tbody id="routes-body"></tbody>
      </table>
      <div class="empty" id="routes-empty" hidden>No active routes match your current providers/filters.</div>
    </div>

    <div class="card">
      <h2 class="section-title">Temporarily Resting Providers</h2>
      <div id="cooldowns-list" class="empty">All providers ready — none are rate-limited right now.</div>
    </div>

    <div class="card">
      <h2 class="section-title">Recent Activity</h2>
      <table>
        <thead>
          <tr><th>Time</th><th>Protocol</th><th>Requested</th><th>Served By</th><th>Status</th><th>Switches</th><th>Latency</th></tr>
        </thead>
        <tbody id="events-body"></tbody>
      </table>
      <div class="empty" id="events-empty">Waiting for your first message from Cursor, Claude Code, or Cline.</div>
    </div>
  </div>

  <script>
    function cell(text, cls) {
      var td = document.createElement('td');
      if (cls) td.className = cls;
      td.textContent = text;
      return td;
    }

    function render(data) {
      var s = data.stats || {};
      var total = s.totalRequests || 0;
      var ok = s.succeededRequests || 0;
      var rate = total > 0 ? Math.round((ok / total) * 100) + '%' : '—';
      var tokens = (s.promptTokens || 0) + (s.completionTokens || 0);

      document.getElementById('meta').textContent =
        'catalog=' + (data.catalog_source || 'unknown') +
        ' · task=' + (data.default_task || 'auto') +
        ' · providers=' + ((data.active_providers || []).join(', ') || 'none') +
        (data.report_429_enabled ? ' · --report-429 ON' : '');

      document.getElementById('kpi-req').textContent = String(total);
      document.getElementById('kpi-rate').textContent = rate;
      document.getElementById('kpi-fail').textContent = String(s.failovers || 0);
      document.getElementById('kpi-tok').textContent = tokens.toLocaleString();
      document.getElementById('kpi-usd').textContent = '$' + Number(s.estimatedSavedUsd || 0).toFixed(4);

      var routesBody = document.getElementById('routes-body');
      var routesEmpty = document.getElementById('routes-empty');
      routesBody.replaceChildren();
      var routes = data.top_routes || [];
      routesEmpty.hidden = routes.length > 0;
      routes.forEach(function (r, idx) {
        var tr = document.createElement('tr');
        tr.appendChild(cell(String(idx + 1)));
        tr.appendChild(cell(r.display_name || r.canonical_id));
        tr.appendChild(cell(r.provider_slug));
        tr.appendChild(cell(r.provider_model_id));
        tr.appendChild(cell(r.uptime_7d != null ? r.uptime_7d + '%' : '—'));
        tr.appendChild(cell(r.ttft_ms != null ? r.ttft_ms + 'ms' : '—'));
        tr.appendChild(cell(r.remaining_cooldown_ms > 0 ? Math.ceil(r.remaining_cooldown_ms / 1000) + 's' : 'ready'));
        routesBody.appendChild(tr);
      });

      var cdBox = document.getElementById('cooldowns-list');
      cdBox.replaceChildren();
      var cds = data.active_cooldowns || [];
      if (cds.length === 0) {
        cdBox.textContent = 'All providers ready — none are rate-limited right now.';
      } else {
        cds.forEach(function (cd) {
          var div = document.createElement('div');
          div.textContent = cd.key + ' — ' + Math.ceil((cd.remainingMs || 0) / 1000) + 's (' + cd.reason + ')';
          cdBox.appendChild(div);
        });
      }

      var eventsBody = document.getElementById('events-body');
      var eventsEmpty = document.getElementById('events-empty');
      eventsBody.replaceChildren();
      var events = s.recentEvents || [];
      eventsEmpty.hidden = events.length > 0;
      events.forEach(function (ev) {
        var tr = document.createElement('tr');
        tr.appendChild(cell(new Date(ev.timestamp).toLocaleTimeString()));
        tr.appendChild(cell(ev.protocol || 'openai'));
        tr.appendChild(cell(ev.requestedModel || 'freebench/auto'));
        tr.appendChild(cell(ev.provider ? ev.provider + ':' + ev.model : '—'));
        var statusTd = document.createElement('td');
        var badge = document.createElement('span');
        badge.className = 'badge ' + (ev.status >= 200 && ev.status < 300 ? 'ok' : ev.status === 429 ? 'warn' : 'err');
        badge.textContent = String(ev.status);
        statusTd.appendChild(badge);
        tr.appendChild(statusTd);
        tr.appendChild(cell(String(ev.failovers || 0)));
        tr.appendChild(cell((ev.latencyMs || 0) + 'ms'));
        eventsBody.appendChild(tr);
      });
    }

    async function poll() {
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

    poll();
    setInterval(poll, 2000);
  </script>
</body>
</html>`;
}
