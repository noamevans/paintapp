const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');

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
