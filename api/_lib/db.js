const { Pool } = require('pg');

// Reuse a single pool across warm serverless invocations instead of opening
// a new connection per request.
let pool;
function getPool() {
  if (!pool) {
    pool = new Pool({
      connectionString: (process.env.POSTGRES_URL || '').replace('sslmode=require', 'sslmode=no-verify'),
      ssl: { rejectUnauthorized: false }
    });
  }
  return pool;
}

function query(text, params) {
  return getPool().query(text, params);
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

module.exports = { query, withTransaction };
