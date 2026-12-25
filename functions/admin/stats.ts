// Dashboard for crawler traffic and MCP / A2A usage.
//
// Two data sources, both Cloudflare Analytics Engine datasets:
//   sw_agent_log — AI/search crawler hits, written by functions/_shared/bot-detect.ts
//   sw_mcp_log   — calls to the mcp.specification.website Worker, written by mcp/src/index.ts
//
// The dashboard is public. It queries the Analytics Engine SQL API
// with a token stored as a Pages secret.

type Env = {
  CF_ACCOUNT_ID?: string;
  CF_ANALYTICS_TOKEN?: string;
};

const AGENT = "sw_agent_log";
const TRAFFIC = "sw_traffic_sources";
const MCP = "sw_mcp_log";
const REPORT = "sw_report_log";

// SRI for /admin-stats.js. Hardcoded (this is an edge Function, not an Astro
// render); scripts/check-integrity.mjs verifies it matches public/admin-stats.js
// on every build.
const ADMIN_STATS_SRI =
  "sha384-jdUElbvB0rZ3J3LGxvnojnfKRZgGdqSGUjlInU1S/KIamh0MAZdkkz9e2w561wxJ";

/** Cache-busting slice of an SRI hash; mirrors hashVersion() in src/lib/integrity.ts. */
function hashVersion(integrity: string): string {
  return integrity.slice(7, 19).replace(/[^A-Za-z0-9]/g, "_");
}

// Include direct .md URLs and the legacy Accept-header flag in historical data.
const AGENT_MARKDOWN = "(blob10 IN ('markdown', '1') OR blob4 LIKE '%.md')";
const AGENT_MIME = `if(${AGENT_MARKDOWN}, 'markdown', 'html')`;
const HISTORY_DAYS = [7, 30, 90] as const;

interface DashboardFilters {
  markdownOnly: boolean;
  days: number;
  trafficDays: number;
  section: "crawlers" | "mcp" | "traffic";
}

// Deprecation/intervention reports fire for any in-page script, including
// browser-extension content scripts. functions/reports.ts now drops those at
// write time, but Analytics Engine is append-only — historical extension noise
// lingers until it ages out of retention. Exclude it from every report query
// the same way the collector does: keep a deprecation/intervention row only
// when its sourceFile (blob4) is served from this site. CSP / COOP / COEP /
// crash rows are unaffected.
const REPORT_FIRST_PARTY =
  "NOT (index1 IN ('deprecation','intervention') " +
  "AND blob4 NOT LIKE 'https://specification.website/%' " +
  "AND blob4 NOT LIKE 'https://specification-website.pages.dev/%')";

interface AeRow {
  [key: string]: string | number | null;
}

interface AeResult {
  data?: AeRow[];
  meta?: unknown;
  rows?: number;
}

interface QueryErrors {
  [key: string]: string;
}

interface QueryResults {
  [key: string]: AeResult;
}

export const onRequest: PagesFunction<Env> = async (context) => {
  const { env } = context;
  const accountId = env.CF_ACCOUNT_ID;
  const token = env.CF_ANALYTICS_TOKEN;
  if (!accountId || !token) {
    return text("Missing CF_ACCOUNT_ID or CF_ANALYTICS_TOKEN env vars.", 500);
  }

  const params = new URL(context.request.url).searchParams;
  const section = params.get("section");
  const requestedDays = Number(params.get("days"));
  const filters: DashboardFilters = {
    trafficDays:
      HISTORY_DAYS.find((days) => days === Number(params.get("trafficDays"))) ??
      7,
    markdownOnly: params.get("format") === "markdown",
    days: HISTORY_DAYS.find((days) => days === requestedDays) ?? 30,
    section: section === "mcp" || section === "traffic" ? section : "crawlers",
  };
  const agentFilter = filters.markdownOnly ? `AND ${AGENT_MARKDOWN}` : "";

  const queries: Record<string, string> = {
    traffic_sources: `
      SELECT blob1 AS kind,
        if(blob2 = 'Facebook / Messenger / Instagram', 'Meta (shared link previews)', blob2) AS source,
        SUM(_sample_interval) AS count
      FROM ${TRAFFIC}
      WHERE timestamp > NOW() - INTERVAL '${filters.trafficDays}' DAY
      GROUP BY kind, source ORDER BY count DESC
    `,
    traffic_automated: `
      SELECT blob3 AS product, SUM(_sample_interval) AS count
      FROM ${TRAFFIC}
      WHERE timestamp > NOW() - INTERVAL '${filters.trafficDays}' DAY
        AND blob2 = 'Other automated client'
      GROUP BY product ORDER BY count DESC LIMIT 100
    `,
    // --- Crawlers ---------------------------------------------------------
    agent_hourly: `
      SELECT toStartOfHour(timestamp) AS hour, index1 AS bot, SUM(_sample_interval) AS count
      FROM ${AGENT}
      WHERE timestamp > NOW() - INTERVAL '1' DAY ${agentFilter}
      GROUP BY hour, bot
      ORDER BY hour ASC
    `,
    agent_daily: `
      SELECT toStartOfDay(timestamp) AS day, SUM(_sample_interval) AS count
      FROM ${AGENT}
      WHERE timestamp >= toStartOfDay(NOW()) - INTERVAL '${filters.days - 1}' DAY ${agentFilter}
      GROUP BY day ORDER BY day ASC
    `,
    agent_totals: `
      SELECT SUM(_sample_interval) AS count,
        SUM(if(timestamp > NOW() - INTERVAL '1' DAY, _sample_interval, 0)) AS recent, index1 AS bot
      FROM ${AGENT}
      WHERE timestamp > NOW() - INTERVAL '7' DAY ${agentFilter}
      GROUP BY bot
    `,
    agent_top24h: `
      SELECT index1 AS bot, ${AGENT_MIME} AS mime, SUM(_sample_interval) AS count
      FROM ${AGENT}
      WHERE timestamp > NOW() - INTERVAL '1' DAY ${agentFilter}
      GROUP BY bot, mime ORDER BY count DESC LIMIT 50
    `,
    agent_top7d: `
      SELECT index1 AS bot, ${AGENT_MIME} AS mime, SUM(_sample_interval) AS count
      FROM ${AGENT}
      WHERE timestamp > NOW() - INTERVAL '7' DAY ${agentFilter}
      GROUP BY bot, mime ORDER BY count DESC LIMIT 50
    `,
    agent_top30d: `
      SELECT index1 AS bot, ${AGENT_MIME} AS mime, SUM(_sample_interval) AS count
      FROM ${AGENT}
      WHERE timestamp > NOW() - INTERVAL '30' DAY ${agentFilter}
      GROUP BY bot, mime ORDER BY count DESC LIMIT 50
    `,
    agent_sources: `
      SELECT blob9 AS source, SUM(_sample_interval) AS count
      FROM ${AGENT}
      WHERE timestamp > NOW() - INTERVAL '7' DAY ${agentFilter}
      GROUP BY source ORDER BY count DESC
    `,
    agent_webBotAuth: `
      SELECT blob1 AS claim, blob3 AS bot, blob11 AS classification,
        if(blob12 = '', 'Signature-Agent, Signature, Signature-Input', blob12) AS headers,
        SUM(_sample_interval) AS count
      FROM ${AGENT}
      WHERE timestamp > NOW() - INTERVAL '7' DAY
        AND blob9 IN ('web-bot-auth-claim', 'http-signature-headers') ${agentFilter}
      GROUP BY claim, bot, classification, headers ORDER BY count DESC LIMIT 50
    `,
    agent_topPaths: `
      SELECT index1 AS bot, blob4 AS path, ${AGENT_MIME} AS mime, SUM(_sample_interval) AS count
      FROM ${AGENT}
      WHERE timestamp > NOW() - INTERVAL '7' DAY ${agentFilter}
      GROUP BY bot, path, mime ORDER BY count DESC LIMIT 200
    `,
    // --- MCP / A2A --------------------------------------------------------
    mcp_hourly: `
      SELECT toStartOfHour(timestamp) AS hour, SUM(_sample_interval) AS count
      FROM ${MCP}
      WHERE timestamp > NOW() - INTERVAL '1' DAY
      GROUP BY hour ORDER BY hour ASC
    `,
    mcp_daily: `
      SELECT toStartOfDay(timestamp) AS day, SUM(_sample_interval) AS count
      FROM ${MCP}
      WHERE timestamp >= toStartOfDay(NOW()) - INTERVAL '${filters.days - 1}' DAY
      GROUP BY day ORDER BY day ASC
    `,
    mcp_tools24h: `
      SELECT blob2 AS tool, SUM(_sample_interval) AS count
      FROM ${MCP}
      WHERE blob1 = 'tools/call' AND timestamp > NOW() - INTERVAL '1' DAY
      GROUP BY tool ORDER BY count DESC LIMIT 50
    `,
    mcp_tools7d: `
      SELECT blob2 AS tool, SUM(_sample_interval) AS count
      FROM ${MCP}
      WHERE blob1 = 'tools/call' AND timestamp > NOW() - INTERVAL '7' DAY
      GROUP BY tool ORDER BY count DESC LIMIT 50
    `,
    mcp_methods: `
      SELECT blob1 AS method, SUM(_sample_interval) AS count
      FROM ${MCP}
      WHERE timestamp > NOW() - INTERVAL '7' DAY
      GROUP BY method ORDER BY count DESC
    `,
    mcp_clients: `
      SELECT blob4 AS client, blob5 AS version, SUM(_sample_interval) AS count
      FROM ${MCP}
      WHERE blob1 = 'initialize' AND timestamp > NOW() - INTERVAL '30' DAY
      GROUP BY client, version ORDER BY count DESC LIMIT 50
    `,
    mcp_protocols: `
      SELECT blob6 AS protocol, SUM(_sample_interval) AS count
      FROM ${MCP}
      WHERE timestamp > NOW() - INTERVAL '30' DAY
      GROUP BY protocol ORDER BY count DESC
    `,
    mcp_surfaces: `
      SELECT blob10 AS surface, SUM(_sample_interval) AS count
      FROM ${MCP}
      WHERE timestamp > NOW() - INTERVAL '7' DAY
      GROUP BY surface ORDER BY count DESC
    `,
    mcp_errors: `
      SELECT SUM(_sample_interval) AS count
      FROM ${MCP}
      WHERE blob1 = 'tools/call' AND blob9 = '1'
        AND timestamp > NOW() - INTERVAL '7' DAY
    `,
    mcp_recent: `
      SELECT timestamp AS time, blob10 AS surface, blob1 AS method, blob2 AS tool, blob3 AS args, blob9 AS error
      FROM ${MCP}
      WHERE timestamp > NOW() - INTERVAL '30' DAY
      ORDER BY time DESC LIMIT 100
    `,
    // --- Browser policy reports (Reporting API) ---------------------------
    report_hourly: `
      SELECT toStartOfHour(timestamp) AS hour, SUM(_sample_interval) AS count
      FROM ${REPORT}
      WHERE ${REPORT_FIRST_PARTY} AND timestamp > NOW() - INTERVAL '1' DAY
      GROUP BY hour ORDER BY hour ASC
    `,
    report_types24h: `
      SELECT index1 AS type, SUM(_sample_interval) AS count
      FROM ${REPORT}
      WHERE ${REPORT_FIRST_PARTY} AND timestamp > NOW() - INTERVAL '1' DAY
      GROUP BY type ORDER BY count DESC LIMIT 50
    `,
    report_types7d: `
      SELECT index1 AS type, SUM(_sample_interval) AS count
      FROM ${REPORT}
      WHERE ${REPORT_FIRST_PARTY} AND timestamp > NOW() - INTERVAL '7' DAY
      GROUP BY type ORDER BY count DESC LIMIT 50
    `,
    report_directives7d: `
      SELECT blob3 AS directive, SUM(_sample_interval) AS count
      FROM ${REPORT}
      WHERE ${REPORT_FIRST_PARTY} AND blob3 != '' AND timestamp > NOW() - INTERVAL '7' DAY
      GROUP BY directive ORDER BY count DESC LIMIT 50
    `,
    report_recent: `
      SELECT timestamp AS time, index1 AS type, blob2 AS path, blob3 AS directive, blob4 AS blocked, blob5 AS disposition, blob6 AS detail
      FROM ${REPORT}
      WHERE ${REPORT_FIRST_PARTY} AND timestamp > NOW() - INTERVAL '30' DAY
      ORDER BY time DESC LIMIT 100
    `,
  };

  const results: QueryResults = {};
  const errors: QueryErrors = {};
  await Promise.all(
    Object.entries(queries).map(async ([key, sql]) => {
      try {
        results[key] = await queryAE(accountId, token, sql);
      } catch (e) {
        errors[key] = (e as Error).message;
      }
    }),
  );

  return new Response(renderDashboard(results, errors, filters), {
    headers: { "Content-Type": "text/html;charset=utf-8" },
  });
};

async function queryAE(
  accountId: string,
  token: string,
  sql: string,
): Promise<AeResult> {
  const res = await fetch(
    `https://api.cloudflare.com/client/v4/accounts/${accountId}/analytics_engine/sql`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "text/plain",
      },
      body: sql,
    },
  );
  if (!res.ok) {
    throw new Error(`${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as AeResult;
}

function text(body: string, status = 200): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/plain;charset=utf-8" },
  });
}

// --- Formatting helpers ---------------------------------------------------

function esc(s: unknown): string {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function fmtNum(n: unknown): string {
  return new Intl.NumberFormat("en-US").format(Number(n) || 0);
}

function rowsOrEmpty(result: AeResult | undefined): AeRow[] {
  return result && result.data ? result.data : [];
}

function firstCount(result: AeResult | undefined): number {
  const rows = rowsOrEmpty(result);
  return rows.length === 0 ? 0 : Number(rows[0].count) || 0;
}

function sumCounts(result: AeResult | undefined): number {
  return rowsOrEmpty(result).reduce((s, r) => s + (Number(r.count) || 0), 0);
}

type CellFormatter = (v: unknown) => string;

interface TableOptions {
  numeric?: string[];
  formatters?: Record<string, CellFormatter>;
}

// Renders a table. `numeric` lists headers whose cells are right-aligned
// numbers; `formatters` maps a header to a cell renderer.
function renderTable(
  headers: string[],
  rows: AeRow[],
  opts: TableOptions = {},
): string {
  if (rows.length === 0) return `<p class="empty">No data yet.</p>`;
  const numeric = opts.numeric ?? [];
  const formatters = opts.formatters ?? {};
  const head = headers
    .map(
      (h) => `<th${numeric.includes(h) ? ' class="num"' : ""}>${esc(h)}</th>`,
    )
    .join("");
  const body = rows
    .map((row) => {
      const cells = headers
        .map((h) => {
          const key = h.toLowerCase().replace(/\s+/g, "_");
          const val = row[h] ?? row[key] ?? row[h.toLowerCase()];
          const fmt: CellFormatter = formatters[h] || ((v) => esc(v));
          return `<td${numeric.includes(h) ? ' class="num"' : ""}>${fmt(val)}</td>`;
        })
        .join("");
      return `<tr>${cells}</tr>`;
    })
    .join("");
  return `<div class="table-wrap" tabindex="0"><table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}

const countCol: TableOptions = {
  numeric: ["count"],
  formatters: { count: (v) => fmtNum(v) },
};

// blob10 was '1' | '' before the schema change; new rows write 'markdown' | 'html'.
// Coalesce so old and new rows render the same label during the overlap window.
function fmtMime(v: unknown): string {
  const s = String(v ?? "");
  if (s === "markdown" || s === "1") return "markdown";
  if (s === "html" || s === "") return "html";
  return esc(s);
}

const botMimeCountCols: TableOptions = {
  numeric: ["count"],
  formatters: { mime: fmtMime, count: (v) => fmtNum(v) },
};

// Stable-ish palette for the stacked hourly chart. First N keys by volume get
// a colour; the rest fold into 'other' (gray).
const PALETTE = [
  "#3b82f6",
  "#ef4444",
  "#10b981",
  "#f59e0b",
  "#8b5cf6",
  "#ec4899",
  "#06b6d4",
  "#84cc16",
  "#f97316",
  "#a855f7",
];
const OTHER_COLOUR = "#64748b";

// Stacked horizontal bars: one bar per hour, segmented by key (bot).
function renderHourlyStacked(rows: AeRow[]): string {
  if (rows.length === 0) return `<p class="empty">No data yet.</p>`;

  const byHour = new Map<string, Array<{ key: string; count: number }>>();
  const totals = new Map<string, number>();
  for (const r of rows) {
    const hour = String(r.hour);
    const key = String(r.bot || "unknown");
    const count = Number(r.count) || 0;
    if (!byHour.has(hour)) byHour.set(hour, []);
    byHour.get(hour)!.push({ key, count });
    totals.set(key, (totals.get(key) || 0) + count);
  }

  const sorted = [...totals.entries()].sort((a, b) => b[1] - a[1]);
  const topKeys = sorted.slice(0, PALETTE.length).map(([name]) => name);
  const topIndex = new Map(topKeys.map((name, i) => [name, i] as const));
  const colourFor = (k: string) =>
    topIndex.has(k) ? PALETTE[topIndex.get(k)!] : OTHER_COLOUR;

  const hours = [...byHour.entries()]
    .map(([hour, entries]) => ({
      hour,
      total: entries.reduce((s, e) => s + e.count, 0),
      entries,
    }))
    .sort((a, b) => a.hour.localeCompare(b.hour));
  const max = Math.max(...hours.map((h) => h.total), 0);

  const bars = hours
    .map(({ hour, total, entries }) => {
      const widthPct = max > 0 ? (total / max) * 100 : 0;
      const segs = entries
        .slice()
        .sort((a, b) => {
          const ai = topIndex.has(a.key) ? topIndex.get(a.key)! : Infinity;
          const bi = topIndex.has(b.key) ? topIndex.get(b.key)! : Infinity;
          return ai !== bi ? ai - bi : b.count - a.count;
        })
        .map(({ key, count }) => {
          const segPct = total > 0 ? (count / total) * 100 : 0;
          return `<span class="bar-seg" style="width:${segPct.toFixed(2)}%;background:${colourFor(key)}" title="${esc(key)}: ${fmtNum(count)}"></span>`;
        })
        .join("");
      // ClickHouse returns "YYYY-MM-DD HH:MM:SS" (no T, no Z) — normalise to UTC.
      const label =
        new Date(hour.replace(" ", "T") + "Z").toISOString().slice(11, 16) +
        " UTC";
      return `<div class="bar-row"><span class="bar-label">${esc(label)}</span><span class="bar"><span class="bar-stack" style="width:${widthPct.toFixed(2)}%">${segs}</span></span><span class="bar-count">${fmtNum(total)}</span></div>`;
    })
    .join("");

  const legendEntries = topKeys.map((name) => ({
    name,
    total: totals.get(name)!,
    colour: colourFor(name),
  }));
  const otherKeys = sorted.slice(PALETTE.length);
  if (otherKeys.length > 0) {
    legendEntries.push({
      name: `other (${otherKeys.length})`,
      total: otherKeys.reduce((s, [, t]) => s + t, 0),
      colour: OTHER_COLOUR,
    });
  }
  const legend = legendEntries
    .map(
      (e) =>
        `<span class="legend-item"><span class="legend-swatch" style="background:${e.colour}"></span>${esc(e.name)} <span class="legend-count">${fmtNum(e.total)}</span></span>`,
    )
    .join("");

  return `<div class="bars">${bars}</div><div class="legend">${legend}</div>`;
}

// Single-line chart: total per hour across 24 contiguous UTC hours.
function renderHourLineChart(
  rows: AeRow[],
  colour: string,
  ariaLabel: string,
): string {
  if (rows.length === 0) return `<p class="empty">No data yet.</p>`;

  const totals = new Map<string, number>();
  for (const r of rows) {
    const k = String(r.hour);
    totals.set(k, (totals.get(k) || 0) + (Number(r.count) || 0));
  }

  const lastHour = new Date();
  lastHour.setUTCMinutes(0, 0, 0);
  const grid: Array<{ time: Date; value: number }> = [];
  for (let i = 23; i >= 0; i--) {
    const t = new Date(lastHour);
    t.setUTCHours(t.getUTCHours() - i);
    const key = t.toISOString().slice(0, 19).replace("T", " ");
    grid.push({ time: t, value: totals.get(key) || 0 });
  }

  const max = Math.max(...grid.map((p) => p.value), 1);
  const W = 600,
    H = 200,
    padL = 68,
    padR = 32,
    padT = 18,
    padB = 36;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const xFor = (i: number) => padL + (plotW * i) / Math.max(1, grid.length - 1);
  const yFor = (v: number) => padT + plotH - (plotH * v) / max;

  const linePts = grid
    .map((p, i) => `${xFor(i).toFixed(1)},${yFor(p.value).toFixed(1)}`)
    .join(" ");

  const yTicks = max <= 4 ? [0, max] : [0, Math.round(max / 2), max];
  const gridLines = yTicks
    .map(
      (v) =>
        `<line x1="${padL}" x2="${W - padR}" y1="${yFor(v).toFixed(1)}" y2="${yFor(v).toFixed(1)}" stroke="#dce6df" />` +
        `<text x="${padL - 6}" y="${(yFor(v) + 3).toFixed(1)}" text-anchor="end" fill="#51685d" font-size="10" font-family="ui-monospace,monospace">${fmtNum(v)}</text>`,
    )
    .join("");

  const xLabels = grid
    .map((p, i) => ({ i, t: p.time }))
    .filter(({ i }) => i % 4 === 0 || i === grid.length - 1)
    .map(
      ({ i, t }) =>
        `<text x="${xFor(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#51685d" font-size="10" font-family="ui-monospace,monospace">${t.toISOString().slice(11, 13)}</text>`,
    )
    .join("");

  const dots = grid
    .map(
      (p, i) =>
        `<circle cx="${xFor(i).toFixed(1)}" cy="${yFor(p.value).toFixed(1)}" r="2.5" fill="${colour}"><title>${esc(p.time.toISOString().slice(0, 16))} UTC: ${fmtNum(p.value)}</title></circle>`,
    )
    .join("");

  return `<svg class="line-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(ariaLabel)}">${gridLines}<polygon points="${padL},${H - padB} ${linePts} ${W - padR},${H - padB}" fill="${colour}" opacity=".09" /><polyline points="${linePts}" fill="none" stroke="${colour}" stroke-width="2.25" stroke-linejoin="round" />${dots}${xLabels}</svg>`;
}

// Daily counterpart of renderHourLineChart: one point per UTC
// day. Rows are { day, count } from a toStartOfDay() query.
function renderDayLineChart(
  rows: AeRow[],
  days: number,
  colour: string,
  ariaLabel: string,
): string {
  if (rows.length === 0) return `<p class="empty">No data yet.</p>`;

  const totals = new Map<string, number>();
  for (const r of rows) {
    const k = String(r.day);
    totals.set(k, (totals.get(k) || 0) + (Number(r.count) || 0));
  }

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  const grid: Array<{ time: Date; value: number }> = [];
  for (let i = days - 1; i >= 0; i--) {
    const t = new Date(today);
    t.setUTCDate(t.getUTCDate() - i);
    const key = t.toISOString().slice(0, 19).replace("T", " ");
    grid.push({ time: t, value: totals.get(key) || 0 });
  }

  const max = Math.max(...grid.map((p) => p.value), 1);
  const W = 960,
    H = 208,
    padL = 68,
    padR = 32,
    padT = 18,
    padB = 36;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;
  const xFor = (i: number) => padL + (plotW * i) / Math.max(1, grid.length - 1);
  const yFor = (v: number) => padT + plotH - (plotH * v) / max;

  const linePts = grid
    .map((p, i) => `${xFor(i).toFixed(1)},${yFor(p.value).toFixed(1)}`)
    .join(" ");

  const yTicks = max <= 4 ? [0, max] : [0, Math.round(max / 2), max];
  const gridLines = yTicks
    .map(
      (v) =>
        `<line x1="${padL}" x2="${W - padR}" y1="${yFor(v).toFixed(1)}" y2="${yFor(v).toFixed(1)}" stroke="#dce6df" />` +
        `<text x="${padL - 6}" y="${(yFor(v) + 3).toFixed(1)}" text-anchor="end" fill="#51685d" font-size="12" font-family="ui-monospace,monospace">${fmtNum(v)}</text>`,
    )
    .join("");

  const xLabels = grid
    .map((p, i) => ({ i, t: p.time }))
    .filter(
      ({ i }) =>
        (i % Math.ceil((days - 1) / 6) === 0 && i < days - 3) ||
        i === grid.length - 1,
    )
    .map(
      ({ i, t }) =>
        `<text x="${xFor(i).toFixed(1)}" y="${H - 8}" text-anchor="middle" fill="#51685d" font-size="12" font-family="ui-monospace,monospace">${t.toISOString().slice(5, 10)}</text>`,
    )
    .join("");

  const dots = grid
    .map(
      (p, i) =>
        `<circle cx="${xFor(i).toFixed(1)}" cy="${yFor(p.value).toFixed(1)}" r="2.5" fill="${colour}"><title>${esc(p.time.toISOString().slice(0, 10))} UTC: ${fmtNum(p.value)}</title></circle>`,
    )
    .join("");

  return `<svg class="line-chart" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" role="img" aria-label="${esc(ariaLabel)}">${gridLines}<polygon points="${padL},${H - padB} ${linePts} ${W - padR},${H - padB}" fill="${colour}" opacity=".09" /><polyline points="${linePts}" fill="none" stroke="${colour}" stroke-width="2.25" stroke-linejoin="round" />${dots}${xLabels}</svg>`;
}

function statCard(label: string, value: number): string {
  return `<div class="stat"><span class="stat-num">${fmtNum(value)}</span><span class="stat-label">${esc(label)}</span></div>`;
}

// --- Page render ----------------------------------------------------------

function renderDashboard(
  results: QueryResults,
  errors: QueryErrors,
  filters: DashboardFilters,
): string {
  const errorBlock =
    Object.keys(errors).length === 0
      ? ""
      : `<div class="errors"><h3>Query errors</h3><p class="errors-note">A "table not found" error is expected until the matching dataset has received its first write.</p><pre>${esc(JSON.stringify(errors, null, 2))}</pre></div>`;

  const crawlerTotals = rowsOrEmpty(results.agent_totals);
  const crawlerBots = new Set(
    rowsOrEmpty(results.agent_topPaths)
      .map((r) => String(r.bot || ""))
      .filter(Boolean),
  );
  const mcpTools = new Set(
    rowsOrEmpty(results.mcp_recent)
      .map((r) => String(r.tool || ""))
      .filter(Boolean),
  );
  const mcpSurfaces = new Set(
    rowsOrEmpty(results.mcp_surfaces)
      .map((r) => String(r.surface || ""))
      .filter(Boolean),
  );
  const reportTypes = new Set(
    rowsOrEmpty(results.report_recent)
      .map((r) => String(r.type || ""))
      .filter(Boolean),
  );
  const trafficSources = rowsOrEmpty(results.traffic_sources);
  const landings = trafficSources.filter((row) => row.kind === "landing");
  const landingCount = sumCounts({ data: landings });
  const identifiedCount = sumCounts({
    data: landings.filter((row) => row.source !== "Unknown or direct"),
  });
  const landingShares = landings.map((row) => ({
    ...row,
    share: `${((Number(row.count) / landingCount) * 100).toFixed(1)}%`,
  }));
  const trafficCountColumns = {
    numeric: ["count"],
    formatters: { count: fmtNum },
  };

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="robots" content="noindex">
  <title>Site statistics · The Website Specification</title>
  <script>(function(){try{var t=localStorage.getItem("theme");if(t!=="light"&&t!=="dark")t=matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light";document.documentElement.setAttribute("data-theme",t);var m=document.createElement("meta");m.name="theme-color";m.id="theme-color-meta";m.content=t==="dark"?"#0e0e13":"#15803d";document.head.appendChild(m)}catch(e){}})();</script>
  <script src="/theme-toggle.js" defer integrity="sha384-g3Tyri38WB7taCWP0tLpgW4HCLdo1EoPNu6tO0eDX2GytYHQVFIrZaJLmfAAjt5G" crossorigin="anonymous"></script>
  <style>
    @font-face { font-family:Archivo; src:url(/fonts/archivo-extrabold.woff2) format("woff2"); font-weight:800; font-display:swap }
    :root { --ink:#142d27; --muted:#546961; --line:#dce5df; --green:#126838; --paper:#fff; }
    * { box-sizing:border-box }
    body { margin:auto; padding:0 clamp(16px,4vw,56px) 80px; max-width:1280px; background:#f6f8f5; color:var(--ink); font:15px/1.5 system-ui,sans-serif; font-variant-numeric:tabular-nums }
    header { display:flex; align-items:center; justify-content:space-between; gap:16px; padding:25px 0; border-bottom:1px solid var(--line) }
    header a { display:flex; align-items:center; gap:10px; font:800 18px Archivo,system-ui; color:inherit; text-decoration:none; letter-spacing:-.04em }
    header a:hover { color:var(--green) }
    header span { font-size:13px; color:var(--muted) }
    h1,h2,.stat-num { font-family:Archivo,system-ui; font-weight:800; letter-spacing:-.045em; line-height:1.15 }
    h1 { margin:32px 0 20px; font-size:clamp(34px,4vw,52px) }
    h2 { margin:34px 0 14px; font-size:21px; letter-spacing:-.032em }
    .sub,.empty,.filter-stats { color:var(--muted); font-size:14px; margin:10px 0 18px }
    .empty { padding:24px; border:1px dashed #b6c8bc; border-radius:12px; text-align:center }
    .tabs,.filter-row,.panel-head { display:flex; flex-wrap:wrap; align-items:center; gap:8px }
    .tab { cursor:pointer; padding:7px 12px; color:var(--muted); background:transparent; border:0; border-radius:7px; font:600 14px system-ui }
    .tab:hover { color:var(--green); background:#e4efe7 }
    .tab.active,.filter-row button { background:var(--green); color:white }
    :focus-visible { outline:3px solid #399967; outline-offset:3px }
    .section-nav { border-bottom:1px solid #cad8ce; margin-bottom:26px; gap:clamp(4px,1vw,12px) }
    .section-nav .tab { padding:10px 12px 14px; border-radius:0; border-bottom:3px solid transparent; font-size:16px }
    .section-nav .tab.active,.section-nav .tab:hover { background:transparent; color:var(--green); border-color:currentColor }
    .filter-row { font-size:14px; gap:10px; margin-bottom:14px }
    .filter-row label { font-weight:600 }
    .filter-row input,.filter-row select,.filter-row button { padding:9px 14px; border-radius:8px; min-height:40px; max-width:100%; font:inherit }
    .filter-row input,.filter-row select { background:white; border:1px solid #c7d4ca; color:inherit }
    .filter-row select {
      appearance:none;
      padding-right:38px;
      background-image:linear-gradient(45deg,transparent 38%,currentColor 38% 62%,transparent 62%),linear-gradient(135deg,transparent 38%,currentColor 38% 62%,transparent 62%);
      background-position:right 19px center,right 14px center;
      background-size:5px 5px;
      background-repeat:no-repeat;
    }
    @media(forced-colors:active) {
      .filter-row select { appearance:auto; background-image:none; padding-right:14px }
    }
    .filter-row button:hover { background:#084c29 }
    .stats-row,.cols { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:18px }
    .cols { grid-template-columns:repeat(2,minmax(0,1fr)); align-items:start; gap:26px }
    .stat,.table-wrap,.bars,.line-chart { border:1px solid var(--line); background:var(--paper); border-radius:14px; box-shadow:0 2px 3px #183e2905 }
    .stat { display:flex; flex-direction:column-reverse; gap:8px; padding:22px 24px; align-items:start }
    .stat:first-child { background:#104c36; color:white; border-color:#104c36 }
    .stat-num { font-size:clamp(28px,3.3vw,44px); overflow-wrap:anywhere; max-width:100% }
    .stat-label { font-weight:550; color:var(--muted) }
    .stat:first-child .stat-label { color:#c2f0d7 }
    .panel-head { justify-content:space-between; margin:28px 0 10px }
    .panel-title { margin:0 }
    .panel-head .tabs { gap:2px }
    .table-wrap { overflow:auto; max-height:32rem }
    table { width:100%; border-spacing:0; font-size:14px }
    th,td { padding:12px 16px; text-align:left; overflow-wrap:anywhere; min-width:7rem }
    th { position:sticky; top:0; z-index:1; background:#ecf2ed; color:#4e655a; text-transform:uppercase; font-size:11px; letter-spacing:.075em }
    td { border-top:1px solid #e8eee9 }
    td:first-child { font-weight:550 }
    tr:hover td { background:#f0f8f3 }
    .num { text-align:right; min-width:5rem; white-space:nowrap }
    .path,.args { font:13px/1.55 ui-monospace,monospace; color:#36574a }
    .line-chart { width:100%; height:auto; display:block; padding:16px }
    .line-chart circle:hover { stroke:#103a29; stroke-width:3 }
    .bars { padding:18px; display:grid; gap:5px }
    .bar-row { display:grid; grid-template-columns:5em 1fr 5em; gap:10px; align-items:center; font-size:13px }
    .bar { background:#eef2ee; height:12px; border-radius:3px; overflow:hidden }
    .bar-stack { display:flex; height:100% }
    .bar-seg { display:block; height:100% }
    .bar-count { text-align:right }
    .legend { display:flex; flex-wrap:wrap; gap:8px 18px; margin-top:14px; font-size:13px }
    .legend-item { display:inline-flex; align-items:center; gap:6px; overflow-wrap:anywhere }
    .legend-swatch { flex:none; width:10px; height:10px; border-radius:3px }
    .legend-count { color:var(--muted) }
    .err-flag { color:#ac3629 }
    @media(max-width:600px) {
      .line-chart text { font-size:16px }
      .line-chart text[font-size="12"] { font-size:24px }
      .line-chart text[text-anchor="middle"]:last-child { text-anchor:end }
      .line-chart text[text-anchor="end"] { font-size:15px }
      .line-chart text[font-size="12"][text-anchor="end"] { font-size:19px }
      .line-chart polyline { stroke-width:4 }
    }
    @media(max-width:800px) {
      .cols { grid-template-columns:minmax(0,1fr); gap:0 }
      .line-chart { padding:8px }
      .stats-row { gap:8px }
      .stat { padding:14px 10px; justify-content:space-between }
      .stat-label { font-size:12px }
      .stat-num { font-size:clamp(19px,4vw,30px) }
      header { flex-wrap:wrap; gap:8px; padding:18px 0 }
      .section-nav { display:grid; grid-template-columns:1fr 1fr; gap:0 12px }
      .section-nav .tab { font-size:14px; padding:12px 8px }
      form.filter-row { display:grid; grid-template-columns:auto minmax(0,1fr) }
      form.filter-row button { grid-column:2 }
      td,th { padding:10px }
    }
    .errors { background:#2a1010; border:1px solid #5a2020; padding:1rem; border-radius:4px; margin:1.5rem 0; }
    .errors h3 { margin:0 0 .25rem; font-size:.9rem; }
    .errors-note { color:#caa; font-size:.75rem; margin:0 0 .5rem; }
    .errors pre { white-space:pre-wrap; word-break:break-word; font-size:.72rem; color:#fbb; margin:0; }
    .theme-switch { border:1px solid var(--line); background:var(--paper); color:var(--ink); padding:8px 14px; border-radius:9px; font:inherit; cursor:pointer }
    header span { margin-left:auto }
    .theme-switch::after { content:"Dark mode" }
    [data-theme="dark"] .theme-switch::after { content:"Light mode" }
    :root[data-theme="dark"] { color-scheme:dark; --ink:#e7f2ec; --muted:#aec1b9; --line:#31433d; --paper:#16241f; --green:#77dda2 }
    [data-theme="dark"] body { background:#0d1714 }
    [data-theme="dark"] :is(.filter-row input,.filter-row select) { background-color:var(--paper); border-color:var(--line) }
    [data-theme="dark"] :is(.section-nav,td,.empty) { border-color:var(--line) }
    [data-theme="dark"] :is(th,.bar,.tab:hover,tr:hover td) { background:#20362e; color:var(--ink) }
    [data-theme="dark"] :is(.path,.args) { color:#b5d8c6 }
    [data-theme="dark"] :is(.filter-row button,.panel-head .tab.active) { background:#17653f; color:white }
    [data-theme="dark"] .line-chart text { fill:var(--muted) }
    [data-theme="dark"] .line-chart line { stroke:var(--line) }
    [data-theme="dark"] .line-chart polyline { stroke:var(--green) }
    [data-theme="dark"] .line-chart :is(circle,polygon) { fill:var(--green) }
    @media(max-width:600px) {
      header span { order:3; width:100%; margin:0 }
      .theme-switch { padding:6px 8px; font-size:13px }
    }
  </style>
</head>
<body>
  <header>
    <a href="/"><img src="/favicon.svg" width="32" height="32" alt="">The Website Specification</a>
    <span>UTC · Counts adjusted for sampling</span>
    <button class="theme-switch" type="button" data-theme-toggle role="switch" aria-checked="false" aria-label="Dark mode"></button>
  </header>
  <h1>Site statistics</h1>

  ${errorBlock}

  <div class="section-nav tabs" data-tabs="sections">
    <button type="button" class="tab${filters.section === "crawlers" ? " active" : ""}" data-tab="section-crawlers">Crawlers</button>
    <button type="button" class="tab${filters.section === "traffic" ? " active" : ""}" data-tab="section-traffic">Traffic sources</button>
    <button type="button" class="tab${filters.section === "mcp" ? " active" : ""}" data-tab="section-mcp">MCP / A2A usage</button>
    <button type="button" class="tab" data-tab="section-reports">Browser reports</button>
  </div>

  <div id="section-traffic" class="tab-pane"${filters.section === "traffic" ? "" : " hidden"}>
    <form class="filter-row" method="get" action="/admin/stats">
      <input type="hidden" name="section" value="traffic">
      <input type="hidden" name="format" value="${filters.markdownOnly ? "markdown" : "all"}">
      <input type="hidden" name="days" value="${filters.days}">
      <label for="traffic-days">Reporting period</label>
      <select id="traffic-days" name="trafficDays">
        ${HISTORY_DAYS.map((days) => `<option value="${days}"${filters.trafficDays === days ? " selected" : ""}>Last ${days} days</option>`).join("")}
      </select>
      <noscript><button type="submit" class="tab">Apply</button></noscript>
    </form>
    <h2>Traffic sources — last ${filters.trafficDays} days</h2>
    <p class="sub">Counts are successful HTML requests observed by the site. Landing requests exclude known automation and identifiable internal navigation.</p>
    ${
      errors.traffic_sources
        ? '<p class="empty">Traffic sources are unavailable until the dataset receives its first request, or if the query fails.</p>'
        : `
        <div class="stats-row">
          ${statCard("Landing requests", landingCount)}
          ${statCard("Link previews", sumCounts({ data: trafficSources.filter((row) => row.kind === "preview") }))}
          ${statCard("Crawler requests", sumCounts({ data: trafficSources.filter((row) => row.kind === "crawler") }))}
        </div>
        <h2>Landing requests</h2>
        <p class="sub">${landingCount ? `${((identifiedCount / landingCount) * 100).toFixed(1)}% had a recognizable source.` : "Collection starts at deployment."} Google Search rows count requests with a matching referrer.</p>
        ${renderTable(["source", "count", "share"], landingShares, { ...trafficCountColumns, numeric: ["count", "share"] })}

        <h2>Link preview fetches</h2>
        <p class="sub">Platforms can reuse a cached preview and may fetch the same page more than once.</p>
        ${renderTable(
          ["source", "count"],
          trafficSources.filter((row) => row.kind === "preview"),
          trafficCountColumns,
        )}

        <h2>Crawler and agent requests</h2>
        ${renderTable(
          ["source", "count"],
          trafficSources.filter((row) => row.kind === "crawler"),
          trafficCountColumns,
        )}

        <h2>Other automated client by User-Agent</h2>
        <p class="sub">Top 100 self-reported product names and versions. Earlier requests appear as “Unrecorded”.</p>
        ${
          errors.traffic_automated
            ? '<p class="empty">User-Agent breakdown could not be loaded.</p>'
            : renderTable(
                ["product", "count"],
                rowsOrEmpty(results.traffic_automated).map((row) => ({
                  ...row,
                  product: row.product || "Unrecorded",
                })),
                trafficCountColumns,
              )
        }
      `
    }
  </div>

  <div id="section-crawlers" class="tab-pane"${filters.section === "crawlers" ? "" : " hidden"}>
    <form class="filter-row" method="get" action="/admin/stats">
      <label for="crawler-format">Content type</label>
      <select id="crawler-format" name="format">
        <option value="all"${filters.markdownOnly ? "" : " selected"}>All requests</option>
        <option value="markdown"${filters.markdownOnly ? " selected" : ""}>Markdown only</option>
      </select>
      <label for="crawler-days">Graph period</label>
      <select id="crawler-days" name="days">
        ${HISTORY_DAYS.map((days) => `<option value="${days}"${filters.days === days ? " selected" : ""}>Last ${days} days</option>`).join("")}
      </select>
      <input type="hidden" name="trafficDays" value="${filters.trafficDays}">
      <noscript><button type="submit" class="tab">Apply</button></noscript>
    </form>
    <p class="sub">${filters.markdownOnly ? "Showing Markdown requests across all crawler charts and tables: .md URLs or requests accepting text/markdown." : "Showing all logged crawler requests."}</p>
    <div class="stats-row">
      ${statCard(
        "Crawls 24h",
        crawlerTotals.reduce((total, row) => total + Number(row.recent), 0),
      )}
      ${statCard("Crawls 7d", sumCounts(results.agent_totals))}
      ${statCard("Distinct bots 7d", crawlerTotals.length)}
    </div>

    <h2>Requests per day — last ${filters.days} days${filters.markdownOnly ? " · Markdown only" : ""}</h2>
    ${errors.agent_daily ? '<p class="empty">Request history could not be loaded.</p>' : renderDayLineChart(rowsOrEmpty(results.agent_daily), filters.days, "#158044", `Crawler requests per day, last ${filters.days} days${filters.markdownOnly ? ", Markdown only" : ""}`)}
    <p class="sub">Daily totals in UTC; today is incomplete. Days without recorded requests show zero.</p>

    <div class="cols">
      <div>
        <h2>Crawls per hour — last 24h</h2>
        ${renderHourLineChart(rowsOrEmpty(results.agent_hourly), "#158044", "Crawls per hour, last 24h")}
      </div>
      <div>
        <div class="panel-head">
          <h2 class="panel-title">Top bots</h2>
          <div class="tabs" data-tabs="agent-top">
            <button type="button" class="tab active" data-tab="bots-24h">24h</button>
            <button type="button" class="tab" data-tab="bots-7d">7d</button>
            <button type="button" class="tab" data-tab="bots-30d">30d</button>
          </div>
        </div>
        <div id="bots-24h" class="tab-pane">${renderTable(["bot", "mime", "count"], rowsOrEmpty(results.agent_top24h), botMimeCountCols)}</div>
        <div id="bots-7d" class="tab-pane" hidden>${renderTable(["bot", "mime", "count"], rowsOrEmpty(results.agent_top7d), botMimeCountCols)}</div>
        <div id="bots-30d" class="tab-pane" hidden>${renderTable(["bot", "mime", "count"], rowsOrEmpty(results.agent_top30d), botMimeCountCols)}</div>
      </div>
    </div>

    <h2>Detection source — last 7d</h2>
    ${renderTable(["source", "count"], rowsOrEmpty(results.agent_sources), countCol)}

    <h2>Web Bot Auth and HTTP signature headers — last 7d</h2>
    <p class="sub">Requests with any of the three headers. The claim shows the Signature-Agent value when available. Any combination can be self-reported. Cloudflare’s classification describes the request.</p>
    ${
      errors.agent_webBotAuth
        ? '<p class="empty">HTTP signature header activity could not be loaded.</p>'
        : renderTable(
            ["headers", "claim", "bot", "classification", "count"],
            rowsOrEmpty(results.agent_webBotAuth),
            {
              numeric: ["count"],
              formatters: {
                count: fmtNum,
                classification: (value) =>
                  value === "signed-agent"
                    ? "Cloudflare signed agent"
                    : value === "verified"
                      ? "Cloudflare verified bot"
                      : "No Cloudflare classification",
              },
            },
          )
    }

    <h2>Requests per hour — last 24h</h2>
    ${renderHourlyStacked(rowsOrEmpty(results.agent_hourly))}

    <h2>Top paths per bot — last 7d</h2>
    <div class="filter-row" data-filter-for="agent-paths-table">
      <select data-col="0">
        <option value="">All bots</option>
        ${[...crawlerBots]
          .sort((a, b) => a.localeCompare(b))
          .map((b) => `<option value="${esc(b)}">${esc(b)}</option>`)
          .join("")}
      </select>
      <input type="search" data-col="1" placeholder="Filter path…" autocomplete="off" spellcheck="false">
      <span class="filter-stats" data-filter-stats></span>
    </div>
    <div id="agent-paths-table">
      ${renderTable(
        ["bot", "path", "mime", "count"],
        rowsOrEmpty(results.agent_topPaths),
        {
          numeric: ["count"],
          formatters: {
            path: (v) => `<span class="path">${esc(v)}</span>`,
            mime: fmtMime,
            count: (v) => fmtNum(v),
          },
        },
      )}
    </div>
  </div>

  <div id="section-mcp" class="tab-pane"${filters.section === "mcp" ? "" : " hidden"}>
    <form class="filter-row" method="get" action="/admin/stats">
      <input type="hidden" name="section" value="mcp">
      <input type="hidden" name="format" value="${filters.markdownOnly ? "markdown" : "all"}">
      <label for="mcp-days">Graph period</label>
      <select id="mcp-days" name="days">
        ${HISTORY_DAYS.map((days) => `<option value="${days}"${filters.days === days ? " selected" : ""}>Last ${days} days</option>`).join("")}
      </select>
      <input type="hidden" name="trafficDays" value="${filters.trafficDays}">
      <noscript><button type="submit" class="tab">Apply</button></noscript>
    </form>
    <div class="stats-row">
      ${statCard("Calls 24h", sumCounts(results.mcp_hourly))}
      ${statCard("Tool calls 7d", sumCounts(results.mcp_tools7d))}
      ${statCard("Errors 7d", firstCount(results.mcp_errors))}
    </div>

    <h2>Calls per day — last ${filters.days} days</h2>
    ${errors.mcp_daily ? '<p class="empty">Call history could not be loaded.</p>' : renderDayLineChart(rowsOrEmpty(results.mcp_daily), filters.days, "#10b981", `MCP/A2A calls per day, last ${filters.days} days`)}
    <p class="sub">Daily totals in UTC; today is incomplete. Days without recorded calls show zero.</p>

    <div class="cols">
      <div>
        <h2>Calls per hour — last 24h</h2>
        ${renderHourLineChart(rowsOrEmpty(results.mcp_hourly), "#10b981", "MCP/A2A calls per hour, last 24h")}
      </div>
      <div>
        <div class="panel-head">
          <h2 class="panel-title">Top tools</h2>
          <div class="tabs" data-tabs="mcp-top">
            <button type="button" class="tab active" data-tab="tools-24h">24h</button>
            <button type="button" class="tab" data-tab="tools-7d">7d</button>
          </div>
        </div>
        <div id="tools-24h" class="tab-pane">${renderTable(["tool", "count"], rowsOrEmpty(results.mcp_tools24h), countCol)}</div>
        <div id="tools-7d" class="tab-pane" hidden>${renderTable(["tool", "count"], rowsOrEmpty(results.mcp_tools7d), countCol)}</div>
      </div>
    </div>

    <div class="cols">
      <div>
        <h2>Methods — last 7d</h2>
        ${renderTable(["method", "count"], rowsOrEmpty(results.mcp_methods), countCol)}
      </div>
      <div>
        <h2>Surfaces — last 7d</h2>
        ${renderTable(
          ["surface", "count"],
          rowsOrEmpty(results.mcp_surfaces).map((r) => ({
            surface: r.surface || "remote",
            count: r.count,
          })),
          countCol,
        )}
      </div>
    </div>

    <div class="cols">
      <div>
        <h2>Protocol versions — last 30d</h2>
        ${renderTable(
          ["protocol", "count"],
          rowsOrEmpty(results.mcp_protocols).map((r) => ({
            protocol: r.protocol || "(none)",
            count: r.count,
          })),
          countCol,
        )}
      </div>
      <div>
        <h2>Clients — last 30d</h2>
        ${renderTable(
          ["client", "version", "count"],
          rowsOrEmpty(results.mcp_clients).map((r) => ({
            client: r.client || "(unknown)",
            version: r.version || "",
            count: r.count,
          })),
          countCol,
        )}
      </div>
    </div>

    <h2>Recent calls — last 30d</h2>
    <div class="filter-row" data-filter-for="mcp-recent-table">
      <select data-col="1">
        <option value="">All surfaces</option>
        ${[...mcpSurfaces]
          .sort((a, b) => a.localeCompare(b))
          .map((s) => `<option value="${esc(s)}">${esc(s)}</option>`)
          .join("")}
      </select>
      <select data-col="3">
        <option value="">All tools</option>
        ${[...mcpTools]
          .sort((a, b) => a.localeCompare(b))
          .map((t) => `<option value="${esc(t)}">${esc(t)}</option>`)
          .join("")}
      </select>
      <input type="search" data-col="4" placeholder="Filter arguments…" autocomplete="off" spellcheck="false">
      <span class="filter-stats" data-filter-stats></span>
    </div>
    <div id="mcp-recent-table">
      ${renderTable(
        ["time", "surface", "method", "tool", "args", "error"],
        rowsOrEmpty(results.mcp_recent),
        {
          formatters: {
            time: (v) => esc(String(v).slice(5, 16)),
            surface: (v) => esc(v || "remote"),
            args: (v) => `<span class="args">${esc(v)}</span>`,
            error: (v) =>
              v === "1"
                ? '<span class="err-flag" title="returned an error">error</span>'
                : "",
          },
        },
      )}
    </div>
  </div>

  <div id="section-reports" class="tab-pane" hidden>
    <div class="stats-row">
      ${statCard("Reports 24h", sumCounts(results.report_types24h))}
      ${statCard("Reports 7d", sumCounts(results.report_types7d))}
      ${statCard("Distinct types 7d", rowsOrEmpty(results.report_types7d).length)}
    </div>

    <div class="cols">
      <div>
        <h2>Reports per hour — last 24h</h2>
        ${renderHourLineChart(rowsOrEmpty(results.report_hourly), "#f59e0b", "Browser policy reports per hour, last 24h")}
      </div>
      <div>
        <h2>Report types — last 7d</h2>
        ${renderTable(["type", "count"], rowsOrEmpty(results.report_types7d), countCol)}
      </div>
    </div>

    <h2>Top CSP directives — last 7d</h2>
    ${renderTable(["directive", "count"], rowsOrEmpty(results.report_directives7d), countCol)}

    <h2>Recent reports — last 30d</h2>
    <div class="filter-row" data-filter-for="report-recent-table">
      <select data-col="1">
        <option value="">All types</option>
        ${[...reportTypes]
          .sort((a, b) => a.localeCompare(b))
          .map((t) => `<option value="${esc(t)}">${esc(t)}</option>`)
          .join("")}
      </select>
      <input type="search" data-col="2" placeholder="Filter path…" autocomplete="off" spellcheck="false">
      <span class="filter-stats" data-filter-stats></span>
    </div>
    <div id="report-recent-table">
      ${renderTable(
        [
          "time",
          "type",
          "path",
          "directive",
          "blocked",
          "disposition",
          "detail",
        ],
        rowsOrEmpty(results.report_recent),
        {
          formatters: {
            time: (v) => esc(String(v).slice(5, 16)),
            path: (v) => `<span class="path">${esc(v)}</span>`,
            blocked: (v) => `<span class="path">${esc(v)}</span>`,
            detail: (v) => `<span class="path">${esc(v)}</span>`,
          },
        },
      )}
    </div>
  </div>

  <!-- SRI so this satisfies Integrity-Policy; the URL carries a slice of it so
       a deploy can't collide with a stale cached copy. See ADMIN_STATS_SRI. -->
  <script src="/admin-stats.js?v=${hashVersion(ADMIN_STATS_SRI)}" defer integrity="${ADMIN_STATS_SRI}" crossorigin="anonymous"></script>
</body>
</html>`;
}
