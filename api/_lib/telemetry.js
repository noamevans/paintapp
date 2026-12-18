// OpenTelemetry tracing for the API functions, exported to Grafana Cloud (Tempo).
//
// Enabled only when OTEL_EXPORTER_OTLP_ENDPOINT is set (production/preview on
// Vercel); otherwise withTracing/traceJob just run the handler.
//
// Must be required before `pg` so the pg instrumentation can patch it
// (api/_lib/db.js does this).
const { trace, context, propagation, SpanKind, SpanStatusCode } = require('@opentelemetry/api');

const enabled = Boolean(process.env.OTEL_EXPORTER_OTLP_ENDPOINT);
let provider;
let coldStart = true;

if (enabled) {
  const { NodeTracerProvider, BatchSpanProcessor } = require('@opentelemetry/sdk-trace-node');
  const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-proto');
  const { resourceFromAttributes } = require('@opentelemetry/resources');
  const { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } = require('@opentelemetry/semantic-conventions');
  const { registerInstrumentations } = require('@opentelemetry/instrumentation');
  const { PgInstrumentation } = require('@opentelemetry/instrumentation-pg');

  provider = new NodeTracerProvider({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: 'paintapp-api',
      [ATTR_SERVICE_VERSION]: (process.env.VERCEL_GIT_COMMIT_SHA || 'dev').slice(0, 7),
      'deployment.environment.name': process.env.VERCEL_ENV || 'development',
      'cloud.provider': 'vercel',
      'cloud.region': process.env.VERCEL_REGION || 'unknown'
    }),
    spanProcessors: [new BatchSpanProcessor(new OTLPTraceExporter())]
  });
  provider.register();
  registerInstrumentations({
    tracerProvider: provider,
    instrumentations: [new PgInstrumentation({ enhancedDatabaseReporting: false })]
  });
}

const tracer = trace.getTracer('paintapp-api');

// Export finished spans after the response is sent, so tracing adds no latency.
function flushLater() {
  if (!provider) return;
  const flush = provider.forceFlush().catch(() => {});
  try {
    require('@vercel/functions').waitUntil(flush);
  } catch (e) {
    // Not running on Vercel: the promise just completes on its own.
  }
}

function takeColdStart() {
  const value = coldStart;
  coldStart = false;
  return value;
}

// Public routes that vercel.json rewrites onto another function, keyed by
// function name and the `resource` query value the rewrite adds.
const REWRITTEN_ROUTES = {
  me: { health: '/api/health' },
  staff: { shifts: '/api/shifts' }
};

function publicRoute(name, q) {
  const base = (REWRITTEN_ROUTES[name] && REWRITTEN_ROUTES[name][q.resource]) || `/api/${name}`;
  return q.id ? `${base}/:id` : base;
}

// Wrap a Vercel (req, res) handler in a SERVER span. `name` is the function's
// route segment, e.g. 'jobs' for /api/jobs.
function withTracing(name, handler) {
  if (!enabled) return handler;
  return async function tracedHandler(req, res) {
    const q = req.query || {};
    const route = publicRoute(name, q);
    const method = req.method || 'GET';
    const parent = propagation.extract(context.active(), req.headers || {});
    const span = tracer.startSpan(`${method} ${route}`, {
      kind: SpanKind.SERVER,
      attributes: {
        'http.request.method': method,
        'http.route': route,
        'url.path': (req.url || '').split('?')[0],
        'app.function': name,
        'app.resource': q.resource || q.action || q.view || '',
        'faas.coldstart': takeColdStart()
      }
    }, parent);

    let thrown = false;
    try {
      return await context.with(trace.setSpan(parent, span), () => handler(req, res));
    } catch (err) {
      thrown = true;
      span.recordException(err);
      span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
      throw err;
    } finally {
      // A throw before anything was sent becomes a 500 from Vercel, even though
      // res.statusCode still says 200.
      const status = thrown && !res.headersSent ? 500 : res.statusCode || 200;
      span.setAttribute('http.response.status_code', status);
      if (status >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
      span.end();
      flushLater();
    }
  };
}

// Wrap a background job (the cron) in a span. If fn returns an object of
// numbers, they become `job.<key>` attributes (e.g. job.pushesSent).
async function traceJob(name, fn) {
  if (!enabled) return fn();
  const span = tracer.startSpan(`job ${name}`, {
    kind: SpanKind.INTERNAL,
    attributes: { 'app.job': name, 'faas.coldstart': takeColdStart() }
  });
  try {
    const result = await context.with(trace.setSpan(context.active(), span), fn);
    if (result && typeof result === 'object') {
      for (const [key, value] of Object.entries(result)) {
        if (typeof value === 'number') span.setAttribute(`job.${key}`, value);
      }
    }
    return result;
  } catch (err) {
    span.recordException(err);
    span.setStatus({ code: SpanStatusCode.ERROR, message: err.message });
    throw err;
  } finally {
    span.end();
    flushLater();
  }
}

module.exports = { withTracing, traceJob };
