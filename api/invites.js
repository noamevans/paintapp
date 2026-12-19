const crypto = require('crypto');
const { query, withTransaction } = require('./_lib/db');
const { getUserIdFromRequest, getActiveBusinessIdFromRequest, setSessionCookie } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');
const { isAdmin } = require('./_lib/permissions');
const { isUuid } = require('./_lib/validate');
const { withTracing, securityEvent, setRequestIdentity } = require('./_lib/telemetry');

const ALLOWED_ROLES = new Set(['partner', 'manager', 'worker']);

async function handleCreate(req, res, userId) {
  const business = await getBusinessForUser(userId, getActiveBusinessIdFromRequest(req));
  setRequestIdentity(req, { userId, business });
  if (!business) {
    res.status(404).json({ error: 'No business found for this user' });
    return;
  }
  if (!isAdmin(business)) {
    res.status(403).json({ error: 'Not allowed to invite members' });
    return;
  }

  const role = (req.body && req.body.role) || 'partner';
  if (!ALLOWED_ROLES.has(role)) {
    res.status(400).json({ error: 'This role is not available yet' });
    return;
  }

  const { staffId, canViewMoney, canEdit } = req.body || {};
  let validStaffId = null;
  if (staffId) {
    const { rows: staffRows } = isUuid(staffId)
      ? await query('select id from staff where id = $1 and business_id = $2', [staffId, business.id])
      : { rows: [] };
    if (staffRows.length === 0) {
      res.status(400).json({ error: 'Invalid staff member' });
      return;
    }
    validStaffId = staffId;
  }

  const token = crypto.randomBytes(24).toString('base64url');
  await query(
    `insert into business_invites (business_id, role, token, created_by, staff_id, can_view_money, can_edit)
     values ($1, $2, $3, $4, $5, $6, $7)`,
    [business.id, role, token, userId, validStaffId, !!canViewMoney, !!canEdit]
  );
  securityEvent(req, 'invite.created', {
    'app.invite.role': role,
    'app.invite.can_view_money': !!canViewMoney,
    'app.invite.can_edit': !!canEdit,
    'app.invite.linked_staff': !!validStaffId
  });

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

  // One transaction, with the invite row locked: two people redeeming the same link at
  // once can't both pass the used_by check, and joining + consuming the invite commit
  // together, so the acceptance event below always matches what was stored.
  const outcome = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `select id, business_id, role, used_by, staff_id, can_view_money, can_edit
       from business_invites where token = $1 for update`,
      [token]
    );
    const invite = rows[0];
    if (!invite) return { rejected: 'not_found' };
    if (invite.used_by) return { rejected: 'already_used', invite };
    // Joining via invite works the same whether this is the user's first business or an
    // additional one — a user can belong to several businesses at once.
    const joined = await client.query(
      `insert into business_members (business_id, user_id, role, staff_id, can_view_money, can_edit)
       values ($1, $2, $3, $4, $5, $6)
       on conflict (business_id, user_id) do nothing`,
      [invite.business_id, userId, invite.role, invite.staff_id, invite.can_view_money, invite.can_edit]
    );
    await client.query(
      `update business_invites set used_by = $1, used_at = now() where id = $2`,
      [userId, invite.id]
    );
    return { invite, joined: joined.rowCount > 0 };
  });
  const { invite } = outcome;

  if (outcome.rejected === 'not_found') {
    // Unknown token: one is fine (typo/old link), many from one address looks like guessing.
    securityEvent(req, 'invite.rejected', { 'app.reason': 'not_found' }, 'WARN');
    res.status(404).json({ error: 'Invite not found' });
    return;
  }
  if (outcome.rejected === 'already_used') {
    securityEvent(req, 'invite.rejected', { 'app.reason': 'already_used', 'app.invite.business_id': String(invite.business_id) }, 'WARN');
    res.status(400).json({ error: 'This invite was already used' });
    return;
  }

  const business = await getBusinessForUser(userId, invite.business_id);
  setRequestIdentity(req, { userId, business });
  securityEvent(req, 'invite.accepted', {
    'app.invite.role': invite.role,
    'app.invite.can_view_money': !!invite.can_view_money,
    'app.invite.can_edit': !!invite.can_edit,
    // false when the user was already a member (the membership insert did nothing).
    'app.invite.joined': outcome.joined
  });
  setSessionCookie(res, userId, invite.business_id);
  res.status(200).json({ business });
}

module.exports = withTracing('invites', async (req, res) => {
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
});
