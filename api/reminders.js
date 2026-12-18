const { query } = require('./_lib/db');
const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');

const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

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
      `select id, text, datetime, job_id as "jobId", quote_id as "quoteId", staff_id as "staffId", notified
       from reminders where business_id = $1 order by datetime asc`,
      [business.id]
    );
    res.status(200).json({ reminders: rows });
    return;
  }

  if (req.method === 'POST') {
    const { text, datetime, jobId, quoteId, staffId } = req.body || {};
    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Reminder text is required' });
      return;
    }
    if (!datetime || !DATETIME_RE.test(datetime)) {
      res.status(400).json({ error: 'Invalid datetime' });
      return;
    }

    const { rows } = await query(
      `insert into reminders (business_id, owner_user_id, text, datetime, job_id, quote_id, staff_id)
       values ($1, $2, $3, $4, $5, $6, $7)
       returning id, text, datetime, job_id as "jobId", quote_id as "quoteId", staff_id as "staffId", notified`,
      [business.id, userId, text.trim(), datetime, jobId || null, quoteId || null, staffId || null]
    );
    res.status(200).json({ reminder: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
};
