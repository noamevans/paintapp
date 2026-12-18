const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');

const JOB_SELECT = `id, title, description, location, contact_name as "contactName",
  contact_phone as "contactPhone", date, time, price::float8 as price, status, staff_ids as "staffIds"`;

async function handleCollection(req, res, business) {
  if (req.method === 'GET') {
    const { rows } = await query(
      `select ${JOB_SELECT} from jobs where business_id = $1 order by created_at asc`,
      [business.id]
    );
    res.status(200).json({ jobs: rows });
    return;
  }

  if (req.method === 'POST') {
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
        Number(price) || 0,
        JSON.stringify(staffIds || [])
      ]
    );
    res.status(200).json({ job: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

async function handleItem(req, res, business, id) {
  if (req.method === 'DELETE') {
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
    const { title, description, location, contactName, contactPhone, date, time, price, staffIds } = req.body || {};
    if (!title || !title.trim()) {
      res.status(400).json({ error: 'Title is required' });
      return;
    }
    const { rows } = await query(
      `update jobs set title = $3, description = $4, location = $5, contact_name = $6, contact_phone = $7,
         date = $8, time = $9, price = $10, staff_ids = $11, notified_5d = false, notified_1d = false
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
        JSON.stringify(staffIds || [])
      ]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.status(200).json({ job: rows[0] });
    return;
  }

  if (req.method === 'PATCH') {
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
    res.status(200).json({ job: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

module.exports = async (req, res) => {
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
};
