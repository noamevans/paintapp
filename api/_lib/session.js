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
    cookies[key] = decodeURIComponent(value);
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
    return jwt.verify(token, process.env.SESSION_SECRET);
  } catch (e) {
    return null;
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
