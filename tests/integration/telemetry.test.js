// End to end: a real query that Postgres rejects with 22P02, traced by the real pg
// instrumentation, keeps its SQLSTATE (and nothing else from the error) after redaction.
const { assertDisposableDatabase } = require('../support/test-database');

assertDisposableDatabase();

const { TracerProvider, SimpleSpanProcessor, InMemorySpanExporter } = require('@opentelemetry/sdk-trace');
const { registerInstrumentations } = require('@opentelemetry/instrumentation');
const { PgInstrumentation } = require('@opentelemetry/instrumentation-pg');
const { redactSpan } = require('../../api/_lib/telemetry');

const exporter = new InMemorySpanExporter();
// OTel 3.x processors take an options object (see api/_lib/telemetry.js).
const provider = new TracerProvider({ spanProcessors: [new SimpleSpanProcessor({ exporter })] });
const unregister = registerInstrumentations({
  tracerProvider: provider,
  instrumentations: [new PgInstrumentation({ enhancedDatabaseReporting: false })]
});
// Loaded after the instrumentation is registered, so it gets patched.
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.POSTGRES_URL });

afterAll(async () => {
  await pool.end();
  unregister();
  await provider.shutdown();
});

describe('database error telemetry', () => {
  it('exports the SQLSTATE of a failed query as db.response.status_code, without the bad value', async () => {
    await expect(
      pool.query('update jobs set status = $2 where id = $1', ['mxqgk2dkao9e6', 'done'])
    ).rejects.toMatchObject({ code: '22P02' });

    const failed = exporter.getFinishedSpans().filter((span) => span.status.code === 2);
    expect(failed.length).toBeGreaterThan(0);
    const clean = failed.map(redactSpan);
    expect(clean.map((span) => span.attributes['db.response.status_code'])).toContain('22P02');
    for (const span of clean) {
      const exported = JSON.stringify({ attributes: span.attributes, events: span.events, status: span.status });
      expect(exported).not.toContain('mxqgk2dkao9e6');
      expect(exported).not.toContain('invalid input syntax');
    }
  });
});
