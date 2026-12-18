const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');

const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2MB, counting the base64 data URL string itself

module.exports = async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }

  if (req.method === 'POST') {
    const existing = await getBusinessForUser(userId);
    if (existing) {
      res.status(400).json({ error: 'Business already exists for this user' });
      return;
    }

    const { name, address, phone, logoDataUrl } = req.body || {};
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'Business name is required' });
      return;
    }
    if (logoDataUrl && logoDataUrl.length > MAX_LOGO_BYTES) {
      res.status(400).json({ error: 'Logo image is too large' });
      return;
    }

    const { rows } = await query(
      `insert into businesses (owner_user_id, name, address, phone, logo_data_url)
       values ($1, $2, $3, $4, $5)
       returning id, name, address, phone, logo_data_url`,
      [userId, name.trim(), (address || '').trim(), (phone || '').trim(), logoDataUrl || null]
    );
    const business = rows[0];
    await query(
      `insert into business_members (business_id, user_id, role) values ($1, $2, 'owner')`,
      [business.id, userId]
    );

    res.status(200).json({ business });
    return;
  }

  if (req.method === 'PUT') {
    const existing = await getBusinessForUser(userId);
    if (!existing) {
      res.status(404).json({ error: 'No business found for this user' });
      return;
    }

    const { name, address, phone, logoDataUrl } = req.body || {};
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'Business name is required' });
      return;
    }
    if (logoDataUrl && logoDataUrl.length > MAX_LOGO_BYTES) {
      res.status(400).json({ error: 'Logo image is too large' });
      return;
    }

    const { rows } = await query(
      `update businesses
       set name = $2, address = $3, phone = $4, logo_data_url = coalesce($5, logo_data_url)
       where id = $1
       returning id, name, address, phone, logo_data_url`,
      [existing.id, name.trim(), (address || '').trim(), (phone || '').trim(), logoDataUrl || null]
    );

    res.status(200).json({ business: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
};
