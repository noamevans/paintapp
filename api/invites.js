const crypto = require('crypto');
const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');

const ALLOWED_ROLES = new Set(['partner']); // worker/manager invites aren't supported yet

async function handleCreate(req, res, userId) {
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
}

async function handleRedeem(req, res, userId) {
  const { token } = req.body || {};
  if (!token) {
    res.status(400).json({ error: 'Missing invite token' });
    return;
  }

  const alreadyIn = await getBusinessForUser(userId);

  const { rows } = await query(
    `select id, business_id, role, used_by from business_invites where token = $1`,
    [token]
  );
  const invite = rows[0];
  if (!invite) {
    res.status(404).json({ error: 'Invite not found' });
    return;
  }
  if (invite.used_by) {
    res.status(400).json({ error: 'This invite was already used' });
    return;
  }

  if (alreadyIn) {
    if (alreadyIn.id === invite.business_id) {
      res.status(200).json({ business: alreadyIn });
      return;
    }
    res.status(400).json({ error: 'You already belong to a different business' });
    return;
  }

  await query(
    `insert into business_members (business_id, user_id, role) values ($1, $2, $3)
     on conflict (business_id, user_id) do nothing`,
    [invite.business_id, userId, invite.role]
  );
  await query(
    `update business_invites set used_by = $1, used_at = now() where id = $2`,
    [userId, invite.id]
  );

  const business = await getBusinessForUser(userId);
  res.status(200).json({ business });
}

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

  if (req.query.action === 'redeem') return handleRedeem(req, res, userId);
  return handleCreate(req, res, userId);
};
