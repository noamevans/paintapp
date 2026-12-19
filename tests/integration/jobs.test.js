const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

process.env.SESSION_SECRET ||= 'integration-test-session-secret';
const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
const handler = require('../../api/jobs');
const expensesHandler = require('../../api/expenses');
const staffHandler = require('../../api/staff');
const quotesHandler = require('../../api/quotes');
const invitesHandler = require('../../api/invites');
const tasksHandler = require('../../api/tasks');
const remindersHandler = require('../../api/reminders');

const ownerId = '10000000-0000-4000-8000-000000000001';
const businessId = '20000000-0000-4000-8000-000000000001';
const otherBusinessId = '20000000-0000-4000-8000-000000000002';
const otherOwnerId = '10000000-0000-4000-8000-000000000002';
const workerId = '10000000-0000-4000-8000-000000000003';
const otherJobId = '20000000-0000-4000-8000-000000000003';
let workerStaffId;
let otherStaffId;

function invokeWith(endpoint, { userId = ownerId, method = 'GET', body, query = {}, anonymous = false } = {}) {
  const token = anonymous ? null : jwt.sign({ userId }, process.env.SESSION_SECRET);
  const req = {
    method,
    body,
    query,
    headers: token ? { cookie: `session=${token}` } : {}
  };
  const response = {
    headers: {},
    statusCode: 200,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; }
  };
  return endpoint(req, response).then(() => response);
}

const invokeJobs = options => invokeWith(handler, options);
const invokeExpenses = options => invokeWith(expensesHandler, options);
const invokeStaff = options => invokeWith(staffHandler, options);
const invokeQuotes = options => invokeWith(quotesHandler, options);
const invokeInvites = options => invokeWith(invitesHandler, options);
const invokeTasks = options => invokeWith(tasksHandler, options);
const invokeReminders = options => invokeWith(remindersHandler, options);

async function cleanTenantFixtures() {
  const businessIds = [businessId, otherBusinessId];
  await pool.query(
    `delete from tickets where order_id in (select id from ticket_orders where business_id = any($1::uuid[]))
       or ticket_category_id in (select id from ticket_categories where business_id = any($1::uuid[]))`,
    [businessIds]
  );
  for (const table of ['ticket_orders', 'ticket_categories', 'ticket_guests', 'coupons', 'event_artists']) {
    await pool.query(`delete from ${table} where business_id = any($1::uuid[])`, [businessIds]);
  }
  await pool.query('delete from reminders where business_id = any($1::uuid[])', [businessIds]);
  await pool.query('delete from tasks where business_id = any($1::uuid[])', [businessIds]);
  await pool.query('delete from shifts where business_id = any($1::uuid[])', [businessIds]);
  await pool.query('delete from expenses where business_id = any($1::uuid[])', [businessIds]);
  await pool.query('delete from quotes where business_id = any($1::uuid[])', [businessIds]);
  await pool.query('delete from jobs where business_id = any($1::uuid[])', [businessIds]);
  await pool.query('delete from business_members where business_id = any($1::uuid[])', [businessIds]);
  await pool.query('delete from staff where business_id = any($1::uuid[])', [businessIds]);
  await pool.query('delete from businesses where id = any($1::uuid[])', [businessIds]);
  await pool.query('delete from users where id = any($1::uuid[])', [[ownerId, otherOwnerId, workerId]]);
}

beforeAll(async () => {
  if (!process.env.POSTGRES_URL) throw new Error('POSTGRES_URL must point to an isolated test database');
  await cleanTenantFixtures();
  await pool.query(
    `insert into users (id, google_sub, email, name) values
      ($1, 'test-owner-sub', 'owner@example.test', 'Test Owner'),
      ($2, 'test-other-sub', 'other@example.test', 'Other Owner'),
      ($3, 'test-worker-sub', 'worker@example.test', 'Test Worker')`,
    [ownerId, otherOwnerId, workerId]
  );
  await pool.query(
    `insert into businesses (id, owner_user_id, name, business_type) values
      ($1, $2, 'Test Business', 'service'), ($3, $4, 'Other Business', 'event_production')`,
    [businessId, ownerId, otherBusinessId, otherOwnerId]
  );
  await pool.query(
    `insert into business_members (business_id, user_id, role) values
      ($1, $2, 'owner'), ($3, $4, 'owner')`,
    [businessId, ownerId, otherBusinessId, otherOwnerId]
  );
  const staff = await pool.query(
    'insert into staff (business_id, name) values ($1, $2) returning id',
    [businessId, 'Assigned Worker']
  );
  workerStaffId = staff.rows[0].id;
  await pool.query(
    'insert into business_members (business_id, user_id, role, staff_id) values ($1, $2, $3, $4)',
    [businessId, workerId, 'worker', workerStaffId]
  );
  await pool.query(
    `insert into jobs (business_id, title, price) values ($1, 'Private price job', 9876)`,
    [businessId]
  );
  await pool.query(
    `insert into tasks (business_id, owner_user_id, text, staff_ids)
     values ($1, $2, 'Assigned task', $3::jsonb), ($1, $2, 'Unassigned task', '[]'::jsonb),
       ($4, $5, 'Other business task', '[]'::jsonb)`,
    [businessId, ownerId, JSON.stringify([workerStaffId]), otherBusinessId, otherOwnerId]
  );
  const otherStaff = await pool.query(
    'insert into staff (business_id, name) values ($1, $2) returning id',
    [otherBusinessId, 'Other Business Staff']
  );
  otherStaffId = otherStaff.rows[0].id;
  await pool.query(
    `insert into jobs (id, business_id, title, price) values ($1, $2, 'Other business job', 12345)`,
    [otherJobId, otherBusinessId]
  );
  await pool.query(
    'insert into expenses (business_id, description, amount, date) values ($1, $2, $3, $4)',
    [otherBusinessId, 'Other business expense', 999, '2026-01-11']
  );
  await pool.query(
    `insert into quotes (business_id, title, lines, created_date)
     values ($1, 'Other business quote', '[]'::jsonb, '2026-01-11')`,
    [otherBusinessId]
  );
  await pool.query(
    'insert into shifts (business_id, staff_id, clock_in) values ($1, $2, now())',
    [otherBusinessId, otherStaffId]
  );
  await pool.query(
    'insert into reminders (business_id, owner_user_id, text, datetime) values ($1, $2, $3, $4)',
    [otherBusinessId, otherOwnerId, 'Other business reminder', '2026-01-11T12:00']
  );
  const category = await pool.query(
    `insert into ticket_categories (business_id, job_id, name, price_cents, quantity)
     values ($1, $2, 'Other business round', 500, 2) returning id`,
    [otherBusinessId, otherJobId]
  );
  const order = await pool.query(
    `insert into ticket_orders (business_id, job_id, ticket_category_id, quantity, status, buyer_name, buyer_gender)
     values ($1, $2, $3, 1, 'confirmed', 'Other Buyer', 'female') returning id`,
    [otherBusinessId, otherJobId, category.rows[0].id]
  );
  await pool.query(
    'insert into tickets (order_id, ticket_category_id, code) values ($1, $2, $3)',
    [order.rows[0].id, category.rows[0].id, 'OTHER-BUSINESS-TICKET']
  );
  await pool.query(
    'insert into coupons (business_id, job_id, code, discount_type, discount_value) values ($1, $2, $3, $4, $5)',
    [otherBusinessId, otherJobId, 'OTHER10', 'percentage', 10]
  );
  await pool.query(
    'insert into ticket_guests (business_id, job_id, name) values ($1, $2, $3)',
    [otherBusinessId, otherJobId, 'Other Business Guest']
  );
});

afterAll(async () => {
  await cleanTenantFixtures();
  await pool.end();
});

describe('jobs API with Postgres', () => {
  it('creates and reads jobs scoped to the signed-in business', async () => {
    const created = await invokeJobs({ method: 'POST', body: { title: 'Integration project', price: 1250 } });
    expect(created.statusCode).toBe(200);
    expect(created.body.job.title).toBe('Integration project');

    const listed = await invokeJobs();
    expect(listed.statusCode).toBe(200);
    expect(listed.body.jobs.map(job => job.title)).toContain('Integration project');

    const isolated = await invokeJobs({ userId: otherOwnerId });
    expect(isolated.body.jobs.map(job => job.title)).not.toContain('Integration project');
  });

  it('rejects anonymous and invalid writes', async () => {
    const anonymous = await invokeJobs({ anonymous: true });
    expect(anonymous.statusCode).toBe(401);

    const invalid = await invokeJobs({ method: 'POST', body: { title: ' ' } });
    expect(invalid.statusCode).toBe(400);
  });

  it('creates expenses and keeps financial records scoped to their business', async () => {
    const created = await invokeExpenses({
      method: 'POST',
      body: { description: 'Test materials', amount: 42.5, date: '2026-01-10', category: 'materials' }
    });
    expect(created.statusCode).toBe(200);
    expect(created.body.expense.amount).toBe(42.5);

    const listed = await invokeExpenses();
    expect(listed.statusCode).toBe(200);
    expect(listed.body.expenses.map(expense => expense.description)).toContain('Test materials');

    const isolated = await invokeExpenses({ userId: otherOwnerId });
    expect(isolated.body.expenses.map(expense => expense.description)).not.toContain('Test materials');
  });

  it('enforces worker restrictions and scopes assigned work', async () => {
    const jobs = await invokeJobs({ userId: workerId });
    expect(jobs.statusCode).toBe(200);
    expect(jobs.body.jobs.find(job => job.title === 'Private price job').price).toBeNull();

    const forbidden = await Promise.all([
      invokeJobs({ userId: workerId, method: 'POST', body: { title: 'Forbidden job' } }),
      invokeExpenses({ userId: workerId }),
      invokeQuotes({ userId: workerId }),
      invokeStaff({ userId: workerId, method: 'POST', body: { name: 'Forbidden staff' } }),
      invokeInvites({ userId: workerId, method: 'POST', body: { role: 'partner' } }),
      invokeStaff({ userId: workerId, query: { resource: 'orders', jobId: '20000000-0000-4000-8000-000000000001' } }),
      invokeStaff({ userId: workerId, query: { resource: 'coupons', jobId: '20000000-0000-4000-8000-000000000001' } }),
      invokeStaff({ userId: workerId, query: { resource: 'categories', jobId: '20000000-0000-4000-8000-000000000001' } }),
      invokeStaff({ userId: workerId, query: { resource: 'tickets', jobId: '20000000-0000-4000-8000-000000000001' } }),
      invokeStaff({ userId: workerId, query: { resource: 'summary', jobId: '20000000-0000-4000-8000-000000000001' } })
    ]);
    expect(forbidden.map(result => result.statusCode)).toEqual([403, 403, 403, 403, 403, 403, 403, 403, 403, 403]);

    const visibleStaff = await invokeStaff({ userId: workerId });
    expect(visibleStaff.statusCode).toBe(200);
    expect(visibleStaff.body.staff.map(person => person.id)).toContain(workerStaffId);

    const tasks = await invokeTasks({ userId: workerId });
    expect(tasks.statusCode).toBe(200);
    expect(tasks.body.tasks.map(task => task.text)).toEqual(['Assigned task']);
  });

  it('isolates reads across all seeded business resources', async () => {
    const [jobs, expenses, quotes, staff, tasks, shifts, reminders] = await Promise.all([
      invokeJobs(),
      invokeExpenses(),
      invokeQuotes(),
      invokeStaff(),
      invokeTasks(),
      invokeStaff({ query: { resource: 'shifts' } }),
      invokeReminders()
    ]);
    expect(jobs.body.jobs.map(row => row.title)).not.toContain('Other business job');
    expect(expenses.body.expenses.map(row => row.description)).not.toContain('Other business expense');
    expect(quotes.body.quotes.map(row => row.title)).not.toContain('Other business quote');
    expect(staff.body.staff.map(row => row.name)).not.toContain('Other Business Staff');
    expect(tasks.body.tasks.map(row => row.text)).not.toContain('Other business task');
    expect(shifts.body.shifts).toHaveLength(0);
    expect(reminders.body.reminders.map(row => row.text)).not.toContain('Other business reminder');

    const [categories, orders, tickets, guests, coupons, artists, summary] = await Promise.all([
      invokeStaff({ query: { resource: 'categories', jobId: otherJobId } }),
      invokeStaff({ query: { resource: 'orders', jobId: otherJobId } }),
      invokeStaff({ query: { resource: 'tickets', jobId: otherJobId } }),
      invokeStaff({ query: { resource: 'guests', jobId: otherJobId } }),
      invokeStaff({ query: { resource: 'coupons', jobId: otherJobId } }),
      invokeStaff({ query: { resource: 'artists', jobId: otherJobId } }),
      invokeStaff({ query: { resource: 'summary', jobId: otherJobId } })
    ]);
    expect(categories.body.categories).toEqual([]);
    expect(orders.body.orders).toEqual([]);
    expect(tickets.body.tickets).toEqual([]);
    expect(guests.body.guests).toEqual([]);
    expect(coupons.body.coupons).toEqual([]);
    expect(artists.body.artists).toEqual([]);
    expect(summary.body.summary).toMatchObject({
      grossRevenue: 0,
      ticketsSold: 0,
      pendingCount: 0
    });
  });
});
