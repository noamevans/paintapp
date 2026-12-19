const { Pool } = require('pg');

const userId = '30000000-0000-4000-8000-000000000001';
const businessId = '40000000-0000-4000-8000-000000000001';

module.exports = async () => {
  if (!process.env.POSTGRES_URL) {
    throw new Error('POSTGRES_URL must point to a disposable database for authenticated E2E tests');
  }
  const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
  try {
    await pool.query('delete from jobs where business_id = $1', [businessId]);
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
  } finally {
    await pool.end();
  }
};
