// Real Vercel usage and spend (Pro), for the Usage dashboard, page and spend alert.
// Called hourly from the send-reminders cron (no extra function: see AGENTS.md). Reads
// Vercel's FOCUS billing charges for the month so far (GET /v1/billing/charges) and emits
// one log record per resource, plus a total, as service paintapp-vercel:
//   event.name=vercel.usage, vercel.usage.id, .month, .service, .unit, .quantity, .effective_usd,
//   .billed_usd, and on the `total` record .credit_usd and .credit_source
// Each value is month-to-date, so Grafana reads the latest record (last_over_time).
//
// Needs VERCEL_BILLING_TOKEN (a Vercel access token for the team, read access is enough)
// and VERCEL_TEAM_ID. Without them this does nothing and the dashboards fall back to the
// trace/Faro estimates. The token never leaves the server and is never logged.
const { vercelLog } = require('./telemetry');

// FOCUS ServiceName -> the allowance ids in scripts/gen-usage.js.
const IDS = [
  [/invocation/i, 'invocations'],
  [/active cpu/i, 'activeCpu'],
  [/provisioned memory/i, 'memory'],
  [/(edge|cdn) request/i, 'edgeRequests'],
  [/fast data transfer/i, 'transfer'],
  [/origin transfer/i, 'originTransfer'],
  [/drain/i, 'drains']
];
const idOf = (name) => (IDS.find(([re]) => re.test(name)) || [null, 'other'])[1];

function monthRange(now = new Date()) {
  const from = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
  return { from: from.toISOString(), to: to.toISOString() };
}

// Sums FOCUS charge lines (JSONL) per allowance id, using only fields in Vercel's declared
// charge schema (BilledCost, EffectiveCost, ChargeCategory, ConsumedQuantity, ConsumedUnit,
// ServiceName; there is no ListCost). Only Usage lines count toward resources and on-demand spend;
// the plan fee, seats and taxes don't.
//
// Credit used (the monthly $20 credit) is taken from `Credit` lines when the response has them
// (credits are negative amounts, so their size is -BilledCost). If it has none, it is derived as
// EffectiveCost minus BilledCost over the usage lines (the part of the cost that wasn't billed).
// `creditSource` records which one was used. NOT YET VERIFIED against a live response: check it
// against the real data once VERCEL_BILLING_TOKEN is set (see README, Usage & limits).
function summarize(jsonl) {
  const byId = {};
  const total = { quantity: 0, effectiveUsd: 0, billedUsd: 0, creditUsd: 0, creditSource: 'none' };
  let creditLines = 0;
  for (const line of String(jsonl || '').split('\n')) {
    if (!line.trim()) continue;
    let c;
    try { c = JSON.parse(line); } catch (e) { continue; }
    const category = String(c.ChargeCategory || 'Usage');
    if (/credit/i.test(category)) {
      creditLines += Math.abs(Number(c.BilledCost) || 0);
      continue;
    }
    if (!/usage/i.test(category)) continue;
    const id = idOf(String(c.ServiceName || c.ChargeDescription || ''));
    const row = byId[id] || (byId[id] = { service: String(c.ServiceName || id), unit: String(c.ConsumedUnit || ''), quantity: 0, effectiveUsd: 0, billedUsd: 0 });
    row.quantity += Number(c.ConsumedQuantity) || 0;
    row.effectiveUsd += Number(c.EffectiveCost) || 0;
    row.billedUsd += Number(c.BilledCost) || 0;
    total.effectiveUsd += Number(c.EffectiveCost) || 0;
    total.billedUsd += Number(c.BilledCost) || 0;
  }
  if (creditLines > 0) {
    total.creditUsd = creditLines;
    total.creditSource = 'credit-lines';
  } else if (total.effectiveUsd > total.billedUsd) {
    total.creditUsd = total.effectiveUsd - total.billedUsd;
    total.creditSource = 'effective-minus-billed';
  }
  return { byId, total };
}

async function reportVercelUsage(now = new Date()) {
  const token = process.env.VERCEL_BILLING_TOKEN;
  const teamId = process.env.VERCEL_TEAM_ID;
  if (!token || !teamId) return { skipped: 1 };
  const { from, to } = monthRange(now);
  const url = `https://api.vercel.com/v1/billing/charges?teamId=${encodeURIComponent(teamId)}&from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 20000);
  let text;
  try {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: controller.signal });
    if (!res.ok) {
      console.error('vercel usage: billing API returned', res.status);
      return { failed: 1, status: res.status };
    }
    text = await res.text();
  } catch (err) {
    console.error('vercel usage: billing API request failed:', err.name);
    return { failed: 1 };
  } finally {
    clearTimeout(timer);
  }
  const { byId, total } = summarize(text);
  const emit = (id, row) => vercelLog({
    body: `vercel usage ${id}`,
    attributes: {
      'event.name': 'vercel.usage',
      'vercel.usage.id': id,
      'vercel.usage.month': from.slice(0, 7),
      'vercel.usage.service': row.service || id,
      'vercel.usage.unit': row.unit || '',
      'vercel.usage.quantity': row.quantity,
      'vercel.usage.effective_usd': row.effectiveUsd,
      'vercel.usage.billed_usd': row.billedUsd,
      ...(row.creditSource ? { 'vercel.usage.credit_usd': row.creditUsd, 'vercel.usage.credit_source': row.creditSource } : {})
    }
  });
  for (const [id, row] of Object.entries(byId)) emit(id, row);
  emit('total', { service: 'Total', unit: 'USD', ...total });
  return { services: Object.keys(byId).length, billedUsd: total.billedUsd, effectiveUsd: total.effectiveUsd, creditUsd: total.creditUsd };
}

module.exports = { reportVercelUsage, summarize, monthRange, idOf };
