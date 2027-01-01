const { query, withTransaction } = require('./_lib/db');
const { getUserIdFromRequest, getActiveBusinessIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');
const { isAdmin, canManageShifts, hasFullAccess, canEditBusiness } = require('./_lib/permissions');
const { generateTicketCode, qrDataUrl } = require('./_lib/qr');
const { HttpError, findActiveCoupon, reserveOrder } = require('./_lib/ticket-orders');
const { ticketLinkFor, revealBuyerId, hideBuyerId, isIsraeliId, birthDate, ageOn } = require('./_lib/buyer-data');
const { ticketEvent, readTicket } = require('./_lib/event-ticket');
const eventPages = require('./_lib/event-pages');
const { withTracing, setRequestIdentity, securityEvent } = require('./_lib/telemetry');
const { checkImage, isUuid } = require('./_lib/validate');

const SHIFT_FIELDS = `id, staff_id as "staffId", clock_in as "clockIn", clock_out as "clockOut"`;
const SHIFT_SELECT = `sh.id, sh.staff_id as "staffId", sh.clock_in as "clockIn", sh.clock_out as "clockOut"`;

async function assertJobInBusiness(jobId, businessId) {
  if (!isUuid(jobId)) throw new HttpError(404, 'Event not found');
  const { rows } = await query('select id from jobs where id = $1 and business_id = $2', [jobId, businessId]);
  if (!rows[0]) throw new HttpError(404, 'Event not found');
}

async function handleCollection(req, res, business) {
  if (req.method === 'GET') {
    const { rows } = await query(
      'select id, name, phone, role from staff where business_id = $1 order by created_at asc',
      [business.id]
    );
    res.status(200).json({ staff: rows });
    return;
  }

  if (req.method === 'POST') {
    if (!isAdmin(business)) {
      res.status(403).json({ error: 'Not allowed to manage staff' });
      return;
    }
    const { name, phone, role } = req.body || {};
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'Name is required' });
      return;
    }
    const { rows } = await query(
      `insert into staff (business_id, name, phone, role) values ($1, $2, $3, $4)
       returning id, name, phone, role`,
      [business.id, name.trim(), (phone || '').trim(), (role || '').trim()]
    );
    res.status(200).json({ staff: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

async function handleItem(req, res, business, id) {
  if (req.method === 'DELETE') {
    if (!isAdmin(business)) {
      res.status(403).json({ error: 'Not allowed to manage staff' });
      return;
    }
    // One transaction: removing the staff member and clearing their job/reminder
    // assignments commit together, and the event is emitted only after the commit.
    const deleted = await withTransaction(async (client) => {
      const { rowCount } = await client.query('delete from staff where id = $1 and business_id = $2', [id, business.id]);
      if (rowCount === 0) return false;
      await client.query('update jobs set staff_ids = staff_ids - $1 where business_id = $2', [id, business.id]);
      await client.query('update reminders set staff_id = null where staff_id = $1 and business_id = $2', [id, business.id]);
      return true;
    });
    if (!deleted) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    securityEvent(req, 'staff.deleted', { 'app.target.id': String(id) });
    res.status(200).json({ ok: true });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

async function handleShiftsCollection(req, res, business) {
  if (req.method === 'GET') {
    if (canManageShifts(business)) {
      const { rows } = await query(
        `select ${SHIFT_SELECT}, s.name as "staffName" from shifts sh
         join staff s on s.id = sh.staff_id
         where sh.business_id = $1 order by sh.clock_in desc`,
        [business.id]
      );
      res.status(200).json({ shifts: rows });
      return;
    }
    if (!business.staffId) {
      res.status(200).json({ shifts: [] });
      return;
    }
    const { rows } = await query(
      `select ${SHIFT_SELECT} from shifts sh where sh.business_id = $1 and sh.staff_id = $2 order by sh.clock_in desc`,
      [business.id, business.staffId]
    );
    res.status(200).json({ shifts: rows });
    return;
  }

  if (req.method === 'POST') {
    if (canManageShifts(business)) {
      const { staffId, clockIn, clockOut } = req.body || {};
      if (!staffId || !clockIn) {
        res.status(400).json({ error: 'staffId and clockIn are required' });
        return;
      }
      const { rows: staffRows } = isUuid(staffId)
        ? await query('select id from staff where id = $1 and business_id = $2', [staffId, business.id])
        : { rows: [] };
      if (staffRows.length === 0) {
        res.status(400).json({ error: 'Invalid staff member' });
        return;
      }
      const { rows } = await query(
        `insert into shifts (business_id, staff_id, clock_in, clock_out) values ($1, $2, $3, $4)
         returning ${SHIFT_FIELDS}`,
        [business.id, staffId, clockIn, clockOut || null]
      );
      res.status(200).json({ shift: rows[0] });
      return;
    }

    if (!business.staffId) {
      res.status(403).json({ error: 'No staff record linked to this account' });
      return;
    }
    const { rows: openRows } = await query(
      'select id from shifts where business_id = $1 and staff_id = $2 and clock_out is null',
      [business.id, business.staffId]
    );
    if (openRows.length > 0) {
      res.status(400).json({ error: 'Already clocked in' });
      return;
    }
    const { rows } = await query(
      `insert into shifts (business_id, staff_id, clock_in) values ($1, $2, now())
       returning ${SHIFT_FIELDS}`,
      [business.id, business.staffId]
    );
    res.status(200).json({ shift: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

async function handleShiftsItem(req, res, business, id) {
  if (req.method === 'PATCH') {
    const { rows: existingRows } = await query('select id, staff_id, clock_out from shifts where id = $1 and business_id = $2', [id, business.id]);
    const existing = existingRows[0];
    if (!existing) {
      res.status(404).json({ error: 'Shift not found' });
      return;
    }

    if (canManageShifts(business)) {
      const body = req.body || {};
      const setClauses = [];
      const params = [id, business.id];
      if (Object.prototype.hasOwnProperty.call(body, 'staffId')) {
        if (!isUuid(body.staffId)) {
          res.status(400).json({ error: 'Invalid staff member' });
          return;
        }
        params.push(body.staffId);
        setClauses.push(`staff_id = $${params.length}`);
      }
      if (Object.prototype.hasOwnProperty.call(body, 'clockIn')) {
        params.push(body.clockIn);
        setClauses.push(`clock_in = $${params.length}`);
      }
      if (Object.prototype.hasOwnProperty.call(body, 'clockOut')) {
        params.push(body.clockOut || null);
        setClauses.push(`clock_out = $${params.length}`);
      }
      if (setClauses.length === 0) {
        res.status(400).json({ error: 'No fields to update' });
        return;
      }
      const { rows } = await query(
        `update shifts set ${setClauses.join(', ')} where id = $1 and business_id = $2
         returning ${SHIFT_FIELDS}`,
        params
      );
      res.status(200).json({ shift: rows[0] });
      return;
    }

    if (existing.staff_id !== business.staffId || existing.clock_out) {
      res.status(403).json({ error: 'Not allowed to edit this shift' });
      return;
    }
    const { rows } = await query(
      `update shifts set clock_out = now() where id = $1 and business_id = $2
       returning ${SHIFT_FIELDS}`,
      [id, business.id]
    );
    res.status(200).json({ shift: rows[0] });
    return;
  }

  if (req.method === 'DELETE') {
    if (!canManageShifts(business)) {
      res.status(403).json({ error: 'Not allowed to delete shifts' });
      return;
    }
    const { rowCount } = await query('delete from shifts where id = $1 and business_id = $2', [id, business.id]);
    if (rowCount === 0) {
      res.status(404).json({ error: 'Shift not found' });
      return;
    }
    securityEvent(req, 'shift.deleted', { 'app.target.id': String(id) });
    res.status(200).json({ ok: true });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

// ---------- Ticket categories ----------

// "Sold" (reserved) capacity counts pending + confirmed orders, not just issued ticket rows —
// a pending registrant holds their spot until the producer approves or denies them, same as
// PartyBase's deliberate design for its RSVP flow.
const RESERVED_SUBQUERY = `
  select ticket_category_id, coalesce(sum(quantity), 0) as sold
  from ticket_orders where status in ('pending', 'confirmed') group by ticket_category_id`;

async function handleCategories(req, res, business) {
  if (req.method === 'GET') {
    if (!hasFullAccess(business)) { res.status(403).json({ error: 'Not allowed to view tickets' }); return; }
    // No jobId: bulk mode, returning every round across all of the business's events —
    // used to render per-round progress bars on event cards without one fetch per card.
    const { jobId } = req.query;
    const params = [business.id];
    let jobFilter = '';
    if (jobId) { params.push(jobId); jobFilter = 'and c.job_id = $2'; }
    const { rows } = await query(
      `select c.id, c.job_id as "jobId", c.name, c.price_cents as "priceCents", c.quantity,
         c.sales_start as "salesStart", c.sales_end as "salesEnd",
         coalesce(r.sold, 0)::int as "soldCount"
       from ticket_categories c
       left join (${RESERVED_SUBQUERY}) r on r.ticket_category_id = c.id
       where c.business_id = $1 ${jobFilter}
       order by c.created_at asc`,
      params
    );
    res.status(200).json({ categories: rows, platformFeeBps: business.platformFeeBps || 0 });
    return;
  }

  if (req.method === 'POST') {
    if (!hasFullAccess(business)) { res.status(403).json({ error: 'Not allowed to manage tickets' }); return; }
    const { jobId, name, priceCents, quantity } = req.body || {};
    if (!jobId || !name || !name.trim()) { res.status(400).json({ error: 'jobId and name are required' }); return; }
    await assertJobInBusiness(jobId, business.id);
    const { rows } = await query(
      `insert into ticket_categories (business_id, job_id, name, price_cents, quantity, sales_start, sales_end)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning id, name, price_cents as "priceCents", quantity, sales_start as "salesStart", sales_end as "salesEnd"`,
      [business.id, jobId, name.trim(), Math.max(0, Number(priceCents) || 0), Math.max(0, Number(quantity) || 0),
        req.body.salesStart || null, req.body.salesEnd || null]
    );
    res.status(200).json({ category: { ...rows[0], soldCount: 0 } });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

async function handleCategoryItem(req, res, business, id) {
  if (!hasFullAccess(business)) { res.status(403).json({ error: 'Not allowed to manage tickets' }); return; }

  if (req.method === 'PATCH') {
    const { name, priceCents, quantity, salesStart, salesEnd } = req.body || {};
    const sets = [];
    const params = [id, business.id];
    if (name !== undefined) { params.push(name.trim()); sets.push(`name = $${params.length}`); }
    if (priceCents !== undefined) { params.push(Math.max(0, Number(priceCents) || 0)); sets.push(`price_cents = $${params.length}`); }
    if (quantity !== undefined) { params.push(Math.max(0, Number(quantity) || 0)); sets.push(`quantity = $${params.length}`); }
    if (salesStart !== undefined) { params.push(salesStart || null); sets.push(`sales_start = $${params.length}`); }
    if (salesEnd !== undefined) { params.push(salesEnd || null); sets.push(`sales_end = $${params.length}`); }
    if (sets.length === 0) { res.status(400).json({ error: 'Nothing to update' }); return; }
    const { rows } = await query(
      `update ticket_categories set ${sets.join(', ')} where id = $1 and business_id = $2
       returning id, name, price_cents as "priceCents", quantity, sales_start as "salesStart", sales_end as "salesEnd"`,
      params
    );
    if (!rows[0]) { res.status(404).json({ error: 'Not found' }); return; }
    res.status(200).json({ category: rows[0] });
    return;
  }

  if (req.method === 'DELETE') {
    const { rows: soldRows } = await query(
      `select coalesce(sum(quantity), 0)::int as sold from ticket_orders
       where ticket_category_id = $1 and business_id = $2 and status in ('pending', 'confirmed')`,
      [id, business.id]
    );
    if (soldRows[0].sold > 0) { res.status(400).json({ error: 'Cannot delete a round with pending or sold tickets' }); return; }
    const { rowCount } = await query('delete from ticket_categories where id = $1 and business_id = $2', [id, business.id]);
    if (rowCount === 0) { res.status(404).json({ error: 'Not found' }); return; }
    res.status(200).json({ ok: true });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

// ---------- Ticket orders ----------

const ORDER_SELECT = `o.id, o.buyer_name as "buyerName", o.buyer_email as "buyerEmail", o.buyer_phone as "buyerPhone",
  o.buyer_instagram as "buyerInstagram",
  o.buyer_age as "buyerAge", o.buyer_gender as "buyerGender", o.buyer_photo_data_url as "buyerPhotoDataUrl",
  o.coupon_code as "couponCode", o.sold_by_staff_id as "soldByStaffId",
  o.quantity, o.ticket_category_id as "ticketCategoryId", o.status,
  o.gross_amount_cents as "grossAmountCents", o.platform_fee_cents as "platformFeeCents",
  o.created_at as "createdAt", o.access_key is not null as "fromPage"`;

const MAX_PHOTO_BYTES = 2 * 1024 * 1024;

async function handleOrders(req, res, business) {
  if (req.method === 'GET') {
    if (!hasFullAccess(business)) { res.status(403).json({ error: 'Not allowed to view tickets' }); return; }
    const { jobId } = req.query;
    if (!jobId) { res.status(400).json({ error: 'jobId is required' }); return; }
    const { rows } = await query(
      `select ${ORDER_SELECT}, c.name as "categoryName", s.name as "soldByStaffName"
       from ticket_orders o
       left join ticket_categories c on c.id = o.ticket_category_id
       left join staff s on s.id = o.sold_by_staff_id
       where o.business_id = $1 and o.job_id = $2
       order by o.created_at desc`,
      [business.id, jobId]
    );
    res.status(200).json({ orders: rows });
    return;
  }

  if (req.method === 'POST') {
    if (!hasFullAccess(business)) { res.status(403).json({ error: 'Not allowed to manage tickets' }); return; }
    const { jobId, ticketCategoryId, buyerName, buyerEmail, buyerPhone, buyerInstagram, buyerAge, buyerGender, buyerPhotoDataUrl, couponCode, soldByStaffId } = req.body || {};
    const quantity = Math.max(1, Math.floor(Number(req.body?.quantity) || 1));
    if (!jobId || !ticketCategoryId) { res.status(400).json({ error: 'jobId and ticketCategoryId are required' }); return; }
    if (!isUuid(jobId) || !isUuid(ticketCategoryId)) { res.status(404).json({ error: 'Ticket round not found' }); return; }
    if (buyerGender !== 'male' && buyerGender !== 'female') { res.status(400).json({ error: 'יש לבחור מגדר (גבר/אישה)' }); return; }
    const photoError = checkImage(buyerPhotoDataUrl, MAX_PHOTO_BYTES, 'Photo');
    if (photoError) {
      res.status(400).json({ error: photoError });
      return;
    }
    // Both may be left out here. When they're given, the scanner shows them at the door.
    const born = req.body.buyerBirthDate ? birthDate(req.body.buyerBirthDate) : null;
    if (req.body.buyerBirthDate && !born) { res.status(400).json({ error: 'תאריך הלידה לא תקין.' }); return; }
    const idTyped = typeof req.body.idNumber === 'string' ? req.body.idNumber.replace(/[\s-]/g, '').toUpperCase() : '';
    if (idTyped && !(/^\d+$/.test(idTyped) ? isIsraeliId(idTyped) : /^[A-Z0-9]{5,15}$/.test(idTyped))) { res.status(400).json({ error: 'מספר תעודת הזהות או הדרכון לא תקין.' }); return; }
    const coupon = await findActiveCoupon(jobId, couponCode);
    if (couponCode && couponCode.trim() && !coupon) {
      securityEvent(req, 'coupon.rejected', { 'app.reason': 'invalid_code' }, 'WARN');
      res.status(400).json({ error: 'קוד קופון לא תקין' });
      return;
    }

    // A new registration is reserved as "pending" right away (holding its spot against the
    // round's capacity) so the producer can take their time reviewing the photo/age/gender
    // before approving — but no ticket/QR exists yet, since a denied registrant never gets one.
    let order;
    try {
      order = await withTransaction(async (client) => {
        let soldByStaffIdValue = null;
        if (isUuid(soldByStaffId)) {
          const staffRes = await client.query('select id from staff where id = $1 and business_id = $2', [soldByStaffId, business.id]);
          if (staffRes.rows[0]) soldByStaffIdValue = soldByStaffId;
        }
        const orderId = await reserveOrder(client, {
          business, ticketCategoryId, quantity, coupon,
          buyer: {
            buyer_name: (buyerName || '').trim(), buyer_email: (buyerEmail || '').trim(), buyer_phone: (buyerPhone || '').trim(),
            buyer_instagram: (buyerInstagram || '').trim() || null, buyer_age: born ? ageOn(born, new Date().toISOString().slice(0, 10)) : buyerAge ? Math.round(Number(buyerAge)) : null,
            ...(born ? { buyer_birth_date: born } : {}), ...(idTyped ? { buyer_id_encrypted: hideBuyerId(/^\d+$/.test(idTyped) ? idTyped.padStart(9, '0') : `P${idTyped}`) } : {}),
            buyer_gender: buyerGender, buyer_photo_data_url: buyerPhotoDataUrl || null, sold_by_staff_id: soldByStaffIdValue
          }
        });
        return (await client.query(`select ${ORDER_SELECT} from ticket_orders o where o.id = $1`, [orderId])).rows[0];
      });
    } catch (err) {
      if (err instanceof HttpError) { res.status(err.status).json({ error: err.message }); return; }
      throw err;
    }

    res.status(200).json({ order });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

// The link that an order came through (api/_lib/event-links.js): its name, or its staff member's.
async function linkNameOf(orderId) {
  try {
    const { rows } = await query(`select coalesce(s.name, l.name) as name from ticket_orders o join event_links l on l.id = o.link_id left join staff s on s.id = l.staff_id where o.id = $1`, [orderId]);
    return rows[0]?.name || null;
  } catch (err) { if (err.code === '42P01' || err.code === '42703') return null; throw err; } // before the migration
}

async function handleOrderItem(req, res, business, id) {
  if (!hasFullAccess(business)) { res.status(403).json({ error: 'Not allowed to manage tickets' }); return; }

  // One order with what the list leaves out: the ID number (decrypted only here, and logged) and
  // the buyer's own link to the ticket.
  if (req.method === 'GET') {
    const { rows } = await query(
      `select ${ORDER_SELECT}, c.name as "categoryName", to_char(o.buyer_birth_date, 'YYYY-MM-DD') as "buyerBirthDate", o.buyer_id_encrypted as "idEncrypted", o.access_key as "accessKey", p.slug
       from ticket_orders o
       left join ticket_categories c on c.id = o.ticket_category_id
       left join event_pages p on p.job_id = o.job_id
       where o.id = $1 and o.business_id = $2`,
      [id, business.id]
    );
    if (!rows[0]) { res.status(404).json({ error: 'Not found' }); return; }
    const { idEncrypted, accessKey, slug, ...order } = rows[0];
    order.buyerIdNumber = revealBuyerId(idEncrypted);
    order.ticketPath = ticketLinkFor(slug, accessKey);
    order.cameFrom = await linkNameOf(id);
    if (order.buyerIdNumber) securityEvent(req, 'order.id_viewed', { 'app.order.id': String(id) });
    res.setHeader('Cache-Control', 'no-store');
    res.status(200).json({ order });
    return;
  }

  if (req.method === 'PATCH') {
    const { status } = req.body || {};
    if (!['confirmed', 'denied', 'cancelled', 'refunded'].includes(status)) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }

    if (status === 'confirmed') {
      // Approval is the moment tickets (and their QR codes) actually come into existence.
      let result;
      try {
        result = await withTransaction(async (client) => {
          const orderRes = await client.query(
            `select id, ticket_category_id as "ticketCategoryId", quantity, status
             from ticket_orders where id = $1 and business_id = $2 for update`,
            [id, business.id]
          );
          const order = orderRes.rows[0];
          if (!order) throw new HttpError(404, 'Not found');
          // Already confirmed (a retry or double-click): succeed without issuing tickets again.
          if (order.status === 'confirmed') return { order, tickets: [], changed: false };
          if (!order.ticketCategoryId) throw new HttpError(400, 'Order has no ticket round assigned');

          const updated = await client.query(
            `update ticket_orders o set status = 'confirmed' where o.id = $1 returning ${ORDER_SELECT}`,
            [id]
          );
          const tickets = [];
          for (let i = 0; i < order.quantity; i++) {
            const tRes = await client.query(
              `insert into tickets (order_id, ticket_category_id, code) values ($1, $2, $3)
               returning id, code, checked_in_at as "checkedInAt"`,
              [id, order.ticketCategoryId, generateTicketCode()]
            );
            tickets.push(tRes.rows[0]);
          }
          return { order: updated.rows[0], tickets, changed: true, previousStatus: order.status };
        });
      } catch (err) {
        if (err instanceof HttpError) { res.status(err.status).json({ error: err.message }); return; }
        throw err;
      }
      if (result.changed) {
        securityEvent(req, 'order.status_changed', {
          'app.order.id': String(id),
          'app.order.status': 'confirmed',
          'app.order.previous_status': result.previousStatus,
          'app.order.tickets_issued': result.tickets.length
        });
      }
      const ticketsWithQr = await Promise.all(result.tickets.map(async (tkt) => ({ ...tkt, qrDataUrl: await qrDataUrl(tkt.code) })));
      res.status(200).json({ order: result.order, tickets: ticketsWithQr });
      return;
    }

    // One transaction: the status change and voiding the tickets commit together, so a
    // failed delete can't leave a refunded order with tickets that still work at the door.
    // The CTE locks the row and reads its previous status in the same statement as the
    // update, so a concurrent or repeated request sees the new status and isn't logged
    // as a second transition.
    const result = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `with prev as (
           select id, status from ticket_orders where id = $1 and business_id = $2 for update
         )
         update ticket_orders o set status = $3
         from prev where o.id = prev.id
         returning ${ORDER_SELECT}, prev.status as "previousStatus"`,
        [id, business.id, status]
      );
      if (!rows[0]) return null;
      let ticketsVoided = 0;
      if (status === 'cancelled' || status === 'refunded') {
        ticketsVoided = (await client.query('delete from tickets where order_id = $1', [id])).rowCount;
      }
      return { row: rows[0], ticketsVoided };
    });
    if (!result) { res.status(404).json({ error: 'Not found' }); return; }
    const { previousStatus, ...order } = result.row;
    const { ticketsVoided } = result;
    if (previousStatus !== status) {
      securityEvent(req, 'order.status_changed', {
        'app.order.id': String(id),
        'app.order.status': status,
        'app.order.previous_status': previousStatus,
        'app.order.tickets_voided': ticketsVoided
      }, status === 'refunded' ? 'WARN' : 'INFO');
    }
    res.status(200).json({ order });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

// ---------- Tickets (list + check-in) ----------

async function handleTickets(req, res, business) {
  if (req.method === 'GET') {
    if (!hasFullAccess(business)) { res.status(403).json({ error: 'Not allowed to view tickets' }); return; }
    const { jobId, orderId } = req.query;
    if (!jobId && !orderId) { res.status(400).json({ error: 'jobId or orderId is required' }); return; }
    const conditions = ['c.business_id = $1'];
    const params = [business.id];
    if (jobId) { params.push(jobId); conditions.push(`c.job_id = $${params.length}`); }
    if (orderId) { params.push(orderId); conditions.push(`t.order_id = $${params.length}`); }
    const { rows } = await query(
      `select t.id, t.code, t.checked_in_at as "checkedInAt", c.name as "categoryName", o.buyer_name as "buyerName"
       from tickets t
       join ticket_categories c on c.id = t.ticket_category_id
       join ticket_orders o on o.id = t.order_id
       where ${conditions.join(' and ')}
       order by t.created_at asc`,
      params
    );
    // Only render QR images when looking up a single order's tickets (e.g. "view codes") —
    // generating them for a job-wide listing of potentially hundreds of tickets is wasteful.
    const tickets = orderId
      ? await Promise.all(rows.map(async (tkt) => ({ ...tkt, qrDataUrl: await qrDataUrl(tkt.code) })))
      : rows;
    // One order's tickets are shown as the buyer sees them.
    const { rows: [order] } = orderId ? await query('select job_id as "jobId" from ticket_orders where id = $1 and business_id = $2', [orderId, business.id]) : { rows: [] };
    res.status(200).json({ tickets, ...(order ? { event: await ticketEvent(order.jobId, business.id) } : {}) });
    return;
  }

  if (req.method === 'PATCH' && req.query.action === 'scan') {
    const { status, body } = await readTicket(req, business, req.body?.code, eventPages.eventDay);
    res.setHeader('Cache-Control', 'no-store');
    res.status(status).json(body);
    return;
  }

  if (req.method === 'PATCH' && req.query.action === 'checkin') {
    // Any business member (including workers) can check in a ticket at the door — it reveals
    // no pricing, only ticket validity, matching the trust level of shift clock-in.
    const { code } = req.body || {};
    if (!code) { res.status(400).json({ error: 'code is required' }); return; }
    const userId = getUserIdFromRequest(req);
    const { rows } = await query(
      `select t.id, t.code, t.checked_in_at as "checkedInAt", t.checked_in_by = $3 as "byMe", c.name as "categoryName", o.buyer_name as "buyerName", j.title as "eventTitle"
       from tickets t
       join ticket_categories c on c.id = t.ticket_category_id
       join ticket_orders o on o.id = t.order_id
       join jobs j on j.id = o.job_id
       where t.code = $1 and c.business_id = $2`,
      [code, business.id, userId]
    );
    const ticket = rows[0];
    if (!ticket) {
      securityEvent(req, 'ticket.checkin_rejected', { 'app.reason': 'invalid_code' }, 'WARN');
      res.status(404).json({ error: 'Invalid ticket code' });
      return;
    }
    if (ticket.checkedInAt) {
      // The same ticket presented twice: usually a copied/shared QR code.
      securityEvent(req, 'ticket.checkin_rejected', { 'app.reason': 'already_checked_in', 'app.ticket.id': String(ticket.id) }, 'WARN');
      res.status(409).json({ error: 'Ticket already checked in', ticket });
      return;
    }
    // Conditional update: if the same ticket is scanned at two doors at once, both pass
    // the check above but only one update matches `checked_in_at is null`.
    const { rows: updated } = await query(
      `update tickets set checked_in_at = now(), checked_in_by = $2
       where id = $1 and checked_in_at is null returning checked_in_at as "checkedInAt"`,
      [ticket.id, userId]
    );
    if (!updated[0]) {
      securityEvent(req, 'ticket.checkin_rejected', { 'app.reason': 'already_checked_in', 'app.ticket.id': String(ticket.id) }, 'WARN');
      res.status(409).json({ error: 'Ticket already checked in', ticket });
      return;
    }
    securityEvent(req, 'ticket.checked_in', { 'app.ticket.id': String(ticket.id) });
    res.status(200).json({ ticket: { ...ticket, checkedInAt: updated[0].checkedInAt } });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

// ---------- Guest list (comps, no payment) ----------

async function handleGuests(req, res, business) {
  if (req.method === 'GET') {
    const { jobId } = req.query;
    if (!jobId) { res.status(400).json({ error: 'jobId is required' }); return; }
    const { rows } = await query(
      `select id, name, note, checked_in_at as "checkedInAt" from ticket_guests
       where business_id = $1 and job_id = $2 order by created_at asc`,
      [business.id, jobId]
    );
    res.status(200).json({ guests: rows });
    return;
  }

  if (req.method === 'POST') {
    if (!canEditBusiness(business)) { res.status(403).json({ error: 'Not allowed to manage the guest list' }); return; }
    const { jobId, name, note } = req.body || {};
    if (!jobId || !name || !name.trim()) { res.status(400).json({ error: 'jobId and name are required' }); return; }
    await assertJobInBusiness(jobId, business.id);
    const { rows } = await query(
      `insert into ticket_guests (business_id, job_id, name, note) values ($1, $2, $3, $4)
       returning id, name, note, checked_in_at as "checkedInAt"`,
      [business.id, jobId, name.trim(), (note || '').trim()]
    );
    res.status(200).json({ guest: rows[0] });
    return;
  }

  if (req.method === 'PATCH' && req.query.action === 'checkin') {
    const userId = getUserIdFromRequest(req);
    const { rows } = await query(
      `update ticket_guests set checked_in_at = now(), checked_in_by = $3
       where id = $1 and business_id = $2 and checked_in_at is null
       returning id, name, note, checked_in_at as "checkedInAt"`,
      [req.query.id, business.id, userId]
    );
    if (!rows[0]) {
      securityEvent(req, 'guest.checkin_rejected', { 'app.target.id': String(req.query.id || '') }, 'WARN');
      res.status(409).json({ error: 'Guest not found or already checked in' });
      return;
    }
    securityEvent(req, 'guest.checked_in', { 'app.target.id': String(rows[0].id) });
    res.status(200).json({ guest: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

async function handleGuestItem(req, res, business, id) {
  if (req.method === 'DELETE') {
    if (!canEditBusiness(business)) { res.status(403).json({ error: 'Not allowed to manage the guest list' }); return; }
    const { rowCount } = await query('delete from ticket_guests where id = $1 and business_id = $2', [id, business.id]);
    if (rowCount === 0) { res.status(404).json({ error: 'Not found' }); return; }
    securityEvent(req, 'guest.deleted', { 'app.target.id': String(id) });
    res.status(200).json({ ok: true });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

// ---------- Coupons ----------

async function handleCoupons(req, res, business) {
  if (req.method === 'GET') {
    if (!hasFullAccess(business)) { res.status(403).json({ error: 'Not allowed to view coupons' }); return; }
    const { jobId } = req.query;
    if (!jobId) { res.status(400).json({ error: 'jobId is required' }); return; }
    const { rows } = await query(
      `select id, code, discount_type as "discountType", discount_value as "discountValue", active
       from coupons where business_id = $1 and job_id = $2 order by created_at desc`,
      [business.id, jobId]
    );
    res.status(200).json({ coupons: rows });
    return;
  }

  if (req.method === 'POST') {
    if (!hasFullAccess(business)) { res.status(403).json({ error: 'Not allowed to manage coupons' }); return; }
    const { jobId, code, discountType, discountValue } = req.body || {};
    if (!jobId || !code || !code.trim()) { res.status(400).json({ error: 'jobId and code are required' }); return; }
    const type = discountType === 'amount' ? 'amount' : 'percentage';
    let value = Math.max(0, Math.round(Number(discountValue) || 0));
    if (type === 'percentage') value = Math.min(100, value);
    await assertJobInBusiness(jobId, business.id);
    try {
      const { rows } = await query(
        `insert into coupons (business_id, job_id, code, discount_type, discount_value)
         values ($1, $2, $3, $4, $5)
         returning id, code, discount_type as "discountType", discount_value as "discountValue", active`,
        [business.id, jobId, code.trim().toUpperCase(), type, value]
      );
      securityEvent(req, 'coupon.created', {
        'app.coupon.id': String(rows[0].id),
        'app.coupon.discount_type': type,
        'app.coupon.discount_value': value
      }, type === 'percentage' && value >= 100 ? 'WARN' : 'INFO');
      res.status(200).json({ coupon: rows[0] });
    } catch (err) {
      if (err.code === '23505') { res.status(400).json({ error: 'קוד זה כבר קיים עבור האירוע' }); return; }
      throw err;
    }
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

async function handleCouponItem(req, res, business, id) {
  if (req.method === 'DELETE') {
    if (!hasFullAccess(business)) { res.status(403).json({ error: 'Not allowed to manage coupons' }); return; }
    const { rowCount } = await query('delete from coupons where id = $1 and business_id = $2', [id, business.id]);
    if (rowCount === 0) { res.status(404).json({ error: 'Not found' }); return; }
    securityEvent(req, 'coupon.deleted', { 'app.coupon.id': String(id) });
    res.status(200).json({ ok: true });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

// ---------- Financial summary ----------

function genderCountsFromRows(rows) {
  const counts = { male: 0, female: 0, other: 0 };
  for (const r of rows) {
    const key = r.gender === 'male' || r.gender === 'female' ? r.gender : 'other';
    counts[key] += Number(r.qty) || 0;
  }
  return counts;
}

async function handleSummary(req, res, business) {
  if (!hasFullAccess(business)) { res.status(403).json({ error: 'Not allowed to view tickets' }); return; }
  const { jobId } = req.query;

  // Bulk mode (no jobId): one lightweight summary per job, for inline stats on event cards.
  if (!jobId) {
    const [jobsRes, genderRes] = await Promise.all([
      query(
        `select o.job_id as "jobId",
           coalesce(sum(o.gross_amount_cents) filter (where o.status = 'confirmed'), 0)::int as "grossCents",
           coalesce(sum(t.cnt) filter (where o.status = 'confirmed'), 0)::int as "ticketsSold",
           coalesce(sum(o.quantity) filter (where o.status = 'pending'), 0)::int as "pendingCount"
         from ticket_orders o
         left join lateral (select count(*) cnt from tickets where order_id = o.id) t on true
         where o.business_id = $1
         group by o.job_id`,
        [business.id]
      ),
      query(
        `select job_id as "jobId", buyer_gender as gender, sum(quantity) as qty
         from ticket_orders where business_id = $1 and status = 'confirmed'
         group by job_id, buyer_gender`,
        [business.id]
      )
    ]);
    const genderByJob = {};
    for (const r of genderRes.rows) {
      if (!genderByJob[r.jobId]) genderByJob[r.jobId] = [];
      genderByJob[r.jobId].push(r);
    }
    const summaries = jobsRes.rows.map(r => ({
      jobId: r.jobId,
      grossRevenue: r.grossCents / 100,
      ticketsSold: r.ticketsSold,
      pendingCount: r.pendingCount,
      genderCounts: genderCountsFromRows(genderByJob[r.jobId] || [])
    }));
    res.status(200).json({ summaries });
    return;
  }

  const [ordersAgg, soldAgg, pendingAgg, genderAgg, expensesAgg, ageAgg, staffAgg] = await Promise.all([
    query(
      `select
         coalesce(sum(gross_amount_cents) filter (where status = 'confirmed'), 0)::int as gross,
         coalesce(sum(platform_fee_cents) filter (where status = 'confirmed'), 0)::int as fee,
         count(*) filter (where status = 'cancelled') as cancelled,
         count(*) filter (where status = 'refunded') as refunded
       from ticket_orders where business_id = $1 and job_id = $2`,
      [business.id, jobId]
    ),
    query(
      `select count(*)::int as sold from tickets t
       join ticket_categories c on c.id = t.ticket_category_id
       where c.business_id = $1 and c.job_id = $2`,
      [business.id, jobId]
    ),
    query(
      `select coalesce(sum(quantity), 0)::int as pending from ticket_orders
       where business_id = $1 and job_id = $2 and status = 'pending'`,
      [business.id, jobId]
    ),
    query(
      `select buyer_gender as gender, sum(quantity) as qty from ticket_orders
       where business_id = $1 and job_id = $2 and status = 'confirmed' group by buyer_gender`,
      [business.id, jobId]
    ),
    query('select coalesce(sum(amount), 0)::float8 as total from expenses where business_id = $1 and job_id = $2', [business.id, jobId]),
    query(
      `select avg(buyer_age)::float8 as "averageAge" from ticket_orders
       where business_id = $1 and job_id = $2 and status = 'confirmed' and buyer_age is not null`,
      [business.id, jobId]
    ),
    query(
      `select coalesce(s.name, 'ללא שיוך') as "staffName", sum(o.quantity)::int as qty
       from ticket_orders o
       left join staff s on s.id = o.sold_by_staff_id
       where o.business_id = $1 and o.job_id = $2 and o.status = 'confirmed'
       group by s.name order by qty desc`,
      [business.id, jobId]
    )
  ]);

  const gross = ordersAgg.rows[0].gross;
  const fee = ordersAgg.rows[0].fee;
  const grossRevenue = gross / 100;
  const platformFee = fee / 100;
  const netRevenue = gross / 100; // the fee is paid by the buyers, on top of the tickets
  const expensesTotal = expensesAgg.rows[0].total;

  res.status(200).json({
    summary: {
      grossRevenue,
      platformFee,
      netRevenue,
      expensesTotal,
      profit: netRevenue - expensesTotal,
      ticketsSold: soldAgg.rows[0].sold,
      pendingCount: pendingAgg.rows[0].pending,
      genderCounts: genderCountsFromRows(genderAgg.rows),
      ordersCancelled: Number(ordersAgg.rows[0].cancelled),
      ordersRefunded: Number(ordersAgg.rows[0].refunded),
      averageAge: ageAgg.rows[0].averageAge,
      staffBreakdown: staffAgg.rows.map(r => ({ staffName: r.staffName, qty: Number(r.qty) }))
    }
  });
}

// ---------- Artists ----------
// Edited the same way as a quote's line items: the whole lineup for an event is replaced as
// one batch on save rather than CRUD-ing individual rows, matching that editing UX.

async function handleArtists(req, res, business) {
  const { jobId } = req.query;
  if (!jobId) { res.status(400).json({ error: 'jobId is required' }); return; }

  if (req.method === 'GET') {
    const { rows } = await query(
      `select id, name, note, photo_data_url as "photoDataUrl", links, start_time as "startTime"
       from event_artists where business_id = $1 and job_id = $2 order by sort_order asc, created_at asc`,
      [business.id, jobId]
    );
    res.status(200).json({ artists: rows });
    return;
  }

  if (req.method === 'PUT') {
    if (!canEditBusiness(business)) { res.status(403).json({ error: 'Not allowed to manage artists' }); return; }
    const artists = Array.isArray(req.body?.artists) ? req.body.artists : [];
    for (const a of artists) {
      const photoError = checkImage(a && a.photoDataUrl, MAX_PHOTO_BYTES, 'Photo');
      if (photoError) { res.status(400).json({ error: photoError }); return; }
    }
    await assertJobInBusiness(jobId, business.id);
    const saved = await withTransaction(async (client) => {
      await client.query('delete from event_artists where job_id = $1 and business_id = $2', [jobId, business.id]);
      const inserted = [];
      for (let i = 0; i < artists.length; i++) {
        const a = artists[i];
        if (!a.name || !a.name.trim()) continue;
        const { rows } = await client.query(
          `insert into event_artists (business_id, job_id, name, photo_data_url, links, sort_order, start_time, note)
           values ($1, $2, $3, $4, $5, $6, $7, $8)
           returning id, name, note, photo_data_url as "photoDataUrl", links, start_time as "startTime"`,
          [business.id, jobId, a.name.trim(), a.photoDataUrl || null, JSON.stringify((a.links || []).filter(Boolean)), i, a.startTime || null, String(a.note || '').trim().slice(0, 120)]
        );
        inserted.push(rows[0]);
      }
      return inserted;
    });
    res.status(200).json({ artists: saved });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

module.exports = withTracing('staff', async (req, res) => {
  // What buyers see and send, without signing in: the event's page, its pictures and ticket orders.
  if (eventPages.PUBLIC_RESOURCES.includes(req.query.resource)) {
    await eventPages.handlePublic(req, res);
    return;
  }

  const userId = getUserIdFromRequest(req);
  if (!userId) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  // Checked before any SQL: a non-uuid id can't match a row, and Postgres would reject it
  // with a 500. Any id that's present counts, even an empty one: guest check-in passes
  // req.query.id straight to SQL. jobId and orderId filter ticketing reads; they're only
  // checked when non-empty, because an empty one is never sent to SQL (it means "all events").
  const { id, resource, jobId, orderId } = req.query;
  if ((id !== undefined && !isUuid(id)) || (jobId && !isUuid(jobId)) || (orderId && !isUuid(orderId))) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  const business = await getBusinessForUser(userId, getActiveBusinessIdFromRequest(req));
  setRequestIdentity(req, { userId, business });
  if (!business) {
    res.status(404).json({ error: 'No business found for this user' });
    return;
  }

  if (resource === 'shifts') {
    if (id) return handleShiftsItem(req, res, business, id);
    return handleShiftsCollection(req, res, business);
  }
  if (eventPages.TEAM_RESOURCES.includes(resource)) {
    await eventPages.handleTeam(req, res, business);
    return;
  }
  if (resource === 'categories' || resource === 'orders' || resource === 'tickets' ||
      resource === 'guests' || resource === 'coupons' || resource === 'summary' || resource === 'artists') {
    try {
      if (resource === 'categories') {
        if (id) return await handleCategoryItem(req, res, business, id);
        return await handleCategories(req, res, business);
      }
      if (resource === 'orders') {
        if (id) return await handleOrderItem(req, res, business, id);
        return await handleOrders(req, res, business);
      }
      if (resource === 'tickets') return await handleTickets(req, res, business);
      if (resource === 'guests') {
        if (id && req.method === 'DELETE') return await handleGuestItem(req, res, business, id);
        return await handleGuests(req, res, business);
      }
      if (resource === 'coupons') {
        if (id) return await handleCouponItem(req, res, business, id);
        return await handleCoupons(req, res, business);
      }
      if (resource === 'artists') return await handleArtists(req, res, business);
      return await handleSummary(req, res, business);
    } catch (err) {
      if (err instanceof HttpError) { res.status(err.status).json({ error: err.message }); return; }
      throw err;
    }
  }

  if (id) return handleItem(req, res, business, id);
  return handleCollection(req, res, business);
});
