#!/usr/bin/env node
// Generates the Usage & limits dashboard, the usage page's bindings and
// allowance table, and the usage alert rules, all from monitoring/limits.json.
//
//   npm run gen-usage      # regenerate after editing limits.json
//
// Every allowance is defined once below: how to measure it, how exact that is,
// and whether it alerts. The outputs are deterministic, so re-running with an
// unchanged limits.json changes nothing.
const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const limits = JSON.parse(fs.readFileSync(path.join(root, 'monitoring/limits.json'), 'utf8'));
const OUT = {
  dashboard: 'monitoring/dashboards/usage.json',
  bindings: 'monitoring/pages/usage/pages.bindings.json',
  pageTable: 'monitoring/pages/usage/src/usage.ts',
  alerts: 'monitoring/alerts/usage-rules.json'
};

const DS = {
  prom: { type: 'prometheus', uid: 'grafanacloud-prom' },
  usage: { type: 'prometheus', uid: 'grafanacloud-usage' },
  logs: { type: 'loki', uid: 'grafanacloud-logs' },
  traces: { type: 'tempo', uid: 'grafanacloud-traces' },
  expr: { type: '__expr__', uid: '__expr__' }
};
const SUPABASE = 'supabase_project_ref="czkkdskwgxdyliwneutm"';
// Vercel bills every function run on its deployments (production and previews):
// API requests and the cron. Local development is not Vercel usage.
const INVOCATIONS = '{resource.service.name="paintapp-api" && resource.deployment.environment.name=~"production|preview" && (kind=server || name=~"job .*")}';
// Page views on Vercel deployments (localhost development is not Vercel traffic).
const PAGE_VIEWS = 'sum(count_over_time({service_name="paintapp", deployment_environment=~"production|preview", kind="event"} | logfmt | event_name="faro.performance.navigation" [$__range])) or vector(0)';

// Query builders. `range` marks queries whose window follows the selected time
// range (month to date); the rest report the current value.
const tempo = (query) => ({ ds: 'traces', query });
const loki = (query) => ({ ds: 'logs', query });
const prom = (ds, query) => ({ ds, query });
// Real Vercel usage and spend: the latest month-to-date figure that the cron reports from
// Vercel's billing API (api/_lib/vercel-usage.js). No data when VERCEL_BILLING_TOKEN is unset.
// `scale` converts units inside LogQL (an empty result stays empty instead of erroring in math).
// The dashboard and page read from the start of the month (`$__range`, "this month so far"), so
// last month's totals can't show up as this month's. Alerts can't follow the month, so they only
// trust a report from the last 75 minutes (`alertWindow`): after midnight on the 1st that is at
// most a few minutes of stale data, and a failed report means no data, not a false alert.
const BILLED_SELECTOR = '{service_name="paintapp-vercel", deployment_environment_name="production"} | event_name="vercel.usage"';
const billed = (id, field, scale) => ({ ...loki(`max(last_over_time(${BILLED_SELECTOR} | vercel_usage_id="${id}" | unwrap vercel_usage_${field} [$__range]))${scale ? ` * ${scale}` : ''}`), alertWindow: '75m' });
// 1 when billed data exists for this month, else 0: switches the estimate off.
const hasBilled = (id) => loki(`count(max(last_over_time(${BILLED_SELECTOR} | vercel_usage_id="${id}" | unwrap vercel_usage_quantity [$__range]))) or vector(0)`);

// kind: 'month' = builds up over the month (projected to month end);
//       'level' = a current amount (database size, series, users).
// quality: 'exact' | 'estimate' | 'upper bound'
const VP = limits.vercel;
const S = limits.supabase.allowances;
const mem = limits.vercel.functionMemoryGb;
const pv = limits.pageView;
const ALLOWANCES = [
  // Vercel (Pro): spend and credit from Vercel's billing API (exact). Pro has no fixed
  // per-resource allowances, so resources are shown for information (limit: null), with
  // the trace/Faro estimates as a fallback until billing data arrives.
  { id: 'vercelSpend', service: 'vercel', label: 'On-demand spend', unit: 'currencyUSD', kind: 'month', quality: 'exact', alert: true,
    limit: VP.budgetUsd.value, limitName: VP.budgetUsd.placeholder ? 'budget (placeholder)' : 'budget',
    queries: { a: billed('total', 'billed_usd') }, used: '$a',
    how: "billed usage this month after the monthly credit, from Vercel's billing API; budget from limits.json, matching Vercel spend management" },
  { id: 'vercelCredit', service: 'vercel', label: 'Monthly credit used', unit: 'currencyUSD', kind: 'month', quality: 'exact', alert: false,
    limit: VP.creditUsd, limitName: 'credit', verdict: false,
    queries: { a: billed('total', 'credit_usd') }, used: `($a + ${VP.creditUsd} - abs($a - ${VP.creditUsd})) / 2`, usedJs: `Math.min(a, ${VP.creditUsd})`,
    how: `credit used this month, from Vercel's billing API (credit charge lines, else effective minus billed cost), capped at the $${VP.creditUsd} monthly credit; beyond it is billed, see On-demand spend. Not part of the overall verdict` },
  { id: 'vercelInvocations', service: 'vercel', label: 'Function invocations', unit: 'short', kind: 'month', quality: 'exact', alert: false, limit: null,
    queries: { a: billed('invocations', 'quantity') }, used: '$a', how: "Vercel's billing API",
    fallback: { quality: 'estimate', queries: { c: tempo(`${INVOCATIONS} | count_over_time()`), e: hasBilled('invocations') }, used: '$c', how: 'API requests and cron runs recorded in traces' } },
  { id: 'vercelCpu', service: 'vercel', label: 'Active CPU', unit: 'h', kind: 'month', quality: 'exact', alert: false, limit: null,
    queries: { a: billed('activeCpu', 'quantity') }, used: '$a', how: "Vercel's billing API (hours)",
    fallback: { quality: 'upper bound', queries: { c: tempo(`${INVOCATIONS} | sum_over_time(duration)`), e: hasBilled('activeCpu') }, used: '$c / 3600', how: 'total function run time; Vercel only counts CPU time, so the real figure is lower' } },
  { id: 'vercelMemory', service: 'vercel', label: 'Provisioned memory', unit: 'GB·h', kind: 'month', quality: 'exact', alert: false, limit: null,
    queries: { a: billed('memory', 'quantity') }, used: '$a', how: "Vercel's billing API (GB-hours)",
    fallback: { quality: 'estimate', queries: { c: tempo(`${INVOCATIONS} | sum_over_time(duration)`), e: hasBilled('memory') }, used: `$c / 3600 * ${mem}`, how: `function run time × ${mem} GB` } },
  { id: 'vercelEdge', service: 'vercel', label: 'Edge requests', unit: 'short', kind: 'month', quality: 'exact', alert: false, limit: null,
    queries: { a: billed('edgeRequests', 'quantity') }, used: '$a', how: "Vercel's billing API",
    fallback: { quality: 'estimate', queries: { c: loki(PAGE_VIEWS), d: tempo(`${INVOCATIONS} | count_over_time()`), e: hasBilled('edgeRequests') }, used: `$c * ${pv.requests} + $d`, how: `page views × ${pv.requests} files, plus API calls` } },
  { id: 'vercelTransfer', service: 'vercel', label: 'Data transfer', unit: 'decbytes', kind: 'month', quality: 'exact', alert: false, limit: null,
    queries: { a: billed('transfer', 'quantity', 1e9) }, used: '$a', how: "Vercel's billing API (Fast Data Transfer)",
    fallback: { quality: 'estimate', queries: { c: loki(PAGE_VIEWS), e: hasBilled('transfer') }, used: `$c * ${pv.bytes}`, how: `page views × ${pv.bytes / 1e6} MB` } },
  // Supabase
  { id: 'supabaseDb', service: 'supabase', label: 'Database size', unit: 'decbytes', kind: 'level', quality: 'exact', alert: true,
    limit: S.dbBytes.limit, queries: { a: prom('prom', `max(pg_database_size_bytes{${SUPABASE}, datname="postgres"})`) }, used: '$a',
    how: 'size of the postgres database' },
  { id: 'supabaseEgress', service: 'supabase', label: 'Egress', unit: 'decbytes', kind: 'month', quality: 'upper bound', alert: false,
    limit: S.egressBytes.limit, queries: { a: prom('prom', `sum(increase(node_network_transmit_bytes_total{${SUPABASE}, device="ens5"}[$__range]))`) }, used: '$a',
    how: "all traffic leaving the database server, including Supabase's own backups and monitoring; see Supabase's usage page for the billed figure" },
  // Grafana Cloud: exact, from its billing metrics; the allowance is read live.
  ...[
    ['grafanaSeries', 'Metric series', 'grafanacloud_org_metrics_billable_series', 'grafanacloud_org_metrics_included_series', 'short', 'level'],
    ['grafanaLogs', 'Logs', 'grafanacloud_org_logs_usage', 'grafanacloud_org_logs_included_usage', 'decgbytes', 'month'],
    ['grafanaTraces', 'Traces', 'grafanacloud_org_traces_usage', 'grafanacloud_org_traces_included_usage', 'decgbytes', 'month'],
    ['grafanaSessions', 'Browser sessions (Faro)', 'grafanacloud_org_fe_o11y_billable_sessions', 'grafanacloud_org_fe_o11y_included_sessions', 'short', 'month'],
    ['grafanaChecks', 'Uptime check runs', 'grafanacloud_org_sm_billable_check_executions', 'grafanacloud_org_sm_included_check_executions', 'short', 'month'],
    ['grafanaUsers', 'Grafana users', 'grafanacloud_org_grafana_billable_users', 'grafanacloud_org_grafana_included_users', 'short', 'level']
  ].map(([id, label, usage, included, unit, kind]) => ({
    id, service: 'grafana', label, unit, kind, quality: 'exact', alert: true, limit: null,
    queries: { a: prom('usage', `max(${usage})`), b: prom('usage', `max(${included})`) }, used: '$a', limitRef: 'b',
    how: 'Grafana Cloud billing data'
  }))
];
const SERVICES = [
  { id: 'vercel', title: 'Vercel', plan: limits.vercel.plan, note: limits.vercel.onLimit },
  { id: 'supabase', title: 'Supabase', plan: limits.supabase.plan, note: limits.supabase.onLimit },
  { id: 'grafana', title: 'Grafana Cloud', plan: limits.grafana.plan, note: limits.grafana.onLimit }
];
const serviceTitle = (id) => SERVICES.find((s) => s.id === id).title;
const hasLimit = (a) => a.limit !== null || Boolean(a.limitRef);
// Real queries (a, b) plus fallback estimate queries (c, d).
const allQueries = (a) => ({ ...a.queries, ...(a.fallback ? a.fallback.queries : {}) });
const pctExpr = (a) => (a.limitRef ? `(${a.used}) / $${a.limitRef} * 100` : `(${a.used}) / ${a.limit} * 100`);

// ---------- Dashboard ----------
let nextId = 1;
const PCT_PANEL = {}; // service id -> its '% of plan used' panel, for alert links
const refOf = (a, key) => `${a.id}_${key}`;
const withRefs = (a, expr) => expr.replace(/\$([a-e])\b/g, (_, k) => `$${refOf(a, k)}`);
function target(a, key) {
  const q = allQueries(a)[key];
  const base = { refId: refOf(a, key), datasource: DS[q.ds], hide: true };
  if (q.ds === 'traces') return { ...base, queryType: 'traceql', query: q.query, metricsQueryType: 'instant', tableType: 'traces', limit: 20 };
  if (q.ds === 'logs') return { ...base, expr: q.query, queryType: 'instant' };
  return { ...base, expr: q.query, instant: true, range: false };
}
const math = (refId, expression) => ({ refId, datasource: DS.expr, type: 'math', expression });
const byRef = (refId, props) => ({ matcher: { id: 'byFrameRefID', options: refId }, properties: props });

function usagePanels(service, y) {
  const list = ALLOWANCES.filter((a) => a.service === service.id);
  const limited = list.filter(hasLimit);
  const raw = list.flatMap((a) => Object.keys(allQueries(a)).map((k) => target(a, k)));
  const h = Math.max(6, 2 + list.length * 1.5);
  const mark = (a) => (a.quality === 'exact' ? '' : a.quality === 'estimate' ? ' ≈' : ' ≤');
  const pct = {
    id: nextId++, type: 'bargauge', title: `${service.title}: % of ${service.id === 'vercel' ? 'budget and credit' : 'plan'} used`,
    description: '≈ estimate · ≤ upper bound (the real figure is lower). Month-to-date for amounts that build up over the month.',
    datasource: { type: 'datasource', uid: '-- Mixed --' }, gridPos: { x: 0, y, w: 12, h },
    targets: [...raw, ...limited.map((a) => math(`P_${a.id}`, withRefs(a, pctExpr(a))))],
    options: { orientation: 'horizontal', displayMode: 'gradient', showUnfilled: true, valueMode: 'color', namePlacement: 'left', minVizHeight: 16, maxVizHeight: 24, reduceOptions: { calcs: ['lastNotNull'], fields: '', values: false } },
    fieldConfig: {
      defaults: { unit: 'percent', min: 0, max: 100, decimals: 1, color: { mode: 'thresholds' },
        thresholds: { mode: 'absolute', steps: [{ color: 'green', value: null }, { color: 'orange', value: limits.alertAt * 100 }, { color: 'red', value: 95 }] } },
      overrides: limited.map((a) => byRef(`P_${a.id}`, [{ id: 'displayName', value: a.label + mark(a) }]))
    }
  };
  PCT_PANEL[service.id] = pct.id;
  const used = {
    id: nextId++, type: 'stat', title: `${service.title}: used this month`,
    description: list.map((a) => `${a.label}: ${a.how}${a.fallback ? ` (until billing data arrives: ≈ ${a.fallback.how})` : ''}.`).join(' '),
    datasource: { type: 'datasource', uid: '-- Mixed --' }, gridPos: { x: 12, y, w: 12, h },
    targets: [...raw, ...list.map((a) => math(`U_${a.id}`, withRefs(a, a.used))),
      // The estimate is NaN (shown as "billed data in use") once billed data exists for the month.
      ...list.filter((a) => a.fallback).map((a) => math(`E_${a.id}`, withRefs(a, `(${a.fallback.used}) * (1 - $e) / (1 - $e)`)))],
    options: { reduceOptions: { calcs: ['lastNotNull'], fields: '', values: false }, orientation: 'auto', textMode: 'value_and_name', colorMode: 'none', graphMode: 'none', justifyMode: 'auto', wideLayout: true },
    fieldConfig: {
      defaults: { decimals: 2, color: { mode: 'fixed', fixedColor: 'text' }, noValue: '–' },
      overrides: [
        ...list.map((a) => byRef(`U_${a.id}`, [
          { id: 'displayName', value: `${a.label}${mark(a)} ${a.limitRef ? '(of free allowance)' : a.limit === null ? '(billed)' : `(of ${fmtLimit(a)} ${a.limitName || 'allowance'})`}` },
          { id: 'unit', value: a.unit === 'GB·h' ? 'suffix: GB·h' : a.unit },
          { id: 'decimals', value: a.unit === 'short' ? 0 : 2 }
        ])),
        ...list.filter((a) => a.fallback).map((a) => byRef(`E_${a.id}`, [
          { id: 'mappings', value: [{ type: 'special', options: { match: 'nan', result: { text: 'billed data in use' } } }, { type: 'special', options: { match: 'null+nan', result: { text: 'billed data in use' } } }] },
          { id: 'displayName', value: `${a.label} ${a.fallback.quality === 'upper bound' ? '≤' : '≈'} estimate` },
          { id: 'unit', value: a.unit === 'GB·h' ? 'suffix: GB·h' : a.unit },
          { id: 'decimals', value: a.unit === 'short' ? 0 : 2 }
        ]))
      ]
    }
  };
  return { panels: [pct, used], height: h };
}
function fmtLimit(a) {
  const n = a.limit;
  if (a.unit === 'decbytes') return n >= 1e9 ? `${n / 1e9} GB` : `${n / 1e6} MB`;
  if (a.unit === 'h') return `${n} h`;
  if (a.unit === 'currencyUSD') return `$${n}`;
  if (a.unit === 'GB·h') return `${n} GB·h`;
  return n >= 1e6 ? `${n / 1e6}M` : n.toLocaleString('en-US');
}

function buildDashboard() {
  nextId = 1;
  const panels = [];
  const intro = [
    `**Plan usage.** Vercel is on Pro: the risk is the bill, so it shows spend against the budget and the monthly credit, plus resources for information. Supabase and Grafana are on free plans, where the risk is being paused or cut off. Orange from 80%, red from 95%. Alerts fire at ${limits.alertAt * 100}%.`,
    '',
    ...SERVICES.map((s) => `- **${s.title}** (${s.plan}): ${s.note}`),
    '',
    `Vercel figures come from its billing API, reported hourly by the cron. Until that is set up (VERCEL_BILLING_TOKEN), the resource rows show ≈ estimates from our traces and Faro page views. ≈ marks estimates, ≤ upper bounds. Limits checked ${limits.checked}; edit \`monitoring/limits.json\` when a plan changes.${VP.budgetUsd.placeholder ? ' **The Vercel budget is a placeholder** (Vercel\'s $200 default): set the real one in limits.json.' : ''}`
  ].join('\n');
  panels.push({ id: nextId++, type: 'text', title: 'How to read this', gridPos: { x: 0, y: 0, w: 16, h: 9 }, options: { mode: 'markdown', content: intro } });
  panels.push({
    id: nextId++, type: 'stat', title: 'Grafana overage this month', description: "Exact, from Grafana's billing data. Vercel spend is in the Vercel row below; Supabase Free can't be billed (it stops at the limit instead).",
    datasource: DS.usage, gridPos: { x: 16, y: 0, w: 8, h: 9 },
    targets: [{ refId: 'A', datasource: DS.usage, expr: 'max(avg without(monetary) (grafanacloud_org_total_overage))', instant: true, range: false }],
    options: { reduceOptions: { calcs: ['lastNotNull'], fields: '', values: false }, colorMode: 'value', graphMode: 'none', textMode: 'value' },
    fieldConfig: { defaults: { unit: 'currencyUSD', decimals: 2, color: { mode: 'thresholds' }, thresholds: { mode: 'absolute', steps: [{ color: 'green', value: null }, { color: 'orange', value: 0.01 }] } }, overrides: [] }
  });
  let y = 9;
  for (const s of SERVICES) {
    panels.push({ id: nextId++, type: 'row', title: `${s.title} · ${s.plan}`, collapsed: false, gridPos: { x: 0, y, w: 24, h: 1 }, panels: [] });
    y += 1;
    const { panels: p, height } = usagePanels(s, y);
    panels.push(...p);
    y += height;
  }
  return {
    uid: 'paintapp-usage', title: 'Paintapp — Usage & limits', tags: ['paintapp', 'usage'], timezone: 'browser',
    editable: true, schemaVersion: 39, refresh: '1h', time: { from: 'now/M', to: 'now' },
    description: 'Generated by scripts/gen-usage.js from monitoring/limits.json. Do not edit by hand.',
    links: [{ title: 'paintapp', type: 'dashboards', tags: ['paintapp'], asDropdown: true, includeVars: false, keepTime: false }],
    templating: { list: [] }, annotations: { list: [] }, panels
  };
}

// ---------- Page bindings + allowance table ----------
function buildBindings() {
  const b = {};
  for (const a of ALLOWANCES) {
    for (const [k, q] of Object.entries(allQueries(a))) {
      if (k === 'e') continue; // dashboard-only (switches the estimate off); a page allows at most 32 bindings
      const name = refOf(a, k);
      const title = `${serviceTitle(a.service)} · ${a.label} (${k === 'b' && a.limitRef ? 'allowance' : k === 'c' || k === 'd' ? 'estimate' : 'raw'})`;
      if (q.ds === 'traces') b[name] = { title, datasourceUid: DS.traces.uid, query: { query: q.query, queryType: 'traceql', metricsQueryType: 'instant' } };
      else if (q.ds === 'logs') b[name] = { title, datasourceUid: DS.logs.uid, query: { expr: q.query, queryType: 'instant' } };
      else b[name] = { title, datasourceUid: DS[q.ds].uid, query: { expr: q.query, instant: true } };
    }
  }
  b.grafanaOverage = { title: 'Grafana overage this month (USD)', datasourceUid: DS.usage.uid, query: { expr: 'max(avg without(monetary) (grafanacloud_org_total_overage))', instant: true } };
  b.grafanaOrg = { title: 'Grafana org info (trial end date label)', datasourceUid: DS.usage.uid, query: { expr: 'grafanacloud_org_info', instant: true } };
  return b;
}
// A JS string literal for generated source. JSON.stringify alone leaves '<', '>' and the
// line/paragraph separators raw; escape them so no config value can end a script block or
// break the generated file (CodeQL js/bad-code-sanitization).
const CODE_UNSAFE = { '<': '\\u003C', '>': '\\u003E', '\u2028': '\\u2028', '\u2029': '\\u2029' };
function jsString(value) {
  return JSON.stringify(value).replace(/[<>\u2028\u2029]/g, (c) => CODE_UNSAFE[c]);
}
function buildPageTable() {
  // `used` is turned into a JS function of the raw values (a, b).
  const rows = ALLOWANCES.map((a) => {
    const fn = (a.usedJs || a.used).replace(/\$([ab])\b/g, '$1');
    const f = a.fallback;
    const fallback = f
      ? `,\n    fallback: { quality: '${f.quality}', refs: ${JSON.stringify(Object.keys(f.queries).filter((k) => k !== 'e').map((k) => refOf(a, k)))}, used: (a: number, b: number) => ${f.used.replace(/\$c\b/g, 'a').replace(/\$d\b/g, 'b')}, how: ${jsString(f.how)} }`
      : '';
    return `  { id: '${a.id}', service: '${a.service}', label: ${jsString(a.label)}, unit: '${a.unit}', kind: '${a.kind}', quality: '${a.quality}', alert: ${a.alert}, verdict: ${a.verdict !== false},\n` +
      `    limit: ${a.limit === null ? 'null' : a.limit}, limitName: ${jsString(a.limitName || 'limit')}, refs: ${JSON.stringify(Object.keys(a.queries).map((k) => refOf(a, k)))}, limitRef: ${a.limitRef ? `'${refOf(a, a.limitRef)}'` : 'null'},\n` +
      `    used: (a: number, b: number) => ${fn}, how: ${jsString(a.how)}${fallback} },`;
  });
  return [
    '// Generated by scripts/gen-usage.js from monitoring/limits.json. Do not edit by hand.',
    '/* eslint-disable */',
    `export const ALERT_AT = ${limits.alertAt};`,
    `export const CHECKED = '${limits.checked}';`,
    `export const SERVICES = ${JSON.stringify(SERVICES, null, 2)} as const;`,
    '',
    'export type Allowance = { id: string; service: string; label: string; unit: string; kind: "month" | "level"; quality: string; alert: boolean; verdict: boolean;',
    '  limit: number | null; limitName: string; refs: string[]; limitRef: string | null; used: (a: number, b: number) => number; how: string;',
    '  fallback?: { quality: string; refs: string[]; used: (a: number, b: number) => number; how: string } };',
    '',
    'export const ALLOWANCES: Allowance[] = [',
    ...rows,
    '];',
    ''
  ].join('\n');
}

// ---------- Alert rules (Grafana provisioning API format) ----------
function buildAlerts() {
  return ALLOWANCES.filter((a) => a.alert && hasLimit(a)).map((a) => {
    const data = Object.entries(a.queries).map(([k, q]) => {
      const refId = k.toUpperCase();
      // 'month' amounts: Grafana's billing metrics are already month-to-date; our own
      // counts use a rolling 30 days, the closest fixed window to a month.
      const from = q.ds === 'usage' ? 600 : a.kind === 'month' || q.ds === 'traces' ? 2592000 : 600;
      const model = { refId, datasource: DS[q.ds] };
      if (q.ds === 'traces') Object.assign(model, { queryType: 'traceql', query: q.query, metricsQueryType: 'instant', tableType: 'traces', limit: 20 });
      else if (q.ds === 'logs') Object.assign(model, { expr: q.query.replace('[$__range]', `[${q.alertWindow || '30d'}]`), queryType: 'instant' });
      else Object.assign(model, { expr: q.query.replace('[$__range]', '[30d]'), instant: true, range: false });
      return { refId, ...(q.ds === 'traces' ? { queryType: 'traceql' } : {}), datasourceUid: DS[q.ds].uid, relativeTimeRange: { from, to: 0 }, model };
    });
    // Grafana alerts only on single numbers, and queries from different datasources have
    // slightly different timestamps, so reduce every query to its last value (AN, BN) first.
    for (const q of [...data]) {
      const refId = `${q.refId}N`;
      data.push({ refId, datasourceUid: '__expr__', model: { refId, datasource: DS.expr, type: 'reduce', reducer: 'last', expression: q.refId, settings: { mode: 'dropNN' } } });
    }
    const expr = pctExpr(a).replace(/\$([ab])\b/g, (_, k) => `$${k.toUpperCase()}N`);
    data.push({ refId: 'PCT', datasourceUid: '__expr__', model: { refId: 'PCT', datasource: DS.expr, type: 'math', expression: expr } });
    data.push({ refId: 'OVER', datasourceUid: '__expr__', model: { refId: 'OVER', datasource: DS.expr, type: 'threshold', expression: 'PCT', conditions: [{ evaluator: { type: 'gt', params: [limits.alertAt * 100] } }] } });
    const svc = serviceTitle(a.service);
    return {
      uid: `paintapp-usage-${a.id}`.slice(0, 40), title: `${svc}: ${a.label} above ${limits.alertAt * 100}% of ${a.limitName === 'budget' || a.limitName === 'budget (placeholder)' ? 'budget' : 'plan'}`,
      folderUID: 'paintapp', ruleGroup: 'usage', condition: 'OVER', data, for: '1h',
      noDataState: 'OK', execErrState: 'Error',
      labels: { app: 'paintapp', kind: 'usage', service: a.service },
      annotations: {
        summary: a.limitName && a.limitName.startsWith('budget')
          ? `${svc} ${a.label} is at {{ humanize $values.PCT.Value }}% of the $${a.limit} ${a.limitName}.`
          : `${svc} ${a.label} is at {{ humanize $values.PCT.Value }}% of the ${SERVICES.find((s) => s.id === a.service).plan} plan.`,
        description: `Measured as ${a.how} (${a.quality}). Limits live in monitoring/limits.json.`,
        __dashboardUid__: 'paintapp-usage',
        __panelId__: String(PCT_PANEL[a.service])
      }
    };
  });
}

function write(rel, content) {
  const file = path.join(root, rel);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const text = typeof content === 'string' ? content : JSON.stringify(content, null, 2) + '\n';
  const old = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
  fs.writeFileSync(file, text);
  console.log(`${old === text ? 'unchanged' : 'wrote    '} ${rel}`);
}
write(OUT.dashboard, buildDashboard());
write(OUT.bindings, buildBindings());
write(OUT.pageTable, buildPageTable());
write(OUT.alerts, buildAlerts());
