import { useEffect } from 'react';
import type { FieldConfigSource } from '@grafana/data';
import { GrafanaPanel, TimeRangePicker, grafana, useQuery, useTimeRange, useUrlState } from '@grafana/pages';
import './page.css';
import { type Level, StatusRow, Verdict, fmtMs, isSettled, lastValue, listOf, summarize } from './status';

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

  // A row with no value says "nothing recorded" only when its query succeeded;
  // a failed query means the number is unavailable, not that nothing happened.
  const failed = (what: string): Row => ({ level: 'idle', headline: `${what} unavailable`, detail: 'The query failed; try refreshing.' });

  // Page loading
  let loadRow: Row = loading;
  if (isSettled(lcp, ttfb, loads)) {
    const v = lastValue(lcp), t = lastValue(ttfb), n = lastValue(loads);
    const loadCount = loads.state === 'error' ? 'page loads unavailable' : `${n ?? 0} page loads`;
    loadRow = v !== undefined ? { level: grade(v, 2500, 4000),
          headline: { ok: `Pages show their content in ${fmtMs(v)}`, warn: `Pages are slowish to show content (${fmtMs(v)})`, bad: `Pages are slow to show content (${fmtMs(v)})` }[grade(v, 2500, 4000) as 'ok'],
          detail: `LCP p75 ${fmtMs(v)} · server first byte ${fmtMs(t)} · ${loadCount}` }
      : lcp.state === 'error' ? { ...failed('Page-load timing'), detail: `The LCP query failed · ${loadCount}` }
      : n ? { level: 'idle', headline: 'Page-load timing unavailable', detail: `${n} page loads, but no LCP sample yet` }
      : loads.state === 'error' ? failed('Page-load data')
      : { level: 'idle', headline: 'No page loads recorded', detail: 'Nobody opened the app in this time range.' };
  }
  // Responsiveness
  let tapRow: Row = loading;
  if (isSettled(inp)) {
    const v = lastValue(inp);
    tapRow = v === undefined && inp.state === 'error' ? failed('Tap timing')
      : v === undefined
      ? { level: 'idle', headline: 'No taps recorded yet', detail: 'Measured when people tap or click.' }
      : { level: grade(v, 200, 500),
          headline: { ok: `Taps respond in ${fmtMs(v)}`, warn: `Taps feel a bit sluggish (${fmtMs(v)})`, bad: `Taps feel slow (${fmtMs(v)})` }[grade(v, 200, 500) as 'ok'],
          detail: `INP p75 ${fmtMs(v)} · good under 200 ms` };
  }
  // Stability
  let shiftRow: Row = loading;
  if (isSettled(cls)) {
    const v = lastValue(cls);
    shiftRow = v === undefined && cls.state === 'error' ? failed('Layout-shift data')
      : v === undefined
      ? { level: 'idle', headline: 'No page loads recorded', detail: '' }
      : { level: grade(v, 0.1, 0.25),
          headline: { ok: 'Pages stay put while loading', warn: 'Pages shift a little while loading', bad: 'Pages jump around while loading' }[grade(v, 0.1, 0.25) as 'ok'],
          detail: `CLS p75 ${v.toFixed(2)} · good under 0.1` };
  }
  // API speed from the device
  let deviceRow: Row = loading;
  if (isSettled(bApi)) {
    const v = lastValue(bApi);
    deviceRow = v === undefined && bApi.state === 'error' ? failed('API timing')
      : v === undefined
      ? { level: 'idle', headline: 'No API calls recorded', detail: '' }
      : { level: grade(v, 1000, 3000),
          headline: { ok: `Data loads in ${fmtMs(v)} on users' devices`, warn: `Data is slowish to load (${fmtMs(v)})`, bad: `Data is slow to load (${fmtMs(v)})` }[grade(v, 1000, 3000) as 'ok'],
          detail: `API calls p95 ${fmtMs(v)}, network included` };
  }
  // Backend
  let serverRow: Row = loading;
  if (isSettled(reqs, p95, db, cold)) {
    const n = lastValue(reqs), v = lastValue(p95), d = lastValue(db), c = lastValue(cold);
    const ms = v === undefined ? undefined : v * 1000;
    // A failed count is unknown, not zero.
    const reqFailed = reqs.state === 'error';
    const usage = `${reqFailed ? 'request count unavailable' : `${n ?? 0} requests`}, ${cold.state === 'error' ? 'cold starts unavailable' : `${c ?? 0} cold starts`} · uptime probes excluded`;
    if (reqFailed && ms === undefined) serverRow = { level: 'idle', headline: 'Server data unavailable', detail: 'The request and latency queries returned nothing usable; try refreshing.' };
    else if (!reqFailed && !n) serverRow = { level: 'idle', headline: 'The API is not reporting yet', detail: 'No backend traces in this time range.' };
    else if (ms === undefined) serverRow = { level: 'idle', headline: 'Server timing unavailable', detail: `${p95.state === 'error' ? 'The latency query failed' : 'No latency sample'} · ${usage}` };
    else {
      const level = grade(ms, 800, 2000);
      serverRow = { level,
        headline: { ok: `The server answers in ${fmtMs(ms)}`, warn: `The server is slowish (${fmtMs(ms)})`, bad: `The server is slow (${fmtMs(ms)})` }[level as 'ok'],
        detail: `p95 ${fmtMs(ms)} · database p95 ${fmtMs(d === undefined ? undefined : d * 1000)} · ${usage}` };
    }
  }
  // Errors
  let errorRow: Row = loading;
  if (isSettled(jsErr, errs, reqs, loads)) {
    const n = lastValue(reqs), l = lastValue(loads);
    // A count is known when its query succeeded. An empty result means zero, but
    // zero only counts if that source had activity: with no page loads (or no
    // backend traces) "0 errors" just means nobody was measured.
    const known = (r: typeof jsErr, active: boolean) => {
      if (r.state === 'error') return undefined;
      const v = lastValue(r) ?? 0;
      return v === 0 && !active ? undefined : v;
    };
    const j = known(jsErr, !!l), e = known(errs, !!n);
    const level: Level = (j ?? 0) > 20 || (e ?? 0) > 10 ? 'bad'
      : (j ?? 0) > 0 || (e ?? 0) > 0 ? 'warn'
      : j !== undefined && e !== undefined ? 'ok' : 'idle';
    const part = (x: number | undefined, one: string, many: string) => (x === undefined ? `${many}: no data` : `${x} ${x === 1 ? one : many}`);
    const counts = `${part(j, 'app error', 'app errors')}, ${part(e, 'failed server request', 'failed server requests')}`;
    const detail = `JavaScript errors in the browser · 5xx responses${n ? ` (of ${n} requests, uptime probes excluded)` : ''}`;
    if (level === 'ok') errorRow = { level, headline: 'No errors', detail };
    else if (level !== 'idle') errorRow = { level, headline: counts, detail };
    // "No activity" needs both activity counts to have succeeded and be empty.
    else if (j === undefined && e === undefined && !n && !l && reqs.state !== 'error' && loads.state !== 'error') errorRow = { level, headline: 'No activity to check', detail: 'No page loads or API requests in this time range.' };
    else if (j === undefined && e === undefined) errorRow = { level, headline: 'Error counts unavailable', detail: 'The error or activity queries failed; try refreshing.' };
    else errorRow = { level, headline: 'Errors partly checked', detail: counts };
  }


  const { level: overall, missing } = summarize([
    { topic: 'Page loading', level: loadRow.level },
    { topic: 'Responsiveness', level: tapRow.level },
    { topic: 'Visual stability', level: shiftRow.level },
    { topic: 'Data loading', level: deviceRow.level },
    { topic: 'Server', level: serverRow.level },
    { topic: 'Errors', level: errorRow.level },
  ]);
  const verdict = {
    ok: ['The app is fast for its users.', 'Pages, taps, data loading and the server are all within good limits.'],
    partial: ['Fast so far, but not everything reported.', `What was measured is within good limits; there is no data for ${listOf(missing)}.`],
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
