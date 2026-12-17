// One-off schema setup. Run with: node scripts/migrate.js
// Uses POSTGRES_URL_NON_POOLING since DDL should run on a direct connection, not the pgbouncer pool.
const { Client } = require('pg');

const SQL = `
create extension if not exists pgcrypto;

create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  google_sub text unique not null,
  email text not null,
  name text,
  picture text,
  created_at timestamptz default now()
);

create table if not exists businesses (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references users(id) not null,
  name text not null,
  address text,
  phone text,
  logo_data_url text,
  created_at timestamptz default now()
);

create unique index if not exists businesses_owner_user_id_idx on businesses(owner_user_id);
`;

async function main() {
  const raw = process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL;
  if (!raw) {
    console.error('Missing POSTGRES_URL_NON_POOLING / POSTGRES_URL in environment.');
    process.exit(1);
  }
  const connectionString = raw.replace('sslmode=require', 'sslmode=no-verify');
  const client = new Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  try {
    await client.query(SQL);
    console.log('Migration applied successfully.');
  } finally {
    await client.end();
  }
}

main().catch(err => {
  console.error('Migration failed:', err);
  process.exit(1);
});
