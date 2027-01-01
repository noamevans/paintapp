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
-- The small line under a name on a flyer: a label, a crew, the kind of set.
alter table event_artists add column if not exists note text not null default '';

-- Dated log of comments and files on a project, so the team can follow its progress. Each row
-- is a comment, a file, or both. Goes away with its project. RLS with no policies keeps it out
-- of Supabase's public API; the app connects as the table owner and is unaffected.
create table if not exists job_updates (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) not null,
  job_id uuid references jobs(id) on delete cascade not null,
  author_user_id uuid references users(id) on delete set null,
  body text not null default '',
  file_name text,
  file_type text,
  file_size integer,
  file_data_url text,
  created_at timestamptz not null default now()
);
create index if not exists job_updates_job_id_idx on job_updates(job_id, created_at desc);
create index if not exists job_updates_business_id_idx on job_updates(business_id);
alter table job_updates enable row level security;
-- A small copy of each photo (about 10KB), so the gallery doesn't have to load the full ones.
alter table job_updates add column if not exists thumb_data_url text;
-- Files that show prices (approved quotes) are only for members who may see money.
alter table job_updates add column if not exists has_prices boolean not null default false;

-- An event's public page (/e/<slug>), where tickets are ordered. The event's own facts (title, date,
-- place, artists, rounds) stay in jobs, event_artists and ticket_categories; this holds only what
-- belongs to the page. Nobody outside the business sees it until it's published.
create table if not exists event_pages (
  job_id uuid primary key references jobs(id) on delete cascade,
  business_id uuid references businesses(id) not null,
  slug text not null unique,
  published boolean not null default false,
  producer_name text not null default '',
  logo_data_url text,
  flyer_data_url text,
  design jsonb not null default '{}',
  details jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists event_pages_business_id_idx on event_pages(business_id);
alter table event_pages enable row level security;

-- Orders made on that page. The key is the buyer's private link to their ticket. The ID number is
-- encrypted (api/_lib/buyer-data.js) and removed 30 days after the event, with its fingerprint,
-- which stops one person from ordering twice. The source fingerprint slows down a flood of orders.
alter table ticket_orders add column if not exists access_key text;
alter table ticket_orders add column if not exists buyer_id_encrypted text;
alter table ticket_orders add column if not exists buyer_id_fingerprint text;
alter table ticket_orders add column if not exists buyer_birth_date date; -- forgotten together with the ID number
alter table ticket_orders add column if not exists source_fingerprint text;
create unique index if not exists ticket_orders_access_key_idx on ticket_orders(access_key);
create index if not exists ticket_orders_source_idx on ticket_orders(source_fingerprint, created_at);

-- More links to an event's page, by name or by staff member, to know where buyers came from (api/_lib/event-links.js).
create table if not exists event_links (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  job_id uuid not null references jobs(id) on delete cascade,
  code text not null,
  name text not null default '',
  staff_id uuid references staff(id) on delete set null,
  visits integer not null default 0,
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  unique (job_id, code)
);
create index if not exists event_links_business_id_idx on event_links(business_id);
-- One link for each person in an event.
create unique index if not exists event_links_one_each_idx on event_links(job_id, staff_id) where deleted_at is null;
alter table event_links enable row level security;
alter table ticket_orders add column if not exists link_id uuid references event_links(id) on delete set null;
create index if not exists ticket_orders_link_id_idx on ticket_orders(link_id);

-- One row per flyer read by the AI service, which costs money: caps how many a business can do a day.
create table if not exists flyer_reads (
  business_id uuid references businesses(id) on delete cascade not null,
  created_at timestamptz not null default now()
);
create index if not exists flyer_reads_idx on flyer_reads(business_id, created_at);
alter table flyer_reads enable row level security;

-- Every request to the Claude API with its size and price (api/_lib/ai-usage.js). Never what was asked or answered.
-- cost_micros: millionths of a US dollar. limits: what the API said about its rate limits in that answer.
create table if not exists ai_calls (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  use text not null,
  business_id uuid references businesses(id) on delete set null,
  model text not null,
  status text not null,
  http_status integer,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_micros bigint not null default 0,
  limits jsonb,
  duration_ms integer not null default 0
);
create index if not exists ai_calls_created_idx on ai_calls(created_at);
alter table ai_calls enable row level security;

-- Single settings of the whole platform, such as the monthly budget for the Claude API.
create table if not exists app_settings (
  key text primary key,
  value jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
alter table app_settings enable row level security;

-- Page templates that the app made (api/_lib/templates.js). Without a rating they wait for the admin; in_library ones are offered to producers.
create table if not exists page_templates (
  id uuid primary key default gen_random_uuid(),
  template jsonb not null,
  made_by text not null default 'mix',
  rating smallint check (rating between 1 and 5),
  parts jsonb not null default '{}',
  note text not null default '',
  in_library boolean not null default false,
  created_at timestamptz not null default now(),
  rated_at timestamptz
);
create index if not exists page_templates_waiting_idx on page_templates(created_at) where rating is null;
alter table page_templates enable row level security;
-- part_notes: what the admin wrote about single parts, by part. fixed: a corrected version was already made from those notes.
-- A deleted template stays here unseen, so that nothing like it is made again.
alter table page_templates add column if not exists part_notes jsonb not null default '{}';
alter table page_templates add column if not exists fixed boolean not null default false;
alter table page_templates add column if not exists deleted_at timestamptz;
-- Claude looks at pictures of a new template before it's graded (api/_lib/template-camera.js). looked: how many times. look: what it said.
alter table page_templates add column if not exists looked smallint not null default 0;
alter table page_templates add column if not exists look jsonb;
-- Which of two templates the admin liked more. choice: a, b, both or none. parts: what decided it.
create table if not exists template_duels (
  id uuid primary key default gen_random_uuid(),
  a uuid not null references page_templates(id) on delete cascade,
  b uuid not null references page_templates(id) on delete cascade,
  choice text not null check (choice in ('a', 'b', 'both', 'none')),
  parts jsonb not null default '[]',
  created_at timestamptz not null default now(),
  check (a <> b)
);
create index if not exists template_duels_a_idx on template_duels(a);
create index if not exists template_duels_b_idx on template_duels(b);
alter table template_duels enable row level security;
-- The admin's own reference pictures, which new templates are compared with. style: the art direction it belongs to, or none.
create table if not exists template_references (
  id uuid primary key default gen_random_uuid(),
  image text not null,
  thumb text not null,
  style text,
  created_at timestamptz not null default now()
);
alter table template_references enable row level security;
-- New templates are offered to producers right away. Those that already waited join them, once: when the default is changed.
do $$ begin
  if (select column_default from information_schema.columns where table_schema = current_schema() and table_name = 'page_templates' and column_name = 'in_library') = 'false' then
    alter table page_templates alter column in_library set default true;
    update page_templates set in_library = true where rating is null;
  end if;
end $$;

-- Customer messaging (api/_lib/messaging). Off for every business until switched on by hand:
--   update businesses set messaging_enabled = true where id = '...';
-- No table names a platform: provider ids are generic, and only api/_lib/messaging/adapters
-- knows what they mean. Foreign keys pair business_id with the id, so the database itself
-- refuses a row that points at another business. RLS with no policies keeps the tables out of
-- Supabase's public API, as with job_updates.
alter table businesses add column if not exists messaging_enabled boolean not null default false;

-- A connected number or page. It belongs to one business only.
create table if not exists channel_accounts (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) on delete cascade not null,
  provider text not null,
  external_id text not null,
  display_name text not null default '',
  status text not null default 'active' check (status in ('active', 'paused')),
  created_at timestamptz not null default now(),
  unique (provider, external_id),
  unique (business_id, id)
);

create table if not exists customers (
  id uuid primary key default gen_random_uuid(),
  business_id uuid references businesses(id) on delete cascade not null,
  name text not null default '',
  phone text,
  email text,
  created_at timestamptz not null default now(),
  unique (business_id, id)
);

-- Every id a customer is known by on an account. One person can have several (a phone number
-- and a WhatsApp user id), and either can go missing from a webhook.
create table if not exists customer_identities (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  business_id uuid not null,
  channel_account_id uuid not null,
  customer_id uuid not null,
  kind text not null,
  value text not null,
  created_at timestamptz not null default now(),
  unique (channel_account_id, kind, value),
  foreign key (business_id, channel_account_id) references channel_accounts(business_id, id) on delete cascade,
  foreign key (business_id, customer_id) references customers(business_id, id) on delete cascade
);
create index if not exists customer_identities_customer_idx on customer_identities(customer_id);

create table if not exists conversations (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  customer_id uuid not null,
  channel_account_id uuid not null,
  status text not null default 'open' check (status in ('open', 'closed')),
  last_message_at timestamptz not null default now(),
  -- Until when the platform allows a free-form reply; null when it sets no limit.
  reply_window_ends_at timestamptz,
  created_at timestamptz not null default now(),
  unique (business_id, id),
  foreign key (business_id, customer_id) references customers(business_id, id) on delete cascade,
  foreign key (business_id, channel_account_id) references channel_accounts(business_id, id) on delete cascade
);
create unique index if not exists conversations_one_open_idx
  on conversations(customer_id, channel_account_id) where status = 'open';
create index if not exists conversations_inbox_idx on conversations(business_id, last_message_at desc, id desc);

-- Who is looking after it. The version changes with the assignee and the status only, so two
-- people changing them together can't silently overwrite each other.
alter table conversations add column if not exists assignee_user_id uuid references users(id) on delete set null;
alter table conversations add column if not exists version integer not null default 1;

-- Internal notes live apart from messages, so nothing that sends messages can reach one.
create table if not exists conversation_notes (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  conversation_id uuid not null,
  author_user_id uuid references users(id) on delete set null,
  client_id uuid not null,
  body text not null,
  created_at timestamptz not null default now(),
  unique (business_id, client_id),
  foreign key (business_id, conversation_id) references conversations(business_id, id) on delete cascade
);
create index if not exists conversation_notes_idx on conversation_notes(conversation_id, created_at);

-- What happened to a conversation: assigned (assignee null means released), closed, reopened.
create table if not exists conversation_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  conversation_id uuid not null,
  actor_user_id uuid references users(id) on delete set null,
  kind text not null check (kind in ('assigned', 'closed', 'reopened')),
  assignee_user_id uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (business_id, conversation_id) references conversations(business_id, id) on delete cascade
);
create index if not exists conversation_events_idx on conversation_events(conversation_id, created_at);

-- Outgoing rows are also the send queue. 'unconfirmed' means it may have reached the customer,
-- so only a person can send it again.
create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  business_id uuid not null,
  conversation_id uuid not null,
  channel_account_id uuid not null,
  direction text not null check (direction in ('in', 'out')),
  author_user_id uuid references users(id) on delete set null,
  client_id uuid,
  type text not null default 'text',
  body text not null default '',
  status text not null check (status in ('received', 'queued', 'sending', 'unconfirmed', 'sent', 'delivered', 'read', 'failed')),
  provider_message_id text,
  error_code text,
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  occurred_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  unique (channel_account_id, provider_message_id),
  unique (business_id, client_id),
  foreign key (business_id, conversation_id) references conversations(business_id, id) on delete cascade,
  foreign key (business_id, channel_account_id) references channel_accounts(business_id, id) on delete cascade
);
create index if not exists messages_conversation_idx on messages(conversation_id, occurred_at desc, seq desc);
create index if not exists messages_due_idx on messages(seq) where status in ('queued', 'sending');

-- Delivery updates, kept even when they arrive before we know the message's provider id.
create table if not exists message_status_events (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null,
  channel_account_id uuid not null,
  provider_message_id text not null,
  status text not null,
  error_code text,
  occurred_at timestamptz not null default now(),
  unique (channel_account_id, provider_message_id, status),
  foreign key (business_id, channel_account_id) references channel_accounts(business_id, id) on delete cascade
);

-- Every update exactly as the platform sent it, saved before anything is done with it. The
-- payload is text because jsonb refuses some characters that customers can send.
create table if not exists webhook_events (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  provider text not null,
  account_external_id text not null,
  event_key text not null,
  payload text not null,
  status text not null default 'pending' check (status in ('pending', 'done', 'ignored', 'failed')),
  attempts integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  error_code text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  unique (provider, account_external_id, event_key)
);
create index if not exists webhook_events_due_idx on webhook_events(seq) where status = 'pending';

alter table channel_accounts enable row level security;
alter table customers enable row level security;
alter table customer_identities enable row level security;
alter table conversations enable row level security;
alter table messages enable row level security;
alter table conversation_notes enable row level security;
alter table conversation_events enable row level security;
alter table message_status_events enable row level security;
alter table webhook_events enable row level security;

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
`;

async function main() {
  const raw = process.env.POSTGRES_URL_NON_POOLING || process.env.POSTGRES_URL;
  if (!raw) {
    console.error('Missing POSTGRES_URL_NON_POOLING / POSTGRES_URL in environment.');
    process.exit(1);
  }
  const connectionString = raw.replace('sslmode=require', 'sslmode=no-verify');
  const client = new Client({
    connectionString,
    ssl: process.env.POSTGRES_SSL === 'false' ? false : { rejectUnauthorized: false }
  });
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
