const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const { assertDisposableDatabase } = require('../support/test-database');

assertDisposableDatabase();
process.env.SESSION_SECRET ||= 'integration-test-session-secret';
const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
const handler = require('../../api/jobs');
const expensesHandler = require('../../api/expenses');
const staffHandler = require('../../api/staff');
const quotesHandler = require('../../api/quotes');
const invitesHandler = require('../../api/invites');
const tasksHandler = require('../../api/tasks');
const remindersHandler = require('../../api/reminders');
const businessHandler = require('../../api/business');

const ownerId = '10000000-0000-4000-8000-000000000001';
const businessId = '20000000-0000-4000-8000-000000000001';
const otherBusinessId = '20000000-0000-4000-8000-000000000002';
const otherOwnerId = '10000000-0000-4000-8000-000000000002';
const workerId = '10000000-0000-4000-8000-000000000003';
const adminId = '10000000-0000-4000-8000-000000000004';
const otherJobId = '20000000-0000-4000-8000-000000000003';
let workerStaffId;
let otherStaffId;
let privateJobId;
const other = {};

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
const invokeBusiness = options => invokeWith(businessHandler, options);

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
  await pool.query('delete from users where id = any($1::uuid[])', [[ownerId, otherOwnerId, workerId, adminId]]);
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
  const privateJob = await pool.query(
    `insert into jobs (business_id, title, price) values ($1, 'Private price job', 9876) returning id`,
    [businessId]
  );
  privateJobId = privateJob.rows[0].id;
  await pool.query(
    `insert into tasks (business_id, owner_user_id, text, staff_ids)
     values ($1, $2, 'Assigned task', $3::jsonb), ($1, $2, 'Unassigned task', '[]'::jsonb)`,
    [businessId, ownerId, JSON.stringify([workerStaffId])]
  );
  other.taskId = (await pool.query(
    `insert into tasks (business_id, owner_user_id, text, staff_ids)
     values ($1, $2, 'Other business task', '[]'::jsonb) returning id`,
    [otherBusinessId, otherOwnerId]
  )).rows[0].id;
  const otherStaff = await pool.query(
    'insert into staff (business_id, name) values ($1, $2) returning id',
    [otherBusinessId, 'Other Business Staff']
  );
  otherStaffId = otherStaff.rows[0].id;
  await pool.query(
    `insert into jobs (id, business_id, title, price) values ($1, $2, 'Other business job', 12345)`,
    [otherJobId, otherBusinessId]
  );
  other.expenseId = (await pool.query(
    'insert into expenses (business_id, description, amount, date) values ($1, $2, $3, $4) returning id',
    [otherBusinessId, 'Other business expense', 999, '2026-01-11']
  )).rows[0].id;
  other.quoteId = (await pool.query(
    `insert into quotes (business_id, title, lines, created_date)
     values ($1, 'Other business quote', '[]'::jsonb, '2026-01-11') returning id`,
    [otherBusinessId]
  )).rows[0].id;
  other.shiftId = (await pool.query(
    'insert into shifts (business_id, staff_id, clock_in) values ($1, $2, now()) returning id',
    [otherBusinessId, otherStaffId]
  )).rows[0].id;
  other.reminderId = (await pool.query(
    'insert into reminders (business_id, owner_user_id, text, datetime) values ($1, $2, $3, $4) returning id',
    [otherBusinessId, otherOwnerId, 'Other business reminder', '2026-01-11T12:00']
  )).rows[0].id;
  const category = await pool.query(
    `insert into ticket_categories (business_id, job_id, name, price_cents, quantity)
     values ($1, $2, 'Other business round', 500, 2) returning id`,
    [otherBusinessId, otherJobId]
  );
  other.categoryId = category.rows[0].id;
  const order = await pool.query(
    `insert into ticket_orders (business_id, job_id, ticket_category_id, quantity, status, buyer_name, buyer_gender)
     values ($1, $2, $3, 1, 'confirmed', 'Other Buyer', 'female') returning id`,
    [otherBusinessId, otherJobId, category.rows[0].id]
  );
  await pool.query(
    'insert into tickets (order_id, ticket_category_id, code) values ($1, $2, $3)',
    [order.rows[0].id, category.rows[0].id, 'OTHER-BUSINESS-TICKET']
  );
  other.orderId = order.rows[0].id;
  other.couponId = (await pool.query(
    'insert into coupons (business_id, job_id, code, discount_type, discount_value) values ($1, $2, $3, $4, $5) returning id',
    [otherBusinessId, otherJobId, 'OTHER10', 'percentage', 10]
  )).rows[0].id;
  other.guestId = (await pool.query(
    'insert into ticket_guests (business_id, job_id, name) values ($1, $2, $3) returning id',
    [otherBusinessId, otherJobId, 'Other Business Guest']
  )).rows[0].id;
});

afterAll(async () => {
  await cleanTenantFixtures();
  await pool.end();
});

describe('jobs API with Postgres', () => {
  it('creates and reads jobs scoped to the signed-in business', async () => {
    const created = await invokeJobs({ method: 'POST', body: { title: 'Integration project', price: 1250, date: '2026-12-20' } });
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

  it('accepts an empty quote job date but rejects an invalid one', async () => {
    const lines = [{ description: 'Paint', price: 100 }];
    const blank = await invokeQuotes({ method: 'POST', body: { title: 'Quote without date', lines } });
    expect(blank.statusCode).toBe(200);
    const valid = await invokeQuotes({ method: 'POST', body: { title: 'Quote with date', lines, jobDate: '2026-12-20' } });
    expect(valid.statusCode).toBe(200);
    for (const jobDate of ['not a date', '2026-02-30', '2026-12-20T10:00']) {
      const created = await invokeQuotes({ method: 'POST', body: { title: 'Bad quote date', lines, jobDate } });
      expect(created.statusCode, `POST jobDate=${jobDate}`).toBe(400);
    }
    const edited = await invokeQuotes({ method: 'PUT', query: { id: valid.body.quote.id }, body: { title: 'Quote with date', lines, jobDate: '2026-02-30' } });
    expect(edited.statusCode).toBe(400);
  });

  it('rejects creating or editing a job without a valid date', async () => {
    const before = await pool.query('select count(*)::int as n from jobs where business_id = $1', [businessId]);
    for (const date of [undefined, null, '', 'not a date', '2026-02-30', '2026-12-20T10:00']) {
      const created = await invokeJobs({ method: 'POST', body: { title: 'Dateless project', date } });
      expect(created.statusCode, `POST date=${date}`).toBe(400);
    }
    const after = await pool.query('select count(*)::int as n from jobs where business_id = $1', [businessId]);
    expect(after.rows[0].n).toBe(before.rows[0].n);

    const edited = await invokeJobs({ method: 'PUT', query: { id: privateJobId }, body: { title: 'Private price job', date: '' } });
    expect(edited.statusCode).toBe(400);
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
      invokeStaff({ userId: workerId, query: { resource: 'orders', jobId: privateJobId } }),
      invokeStaff({ userId: workerId, query: { resource: 'coupons', jobId: privateJobId } }),
      invokeStaff({ userId: workerId, query: { resource: 'categories', jobId: privateJobId } }),
      invokeStaff({ userId: workerId, query: { resource: 'tickets', jobId: privateJobId } }),
      invokeStaff({ userId: workerId, query: { resource: 'summary', jobId: privateJobId } })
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

  it('keeps a dated log of comments and files on a project, scoped to its business', async () => {
    const updates = options => invokeJobs({ ...options, query: { resource: 'updates', ...options.query } });
    const fileDataUrl = `data:application/pdf;base64,${Buffer.from('%PDF-1.4 test').toString('base64')}`;

    const comment = await updates({ method: 'POST', body: { jobId: privateJobId, body: ' First coat done ' } });
    expect(comment.statusCode).toBe(200);
    // Workers report progress from the site, so they can add too.
    const file = await updates({ userId: workerId, method: 'POST', body: { jobId: privateJobId, fileName: '../plan\u0000.pdf', fileDataUrl } });
    expect(file.statusCode).toBe(200);

    const listed = await updates({ userId: workerId, query: { jobId: privateJobId } });
    expect(listed.body.updates).toHaveLength(2);
    const [newest, oldest] = listed.body.updates;
    expect(newest).toMatchObject({ authorName: 'Test Worker', fileName: '..plan.pdf', fileType: 'application/pdf', fileSize: 13, canDelete: true });
    expect(newest.fileDataUrl).toBeUndefined();
    expect(oldest).toMatchObject({ authorName: 'Test Owner', body: 'First coat done', fileName: null, canDelete: false });
    expect(Math.abs(Date.now() - new Date(newest.createdAt).getTime())).toBeLessThan(60000);

    const opened = await updates({ query: { id: newest.id } });
    expect(opened.body.update.fileDataUrl).toBe(fileDataUrl);

    for (const body of [{}, { body: '  ' }, { body: 'x'.repeat(4001) }, { fileName: 'a.html', fileDataUrl: 'data:text/html;base64,PGI+' }]) {
      expect((await updates({ method: 'POST', body: { jobId: privateJobId, ...body } })).statusCode).toBe(400);
    }

    // A photo's small copy comes with the list; one that isn't a small image is refused.
    const photo = 'data:image/png;base64,iVBORw0KGgo=';
    const withThumb = thumbDataUrl => updates({ method: 'POST', body: { jobId: privateJobId, fileName: 'a.png', fileDataUrl: photo, thumbDataUrl } });
    expect((await withThumb('data:image/svg+xml;base64,PGI+')).statusCode).toBe(400);
    expect((await withThumb(`data:image/png;base64,${'A'.repeat(64 * 1024)}`)).statusCode).toBe(400);
    const { id: photoId } = (await withThumb(photo)).body.update;
    expect((await updates({ query: { jobId: privateJobId } })).body.updates[0]).toMatchObject({ id: photoId, thumbDataUrl: photo });
    expect((await updates({ method: 'DELETE', query: { id: photoId } })).statusCode).toBe(200);

    // An approved quote shows prices: a worker sees the comment, but can't tell there's a file or open it.
    const quote = await updates({ method: 'POST', body: { jobId: privateJobId, body: 'Quote approved', fileName: 'quote.pdf', fileDataUrl, hasPrices: true } });
    const quoteId = quote.body.update.id;
    expect((await updates({ query: { jobId: privateJobId } })).body.updates[0]).toMatchObject({ id: quoteId, fileName: 'quote.pdf' });
    expect((await updates({ query: { id: quoteId } })).body.update.fileDataUrl).toBe(fileDataUrl);
    expect((await updates({ userId: workerId, query: { jobId: privateJobId } })).body.updates[0]).toMatchObject({ body: 'Quote approved', fileName: null, fileType: null, fileSize: null });
    expect((await updates({ userId: workerId, query: { id: quoteId } })).statusCode).toBe(404);
    expect((await updates({ method: 'DELETE', query: { id: quoteId } })).statusCode).toBe(200);

    // Another business can't list, add, open or delete, and neither can a stranger.
    const foreign = await Promise.all([
      updates({ userId: otherOwnerId, query: { jobId: privateJobId } }),
      updates({ userId: otherOwnerId, method: 'POST', body: { jobId: privateJobId, body: 'Intruder' } }),
      updates({ userId: otherOwnerId, query: { id: newest.id } }),
      updates({ userId: otherOwnerId, method: 'DELETE', query: { id: newest.id } }),
      updates({ query: { jobId: 'mxqgk2dkao9e6' } }),
      updates({ method: 'DELETE', query: { id: 'mxqgk2dkao9e6' } })
    ]);
    expect(foreign.map(result => result.statusCode)).toEqual([404, 404, 404, 404, 404, 404]);
    expect((await updates({ anonymous: true, query: { jobId: privateJobId } })).statusCode).toBe(401);
    expect((await updates({ userId: workerId, method: 'DELETE', query: { id: oldest.id } })).statusCode).toBe(403);
    expect((await updates({ query: { jobId: privateJobId } })).body.updates).toHaveLength(2);

    expect((await updates({ userId: workerId, method: 'DELETE', query: { id: newest.id } })).statusCode).toBe(200);
    expect((await updates({ query: { jobId: privateJobId } })).body.updates).toHaveLength(1);

    // Deleting a project takes its log with it.
    const job = (await invokeJobs({ method: 'POST', body: { title: 'Short-lived project', date: '2026-12-20' } })).body.job;
    await updates({ method: 'POST', body: { jobId: job.id, body: 'Note' } });
    expect((await invokeJobs({ method: 'DELETE', query: { id: job.id } })).statusCode).toBe(200);
    const left = await pool.query('select count(*)::int as n from job_updates where job_id = $1', [job.id]);
    expect(left.rows[0].n).toBe(0);
  });

  it('answers 404 for non-uuid ids before any SQL runs, and changes no rows', async () => {
    // A legacy localStorage id, as sent by every failing PATCH /api/jobs/:id in production.
    // Postgres rejects it against a uuid column (22P02), which used to surface as a 500.
    const bad = 'mxqgk2dkao9e6';
    const snapshot = async () => (await pool.query(
      `select
         ${['jobs', 'expenses', 'quotes', 'staff', 'tasks', 'reminders', 'shifts', 'ticket_categories',
           'ticket_orders', 'ticket_guests', 'coupons', 'event_artists', 'business_members']
           .map(table => `(select md5(coalesce(string_agg(t::text, '|' order by t::text), '')) from ${table} t
              where business_id = any($1::uuid[])) as ${table}`).join(',\n')},
         (select md5(coalesce(string_agg(t::text, '|' order by t::text), '')) from tickets t
            join ticket_orders o on o.id = t.order_id where o.business_id = any($1::uuid[])) as tickets`,
      [[businessId, otherBusinessId]]
    )).rows[0];
    await pool.query(
      `insert into users (id, google_sub, email, name, is_super_admin)
       values ($1, 'test-admin-sub', 'admin@example.test', 'Test Admin', true)`,
      [adminId]
    );
    const before = await snapshot();

    const attempts = {
      'jobs PUT': invokeJobs({ method: 'PUT', query: { id: bad }, body: { title: 'Renamed job' } }),
      'jobs PATCH': invokeJobs({ method: 'PATCH', query: { id: bad }, body: { status: 'done' } }),
      'jobs DELETE': invokeJobs({ method: 'DELETE', query: { id: bad } }),
      'expenses DELETE': invokeExpenses({ method: 'DELETE', query: { id: bad } }),
      'quotes PUT': invokeQuotes({
        method: 'PUT',
        query: { id: bad },
        body: { title: 'Renamed quote', lines: [{ description: 'x', price: 1 }] }
      }),
      'quotes DELETE': invokeQuotes({ method: 'DELETE', query: { id: bad } }),
      'staff DELETE': invokeStaff({ method: 'DELETE', query: { id: bad } }),
      'tasks PATCH': invokeTasks({ method: 'PATCH', query: { id: bad }, body: { text: 'Renamed task' } }),
      'tasks DELETE': invokeTasks({ method: 'DELETE', query: { id: bad } }),
      'reminders PATCH': invokeReminders({ method: 'PATCH', query: { id: bad }, body: { jobId: null } }),
      'reminders DELETE': invokeReminders({ method: 'DELETE', query: { id: bad } }),
      'shifts PATCH': invokeStaff({
        method: 'PATCH',
        query: { resource: 'shifts', id: bad },
        body: { clockOut: '2026-01-11T18:00:00Z' }
      }),
      'shifts DELETE': invokeStaff({ method: 'DELETE', query: { resource: 'shifts', id: bad } }),
      'categories PATCH': invokeStaff({ method: 'PATCH', query: { resource: 'categories', id: bad }, body: { priceCents: 1 } }),
      'categories DELETE': invokeStaff({ method: 'DELETE', query: { resource: 'categories', id: bad } }),
      'orders PATCH': invokeStaff({ method: 'PATCH', query: { resource: 'orders', id: bad }, body: { status: 'refunded' } }),
      'coupons DELETE': invokeStaff({ method: 'DELETE', query: { resource: 'coupons', id: bad } }),
      'guests DELETE': invokeStaff({ method: 'DELETE', query: { resource: 'guests', id: bad } }),
      'guests check-in': invokeStaff({ method: 'PATCH', query: { resource: 'guests', action: 'checkin', id: bad } }),
      'admin-findings PATCH': invokeBusiness({
        userId: adminId, method: 'PATCH', query: { resource: 'admin-findings', id: bad }, body: {}
      }),
      'admin-product PATCH': invokeBusiness({
        userId: adminId, method: 'PATCH', query: { resource: 'admin-product', id: bad }, body: {}
      }),
      // An empty id is present, so it's checked too (guest check-in sends req.query.id to SQL).
      'guests check-in empty id': invokeStaff({ method: 'PATCH', query: { resource: 'guests', action: 'checkin', id: '' } }),
      'jobs PATCH empty id': invokeJobs({ method: 'PATCH', query: { id: '' }, body: { status: 'done' } }),
      'admin-findings PATCH empty id': invokeBusiness({
        userId: adminId, method: 'PATCH', query: { resource: 'admin-findings', id: '' }, body: {}
      }),
      'repeated id parameter': invokeJobs({ method: 'PATCH', query: { id: [bad, otherJobId] }, body: { status: 'done' } }),
      // Ticketing reads filtered by event or order id.
      'categories GET jobId': invokeStaff({ query: { resource: 'categories', jobId: bad } }),
      'orders GET jobId': invokeStaff({ query: { resource: 'orders', jobId: bad } }),
      'tickets GET jobId': invokeStaff({ query: { resource: 'tickets', jobId: bad } }),
      'tickets GET orderId': invokeStaff({ query: { resource: 'tickets', orderId: bad } }),
      'guests GET jobId': invokeStaff({ query: { resource: 'guests', jobId: bad } }),
      'coupons GET jobId': invokeStaff({ query: { resource: 'coupons', jobId: bad } }),
      'artists GET jobId': invokeStaff({ query: { resource: 'artists', jobId: bad } }),
      'summary GET jobId': invokeStaff({ query: { resource: 'summary', jobId: bad } }),
      // Writes that name their event in the body.
      'categories POST jobId': invokeStaff({
        method: 'POST',
        query: { resource: 'categories' },
        body: { jobId: bad, name: 'Round', priceCents: 1, quantity: 1 }
      }),
      'guests POST jobId': invokeStaff({ method: 'POST', query: { resource: 'guests' }, body: { jobId: bad, name: 'Guest' } }),
      'coupons POST jobId': invokeStaff({
        method: 'POST',
        query: { resource: 'coupons' },
        body: { jobId: bad, code: 'BAD10', discountType: 'percentage', discountValue: 10 }
      }),
      'orders POST jobId': invokeStaff({
        method: 'POST',
        query: { resource: 'orders' },
        body: { jobId: bad, ticketCategoryId: other.categoryId, buyerGender: 'female', couponCode: 'X' }
      }),
      'orders POST ticketCategoryId': invokeStaff({
        method: 'POST',
        query: { resource: 'orders' },
        body: { jobId: privateJobId, ticketCategoryId: bad, buyerGender: 'female' }
      })
    };
    const results = await Promise.all(Object.values(attempts));
    const statuses = Object.fromEntries(Object.keys(attempts).map((name, index) => [name, results[index].statusCode]));
    expect(statuses).toEqual(Object.fromEntries(Object.keys(attempts).map(name => [name, 404])));

    // Other id-like inputs that point at uuid rows are refused without a database error too.
    const [shiftStaff, inviteStaff, switchBusiness] = await Promise.all([
      invokeStaff({
        method: 'POST',
        query: { resource: 'shifts' },
        body: { staffId: bad, clockIn: '2026-01-11T08:00:00Z' }
      }),
      invokeInvites({ method: 'POST', body: { role: 'worker', staffId: bad } }),
      invokeBusiness({ method: 'POST', query: { action: 'switch' }, body: { businessId: bad } })
    ]);
    expect([shiftStaff.statusCode, inviteStaff.statusCode, switchBusiness.statusCode]).toEqual([400, 400, 403]);

    // Admin routes check the session and admin flag before the id, so a non-admin or anonymous
    // caller is still refused (and logged) with 403, not told 404.
    const [nonAdmin, anonymousAdmin] = await Promise.all([
      invokeBusiness({ method: 'PATCH', query: { resource: 'admin-findings', id: bad }, body: {} }),
      invokeBusiness({ anonymous: true, method: 'PATCH', query: { resource: 'admin-product', id: bad }, body: {} })
    ]);
    expect([nonAdmin.statusCode, anonymousAdmin.statusCode]).toEqual([403, 403]);

    expect(await snapshot()).toEqual(before);
  });

  it('rejects writes to another business\'s records by id and leaves them intact', async () => {
    const attempts = {
      'jobs PUT': invokeJobs({ method: 'PUT', query: { id: otherJobId }, body: { title: 'Hijacked job', date: '2026-12-20' } }),
      'jobs PATCH': invokeJobs({ method: 'PATCH', query: { id: otherJobId }, body: { status: 'done' } }),
      'jobs DELETE': invokeJobs({ method: 'DELETE', query: { id: otherJobId } }),
      'expenses DELETE': invokeExpenses({ method: 'DELETE', query: { id: other.expenseId } }),
      'quotes PUT': invokeQuotes({
        method: 'PUT',
        query: { id: other.quoteId },
        body: { title: 'Hijacked quote', lines: [{ description: 'x', price: 1 }] }
      }),
      'quotes DELETE': invokeQuotes({ method: 'DELETE', query: { id: other.quoteId } }),
      'staff DELETE': invokeStaff({ method: 'DELETE', query: { id: otherStaffId } }),
      'tasks PATCH': invokeTasks({ method: 'PATCH', query: { id: other.taskId }, body: { text: 'Hijacked task' } }),
      'tasks DELETE': invokeTasks({ method: 'DELETE', query: { id: other.taskId } }),
      'reminders PATCH': invokeReminders({ method: 'PATCH', query: { id: other.reminderId }, body: { jobId: null } }),
      'reminders DELETE': invokeReminders({ method: 'DELETE', query: { id: other.reminderId } }),
      'shifts PATCH': invokeStaff({
        method: 'PATCH',
        query: { resource: 'shifts', id: other.shiftId },
        body: { clockOut: '2026-01-11T18:00:00Z' }
      }),
      'shifts DELETE': invokeStaff({ method: 'DELETE', query: { resource: 'shifts', id: other.shiftId } }),
      'categories PATCH': invokeStaff({
        method: 'PATCH',
        query: { resource: 'categories', id: other.categoryId },
        body: { priceCents: 1 }
      }),
      'categories DELETE': invokeStaff({ method: 'DELETE', query: { resource: 'categories', id: other.categoryId } }),
      'orders PATCH': invokeStaff({
        method: 'PATCH',
        query: { resource: 'orders', id: other.orderId },
        body: { status: 'refunded' }
      }),
      'coupons DELETE': invokeStaff({ method: 'DELETE', query: { resource: 'coupons', id: other.couponId } }),
      'guests DELETE': invokeStaff({ method: 'DELETE', query: { resource: 'guests', id: other.guestId } }),
      'tickets scan': invokeStaff({
        method: 'PATCH',
        query: { resource: 'tickets', action: 'scan' },
        body: { code: 'OTHER-BUSINESS-TICKET' }
      }),
      'tickets check-in': invokeStaff({
        method: 'PATCH',
        query: { resource: 'tickets', action: 'checkin' },
        body: { code: 'OTHER-BUSINESS-TICKET' }
      }),
      'categories POST on other event': invokeStaff({
        method: 'POST',
        query: { resource: 'categories' },
        body: { jobId: otherJobId, name: 'Hijacked round', priceCents: 1, quantity: 1 }
      })
    };
    const results = await Promise.all(Object.values(attempts));
    const statuses = Object.fromEntries(Object.keys(attempts).map((name, index) => [name, results[index].statusCode]));
    expect(statuses).toEqual(Object.fromEntries(Object.keys(attempts).map(name => [name, 404])));

    const intact = await pool.query(
      `select
         (select title from jobs where id = $1) as job_title,
         (select status from jobs where id = $1) as job_status,
         (select count(*)::int from expenses where id = $2) as expenses,
         (select title from quotes where id = $3) as quote_title,
         (select count(*)::int from staff where id = $4) as staff,
         (select text from tasks where id = $5) as task_text,
         (select count(*)::int from reminders where id = $6) as reminders,
         (select clock_out from shifts where id = $7) as shift_clock_out,
         (select price_cents from ticket_categories where id = $8) as category_price,
         (select status from ticket_orders where id = $9) as order_status,
         (select count(*)::int from coupons where id = $10) as coupons,
         (select count(*)::int from ticket_guests where id = $11) as guests,
         (select checked_in_at from tickets where code = 'OTHER-BUSINESS-TICKET') as ticket_checked_in,
         (select count(*)::int from ticket_categories where job_id = $1) as categories_on_event`,
      [otherJobId, other.expenseId, other.quoteId, otherStaffId, other.taskId, other.reminderId,
        other.shiftId, other.categoryId, other.orderId, other.couponId, other.guestId]
    );
    expect(intact.rows[0]).toEqual({
      job_title: 'Other business job',
      job_status: 'upcoming',
      expenses: 1,
      quote_title: 'Other business quote',
      staff: 1,
      task_text: 'Other business task',
      reminders: 1,
      shift_clock_out: null,
      category_price: 500,
      order_status: 'confirmed',
      coupons: 1,
      guests: 1,
      ticket_checked_in: null,
      categories_on_event: 1
    });
  });
});
