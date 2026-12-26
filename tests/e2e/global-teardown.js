const { Pool } = require('pg');

module.exports = async () => {
  const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
  try {
    const businessId = '40000000-0000-4000-8000-000000000001';
    const userId = '30000000-0000-4000-8000-000000000001';
    // Child rows first: each references the business, so deleting it would fail otherwise.
    await pool.query('delete from reminders where business_id = $1', [businessId]);
    await pool.query('delete from tasks where business_id = $1', [businessId]);
    await pool.query('delete from quotes where business_id = $1', [businessId]);
    await pool.query('delete from jobs where business_id = $1', [businessId]);
    await pool.query('delete from expenses where business_id = $1', [businessId]);
    await pool.query('delete from business_members where business_id = $1', [businessId]);
    await pool.query('delete from businesses where id = $1', [businessId]);
    await pool.query('delete from users where id = $1', [userId]);
    const eventUserId = '30000000-0000-4000-8000-000000000002';
    const eventBusinessId = '40000000-0000-4000-8000-000000000002';
    await pool.query('delete from tickets where order_id in (select id from ticket_orders where business_id = $1)', [eventBusinessId]);
    for (const table of ['ticket_orders', 'ticket_categories', 'event_artists', 'jobs', 'business_members']) {
      await pool.query(`delete from ${table} where business_id = $1`, [eventBusinessId]);
    }
    await pool.query('delete from businesses where id = $1', [eventBusinessId]);
    await pool.query('delete from users where id = $1', [eventUserId]);
  } finally {
    await pool.end();
  }
};
