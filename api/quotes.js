const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');

const QUOTE_SELECT = `id, title, description, contact_name as "contactName", contact_phone as "contactPhone",
  location, valid_until as "validUntil", job_date as "jobDate", status, lines, created_date as "createdAt"`;

function israelTodayISO() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jerusalem' }).format(new Date());
}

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
      `select ${QUOTE_SELECT} from quotes where business_id = $1 order by created_at asc`,
      [business.id]
    );
    res.status(200).json({ quotes: rows });
    return;
  }

  if (req.method === 'POST') {
    const { title, description, contactName, contactPhone, location, validUntil, jobDate, lines } = req.body || {};
    if (!Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ error: 'At least one line is required' });
      return;
    }
    const { rows } = await query(
      `insert into quotes (business_id, title, description, contact_name, contact_phone, location, valid_until, job_date, lines, created_date)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       returning ${QUOTE_SELECT}`,
      [
        business.id,
        (title || '').trim() || 'הצעת מחיר',
        (description || '').trim(),
        (contactName || '').trim(),
        (contactPhone || '').trim(),
        (location || '').trim(),
        validUntil || '',
        jobDate || '',
        JSON.stringify(lines),
        israelTodayISO()
      ]
    );
    res.status(200).json({ quote: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
};
