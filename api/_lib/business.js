const { query } = require('./db');

async function getBusinessForUser(userId) {
  const { rows } = await query(
    `select b.id, b.name, b.address, b.phone, b.logo_data_url, bm.role,
       bm.can_view_money as "canViewMoney", bm.can_edit as "canEdit", bm.staff_id as "staffId"
     from businesses b
     join business_members bm on bm.business_id = b.id
     where bm.user_id = $1
     limit 1`,
    [userId]
  );
  return rows[0] || null;
}

module.exports = { getBusinessForUser };
