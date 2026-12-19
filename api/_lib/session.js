// Server-side sessions. The cookie holds a random token that means nothing by itself; the
// `sessions` table (scripts/migrate.js) stores only its SHA-256, the user, the active
// business, and when it ends. That makes sessions revocable: logging out ends this session
// on the server, and "sign out everywhere" ends all of the user's sessions at once.
//
// A session ends when it is revoked, after IDLE_DAYS without use (sliding), or ABSOLUTE_DAYS
// after sign-in, whichever comes first.
const crypto = require('crypto');
const { query } = require('./db');

const COOKIE_NAME = 'sid';
// The signed-JWT cookie used before server-side sessions. It's ignored and cleared at sign-in.
const LEGACY_COOKIE_NAME = 'session';
const IDLE_DAYS = 30;
const ABSOLUTE_DAYS = 90;
// Extend expires_at at most this often, so a busy session doesn't write on every request.
const TOUCH_AFTER_MS = 60 * 60 * 1000;
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/; // 32 random bytes, base64url

function parseCookies(req) {
  const header = req.headers && req.headers.cookie;
  const cookies = {};
  if (!header) return cookies;
  header.split(';').forEach(pair => {
    const idx = pair.indexOf('=');
    if (idx === -1) return;
    const key = pair.slice(0, idx).trim();
    const value = pair.slice(idx + 1).trim();
    try {
      cookies[key] = decodeURIComponent(value);
    } catch (e) {
      // Malformed %-encoding (in any cookie, ours or not) must not crash the request.
      cookies[key] = value;
    }
  });
  return cookies;
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function cookieHeader(name, value, maxAgeSeconds) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAgeSeconds}`;
}

function setCookies(res, cookies) {
  res.setHeader('Set-Cookie', cookies);
}

// A cookie was present but no live session matched it. Reported once per request.
function reportInvalidSession(req, reason) {
  try {
    // Required lazily so this module doesn't change telemetry's load order (db.js loads it first).
    const { securityEvent } = require('./telemetry');
    // `unknown` is a well-formed token that was never issued (or was deleted long after it
    // ended): the closest thing to a forged cookie, so it's the one that alerts.
    securityEvent(req, 'session.invalid', { 'app.reason': reason }, reason === 'unknown' ? 'ERROR' : 'WARN');
  } catch (e) {
    // Monitoring is best-effort.
  }
}

async function loadSession(req) {
  const token = parseCookies(req)[COOKIE_NAME];
  if (!token) return null;
  if (!TOKEN_PATTERN.test(token)) {
    reportInvalidSession(req, 'malformed');
    return null;
  }
  const { rows } = await query(
    `select id, user_id, business_id, last_seen_at, revoked_at,
            expires_at <= now() or created_at <= now() - make_interval(days => $2) as expired
     from sessions where token_hash = $1`,
    [hashToken(token), ABSOLUTE_DAYS]
  );
  const row = rows[0];
  if (!row) {
    reportInvalidSession(req, 'unknown');
    return null;
  }
  if (row.revoked_at) {
    reportInvalidSession(req, 'revoked');
    return null;
  }
  if (row.expired) {
    reportInvalidSession(req, 'expired');
    return null;
  }

  if (Date.now() - new Date(row.last_seen_at).getTime() > TOUCH_AFTER_MS) {
    // Awaited, so the write finishes before the function can be suspended (it runs at most
    // once an hour per session). A failure only skips this renewal; it never fails the request.
    await query(
      `update sessions set last_seen_at = now(),
         expires_at = least(now() + make_interval(days => $2), created_at + make_interval(days => $3))
       where id = $1`,
      [row.id, IDLE_DAYS, ABSOLUTE_DAYS]
    ).catch(() => {});
  }
  req.securityIdentity = { ...(req.securityIdentity || {}), userId: row.user_id };
  return { id: row.id, userId: row.user_id, businessId: row.business_id };
}

// The current session, or null. Looked up once per request, however many helpers ask.
function getSession(req) {
  if (!req.sessionPromise) req.sessionPromise = loadSession(req);
  return req.sessionPromise;
}

async function getUserIdFromRequest(req) {
  const session = await getSession(req);
  return session ? session.userId : null;
}

// The active business a multi-business user last switched to: a hint only. Every caller
// still re-checks membership via business_members before trusting it (see getBusinessForUser).
async function getActiveBusinessIdFromRequest(req) {
  const session = await getSession(req);
  return session ? session.businessId : null;
}

// Signs the user in: a new session (never a reused one), its cookie, and the old JWT cookie cleared.
// If the browser already carried a session cookie, that session is revoked in the same statement:
// the new cookie overwrites it here, but a stolen copy of the old one must not stay valid.
// Other devices' sessions are untouched.
async function startSession(req, res, userId, businessId = null) {
  const token = crypto.randomBytes(32).toString('base64url');
  const previous = parseCookies(req)[COOKIE_NAME];
  const previousHash = previous && TOKEN_PATTERN.test(previous) ? hashToken(previous) : null;
  const { rows } = await query(
    `with superseded as (
       update sessions set revoked_at = now()
       where $5::text is not null and token_hash = $5 and revoked_at is null
     )
     insert into sessions (token_hash, user_id, business_id, expires_at)
     values ($1, $2, $3, now() + make_interval(days => $4))
     returning id`,
    [hashToken(token), userId, businessId, IDLE_DAYS, previousHash]
  );
  req.sessionPromise = Promise.resolve({ id: rows[0].id, userId, businessId });
  setCookies(res, [
    cookieHeader(COOKIE_NAME, token, ABSOLUTE_DAYS * 24 * 60 * 60),
    cookieHeader(LEGACY_COOKIE_NAME, '', 0)
  ]);
}

// Records which business the user is working in. Returns false when there's no session.
async function setActiveBusiness(req, businessId) {
  const session = await getSession(req);
  if (!session) return false;
  await query('update sessions set business_id = $2 where id = $1', [session.id, businessId]);
  session.businessId = businessId;
  return true;
}

// Ends this session, or with `everywhere` every live session of this user, and clears the cookies.
// Returns how many sessions were revoked.
async function endSession(req, res, { everywhere = false } = {}) {
  const session = await getSession(req);
  let revoked = 0;
  if (session) {
    const result = everywhere
      ? await query('update sessions set revoked_at = now() where user_id = $1 and revoked_at is null', [session.userId])
      : await query('update sessions set revoked_at = now() where id = $1 and revoked_at is null', [session.id]);
    revoked = result.rowCount;
  }
  req.sessionPromise = Promise.resolve(null);
  setCookies(res, [cookieHeader(COOKIE_NAME, '', 0), cookieHeader(LEGACY_COOKIE_NAME, '', 0)]);
  return { session, revoked };
}

// Housekeeping for the scheduled job: drop sessions that ended long enough ago that no browser
// can still hold their cookie (it expires ABSOLUTE_DAYS after sign-in).
async function deleteEndedSessions() {
  const { rowCount } = await query(
    `delete from sessions where created_at < now() - make_interval(days => $1)`,
    [ABSOLUTE_DAYS + 1]
  );
  return rowCount;
}

module.exports = {
  getSession,
  getUserIdFromRequest,
  getActiveBusinessIdFromRequest,
  startSession,
  setActiveBusiness,
  endSession,
  deleteEndedSessions,
  hashToken,
  COOKIE_NAME,
  IDLE_DAYS,
  ABSOLUTE_DAYS
};
