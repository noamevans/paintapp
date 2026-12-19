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

// kind: 'month' = builds up over the month (projected to month end);
//       'level' = a current amount (database size, series, users).
// quality: 'exact' | 'estimate' | 'upper bound'
const V = limits.vercel.allowances;
const S = limits.supabase.allowances;
const mem = limits.vercel.functionMemoryGb;
const pv = limits.pageView;
const ALLOWANCES = [
  // Vercel: estimated from our own traces and Faro page views.
  { id: 'vercelInvocations', service: 'vercel', label: 'Function invocations', unit: 'short', kind: 'month', quality: 'estimate', alert: true,
    limit: V.invocations.limit, queries: { a: tempo(`${INVOCATIONS} | count_over_time()`) }, used: '$a',
    how: 'API requests and cron runs recorded in traces' },
  { id: 'vercelCpu', service: 'vercel', label: 'Active CPU', unit: 'h', kind: 'month', quality: 'upper bound', alert: true,
    limit: V.activeCpuHours.limit, queries: { a: tempo(`${INVOCATIONS} | sum_over_time(duration)`) }, used: '$a / 3600',
    how: 'total function run time; Vercel only counts CPU time, so the real figure is lower' },
  { id: 'vercelMemory', service: 'vercel', label: 'Provisioned memory', unit: 'GB·h', kind: 'month', quality: 'estimate', alert: true,
    limit: V.memoryGbHours.limit, queries: { a: tempo(`${INVOCATIONS} | sum_over_time(duration)`) }, used: `$a / 3600 * ${mem}`,
    how: `function run time × ${mem} GB` },
  { id: 'vercelEdge', service: 'vercel', label: 'Edge requests', unit: 'short', kind: 'month', quality: 'estimate', alert: true,
    limit: V.edgeRequests.limit, queries: { a: loki(PAGE_VIEWS), b: tempo(`${INVOCATIONS} | count_over_time()`) }, used: `$a * ${pv.requests} + $b`,
    how: `page views × ${pv.requests} files, plus API calls` },
  { id: 'vercelTransfer', service: 'vercel', label: 'Data transfer', unit: 'decbytes', kind: 'month', quality: 'estimate', alert: true,
    limit: V.transferBytes.limit, queries: { a: loki(PAGE_VIEWS) }, used: `$a * ${pv.bytes}`,
    how: `page views × ${pv.bytes / 1e6} MB` },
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
const pctExpr = (a) => (a.limitRef ? `(${a.used}) / $${a.limitRef} * 100` : `(${a.used}) / ${a.limit} * 100`);

// ---------- Dashboard ----------
let nextId = 1;
const PCT_PANEL = {}; // service id -> its '% of plan used' panel, for alert links
const refOf = (a, key) => `${a.id}_${key}`;
const withRefs = (a, expr) => expr.replace(/\$([ab])\b/g, (_, k) => `$${refOf(a, k)}`);
function target(a, key) {
  const q = a.queries[key];
  const base = { refId: refOf(a, key), datasource: DS[q.ds], hide: true };
  if (q.ds === 'traces') return { ...base, queryType: 'traceql', query: q.query, metricsQueryType: 'instant', tableType: 'traces', limit: 20 };
  if (q.ds === 'logs') return { ...base, expr: q.query, queryType: 'instant' };
  return { ...base, expr: q.query, instant: true, range: false };
}
const math = (refId, expression) => ({ refId, datasource: DS.expr, type: 'math', expression });
const byRef = (refId, props) => ({ matcher: { id: 'byFrameRefID', options: refId }, properties: props });

function usagePanels(service, y) {
  const list = ALLOWANCES.filter((a) => a.service === service.id);
  const raw = list.flatMap((a) => Object.keys(a.queries).map((k) => target(a, k)));
  const h = Math.max(6, 2 + list.length * 1.5);
  const mark = (a) => (a.quality === 'exact' ? '' : a.quality === 'estimate' ? ' ≈' : ' ≤');
  const pct = {
    id: nextId++, type: 'bargauge', title: `${service.title}: % of plan used`,
    description: '≈ estimate · ≤ upper bound (the real figure is lower). Month-to-date for amounts that build up over the month.',
    datasource: { type: 'datasource', uid: '-- Mixed --' }, gridPos: { x: 0, y, w: 12, h },
    targets: [...raw, ...list.map((a) => math(`P_${a.id}`, withRefs(a, pctExpr(a))))],
    options: { orientation: 'horizontal', displayMode: 'gradient', showUnfilled: true, valueMode: 'color', namePlacement: 'left', minVizHeight: 16, maxVizHeight: 24, reduceOptions: { calcs: ['lastNotNull'], fields: '', values: false } },
    fieldConfig: {
      defaults: { unit: 'percent', min: 0, max: 100, decimals: 1, color: { mode: 'thresholds' },
        thresholds: { mode: 'absolute', steps: [{ color: 'green', value: null }, { color: 'orange', value: limits.alertAt * 100 }, { color: 'red', value: 95 }] } },
      overrides: list.map((a) => byRef(`P_${a.id}`, [{ id: 'displayName', value: a.label + mark(a) }]))
    }
  };
  PCT_PANEL[service.id] = pct.id;
  const used = {
    id: nextId++, type: 'stat', title: `${service.title}: used this month`,
    description: list.map((a) => `${a.label}: ${a.how}.`).join(' '),
    datasource: { type: 'datasource', uid: '-- Mixed --' }, gridPos: { x: 12, y, w: 12, h },
    targets: [...raw, ...list.map((a) => math(`U_${a.id}`, withRefs(a, a.used)))],
    options: { reduceOptions: { calcs: ['lastNotNull'], fields: '', values: false }, orientation: 'auto', textMode: 'value_and_name', colorMode: 'none', graphMode: 'none', justifyMode: 'auto', wideLayout: true },
    fieldConfig: {
      defaults: { decimals: 2, color: { mode: 'fixed', fixedColor: 'text' }, noValue: '–' },
      overrides: list.map((a) => byRef(`U_${a.id}`, [
        { id: 'displayName', value: `${a.label}${mark(a)} (of ${a.limit === null ? 'free allowance' : fmtLimit(a)})` },
        { id: 'unit', value: a.unit === 'GB·h' ? 'suffix: GB·h' : a.unit },
        { id: 'decimals', value: a.unit === 'short' ? 0 : 2 }
      ]))
    }
  };
  return { panels: [pct, used], height: h };
}
function fmtLimit(a) {
  const n = a.limit;
  if (a.unit === 'decbytes') return n >= 1e9 ? `${n / 1e9} GB` : `${n / 1e6} MB`;
  if (a.unit === 'h') return `${n} h`;
  if (a.unit === 'GB·h') return `${n} GB·h`;
  return n >= 1e6 ? `${n / 1e6}M` : n.toLocaleString('en-US');
}

function buildDashboard() {
  nextId = 1;
  const panels = [];
  const intro = [
    '**Free-plan usage.** On free plans the risk is being paused or cut off, not a bill. Orange from 80% of a limit, red from 95%. Alerts fire at 80%.',
    '',
    ...SERVICES.map((s) => `- **${s.title}** (${s.plan}): ${s.note}`),
    '',
    `≈ marks estimates (Vercel exposes no usage data on Hobby, so its numbers come from our traces and Faro page views). ≤ marks upper bounds. Limits checked ${limits.checked}; edit \`monitoring/limits.json\` when a plan changes.`
  ].join('\n');
  panels.push({ id: nextId++, type: 'text', title: 'How to read this', gridPos: { x: 0, y: 0, w: 16, h: 9 }, options: { mode: 'markdown', content: intro } });
  panels.push({
    id: nextId++, type: 'stat', title: 'Grafana overage this month', description: "Exact, from Grafana's billing data. Vercel Hobby and Supabase Free can't be billed: they stop at the limit instead.",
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
    for (const [k, q] of Object.entries(a.queries)) {
      const name = refOf(a, k);
      const title = `${serviceTitle(a.service)} · ${a.label} (${k === 'b' && a.limitRef ? 'allowance' : 'raw'})`;
      if (q.ds === 'traces') b[name] = { title, datasourceUid: DS.traces.uid, query: { query: q.query, queryType: 'traceql', metricsQueryType: 'instant' } };
      else if (q.ds === 'logs') b[name] = { title, datasourceUid: DS.logs.uid, query: { expr: q.query, queryType: 'instant' } };
      else b[name] = { title, datasourceUid: DS[q.ds].uid, query: { expr: q.query, instant: true } };
    }
  }
  b.grafanaOverage = { title: 'Grafana overage this month (USD)', datasourceUid: DS.usage.uid, query: { expr: 'max(avg without(monetary) (grafanacloud_org_total_overage))', instant: true } };
  b.grafanaOrg = { title: 'Grafana org info (trial end date label)', datasourceUid: DS.usage.uid, query: { expr: 'grafanacloud_org_info', instant: true } };
  return b;
}
function buildPageTable() {
  // `used` is turned into a JS function of the raw values (a, b).
  const rows = ALLOWANCES.map((a) => {
    const fn = a.used.replace(/\$([ab])\b/g, '$1');
    return `  { id: '${a.id}', service: '${a.service}', label: ${JSON.stringify(a.label)}, unit: '${a.unit}', kind: '${a.kind}', quality: '${a.quality}', alert: ${a.alert},\n` +
      `    limit: ${a.limit === null ? 'null' : a.limit}, refs: ${JSON.stringify(Object.keys(a.queries).map((k) => refOf(a, k)))}, limitRef: ${a.limitRef ? `'${refOf(a, a.limitRef)}'` : 'null'},\n` +
      `    used: (a: number, b: number) => ${fn}, how: ${JSON.stringify(a.how)} },`;
  });
  return [
    '// Generated by scripts/gen-usage.js from monitoring/limits.json. Do not edit by hand.',
    '/* eslint-disable */',
    `export const ALERT_AT = ${limits.alertAt};`,
    `export const CHECKED = '${limits.checked}';`,
    `export const SERVICES = ${JSON.stringify(SERVICES, null, 2)} as const;`,
    '',
    'export type Allowance = { id: string; service: string; label: string; unit: string; kind: "month" | "level"; quality: string; alert: boolean;',
    '  limit: number | null; refs: string[]; limitRef: string | null; used: (a: number, b: number) => number; how: string };',
    '',
    'export const ALLOWANCES: Allowance[] = [',
    ...rows,
    '];',
    ''
  ].join('\n');
}

// ---------- Alert rules (Grafana provisioning API format) ----------
function buildAlerts() {
  return ALLOWANCES.filter((a) => a.alert).map((a) => {
    const data = Object.entries(a.queries).map(([k, q]) => {
      const refId = k.toUpperCase();
      // 'month' amounts: Grafana's billing metrics are already month-to-date; our own
      // counts use a rolling 30 days, the closest fixed window to a month.
      const from = q.ds === 'usage' ? 600 : a.kind === 'month' || q.ds === 'traces' ? 2592000 : 600;
      const model = { refId, datasource: DS[q.ds] };
      if (q.ds === 'traces') Object.assign(model, { queryType: 'traceql', query: q.query, metricsQueryType: 'instant', tableType: 'traces', limit: 20 });
      else if (q.ds === 'logs') Object.assign(model, { expr: q.query.replace('[$__range]', '[30d]'), queryType: 'instant' });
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
      uid: `paintapp-usage-${a.id}`.slice(0, 40), title: `${svc}: ${a.label} above ${limits.alertAt * 100}% of plan`,
      folderUID: 'paintapp', ruleGroup: 'usage', condition: 'OVER', data, for: '1h',
      noDataState: 'OK', execErrState: 'Error',
      labels: { app: 'paintapp', kind: 'usage', service: a.service },
      annotations: {
        summary: `${svc} ${a.label} is at {{ humanize $values.PCT.Value }}% of the ${SERVICES.find((s) => s.id === a.service).plan} plan.`,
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
