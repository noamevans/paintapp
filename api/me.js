const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');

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

  const { rows: businessRows } = await query(
    'select id, name, address, phone, logo_data_url from businesses where owner_user_id = $1',
    [userId]
  );
  const business = businessRows[0] || null;

  res.status(200).json({ user, business });
};
