const jwt = require('jsonwebtoken');

const COOKIE_NAME = 'session';
const MAX_AGE_SECONDS = 60 * 60 * 24 * 30; // 30 days

function parseCookies(req) {
  const header = req.headers.cookie;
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

function setSessionCookie(res, userId, businessId) {
  const payload = businessId ? { userId, businessId } : { userId };
  const token = jwt.sign(payload, process.env.SESSION_SECRET, { expiresIn: MAX_AGE_SECONDS });
  const cookie = [
    `${COOKIE_NAME}=${token}`,
    'Path=/',
    'HttpOnly',
    'Secure',
    'SameSite=Lax',
    `Max-Age=${MAX_AGE_SECONDS}`
  ].join('; ');
  res.setHeader('Set-Cookie', cookie);
}

function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`);
}

function getSessionPayload(req) {
  const cookies = parseCookies(req);
  const token = cookies[COOKIE_NAME];
  if (!token) return null;
  try {
    const payload = jwt.verify(token, process.env.SESSION_SECRET);
    req.securityIdentity = { ...(req.securityIdentity || {}), userId: payload.userId };
    return payload;
  } catch (e) {
    reportInvalidSession(req, e);
    return null;
  }
}

// A session cookie was present but didn't verify. Expired is routine; a bad
// signature means someone tampered with or forged the cookie. getSessionPayload
// runs more than once per request (user id, active business), so report once.
function reportInvalidSession(req, err) {
  if (req.sessionInvalidReported) return;
  req.sessionInvalidReported = true;
  try {
    let reason = 'malformed';
    if (err && err.name === 'TokenExpiredError') reason = 'expired';
    else if (err && err.message === 'invalid signature') reason = 'bad_signature';
    // Required lazily so this module doesn't change telemetry's load order (db.js loads it first).
    const { securityEvent } = require('./telemetry');
    securityEvent(req, 'session.invalid', { 'app.reason': reason }, reason === 'bad_signature' ? 'ERROR' : 'WARN');
  } catch (e) {
    // Monitoring is best-effort.
  }
}

function getUserIdFromRequest(req) {
  return getSessionPayload(req)?.userId || null;
}

// The active business a multi-business user last switched to — a hint only; every caller
// still re-checks membership via business_members before trusting it (see getBusinessForUser).
function getActiveBusinessIdFromRequest(req) {
  return getSessionPayload(req)?.businessId || null;
}

module.exports = { setSessionCookie, clearSessionCookie, getUserIdFromRequest, getActiveBusinessIdFromRequest };
