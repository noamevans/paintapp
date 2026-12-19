const { OAuth2Client } = require('google-auth-library');
const { query } = require('./_lib/db');
const { startSession, endSession, COOKIE_NAME } = require('./_lib/session');
const { withTracing, securityEvent, setRequestIdentity } = require('./_lib/telemetry');

const client = new OAuth2Client();

async function handleGoogle(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  const { credential } = req.body || {};
  if (!credential) {
    securityEvent(req, 'auth.login.failure', { 'app.reason': 'missing_credential' }, 'WARN');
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
    securityEvent(req, 'auth.login.failure', { 'app.reason': 'invalid_credential' }, 'WARN');
    res.status(401).json({ error: 'Invalid Google credential' });
    return;
  }

  const { sub, email, name, picture } = payload;

  const { rows } = await query(
    `insert into users (google_sub, email, name, picture)
     values ($1, $2, $3, $4)
     on conflict (google_sub) do update set email = excluded.email, name = excluded.name, picture = excluded.picture
     returning id, (xmax = 0) as inserted`,
    [sub, email, name, picture]
  );

  const userId = rows[0].id;
  setRequestIdentity(req, { userId });
  securityEvent(req, 'auth.login.success', { 'app.new_user': !!rows[0].inserted });
  await startSession(req, res, userId);
  res.status(200).json({ ok: true });
}

// Ends this device's session, or with { everywhere: true } every session of this user
// (for a lost phone or a shared computer). Logging out always clears the cookie, even when
// the session lookup fails.
async function handleLogout(req, res) {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const everywhere = !!(req.body && req.body.everywhere === true);
  let revoked = 0;
  let session = null;
  try {
    ({ session, revoked } = await endSession(req, res, { everywhere }));
  } catch (e) {
    // Revoking failed (e.g. the database is down): still clear this browser's cookie, and
    // report the failure, since the session stays live on the server.
    res.setHeader('Set-Cookie', [`${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`]);
    securityEvent(req, 'auth.logout', { 'app.everywhere': everywhere, 'app.revoke_failed': true }, 'ERROR');
    res.status(500).json({ error: 'Could not end the session on the server' });
    return;
  }
  if (everywhere && !session) {
    // This browser's own session had already ended (expired or revoked), so we can't tell whose
    // sessions to end. Reporting success here would leave the user's other devices signed in.
    // The cookie is cleared; the user signs in again and retries.
    res.status(401).json({ error: 'Sign in again to sign out of all devices', reason: 'no_session' });
    return;
  }
  securityEvent(req, 'auth.logout', { 'app.everywhere': everywhere, 'app.sessions_revoked': revoked });
  res.status(200).json({ ok: true, revoked });
}

module.exports = withTracing('auth', async (req, res) => {
  const action = req.query.action;
  if (action === 'google') return handleGoogle(req, res);
  if (action === 'logout') return handleLogout(req, res);
  res.status(404).json({ error: 'Not found' });
});
