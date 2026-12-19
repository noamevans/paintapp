// Load tracing before pg so the pg instrumentation can patch it.
require('./telemetry');
const { Pool } = require('pg');

// Reuse a single pool across warm serverless invocations instead of opening
// a new connection per request.
function connectionOptions() {
  return {
    connectionString: (process.env.POSTGRES_URL || '').replace('sslmode=require', 'sslmode=no-verify'),
    ssl: { rejectUnauthorized: false }
  };
}

let pool;
function getPool() {
  if (!pool) pool = new Pool(connectionOptions());
  return pool;
}

function query(text, params) {
  return getPool().query(text, params);
}

// The /api/health probe gets its own one-connection pool with hard deadlines, so a
// stalled database can't make probes queue up in the pool real requests use.
// pg discards a client whose query timed out.
const HEALTH_TIMEOUT_MS = 3000;
let healthPool;
function healthQuery(text) {
  if (!healthPool) {
    healthPool = new Pool({
      ...connectionOptions(),
      max: 1,
      connectionTimeoutMillis: HEALTH_TIMEOUT_MS,
      query_timeout: HEALTH_TIMEOUT_MS,
      idleTimeoutMillis: 10000
    });
    healthPool.on('error', () => {}); // An idle client dying must not crash the function.
  }
  return healthPool.query(text);
}

// Checks out a dedicated client so multi-statement writes (e.g. a row lock followed by a
// capacity check and insert) run atomically instead of as separate pooled queries.
async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

module.exports = { query, withTransaction, healthQuery };
