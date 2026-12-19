// Receiver for Vercel's log drain (Pro). Vercel posts batches of log records as JSON;
// Grafana's Loki can't take that format, so each record is scrubbed and re-emitted as an
// OpenTelemetry log record (service paintapp-vercel) through the app's existing OTLP
// exporter. Served at /api/vercel-drain (a rewrite onto /api/me?resource=vercel-drain),
// inside an existing function because of Vercel Hobby's 12-function limit.
//
// Auth: Vercel sends the custom header `x-paintapp-drain-secret`, set when the drain is
// created; it must equal the VERCEL_DRAIN_SECRET env var. Without that env var the
// endpoint is off (404).
//
// Privacy (AGENTS.md "Privacy and secrets"): query strings are dropped, ids in paths become
// `:id`, client IPs, user agents and referers are never kept, and log messages are
// truncated with emails, phone numbers and tokens redacted.
const crypto = require('crypto');
const { vercelLog } = require('./telemetry');

const DRAIN_PATH = '/api/vercel-drain';
const MAX_RECORDS = 5000;
const MAX_MESSAGE = 1000;

function secretMatches(given, expected) {
  const a = Buffer.from(String(given || ''));
  const b = Buffer.from(String(expected));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Same templating as js/faro.js: drop query/fragment, replace ids with :id.
function templatePath(p) {
  const path = String(p || '').split(/[?#]/)[0];
  return path
    .replace(/\/[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}(?=\/|$)/g, '/:id')
    .replace(/\/(\d+|[0-9a-fA-F]{16,}|[A-Za-z0-9_-]{24,})(?=\/|$)/g, '/:id')
    .slice(0, 200);
}

function scrubMessage(m) {
  return String(m || '')
    .slice(0, MAX_MESSAGE)
    .replace(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]')
    .replace(/\bBearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9._-]+/g, '[token]')
    .replace(/(https?:\/\/[^\s?#"']+)[?#][^\s"']*/g, '$1')
    .replace(/\+?\d[\d\s().-]{7,}\d/g, '[number]')
    .replace(/\b[A-Za-z0-9_-]{32,}\b/g, '[token]');
}

// What went wrong, for the crash/timeout panels and alert.
function classify(rec, message) {
  const status = Number(rec.statusCode || (rec.proxy && rec.proxy.statusCode)) || 0;
  if (/Task timed out|Runtime Timeout|FUNCTION_INVOCATION_TIMEOUT/i.test(message) || (status === 504 && rec.source === 'lambda')) return 'timeout';
  if (/out of memory|OutOfMemory|signal: killed/i.test(message)) return 'oom';
  if (/Runtime exited|Unhandled ?(Rejection|exception)|uncaughtException|FUNCTION_INVOCATION_FAILED|Cannot find module/i.test(message)) return 'crash';
  return '';
}

function severityOf(rec, status, problem) {
  if (problem || status >= 500 || rec.level === 'error' || rec.level === 'fatal') return 'ERROR';
  if (rec.level === 'warning' || status >= 400) return 'WARN';
  return 'INFO';
}

function toRecord(rec) {
  if (!rec || typeof rec !== 'object') return null;
  if (rec.environment && rec.environment !== 'production') return null;
  const proxy = rec.proxy && typeof rec.proxy === 'object' ? rec.proxy : {};
  const path = templatePath(proxy.path || rec.path);
  // Our own drain requests would otherwise be drained again, forever.
  if (path.startsWith(DRAIN_PATH) || String(proxy.path || rec.path || '').includes('resource=vercel-drain')) return null;
  const message = scrubMessage(rec.message);
  const status = Number(rec.statusCode || proxy.statusCode) || 0;
  const problem = classify(rec, message);
  const attributes = {
    'event.name': 'vercel.log',
    'vercel.source': String(rec.source || ''),
    'vercel.type': String(rec.type || ''),
    'vercel.level': String(rec.level || ''),
    'vercel.problem': problem,
    'vercel.cold_start': /Init Duration|cold start/i.test(message),
    'vercel.request_id': String(rec.requestId || ''),
    'vercel.execution_region': String(rec.executionRegion || proxy.lambdaRegion || ''),
    'vercel.entrypoint': templatePath(rec.entrypoint),
    'vercel.cache': String(proxy.vercelCache || ''),
    'vercel.waf_action': String(proxy.wafAction || ''),
    'http.request.method': String(proxy.method || ''),
    'http.response.status_code': status,
    'url.path': path
  };
  return {
    body: message || `${attributes['http.request.method']} ${path} ${status || ''}`.trim(),
    severity: severityOf(rec, status, problem),
    attributes,
    timestamp: Number(rec.timestamp) || undefined,
    traceId: rec.traceId,
    spanId: rec.spanId
  };
}

function parseBody(body) {
  if (Array.isArray(body)) return body;
  if (body && typeof body === 'object') return [body];
  if (typeof body === 'string') {
    const text = body.trim();
    if (text.startsWith('[')) {
      try { return JSON.parse(text); } catch (e) { return []; }
    }
    // NDJSON
    return text.split('\n').flatMap((line) => {
      try { return line.trim() ? [JSON.parse(line)] : []; } catch (e) { return []; }
    });
  }
  return [];
}

async function handleVercelDrain(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const secret = process.env.VERCEL_DRAIN_SECRET;
  if (!secret) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  if (!secretMatches(req.headers['x-paintapp-drain-secret'], secret)) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const records = parseBody(req.body).slice(0, MAX_RECORDS);
  let kept = 0;
  for (const rec of records) {
    const out = toRecord(rec);
    if (!out) continue;
    vercelLog(out);
    kept += 1;
  }
  res.status(200).json({ ok: true, received: records.length, kept });
}

module.exports = { handleVercelDrain, templatePath, scrubMessage, toRecord };
