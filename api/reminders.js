const { query } = require('./_lib/db');
const { getUserIdFromRequest, getActiveBusinessIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');
const { hasFullAccess, canEditBusiness } = require('./_lib/permissions');
const { isUuid } = require('./_lib/validate');
const { withTracing, setRequestIdentity } = require('./_lib/telemetry');

const DATETIME_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
const PATCHABLE_FIELDS = {
  jobId: 'job_id',
  quoteId: 'quote_id',
  staffId: 'staff_id'
};

async function handleCollection(req, res, business, userId) {
  if (req.method === 'GET') {
    // Full-access members see every assigned reminder plus their own private (unassigned) ones,
    // never another member's private one. Restricted members only see reminders assigned to them.
    const sql = hasFullAccess(business)
      ? `select id, text, datetime, job_id as "jobId", quote_id as "quoteId", staff_id as "staffId", notified
         from reminders where business_id = $1 and (staff_id is not null or owner_user_id = $2) order by datetime asc`
      : `select id, text, datetime, job_id as "jobId", quote_id as "quoteId", staff_id as "staffId", notified
         from reminders where business_id = $1 and staff_id = $2 order by datetime asc`;
    const param2 = hasFullAccess(business) ? userId : business.staffId;
    if (!hasFullAccess(business) && !business.staffId) {
      res.status(200).json({ reminders: [] });
      return;
    }
    const { rows } = await query(sql, [business.id, param2]);
    res.status(200).json({ reminders: rows });
    return;
  }

  if (req.method === 'POST') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to create reminders' });
      return;
    }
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
}

async function handleItem(req, res, business, id) {
  if (req.method === 'DELETE') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to delete reminders' });
      return;
    }
    const { rowCount } = await query(
      'delete from reminders where id = $1 and business_id = $2',
      [id, business.id]
    );
    if (rowCount === 0) {
      res.status(404).json({ error: 'Reminder not found' });
      return;
    }
    res.status(200).json({ ok: true });
    return;
  }

  if (req.method === 'PATCH') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to edit reminders' });
      return;
    }
    const body = req.body || {};
    const setClauses = [];
    const params = [id, business.id];
    Object.keys(PATCHABLE_FIELDS).forEach((key) => {
      if (Object.prototype.hasOwnProperty.call(body, key)) {
        params.push(body[key] || null);
        setClauses.push(`${PATCHABLE_FIELDS[key]} = $${params.length}`);
      }
    });
    if (setClauses.length === 0) {
      res.status(400).json({ error: 'No fields to update' });
      return;
    }

    const { rows } = await query(
      `update reminders set ${setClauses.join(', ')}
       where id = $1 and business_id = $2
       returning id, text, datetime, job_id as "jobId", quote_id as "quoteId", staff_id as "staffId", notified`,
      params
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'Reminder not found' });
      return;
    }
    res.status(200).json({ reminder: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

module.exports = withTracing('reminders', async (req, res) => {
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

  if (id) return handleItem(req, res, business, id);
  return handleCollection(req, res, business, userId);
});
