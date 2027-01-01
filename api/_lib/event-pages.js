// Events' public pages: creating an event with its page, editing the page, showing it to buyers and
// taking their orders. Reached through api/staff.js (see vercel.json for the addresses).
const crypto = require('crypto');
const { query, withTransaction } = require('./db');
const { getUserIdFromRequest } = require('./session');
const { canEditBusiness, hasFullAccess } = require('./permissions');
const { checkImage, isUuid, isIsoDate, RASTER_IMAGE_TYPES } = require('./validate');
const { securityEvent } = require('./telemetry');
const { HttpError, findActiveCoupon, reserveOrder } = require('./ticket-orders');
const { isIsraeliId, hideBuyerId, fingerprint, birthDate, ageOn } = require('./buyer-data');
const { qrDataUrl } = require('./qr');
const { ticketEvent } = require('./event-ticket');
const { readFlyer } = require('./flyer-reader');
const { assist } = require('./page-assistant');
const { isConfigured } = require('./claude');
const { library } = require('./templates');
const { onlineFee } = require('./billing');
const { handleLinks, linkFor, countVisit } = require('./event-links');
const { cleanDesign, cleanWords, documentHtml, starter, ADDED, KITS } = require('../../js/event-render.js');
const PICTURED = ['opening', ...ADDED]; // what can have a picture of its own beside the design

const PUBLIC_RESOURCES = ['event-site', 'event-image', 'event-orders', 'event-visits'];
const TEAM_RESOURCES = ['event-pages', 'event-links', 'flyer-reader', 'page-assistant'];
const MAX_IMAGE = 2.6 * 1024 * 1024; // the flyer, logo and cover together stay under Vercel's 4.5MB body
const MAX_LOGO = 900 * 1024;
const AI_USES_A_DAY = 80; // flyers read and edits asked for in words, together, for each business
const ORDERS_PER_SOURCE_AN_HOUR = 60; // high, because phones on one mobile network can share an address
const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,58}[a-z0-9])$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
const wholeNumber = (value, max) => Math.min(max, Math.max(0, Math.round(Number(value) || 0)));

function israelNow() {
  const [day, time] = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Jerusalem', dateStyle: 'short', timeStyle: 'short' }).format(new Date()).split(' ');
  return { day, time };
}

// ---------- What the page shows ----------
function cleanDetails(input) {
  const d = input && typeof input === 'object' ? input : {};
  const minAge = wholeNumber(d.minAge, 99);
  return { tagline: text(d.tagline, 160), endTime: TIME.test(d.endTime || '') ? d.endTime : '', endDate: isIsoDate(d.endDate) ? d.endDate : '', minAge: minAge || null, contactPhone: text(d.contactPhone, 30),
    extraTitle: text(d.extraTitle, 80), extraText: text(d.extraText, 4000), rules: text(d.rules, 12000) };
}

// A night event is still on after midnight, so its day ends at 6 in the morning.
function isOver(job, now) {
  if (job.status === 'completed') return true;
  const lastDay = job.endDate && job.endDate > job.date ? job.endDate : job.date;
  if (!isIsoDate(lastDay) || lastDay >= now.day) return false;
  const dayAfter = new Date(Date.parse(`${lastDay}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
  return !(dayAfter === now.day && now.time < '06:00');
}
function roundState(round, over, now) {
  if (over || (round.salesEnd && round.salesEnd < now.day)) return 'ended';
  if (round.soldCount >= round.quantity) return 'soldout';
  return round.salesStart && round.salesStart > now.day ? 'soon' : 'open';
}

// 'print' is left over from pages that used redrawn artwork. It's large, and goes when the page is saved.
const PAGE_SELECT = `p.slug, p.published, p.producer_name as "producerName", p.design - 'print' - 'images' as design, p.details,
  array(select jsonb_object_keys(coalesce(p.design->'images', '{}'))) as "imageKeys",
  p.logo_data_url is not null as "hasLogo", p.flyer_data_url is not null as "hasFlyer",
  (extract(epoch from p.updated_at) * 1000)::bigint::text as version`;
const JOB_SELECT = `j.id as "jobId", j.business_id as "businessId", j.title, j.description, j.date, j.time, j.location, j.status,
  (select b.platform_fee_bps from businesses b where b.id = j.business_id) as "platformFeeBps"`;

// Whether an event is on today. The scanner points it out when it isn't.
function eventDay(job) {
  const now = israelNow();
  if (!isIsoDate(job.date)) return 'today';
  return isOver({ ...job, status: '' }, now) ? 'past' : job.date > now.day ? 'ahead' : 'today';
}

async function pageData(row) {
  const [{ rows: rounds }, { rows: artists }] = await Promise.all([
    query(
      `select c.id, c.name, c.price_cents as "priceCents", c.quantity, c.sales_start as "salesStart", c.sales_end as "salesEnd",
         coalesce((select sum(o.quantity) from ticket_orders o where o.ticket_category_id = c.id and o.status in ('pending', 'confirmed')), 0)::int as "soldCount"
       from ticket_categories c where c.job_id = $1 and c.business_id = $2 order by c.created_at, c.id`,
      [row.jobId, row.businessId]
    ),
    query(
      `select name, note, photo_data_url as "photoDataUrl", links, start_time as "startTime" from event_artists
       where job_id = $1 and business_id = $2 order by sort_order, created_at`,
      [row.jobId, row.businessId]
    )
  ]);
  const now = israelNow();
  const details = cleanDetails(row.details);
  const over = isOver({ ...row, endDate: details.endDate }, now);
  const image = kind => `/api/event-image?slug=${row.slug}&kind=${kind}&v=${row.version}`;
  return {
    slug: row.slug, published: row.published, producerName: row.producerName, design: cleanDesign(row.design),
    logoUrl: row.hasLogo ? image('logo') : null,
    flyerUrl: row.hasFlyer ? image('flyer') : null,
    images: Object.fromEntries(row.imageKeys.filter(key => PICTURED.includes(key)).map(key => [key, image(`section-${key}`)])), // pictures of added sections
    shareImageUrl: row.hasFlyer ? image('share') : null,
    event: { title: row.title, description: row.description || '', date: row.date, time: row.time || '', location: row.location || '', ...details, over },
    // `left` is for the producer's editor. Buyers get only what's drawn, and it's drawn only if the producer chose to show it.
    rounds: rounds.map(({ soldCount, quantity, ...round }) => ({ ...round, feeCents: onlineFee(round.priceCents, row.platformFeeBps), left: Math.max(0, quantity - soldCount), state: roundState({ ...round, soldCount, quantity }, over, now) })),
    artists
  };
}

async function findPage(slug) {
  if (typeof slug !== 'string' || !SLUG.test(slug)) return null;
  const { rows } = await query(`select ${PAGE_SELECT}, ${JOB_SELECT} from event_pages p join jobs j on j.id = p.job_id where p.slug = $1`, [slug]);
  return rows[0] || null;
}

// Before it's published, only people from the business can see a page.
async function canSee(req, page) {
  if (page.published) return true;
  const userId = getUserIdFromRequest(req);
  if (!userId) return false;
  const { rowCount } = await query('select 1 from business_members where business_id = $1 and user_id = $2', [page.businessId, userId]);
  return rowCount > 0;
}

// ---------- Buyers ----------
const PAGE_CSP = "default-src 'none'; script-src 'self'; connect-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; form-action 'self'; base-uri 'none'; frame-ancestors 'none'";

async function handleSite(req, res) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Content-Security-Policy', PAGE_CSP);
  res.setHeader('Cache-Control', 'private, no-cache');
  const page = await findPage(req.query.slug);
  if (!page || !(await canSee(req, page))) {
    res.status(404).send(`<!DOCTYPE html><html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>הדף לא נמצא</title></head>
<body style="display:grid;place-content:center;min-height:90vh;padding:24px;font:1.1rem/1.6 system-ui,sans-serif"><h1>הדף לא נמצא</h1><p>ייתכן שהאירוע עוד לא פורסם, או שהקישור השתנה.</p></body></html>`);
    return;
  }
  const host = String(req.headers['x-forwarded-host'] || req.headers.host || '');
  const origin = /^[a-z0-9.-]+(:\d+)?$/i.test(host) ? `https://${host}` : '';
  res.status(200).send(documentHtml(await pageData(page), { origin, notice: page.published ? '' : 'טיוטה: רק הצוות שלכם רואה את הדף. פרסמו אותו מעמוד האירוע באפליקציה.' }));
}

const IMAGE_COLUMNS = { logo: 'p.logo_data_url', flyer: 'p.flyer_data_url', share: 'coalesce(j.cover_image_data_url, p.flyer_data_url)' };
async function handleImage(req, res) {
  const kind = String(req.query.kind), section = PICTURED.find(key => kind === `section-${key}`);
  const page = section || Object.hasOwn(IMAGE_COLUMNS, kind) ? await findPage(req.query.slug) : null;
  if (!page || !(await canSee(req, page))) { res.status(404).end(); return; }
  const { rows } = section ? await query("select design->'images'->>$2 as image from event_pages where slug = $1", [page.slug, section])
    : await query(`select ${IMAGE_COLUMNS[kind]} as image from event_pages p join jobs j on j.id = p.job_id where p.slug = $1`, [page.slug]);
  const match = /^data:image\/([a-z]+);base64,(.+)$/i.exec(rows[0]?.image || '');
  if (!match || !RASTER_IMAGE_TYPES.includes(match[1].toLowerCase())) { res.status(404).end(); return; }
  res.setHeader('Content-Type', `image/${match[1].toLowerCase()}`);
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // The address changes whenever the page is saved, so a stored picture is never an old one.
  res.setHeader('Cache-Control', page.published ? 'public, max-age=31536000, immutable' : 'private, max-age=300');
  res.status(200).send(Buffer.from(match[2], 'base64'));
}

function readBuyer(body, minAge, eventDay) {
  const born = birthDate(body.buyerBirthDate);
  const buyer = {
    buyer_name: text(body.buyerName, 100), buyer_phone: text(body.buyerPhone, 30), buyer_email: text(body.buyerEmail, 160),
    buyer_instagram: text(body.buyerInstagram, 100), buyer_birth_date: born, buyer_age: born ? ageOn(born, isIsoDate(eventDay) ? eventDay : israelNow().day) : 0, buyer_gender: body.buyerGender
  };
  if (buyer.buyer_name.length < 2) throw new HttpError(400, 'חסר שם מלא.');
  if (!/^[\d\s()+-]{9,30}$/.test(buyer.buyer_phone) || buyer.buyer_phone.replace(/\D/g, '').length < 9) throw new HttpError(400, 'מספר הטלפון לא תקין.');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(buyer.buyer_email)) throw new HttpError(400, 'כתובת האימייל לא תקינה.');
  if (!born) throw new HttpError(400, 'תאריך הלידה לא תקין.');
  if (minAge && buyer.buyer_age < minAge) throw new HttpError(400, `הכניסה לאירוע מגיל ${minAge}.`);
  if (buyer.buyer_gender !== 'male' && buyer.buyer_gender !== 'female') throw new HttpError(400, 'יש לבחור מגדר.');
  if (!buyer.buyer_instagram) throw new HttpError(400, 'חסר שם משתמש באינסטגרם.');
  // A link is allowed only to Instagram: the team opens it from the order.
  if (/^https?:|\//i.test(buyer.buyer_instagram)) {
    const name = /^(?:https?:\/\/)?(?:www\.)?instagram\.com\/([\w.]+)/i.exec(buyer.buyer_instagram)?.[1];
    if (!name) throw new HttpError(400, 'שם המשתמש באינסטגרם לא תקין.');
    buyer.buyer_instagram = name;
  }
  const id = text(body.idNumber, 20).replace(/[\s-]/g, '').toUpperCase();
  if (body.passport ? !/^[A-Z0-9]{5,15}$/.test(id) : !isIsraeliId(id)) throw new HttpError(400, body.passport ? 'מספר הדרכון לא תקין.' : 'מספר תעודת הזהות לא תקין.');
  return { buyer, id: body.passport ? `P${id}` : id.padStart(9, '0') };
}

async function createOrder(req, res) {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (body.website) throw new HttpError(400, 'ההזמנה לא נשלחה.'); // a field people don't see; only bots fill it
  const page = await findPage(body.slug);
  if (!page?.published || !isUuid(body.ticketCategoryId)) throw new HttpError(404, 'הדף לא נמצא.');
  const data = await pageData(page);
  const round = data.rounds.find(r => r.id === body.ticketCategoryId);
  if (!round) throw new HttpError(404, 'סוג הכרטיס לא נמצא.');
  if (round.state === 'soldout') throw new HttpError(409, 'הכרטיסים בסבב הזה אזלו.');
  if (round.state !== 'open') throw new HttpError(409, 'המכירה של הסבב הזה סגורה.');
  if (data.event.rules && body.rulesAccepted !== true) throw new HttpError(400, 'כדי להזמין צריך לאשר את תקנון האירוע.');
  const { buyer, id } = readBuyer(body, data.event.minAge, data.event.date);
  const coupon = await findActiveCoupon(page.jobId, body.couponCode);
  if (text(body.couponCode, 50) && !coupon) throw new HttpError(400, 'קוד ההנחה לא תקין.');

  // Whose link it was. An order through a staff member's link is theirs, like one that they typed in themselves.
  const link = await linkFor(page.jobId, body.via);

  const source = fingerprint('source', String(req.headers['x-real-ip'] || req.headers['x-forwarded-for'] || 'unknown').split(',')[0].trim());
  const idFingerprint = fingerprint(`buyer-id:${page.jobId}`, id);
  const key = crypto.randomBytes(24).toString('base64url');
  await withTransaction(async client => {
    // One order at a time for each event, so two sent together can't both pass the checks below.
    const { rows: [settings] } = await client.query(
      `select p.published, b.platform_fee_bps as "platformFeeBps" from event_pages p join businesses b on b.id = p.business_id
       where p.job_id = $1 for update of p`, [page.jobId]);
    if (!settings?.published) throw new HttpError(404, 'הדף לא נמצא.');
    const { rows: [seen] } = await client.query(
      `select exists (select 1 from ticket_orders where job_id = $1 and buyer_id_fingerprint = $2 and status in ('pending', 'confirmed')) as ordered,
         (select count(*) from ticket_orders where source_fingerprint = $3 and created_at > now() - interval '1 hour')::int as recent`,
      [page.jobId, idFingerprint, source]
    );
    if (seen.ordered) throw new HttpError(409, 'כבר יש הזמנה לאירוע הזה עם מספר הזהות הזה. פתחו את הקישור לכרטיס שקיבלתם בהזמנה.');
    if (seen.recent >= ORDERS_PER_SOURCE_AN_HOUR) throw new HttpError(429, 'נשלחו יותר מדי הזמנות מהרשת הזו. נסו שוב בעוד שעה.');
    await reserveOrder(client, {
      business: { id: page.businessId, platformFeeBps: settings.platformFeeBps }, jobId: page.jobId, ticketCategoryId: round.id, coupon, online: true,
      buyer: { ...buyer, access_key: key, buyer_id_encrypted: hideBuyerId(id), buyer_id_fingerprint: idFingerprint, source_fingerprint: source, ...(link ? { link_id: link.id, ...(link.staffId ? { sold_by_staff_id: link.staffId } : {}) } : {}) }
    });
  });
  res.status(200).json({ key });
}

async function showOrder(req, res) {
  const key = req.headers['x-ticket-key'];
  if (typeof key !== 'string' || !/^[\w-]{20,64}$/.test(key)) throw new HttpError(404, 'Not found');
  const { rows: [order] } = await query(
    `select o.id, o.job_id as "jobId", o.business_id as "businessId", o.status, o.buyer_name as "buyerName", o.gross_amount_cents as "grossAmountCents", o.platform_fee_cents as "feeCents", c.name as "categoryName"
     from ticket_orders o left join ticket_categories c on c.id = o.ticket_category_id where o.access_key = $1`, [key]);
  if (!order) throw new HttpError(404, 'Not found');
  const { id, jobId, businessId, ...shown } = order;
  const { rows } = await query('select code, checked_in_at from tickets where order_id = $1 order by created_at', [id]);
  shown.tickets = order.status === 'confirmed'
    ? await Promise.all(rows.map(async t => ({ qrDataUrl: await qrDataUrl(t.code), checkedIn: !!t.checked_in_at }))) : [];
  if (shown.tickets.length) shown.event = await ticketEvent(jobId, businessId);
  res.status(200).json({ order: shown });
}

async function answering(res, fn) {
  try {
    await fn();
  } catch (err) {
    if (!(err instanceof HttpError)) throw err;
    res.status(err.status).json({ error: err.message });
  }
}

async function handlePublic(req, res) {
  const { resource } = req.query;
  if (resource === 'event-visits') {
    if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
    // Someone who's signed in to the app is from the team, trying the link.
    if (!getUserIdFromRequest(req)) await countVisit(req.body?.slug, req.body?.via);
    res.status(204).end(); // the same answer whether there's such a link or not
    return;
  }
  if (resource !== 'event-orders') {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.status(405).json({ error: 'Method not allowed' }); return; }
    await (resource === 'event-site' ? handleSite(req, res) : handleImage(req, res));
    return;
  }
  res.setHeader('Cache-Control', 'no-store');
  await answering(res, async () => {
    if (req.method === 'POST') await createOrder(req, res);
    else if (req.method === 'GET') await showOrder(req, res);
    else throw new HttpError(405, 'Method not allowed');
  });
}

// ---------- The team ----------
function checkImages(body) {
  const error = checkImage(body.logoDataUrl, MAX_LOGO, 'Logo') || checkImage(body.flyerDataUrl, MAX_IMAGE, 'Flyer') || checkImage(body.coverDataUrl, MAX_IMAGE, 'Cover image');
  if (error) throw new HttpError(400, error);
  if (body.images === undefined) return;
  if (!body.images || typeof body.images !== 'object') throw new HttpError(400, 'Images are not valid');
  for (const [key, image] of Object.entries(body.images)) {
    const problem = PICTURED.includes(key) ? checkImage(image, MAX_LOGO, 'Section image') : 'Images are not valid';
    if (problem) throw new HttpError(400, problem);
  }
}

const slugFrom = (...names) => {
  const base = names.map(name => text(name, 60).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')).find(name => name.length >= 3) || 'event';
  return `${base.slice(0, 40).replace(/-+$/, '')}-${crypto.randomInt(1000, 10000)}`;
};

async function insertPage(client, business, jobId, body, title) {
  await client.query(
    `insert into event_pages (job_id, business_id, slug, producer_name, logo_data_url, flyer_data_url, design, details)
     values ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [jobId, business.id, slugFrom(body.slug, title), text(body.producerName, 100) || business.name,
      body.logoDataUrl || null, body.flyerDataUrl || null, JSON.stringify(body.design ? cleanDesign(body.design) : starter({ ...(body.flyerDataUrl ? { palette: KITS.graphic.palette } : { palette: KITS.warehouse.palette, font: 'poster', namesFont: 'poster' }), flyer: {} }, { kit: body.flyerDataUrl ? 'graphic' : 'warehouse' })), JSON.stringify(cleanDetails(body.details))]
  );
}

function cleanRounds(input) {
  return (Array.isArray(input) ? input : []).slice(0, 30).map(r => ({
    name: text(r?.name, 100), priceCents: wholeNumber(r?.priceCents, 100000000), quantity: wholeNumber(r?.quantity, 1000000), salesEnd: isIsoDate(r?.salesEnd) ? r.salesEnd : null
  })).filter(r => r.name);
}

// The whole event in one go: if any part fails, nothing is left half made.
async function createEvent(req, res, business) {
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  if (!canEditBusiness(business)) throw new HttpError(403, 'Not allowed to create events');
  if (business.businessType !== 'event_production') throw new HttpError(400, 'Only event businesses have event pages');
  const title = text(body.title, 120);
  if (!title) throw new HttpError(400, 'חסר שם לאירוע.');
  if (!isIsoDate(body.date)) throw new HttpError(400, 'חסר תאריך לאירוע.');
  const rounds = cleanRounds(body.rounds);
  if (rounds.length && !hasFullAccess(business)) throw new HttpError(403, 'Not allowed to manage tickets');
  checkImages(body);
  const jobId = await withTransaction(async client => {
    const { rows: [job] } = await client.query(
      `insert into jobs (business_id, title, description, location, contact_name, contact_phone, date, time, price, staff_ids, cover_image_data_url)
       values ($1, $2, $3, $4, '', '', $5, $6, 0, '[]', $7) returning id`,
      [business.id, title, text(body.description, 4000), text(body.location, 200), body.date, TIME.test(body.time || '') ? body.time : '', body.coverDataUrl || null]
    );
    for (const r of rounds) {
      // clock_timestamp(): inside a transaction now() is the same for every row, and rounds are shown in this order.
      await client.query(
        `insert into ticket_categories (business_id, job_id, name, price_cents, quantity, sales_end, created_at) values ($1, $2, $3, $4, $5, $6, clock_timestamp())`,
        [business.id, job.id, r.name, r.priceCents, r.quantity, r.salesEnd]
      );
    }
    const artists = (Array.isArray(body.artists) ? body.artists : []).slice(0, 60).map(a => ({ name: text(a?.name, 100), note: text(a?.note, 120), startTime: TIME.test(a?.startTime || '') ? a.startTime : null })).filter(a => a.name);
    for (const [i, a] of artists.entries()) {
      await client.query('insert into event_artists (business_id, job_id, name, note, sort_order, start_time) values ($1, $2, $3, $4, $5, $6)', [business.id, job.id, a.name, a.note, i, a.startTime]);
    }
    await insertPage(client, business, job.id, body, title);
    return job.id;
  });
  securityEvent(req, 'event_page.created', { 'app.event.id': jobId });
  res.status(200).json({ jobId });
}

async function savePage(req, res, business, jobId) {
  if (!canEditBusiness(business)) throw new HttpError(403, 'Not allowed to edit events');
  const body = req.body && typeof req.body === 'object' ? req.body : {};
  checkImages(body);
  if (body.slug !== undefined && !SLUG.test(body.slug)) throw new HttpError(400, 'כתובת הדף יכולה לכלול אותיות באנגלית קטנות, ספרות ומקפים, 3 עד 60 תווים.');
  if (body.title !== undefined && !text(body.title, 120)) throw new HttpError(400, 'חסר שם לאירוע.');
  let before;
  try {
    before = await withTransaction(async client => {
      const { rows: [job] } = await client.query('select title, cover_image_data_url as cover from jobs where id = $1 and business_id = $2 for update', [jobId, business.id]);
      if (!job) throw new HttpError(404, 'Not found');
      const { rows: [old] } = await client.query('select published from event_pages where job_id = $1', [jobId]);
      // An event from before there were pages gets one now, starting from its cover picture and the business's logo.
      if (!old) await insertPage(client, business, jobId, { logoDataUrl: business.logo_data_url, flyerDataUrl: job.cover, ...body }, job.title);
      const jobSets = [], jobParams = [jobId, business.id];
      const setJob = (column, value) => { jobParams.push(value); jobSets.push(`${column} = $${jobParams.length}`); };
      if (body.title !== undefined) setJob('title', text(body.title, 120));
      if (body.description !== undefined) setJob('description', text(body.description, 4000));
      if (body.coverDataUrl !== undefined) setJob('cover_image_data_url', body.coverDataUrl || null);
      if (jobSets.length) await client.query(`update jobs set ${jobSets.join(', ')} where id = $1 and business_id = $2`, jobParams);

      const sets = ['updated_at = clock_timestamp()'], params = [jobId, business.id];
      const set = (column, value) => { params.push(value); sets.push(`${column} = $${params.length}`); };
      if (body.slug !== undefined) set('slug', body.slug);
      if (typeof body.published === 'boolean') set('published', body.published);
      if (body.producerName !== undefined) set('producer_name', text(body.producerName, 100) || business.name);
      if (body.logoDataUrl !== undefined) set('logo_data_url', body.logoDataUrl || null);
      if (body.flyerDataUrl !== undefined) set('flyer_data_url', body.flyerDataUrl || null);
      // Pictures of added sections are kept beside the design. Only new ones are sent, and null takes one off.
      if (body.design !== undefined || body.images !== undefined) {
        const { rows: [current] } = await client.query('select design from event_pages where job_id = $1', [jobId]);
        const design = cleanDesign(body.design ?? current.design), images = { ...current.design.images, ...body.images };
        for (const key of Object.keys(images)) if (!images[key] || (key !== 'opening' && !design.sections.some(s => s.key === key))) delete images[key];
        set('design', JSON.stringify({ ...design, images }));
      }
      if (body.details !== undefined) set('details', JSON.stringify(cleanDetails(body.details)));
      await client.query(`update event_pages set ${sets.join(', ')} where job_id = $1 and business_id = $2`, params);
      return old || { published: false };
    });
  } catch (err) {
    if (err.code === '23505') throw new HttpError(409, 'הכתובת הזו כבר תפוסה. בחרו אחרת.');
    throw err;
  }
  if (typeof body.published === 'boolean' && body.published !== before.published) {
    securityEvent(req, body.published ? 'event_page.published' : 'event_page.unpublished', { 'app.event.id': jobId });
  }
  await sendPage(res, business, jobId);
}

async function sendPage(res, business, jobId) {
  const { rows: [row] } = await query(
    `select ${PAGE_SELECT}, ${JOB_SELECT} from event_pages p join jobs j on j.id = p.job_id where p.job_id = $1 and p.business_id = $2`, [jobId, business.id]);
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ page: row ? await pageData(row) : null, templates: await library() });
}

// Counted before asking, so a failed answer counts too: it may still have cost money. false: today's uses are over.
async function countAiUse(business) {
  const { rowCount } = await query(
    `insert into flyer_reads (business_id) select $1 where (select count(*) from flyer_reads where business_id = $1 and created_at > now() - interval '1 day') < $2`,
    [business.id, AI_USES_A_DAY]
  );
  return rowCount > 0;
}

// A change to the page, asked for in words. Nothing is saved here: the editor shows the answer's changes and the producer saves them.
async function handleAssistant(req, res, business) {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  if (!canEditBusiness(business)) throw new HttpError(403, 'Not allowed to edit events');
  if (business.businessType !== 'event_production') throw new HttpError(400, 'Only event businesses have event pages');
  const body = req.body && typeof req.body === 'object' ? req.body : {}, prompt = text(body.prompt, 1500);
  if (!prompt) throw new HttpError(400, 'חסרה בקשה.');
  if (!isConfigured()) { res.status(200).json({ answer: null, reason: 'off' }); return; }
  if (!await countAiUse(business)) { res.status(200).json({ answer: null, reason: 'limit' }); return; }
  const before = (Array.isArray(body.before) ? body.before : []).slice(-6).map(p => text(p, 500)).filter(Boolean);
  try {
    res.status(200).json({ answer: await assist(prompt, body.page && typeof body.page === 'object' ? body.page : {}, before, business.id) });
  } catch (err) {
    console.error('Page editing failed:', err.name, /^Page editing/.test(err.message) ? err.message : '');
    res.status(200).json({ answer: null, reason: 'failed' });
  }
}

async function handleFlyer(req, res, business) {
  if (req.method !== 'POST') throw new HttpError(405, 'Method not allowed');
  if (!canEditBusiness(business)) throw new HttpError(403, 'Not allowed to edit events');
  if (business.businessType !== 'event_production') throw new HttpError(400, 'Only event businesses have event pages');
  const { flyerDataUrl, swatches, keywords } = req.body || {}, words = cleanWords(keywords);
  const error = checkImage(flyerDataUrl, MAX_IMAGE, 'Flyer');
  if (error || (!flyerDataUrl && !words.length)) throw new HttpError(400, error || 'A flyer or keywords are required');
  if (!isConfigured()) { res.status(200).json({ reading: null, reason: 'off' }); return; }
  if (!await countAiUse(business)) { res.status(200).json({ reading: null, reason: 'limit' }); return; }
  const colors = (Array.isArray(swatches) ? swatches : []).filter(c => typeof c === 'string' && /^#[0-9a-f]{6}$/i.test(c)).slice(0, 8);
  try {
    res.status(200).json({ reading: await readFlyer(flyerDataUrl, colors, israelNow().day, words, { businessId: business.id, templates: (await library()).filter(t => t.rating >= 4).slice(0, 24) }) });
  } catch (err) {
    console.error('Flyer reading failed:', err.name, /^Flyer/.test(err.message) ? err.message : '');
    res.status(200).json({ reading: null, reason: 'failed' });
  }
}

async function handleTeam(req, res, business) {
  await answering(res, async () => {
    if (req.query.resource === 'event-links') { await handleLinks(req, res, business); return; }
    if (req.query.resource === 'flyer-reader') { await handleFlyer(req, res, business); return; }
    if (req.query.resource === 'page-assistant') { await handleAssistant(req, res, business); return; }
    if (req.method === 'POST') { await createEvent(req, res, business); return; }
    const { jobId } = req.query;
    // Without an event: the rules of the latest event that had any, to start a new one from.
    if (req.method === 'GET' && jobId === undefined) {
      if (!canEditBusiness(business)) throw new HttpError(403, 'Not allowed to edit events');
      const { rows } = await query(`select details->>'rules' as rules from event_pages where business_id = $1 and details->>'rules' <> '' order by created_at desc limit 1`, [business.id]);
      res.status(200).json({ rules: rows[0]?.rules || '', templates: await library() });
      return;
    }
    if (!isUuid(jobId)) throw new HttpError(404, 'Not found');
    if (req.method === 'PUT') { await savePage(req, res, business, jobId); return; }
    if (req.method !== 'GET') throw new HttpError(405, 'Method not allowed');
    if (!canEditBusiness(business) && !hasFullAccess(business)) throw new HttpError(403, 'Not allowed to edit events');
    await sendPage(res, business, jobId);
  });
}

module.exports = { AI_USES_A_DAY, handlePublic, handleTeam, PUBLIC_RESOURCES, TEAM_RESOURCES, isOver, roundState, eventDay };
