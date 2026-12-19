const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');
const { withTracing } = require('./_lib/telemetry');

module.exports = withTracing('push', async (req, res) => {
  const userId = await getUserIdFromRequest(req);
  if (!userId) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const action = req.query.action;

  if (action === 'subscribe') {
    const { endpoint, keys } = req.body || {};
    if (!endpoint || !keys || !keys.p256dh || !keys.auth) {
      res.status(400).json({ error: 'Invalid subscription' });
      return;
    }
    await query(
      `insert into push_subscriptions (user_id, endpoint, p256dh, auth, user_agent)
       values ($1, $2, $3, $4, $5)
       on conflict (endpoint) do update
         set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, user_agent = excluded.user_agent`,
      [userId, endpoint, keys.p256dh, keys.auth, req.headers['user-agent'] || null]
    );
    res.status(200).json({ ok: true });
    return;
  }

  if (action === 'unsubscribe') {
    const { endpoint } = req.body || {};
    if (!endpoint) {
      res.status(400).json({ error: 'endpoint is required' });
      return;
    }
    await query('delete from push_subscriptions where endpoint = $1 and user_id = $2', [endpoint, userId]);
    res.status(200).json({ ok: true });
    return;
  }

  res.status(404).json({ error: 'Not found' });
});
