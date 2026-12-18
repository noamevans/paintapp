const { query } = require('../_lib/db');
const { getUserIdFromRequest } = require('../_lib/session');
const { getBusinessForUser } = require('../_lib/business');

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
};
