import { useEffect } from 'react';
import { GrafanaPanel, TimeRangePicker, grafana, useQuery, useTimeRange } from '@grafana/pages';
import type { FieldConfigSource } from '@grafana/data';
import './page.css';
import { type Level, StatusRow, Verdict, fmtPct, isSettled, lastValue, listOf, summarize } from './status';

// Current-state queries always look at the last 5 minutes, whatever range the
// viewer picked, so an old outage is never shown as current.
const NOW = { range: { from: 'now-5m', to: 'now' } };

const ts = (min?: number, max?: number, thresholds?: [number, number]): FieldConfigSource => JSON.parse(JSON.stringify({
  defaults: {
    min, max,
    custom: { lineWidth: 2, fillOpacity: 10, showPoints: 'never', spanNulls: true, ...(thresholds ? { thresholdsStyle: { mode: 'dashed' } } : {}) },
    ...(thresholds ? { thresholds: { mode: 'absolute', steps: [{ color: 'transparent', value: null }, { color: 'orange', value: thresholds[0] }, { color: 'red', value: thresholds[1] }] } } : {}),
  },
  overrides: [],
})) as FieldConfigSource;
const legend = { legend: { displayMode: 'list', placement: 'bottom', showLegend: true }, tooltip: { mode: 'multi' } };

export function App() {
  const { setRange } = useTimeRange();
  useEffect(() => { setRange({ from: 'now-6h', to: 'now' }); }, []);

  const siteNow = useQuery('siteNow', NOW);
  const siteUptime = useQuery('siteUptime');
  const apiNow = useQuery('apiNow', NOW);
  const apiUptime = useQuery('apiUptime');
  const pgUp = useQuery('pgUp', NOW);
  const diskPct = useQuery('diskPct', NOW);
  const cpuPct = useQuery('cpuPct', NOW);
  const memPct = useQuery('memPct', NOW);
  const connPct = useQuery('connPct', NOW);

  // Website
  let site: { level: Level; headline: string; detail: string };
  if (!isSettled(siteNow, siteUptime)) site = { level: 'loading', headline: '', detail: '' };
  else {
    const now = lastValue(siteNow), up = lastValue(siteUptime);
    if (now === undefined) site = { level: 'idle', headline: 'No recent checks', detail: 'The uptime check has not reported in the last 5 minutes.' };
    else if (now >= 100) site = { level: 'ok', headline: 'Customers can open the site', detail: `Up ${fmtPct(up, 1)} of the selected time` };
    else if (now >= 50) site = { level: 'warn', headline: 'The site is loading unreliably', detail: `${fmtPct(now)} of checks passed in the last 5 min` };
    else site = { level: 'bad', headline: 'The site is not loading', detail: `Checks are failing · up ${fmtPct(up, 1)} of the selected time` };
  }

  // Team app + database
  let app: { level: Level; headline: string; detail: string };
  const pg = isSettled(pgUp) ? lastValue(pgUp) : undefined;
  // A confirmed database outage shows at once, without waiting for the uptime history.
  if (pg !== undefined && pg < 1) app = { level: 'bad', headline: 'The database is down', detail: 'Supabase reports Postgres as unreachable' };
  else if (!isSettled(apiNow, apiUptime, pgUp)) app = { level: 'loading', headline: '', detail: '' };
  else {
    const now = lastValue(apiNow), up = lastValue(apiUptime);
    if (now === undefined) app = { level: 'idle', headline: 'No recent checks', detail: 'The /api/health check has not reported in the last 5 minutes.' };
    else if (now >= 100) app = { level: 'ok', headline: 'The team app can reach its data', detail: `Up ${fmtPct(up, 1)} of the selected time` };
    else if (now >= 50) app = { level: 'warn', headline: 'The team app is unreliable', detail: `${fmtPct(now)} of /api/health checks passed in the last 5 min` };
    else app = { level: 'bad', headline: 'The team app cannot reach its data', detail: `/api/health is failing · database ${pg === 1 ? 'is up' : 'state unknown'}` };
  }

  // Storage
  let storage: { level: Level; headline: string; detail: string };
  if (!isSettled(diskPct)) storage = { level: 'loading', headline: '', detail: '' };
  else {
    const d = lastValue(diskPct);
    if (d === undefined) storage = { level: 'idle', headline: 'No data', detail: 'Supabase has not reported disk usage.' };
    else if (d < 80) storage = { level: 'ok', headline: 'Plenty of space', detail: `${fmtPct(d)} of the database disk used` };
    else if (d < 90) storage = { level: 'warn', headline: 'Storage is filling up', detail: `${fmtPct(d)} used — plan an upgrade or a clean-up` };
    else storage = { level: 'bad', headline: 'Storage is almost full', detail: `${fmtPct(d)} used — writes may start failing` };
  }

  // Load
  let load: { level: Level; headline: string; detail: string };
  if (!isSettled(cpuPct, memPct, connPct)) load = { level: 'loading', headline: '', detail: '' };
  else {
    const c = lastValue(cpuPct), m = lastValue(memPct), k = lastValue(connPct);
    const detail = `CPU ${fmtPct(c)} · memory ${fmtPct(m)} · connections ${fmtPct(k)} of the limit`;
    const peak = Math.max(c ?? 0, m ?? 0, k ?? 0);
    if (c === undefined && m === undefined && k === undefined) load = { level: 'idle', headline: 'No data', detail: 'Supabase has not reported load.' };
    else if (peak > 95) load = { level: 'bad', headline: 'The database is overloaded', detail };
    else if (peak > 80) load = { level: 'warn', headline: 'The database is busy', detail };
    // "Coping easily" needs all three numbers; any missing one leaves it unconfirmed.
    else if (c === undefined || m === undefined || k === undefined) load = { level: 'idle', headline: 'Partly reported', detail: `No problem in what reported, but some load metrics are missing · ${detail}` };
    else load = { level: 'ok', headline: 'The database is coping easily', detail };
  }

  const { level: overall, missing } = summarize([
    { topic: 'Website', level: site.level },
    { topic: 'Team app & data', level: app.level },
    { topic: 'Storage space', level: storage.level },
    { topic: 'Database load', level: load.level },
  ]);
  const verdict = {
    ok: ['Everything is working.', 'The website, the team app and the database are healthy.'],
    partial: ['Partly checked.', `What reported is healthy, but there is no recent data for ${listOf(missing)}.`],
    warn: ['Working, but something needs attention.', 'See the item marked “Needs attention” below.'],
    bad: ['Something needs fixing now.', 'An outage or a resource at its limit: see the item marked “Problem” below.'],
    idle: ['No recent data.', 'None of the checks reported in the last 5 minutes.'],
    loading: ['', ''],
  }[overall];

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Paintapp health</h1>
          <p className="scope">The website, the team app and its Supabase database · uptime checks every 2 minutes from Frankfurt and Paris</p>
        </div>
        <div className="controls"><TimeRangePicker /></div>
      </header>

      <Verdict level={overall} title={verdict[0]} text={verdict[1]}
        sources={['siteNow', 'siteUptime', 'apiNow', 'apiUptime', 'pgUp', 'diskPct', 'cpuPct', 'memPct', 'connPct']} />

      <ul className="status-list" aria-label="Status by area">
        <StatusRow topic="Website" {...site} sources={['siteNow', 'siteUptime']} />
        <StatusRow topic="Team app & data" {...app} sources={['apiNow', 'apiUptime', 'pgUp']} />
        <StatusRow topic="Storage space" {...storage} sources={['diskPct']} />
        <StatusRow topic="Database load" {...load} sources={['cpuPct', 'memPct', 'connPct']} />
      </ul>

      <section className="details" aria-labelledby="details-title">
        <h2 id="details-title">Details</h2>
        <p>For troubleshooting. The status above is always the last 5 minutes; uptime totals and the charts follow the selected time range.</p>
        <div className="panel-grid">
          <GrafanaPanel binding="probeSuccess" pluginId="timeseries" title="Uptime checks passing" unit="percent" height={240} options={legend} fieldConfig={ts(0, 100)} />
          <GrafanaPanel binding="probeLatency" pluginId="timeseries" title="Response time seen by the checks" unit="s" height={240} options={legend} fieldConfig={ts(0)} />
          <GrafanaPanel binding="connSeries" pluginId="timeseries" title="Open database connections (limit 60)" unit="short" height={240} options={legend} fieldConfig={ts(0)} />
          <GrafanaPanel binding="cpuSeries" pluginId="timeseries" title="Database CPU" unit="percent" height={240} options={legend} fieldConfig={ts(0, 100, [80, 95])} />
          <GrafanaPanel binding="memSeries" pluginId="timeseries" title="Database memory" unit="percent" height={240} options={legend} fieldConfig={ts(0, 100, [80, 95])} />
          <GrafanaPanel binding="diskSeries" pluginId="timeseries" title="Database disk" unit="percent" height={240} options={legend} fieldConfig={ts(0, 100, [80, 90])} />
        </div>
      </section>

      <nav className="footer-links" aria-label="More">
        <button type="button" onClick={() => grafana.navigate({ kind: 'dashboard', uid: 'paintapp-health' })}>Open the Health dashboard</button>
        <button type="button" onClick={() => grafana.navigate({ kind: 'page', id: 'f4633c54-e1f4-4f0e-b96b-98d7119234ea' })}>Performance page</button>
      </nav>
    </main>
  );
}
