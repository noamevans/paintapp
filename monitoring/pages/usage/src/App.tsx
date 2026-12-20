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
  if (unit === 'currencyUSD') return `$${v.toFixed(2)}`;
  if (unit === 'h') return `${num(v)} h`;
  if (unit === 'GB·h') return `${num(v)} GB·h`;
  return v >= 10 || Number.isInteger(v) ? Math.round(v).toLocaleString('en-US') : v.toFixed(2);
}
const pctText = (p: number | undefined) => (p === undefined ? '–' : p < 0.1 && p > 0 ? '<0.1%' : `${p.toFixed(p < 10 ? 1 : 0)}%`);
const dateText = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });

type Measured = Allowance & {
  value?: number; limitValue?: number; pct?: number; projectedPct?: number; reachBy?: Date; failed: boolean; settled: boolean;
};
// Rows with an allowance or budget count toward the verdict; the rest (Vercel Pro
// resources) are shown for information only.
const hasLimit = (a: Allowance) => a.limit !== null || a.limitRef !== null;
const refsOf = (a: Allowance) => [...a.refs, ...(a.fallback?.refs ?? []), ...(a.limitRef ? [a.limitRef] : [])];

function measure(a: Allowance, results: Record<string, QueryResult>, { monthStart, elapsed, monthLength }: Clock): Measured {
  const rs = a.refs.map((r) => results[r]);
  const fbs = (a.fallback?.refs ?? []).map((r) => results[r]);
  const settled = isSettled(...rs, ...fbs, ...(a.limitRef ? [results[a.limitRef]] : []));
  let raw = rs.map((r) => lastValue(r));
  let used = a.used, quality = a.quality, how = a.how;
  let failed = rs.some((r) => r.state === 'error');
  // No real figure (e.g. Vercel billing not set up yet): use the estimate instead.
  if (a.fallback && (failed || raw.some((v) => v === undefined))) {
    const fb = fbs.map((r) => lastValue(r));
    failed = fbs.some((r) => r.state === 'error');
    if (!failed && !fb.some((v) => v === undefined)) {
      raw = fb;
      used = a.fallback.used;
      quality = a.fallback.quality;
      how = `${a.fallback.how} (estimate until Vercel billing data arrives)`;
    }
  }
  const limitValue = a.limitRef ? lastValue(results[a.limitRef]) : a.limit ?? undefined;
  const base = { ...a, quality, how, limitValue, failed, settled };
  if (!settled || failed || raw.some((v) => v === undefined)) return base;
  const value = used(raw[0] as number, (raw[1] ?? 0) as number);
  if (!limitValue) return { ...base, value };
  const pct = (value / limitValue) * 100;
  let projectedPct = pct, reachBy: Date | undefined;
  if (a.kind === 'month') {
    projectedPct = pct * (monthLength / elapsed);
    if (projectedPct >= 100 && value > 0) reachBy = new Date(monthStart.getTime() + (limitValue / value) * elapsed);
  }
  return { ...base, value, pct, projectedPct, reachBy };
}

function levelOf(m: Measured): Level {
  if (!m.settled) return 'loading';
  if (m.pct === undefined) return 'idle';
  // Informational rows (the Vercel monthly credit) never raise a problem: using up the credit just
  // starts normal Pro billing, which the on-demand spend row tracks against the budget.
  if (!m.verdict) return 'ok';
  if (m.pct >= 95) return 'bad';
  if (m.pct >= ALERT_AT * 100) return 'warn';
  // Upper bounds overstate, so only their current value counts, not the trend.
  if (m.quality !== 'upper bound' && (m.projectedPct ?? 0) >= 100) return 'warn';
  return 'ok';
}

export function App() {
  const refs = [...new Set(ALLOWANCES.flatMap(refsOf))];
  const results: Record<string, QueryResult> = {};
  // The list of bindings is fixed, so the hooks always run in the same order.
  for (const r of refs) results[r] = useQuery(r, MTD);
  const overage = useQuery('grafanaOverage', MTD);
  const org = useQuery('grafanaOrg', MTD);

  const clock = monthClock();
  const { now, monthStart } = clock;
  const measured = ALLOWANCES.map((a) => measure(a, results, clock));

  const rows = SERVICES.map((s) => {
    const all = measured.filter((m) => m.service === s.id);
    const items = all.filter((m) => hasLimit(m) && m.verdict);
    const shown = all.filter((m) => hasLimit(m) && !m.verdict);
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
    if (level === 'idle') headline = s.id === 'vercel' ? 'Waiting for Vercel billing data (VERCEL_BILLING_TOKEN not set up yet)' : 'No usage data';
    else if (top) {
      const reaching = known.find((m) => m.reachBy && m.quality !== 'upper bound');
      if (level === 'bad') headline = `${top.label} is at ${pctText(top.pct)} of the ${top.limitName}`;
      else if (level === 'warn' && reaching) headline = `${reaching.label} is on track to reach the ${reaching.limitName} around ${dateText(reaching.reachBy!)}`;
      else if (level === 'warn') headline = `${top.label} is at ${pctText(top.pct)} of the ${top.limitName}`;
      else headline = `Well within limits · highest: ${top.label} at ${MARK[top.quality]}${pctText(top.pct)}`;
    }
    const detail = [
      [...known, ...shown.filter((m) => m.pct !== undefined)].map((m) => `${m.label} ${MARK[m.quality]}${pctText(m.pct)}`).join(' · '),
      missing.length ? `no data for ${listOf(missing)}` : '',
    ].filter(Boolean).join(' · ');
    return { service: s, level, partial, headline, detail, sources: all.flatMap(refsOf) };
  });

  const summary = summarize(rows.map((r) => ({ topic: r.service.title, level: r.level })));
  const partlyMeasured = rows.filter((r) => r.partial).map((r) => r.service.title);
  const overall = summary.level === 'ok' && partlyMeasured.length ? 'partial' : summary.level;
  const missing = [...summary.missing, ...partlyMeasured.map((t) => `part of ${t}`)];
  const verdict = {
    ok: ['Well within limits.', 'No free limit or budget is close, or on track to be reached this month.'],
    partial: ['Within limits so far.', `What was measured is fine, but there is no usage data for ${listOf(missing)}.`],
    warn: ['Getting close to a limit or budget.', 'See the item marked “Needs attention” below. A free plan is paused or cut off at its limit; for the Vercel budget, check the spend or raise the budget.'],
    bad: ['A limit or budget is almost reached.', 'See the item marked “Problem” below. A free plan is paused or stops accepting data at its limit; Vercel spend management can pause production at its budget if that option is on.'],
    idle: ['No usage data yet.', 'None of the usage sources reported this month.'],
    loading: ['', ''],
  }[overall];

  const overageUsd = isSettled(overage) ? lastValue(overage) : undefined;
  const vercelSpend = measured.find((m) => m.id === 'vercelSpend');
  const orgLabels = org.frames.flatMap((f) => f.fields.map((x) => x.labels ?? {})).find((l) => l.trial_end_date) ?? {};
  const trialEnd = orgLabels.org_grafana_cloud === 'trial' && orgLabels.trial_end_date ? new Date(Number(orgLabels.trial_end_date)) : undefined;

  return (
    <main className="page">
      <header className="page-head">
        <div>
          <h1>Paintapp usage & limits</h1>
          <p className="scope">
            Vercel, Supabase and Grafana Cloud, this month so far ({dateText(monthStart)}–{dateText(now)}) · Vercel Pro is billed beyond its monthly credit; on the free plans the risk is being paused or cut off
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

      <p className="cost" data-page-sources={JSON.stringify(['grafanaOverage', 'grafanaOrg', ...(vercelSpend ? refsOf(vercelSpend) : [])])}>
        <strong>Usage billed this month: Vercel {fmt('currencyUSD', vercelSpend?.value)} · Grafana {overageUsd === undefined ? '–' : `$${overageUsd.toFixed(2)}`}</strong>
        {' '}(on-demand, on top of Vercel's $20 Pro fee; Vercel's comes from its billing API, “–” until that is set up). Supabase Free can't be billed; it stops at the limit instead.
        {trialEnd && <> The Grafana trial ends on {trialEnd.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}; the free allowances apply after that.</>}
      </p>

      <section className="details" aria-labelledby="details-title">
        <h2 id="details-title">Details</h2>
        <p>
          ≈ estimate · ≤ upper bound (the real figure is lower). Vercel figures come from its billing API (reported hourly); until that is set up, Vercel resources show estimates from our own traces and page views. Vercel Pro has no fixed per-resource allowances, so those rows are for information.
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
                  <td>{hasLimit(m) ? `${fmt(m.unit, m.limitValue)}${m.limitName === 'limit' ? '' : ` ${m.limitName}`}` : 'billed'}</td>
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
