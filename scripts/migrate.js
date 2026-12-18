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

-- Multi-user businesses: every business has one or more members (the creator is 'owner',
-- invited collaborators are 'partner' and get identical access). This lets a friend sign in
-- with their own Google account and see the same jobs/quotes/staff/expenses/reminders.
create table if not exists business_members (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  user_id uuid references users(id) not null,
  role text not null default 'partner',
  created_at timestamptz default now(),
  unique (business_id, user_id)
);

create index if not exists business_members_user_id_idx on business_members(user_id);
create index if not exists business_members_business_id_idx on business_members(business_id);

insert into business_members (business_id, user_id, role)
select id, owner_user_id, 'owner' from businesses
on conflict (business_id, user_id) do nothing;

create table if not exists business_invites (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  role text not null default 'partner',
  token text unique not null,
  created_by uuid references users(id) not null,
  used_by uuid references users(id),
  used_at timestamptz,
  created_at timestamptz default now()
);

create index if not exists business_invites_token_idx on business_invites(token);

create table if not exists staff (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  name text not null,
  phone text,
  role text,
  created_at timestamptz default now()
);
create index if not exists staff_business_id_idx on staff(business_id);

create table if not exists jobs (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  title text not null,
  description text,
  location text,
  contact_name text,
  contact_phone text,
  date text,
  time text,
  price numeric not null default 0,
  status text not null default 'upcoming',
  staff_ids jsonb not null default '[]',
  created_at timestamptz default now()
);
create index if not exists jobs_business_id_idx on jobs(business_id);

create table if not exists expenses (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  description text not null,
  amount numeric not null default 0,
  date text not null,
  category text,
  created_at timestamptz default now()
);
create index if not exists expenses_business_id_idx on expenses(business_id);

create table if not exists quotes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  title text not null,
  description text,
  contact_name text,
  contact_phone text,
  location text,
  valid_until text,
  job_date text,
  status text not null default 'pending',
  lines jsonb not null default '[]',
  created_date text not null,
  created_at timestamptz default now()
);
create index if not exists quotes_business_id_idx on quotes(business_id);

-- Reminders used to be scoped to the single creating user; move them to the business so every
-- member (owner + partners) sees and gets pushed the same reminders.
alter table reminders add column if not exists business_id uuid references businesses(id);
update reminders r set business_id = b.id
from businesses b
where r.business_id is null and b.owner_user_id = r.owner_user_id;
create index if not exists reminders_business_id_idx on reminders(business_id);

create table if not exists tasks (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  owner_user_id uuid references users(id) not null,
  text text not null,
  done boolean not null default false,
  due_date text,
  staff_ids jsonb not null default '[]',
  created_at timestamptz default now()
);
create index if not exists tasks_business_id_idx on tasks(business_id);

alter table tasks add column if not exists due_date text;
alter table tasks add column if not exists staff_ids jsonb not null default '[]';
alter table tasks add column if not exists notified_5d boolean not null default false;
alter table tasks add column if not exists notified_1d boolean not null default false;

alter table jobs add column if not exists notified_5d boolean not null default false;
alter table jobs add column if not exists notified_1d boolean not null default false;

alter table expenses add column if not exists receipt_data_url text;

-- Worker/manager roles: business_members (and business_invites, carried at invite time) gain
-- money visibility + edit-rights flags for managers, plus a link to the staff roster row so a
-- worker/manager's own tasks/reminders/shifts can be found.
alter table business_members add column if not exists can_view_money boolean not null default false;
alter table business_members add column if not exists can_edit boolean not null default false;
alter table business_members add column if not exists staff_id uuid references staff(id);

alter table business_invites add column if not exists can_view_money boolean not null default false;
alter table business_invites add column if not exists can_edit boolean not null default false;
alter table business_invites add column if not exists staff_id uuid references staff(id);

create table if not exists shifts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  staff_id uuid references staff(id) not null,
  clock_in timestamptz not null,
  clock_out timestamptz,
  created_at timestamptz default now()
);
create index if not exists shifts_business_id_idx on shifts(business_id);
create index if not exists shifts_staff_id_idx on shifts(staff_id);
alter table shifts enable row level security;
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
