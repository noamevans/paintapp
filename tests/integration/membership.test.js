const { Pool } = require('pg');
const { assertDisposableDatabase } = require('../support/test-database');
const { createTestSession } = require('../support/sessions');

assertDisposableDatabase();
const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
const invitesHandler = require('../../api/invites');
const jobsHandler = require('../../api/jobs');
const expensesHandler = require('../../api/expenses');
const staffHandler = require('../../api/staff');

const ownerId = '90000000-0000-4000-8000-000000000001';
const moneyManagerId = '90000000-0000-4000-8000-000000000002';
const editManagerId = '90000000-0000-4000-8000-000000000003';
const firstInviteeId = '90000000-0000-4000-8000-000000000004';
const secondInviteeId = '90000000-0000-4000-8000-000000000005';
const businessId = '91000000-0000-4000-8000-000000000001';
const jobId = '92000000-0000-4000-8000-000000000001';
const userIds = [ownerId, moneyManagerId, editManagerId, firstInviteeId, secondInviteeId];

async function invoke(endpoint, { userId, method = 'GET', query = {}, body, cookie } = {}) {
  const session = cookie ? { cookie } : await createTestSession(pool, userId);
  const req = {
    method,
    query,
    body,
    headers: { cookie: session.cookie, host: 'e2e.example.test' }
  };
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; }
  };
  return endpoint(req, res).then(() => res);
}

const createInvite = body => invoke(invitesHandler, { userId: ownerId, method: 'POST', body });
const redeemInvite = (userId, token) => invoke(invitesHandler, {
  userId,
  method: 'POST',
  query: { action: 'redeem' },
  body: { token }
});

async function cleanFixture() {
  await pool.query('delete from business_invites where business_id = $1', [businessId]);
  await pool.query('delete from jobs where business_id = $1', [businessId]);
  await pool.query('delete from expenses where business_id = $1', [businessId]);
  await pool.query('delete from business_members where business_id = $1', [businessId]);
  await pool.query('delete from businesses where id = $1', [businessId]);
  await pool.query('delete from users where id = any($1::uuid[])', [userIds]);
}

beforeAll(async () => {
  if (!process.env.POSTGRES_URL) throw new Error('POSTGRES_URL must point to an isolated test database');
  await cleanFixture();
  await pool.query(
    `insert into users (id, google_sub, email, name) values
      ($1, 'membership-owner', 'owner-membership@example.test', 'Owner'),
      ($2, 'membership-money-manager', 'money-manager@example.test', 'Money Manager'),
      ($3, 'membership-edit-manager', 'edit-manager@example.test', 'Edit Manager'),
      ($4, 'membership-first-invitee', 'first-invitee@example.test', 'First Invitee'),
      ($5, 'membership-second-invitee', 'second-invitee@example.test', 'Second Invitee')`,
    userIds
  );
  await pool.query(
    'insert into businesses (id, owner_user_id, name) values ($1, $2, $3)',
    [businessId, ownerId, 'Membership Test Business']
  );
  await pool.query(
    'insert into business_members (business_id, user_id, role) values ($1, $2, $3)',
    [businessId, ownerId, 'owner']
  );
  await pool.query(
    'insert into jobs (id, business_id, title, price) values ($1, $2, $3, $4)',
    [jobId, businessId, 'Membership Test Job', 2500]
  );
  await pool.query(
    'insert into expenses (business_id, description, amount, date) values ($1, $2, $3, $4)',
    [businessId, 'Membership Test Expense', 100, '2026-01-12']
  );
});

afterAll(async () => {
  await cleanFixture();
  await pool.end();
});

describe('invite redemption and role flags with Postgres', () => {
  it('preserves manager flags and enforces money-view separately from edit access', async () => {
    const moneyInvite = await createInvite({ role: 'manager', canViewMoney: true, canEdit: false });
    expect(moneyInvite.statusCode).toBe(200);
    const storedMoneyInvite = await pool.query(
      'select role, can_view_money, can_edit from business_invites where token = $1',
      [moneyInvite.body.token]
    );
    expect(storedMoneyInvite.rows[0]).toEqual({ role: 'manager', can_view_money: true, can_edit: false });

    const moneyMember = await redeemInvite(moneyManagerId, moneyInvite.body.token);
    expect(moneyMember.statusCode).toBe(200);
    expect(moneyMember.body.business).toMatchObject({
      role: 'manager',
      canViewMoney: true,
      canEdit: false
    });
    // Redeeming switches the redeemer's own session to the business they just joined.
    const redeemerSession = await pool.query(
      'select business_id from sessions where user_id = $1 order by created_at desc limit 1',
      [moneyManagerId]
    );
    expect(redeemerSession.rows[0].business_id).toBe(businessId);

    const canReadMoney = await invoke(expensesHandler, { userId: moneyManagerId });
    expect(canReadMoney.statusCode).toBe(200);
    expect(canReadMoney.body.expenses.map(expense => expense.description)).toContain('Membership Test Expense');
    const cannotEdit = await invoke(jobsHandler, {
      userId: moneyManagerId,
      method: 'POST',
      body: { title: 'Manager cannot create this' }
    });
    expect(cannotEdit.statusCode).toBe(403);

    const editInvite = await createInvite({ role: 'manager', canViewMoney: false, canEdit: true });
    const editMember = await redeemInvite(editManagerId, editInvite.body.token);
    expect(editMember.body.business).toMatchObject({
      role: 'manager',
      canViewMoney: false,
      canEdit: true
    });

    const canEditJob = await invoke(jobsHandler, {
      userId: editManagerId,
      method: 'POST',
      body: { title: 'Manager can create this', price: 800, date: '2026-12-20' }
    });
    expect(canEditJob.statusCode).toBe(200);
    expect(canEditJob.body.job.price).toBeNull();
    const cannotReadMoney = await invoke(expensesHandler, { userId: editManagerId });
    expect(cannotReadMoney.statusCode).toBe(403);

    const cannotManageStaff = await invoke(staffHandler, {
      userId: moneyManagerId,
      method: 'POST',
      body: { name: 'Manager cannot invite staff' }
    });
    expect(cannotManageStaff.statusCode).toBe(403);
    const cannotCreateInvite = await invoke(invitesHandler, {
      userId: moneyManagerId,
      method: 'POST',
      body: { role: 'partner' }
    });
    expect(cannotCreateInvite.statusCode).toBe(403);
  });

  it('allows an invite token to be redeemed once and rejects invalid or reused tokens', async () => {
    const invite = await createInvite({ role: 'partner' });
    expect(invite.statusCode).toBe(200);

    const accepted = await redeemInvite(firstInviteeId, invite.body.token);
    expect(accepted.statusCode).toBe(200);
    expect(accepted.body.business.role).toBe('partner');

    const replay = await redeemInvite(secondInviteeId, invite.body.token);
    expect(replay.statusCode).toBe(400);
    const secondMembership = await pool.query(
      'select id from business_members where business_id = $1 and user_id = $2',
      [businessId, secondInviteeId]
    );
    expect(secondMembership.rowCount).toBe(0);

    const unknown = await redeemInvite(secondInviteeId, 'not-a-valid-invite-token');
    expect(unknown.statusCode).toBe(404);
  });
});
