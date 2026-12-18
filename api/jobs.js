const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');

const JOB_SELECT = `id, title, description, location, contact_name as "contactName",
  contact_phone as "contactPhone", date, time, price, status, staff_ids as "staffIds"`;

module.exports = async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  const business = await getBusinessForUser(userId);
  if (!business) {
    res.status(404).json({ error: 'No business found for this user' });
    return;
  }

  if (req.method === 'GET') {
    const { rows } = await query(
      `select ${JOB_SELECT} from jobs where business_id = $1 order by created_at asc`,
      [business.id]
    );
    res.status(200).json({ jobs: rows });
    return;
  }

  if (req.method === 'POST') {
    const { title, description, location, contactName, contactPhone, date, time, price, staffIds } = req.body || {};
    if (!title || !title.trim()) {
      res.status(400).json({ error: 'Title is required' });
      return;
    }
    const { rows } = await query(
      `insert into jobs (business_id, title, description, location, contact_name, contact_phone, date, time, price, staff_ids)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       returning ${JOB_SELECT}`,
      [
        business.id,
        title.trim(),
        (description || '').trim(),
        (location || '').trim(),
        (contactName || '').trim(),
        (contactPhone || '').trim(),
        date || null,
        time || '',
        Number(price) || 0,
        JSON.stringify(staffIds || [])
      ]
    );
    res.status(200).json({ job: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
};
