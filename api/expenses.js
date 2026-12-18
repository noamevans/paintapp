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
      'select id, description, amount, date, category from expenses where business_id = $1 order by created_at asc',
      [business.id]
    );
    res.status(200).json({ expenses: rows });
    return;
  }

  if (req.method === 'POST') {
    const { description, amount, date, category } = req.body || {};
    if (!description || !description.trim()) {
      res.status(400).json({ error: 'Description is required' });
      return;
    }
    if (!date) {
      res.status(400).json({ error: 'Date is required' });
      return;
    }
    const { rows } = await query(
      `insert into expenses (business_id, description, amount, date, category) values ($1, $2, $3, $4, $5)
       returning id, description, amount, date, category`,
      [business.id, description.trim(), Number(amount) || 0, date, category || null]
    );
    res.status(200).json({ expense: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
};
