// Handlers for the super-admin dashboard (admin.html), mounted on /api/business as
// resource=admin-overview/admin-findings/admin-product (see AGENTS.md: Vercel Hobby's
// 12-function cap means this can't be its own api/*.js file).
const { query } = require('./db');

const FINDING_SELECT = `id, category, severity, title, detail,
  first_detected_at as "firstDetectedAt", last_detected_at as "lastDetectedAt", resolved_at as "resolvedAt"`;

const IDEA_SELECT = `id, title, description, status, priority,
  created_at as "createdAt", updated_at as "updatedAt"`;

async function handleOverview(req, res) {
  const [usersAgg, businessesAgg, activeNowAgg, eventsAgg, ticketsAgg, ticketCountAgg] = await Promise.all([
    query(`select count(*)::int as total,
             count(*) filter (where created_at > now() - interval '7 days')::int as "last7d"
           from users`),
    query(`select count(*)::int as total,
             count(*) filter (where billing_model = 'subscription')::int as subscriptions,
             count(*) filter (where billing_model = 'commission')::int as commission
           from businesses`),
    query(`select count(*)::int as total from users where last_seen_at > now() - interval '5 minutes'`),
    query(`select count(distinct job_id)::int as total from ticket_categories`),
    query(`select coalesce(sum(gross_amount_cents) filter (where status = 'confirmed'), 0)::bigint as "grossCents",
             coalesce(sum(quantity) filter (where status = 'confirmed'), 0)::int as "confirmedQty"
           from ticket_orders`),
    query(`select count(*)::int as total from tickets`)
  ]);

  const confirmedQty = ticketsAgg.rows[0].confirmedQty || 0;
  const grossCents = Number(ticketsAgg.rows[0].grossCents) || 0;
  const avgTicketPrice = confirmedQty > 0 ? Math.round(grossCents / confirmedQty) / 100 : 0;

  res.status(200).json({
    users: { total: usersAgg.rows[0].total, last7d: usersAgg.rows[0].last7d },
    businesses: {
      total: businessesAgg.rows[0].total,
      subscriptions: businessesAgg.rows[0].subscriptions,
      commission: businessesAgg.rows[0].commission
    },
    activeNow: activeNowAgg.rows[0].total,
    events: { total: eventsAgg.rows[0].total },
    tickets: {
      sold: ticketCountAgg.rows[0].total,
      avgPrice: avgTicketPrice,
      grossRevenue: grossCents / 100
    }
  });
}

async function handleFindings(req, res) {
  if (req.method === 'GET') {
    const { category } = req.query;
    const params = [];
    let where = '';
    if (category) {
      params.push(category);
      where = 'where category = $1';
    }
    const { rows } = await query(
      `select ${FINDING_SELECT} from admin_audit_findings ${where}
       order by (resolved_at is null) desc, last_detected_at desc
       limit 200`,
      params
    );
    res.status(200).json({ findings: rows });
    return;
  }
  res.status(405).json({ error: 'Method not allowed' });
}

async function handleFindingItem(req, res, id) {
  if (req.method === 'PATCH') {
    const { resolved } = req.body || {};
    const { rows } = await query(
      `update admin_audit_findings
       set resolved_at = case when $2 = false then null else now() end
       where id = $1
       returning ${FINDING_SELECT}`,
      [id, resolved !== false]
    );
    if (!rows[0]) { res.status(404).json({ error: 'Finding not found' }); return; }
    res.status(200).json({ finding: rows[0] });
    return;
  }
  res.status(405).json({ error: 'Method not allowed' });
}

async function handleProduct(req, res, adminUser) {
  if (req.method === 'GET') {
    const { rows } = await query(
      `select ${IDEA_SELECT} from admin_product_ideas
       order by (status = 'done'), (priority = 'high') desc, created_at desc`
    );
    res.status(200).json({ ideas: rows });
    return;
  }

  if (req.method === 'POST') {
    const { title, description, priority } = req.body || {};
    if (!title || !title.trim()) { res.status(400).json({ error: 'Title is required' }); return; }
    const { rows } = await query(
      `insert into admin_product_ideas (title, description, priority, created_by)
       values ($1, $2, $3, $4)
       returning ${IDEA_SELECT}`,
      [title.trim(), (description || '').trim(), priority || 'medium', adminUser.id]
    );
    res.status(200).json({ idea: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

async function handleProductItem(req, res, id) {
  if (req.method === 'PATCH') {
    const body = req.body || {};
    const setClauses = ['updated_at = now()'];
    const params = [id];
    for (const field of ['title', 'description', 'status', 'priority']) {
      if (Object.prototype.hasOwnProperty.call(body, field)) {
        params.push(body[field]);
        setClauses.push(`${field} = $${params.length}`);
      }
    }
    const { rows } = await query(
      `update admin_product_ideas set ${setClauses.join(', ')} where id = $1 returning ${IDEA_SELECT}`,
      params
    );
    if (!rows[0]) { res.status(404).json({ error: 'Idea not found' }); return; }
    res.status(200).json({ idea: rows[0] });
    return;
  }

  if (req.method === 'DELETE') {
    const { rowCount } = await query('delete from admin_product_ideas where id = $1', [id]);
    if (rowCount === 0) { res.status(404).json({ error: 'Idea not found' }); return; }
    res.status(200).json({ ok: true });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

// Dispatches resource=admin-overview/admin-findings/admin-product. Returns true if it
// handled the request (caller should return immediately), false if `resource` didn't match
// anything here and the normal business.js routes should run instead.
async function handleAdminResource(req, res, resource, adminUser) {
  const { id } = req.query;
  if (resource === 'admin-overview') { await handleOverview(req, res); return true; }
  if (resource === 'admin-findings') {
    if (id) await handleFindingItem(req, res, id);
    else await handleFindings(req, res);
    return true;
  }
  if (resource === 'admin-product') {
    if (id) await handleProductItem(req, res, id);
    else await handleProduct(req, res, adminUser);
    return true;
  }
  return false;
}

module.exports = { handleAdminResource };
