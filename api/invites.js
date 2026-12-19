const crypto = require('crypto');
const { query, withTransaction } = require('./_lib/db');
const { getUserIdFromRequest, getActiveBusinessIdFromRequest, setActiveBusiness } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');
const { isAdmin } = require('./_lib/permissions');
const { isUuid } = require('./_lib/validate');
const { withTracing, securityEvent, setRequestIdentity } = require('./_lib/telemetry');

const ALLOWED_ROLES = new Set(['partner', 'manager', 'worker']);
const INVITE_TTL_DAYS = 7;

async function handleCreate(req, res, userId) {
  const business = await getBusinessForUser(userId, await getActiveBusinessIdFromRequest(req));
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
  const invite = await withTransaction(async (client) => {
    // A new link for the same staff member replaces any earlier unused one, so only one
    // live link per person is ever in circulation. Locking the staff row first serializes
    // concurrent creations (e.g. a double tap): the second waits, then revokes the first's link.
    // FOR NO KEY UPDATE, not FOR UPDATE: redeeming an invite inserts a business_members row
    // referencing this staff row, and that foreign-key check takes KEY SHARE, which FOR UPDATE
    // would block while redemption holds the invite row we're about to update (a deadlock).
    if (validStaffId) {
      await client.query('select id from staff where id = $1 and business_id = $2 for no key update', [validStaffId, business.id]);
      await client.query(
        `update business_invites set revoked_at = now()
         where business_id = $1 and staff_id = $2 and used_by is null and revoked_at is null`,
        [business.id, validStaffId]
      );
    }
    const { rows } = await client.query(
      `insert into business_invites (business_id, role, token, created_by, staff_id, can_view_money, can_edit, expires_at)
       values ($1, $2, $3, $4, $5, $6, $7, now() + make_interval(days => $8))
       returning id, expires_at as "expiresAt"`,
      [business.id, role, token, userId, validStaffId, !!canViewMoney, !!canEdit, INVITE_TTL_DAYS]
    );
    return rows[0];
  });
  securityEvent(req, 'invite.created', {
    'app.invite.role': role,
    'app.invite.can_view_money': !!canViewMoney,
    'app.invite.can_edit': !!canEdit,
    'app.invite.linked_staff': !!validStaffId
  });

  const host = req.headers['x-forwarded-host'] || req.headers.host;
  const protocol = req.headers['x-forwarded-proto'] || 'https';
  const url = `${protocol}://${host}/dashboard.html?invite=${token}`;

  res.status(200).json({ id: invite.id, token, url, expiresAt: invite.expiresAt });
}

// An owner/partner cancels an invite link before anyone uses it.
async function handleRevoke(req, res, userId) {
  const business = await getBusinessForUser(userId, await getActiveBusinessIdFromRequest(req));
  setRequestIdentity(req, { userId, business });
  if (!business) {
    res.status(404).json({ error: 'No business found for this user' });
    return;
  }
  if (!isAdmin(business)) {
    res.status(403).json({ error: 'Not allowed to cancel invites' });
    return;
  }
  const { id } = req.body || {};
  if (!id || typeof id !== 'string') {
    res.status(400).json({ error: 'Missing invite id' });
    return;
  }
  // A non-uuid can't match a row, and Postgres would reject it with a 500.
  if (!isUuid(id)) {
    res.status(404).json({ error: 'Invite not found or already used' });
    return;
  }
  const { rowCount } = await query(
    `update business_invites set revoked_at = now()
     where id = $1 and business_id = $2 and used_by is null and revoked_at is null`,
    [id, business.id]
  );
  if (rowCount === 0) {
    res.status(404).json({ error: 'Invite not found or already used' });
    return;
  }
  securityEvent(req, 'invite.revoked');
  res.status(200).json({ ok: true });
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
      `select id, business_id, role, used_by, staff_id, can_view_money, can_edit, revoked_at,
              expires_at <= now() as expired
       from business_invites where token = $1 for update`,
      [token]
    );
    const invite = rows[0];
    if (!invite) return { rejected: 'not_found' };
    if (invite.used_by) return { rejected: 'already_used', invite };
    if (invite.revoked_at) return { rejected: 'revoked', invite };
    if (invite.expired) return { rejected: 'expired', invite };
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
  if (outcome.rejected === 'revoked' || outcome.rejected === 'expired') {
    securityEvent(req, 'invite.rejected', { 'app.reason': outcome.rejected, 'app.invite.business_id': String(invite.business_id) }, 'WARN');
    res.status(410).json({
      error: outcome.rejected === 'expired' ? 'This invite has expired' : 'This invite was cancelled',
      reason: outcome.rejected
    });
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
  await setActiveBusiness(req, invite.business_id);
  res.status(200).json({ business });
}

module.exports = withTracing('invites', async (req, res) => {
  const userId = await getUserIdFromRequest(req);
  if (!userId) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  if (req.query.action === 'redeem') return handleRedeem(req, res, userId);
  if (req.query.action === 'revoke') return handleRevoke(req, res, userId);
  return handleCreate(req, res, userId);
});
