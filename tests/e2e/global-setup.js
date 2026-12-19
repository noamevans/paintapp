const { Pool } = require('pg');
const { assertDisposableDatabase } = require('../support/test-database');
const { createTestSession } = require('../support/sessions');
const { E2E_SESSION_TOKEN } = require('../support/e2e-session');

const userId = '30000000-0000-4000-8000-000000000001';
const businessId = '40000000-0000-4000-8000-000000000001';

module.exports = async () => {
  assertDisposableDatabase();
  const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
  try {
    await pool.query('delete from reminders where business_id = $1', [businessId]);
    await pool.query('delete from jobs where business_id = $1', [businessId]);
    await pool.query('delete from quotes where business_id = $1', [businessId]);
    await pool.query('delete from expenses where business_id = $1', [businessId]);
    await pool.query('delete from business_invites where business_id = $1', [businessId]);
    await pool.query('delete from staff where business_id = $1', [businessId]);
    await pool.query('delete from business_members where business_id = $1', [businessId]);
    await pool.query('delete from businesses where id = $1', [businessId]);
    await pool.query('delete from users where id = $1', [userId]);
    await pool.query(
      'insert into users (id, google_sub, email, name) values ($1, $2, $3, $4)',
      [userId, 'e2e-test-user', 'e2e@example.test', 'E2E Test User']
    );
    await pool.query(
      'insert into businesses (id, owner_user_id, name) values ($1, $2, $3)',
      [businessId, userId, 'E2E Test Business']
    );
    await pool.query(
      'insert into business_members (business_id, user_id, role) values ($1, $2, $3)',
      [businessId, userId, 'owner']
    );
    await createTestSession(pool, userId, { businessId, token: E2E_SESSION_TOKEN });
    // Regression fixture: a job saved without a date used to throw in formatDate() and
    // stop every view after the job list from rendering (2026-12-19).
    await pool.query(
      `insert into jobs (business_id, title, status, date) values
        ($1, 'E2E dateless project', 'ongoing', null),
        ($1, 'E2E dateless completed project', 'completed', null),
        ($1, 'E2E dated completed project', 'completed', '2026-01-01')`,
      [businessId]
    );
    // An older quote whose stored job date isn't a real date: approving it must still create
    // the job (with the fallback date) instead of throwing on the API's 400.
    await pool.query(
      `insert into quotes (business_id, title, lines, job_date, created_date)
       values ($1, 'E2E quote with bad job date', $2, '2026-02-30', to_char(current_date, 'YYYY-MM-DD'))`,
      [businessId, JSON.stringify([{ description: 'Paint', price: 100 }])]
    );
    await pool.query(
      `insert into expenses (business_id, description, amount, date) values ($1, 'E2E seeded expense', 10, to_char(current_date, 'YYYY-MM-DD'))`,
      [businessId]
    );
  } finally {
    await pool.end();
  }
};
