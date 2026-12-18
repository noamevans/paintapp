const { query } = require('../_lib/db');
const { getUserIdFromRequest } = require('../_lib/session');
const { getBusinessForUser } = require('../_lib/business');

const QUOTE_SELECT = `id, title, description, contact_name as "contactName", contact_phone as "contactPhone",
  location, valid_until as "validUntil", job_date as "jobDate", status, lines, created_date as "createdAt"`;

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
  const { id } = req.query;

  if (req.method === 'DELETE') {
    const { rowCount } = await query('delete from quotes where id = $1 and business_id = $2', [id, business.id]);
    if (rowCount === 0) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    await query('delete from reminders where quote_id = $1 and business_id = $2', [id, business.id]);
    res.status(200).json({ ok: true });
    return;
  }

  if (req.method === 'PUT') {
    const { title, description, contactName, contactPhone, location, validUntil, jobDate, lines } = req.body || {};
    if (!Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ error: 'At least one line is required' });
      return;
    }
    const { rows } = await query(
      `update quotes set title = $3, description = $4, contact_name = $5, contact_phone = $6, location = $7,
         valid_until = $8, job_date = $9, lines = $10
       where id = $1 and business_id = $2
       returning ${QUOTE_SELECT}`,
      [
        id,
        business.id,
        (title || '').trim() || 'הצעת מחיר',
        (description || '').trim(),
        (contactName || '').trim(),
        (contactPhone || '').trim(),
        (location || '').trim(),
        validUntil || '',
        jobDate || '',
        JSON.stringify(lines)
      ]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.status(200).json({ quote: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
};
