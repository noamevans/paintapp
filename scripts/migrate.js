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

create table if not exists reminders (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid references users(id) not null,
  text text not null,
  datetime text not null,
  job_id text,
  quote_id text,
  staff_id text,
  notified boolean not null default false,
  notified_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists reminders_owner_user_id_idx on reminders(owner_user_id);
create index if not exists reminders_due_idx on reminders(datetime) where notified = false;

create table if not exists push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) not null,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz default now()
);

create index if not exists push_subscriptions_user_id_idx on push_subscriptions(user_id);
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
