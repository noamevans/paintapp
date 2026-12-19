const { query } = require('./db');
const { getUserIdFromRequest } = require('./session');

// Independent of business roles (owner/partner/manager) — a handful of people get this flag
// directly on their user row via scripts/migrate.js + scripts/grant-admin.js, so it can't be
// granted by inviting yourself into a business.
async function getSuperAdminUser(req) {
  const userId = await getUserIdFromRequest(req);
  if (!userId) return null;
  const { rows } = await query(
    'select id, email, name, is_super_admin as "isSuperAdmin" from users where id = $1',
    [userId]
  );
  const user = rows[0];
  if (!user || !user.isSuperAdmin) return null;
  return user;
}

async function requireSuperAdmin(req, res) {
  const user = await getSuperAdminUser(req);
  if (!user) {
    res.status(403).json({ error: 'Admin access only' });
    return null;
  }
  return user;
}

module.exports = { getSuperAdminUser, requireSuperAdmin };
