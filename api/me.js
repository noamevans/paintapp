const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');
const { withTracing } = require('./_lib/telemetry');

const HEALTH_DB_TIMEOUT_MS = 3000;

// Public uptime probe target (/api/health is rewritten here). Lives inside this
// function instead of its own file to stay within Vercel Hobby's 12-function limit.
async function handleHealth(res) {
  res.setHeader('Cache-Control', 'no-store');
  const started = Date.now();
  let timer;
  try {
    await Promise.race([
      query('select 1'),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('db timeout')), HEALTH_DB_TIMEOUT_MS);
      })
    ]);
    res.status(200).json({ ok: true, db: 'ok', dbLatencyMs: Date.now() - started });
  } catch (err) {
    console.error('health check failed:', err.message);
    res.status(503).json({ ok: false, db: 'error' });
  } finally {
    clearTimeout(timer);
  }
}

module.exports = withTracing('me', async (req, res) => {
  if (req.query && req.query.resource === 'health') {
    await handleHealth(res);
    return;
  }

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

  const business = await getBusinessForUser(userId);

  res.status(200).json({ user, business });
});
