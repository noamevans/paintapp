const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const { assertDisposableDatabase } = require('../support/test-database');

assertDisposableDatabase();
process.env.SESSION_SECRET ||= 'admin-templates-integration-session-secret';
delete process.env.ANTHROPIC_API_KEY;
const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
const businessHandler = require('../../api/business');
const staffHandler = require('../../api/staff');

const ids = n => `6${n}000000-0000-4000-8000-0000000000f1`;
const admin = ids(1), producer = ids(2), business = ids(3);
async function invoke(endpoint, { method = 'GET', body, query, user }) {
  const res = { statusCode: 200, headers: {}, setHeader() {}, status(code) { this.statusCode = code; return this; }, json(value) { this.body = value; return this; }, send(value) { this.body = value; return this; }, end() { return this; } };
  await endpoint({ method, body, query, headers: user ? { cookie: `session=${jwt.sign({ userId: user }, process.env.SESSION_SECRET)}` } : {} }, res);
  return res;
}
const templates = options => invoke(businessHandler, { user: admin, ...options, query: { resource: 'admin-templates', ...options?.query } });
const usage = options => invoke(businessHandler, { user: admin, ...options, query: { resource: 'admin-ai' } });
const wipe = async () => { await pool.query('truncate page_templates, ai_calls, app_settings'); await pool.query('delete from business_members where business_id = $1', [business]); await pool.query('delete from businesses where id = $1', [business]); await pool.query('delete from users where id = any($1::uuid[])', [[admin, producer]]); };

beforeAll(async () => {
  await wipe();
  await pool.query(`insert into users (id, google_sub, email, name, is_super_admin) values ($1, 'tpl-admin', 'tpl-admin@example.test', 'Admin', true), ($2, 'tpl-producer', 'tpl-producer@example.test', 'Producer', false)`, [admin, producer]);
  await pool.query(`insert into businesses (id, owner_user_id, name, business_type) values ($1, $2, 'Night', 'event_production')`, [business, producer]);
  await pool.query(`insert into business_members (business_id, user_id, role) values ($1, $2, 'owner')`, [business, producer]);
});
afterAll(async () => { await wipe(); await pool.end(); });

describe('templates and AI usage for the platform admin', () => {
  it('nobody else gets in', async () => {
    for (const user of [producer, undefined]) for (const ask of [templates, usage]) expect((await ask({ user })).statusCode).toBe(403);
    expect((await pool.query('select 1 from page_templates')).rowCount).toBe(0);
  });
  it('puts new templates in the place of those that were never rated, and learns nothing from the old ones', async () => {
    await templates({ method: 'POST' });
    const { body: { waiting } } = await templates(), uuid = t => t.id.slice(2);
    await templates({ method: 'PATCH', query: { id: uuid(waiting[0]) }, body: { rating: 4 } });
    await templates({ method: 'PATCH', query: { id: uuid(waiting[1]) }, body: { inLibrary: true } });
    expect((await templates({ user: producer, method: 'POST', body: { refresh: true } })).statusCode).toBe(403);
    const { statusCode, body } = await templates({ method: 'POST', body: { refresh: true } }), left = body.waiting.map(t => t.id);
    expect(statusCode).toBe(200);
    expect(waiting.slice(2).filter(t => left.includes(t.id))).toEqual([]);
    expect([body.rated.map(t => t.id), left.includes(waiting[1].id), left.length]).toEqual([[waiting[0].id], true, 13]);
    expect([body.learned.ratings, body.learned.deleted]).toEqual([1, 0]);
    // Each belongs to a direction of its own.
    const { rows } = await pool.query(`select template->>'art' as art, template->>'hero' as hero from page_templates where rating is null and not in_library`);
    expect(new Set(rows.map(r => r.art)).size).toBe(12);
    expect(rows.every(r => r.art === r.hero)).toBe(true);
    await pool.query('delete from page_templates');
  });
  it('makes templates, learns from ratings and offers the good ones to producers', async () => {
    // Two at once make one batch.
    const [one] = await Promise.all([templates({ method: 'POST' }), templates({ method: 'POST' })]);
    expect(one.statusCode).toBe(200);
    const { rows: [{ n }] } = await pool.query('select count(*)::int as n from page_templates');
    expect(n).toBe(10);
    const { body: { waiting } } = await templates(), [good, bad] = waiting, uuid = t => t.id.slice(2);
    const offered = async () => (await invoke(staffHandler, { user: producer, query: { resource: 'event-pages' } })).body.templates;
    expect((await offered()).length).toBe(0); // not before they got five stars
    expect((await templates({ method: 'PATCH', query: { id: uuid(waiting[2]) }, body: { inLibrary: true } })).body.template.inLibrary).toBe(true); // or the admin showed them
    expect((await templates({ method: 'PATCH', query: { id: uuid(waiting[3]) }, body: { rating: 4 } })).body.template.inLibrary).toBe(false);
    expect((await templates({ method: 'PATCH', query: { id: uuid(good) }, body: { rating: 5, parts: { opening: 1, nothing: 1, fonts: 7 }, partNotes: { opening: ' big ', nothing: 'x', fonts: 3 }, note: ' yes ' } })).body.template).toMatchObject({ rating: 5, parts: { opening: 1 }, partNotes: { opening: 'big' }, note: 'yes', inLibrary: true });
    expect((await templates({ method: 'PATCH', query: { id: uuid(bad) }, body: { rating: 2 } })).body.template.inLibrary).toBe(false);
    for (const rating of [0, 6, 2.5, '5']) expect((await templates({ method: 'PATCH', query: { id: uuid(bad) }, body: { rating } })).statusCode).toBe(400);
    for (const id of ['x', '', ids(9)]) expect((await templates({ method: 'PATCH', query: { id }, body: { rating: 4 } })).statusCode).toBe(404);
    const after = (await templates()).body;
    expect([after.waiting.length, after.rated.length, after.learned.ratings]).toEqual([7, 3, 3]);
    // What producers get says nothing about how it was rated by hand.
    const list = await offered();
    expect(list[0].id).toBe(good.id);
    expect(list.length).toBe(2);
    expect(list.some(t => t.id === bad.id)).toBe(false);
    expect(Object.keys(list[0]).filter(key => ['note', 'partNotes', 'parts', 'madeBy'].includes(key))).toEqual([]);
    await templates({ method: 'PATCH', query: { id: uuid(good) }, body: { inLibrary: false } });
    expect((await offered()).some(t => t.id === good.id)).toBe(false);
    await templates({ method: 'POST' });
    expect((await templates()).body.waiting.length).toBe(10);
    expect((await templates({ method: 'POST', body: { now: true, wishes: ' more nature ' } })).body).toMatchObject({ wishes: 'more nature' });
    expect((await templates()).body.waiting.length).toBe(14);
  });
  it('edits and deletes a template, and learns from what was deleted', async () => {
    const [t, other] = (await templates()).body.waiting, id = t.id.slice(2);
    const edited = (await templates({ method: 'PATCH', query: { id }, body: { template: { ...t, label: 'שם חדש', art: null, hero: 'drawn', footer: '<b>', drawing: { place: 'behind', ground: 'url(x)', shapes: [{ kind: 'star', size: 1e9, color: 'red' }, { kind: 'script' }] } } } })).body.template;
    expect(edited).toMatchObject({ label: 'שם חדש', hero: 'drawn', footer: 'columns', drawing: { place: 'behind', ground: 'bg' } });
    expect(edited.drawing.shapes.map(s => [s.kind, s.size, s.color])).toEqual([['star', 140, 'accent']]);
    const before = (await templates()).body.learned.deleted;
    for (const user of [producer, undefined]) expect((await templates({ method: 'DELETE', user, query: { id } })).statusCode).toBe(403);
    expect((await templates({ method: 'DELETE', query: { id } })).statusCode).toBe(200);
    for (const again of [id, ids(9), 'x', '']) expect((await templates({ method: 'DELETE', query: { id: again } })).statusCode).toBe(404);
    for (const body of [{ rating: 5 }, { inLibrary: true }, { template: t }]) expect((await templates({ method: 'PATCH', query: { id }, body })).statusCode).toBe(404);
    const { body } = await templates();
    expect(body.learned.deleted).toBe(before + 1);
    expect([...body.waiting, ...body.rated].some(x => x.id === t.id)).toBe(false);
    expect(body.waiting.some(x => x.id === other.id)).toBe(true);
    expect((await invoke(staffHandler, { user: producer, query: { resource: 'event-pages' } })).body.templates.some(x => x.id === t.id)).toBe(false);
  });
  it('hides, shows and deletes several templates in one request', async () => {
    const [a, b, untouched] = (await templates()).body.waiting, list = [a, b].map(t => t.id.slice(2)), many = (body, user) => templates({ method: 'PATCH', body, ...(user === undefined ? {} : { user }) });
    const state = async () => (await pool.query('select in_library, deleted_at is not null as deleted from page_templates where id = any($1::uuid[]) order by id', [list])).rows;
    await many({ ids: list, inLibrary: true });
    expect((await many({ ids: list, inLibrary: false }, producer)).statusCode).toBe(403);
    expect((await state()).every(t => t.in_library && !t.deleted)).toBe(true);
    expect((await many({ ids: [...list, list[0]], inLibrary: false })).body.ids.sort()).toEqual([a.id, b.id].sort());
    expect((await state()).every(t => !t.in_library && !t.deleted)).toBe(true);
    await many({ ids: list, inLibrary: true });
    expect((await state()).every(t => t.in_library)).toBe(true);
    // One bad id, or a request that doesn't say what to do, changes nothing.
    for (const [body, status] of [[{ ids: [list[0], 'x'], deleted: true }, 404], [{ ids: [], deleted: true }, 400], [{ ids: list }, 400], [{ ids: list, deleted: true, inLibrary: true }, 400], [{ ids: list, deleted: 'yes' }, 400], [{ ids: Array(401).fill(0).map((_, i) => ids(1000 + i)), deleted: true }, 400]]) expect((await many(body)).statusCode).toBe(status);
    expect((await state()).every(t => t.in_library && !t.deleted)).toBe(true);
    expect((await many({ ids: [...list, ids(9)], deleted: true })).body.ids.sort()).toEqual([a.id, b.id].sort());
    expect((await state()).every(t => !t.in_library && t.deleted)).toBe(true);
    expect((await many({ ids: list, inLibrary: true })).body.ids).toEqual([]);
    expect((await templates()).body.waiting.some(t => t.id === untouched.id)).toBe(true);
  });
  it('a part that was marked as bad gets one corrected version', async () => {
    const [t] = (await templates()).body.waiting;
    await pool.query('update page_templates set fixed = true');
    await templates({ method: 'PATCH', query: { id: t.id.slice(2) }, body: { rating: 2, parts: { titles: -1 } } });
    const known = new Set((await templates()).body.waiting.map(x => x.id)), fresh = async () => (await templates({ method: 'POST', body: { now: true } })).body.waiting.filter(x => !known.has(x.id));
    const [first, ...rest] = await fresh(), same = x => x.hero === t.hero && x.font === t.font && x.colors.main === t.colors.main && JSON.stringify(x.skins) !== JSON.stringify(t.skins);
    expect([same(first), rest.some(same)]).toEqual([true, false]);
    expect((await pool.query('select fixed from page_templates where id = $1', [t.id.slice(2)])).rows[0].fixed).toBe(true);
  });
  it('counts requests and money, and a used up budget stops the next request', async () => {
    const real = global.fetch, asked = [];
    process.env.ANTHROPIC_API_KEY = 'test';
    const answer = { status: 200, ok: true, headers: new Map([['anthropic-ratelimit-requests-limit', '4000'], ['anthropic-ratelimit-requests-remaining', '3990']]), json: async () => ({ stop_reason: 'end_turn', usage: { input_tokens: 500000, output_tokens: 100000 }, content: [{ type: 'text', text: '{"reply":"ok","changes":[]}' }] }) };
    const refused = { status: 429, ok: false, headers: new Map(), json: async () => ({ error: { type: 'rate_limit_error', message: 'x', details: { error_code: 'enforced_spend_limit_reached' } } }) };
    let next = answer;
    global.fetch = async url => { asked.push(url); return next; };
    const edit = () => invoke(staffHandler, { method: 'POST', user: producer, query: { resource: 'page-assistant' }, body: { prompt: 'PRIVATE', page: {} } });
    try {
      expect((await edit()).body.answer.reply).toBe('ok');
      next = refused;
      expect((await edit()).body.answer).toBe(null);
      const { body } = await usage();
      expect(body).toMatchObject({ configured: true, month: { requests: 2, failed: 1, usd: 2 }, today: { requests: 2, usd: 2 }, budgetUsd: null, limits: { limits: { requests: { limit: 4000, left: 3990 } } } });
      expect(body.failures[0].status).toBe('spend-limit');
      expect(body.businesses).toEqual([{ name: 'Night', requests: 2, usd: 2 }]);
      expect(body.days.length).toBe(30);
      expect((await pool.query('select row_to_json(c)::text as t from ai_calls c')).rows.some(r => r.t.includes('PRIVATE'))).toBe(false);
      for (const usd of [0, -1, 'a', undefined]) expect((await usage({ method: 'PUT', body: { usd } })).statusCode).toBe(400);
      expect((await usage({ method: 'PUT', body: { usd: 2 } })).body.budgetUsd).toBe(2);
      next = answer;
      expect((await edit()).body.answer).toBe(null);
      expect(asked.length).toBe(2);
      await usage({ method: 'PUT', body: { usd: null } });
      expect((await edit()).body.answer.reply).toBe('ok');
      expect(asked.length).toBe(3);
    } finally { global.fetch = real; delete process.env.ANTHROPIC_API_KEY; }
  });
  it('asks Claude for templates from what was learned, and keeps only valid ones', async () => {
    const real = global.fetch, sent = [];
    process.env.ANTHROPIC_API_KEY = 'test';
    await pool.query('truncate page_templates');
    const { KITS } = require('../../js/event-render.js'), { mix } = require('../../js/event-templates.js'), made = mix(3).map(t => ({ ...t, label: 'של קלוד', fills: [{ section: 'about', fill: 'accent' }], tiles: [] }));
    global.fetch = async (url, options) => { sent.push(options.body); return { status: 200, ok: true, headers: new Map(), json: async () => ({ stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 }, content: [{ type: 'text', text: JSON.stringify({ templates: [...made, { ...KITS.echo, fills: [] }, null] }) }] }) }; };
    try {
      await pool.query(`insert into page_templates (template, rating, note, part_notes, rated_at) values ($1, 3, 'NOTE ONE', '{"titles":"NOTE TWO"}', now())`, [JSON.stringify(made[0])]);
      const { body } = await templates({ method: 'POST', body: { wishes: 'WISH' } });
      expect(body.waiting.length).toBe(10);
      for (const text of ['NOTE ONE', 'NOTE TWO', 'WISH', 'corrects']) expect(sent[0]).toContain(text);
      expect(body.waiting.filter(t => t.madeBy === 'ai').length).toBeGreaterThan(0);
      expect(sent.length).toBe(1);
      // A change in words is only proposed.
      const rows = JSON.stringify((await pool.query('select template from page_templates order by id')).rows), real2 = global.fetch;
      global.fetch = async () => ({ status: 200, ok: true, headers: new Map(), json: async () => ({ stop_reason: 'end_turn', usage: {}, content: [{ type: 'text', text: JSON.stringify({ ...made[1], titles: 'tag', tiles: [{ section: 'rooms', fill: 'accent' }] }) }] }) });
      const proposed = (await templates({ method: 'POST', body: { ask: 'tags', template: made[1] } })).body.template;
      expect(proposed).toMatchObject({ titles: 'tag', tiles: { rooms: 'accent' } });
      global.fetch = async () => { throw new Error('down'); };
      expect((await templates({ method: 'POST', body: { ask: 'tags', template: made[1] } })).body).toEqual({ template: null, reason: 'failed' });
      global.fetch = real2;
      expect(JSON.stringify((await pool.query('select template from page_templates order by id')).rows)).toBe(rows);
    } finally { global.fetch = real; delete process.env.ANTHROPIC_API_KEY; }
  });
});
