const { redactSpan } = require('../../api/_lib/telemetry');

// The exception event the pg instrumentation records for a failed query (its own fixed text,
// built by sanitizedErrorMessage in @opentelemetry/instrumentation-pg). The real thing is
// covered end to end in tests/integration/telemetry.test.js.
function pgFailureSpan(message = "PostgreSQL error of type 'error' occurred (code: 22P02)") {
  return {
    name: 'pg.query:UPDATE paintapp',
    attributes: { 'db.system.name': 'postgresql' },
    status: { code: 2, message: 'invalid input syntax for type uuid: "mxqgk2dkao9e6"' },
    events: [{ name: 'exception', attributes: { 'exception.message': message } }]
  };
}

describe('redactSpan', () => {
  it('keeps the SQLSTATE of a failed query as db.response.status_code', () => {
    const clean = redactSpan(pgFailureSpan());
    expect(clean.attributes).toEqual({ 'db.system.name': 'postgresql', 'db.response.status_code': '22P02' });
  });

  it('still drops the status message and exception message, which can quote user input', () => {
    const clean = redactSpan(pgFailureSpan());
    expect(clean.status.message).toBe('error (details redacted)');
    expect(JSON.stringify(clean.events)).not.toContain('mxqgk2dkao9e6');
    expect(clean.events).toEqual([{ name: 'exception', attributes: {} }]);
    expect(JSON.stringify(clean.attributes)).not.toContain('mxqgk2dkao9e6');
  });

  it('only accepts a five-character SQLSTATE in the instrumentation\'s exact format', () => {
    for (const message of [
      "PostgreSQL error of type 'error' occurred (code: 22P02) mxqgk2dkao9e6",
      "PostgreSQL error of type 'error' occurred (code: mxqgk2dkao9e6)",
      "PostgreSQL error of type 'error' occurred (code: 22p02)",
      "PostgreSQL error of type 'error' occurred (code: UNKNOWN)",
      "PostgreSQL error of type 'error' occurred (code: ECONNREFUSED)",
      'invalid input syntax for type uuid: "(code: 22P02)"'
    ]) {
      expect(redactSpan(pgFailureSpan(message)).attributes, message).not.toHaveProperty('db.response.status_code');
    }
  });

  it('leaves spans without a database error unchanged apart from redaction', () => {
    const span = {
      attributes: { 'http.route': '/api/jobs/:id' },
      status: { code: 0 },
      events: [{ name: 'authz.denied', attributes: { 'event.name': 'authz.denied' } }]
    };
    const clean = redactSpan(span);
    expect(clean.attributes).toBe(span.attributes);
    expect(clean.events).toEqual(span.events);
    expect(clean.status.message).toBeUndefined();
  });
});
