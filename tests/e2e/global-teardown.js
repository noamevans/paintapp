const { Pool } = require('pg');

module.exports = async () => {
  const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
  try {
    const businessId = '40000000-0000-4000-8000-000000000001';
    const userId = '30000000-0000-4000-8000-000000000001';
    await pool.query('delete from jobs where business_id = $1', [businessId]);
    await pool.query('delete from expenses where business_id = $1', [businessId]);
    await pool.query('delete from business_invites where business_id = $1', [businessId]);
    await pool.query('delete from staff where business_id = $1', [businessId]);
    await pool.query('delete from business_members where business_id = $1', [businessId]);
    await pool.query('delete from businesses where id = $1', [businessId]);
    await pool.query('delete from users where id = $1', [userId]);
  } finally {
    await pool.end();
  }
};
