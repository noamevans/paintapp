// Load tracing before pg so the pg instrumentation can patch it.
require('./telemetry');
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

module.exports = { query };
