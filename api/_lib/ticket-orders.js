// Holding a place for a ticket order, whoever makes it: the team in the app or a buyer on the
// event's public page. Both go through the same capacity check and coupon.
const { query } = require('./db');
const { onlineFee } = require('./billing');

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

async function findActiveCoupon(jobId, code) {
  if (typeof code !== 'string' || !code.trim()) return null;
  const { rows } = await query(
    `select code, discount_type as "discountType", discount_value as "discountValue"
     from coupons where job_id = $1 and code = $2 and active = true`,
    [jobId, code.trim().toUpperCase()]
  );
  return rows[0] || null;
}

function applyCouponDiscount(grossCents, coupon) {
  if (!coupon) return grossCents;
  const discounted = coupon.discountType === 'amount'
    ? grossCents - coupon.discountValue * 100
    : Math.round(grossCents * (1 - coupon.discountValue / 100));
  return Math.max(0, discounted);
}

// What an order may say about its buyer. Only these names ever reach the SQL text.
const BUYER_COLUMNS = ['buyer_name', 'buyer_email', 'buyer_phone', 'buyer_instagram', 'buyer_age', 'buyer_birth_date', 'buyer_gender',
  'buyer_photo_data_url', 'sold_by_staff_id', 'link_id', 'access_key', 'buyer_id_encrypted', 'buyer_id_fingerprint', 'source_fingerprint'];

// Inside a transaction: locks the round, checks there's room and adds a pending order. Returns its id.
// Card payments, when a payment company is connected, belong right after this: the order exists and
// holds its place, and its amount is final.
async function reserveOrder(client, { business, ticketCategoryId, jobId = null, quantity = 1, coupon, buyer, online = false }) {
  const { rows: [category] } = await client.query(
    `select id, job_id, price_cents, quantity from ticket_categories
     where id = $1 and business_id = $2 and ($3::uuid is null or job_id = $3) for update`,
    [ticketCategoryId, business.id, jobId]
  );
  if (!category) throw new HttpError(404, 'Ticket round not found');
  const { rows: [reserved] } = await client.query(
    `select coalesce(sum(quantity), 0)::int as sold from ticket_orders
     where ticket_category_id = $1 and status in ('pending', 'confirmed')`,
    [ticketCategoryId]
  );
  if (reserved.sold + quantity > category.quantity) throw new HttpError(409, 'לא נשארו מספיק כרטיסים בסבב הזה');

  const grossCents = applyCouponDiscount(category.price_cents * quantity, coupon);
  // The amount is the producer's: the ticket after a coupon. The online fee is kept beside it, and the buyer pays both.
  const feeCents = online ? onlineFee(grossCents, business.platformFeeBps) : 0;
  const columns = BUYER_COLUMNS.filter(name => buyer[name] !== undefined);
  const values = [business.id, category.job_id, ticketCategoryId, quantity, coupon ? coupon.code : null,
    grossCents, feeCents, ...columns.map(name => buyer[name])];
  const { rows: [order] } = await client.query(
    `insert into ticket_orders (business_id, job_id, ticket_category_id, quantity, coupon_code, gross_amount_cents, platform_fee_cents, status${columns.map(name => `, ${name}`).join('')})
     values ($1, $2, $3, $4, $5, $6, $7, 'pending'${columns.map((name, i) => `, $${i + 8}`).join('')})
     returning id`,
    values
  );
  return order.id;
}

module.exports = { HttpError, findActiveCoupon, reserveOrder };
