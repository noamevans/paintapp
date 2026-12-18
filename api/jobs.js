const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');
const { hasFullAccess, canEditBusiness } = require('./_lib/permissions');
const { withTracing } = require('./_lib/telemetry');

const JOB_SELECT = `id, title, description, location, contact_name as "contactName",
  contact_phone as "contactPhone", date, time, price::float8 as price, status, staff_ids as "staffIds"`;

function maskPrice(rowOrRows, business) {
  if (hasFullAccess(business)) return rowOrRows;
  if (Array.isArray(rowOrRows)) return rowOrRows.map(r => ({ ...r, price: null }));
  return rowOrRows ? { ...rowOrRows, price: null } : rowOrRows;
}

async function handleCollection(req, res, business) {
  if (req.method === 'GET') {
    const { rows } = await query(
      `select ${JOB_SELECT} from jobs where business_id = $1 order by created_at asc`,
      [business.id]
    );
    res.status(200).json({ jobs: maskPrice(rows, business) });
    return;
  }

  if (req.method === 'POST') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to create projects' });
      return;
    }
    const { title, description, location, contactName, contactPhone, date, time, price, staffIds } = req.body || {};
    if (!title || !title.trim()) {
      res.status(400).json({ error: 'Title is required' });
      return;
    }
    const { rows } = await query(
      `insert into jobs (business_id, title, description, location, contact_name, contact_phone, date, time, price, staff_ids)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       returning ${JOB_SELECT}`,
      [
        business.id,
        title.trim(),
        (description || '').trim(),
        (location || '').trim(),
        (contactName || '').trim(),
        (contactPhone || '').trim(),
        date || null,
        time || '',
        hasFullAccess(business) ? (Number(price) || 0) : 0,
        JSON.stringify(staffIds || [])
      ]
    );
    res.status(200).json({ job: maskPrice(rows[0], business) });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

async function handleItem(req, res, business, id) {
  if (req.method === 'DELETE') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to delete projects' });
      return;
    }
    const { rowCount } = await query('delete from jobs where id = $1 and business_id = $2', [id, business.id]);
    if (rowCount === 0) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    await query('delete from reminders where job_id = $1 and business_id = $2', [id, business.id]);
    res.status(200).json({ ok: true });
    return;
  }

  if (req.method === 'PUT') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to edit projects' });
      return;
    }
    const { title, description, location, contactName, contactPhone, date, time, price, staffIds } = req.body || {};
    if (!title || !title.trim()) {
      res.status(400).json({ error: 'Title is required' });
      return;
    }
    const { rows } = await query(
      `update jobs set title = $3, description = $4, location = $5, contact_name = $6, contact_phone = $7,
         date = $8, time = $9, price = case when $12 then $10 else price end, staff_ids = $11,
         notified_5d = false, notified_1d = false
       where id = $1 and business_id = $2
       returning ${JOB_SELECT}`,
      [
        id,
        business.id,
        title.trim(),
        (description || '').trim(),
        (location || '').trim(),
        (contactName || '').trim(),
        (contactPhone || '').trim(),
        date || null,
        time || '',
        Number(price) || 0,
        JSON.stringify(staffIds || []),
        hasFullAccess(business)
      ]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.status(200).json({ job: maskPrice(rows[0], business) });
    return;
  }

  if (req.method === 'PATCH') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to edit projects' });
      return;
    }
    const { status, staffIds } = req.body || {};
    const sets = [];
    const params = [id, business.id];
    if (status !== undefined) {
      params.push(status);
      sets.push(`status = $${params.length}`);
    }
    if (staffIds !== undefined) {
      params.push(JSON.stringify(staffIds));
      sets.push(`staff_ids = $${params.length}`);
    }
    if (sets.length === 0) {
      res.status(400).json({ error: 'Nothing to update' });
      return;
    }
    const { rows } = await query(
      `update jobs set ${sets.join(', ')} where id = $1 and business_id = $2 returning ${JOB_SELECT}`,
      params
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.status(200).json({ job: maskPrice(rows[0], business) });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

module.exports = withTracing('jobs', async (req, res) => {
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

  const { id } = req.query;
  if (id) return handleItem(req, res, business, id);
  return handleCollection(req, res, business);
});
