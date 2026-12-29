// OpenTelemetry for the API functions: traces (Tempo) and security events (Loki), exported to Grafana Cloud.
//
// Enabled only when OTEL_EXPORTER_OTLP_ENDPOINT is set (production/preview on
// Vercel); otherwise withTracing/traceJob just run the handler.
//
// Must be required before `pg` so the pg instrumentation can patch it
// (api/_lib/db.js does this).
const { trace, context, propagation, logs, SpanKind, SpanStatusCode } = require('@opentelemetry/api');

const enabled = Boolean(process.env.OTEL_EXPORTER_OTLP_ENDPOINT);
let provider;
let loggerProvider;
let vercelLoggerProvider;
let coldStart = true;

// Error messages and stack headers can echo user input (Postgres errors quote the
// offending value), so exported spans keep only the error type and code.
function safeErrorText(status) {
  return status && status.message ? 'error (details redacted)' : undefined;
}
function redactEvent(event) {
  if (event.name !== 'exception' || !event.attributes) return event;
  // Only the type survives: the message, and the stack (which repeats the message,
  // including any multi-line continuation), can carry user input.
  const type = event.attributes['exception.type'];
  return { ...event, attributes: type === undefined ? {} : { 'exception.type': type } };
}
// The pg instrumentation records a failed query as an exception event whose message is its
// own fixed text, "PostgreSQL error of type '<name>' occurred (code: <SQLSTATE>)". The SQLSTATE
// (e.g. 22P02, invalid input syntax) is what tells the cause apart, so it's kept as
// db.response.status_code before the message is dropped. Only a five-character
// [0-9A-Z] code can match, so nothing a user typed can come through.
const PG_ERROR_MESSAGE = /^PostgreSQL error of type '[^']*' occurred \(code: ([0-9A-Z]{5})\)$/;
function sqlStateOf(events) {
  for (const event of events || []) {
    if (event.name !== 'exception' || !event.attributes) continue;
    const m = PG_ERROR_MESSAGE.exec(String(event.attributes['exception.message'] || ''));
    if (m) return m[1];
  }
  return undefined;
}
function redactSpan(span) {
  const copy = Object.create(span);
  copy.status = { ...span.status, message: safeErrorText(span.status) };
  copy.events = (span.events || []).map(redactEvent);
  const sqlState = sqlStateOf(span.events);
  if (sqlState) copy.attributes = { ...span.attributes, 'db.response.status_code': sqlState };
  return copy;
}
function redacting(exporter) {
  return {
    export(spans, done) {
      exporter.export(spans.map(redactSpan), done);
    },
    shutdown: () => exporter.shutdown(),
    forceFlush: () => (exporter.forceFlush ? exporter.forceFlush() : Promise.resolve())
  };
}

if (enabled) {
  // OTel JS 3.x: the Node-specific trace SDK is gone. sdk-trace has the provider, and
  // what NodeTracerProvider.register() used to do (context manager, propagator) is
  // wired up explicitly below.
  const { TracerProvider, BatchSpanProcessor, AlwaysOnSampler } = require('@opentelemetry/sdk-trace');
  const { AsyncLocalStorageContextManager } = require('@opentelemetry/context-async-hooks');
  const { CompositePropagator, W3CTraceContextPropagator, W3CBaggagePropagator } = require('@opentelemetry/core');
  const { OTLPTraceExporter } = require('@opentelemetry/exporter-trace-otlp-proto');
  const { resourceFromAttributes } = require('@opentelemetry/resources');
  const { ATTR_SERVICE_NAME, ATTR_SERVICE_VERSION } = require('@opentelemetry/semantic-conventions');
  const { registerInstrumentations } = require('@opentelemetry/instrumentation');
  const { PgInstrumentation } = require('@opentelemetry/instrumentation-pg');

  const resource = resourceFromAttributes({
    [ATTR_SERVICE_NAME]: 'paintapp-api',
    [ATTR_SERVICE_VERSION]: (process.env.VERCEL_GIT_COMMIT_SHA || 'dev').slice(0, 7),
    'deployment.environment.name': process.env.VERCEL_ENV || 'development',
    'cloud.provider': 'vercel',
    'cloud.region': process.env.VERCEL_REGION || 'unknown'
  });
  provider = new TracerProvider({
    resource,
    // Record every request regardless of the browser's sampling decision, so
    // request and error counts are complete.
    sampler: new AlwaysOnSampler(),
    // 3.x processors take an options object. Passing the exporter directly leaves it
    // undefined and silently drops every span (the same trap as the logs one below).
    spanProcessors: [new BatchSpanProcessor({ exporter: redacting(new OTLPTraceExporter()) })]
  });
  trace.setGlobalTracerProvider(provider);
  context.setGlobalContextManager(new AsyncLocalStorageContextManager().enable());
  propagation.setGlobalPropagator(new CompositePropagator({
    propagators: [new W3CTraceContextPropagator(), new W3CBaggagePropagator()]
  }));
  registerInstrumentations({
    tracerProvider: provider,
    instrumentations: [new PgInstrumentation({ enhancedDatabaseReporting: false })]
  });

  // Security events go to Loki as OTel log records, sent with the same
  // endpoint/credentials as the traces.
  const { LoggerProvider, BatchLogRecordProcessor } = require('@opentelemetry/sdk-logs');
  const { OTLPLogExporter } = require('@opentelemetry/exporter-logs-otlp-proto');
  loggerProvider = new LoggerProvider({
    resource,
    // Options object ({ exporter }): passing the exporter directly leaves it undefined
    // and silently drops every log.
    processors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })]
  });
  logs.setGlobalLoggerProvider(loggerProvider);

  // Data about Vercel itself (log drain records, billed usage) goes out as its own
  // service, paintapp-vercel, so it never mixes with the app's own logs and traces.
  vercelLoggerProvider = new LoggerProvider({
    resource: resourceFromAttributes({
      [ATTR_SERVICE_NAME]: 'paintapp-vercel',
      'deployment.environment.name': process.env.VERCEL_ENV || 'development',
      'cloud.provider': 'vercel'
    }),
    processors: [new BatchLogRecordProcessor({ exporter: new OTLPLogExporter() })]
  });
}

const tracer = trace.getTracer('paintapp-api');

// Export finished spans after the response is sent, so tracing adds no latency.
function flushLater() {
  if (!provider) return;
  const flush = Promise.all([
    provider.forceFlush().catch(() => {}),
    loggerProvider ? loggerProvider.forceFlush().catch(() => {}) : null,
    vercelLoggerProvider ? vercelLoggerProvider.forceFlush().catch(() => {}) : null
  ]);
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
  me: {
    health: '/api/health',
    'vercel-drain': '/api/vercel-drain',
    conversations: '/api/conversations',
    messages: '/api/messages',
    'conversation-notes': '/api/conversation-notes',
    customers: '/api/customers',
    'test-channel': '/api/test-channel'
  },
  jobs: { updates: '/api/job-updates' },
  staff: {
    shifts: '/api/shifts',
    categories: '/api/ticket-categories',
    orders: '/api/ticket-orders',
    tickets: '/api/tickets',
    guests: '/api/ticket-guests',
    summary: '/api/ticket-summary',
    coupons: '/api/coupons',
    artists: '/api/event-artists',
    'event-pages': '/api/event-pages',
    'flyer-reader': '/api/flyer-reader',
    'page-assistant': '/api/page-assistant',
    'event-orders': '/api/event-orders',
    'event-image': '/api/event-image',
    'event-visits': '/api/event-visits',
    'event-links': '/api/event-links',
    'event-site': '/e/:slug'
  },
  business: {
    'admin-overview': '/api/admin-overview',
    'admin-grafana': '/api/admin-grafana',
    'admin-accounts': '/api/admin-accounts',
    'admin-findings': '/api/admin-findings',
    'admin-ai': '/api/admin-ai',
    'admin-templates': '/api/admin-templates',
    'template-camera': '/api/template-camera',
    'admin-product': '/api/admin-product'
  }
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
        'faas.coldstart': takeColdStart()
      }
    }, parent);

    let thrown = false;
    try {
      return await context.with(trace.setSpan(parent, span), () => handler(req, res));
    } catch (err) {
      thrown = true;
      span.recordException(err);
      span.setStatus({ code: SpanStatusCode.ERROR });
      throw err;
    } finally {
      // A throw before anything was sent becomes a 500 from Vercel, even though
      // res.statusCode still says 200.
      const status = thrown && !res.headersSent ? 500 : res.statusCode || 200;
      span.setAttribute('http.response.status_code', status);
      if (status >= 500) span.setStatus({ code: SpanStatusCode.ERROR });
      if (status === 401 || status === 403) {
        context.with(trace.setSpan(parent, span), () =>
          securityEvent(req, 'authz.denied', { 'http.route': route, 'http.response.status_code': status }, 'WARN'));
      }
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
      // Numbers become job.<key>; one level of nested numbers becomes job.<key>.<sub>
      // (e.g. the daily privacy audit's { privacyAudit: { photoFindings } }).
      for (const [key, value] of Object.entries(result)) {
        if (typeof value === 'number') span.setAttribute(`job.${key}`, value);
        else if (value && typeof value === 'object') {
          for (const [sub, n] of Object.entries(value)) {
            if (typeof n === 'number') span.setAttribute(`job.${key}.${sub}`, n);
          }
        }
      }
    }
    return result;
  } catch (err) {
    span.recordException(err);
    span.setStatus({ code: SpanStatusCode.ERROR });
    throw err;
  } finally {
    span.end();
    flushLater();
  }
}

// --- Security events -------------------------------------------------------

const SEVERITY = { INFO: 9, WARN: 13, ERROR: 17 }; // OTel SeverityNumber values

// Remember who is making the request so security events (including the
// automatic authz.denied one) can say which user/business/role it was.
function setRequestIdentity(req, { userId, business } = {}) {
  if (!req) return;
  req.securityIdentity = {
    userId: userId || (req.securityIdentity && req.securityIdentity.userId) || null,
    business: business || null
  };
}

function clientAddress(req) {
  const h = (req && req.headers) || {};
  const fwd = h['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return h['x-real-ip'] || '';
}

// Emit a structured security event (a log record in Loki, plus an event on the
// current span). Never pass secrets, tokens, cookies or emails in attrs.
function securityEvent(req, name, attrs = {}, severity = 'INFO') {
  if (!enabled) return;
  try {
    const id = (req && req.securityIdentity) || {};
    const business = id.business || {};
    const q = (req && req.query) || {};
    const attributes = {
      'event.name': name,
      'app.security': true,
      'app.user.id': id.userId ? String(id.userId) : '',
      'app.business.id': business.id ? String(business.id) : '',
      'app.role': business.role || '',
      'http.request.method': (req && req.method) || '',
      'url.path': ((req && req.url) || '').split('?')[0],
      'app.resource': q.resource || q.action || '',
      'client.address': clientAddress(req),
      'user_agent.original': ((req && req.headers && req.headers['user-agent']) || '').slice(0, 300)
    };
    for (const [key, value] of Object.entries(attrs)) {
      if (value === undefined || value === null) continue;
      attributes[key] = typeof value === 'object' ? JSON.stringify(value) : value;
    }
    logs.getLogger('paintapp-security').emit({
      eventName: name,
      body: name,
      severityText: severity,
      severityNumber: SEVERITY[severity] || SEVERITY.INFO,
      attributes
    });
    // The span only gets the event name: attributes like the user agent and IP come
    // from the request, and AGENTS.md keeps user input out of span attributes. The
    // log record above carries the trace id, so Loki and Tempo still link up.
    const span = trace.getActiveSpan();
    if (span) span.addEvent(name, { 'event.name': name });
  } catch (e) {
    // Monitoring must never break a request.
  }
}

// Emit one log record as service paintapp-vercel (see vercelLoggerProvider). Callers
// scrub personal data first. `traceId`/`spanId` (hex) link the record to its trace.
function vercelLog({ body, severity = 'INFO', attributes = {}, timestamp, traceId, spanId }) {
  if (!vercelLoggerProvider) return;
  try {
    let ctx;
    if (/^[0-9a-f]{32}$/.test(traceId || '') && /^[0-9a-f]{16}$/.test(spanId || '')) {
      ctx = trace.setSpanContext(context.active(), { traceId, spanId, traceFlags: 1, isRemote: true });
    }
    vercelLoggerProvider.getLogger('paintapp-vercel').emit({
      body,
      severityText: severity,
      severityNumber: SEVERITY[severity] || SEVERITY.INFO,
      attributes,
      ...(timestamp ? { timestamp } : {}),
      ...(ctx ? { context: ctx } : {}),
      ...(attributes['event.name'] ? { eventName: attributes['event.name'] } : {})
    });
  } catch (e) {
    // Monitoring must never break a request.
  }
}

module.exports = { withTracing, traceJob, securityEvent, setRequestIdentity, vercelLog, REWRITTEN_ROUTES, redactSpan };
