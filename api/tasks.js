const { query } = require('./_lib/db');
const { getUserIdFromRequest, getActiveBusinessIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');
const { hasFullAccess, canEditBusiness } = require('./_lib/permissions');
const { isUuid } = require('./_lib/validate');
const { withTracing, setRequestIdentity } = require('./_lib/telemetry');

const TASK_SELECT = 'id, text, done, due_date as "dueDate", staff_ids as "staffIds"';

async function handleCollection(req, res, business, userId) {
  if (req.method === 'GET') {
    if (hasFullAccess(business)) {
      const { rows } = await query(
        `select ${TASK_SELECT} from tasks where business_id = $1
         order by done asc, due_date asc nulls last, created_at asc`,
        [business.id]
      );
      res.status(200).json({ tasks: rows });
      return;
    }
    if (!business.staffId) {
      res.status(200).json({ tasks: [] });
      return;
    }
    const { rows } = await query(
      `select ${TASK_SELECT} from tasks where business_id = $1 and staff_ids @> $2::jsonb
       order by done asc, due_date asc nulls last, created_at asc`,
      [business.id, JSON.stringify([business.staffId])]
    );
    res.status(200).json({ tasks: rows });
    return;
  }

  if (req.method === 'POST') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to create tasks' });
      return;
    }
    const { text, dueDate, staffIds } = req.body || {};
    if (!text || !text.trim()) {
      res.status(400).json({ error: 'Task text is required' });
      return;
    }
    const { rows } = await query(
      `insert into tasks (business_id, owner_user_id, text, due_date, staff_ids)
       values ($1, $2, $3, $4, $5)
       returning ${TASK_SELECT}`,
      [business.id, userId, text.trim(), dueDate || null, JSON.stringify(staffIds || [])]
    );
    res.status(200).json({ task: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

async function handleItem(req, res, business, id) {
  if (req.method === 'PATCH') {
    const body = req.body || {};
    const bodyKeys = Object.keys(body);
    const isDoneOnlyToggle = bodyKeys.length === 1 && bodyKeys[0] === 'done';

    if (!canEditBusiness(business)) {
      if (!isDoneOnlyToggle || !business.staffId) {
        res.status(403).json({ error: 'Not allowed to edit tasks' });
        return;
      }
      const { rows } = await query(
        `update tasks set done = $3 where id = $1 and business_id = $2 and staff_ids @> $4::jsonb returning ${TASK_SELECT}`,
        [id, business.id, !!body.done, JSON.stringify([business.staffId])]
      );
      if (rows.length === 0) {
        res.status(404).json({ error: 'Task not found' });
        return;
      }
      res.status(200).json({ task: rows[0] });
      return;
    }

    const setClauses = [];
    const params = [id, business.id];

    if (Object.prototype.hasOwnProperty.call(body, 'text')) {
      params.push((body.text || '').trim());
      setClauses.push(`text = $${params.length}`);
    }
    if (Object.prototype.hasOwnProperty.call(body, 'done')) {
      params.push(!!body.done);
      setClauses.push(`done = $${params.length}`);
    }
    if (Object.prototype.hasOwnProperty.call(body, 'dueDate')) {
      params.push(body.dueDate || null);
      setClauses.push(`due_date = $${params.length}`);
      // Re-arm the 5-day/1-day due-soon push reminders whenever the due date changes.
      setClauses.push('notified_5d = false', 'notified_1d = false');
    }
    if (Object.prototype.hasOwnProperty.call(body, 'staffIds')) {
      params.push(JSON.stringify(body.staffIds || []));
      setClauses.push(`staff_ids = $${params.length}`);
    }
    if (setClauses.length === 0) {
      res.status(400).json({ error: 'No fields to update' });
      return;
    }

    const { rows } = await query(
      `update tasks set ${setClauses.join(', ')} where id = $1 and business_id = $2 returning ${TASK_SELECT}`,
      params
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    res.status(200).json({ task: rows[0] });
    return;
  }

  if (req.method === 'DELETE') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to delete tasks' });
      return;
    }
    const { rowCount } = await query('delete from tasks where id = $1 and business_id = $2', [id, business.id]);
    if (rowCount === 0) {
      res.status(404).json({ error: 'Task not found' });
      return;
    }
    res.status(200).json({ ok: true });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

module.exports = withTracing('tasks', async (req, res) => {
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
