import { useEffect } from 'react';
import type { FieldConfigSource } from '@grafana/data';
import { GrafanaPanel, TimeRangePicker, grafana, useQuery, useTimeRange, useUrlState } from '@grafana/pages';
import './page.css';
import { type Level, StatusRow, Verdict, fmtMs, isSettled, lastValue, worst } from './status';

const ENVS = ['production', 'preview', 'development'] as const;

const ts = (unit: string, min?: number): FieldConfigSource =>
  JSON.parse(JSON.stringify({ defaults: { unit, min, custom: { lineWidth: 2, fillOpacity: 10, showPoints: 'auto', spanNulls: true } }, overrides: [] }));
const bars = (unit: string): FieldConfigSource =>
  JSON.parse(JSON.stringify({ defaults: { unit, custom: { drawStyle: 'bars', fillOpacity: 70, lineWidth: 1, stacking: { mode: 'normal' }, showPoints: 'never' } }, overrides: [] }));
const legend = { legend: { displayMode: 'list', placement: 'bottom', showLegend: true }, tooltip: { mode: 'multi' } };

type Row = { level: Level; headline: string; detail: string };
const loading: Row = { level: 'loading', headline: '', detail: '' };
const grade = (v: number, good: number, poor: number): Level => (v <= good ? 'ok' : v <= poor ? 'warn' : 'bad');

export function App() {
  const { setRange } = useTimeRange();
  useEffect(() => { setRange({ from: 'now-24h', to: 'now' }); }, []);
  const [envParam, setEnv] = useUrlState('env', 'production', {
    description: 'Which deployment to show: production, preview or development', values: [...ENVS],
  });
  const env = ENVS.find((e) => e === envParam) ?? 'production';
  const opts = { variables: { env } };

  const lcp = useQuery('lcpP75', opts), inp = useQuery('inpP75', opts), cls = useQuery('clsP75', opts), ttfb = useQuery('ttfbP75', opts);
  const loads = useQuery('pageLoads', opts), jsErr = useQuery('jsErrors', opts), bApi = useQuery('browserApiP95', opts);
  const reqs = useQuery('apiRequests', opts), errs = useQuery('apiErrors', opts), p95 = useQuery('apiP95', opts);
  const cold = useQuery('coldStarts', opts), db = useQuery('dbP95', opts);
  const lcpByPage = useQuery('lcpByPage', opts), apiByEndpoint = useQuery('browserApiByEndpoint', opts);
  const loadsByPage = useQuery('pageLoadsByPage', opts), topErrors = useQuery('topErrors', opts);
  const byRoute = useQuery('requestsByRoute', opts), latByRoute = useQuery('latencyByRoute', opts);
  const slow = useQuery('slowQueries', opts), cron = useQuery('cronRuns', opts);

  // Page loading
  let loadRow: Row = loading;
  if (isSettled(lcp, ttfb, loads)) {
    const v = lastValue(lcp), t = lastValue(ttfb), n = lastValue(loads);
    loadRow = v === undefined
      ? { level: 'idle', headline: 'No page loads recorded', detail: 'Nobody opened the app in this time range.' }
      : { level: grade(v, 2500, 4000),
          headline: { ok: `Pages show their content in ${fmtMs(v)}`, warn: `Pages are slowish to show content (${fmtMs(v)})`, bad: `Pages are slow to show content (${fmtMs(v)})` }[grade(v, 2500, 4000) as 'ok'],
          detail: `LCP p75 ${fmtMs(v)} · server first byte ${fmtMs(t)} · ${n ?? 0} page loads` };
  }
  // Responsiveness
  let tapRow: Row = loading;
  if (isSettled(inp)) {
    const v = lastValue(inp);
    tapRow = v === undefined
      ? { level: 'idle', headline: 'No taps recorded yet', detail: 'Measured when people tap or click.' }
      : { level: grade(v, 200, 500),
          headline: { ok: `Taps respond in ${fmtMs(v)}`, warn: `Taps feel a bit sluggish (${fmtMs(v)})`, bad: `Taps feel slow (${fmtMs(v)})` }[grade(v, 200, 500) as 'ok'],
          detail: `INP p75 ${fmtMs(v)} · good under 200 ms` };
  }
  // Stability
  let shiftRow: Row = loading;
  if (isSettled(cls)) {
    const v = lastValue(cls);
    shiftRow = v === undefined
      ? { level: 'idle', headline: 'No page loads recorded', detail: '' }
      : { level: grade(v, 0.1, 0.25),
          headline: { ok: 'Pages stay put while loading', warn: 'Pages shift a little while loading', bad: 'Pages jump around while loading' }[grade(v, 0.1, 0.25) as 'ok'],
          detail: `CLS p75 ${v.toFixed(2)} · good under 0.1` };
  }
  // API speed from the device
  let deviceRow: Row = loading;
  if (isSettled(bApi)) {
    const v = lastValue(bApi);
    deviceRow = v === undefined
      ? { level: 'idle', headline: 'No API calls recorded', detail: '' }
      : { level: grade(v, 1000, 3000),
          headline: { ok: `Data loads in ${fmtMs(v)} on users' devices`, warn: `Data is slowish to load (${fmtMs(v)})`, bad: `Data is slow to load (${fmtMs(v)})` }[grade(v, 1000, 3000) as 'ok'],
          detail: `API calls p95 ${fmtMs(v)}, network included` };
  }
  // Backend
  let serverRow: Row = loading;
  if (isSettled(reqs, p95, db, cold)) {
    const n = lastValue(reqs), v = lastValue(p95), d = lastValue(db), c = lastValue(cold);
    serverRow = !n
      ? { level: 'idle', headline: 'The API is not reporting yet', detail: 'No backend traces in this time range.' }
      : { level: grade(v ?? 0, 0.8, 2),
          headline: { ok: `The server answers in ${fmtMs((v ?? 0) * 1000)}`, warn: `The server is slowish (${fmtMs((v ?? 0) * 1000)})`, bad: `The server is slow (${fmtMs((v ?? 0) * 1000)})` }[grade(v ?? 0, 0.8, 2) as 'ok'],
          detail: `p95 ${fmtMs((v ?? 0) * 1000)} · database p95 ${fmtMs(d === undefined ? undefined : d * 1000)} · ${n} requests, ${c ?? 0} cold starts` };
  }
  // Errors
  let errorRow: Row = loading;
  if (isSettled(jsErr, errs, reqs, loads)) {
    const j = lastValue(jsErr) ?? 0, e = lastValue(errs) ?? 0, n = lastValue(reqs), l = lastValue(loads);
    const level: Level = j === 0 && e === 0 ? 'ok' : j > 20 || e > 10 ? 'bad' : 'warn';
    // "No errors" only means something when the app was actually used.
    errorRow = !n && !l && level === 'ok' ? { level: 'idle', headline: 'No activity to check', detail: 'No page loads or API requests in this time range.' } : {
      level,
      headline: level === 'ok' ? 'No errors' : `${j} app error${j === 1 ? '' : 's'}, ${e} failed server request${e === 1 ? '' : 's'}`,
      detail: `JavaScript errors in the browser · 5xx responses${n ? ` (of ${n} requests)` : ''}`,
    };
  }

  const overall = worst([loadRow.level, tapRow.level, shiftRow.level, deviceRow.level, serverRow.level, errorRow.level]);
  const verdict = {
    ok: ['The app is fast for its users.', 'Pages, taps and data loading are all within good limits.'],
    warn: ['Mostly fast, with something to look at.', 'See the item marked “Needs attention” below.'],
    bad: ['Users are getting a slow or broken experience.', 'See the item marked “Problem” below.'],
    idle: ['No activity in this time range.', 'Nobody used the app, or it is not reporting.'],
    loading: ['', ''],
  }[overall];

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Paintapp performance</h1>
          <p className="scope">How fast the site and team app are for real users, and where time goes on the server · {env}</p>
        </div>
        <div className="controls">
          <div className="segmented" role="group" aria-label="Environment">
            {ENVS.map((e) => (
              <button key={e} type="button" data-env={e} aria-pressed={env === e} onClick={() => setEnv(e)}>{e}</button>
            ))}
          </div>
          <TimeRangePicker />
        </div>
      </header>

      <Verdict level={overall} title={verdict[0]} text={verdict[1]}
        sources={['lcpP75', 'inpP75', 'clsP75', 'ttfbP75', 'pageLoads', 'browserApiP95', 'apiRequests', 'apiP95', 'dbP95', 'coldStarts', 'jsErrors', 'apiErrors']} />

      <ul className="status-list" aria-label="Performance by area">
        <StatusRow topic="Page loading" {...loadRow} sources={['lcpP75', 'ttfbP75', 'pageLoads']} />
        <StatusRow topic="Responsiveness" {...tapRow} sources={['inpP75']} />
        <StatusRow topic="Visual stability" {...shiftRow} sources={['clsP75']} />
        <StatusRow topic="Data loading" {...deviceRow} sources={['browserApiP95']} />
        <StatusRow topic="Server" {...serverRow} sources={['apiRequests', 'apiP95', 'dbP95', 'coldStarts']} />
        <StatusRow topic="Errors" {...errorRow} sources={['jsErrors', 'apiErrors', 'apiRequests', 'pageLoads']} />
      </ul>

      <section className="details" aria-labelledby="details-title">
        <h2 id="details-title">Details</h2>
        <p>Browser numbers come from real visits (Grafana Faro); server numbers from the API's traces. “p75” means three out of four visits were at least this fast.</p>
        <h3 className="subhead">In the browser</h3>
        <div className="panel-grid">
          <GrafanaPanel data={lcpByPage} pluginId="timeseries" title="Main content shown (LCP p75), by page" height={240} options={legend} fieldConfig={ts('ms', 0)} />
          <GrafanaPanel data={apiByEndpoint} pluginId="timeseries" title="API calls on users' devices (p95), by endpoint" height={240} options={legend} fieldConfig={ts('ms', 0)} />
          <GrafanaPanel data={loadsByPage} pluginId="timeseries" title="Page loads, by page" height={240} options={legend} fieldConfig={bars('short')} />
          {topErrors.state === 'done' && topErrors.frames.length === 0
            ? <div className="empty-panel" data-page-sources='["topErrors"]'><strong>Most frequent errors</strong><p>No JavaScript errors in this time range.</p></div>
            : <GrafanaPanel data={topErrors} pluginId="table" title="Most frequent errors" height={240} />}
        </div>
        <h3 className="subhead">On the server</h3>
        <div className="panel-grid">
          <GrafanaPanel data={byRoute} pluginId="timeseries" title="Requests per minute, by route" height={240} options={legend} fieldConfig={bars('short')} />
          <GrafanaPanel data={latByRoute} pluginId="timeseries" title="Server time (p95), by route" height={240} options={legend} fieldConfig={ts('s', 0)} />
          <GrafanaPanel data={slow} pluginId="table" title="Database queries slower than 100 ms" height={260} />
          <GrafanaPanel data={cron} pluginId="table" title="Reminder job runs" height={260} />
        </div>
      </section>

      <nav className="footer-links" aria-label="More">
        <button type="button" onClick={() => grafana.navigate({ kind: 'page', id: '1980c3f8-4cdb-47af-9c7b-1492cbe6d09b' })}>Health page</button>
        <button type="button" onClick={() => grafana.navigate({ kind: 'dashboard', uid: 'paintapp-performance', variables: { env } })}>Open the Performance dashboard</button>
      </nav>
    </main>
  );
}
