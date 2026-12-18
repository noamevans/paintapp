const { query } = require('./_lib/db');
const { getUserIdFromRequest, getActiveBusinessIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');

module.exports = async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    res.status(200).json({ user: null, business: null });
    return;
  }

  const { rows: userRows } = await query(
    'select id, email, name, picture from users where id = $1',
    [userId]
  );
  const user = userRows[0] || null;
  if (!user) {
    res.status(200).json({ user: null, business: null });
    return;
  }

  const business = await getBusinessForUser(userId, getActiveBusinessIdFromRequest(req));

  res.status(200).json({ user, business });
};
