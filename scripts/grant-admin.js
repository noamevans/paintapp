// One-off: grant/revoke the admin.html super-admin flag for a user by email.
// Run with: node scripts/grant-admin.js someone@example.com [--revoke]
const { Client } = require('pg');

async function main() {
  const email = process.argv[2];
  const revoke = process.argv.includes('--revoke');
  if (!email) {
    console.error('Usage: node scripts/grant-admin.js <email> [--revoke]');
    process.exit(1);
  }

  const raw = process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL;
  if (!raw) {
    console.error('Missing POSTGRES_URL_NON_POOLING / POSTGRES_URL in environment.');
    process.exit(1);
  }
  const connectionString = raw.replace('sslmode=require', 'sslmode=no-verify');
  const client = new Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    const { rows } = await client.query(
      'update users set is_super_admin = $2 where email = $1 returning id, email, is_super_admin as "isSuperAdmin"',
      [email, !revoke]
    );
    if (rows.length === 0) {
      console.log(`No user found with email ${email} — they need to sign in with Google at least once first.`);
    } else {
      console.log(rows[0]);
    }
  } finally {
    await client.end();
  }
}

main();
