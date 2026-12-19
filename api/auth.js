const { OAuth2Client } = require('google-auth-library');
const { query } = require('./_lib/db');
const { setSessionCookie, clearSessionCookie } = require('./_lib/session');
const { withTracing } = require('./_lib/telemetry');

const client = new OAuth2Client();

async function handleGoogle(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const { credential } = req.body || {};
  if (!credential) {
    res.status(400).json({ error: 'Missing credential' });
    return;
  }

  let payload;
  try {
    const ticket = await client.verifyIdToken({
      idToken: credential,
      audience: process.env.GOOGLE_CLIENT_ID
    });
    payload = ticket.getPayload();
  } catch (e) {
    res.status(401).json({ error: 'Invalid Google credential' });
    return;
  }

  const { sub, email, name, picture } = payload;

  const { rows } = await query(
    `insert into users (google_sub, email, name, picture)
     values ($1, $2, $3, $4)
     on conflict (google_sub) do update set email = excluded.email, name = excluded.name, picture = excluded.picture
     returning id`,
    [sub, email, name, picture]
  );

  const userId = rows[0].id;
  setSessionCookie(res, userId);
  res.status(200).json({ ok: true });
}

function handleLogout(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  clearSessionCookie(res);
  res.status(200).json({ ok: true });
}

module.exports = withTracing('auth', async (req, res) => {
  const action = req.query.action;
  if (action === 'google') return handleGoogle(req, res);
  if (action === 'logout') return handleLogout(req, res);
  res.status(404).json({ error: 'Not found' });
});
