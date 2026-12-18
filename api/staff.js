const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');
const { isAdmin, canManageShifts } = require('./_lib/permissions');
const { withTracing } = require('./_lib/telemetry');

const SHIFT_FIELDS = `id, staff_id as "staffId", clock_in as "clockIn", clock_out as "clockOut"`;
const SHIFT_SELECT = `sh.id, sh.staff_id as "staffId", sh.clock_in as "clockIn", sh.clock_out as "clockOut"`;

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
    const { rowCount } = await query('delete from staff where id = $1 and business_id = $2', [id, business.id]);
    if (rowCount === 0) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    await query('update jobs set staff_ids = staff_ids - $1 where business_id = $2', [id, business.id]);
    await query('update reminders set staff_id = null where staff_id = $1 and business_id = $2', [id, business.id]);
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
      const { rows: staffRows } = await query('select id from staff where id = $1 and business_id = $2', [staffId, business.id]);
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
    res.status(200).json({ ok: true });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

module.exports = withTracing('staff', async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  const business = await getBusinessForUser(userId);
  if (!business) {
    res.status(404).json({ error: 'No business found for this user' });
    return;
  }

  const { id, resource } = req.query;
  if (resource === 'shifts') {
    if (id) return handleShiftsItem(req, res, business, id);
    return handleShiftsCollection(req, res, business);
  }

  if (id) return handleItem(req, res, business, id);
  return handleCollection(req, res, business);
});
