// What the app asks the Claude API for: how many requests, what they cost and how close it is to its limits. Every request is written
// down by askClaude() (claude.js) with its size and price, never with what was asked or answered. Shown in admin.html.
const { query } = require('./db');

const USES = { flyer: 'קריאת פליירים', page: 'עריכה עם AI', templates: 'תבניות חדשות', look: 'בדיקת תבניות' };
// US dollars for a million tokens: read, written, read from the cache, written to the cache. From
// https://platform.claude.com/docs/en/about-claude/pricing. The first name that the model's begins with decides.
const PRICES = [
  ['claude-fable-5-2', 8, 40, 0.2, 10], ['claude-fable-5-1', 10, 50, 0.25, 12.5], ['claude-fable-5', 10, 50, 1, 12.5], ['claude-opus-5-6', 4, 20, 0.2, 5], ['claude-opus-5-5', 4, 20, 0.2, 5], ['claude-opus', 5, 25, 0.5, 6.25],
  ['claude-sonnet-5-6', 2, 10, 0.1, 2.5], ['claude-sonnet-5-5', 2, 10, 0.1, 2.5], ['claude-sonnet-5', 2, 10, 0.2, 2.5], ['claude-sonnet', 3, 15, 0.3, 3.75], ['claude-haiku-5-5', 0.5, 2.5, 0.05, 0.625], ['claude-haiku', 1, 5, 0.1, 1.25]
];
const DEAREST = ['', 10, 50, 1, 12.5]; // a model that isn't in the list is counted high, not left out
const TIERS = [{ name: 'Start', usd: 500 }, { name: 'Build', usd: 1000 }, { name: 'Scale', usd: 200000 }]; // Anthropic's own monthly caps
const LIMITS = ['requests', 'input-tokens', 'output-tokens'];

// In millionths of a dollar, so that small requests don't round to nothing.
function costOf(model, usage) {
  const [, input, output, cached, stored] = PRICES.find(([name]) => String(model).startsWith(name)) || DEAREST, u = usage || {};
  return Math.round((u.input_tokens || 0) * input + (u.output_tokens || 0) * output + (u.cache_read_input_tokens || 0) * cached + (u.cache_creation_input_tokens || 0) * stored);
}
function limitsIn(headers) {
  const out = {};
  for (const kind of LIMITS) {
    const limit = Number(headers?.get(`anthropic-ratelimit-${kind}-limit`)), left = Number(headers?.get(`anthropic-ratelimit-${kind}-remaining`));
    if (limit > 0 && Number.isFinite(left)) out[kind] = { limit, left };
  }
  return Object.keys(out).length ? out : null;
}
// Before `node scripts/migrate.js` has run there's nowhere to write, and that must not stop the request itself.
const quietly = async fn => { try { return await fn(); } catch (err) { if (err.code !== '42P01') console.error('AI usage not recorded:', err.code || err.name); return null; } };

async function record({ use, businessId, model, status, http, usage, headers, ms }) {
  await quietly(() => query(
    `insert into ai_calls (use, business_id, model, status, http_status, input_tokens, output_tokens, cost_micros, limits, duration_ms) values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
    [use, businessId || null, model, status, http || null, (usage?.input_tokens || 0) + (usage?.cache_read_input_tokens || 0) + (usage?.cache_creation_input_tokens || 0), usage?.output_tokens || 0, costOf(model, usage), JSON.stringify(limitsIn(headers)), Math.round(ms)]
  ));
}

const MONTH = `date_trunc('month', now() at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem'`, TODAY = `date_trunc('day', now() at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem'`;
// The admin's own monthly budget. Once it's used up nothing more is asked until the next month or until it's raised.
async function overBudget() {
  const found = await quietly(() => query(`select (value->>'usd')::numeric * 1000000 <= (select coalesce(sum(cost_micros), 0) from ai_calls where created_at >= ${MONTH}) as over from app_settings where key = 'ai-budget' and value->>'usd' is not null`));
  return found?.rows[0]?.over === true;
}

const usd = micros => Math.round(Number(micros) / 100) / 10000;
async function handleAiUsage(req, res, { configured, dailyCap }) {
  if (req.method === 'PUT') {
    const { usd: wanted } = req.body || {};
    if (wanted !== null && !(Number.isFinite(wanted) && wanted > 0 && wanted <= 100000)) { res.status(400).json({ error: 'התקציב צריך להיות סכום בדולרים, גדול מאפס.' }); return; }
    await query(`insert into app_settings (key, value) values ('ai-budget', $1) on conflict (key) do update set value = excluded.value, updated_at = now()`, [JSON.stringify({ usd: wanted })]);
  } else if (req.method !== 'GET') { res.status(405).json({ error: 'Method not allowed' }); return; }
  const sums = `count(*)::int as requests, count(*) filter (where status <> 'ok')::int as failed, coalesce(sum(cost_micros), 0)::bigint as cost, coalesce(sum(input_tokens), 0)::bigint as input, coalesce(sum(output_tokens), 0)::bigint as output`;
  const [{ rows: [totals] }, { rows: uses }, { rows: days }, { rows: businesses }, { rows: [limits] }, { rows: failures }, { rows: [capped] }, { rows: [budget] }] = await Promise.all([
    query(`select count(*) filter (where created_at >= ${TODAY})::int as "todayRequests", coalesce(sum(cost_micros) filter (where created_at >= ${TODAY}), 0)::bigint as "todayCost",
             count(*) filter (where created_at >= ${MONTH})::int as "monthRequests", count(*) filter (where created_at >= ${MONTH} and status <> 'ok')::int as "monthFailed", coalesce(sum(cost_micros) filter (where created_at >= ${MONTH}), 0)::bigint as "monthCost",
             coalesce(sum(cost_micros) filter (where created_at >= ${MONTH} - interval '1 month' and created_at < ${MONTH}), 0)::bigint as "lastMonthCost", count(*)::int as "allRequests", coalesce(sum(cost_micros), 0)::bigint as "allCost", min(created_at) as since,
             percentile_cont(0.5) within group (order by duration_ms) filter (where created_at >= ${MONTH} and status = 'ok') as "usualMs"
           from ai_calls`),
    query(`select use, model, ${sums} from ai_calls where created_at >= ${MONTH} group by use, model order by cost desc`),
    query(`select to_char(d, 'YYYY-MM-DD') as day, count(c.id)::int as requests, coalesce(sum(c.cost_micros), 0)::bigint as cost
           from generate_series((now() at time zone 'Asia/Jerusalem')::date - 29, (now() at time zone 'Asia/Jerusalem')::date, interval '1 day') d
           left join ai_calls c on (c.created_at at time zone 'Asia/Jerusalem')::date = d::date group by d order by d`),
    query(`select b.name, count(*)::int as requests, sum(c.cost_micros)::bigint as cost from ai_calls c join businesses b on b.id = c.business_id where c.created_at >= ${MONTH} group by b.id, b.name order by cost desc limit 5`),
    query(`select limits, created_at as at from ai_calls where limits is not null and limits <> 'null' order by created_at desc limit 1`),
    query(`select status, http_status as http, use, created_at as at from ai_calls where status <> 'ok' and created_at > now() - interval '7 days' order by created_at desc limit 5`),
    query(`select count(*)::int as businesses from (select business_id from flyer_reads where created_at > now() - interval '1 day' group by business_id having count(*) >= $1) x`, [dailyCap]),
    query(`select value from app_settings where key = 'ai-budget'`)
  ]);
  const dayOfMonth = Number(days.at(-1).day.slice(8)), [y, m] = days.at(-1).day.split('-').map(Number), daysInMonth = new Date(Date.UTC(y, m, 0)).getUTCDate();
  res.status(200).json({
    configured, dailyCap, tiers: TIERS, budgetUsd: budget?.value?.usd ?? null, cappedToday: capped.businesses, since: totals.since,
    today: { requests: totals.todayRequests, usd: usd(totals.todayCost) }, lastMonthUsd: usd(totals.lastMonthCost), all: { requests: totals.allRequests, usd: usd(totals.allCost) },
    // At this pace, by the end of the month.
    month: { requests: totals.monthRequests, failed: totals.monthFailed, usd: usd(totals.monthCost), expectedUsd: usd(Number(totals.monthCost) / dayOfMonth * daysInMonth), usualSeconds: totals.usualMs == null ? null : Math.round(totals.usualMs / 100) / 10 },
    uses: uses.map(u => ({ name: USES[u.use] || u.use, model: u.model, requests: u.requests, failed: u.failed, usd: usd(u.cost), input: Number(u.input), output: Number(u.output) })),
    days: days.map(d => ({ day: d.day, requests: d.requests, usd: usd(d.cost) })), businesses: businesses.map(b => ({ name: b.name, requests: b.requests, usd: usd(b.cost) })),
    limits: limits || null, failures: failures.map(f => ({ ...f, use: USES[f.use] || f.use }))
  });
}

module.exports = { record, overBudget, costOf, limitsIn, handleAiUsage };
