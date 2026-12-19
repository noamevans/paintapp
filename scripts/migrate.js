// One-off schema setup. Run with: node scripts/migrate.js
// Uses POSTGRES_URL_NON_POOLING since DDL should run on a direct connection, not the pgbouncer pool.
const { Client } = require('pg');
const { pgConnectionConfig } = require('../api/_lib/pg-ssl');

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

-- Multi-industry support: a business now has a type ('service' or 'event_production') that
-- drives terminology/navigation, and a billing model ('subscription' or 'commission') plus a
-- configurable platform fee for future payment processing. Enum-like values are validated at
-- the API layer, matching how role/status columns are already handled elsewhere in this schema.
alter table businesses add column if not exists business_type text not null default 'service';
alter table businesses add column if not exists billing_model text not null default 'subscription';
alter table businesses add column if not exists platform_fee_bps integer not null default 0;

-- An owner may now run more than one business (e.g. a painting business and an event-
-- production business side by side). The old unique index capped one business per owner;
-- replace it with a plain index since business_members already supports many-to-many.
drop index if exists businesses_owner_user_id_idx;
create index if not exists businesses_owner_user_id_idx on businesses(owner_user_id);

-- Event production reuses jobs as "events" so tasks/reminders/expenses/staff assignment stay
-- shared between business types instead of duplicating that infrastructure.
alter table jobs add column if not exists cover_image_data_url text;
alter table jobs add column if not exists event_datetime_end text;

-- Optional link from an expense to the job/event it belongs to (event expenses); nullable so
-- existing general business expenses are unaffected.
alter table expenses add column if not exists job_id uuid references jobs(id);
create index if not exists expenses_job_id_idx on expenses(job_id);

-- Ticketing (event-production businesses only). A ticket category belongs to one job/event;
-- orders group one or more tickets bought together; each ticket carries its own unique QR
-- code and check-in state. Guest-list entries are comps that bypass ticket purchase entirely.
create table if not exists ticket_categories (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  job_id uuid references jobs(id) not null,
  name text not null,
  price_cents integer not null default 0,
  quantity integer not null default 0,
  sales_start text,
  sales_end text,
  created_at timestamptz default now()
);
create index if not exists ticket_categories_business_id_idx on ticket_categories(business_id);
create index if not exists ticket_categories_job_id_idx on ticket_categories(job_id);

create table if not exists ticket_orders (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  job_id uuid references jobs(id) not null,
  buyer_name text,
  buyer_email text,
  buyer_phone text,
  status text not null default 'pending',
  gross_amount_cents integer not null default 0,
  platform_fee_cents integer not null default 0,
  created_at timestamptz default now()
);
create index if not exists ticket_orders_business_id_idx on ticket_orders(business_id);
create index if not exists ticket_orders_job_id_idx on ticket_orders(job_id);

create table if not exists tickets (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references ticket_orders(id) not null,
  ticket_category_id uuid references ticket_categories(id) not null,
  code text unique not null,
  checked_in_at timestamptz,
  checked_in_by uuid references users(id),
  created_at timestamptz default now()
);
create index if not exists tickets_order_id_idx on tickets(order_id);
create index if not exists tickets_ticket_category_id_idx on tickets(ticket_category_id);

create table if not exists ticket_guests (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  job_id uuid references jobs(id) not null,
  name text not null,
  note text,
  checked_in_at timestamptz,
  checked_in_by uuid references users(id),
  created_at timestamptz default now()
);
create index if not exists ticket_guests_business_id_idx on ticket_guests(business_id);
create index if not exists ticket_guests_job_id_idx on ticket_guests(job_id);

-- Orders now go through a pending -> approved/denied review step (the producer vets each
-- registrant's photo/age/gender before letting them in), so the order needs to carry its
-- intended round + quantity up front; the actual ticket rows (with QR codes) are only created
-- once an order is approved, not at submission time.
alter table ticket_orders add column if not exists ticket_category_id uuid references ticket_categories(id);
alter table ticket_orders add column if not exists quantity integer not null default 1;
alter table ticket_orders add column if not exists buyer_age integer;
alter table ticket_orders add column if not exists buyer_gender text;
alter table ticket_orders add column if not exists buyer_photo_data_url text;
create index if not exists ticket_orders_ticket_category_id_idx on ticket_orders(ticket_category_id);

-- Discount codes, applied at registration time to reduce an order's gross amount.
create table if not exists coupons (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  job_id uuid references jobs(id) not null,
  code text not null,
  discount_type text not null default 'percentage',
  discount_value integer not null default 0,
  active boolean not null default true,
  created_at timestamptz default now(),
  unique (job_id, code)
);
create index if not exists coupons_business_id_idx on coupons(business_id);
create index if not exists coupons_job_id_idx on coupons(job_id);

-- Instagram handle/link captured alongside a buyer's other contact details; which coupon code
-- (if any) was actually applied, kept on the order for display since coupons are mutable/
-- deletable afterwards; and which staff member took the order (for a per-staff sales breakdown).
alter table ticket_orders add column if not exists buyer_instagram text;
alter table ticket_orders add column if not exists coupon_code text;
alter table ticket_orders add column if not exists sold_by_staff_id uuid references staff(id);

-- Artists lineup for an event: round profile photo, name, and an ordered list of links
-- (socials/music/etc), shown on the event's public page and managed like quote lines.
create table if not exists event_artists (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  job_id uuid references jobs(id) not null,
  name text not null,
  photo_data_url text,
  links jsonb not null default '[]',
  sort_order integer not null default 0,
  created_at timestamptz default now()
);
create index if not exists event_artists_business_id_idx on event_artists(business_id);
create index if not exists event_artists_job_id_idx on event_artists(job_id);

-- When during the event an artist performs, shown alongside their name/links.
alter table event_artists add column if not exists start_time text;

-- Super-admin dashboard (admin.html): a small, manually-granted flag independent of any
-- business role, unlocking the platform-wide view for the founder + a few trusted people.
alter table users add column if not exists is_super_admin boolean not null default false;

-- Touched by /api/me on every load, so the admin dashboard can show "active now" without a
-- separate request-metrics store — the request/latency/error telemetry already goes to
-- Grafana via api/_lib/telemetry.js; this is just a business-facing "who's around" signal.
alter table users add column if not exists last_seen_at timestamptz;
create index if not exists users_last_seen_at_idx on users(last_seen_at);

-- Findings written by the daily privacy audit (api/cron/send-reminders.mjs). A finding with
-- the same (category, title) is touched/re-detected rather than duplicated, and auto-resolves
-- once the underlying condition clears.
create table if not exists admin_audit_findings (
  id uuid primary key default gen_random_uuid(),
  category text not null,
  severity text not null default 'warning',
  title text not null,
  detail text,
  first_detected_at timestamptz default now(),
  last_detected_at timestamptz default now(),
  resolved_at timestamptz,
  unique (category, title)
);
create index if not exists admin_audit_findings_open_idx on admin_audit_findings(category) where resolved_at is null;

-- Product planning board shown on the admin dashboard.
create table if not exists admin_product_ideas (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text,
  status text not null default 'idea',
  priority text not null default 'medium',
  created_by uuid references users(id),
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);
create index if not exists admin_product_ideas_status_idx on admin_product_ideas(status);

-- Business trends for Grafana (monitoring/dashboards/business.json). Grafana connects as
-- grafana_metrics, which can read ONLY these aggregate views: daily counts and sums, no
-- personal columns. Views run with their owner's rights, so the role never gets table
-- access. Add new business metrics as aggregate views here. The role's password is set by
-- hand in Supabase (alter role grafana_metrics password '...') and lives only there and in
-- the Grafana datasource, never in this repo. Days are Israel-time midnights.
create schema if not exists metrics;

do $$ begin
  if not exists (select from pg_roles where rolname = 'grafana_metrics') then
    create role grafana_metrics login;
  end if;
end $$;
alter role grafana_metrics set statement_timeout = '10s';
alter role grafana_metrics set search_path = metrics;

create or replace view metrics.daily_signups as
  select date_trunc('day', created_at at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem' as day,
         count(*)::int as users
  from users group by 1;

create or replace view metrics.daily_businesses as
  select date_trunc('day', created_at at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem' as day,
         business_type, billing_model, count(*)::int as businesses
  from businesses group by 1, 2, 3;

create or replace view metrics.daily_jobs as
  select date_trunc('day', created_at at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem' as day,
         count(*)::int as jobs
  from jobs group by 1;

create or replace view metrics.daily_quotes as
  select date_trunc('day', created_at at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem' as day,
         count(*)::int as quotes
  from quotes group by 1;

create or replace view metrics.daily_ticket_orders as
  select date_trunc('day', created_at at time zone 'Asia/Jerusalem') at time zone 'Asia/Jerusalem' as day,
         status, count(*)::int as orders, coalesce(sum(gross_amount_cents), 0)::bigint as gross_cents
  from ticket_orders group by 1, 2;

create or replace view metrics.totals as
  select (select count(*) from users)::int as users,
         (select count(*) from users where last_seen_at > now() - interval '7 days')::int as active_7d,
         (select count(*) from businesses)::int as businesses,
         (select count(*) from jobs)::int as jobs,
         (select count(*) from ticket_orders where status = 'confirmed')::int as confirmed_orders;

grant usage on schema metrics to grafana_metrics;
grant select on all tables in schema metrics to grafana_metrics;

-- Server-side sessions (api/_lib/session.js). The cookie holds a random token; only its
-- SHA-256 is stored, so a database leak doesn't hand out live sessions. A session ends when
-- it's revoked (logout, "sign out everywhere"), idle past expires_at (sliding), or past the
-- absolute limit counted from created_at. business_id is the active business, a hint that
-- every request re-checks against business_members.
create table if not exists sessions (
  id uuid primary key default gen_random_uuid(),
  token_hash text unique not null,
  user_id uuid references users(id) on delete cascade not null,
  business_id uuid references businesses(id) on delete set null,
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  revoked_at timestamptz
);
create index if not exists sessions_user_id_idx on sessions(user_id);

-- Invites expire, and an owner/partner can cancel one before it's used. Unused invites
-- created before expiry existed get 7 days from their creation, like new ones.
alter table business_invites add column if not exists expires_at timestamptz;
update business_invites set expires_at = coalesce(created_at, now()) + interval '7 days'
  where expires_at is null;
alter table business_invites alter column expires_at set default now() + interval '7 days';
alter table business_invites alter column expires_at set not null;
alter table business_invites add column if not exists revoked_at timestamptz;
`;

async function main() {
  const raw = process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL;
  if (!raw) {
    console.error('Missing POSTGRES_URL_NON_POOLING / POSTGRES_URL in environment.');
    process.exit(1);
  }
  const client = new Client(pgConnectionConfig(raw));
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
