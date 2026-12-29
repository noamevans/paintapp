// More links to an event's page, to know where buyers come from: one for each place it's shared (a name) or for each person who sells (a staff
// member). Each is the page's own address with ?via=<code>. The code is random and says nothing about whose it is.
const crypto = require('crypto');
const { query } = require('./db');
const { canEditBusiness, hasFullAccess } = require('./permissions');
const { isUuid } = require('./validate');
const { securityEvent } = require('./telemetry');
const { HttpError } = require('./ticket-orders');

const CODE = /^[a-z2-9]{7}$/, LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789', MOST = 200; // no letters that look like others
const newCode = () => Array.from({ length: 7 }, () => LETTERS[crypto.randomInt(LETTERS.length)]).join('');
const missing = err => err.code === '42P01' || err.code === '42703'; // the migration didn't run yet

// The link that a buyer came through, or null. Never a reason to refuse an order.
async function linkFor(jobId, code) {
  if (typeof code !== 'string' || !CODE.test(code)) return null;
  try {
    const { rows } = await query('select id, staff_id as "staffId" from event_links where job_id = $1 and code = $2 and deleted_at is null', [jobId, code]);
    return rows[0] || null;
  } catch (err) { if (missing(err)) return null; throw err; }
}

// One visitor, told by the page itself and once from each browser. Counted here and not when the page is sent, because apps that show a
// preview of a link open it too.
async function countVisit(slug, code) {
  if (typeof slug !== 'string' || slug.length > 60 || typeof code !== 'string' || !CODE.test(code)) return;
  try {
    await query(`update event_links l set visits = visits + 1 from event_pages p where p.job_id = l.job_id and p.slug = $1 and p.published and l.code = $2 and l.deleted_at is null`, [slug, code]);
  } catch (err) { if (!missing(err)) throw err; }
}

const LIST = `select l.id, l.code, coalesce(s.name, l.name) as name, l.staff_id as "staffId", l.visits,
    count(o.id) filter (where o.status in ('pending', 'confirmed'))::int as orders,
    count(o.id) filter (where o.status = 'pending')::int as pending,
    coalesce(sum(o.quantity) filter (where o.status = 'confirmed'), 0)::int as tickets,
    coalesce(sum(o.gross_amount_cents) filter (where o.status = 'confirmed'), 0)::int as "incomeCents"
  from event_links l left join staff s on s.id = l.staff_id left join ticket_orders o on o.link_id = l.id
  where l.business_id = $1 and l.job_id = $2 and l.deleted_at is null and ($3::uuid is null or l.staff_id = $3)
  group by l.id, s.name order by tickets desc, orders desc, l.visits desc, l.created_at`;

async function sendLinks(res, business, jobId) {
  // Whoever doesn't manage the event sees only a link of their own, and no money.
  const all = canEditBusiness(business) || hasFullAccess(business);
  const { rows } = all || business.staffId ? await query(LIST, [business.id, jobId, all ? null : business.staffId]) : { rows: [] };
  const { rows: [page] } = await query('select slug, published from event_pages where job_id = $1 and business_id = $2', [jobId, business.id]);
  res.setHeader('Cache-Control', 'no-store');
  // Orders from the page that came through no link, to compare with.
  const { rows: [plain] } = all ? await query(`select count(*) filter (where status in ('pending', 'confirmed'))::int as orders,
      coalesce(sum(quantity) filter (where status = 'confirmed'), 0)::int as tickets
    from ticket_orders where business_id = $1 and job_id = $2 and link_id is null and access_key is not null`, [business.id, jobId]) : { rows: [] };
  res.status(200).json({ page: page || null, plain: plain || null, links: hasFullAccess(business) ? rows : rows.map(({ incomeCents, ...link }) => link) });
}

async function handleLinks(req, res, business) {
  const { id, jobId } = req.query, body = req.body && typeof req.body === 'object' ? req.body : {};
  const edits = () => { if (!canEditBusiness(business)) throw new HttpError(403, 'Not allowed to manage links'); };
  const name = typeof body.name === 'string' ? body.name.replace(/\s+/g, ' ').trim().slice(0, 60) : '';

  if (id !== undefined) {
    edits();
    if (!isUuid(id)) throw new HttpError(404, 'Not found');
    if (req.method === 'PATCH') {
      if (!name) throw new HttpError(400, 'חסר שם לקישור.');
      const { rowCount } = await query('update event_links set name = $3 where id = $1 and business_id = $2 and staff_id is null and deleted_at is null', [id, business.id, name]);
      if (!rowCount) throw new HttpError(404, 'Not found');
    } else if (req.method === 'DELETE') {
      // Its orders still know where they came from, and the address still opens the page.
      const { rowCount } = await query('update event_links set deleted_at = now() where id = $1 and business_id = $2 and deleted_at is null', [id, business.id]);
      if (!rowCount) throw new HttpError(404, 'Not found');
      securityEvent(req, 'event_link.deleted', { 'app.event_link.id': id });
    } else throw new HttpError(405, 'Method not allowed');
    res.status(200).json({ ok: true });
    return;
  }

  if (!isUuid(jobId)) throw new HttpError(404, 'Not found');
  const { rowCount: mine } = await query('select 1 from jobs where id = $1 and business_id = $2', [jobId, business.id]);
  if (!mine) throw new HttpError(404, 'Not found');
  if (req.method === 'GET') { await sendLinks(res, business, jobId); return; }
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  edits();
  const staff = [...new Set((Array.isArray(body.staffIds) ? body.staffIds : []).filter(isUuid))].slice(0, 100);
  if (!name && !staff.length) throw new HttpError(400, 'כתבו שם לקישור או בחרו אנשי צוות.');
  const wanted = staff.length ? staff.map(staffId => ({ staffId, name: '' })) : [{ staffId: null, name }];
  let made = 0;
  for (const { staffId, name: called } of wanted) {
    // Only this business's people, one link each, and not without end.
    const { rowCount } = await query(
      `insert into event_links (business_id, job_id, code, name, staff_id) select $1, $2, $3, coalesce((select name from staff where id = $5), $4), $5::uuid
       where ($5::uuid is null or exists (select 1 from staff where id = $5 and business_id = $1))
         and (select count(*) from event_links where job_id = $2 and deleted_at is null) < ${MOST}
       on conflict do nothing`,
      [business.id, jobId, newCode(), called, staffId]);
    made += rowCount;
  }
  if (!made) throw new HttpError(409, 'הקישור לא נוצר. אולי כבר יש כזה.');
  await sendLinks(res, business, jobId);
}

module.exports = { handleLinks, linkFor, countVisit };
