const crypto = require('crypto');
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
  // One round trip: the preferred business sorts first when the user is a member of it.
  const { rows } = await query(
    `select ${BUSINESS_SELECT}
     from businesses b
     join business_members bm on bm.business_id = b.id
     where bm.user_id = $1
     order by (b.id = $2) desc nulls last, bm.created_at asc
     limit 1`,
    [userId, preferredBusinessId || null]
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

// The logo's address for the home screen. Phones keep an icon by its address, so every picture has its own. The address is also what lets it be
// read without a session, because phones fetch icons without one: nobody can know it who hasn't seen the picture.
const logoVersion = dataUrl => crypto.createHash('sha256').update(dataUrl).digest('hex').slice(0, 24);
const iconUrl = business => (business?.logo_data_url ? `/api/business?view=logo&of=${business.id}&v=${logoVersion(business.logo_data_url)}` : null);

module.exports = { iconUrl, logoVersion, getBusinessForUser, getBusinessesForUser, BUSINESS_TYPES };
