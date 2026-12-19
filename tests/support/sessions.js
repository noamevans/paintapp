// Creates a server-side session row for a test user, the way api/_lib/session.js does at
// sign-in, and returns the Cookie header value that authenticates as that user.
const crypto = require('crypto');
const { hashToken, COOKIE_NAME, IDLE_DAYS } = require('../../api/_lib/session');

async function createTestSession(pool, userId, { businessId = null, token } = {}) {
  const value = token || crypto.randomBytes(32).toString('base64url');
  await pool.query(
    `insert into sessions (token_hash, user_id, business_id, expires_at)
     values ($1, $2, $3, now() + make_interval(days => $4))
     on conflict (token_hash) do update set user_id = excluded.user_id, business_id = excluded.business_id,
       expires_at = excluded.expires_at, revoked_at = null, created_at = now(), last_seen_at = now()`,
    [hashToken(value), userId, businessId, IDLE_DAYS]
  );
  return { token: value, cookie: `${COOKIE_NAME}=${value}` };
}

module.exports = { createTestSession };
