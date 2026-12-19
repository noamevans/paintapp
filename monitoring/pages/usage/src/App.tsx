import { grafana, useQuery, type QueryResult } from '@grafana/pages';
import './page.css';
import { type Level, StatusRow, Verdict, isSettled, lastValue, listOf, summarize } from './status';
import { ALERT_AT, ALLOWANCES, CHECKED, SERVICES, type Allowance } from './usage';

// Everything on this page is month to date, whatever range Grafana has selected.
const MTD = { range: { from: 'now/M', to: 'now' } };
const DAY = 86400000;

// The month so far, recomputed on every render (each query refresh re-renders),
// so an open page never pairs new usage with a stale clock or last month's dates.
type Clock = { now: Date; monthStart: Date; elapsed: number; monthLength: number };
function monthClock(now = new Date()): Clock {
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
  const monthEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  // At least one day, so a projection made on the 1st doesn't multiply by 30+.
  const elapsed = Math.max(now.getTime() - monthStart.getTime(), DAY);
  return { now, monthStart, elapsed, monthLength: monthEnd.getTime() - monthStart.getTime() };
}

const MARK: Record<string, string> = { exact: '', estimate: '≈ ', 'upper bound': '≤ ' };

function fmt(unit: string, v: number | undefined | null): string {
  if (v === undefined || v === null || Number.isNaN(v)) return '–';
  const num = (x: number) => (x >= 100 ? Math.round(x).toLocaleString('en-US') : x >= 10 ? x.toFixed(1) : x.toFixed(2));
  if (unit === 'decbytes' || unit === 'decgbytes') {
    const b = unit === 'decgbytes' ? v * 1e9 : v;
    for (const [size, u] of [[1e12, 'TB'], [1e9, 'GB'], [1e6, 'MB'], [1e3, 'KB']] as const) if (b >= size) return `${num(b / size)} ${u}`;
    return `${Math.round(b)} B`;
  }
  if (unit === 'h') return `${num(v)} h`;
  if (unit === 'GB·h') return `${num(v)} GB·h`;
  return v >= 10 || Number.isInteger(v) ? Math.round(v).toLocaleString('en-US') : v.toFixed(2);
}
const pctText = (p: number | undefined) => (p === undefined ? '–' : p < 0.1 && p > 0 ? '<0.1%' : `${p.toFixed(p < 10 ? 1 : 0)}%`);
const dateText = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

type Measured = Allowance & {
  value?: number; limitValue?: number; pct?: number; projectedPct?: number; reachBy?: Date; failed: boolean; settled: boolean;
};

function measure(a: Allowance, results: Record<string, QueryResult>, { monthStart, elapsed, monthLength }: Clock): Measured {
  const rs = a.refs.map((r) => results[r]);
  const settled = isSettled(...rs, ...(a.limitRef ? [results[a.limitRef]] : []));
  const failed = rs.some((r) => r.state === 'error');
  const raw = rs.map((r) => lastValue(r));
  const limitValue = a.limitRef ? lastValue(results[a.limitRef]) : a.limit ?? undefined;
  if (!settled || failed || raw.some((v) => v === undefined) || !limitValue) return { ...a, limitValue, failed, settled };
  const value = a.used(raw[0] as number, (raw[1] ?? 0) as number);
  const pct = (value / limitValue) * 100;
  let projectedPct = pct, reachBy: Date | undefined;
  if (a.kind === 'month') {
    projectedPct = pct * (monthLength / elapsed);
    if (projectedPct >= 100 && value > 0) reachBy = new Date(monthStart.getTime() + (limitValue / value) * elapsed);
  }
  return { ...a, value, limitValue, pct, projectedPct, reachBy, failed, settled };
}

function levelOf(m: Measured): Level {
  if (!m.settled) return 'loading';
  if (m.pct === undefined) return 'idle';
  if (m.pct >= 95) return 'bad';
  if (m.pct >= ALERT_AT * 100) return 'warn';
  // Upper bounds overstate, so only their current value counts, not the trend.
  if (m.quality !== 'upper bound' && (m.projectedPct ?? 0) >= 100) return 'warn';
  return 'ok';
}

export function App() {
  const refs = [...new Set(ALLOWANCES.flatMap((a) => [...a.refs, ...(a.limitRef ? [a.limitRef] : [])]))];
  const results: Record<string, QueryResult> = {};
  // The list of bindings is fixed, so the hooks always run in the same order.
  for (const r of refs) results[r] = useQuery(r, MTD);
  const overage = useQuery('grafanaOverage', MTD);
  const org = useQuery('grafanaOrg', MTD);

  const clock = monthClock();
  const { now, monthStart } = clock;
  const measured = ALLOWANCES.map((a) => measure(a, results, clock));

  const rows = SERVICES.map((s) => {
    const items = measured.filter((m) => m.service === s.id);
    const levels = items.map(levelOf);
    const summary = summarize(items.map((m, i) => ({ topic: m.label, level: levels[i] })));
    // A service with some allowances unmeasured shows what it has; the gaps are
    // named in its detail and make the overall verdict "partly checked".
    const partial = summary.level === 'partial';
    const level: Level = partial ? 'ok' : (summary.level as Level);
    const known = items.filter((m) => m.pct !== undefined);
    // Ranked by current use: projected risks are named separately (`reaching`).
    const top = [...known].sort((x, y) => y.pct! - x.pct!)[0];
    const missing = items.filter((m) => m.settled && m.pct === undefined).map((m) => m.label.toLowerCase());
    let headline = '';
    if (level === 'idle') headline = 'No usage data';
    else if (top) {
      const reaching = known.find((m) => m.reachBy && m.quality !== 'upper bound');
      if (level === 'bad') headline = `${top.label} is at ${pctText(top.pct)} of the limit`;
      else if (level === 'warn' && reaching) headline = `${reaching.label} is on track to reach the limit around ${dateText(reaching.reachBy!)}`;
      else if (level === 'warn') headline = `${top.label} is at ${pctText(top.pct)} of the limit`;
      else headline = `Well within the free limits · highest: ${top.label} at ${MARK[top.quality]}${pctText(top.pct)}`;
    }
    const detail = [
      known.map((m) => `${m.label} ${MARK[m.quality]}${pctText(m.pct)}`).join(' · '),
      missing.length ? `no data for ${listOf(missing)}` : '',
    ].filter(Boolean).join(' · ');
    return { service: s, level, partial, headline, detail, sources: items.flatMap((m) => [...m.refs, ...(m.limitRef ? [m.limitRef] : [])]) };
  });

  const summary = summarize(rows.map((r) => ({ topic: r.service.title, level: r.level })));
  const partlyMeasured = rows.filter((r) => r.partial).map((r) => r.service.title);
  const overall = summary.level === 'ok' && partlyMeasured.length ? 'partial' : summary.level;
  const missing = [...summary.missing, ...partlyMeasured.map((t) => `part of ${t}`)];
  const verdict = {
    ok: ['Well within the free limits.', 'No service is close to a limit or on track to reach one this month.'],
    partial: ['Within the free limits so far.', `What was measured is fine, but there is no usage data for ${listOf(missing)}.`],
    warn: ['Getting close to a free limit.', 'See the item marked “Needs attention” below. Consider upgrading that plan before it is paused or cut off.'],
    bad: ['A free limit is almost reached.', 'See the item marked “Problem” below. Once a free limit is reached, the service is paused or stops accepting data.'],
    idle: ['No usage data yet.', 'None of the usage sources reported this month.'],
    loading: ['', ''],
  }[overall];

  const overageUsd = isSettled(overage) ? lastValue(overage) : undefined;
  const orgLabels = org.frames.flatMap((f) => f.fields.map((x) => x.labels ?? {})).find((l) => l.trial_end_date) ?? {};
  const trialEnd = orgLabels.org_grafana_cloud === 'trial' && orgLabels.trial_end_date ? new Date(Number(orgLabels.trial_end_date)) : undefined;

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Paintapp usage & limits</h1>
          <p className="scope">
            Vercel, Supabase and Grafana Cloud, this month so far ({dateText(monthStart)}–{dateText(now)}) · on free plans the risk is being paused or cut off, not a bill
          </p>
        </div>
      </header>

      <Verdict level={overall} title={verdict[0]} text={verdict[1]} sources={rows.flatMap((r) => r.sources)} />

      <ul className="status-list" aria-label="Usage by service">
        {rows.map((r) => (
          <StatusRow key={r.service.id} topic={`${r.service.title} (${r.service.plan.replace(/ \(.*\)$/, '')})`} level={r.level}
            headline={r.headline} detail={r.detail} sources={r.sources} />
        ))}
      </ul>

      <p className="cost" data-page-sources={JSON.stringify(['grafanaOverage', 'grafanaOrg'])}>
        <strong>Cost this month: {overageUsd === undefined ? '–' : `$${overageUsd.toFixed(2)}`}</strong>
        {' '}(Grafana overage). Vercel Hobby and Supabase Free can't be billed; they stop at the limit instead.
        {trialEnd && <> The Grafana trial ends on {trialEnd.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}; the free allowances apply after that.</>}
      </p>

      <section className="details" aria-labelledby="details-title">
        <h2 id="details-title">Details</h2>
        <p>
          ≈ estimate · ≤ upper bound (the real figure is lower). Vercel exposes no usage data on Hobby, so its figures come from our own traces and page views.
          Month-end figures extend the month so far; monitoring started on 18 Dec, so this month's projections run low. Limits checked {CHECKED}; alerts fire at {ALERT_AT * 100}%.
        </p>
        <div className="table-wrap">
          <table className="usage-table" data-page-sources={JSON.stringify(refs)}>
            <thead>
              <tr><th>Service</th><th>What</th><th>Used</th><th>Allowance</th><th>% used</th><th>Month end</th><th>How it's measured</th></tr>
            </thead>
            <tbody>
              {measured.map((m) => (
                <tr key={m.id} className={levelOf(m)}>
                  <td>{SERVICES.find((s) => s.id === m.service)!.title}</td>
                  <td>{m.label}</td>
                  <td>{m.settled ? (m.failed ? 'unavailable' : `${MARK[m.quality]}${fmt(m.unit, m.value)}`) : '…'}</td>
                  <td>{fmt(m.unit, m.limitValue)}</td>
                  <td className="num">{m.settled ? `${m.pct === undefined ? '' : MARK[m.quality]}${pctText(m.pct)}` : '…'}</td>
                  <td className="num">{m.kind === 'level' ? 'n/a' : m.settled ? `${m.projectedPct === undefined ? '' : MARK[m.quality]}${pctText(m.projectedPct)}` : '…'}</td>
                  <td className="how">{m.how}{m.alert ? '' : ' · no alert'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <nav className="footer-links" aria-label="More">
        <button type="button" onClick={() => grafana.navigate({ kind: 'dashboard', uid: 'paintapp-usage' })}>Open the Usage dashboard</button>
        <button type="button" onClick={() => grafana.navigate({ kind: 'page', id: '1980c3f8-4cdb-47af-9c7b-1492cbe6d09b' })}>Health page</button>
        <button type="button" onClick={() => grafana.navigate({ kind: 'page', id: 'f4633c54-e1f4-4f0e-b96b-98d7119234ea' })}>Performance page</button>
      </nav>
    </main>
  );
}
