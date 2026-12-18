const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');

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
};
