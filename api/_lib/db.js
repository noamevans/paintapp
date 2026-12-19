// Load tracing before pg so the pg instrumentation can patch it.
require('./telemetry');
const { Pool } = require('pg');
const { attachDatabasePool } = require('@vercel/functions');

// Reuse a single pool across warm serverless invocations instead of opening
// a new connection per request.
function connectionOptions() {
  return {
    connectionString: (process.env.POSTGRES_URL || '').replace('sslmode=require', 'sslmode=no-verify'),
    ssl: process.env.POSTGRES_SSL === 'false' ? false : { rejectUnauthorized: false }
  };
}

let pool;
function getPool() {
  if (!pool) {
    pool = new Pool({ ...connectionOptions(), max: 5, idleTimeoutMillis: 30000 });
    // Under Fluid compute, close idle clients before the instance is suspended so a
    // reused instance doesn't hand out dead sockets.
    attachDatabasePool(pool);
  }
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
// One deadline covers both getting the connection and running the query, so a
// probe never waits longer than HEALTH_TIMEOUT_MS in total.
async function healthQuery(text) {
  const deadline = Date.now() + HEALTH_TIMEOUT_MS;
  if (!healthPool) {
    healthPool = new Pool({
      ...connectionOptions(),
      max: 1,
      connectionTimeoutMillis: HEALTH_TIMEOUT_MS,
      idleTimeoutMillis: 10000
    });
    healthPool.on('error', () => {}); // An idle client dying must not crash the function.
  }
  const client = await healthPool.connect();
  // The pool drops its idle error listener at checkout. Without one, a connection
  // lost mid-query emits an unhandled 'error' and crashes the function; with it,
  // the query's rejection reaches the catch below and we answer 503.
  const ignore = () => {};
  client.on('error', ignore);
  const release = (discard) => {
    client.removeListener('error', ignore);
    client.release(discard);
  };
  const remaining = deadline - Date.now();
  if (remaining <= 0) {
    release(true);
    throw new Error('health check timed out');
  }
  try {
    const result = await client.query({ text, query_timeout: remaining });
    release();
    return result;
  } catch (err) {
    release(true); // Discard it: it may be stuck mid-query.
    throw err;
  }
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
