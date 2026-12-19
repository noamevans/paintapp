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

const ownerId = '10000000-0000-4000-8000-000000000001';
const businessId = '20000000-0000-4000-8000-000000000001';
const otherBusinessId = '20000000-0000-4000-8000-000000000002';
const otherOwnerId = '10000000-0000-4000-8000-000000000002';
const workerId = '10000000-0000-4000-8000-000000000003';
let workerStaffId;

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

beforeAll(async () => {
  if (!process.env.POSTGRES_URL) throw new Error('POSTGRES_URL must point to an isolated test database');
  await pool.query('delete from jobs where business_id = any($1::uuid[])', [[businessId, otherBusinessId]]);
  await pool.query('delete from expenses where business_id = any($1::uuid[])', [[businessId, otherBusinessId]]);
  await pool.query('delete from tasks where business_id = $1', [businessId]);
  await pool.query('delete from shifts where business_id = $1', [businessId]);
  await pool.query('delete from business_members where business_id = any($1::uuid[])', [[businessId, otherBusinessId]]);
  await pool.query('delete from staff where business_id = $1', [businessId]);
  await pool.query('delete from businesses where id = any($1::uuid[])', [[businessId, otherBusinessId]]);
  await pool.query('delete from users where id = any($1::uuid[])', [[ownerId, otherOwnerId, workerId]]);
  await pool.query(
    `insert into users (id, google_sub, email, name) values
      ($1, 'test-owner-sub', 'owner@example.test', 'Test Owner'),
      ($2, 'test-other-sub', 'other@example.test', 'Other Owner'),
      ($3, 'test-worker-sub', 'worker@example.test', 'Test Worker')`,
    [ownerId, otherOwnerId, workerId]
  );
  await pool.query(
    `insert into businesses (id, owner_user_id, name) values
      ($1, $2, 'Test Business'), ($3, $4, 'Other Business')`,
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
     values ($1, $2, 'Assigned task', $3::jsonb), ($1, $2, 'Unassigned task', '[]'::jsonb)`,
    [businessId, ownerId, JSON.stringify([workerStaffId])]
  );
});

afterAll(async () => {
  await pool.query('delete from jobs where business_id = any($1::uuid[])', [[businessId, otherBusinessId]]);
  await pool.query('delete from expenses where business_id = any($1::uuid[])', [[businessId, otherBusinessId]]);
  await pool.query('delete from tasks where business_id = $1', [businessId]);
  await pool.query('delete from shifts where business_id = $1', [businessId]);
  await pool.query('delete from business_members where business_id = any($1::uuid[])', [[businessId, otherBusinessId]]);
  await pool.query('delete from staff where business_id = $1', [businessId]);
  await pool.query('delete from businesses where id = any($1::uuid[])', [[businessId, otherBusinessId]]);
  await pool.query('delete from users where id = any($1::uuid[])', [[ownerId, otherOwnerId, workerId]]);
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
});
