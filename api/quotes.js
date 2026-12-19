const { query } = require('./_lib/db');
const { getUserIdFromRequest, getActiveBusinessIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');
const { hasFullAccess, canEditBusiness } = require('./_lib/permissions');
const { isUuid, isIsoDate } = require('./_lib/validate');
const { withTracing, setRequestIdentity } = require('./_lib/telemetry');

const QUOTE_SELECT = `id, title, description, contact_name as "contactName", contact_phone as "contactPhone",
  location, valid_until as "validUntil", job_date as "jobDate", status, lines, created_date as "createdAt"`;

function israelTodayISO() {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jerusalem' }).format(new Date());
}

async function handleCollection(req, res, business) {
  if (req.method === 'GET') {
    const { rows } = await query(
      `select ${QUOTE_SELECT} from quotes where business_id = $1 order by created_at asc`,
      [business.id]
    );
    res.status(200).json({ quotes: rows });
    return;
  }

  if (req.method === 'POST') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to create quotes' });
      return;
    }
    const { title, description, contactName, contactPhone, location, validUntil, jobDate, lines } = req.body || {};
    if (!Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ error: 'At least one line is required' });
      return;
    }
    // Optional, but approving the quote turns it into a job, and jobs need a real date.
    if (jobDate && !isIsoDate(jobDate)) {
      res.status(400).json({ error: 'Job date must be a valid date' });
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
}

async function handleItem(req, res, business, id) {
  if (req.method === 'DELETE') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to delete quotes' });
      return;
    }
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
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to edit quotes' });
      return;
    }
    const { title, description, contactName, contactPhone, location, validUntil, jobDate, lines } = req.body || {};
    if (!Array.isArray(lines) || lines.length === 0) {
      res.status(400).json({ error: 'At least one line is required' });
      return;
    }
    // Optional, but approving the quote turns it into a job, and jobs need a real date.
    if (jobDate && !isIsoDate(jobDate)) {
      res.status(400).json({ error: 'Job date must be a valid date' });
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
}

module.exports = withTracing('quotes', async (req, res) => {
  const userId = await getUserIdFromRequest(req);
  if (!userId) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  // Checked before any SQL: a non-uuid id (even an empty one) can't match a row, and Postgres
  // would reject it with a 500.
  const { id } = req.query;
  if (id !== undefined && !isUuid(id)) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  const business = await getBusinessForUser(userId, await getActiveBusinessIdFromRequest(req));
  setRequestIdentity(req, { userId, business });
  if (!business) {
    res.status(404).json({ error: 'No business found for this user' });
    return;
  }
  if (!hasFullAccess(business)) {
    res.status(403).json({ error: 'Not allowed to view quotes' });
    return;
  }

  if (id) return handleItem(req, res, business, id);
  return handleCollection(req, res, business);
});
