const { Pool } = require('pg');
const { assertDisposableDatabase } = require('../support/test-database');

const userId = '30000000-0000-4000-8000-000000000001';
const businessId = '40000000-0000-4000-8000-000000000001';

module.exports = async () => {
  assertDisposableDatabase();
  const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
  try {
    await pool.query('delete from reminders where business_id = $1', [businessId]);
    await pool.query('delete from tasks where business_id = $1', [businessId]);
    await pool.query('delete from jobs where business_id = $1', [businessId]);
    await pool.query('delete from quotes where business_id = $1', [businessId]);
    await pool.query('delete from expenses where business_id = $1', [businessId]);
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
    // Regression fixture: a job saved without a date used to throw in formatDate() and
    // stop every view after the job list from rendering (2026-12-19).
    await pool.query(
      `insert into jobs (business_id, title, status, date) values
        ($1, 'E2E dateless project', 'ongoing', null),
        ($1, 'E2E dateless completed project', 'completed', null),
        ($1, 'E2E dated completed project', 'completed', '2026-01-01')`,
      [businessId]
    );
    // The inbox, with its test channel. Everything in it goes away with the business.
    await pool.query('update businesses set messaging_enabled = true where id = $1', [businessId]);
    await pool.query('delete from webhook_events where account_external_id = $1', [`test-${businessId}`]);
    // An older quote whose stored job date isn't a real date: approving it must still create
    // the job (with the fallback date) instead of throwing on the API's 400.
    await pool.query(
      `insert into quotes (business_id, title, description, lines, job_date, created_date)
       values ($1, 'E2E quote with bad job date', 'Two coats in the living room', $2, '2026-02-30', to_char(current_date, 'YYYY-MM-DD'))`,
      [businessId, JSON.stringify([{ description: 'Paint', price: 100 }])]
    );
    await pool.query(
      `insert into expenses (business_id, description, amount, date) values ($1, 'E2E seeded expense', 10, to_char(current_date, 'YYYY-MM-DD'))`,
      [businessId]
    );
    // An event business with one pending ticket, for the ticket search.
    const eventUserId = '30000000-0000-4000-8000-000000000002';
    const eventBusinessId = '40000000-0000-4000-8000-000000000002';
    await pool.query('delete from tickets where order_id in (select id from ticket_orders where business_id = $1)', [eventBusinessId]);
    for (const table of ['ticket_orders', 'ticket_categories', 'event_artists', 'jobs', 'business_members']) {
      await pool.query(`delete from ${table} where business_id = $1`, [eventBusinessId]);
    }
    await pool.query('delete from businesses where id = $1', [eventBusinessId]);
    await pool.query('delete from users where id = $1', [eventUserId]);
    await pool.query("insert into users (id, google_sub, email, name) values ($1, 'e2e-event-user', 'event@example.test', 'E2E Event User')", [eventUserId]);
    await pool.query("insert into businesses (id, owner_user_id, name, business_type) values ($1, $2, 'E2E Events', 'event_production')", [eventBusinessId, eventUserId]);
    await pool.query("insert into business_members (business_id, user_id, role) values ($1, $2, 'owner')", [eventBusinessId, eventUserId]);
    const job = await pool.query("insert into jobs (business_id, title, status, date) values ($1, 'E2E event', 'upcoming', '2099-01-01') returning id", [eventBusinessId]);
    const category = await pool.query(
      "insert into ticket_categories (business_id, job_id, name, price_cents, quantity) values ($1, $2, 'E2E round', 100, 10) returning id",
      [eventBusinessId, job.rows[0].id]
    );
    await pool.query(
      `insert into ticket_orders (business_id, job_id, ticket_category_id, quantity, status, buyer_name, buyer_gender)
       values ($1, $2, $3, 1, 'pending', 'E2E Pending Buyer', 'female')`,
      [eventBusinessId, job.rows[0].id, category.rows[0].id]
    );
  } finally {
    await pool.end();
  }
};
