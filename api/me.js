const { query, healthQuery } = require('./_lib/db');
const { getUserIdFromRequest, getActiveBusinessIdFromRequest } = require('./_lib/session');
const { getBusinessForUser, iconUrl } = require('./_lib/business');
const { canUseMessages } = require('./_lib/permissions');
const { withTracing, setRequestIdentity } = require('./_lib/telemetry');
const { handleVercelDrain } = require('./_lib/vercel-drain');
const { handleMessaging, messagingEnabled, RESOURCES: MESSAGING_RESOURCES } = require('./_lib/messaging/api');

// Public uptime probe target (/api/health is rewritten here). Lives inside this
// function instead of its own file to stay within Vercel Hobby's 12-function limit.
async function handleHealth(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const started = Date.now();
  try {
    await healthQuery('select 1');
    res.status(200).json({ ok: true, db: 'ok', dbLatencyMs: Date.now() - started });
  } catch (err) {
    console.error('health check failed:', err.message);
    res.status(503).json({ ok: false, db: 'error' });
  }
}

module.exports = withTracing('me', async (req, res) => {
  if (req.query && req.query.resource === 'health') {
    await handleHealth(req, res);
    return;
  }
  // Vercel log drain receiver (/api/vercel-drain), see api/_lib/vercel-drain.js.
  if (req.query && req.query.resource === 'vercel-drain') {
    await handleVercelDrain(req, res);
    return;
  }
  // Customer conversations, see api/_lib/messaging/api.js.
  if (req.query && MESSAGING_RESOURCES.includes(req.query.resource)) {
    await handleMessaging(req, res);
    return;
  }

  const userId = getUserIdFromRequest(req);
  if (!userId) {
    res.status(200).json({ user: null, business: null });
    return;
  }

  const { rows: userRows } = await query(
    'select id, email, name, picture, is_super_admin as "isSuperAdmin" from users where id = $1',
    [userId]
  );
  const user = userRows[0] || null;
  if (!user) {
    res.status(200).json({ user: null, business: null });
    return;
  }

  // Fire-and-forget: powers the admin dashboard's "active now" count. Must never block or
  // fail the real response.
  query('update users set last_seen_at = now() where id = $1', [userId]).catch(() => {});

  const business = await getBusinessForUser(userId, getActiveBusinessIdFromRequest(req));
  setRequestIdentity(req, { userId, business });

  // Whether to show the inbox. The messaging API checks this again on every request.
  if (business) business.messagingEnabled = canUseMessages(business) && await messagingEnabled(business.id);

  if (business) business.iconUrl = iconUrl(business);
  res.status(200).json({ user, business });
});
