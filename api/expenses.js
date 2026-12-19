const { query } = require('./_lib/db');
const { getUserIdFromRequest, getActiveBusinessIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');
const { canEditBusiness, hasFullAccess } = require('./_lib/permissions');
const { withTracing, setRequestIdentity } = require('./_lib/telemetry');
const { checkImage, isUuid } = require('./_lib/validate');

const MAX_RECEIPT_BYTES = 2 * 1024 * 1024; // 2MB, counting the base64 data URL string itself

async function handleCollection(req, res, business) {
  if (req.method === 'GET') {
    const { rows } = await query(
      'select id, description, amount::float8 as amount, date, category, receipt_data_url as "receiptDataUrl" from expenses where business_id = $1 order by created_at asc',
      [business.id]
    );
    res.status(200).json({ expenses: rows });
    return;
  }

  if (req.method === 'POST') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to add expenses' });
      return;
    }
    const { description, amount, date, category, receiptDataUrl } = req.body || {};
    if (!description || !description.trim()) {
      res.status(400).json({ error: 'Description is required' });
      return;
    }
    if (!date) {
      res.status(400).json({ error: 'Date is required' });
      return;
    }
    const receiptError = checkImage(receiptDataUrl, MAX_RECEIPT_BYTES, 'Receipt image');
    if (receiptError) {
      res.status(400).json({ error: receiptError });
      return;
    }
    const { rows } = await query(
      `insert into expenses (business_id, description, amount, date, category, receipt_data_url) values ($1, $2, $3, $4, $5, $6)
       returning id, description, amount::float8 as amount, date, category, receipt_data_url as "receiptDataUrl"`,
      [business.id, description.trim(), Number(amount) || 0, date, category || null, receiptDataUrl || null]
    );
    res.status(200).json({ expense: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

async function handleItem(req, res, business, id) {
  if (req.method === 'DELETE') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to delete expenses' });
      return;
    }
    const { rowCount } = await query('delete from expenses where id = $1 and business_id = $2', [id, business.id]);
    if (rowCount === 0) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.status(200).json({ ok: true });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

module.exports = withTracing('expenses', async (req, res) => {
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
    res.status(403).json({ error: 'Not allowed to view finances' });
    return;
  }

  if (id) return handleItem(req, res, business, id);
  return handleCollection(req, res, business);
});
