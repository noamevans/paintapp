const { query } = require('./db');

const BUSINESS_TYPES = ['service', 'event_production'];

const BUSINESS_SELECT = `b.id, b.name, b.address, b.phone, b.logo_data_url, b.business_type as "businessType",
  b.platform_fee_bps as "platformFeeBps", bm.role,
  bm.can_view_money as "canViewMoney", bm.can_edit as "canEdit", bm.staff_id as "staffId"`;

// A user can belong to more than one business. `preferredBusinessId` (the active business from
// the session) is used when it still points to a business this user is actually a member of;
// otherwise this falls back to their earliest membership, so existing single-business users
// and sessions predating multi-business support keep working unchanged.
async function getBusinessForUser(userId, preferredBusinessId) {
  if (preferredBusinessId) {
    const { rows } = await query(
      `select ${BUSINESS_SELECT}
       from businesses b
       join business_members bm on bm.business_id = b.id
       where bm.user_id = $1 and b.id = $2`,
      [userId, preferredBusinessId]
    );
    if (rows[0]) return rows[0];
  }
  const { rows } = await query(
    `select ${BUSINESS_SELECT}
     from businesses b
     join business_members bm on bm.business_id = b.id
     where bm.user_id = $1
     order by bm.created_at asc
     limit 1`,
    [userId]
  );
  return rows[0] || null;
}

async function getBusinessesForUser(userId) {
  const { rows } = await query(
    `select b.id, b.name, b.business_type as "businessType", bm.role
     from businesses b
     join business_members bm on bm.business_id = b.id
     where bm.user_id = $1
     order by bm.created_at asc`,
    [userId]
  );
  return rows;
}

module.exports = { getBusinessForUser, getBusinessesForUser, BUSINESS_TYPES };
