const { query } = require('../_lib/db');
const { getUserIdFromRequest } = require('../_lib/session');

module.exports = async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const { endpoint } = req.body || {};
  if (!endpoint) {
    res.status(400).json({ error: 'endpoint is required' });
    return;
  }

  await query('delete from push_subscriptions where endpoint = $1 and user_id = $2', [endpoint, userId]);
  res.status(200).json({ ok: true });
};
