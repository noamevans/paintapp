const jwt = require('jsonwebtoken');
const { Pool } = require('pg');

process.env.SESSION_SECRET ||= 'ticketing-integration-session-secret';
const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
const staffHandler = require('../../api/staff');
const jobsHandler = require('../../api/jobs');

const userId = '50000000-0000-4000-8000-000000000001';
const businessId = '60000000-0000-4000-8000-000000000001';
const jobId = '70000000-0000-4000-8000-000000000001';

function invoke(endpoint, { method = 'GET', body, query = {} } = {}) {
  const token = jwt.sign({ userId }, process.env.SESSION_SECRET);
  const req = { method, body, query, headers: { cookie: `session=${token}` } };
  const res = {
    statusCode: 200,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; }
  };
  return endpoint(req, res).then(() => res);
}

const ticketResource = (resource, options = {}) =>
  invoke(staffHandler, { ...options, query: { resource, ...options.query } });

beforeAll(async () => {
  if (!process.env.POSTGRES_URL) throw new Error('POSTGRES_URL must point to an isolated test database');
  await pool.query('delete from jobs where id = $1', [jobId]);
  await pool.query('delete from business_members where business_id = $1', [businessId]);
  await pool.query('delete from businesses where id = $1', [businessId]);
  await pool.query('delete from users where id = $1', [userId]);
  await pool.query(
    'insert into users (id, google_sub, email, name) values ($1, $2, $3, $4)',
    [userId, 'ticketing-integration-sub', 'tickets@example.test', 'Ticket Test User']
  );
  await pool.query(
    `insert into businesses (id, owner_user_id, name, business_type)
     values ($1, $2, 'Ticket Test Business', 'event_production')`,
    [businessId, userId]
  );
  await pool.query(
    'insert into business_members (business_id, user_id, role) values ($1, $2, \'owner\')',
    [businessId, userId]
  );
  await pool.query(
    `insert into jobs (id, business_id, title) values ($1, $2, 'Ticket Test Event')`,
    [jobId, businessId]
  );
});

afterAll(async () => {
  await pool.query('delete from tickets where order_id in (select id from ticket_orders where business_id = $1)', [businessId]);
  await pool.query('delete from ticket_orders where business_id = $1', [businessId]);
  await pool.query('delete from ticket_categories where business_id = $1', [businessId]);
  await pool.query('delete from ticket_guests where business_id = $1', [businessId]);
  await pool.query('delete from coupons where business_id = $1', [businessId]);
  await pool.query('delete from event_artists where business_id = $1', [businessId]);
  await pool.query('delete from jobs where id = $1', [jobId]);
  await pool.query('delete from business_members where business_id = $1', [businessId]);
  await pool.query('delete from businesses where id = $1', [businessId]);
  await pool.query('delete from users where id = $1', [userId]);
  await pool.end();
});

describe('ticketing integrity with Postgres', () => {
  it('serializes capacity reservations and applies coupon discounts', async () => {
    const capacityCategory = await ticketResource('categories', {
      method: 'POST',
      body: { jobId, name: 'One seat', priceCents: 1000, quantity: 1 }
    });
    expect(capacityCategory.statusCode).toBe(200);

    const reservation = () => ticketResource('orders', {
      method: 'POST',
      body: {
        jobId,
        ticketCategoryId: capacityCategory.body.category.id,
        buyerName: 'Capacity Test',
        buyerGender: 'female',
        quantity: 1
      }
    });
    const reservations = await Promise.all([reservation(), reservation()]);
    expect(reservations.map(result => result.statusCode).sort()).toEqual([200, 409]);

    const discountCategory = await ticketResource('categories', {
      method: 'POST',
      body: { jobId, name: 'Discount round', priceCents: 1000, quantity: 5 }
    });
    const coupon = await ticketResource('coupons', {
      method: 'POST',
      body: { jobId, code: 'save20', discountType: 'percentage', discountValue: 20 }
    });
    expect(coupon.statusCode).toBe(200);
    expect(coupon.body.coupon.code).toBe('SAVE20');

    const discountedOrder = await ticketResource('orders', {
      method: 'POST',
      body: {
        jobId,
        ticketCategoryId: discountCategory.body.category.id,
        buyerName: 'Coupon Test',
        buyerGender: 'male',
        quantity: 2,
        couponCode: 'save20'
      }
    });
    expect(discountedOrder.statusCode).toBe(200);
    expect(discountedOrder.body.order.couponCode).toBe('SAVE20');
    expect(discountedOrder.body.order.grossAmountCents).toBe(1600);

    const invalidCoupon = await ticketResource('orders', {
      method: 'POST',
      body: {
        jobId,
        ticketCategoryId: discountCategory.body.category.id,
        buyerName: 'Invalid Coupon',
        buyerGender: 'male',
        couponCode: 'NOPE'
      }
    });
    expect(invalidCoupon.statusCode).toBe(400);

    const orderId = discountedOrder.body.order.id;
    const confirmation = await ticketResource('orders', {
      method: 'PATCH',
      query: { id: orderId },
      body: { status: 'confirmed' }
    });
    expect(confirmation.statusCode).toBe(200);
    expect(confirmation.body.tickets).toHaveLength(2);

    const retry = await ticketResource('orders', {
      method: 'PATCH',
      query: { id: orderId },
      body: { status: 'confirmed' }
    });
    expect(retry.statusCode).toBe(200);
    expect(retry.body.tickets).toHaveLength(0);
    const issued = await pool.query('select id, code from tickets where order_id = $1', [orderId]);
    expect(issued.rowCount).toBe(2);

    const [firstCheckin, secondCheckin] = await Promise.all(issued.rows.slice(0, 1).flatMap(ticket =>
      [1, 2].map(() => ticketResource('tickets', {
        method: 'PATCH',
        query: { action: 'checkin' },
        body: { code: ticket.code }
      }))
    ));
    expect([firstCheckin.statusCode, secondCheckin.statusCode].sort()).toEqual([200, 409]);
  });

  it('removes ticketing rows atomically when an event is deleted', async () => {
    await pool.query(
      `insert into ticket_categories (business_id, job_id, name, price_cents, quantity)
       values ($1, $2, 'Delete round', 1000, 4)`,
      [businessId, jobId]
    );
    const category = await pool.query('select id from ticket_categories where business_id = $1 and name = $2', [businessId, 'Delete round']);
    const order = await pool.query(
      `insert into ticket_orders
        (business_id, job_id, ticket_category_id, quantity, buyer_name, buyer_gender, status)
       values ($1, $2, $3, 1, 'Delete Buyer', 'female', 'confirmed') returning id`,
      [businessId, jobId, category.rows[0].id]
    );
    await pool.query(
      'insert into tickets (order_id, ticket_category_id, code) values ($1, $2, $3)',
      [order.rows[0].id, category.rows[0].id, 'DELETE-E2E-TICKET']
    );
    await pool.query(
      'insert into ticket_guests (business_id, job_id, name) values ($1, $2, $3)',
      [businessId, jobId, 'Delete Guest']
    );
    await pool.query(
      'insert into coupons (business_id, job_id, code, discount_type, discount_value) values ($1, $2, $3, $4, $5)',
      [businessId, jobId, 'DELETE10', 'percentage', 10]
    );
    await pool.query(
      'insert into event_artists (business_id, job_id, name) values ($1, $2, $3)',
      [businessId, jobId, 'Delete Artist']
    );

    const deleted = await invoke(jobsHandler, { method: 'DELETE', query: { id: jobId } });
    expect(deleted.statusCode).toBe(200);

    for (const table of ['ticket_orders', 'ticket_categories', 'ticket_guests', 'coupons', 'event_artists', 'jobs']) {
      const remaining = await pool.query(`select count(*)::int as count from ${table} where business_id = $1`, [businessId]);
      expect(remaining.rows[0].count, `${table} should be removed with the event`).toBe(0);
    }
    const ticketsRemaining = await pool.query('select count(*)::int as count from tickets where code = $1', ['DELETE-E2E-TICKET']);
    expect(ticketsRemaining.rows[0].count).toBe(0);
  });
});
