const crypto = require('crypto');
const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');

const ALLOWED_ROLES = new Set(['partner']); // worker/manager invites aren't supported yet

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

  const business = await getBusinessForUser(userId);
  if (!business) {
    res.status(404).json({ error: 'No business found for this user' });
    return;
  }

  const role = (req.body && req.body.role) || 'partner';
  if (!ALLOWED_ROLES.has(role)) {
    res.status(400).json({ error: 'This role is not available yet' });
    return;
  }

  const token = crypto.randomBytes(24).toString('base64url');
  await query(
    `insert into business_invites (business_id, role, token, created_by) values ($1, $2, $3, $4)`,
    [business.id, role, token, userId]
  );

  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const protocol = req.headers['x-forwarded-proto'] || 'https';
  const url = `${protocol}://${host}/dashboard.html?invite=${token}`;

  res.status(200).json({ token, url });
};
