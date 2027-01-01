const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const { assertDisposableDatabase } = require('../support/test-database');

assertDisposableDatabase();
process.env.SESSION_SECRET ||= 'event-pages-integration-session-secret';
delete process.env.ANTHROPIC_API_KEY; // never call the paid service from a test
const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
const staffHandler = require('../../api/staff');
const jobsHandler = require('../../api/jobs');
const { forgetOldBuyerIds } = require('../../api/_lib/buyer-data');

const ids = n => `5${n}000000-0000-4000-8000-0000000000e1`;
const mine = { user: ids(1), business: ids(2) };
const other = { user: ids(3), business: ids(4) };
const worker = ids(5);
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

async function invoke(endpoint, { method = 'GET', body, query = {}, user, headers = {} } = {}) {
  const cookie = user ? { cookie: `session=${jwt.sign({ userId: user }, process.env.SESSION_SECRET)}` } : {};
  const res = {
    statusCode: 200, headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    send(value) { this.body = value; return this; },
    end() { return this; }
  };
  await endpoint({ method, body, query, headers: { ...cookie, ...headers } }, res);
  return res;
}
const call = (resource, options = {}) => invoke(staffHandler, { ...options, query: { resource, ...options.query } });

async function clean() {
  const businesses = [mine.business, other.business];
  await pool.query('delete from tickets where order_id in (select id from ticket_orders where business_id = any($1))', [businesses]);
  for (const table of ['ticket_orders', 'event_links', 'ticket_categories', 'coupons', 'event_artists', 'event_pages', 'jobs', 'business_members']) {
    await pool.query(`delete from ${table} where business_id = any($1)`, [businesses]);
  }
  await pool.query('delete from staff where business_id = any($1)', [businesses]);
  await pool.query('delete from businesses where id = any($1)', [businesses]);
  await pool.query('delete from users where id = any($1)', [[mine.user, other.user, worker]]);
}

beforeAll(async () => {
  await clean();
  for (const [i, who] of [mine, other].entries()) {
    await pool.query('insert into users (id, google_sub, email) values ($1, $2, $3)', [who.user, `event-pages-${i}`, `e${i}@example.test`]);
    await pool.query("insert into businesses (id, owner_user_id, name, business_type) values ($1, $2, 'Pages', 'event_production')", [who.business, who.user]);
    await pool.query("insert into business_members (business_id, user_id, role) values ($1, $2, 'owner')", [who.business, who.user]);
  }
  await pool.query("insert into users (id, google_sub, email) values ($1, 'event-pages-worker', 'w@example.test')", [worker]);
  await pool.query("insert into business_members (business_id, user_id, role) values ($1, $2, 'worker')", [mine.business, worker]);
});
afterAll(async () => { await clean(); await pool.end(); });

const event = (over = {}) => ({
  title: 'SYCHO', date: '2099-09-04', slug: 'sycho', producerName: 'Sycho', flyerDataUrl: PNG, coverDataUrl: PNG,
  rounds: [{ name: 'First', priceCents: 18000, quantity: 2 }, { name: 'Closed', priceCents: 1, quantity: 5, salesEnd: '2020-01-01' }],
  artists: [{ name: 'Shimshi', note: 'Sycho family' }], details: { endDate: '2099-09-05', minAge: 18, rules: 'Bring ID' }, ...over
});
const buyer = (slug, round, over = {}) => ({
  slug, ticketCategoryId: round, buyerName: 'Dana Levi', buyerPhone: '052-1234567', buyerEmail: 'dana@example.com', buyerBirthDate: '1999-05-20',
  buyerInstagram: '@dana', buyerGender: 'female', idNumber: '123456782', rulesAccepted: true, website: '', ...over
});
async function newEvent({ publish = true, ...over } = {}) {
  const created = await call('event-pages', { method: 'POST', user: mine.user, body: event(over) });
  expect(created.statusCode).toBe(200);
  const { jobId } = created.body;
  const saved = await call('event-pages', { method: 'PUT', user: mine.user, query: { jobId }, body: publish ? { published: true } : {} });
  return { jobId, ...saved.body.page };
}
const orders = jobId => pool.query('select * from ticket_orders where job_id = $1 order by created_at', [jobId]).then(r => r.rows);

describe('event pages with Postgres', () => {
  it('creates the event, rounds, artists and page together, or nothing at all', async () => {
    const page = await newEvent({ publish: false });
    expect(page.slug).toMatch(/^sycho-\d{4}$/);
    expect(page.published).toBe(false);
    expect(page.event.endDate).toBe('2099-09-05');
    expect(page.rounds.map(r => [r.name, r.state])).toEqual([['First', 'open'], ['Closed', 'ended']]);
    expect(page.artists[0].note).toBe('Sycho family');
    const count = () => pool.query('select count(*)::int as n from jobs where business_id = $1', [mine.business]).then(r => r.rows[0].n);
    const before = await count();
    expect((await call('event-pages', { method: 'POST', user: mine.user, body: event({ date: 'soon' }) })).statusCode).toBe(400);
    expect((await call('event-pages', { method: 'POST', user: mine.user, body: event({ flyerDataUrl: 'data:image/svg+xml;base64,AAAA' }) })).statusCode).toBe(400);
    expect((await call('event-pages', { method: 'POST', user: worker, body: event() })).statusCode).toBe(403);
    expect(await count()).toBe(before);
    expect((await call('event-pages', { user: mine.user })).body.rules).toBe('Bring ID');
    expect((await call('event-pages', { user: other.user })).body.rules).toBe('');
    const { body: { jobs } } = await invoke(jobsHandler, { user: mine.user });
    expect(jobs.find(j => j.id === page.jobId).pageSlug).toBe(page.slug);
  });

  it('shows a draft only to its own team, and anyone a published page', async () => {
    const page = await newEvent({ publish: false });
    const query = { slug: page.slug };
    for (const user of [undefined, other.user]) {
      expect((await call('event-site', { query, user })).statusCode).toBe(404);
      expect((await call('event-image', { query: { ...query, kind: 'flyer' }, user })).statusCode).toBe(404);
    }
    expect((await call('event-site', { query, user: worker })).statusCode).toBe(200);
    expect((await call('event-orders', { method: 'POST', body: buyer(page.slug, page.rounds[0].id) })).statusCode).toBe(404);
    await call('event-pages', { method: 'PUT', user: mine.user, query: { jobId: page.jobId }, body: { published: true } });
    const site = await call('event-site', { query });
    expect(site.statusCode).toBe(200);
    expect(site.body).toContain('SYCHO');
    expect((await call('event-image', { query: { ...query, kind: 'flyer' } })).headers['Content-Type']).toBe('image/png');
    expect((await call('event-image', { query: { ...query, kind: 'constructor' } })).statusCode).toBe(404);
    expect((await call('event-site', { query: { slug: "x' or 1=1" } })).statusCode).toBe(404);
  });

  it('drops the large leftovers of the old redrawn artwork, unsent and then on the first save', async () => {
    const page = await newEvent();
    const query = { jobId: page.jobId };
    await pool.query(`update event_pages set design = design || '{"print": {"hero": {"w": 9}}}' where job_id = $1`, [page.jobId]);
    expect(JSON.stringify((await call('event-pages', { user: mine.user, query })).body)).not.toContain('"print"');
    expect((await call('event-image', { query: { slug: page.slug, kind: 'print-hero' } })).statusCode).toBe(404);
    await call('event-pages', { method: 'PUT', user: mine.user, query, body: { design: { background: 'down', styles: { title: { bold: false } } } } });
    const { rows: [{ design }] } = await pool.query('select design from event_pages where job_id = $1', [page.jobId]);
    expect([design.print, design.background, design.styles]).toEqual([undefined, 'down', { title: { bold: false } }]);
  });

  it('keeps the pictures of added sections apart from the design, and drops them with their section', async () => {
    const page = await newEvent({ publish: false });
    const query = { jobId: page.jobId }, image = { slug: page.slug, kind: 'section-text1' };
    const save = body => call('event-pages', { method: 'PUT', user: mine.user, query, body });
    const design = { sections: [{ key: 'text1', text: 'Hi' }] };
    const saved = (await save({ design, images: { text1: PNG } })).body.page;
    expect(Object.keys(saved.images)).toEqual(['text1']);
    expect(JSON.stringify(saved.design)).not.toContain('base64');
    for (const user of [undefined, other.user]) expect((await call('event-image', { query: image, user })).statusCode).toBe(404);
    expect((await save({ design: { ...design, gap: 40 }, published: true })).body.page.images.text1).toBeTruthy(); // still there
    expect((await call('event-image', { query: image })).headers['Content-Type']).toBe('image/png');
    expect((await call('event-image', { query: { ...image, kind: 'section-text2' } })).statusCode).toBe(404);
    // The picture of the opening belongs to the page and not to a section, so it stays whatever sections there are.
    expect(Object.keys((await save({ images: { opening: PNG } })).body.page.images).sort()).toEqual(['opening', 'text1']);
    expect((await call('event-image', { query: { ...image, kind: 'section-opening' } })).headers['Content-Type']).toBe('image/png');
    expect(Object.keys((await save({ design, images: { opening: null } })).body.page.images)).toEqual(['text1']);
    for (const images of [{ opening: 'data:image/svg+xml;base64,AAAA' }, { text1: 'data:image/svg+xml;base64,AAAA' }, { evil: PNG }, 'x']) expect((await save({ images })).statusCode).toBe(400);
    expect((await call('event-pages', { method: 'PUT', user: other.user, query, body: { images: { text1: null } } })).statusCode).toBe(404);
    expect((await save({ design: { sections: [] } })).body.page.images).toEqual({});
  });

  it("answers 404 for another business's event and changes nothing", async () => {
    const page = await newEvent();
    const query = { jobId: page.jobId };
    expect((await call('event-pages', { user: other.user, query })).body.page).toBe(null);
    expect((await call('event-pages', { method: 'PUT', user: other.user, query, body: { title: 'Taken', published: false } })).statusCode).toBe(404);
    expect((await call('event-pages', { method: 'PUT', user: worker, query, body: { title: 'Taken' } })).statusCode).toBe(403);
    const key = (await call('event-orders', { method: 'POST', body: buyer(page.slug, page.rounds[0].id) })).body.key;
    const [order] = await orders(page.jobId);
    expect((await call('orders', { user: other.user, query: { id: order.id } })).statusCode).toBe(404);
    expect((await call('orders', { user: worker, query: { id: order.id } })).statusCode).toBe(403);
    const mineAgain = (await call('event-pages', { user: mine.user, query })).body.page;
    expect([mineAgain.event.title, mineAgain.published]).toEqual(['SYCHO', true]);
    const seen = (await call('orders', { user: mine.user, query: { id: order.id } })).body.order;
    expect(seen.buyerIdNumber).toBe('123456782');
    expect(seen.ticketPath).toBe(`/e/${page.slug}#ticket=${key}`);
  });

  it('takes an order, keeps the ID encrypted, and shows the ticket only once approved', async () => {
    const page = await newEvent();
    const sent = await call('event-orders', { method: 'POST', body: buyer(page.slug, page.rounds[0].id) });
    expect(sent.statusCode).toBe(200);
    const [row] = await orders(page.jobId);
    expect([row.status, row.gross_amount_cents, row.platform_fee_cents, row.quantity]).toEqual(['pending', 18000, 900, 1]);
    expect(JSON.stringify(row)).not.toContain('123456782');
    const headers = { 'x-ticket-key': sent.body.key };
    const pending = (await call('event-orders', { headers })).body.order;
    expect([pending.status, pending.tickets.length, pending.id, pending.feeCents]).toEqual(['pending', 0, undefined, 900]);
    expect(page.rounds[0].feeCents).toBe(900);
    expect((await call('event-orders', { headers: { 'x-ticket-key': 'x'.repeat(32) } })).statusCode).toBe(404);
    expect((await call('event-orders')).statusCode).toBe(404);
    await call('orders', { method: 'PATCH', user: mine.user, query: { id: row.id }, body: { status: 'confirmed' } });
    const approved = (await call('event-orders', { headers })).body.order;
    expect(approved.tickets).toHaveLength(1);
    // The fee is the buyer's: the producer's income is the whole ticket price.
    const { summary } = (await call('summary', { user: mine.user, query: { jobId: page.jobId } })).body;
    expect([summary.grossRevenue, summary.platformFee, summary.netRevenue]).toEqual([180, 9, 180]);
    expect(approved.tickets[0].qrDataUrl).toMatch(/^data:image\/png/);
    await call('orders', { method: 'PATCH', user: mine.user, query: { id: row.id }, body: { status: 'cancelled' } });
    expect((await call('event-orders', { headers })).body.order.tickets).toHaveLength(0);
  });

  it('refuses bad details, closed rounds, a second order and more than there are', async () => {
    const page = await newEvent();
    const [open, closed] = page.rounds;
    const send = (over, round = open.id) => call('event-orders', { method: 'POST', body: buyer(page.slug, round, over) });
    for (const wrong of [{ idNumber: '123456789' }, { buyerBirthDate: 'x' }, { buyerBirthDate: '2000-02-31' }, { buyerEmail: 'dana' }, { buyerPhone: '12' }, { buyerGender: 'x' }, { buyerInstagram: 'https://evil.test/x' }, { rulesAccepted: false }, { website: 'spam' }, { couponCode: 'NOPE' }, { buyerName: { a: 1 } }]) {
      expect((await send(wrong)).statusCode).toBe(400);
    }
    expect((await send({}, closed.id)).statusCode).toBe(409);
    expect((await send({}, other.business)).statusCode).toBe(404);
    expect(await orders(page.jobId)).toHaveLength(0);
    // The same person twice at the same moment: one order.
    const twice = await Promise.all([send({}), send({})]);
    expect(twice.map(r => r.statusCode).sort()).toEqual([200, 409]);
    // One place left, two people.
    const last = await Promise.all([send({ idNumber: 'AB12345', passport: true }), send({ idNumber: 'CD12345', passport: true })]);
    expect(last.map(r => r.statusCode).sort()).toEqual([200, 409]);
    expect(await orders(page.jobId)).toHaveLength(2);
  });

  it('asks for the age that the buyer will have on the day of the event', async () => {
    const soon = new Date(Date.now() + 20 * 864e5).toISOString().slice(0, 10), years = Number(soon.slice(0, 4)) - 18;
    const page = await newEvent({ date: soon, details: { minAge: 18 } });
    const order = (buyerBirthDate, over = {}) => call('event-orders', { method: 'POST', body: buyer(page.slug, page.rounds[0].id, { buyerBirthDate, ...over }) });
    const dayAfter = new Date(Date.parse(soon) + 864e5).toISOString().slice(5, 10);
    expect((await order(dayAfter === '01-01' ? `${years + 1}-01-01` : `${years}-${dayAfter}`)).statusCode).toBe(400);
    expect((await order(soon.slice(5) === '02-29' ? `${years}-02-28` : `${years}-${soon.slice(5)}`)).statusCode).toBe(200);
    expect((await orders(page.jobId))[0].buyer_age).toBe(18);
  });

  it('counts what comes through a link, and credits its staff member', async () => {
    const page = await newEvent(), query = { jobId: page.jobId }, key = 'event-links';
    const { body: { staff } } = await call(undefined, { method: 'POST', user: mine.user, body: { name: 'Roni' } });
    await pool.query('update business_members set staff_id = $1 where user_id = $2', [staff.id, worker]);
    expect((await call(key, { method: 'POST', user: worker, query, body: { name: 'x' } })).statusCode).toBe(403);
    expect((await call(key, { method: 'POST', user: mine.user, query, body: { name: ' ' } })).statusCode).toBe(400);
    await call(key, { method: 'POST', user: mine.user, query, body: { name: 'Instagram story' } });
    const { links } = (await call(key, { method: 'POST', user: mine.user, query, body: { staffIds: [staff.id] } })).body;
    expect(links).toHaveLength(2);
    const theirs = links.find(l => l.staffId), named = links.find(l => !l.staffId);
    expect([theirs.name, named.name]).toEqual(['Roni', 'Instagram story']);
    // One for each person.
    expect((await call(key, { method: 'POST', user: mine.user, query, body: { staffIds: [staff.id] } })).statusCode).toBe(409);

    // A visit counts for the public, not for the team, and an unknown link answers the same.
    const visit = (body, user) => call('event-visits', { method: 'POST', body, user });
    expect((await visit({ slug: page.slug, via: theirs.code })).statusCode).toBe(204);
    await visit({ slug: page.slug, via: theirs.code }, mine.user);
    for (const body of [undefined, { slug: page.slug, via: 'zzzzzzz' }, { slug: page.slug, via: { a: 1 } }]) expect((await visit(body)).statusCode).toBe(204);

    expect((await call('event-orders', { method: 'POST', body: buyer(page.slug, page.rounds[0].id, { via: theirs.code }) })).statusCode).toBe(200);
    expect((await call('event-orders', { method: 'POST', body: buyer(page.slug, page.rounds[0].id, { via: 'zzzzzzz', idNumber: '000000018', buyerPhone: '0541111111', buyerEmail: 'b@example.com' }) })).statusCode).toBe(200);
    const [first, second] = await orders(page.jobId);
    expect([first.link_id, first.sold_by_staff_id, second.link_id]).toEqual([theirs.id, staff.id, null]);
    await call('orders', { method: 'PATCH', user: mine.user, query: { id: first.id }, body: { status: 'confirmed' } });
    expect((await call('orders', { user: mine.user, query: { id: first.id } })).body.order.cameFrom).toBe('Roni');
    const now = (await call(key, { user: mine.user, query })).body, row = now.links.find(l => l.id === theirs.id);
    expect([row.visits, row.orders, row.tickets, row.incomeCents, now.plain.orders]).toEqual([1, 1, 1, 18000, 1]);
    // The staff member sees that link alone, without money.
    const seen = (await call(key, { user: worker, query })).body;
    expect([seen.links.map(l => l.id), seen.links[0].incomeCents, seen.plain]).toEqual([[theirs.id], undefined, null]);

    // Another business can't see, add or delete.
    const id = { id: named.id };
    expect((await call(key, { user: other.user, query })).statusCode).toBe(404);
    expect((await call(key, { method: 'POST', user: other.user, query, body: { name: 'x' } })).statusCode).toBe(404);
    expect((await call(key, { method: 'DELETE', user: other.user, query: id })).statusCode).toBe(404);
    expect((await call(key, { method: 'PATCH', user: other.user, query: id, body: { name: 'x' } })).statusCode).toBe(404);
    expect((await call(key, { method: 'DELETE', user: mine.user, query: { id: 'nope' } })).statusCode).toBe(404);
    const theirEvent = await call('event-pages', { method: 'POST', user: other.user, body: event() });
    expect((await call(key, { method: 'POST', user: other.user, query: { jobId: theirEvent.body.jobId }, body: { staffIds: [staff.id] } })).statusCode).toBe(409);
    expect((await call(key, { user: mine.user, query })).body.links).toHaveLength(2);

    // Deleted: the order still knows where it came from, new ones don't count.
    expect((await call(key, { method: 'DELETE', user: mine.user, query: { id: theirs.id } })).statusCode).toBe(200);
    await visit({ slug: page.slug, via: theirs.code });
    const { rows: [old] } = await pool.query('select visits from event_links where id = $1', [theirs.id]);
    expect([old.visits, (await orders(page.jobId))[0].link_id]).toEqual([1, theirs.id]);
    await pool.query('update business_members set staff_id = null where user_id = $1', [worker]);
  });

  it('keeps addresses unique, forgets old ID numbers, and goes away with its event', async () => {
    const [one, two] = [await newEvent(), await newEvent()];
    expect((await call('event-pages', { method: 'PUT', user: mine.user, query: { jobId: two.jobId }, body: { slug: one.slug } })).statusCode).toBe(409);
    expect((await call('event-pages', { method: 'PUT', user: mine.user, query: { jobId: two.jobId }, body: { slug: '../x' } })).statusCode).toBe(400);
    await call('event-orders', { method: 'POST', body: buyer(one.slug, one.rounds[0].id) });
    await forgetOldBuyerIds();
    expect((await orders(one.jobId))[0].buyer_id_encrypted).not.toBe(null);
    await pool.query("update jobs set date = '2020-01-01' where id = $1", [one.jobId]);
    await forgetOldBuyerIds();
    const [kept] = await orders(one.jobId);
    expect([kept.buyer_id_encrypted, kept.buyer_id_fingerprint, kept.buyer_name]).toEqual([null, null, 'Dana Levi']);
    expect((await invoke(jobsHandler, { method: 'DELETE', user: mine.user, query: { id: one.jobId } })).statusCode).toBe(200);
    expect((await call('event-site', { query: { slug: one.slug } })).statusCode).toBe(404);
  });

  it('gives an older event a page, and says when flyer reading is off', async () => {
    const { rows: [job] } = await pool.query("insert into jobs (business_id, title, date) values ($1, 'ישן', '2099-01-01') returning id", [mine.business]);
    expect((await call('event-pages', { user: mine.user, query: { jobId: job.id } })).body.page).toBe(null);
    const made = await call('event-pages', { method: 'PUT', user: mine.user, query: { jobId: job.id }, body: {} });
    expect(made.body.page.slug).toMatch(/^event-\d{4}$/);
    const read = await call('flyer-reader', { method: 'POST', user: mine.user, body: { flyerDataUrl: PNG } });
    expect(read.body).toEqual({ reading: null, reason: 'off' });
    // Keywords are enough without a flyer, and one of the two is needed.
    expect((await call('flyer-reader', { method: 'POST', user: mine.user, body: { keywords: ['techno'] } })).statusCode).toBe(200);
    expect((await call('flyer-reader', { method: 'POST', user: mine.user, body: { keywords: [' ', 5] } })).statusCode).toBe(400);
    expect((await call('flyer-reader', { method: 'POST', user: worker, body: { flyerDataUrl: PNG } })).statusCode).toBe(403);
    expect((await call('flyer-reader', { method: 'POST', body: { flyerDataUrl: PNG } })).statusCode).toBe(401);
    // The same for changes asked for in words.
    const asked = (user, body) => call('page-assistant', { method: 'POST', user, body });
    expect((await asked(mine.user, { prompt: 'Make it blue', page: { design: {} } })).body).toEqual({ answer: null, reason: 'off' });
    expect((await asked(mine.user, { prompt: ' ' })).statusCode).toBe(400);
    expect((await asked(worker, { prompt: 'x' })).statusCode).toBe(403);
    expect((await asked(undefined, { prompt: 'x' })).statusCode).toBe(401);
    expect((await call('page-assistant', { user: mine.user })).statusCode).toBe(405);
  });
});
