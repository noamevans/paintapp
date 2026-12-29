const jwt = require('jsonwebtoken');
const { Pool } = require('pg');
const { assertDisposableDatabase } = require('../support/test-database');

assertDisposableDatabase();
process.env.SESSION_SECRET ||= 'business-logo-integration-session-secret';
const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
const businessHandler = require('../../api/business');
const meHandler = require('../../api/me');

const user = '96000000-0000-4000-8000-000000000001', business = '96000000-0000-4000-8000-000000000002';
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const GIF = 'data:image/gif;base64,R0lGODlhAQABAAAAACwAAAAAAQABAAA=';

async function invoke(endpoint, { method = 'GET', query = {}, body, signedIn = true } = {}) {
  const res = {
    statusCode: 200, headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; },
    send(value) { this.body = value; return this; },
    end(value) { this.body = value; return this; }
  };
  const headers = signedIn ? { cookie: `session=${jwt.sign({ userId: user }, process.env.SESSION_SECRET)}` } : {};
  await endpoint({ method, query, body, headers }, res);
  return res;
}
// An address as a phone asks for it, without signing in.
const open = url => invoke(businessHandler, { signedIn: false, query: Object.fromEntries(new URL(url, 'https://x.test').searchParams) });
const save = logoDataUrl => invoke(businessHandler, { method: 'PUT', body: { name: 'Logo', logoDataUrl } });

async function clean() {
  await pool.query('delete from business_members where business_id = $1', [business]);
  await pool.query('delete from businesses where id = $1', [business]);
  await pool.query('delete from users where id = $1', [user]);
}
beforeAll(async () => {
  await clean();
  await pool.query("insert into users (id, google_sub, email) values ($1, 'business-logo', 'logo@example.test')", [user]);
  await pool.query("insert into businesses (id, owner_user_id, name) values ($1, $2, 'Logo')", [business, user]);
  await pool.query("insert into business_members (business_id, user_id, role) values ($1, $2, 'owner')", [business, user]);
});
afterAll(async () => { await clean(); await pool.end(); });

describe('the logo on the home screen', () => {
  it('has a new address for every picture, which opens without a session', async () => {
    expect((await invoke(meHandler)).body.business.iconUrl).toBe(null);
    const first = (await save(PNG)).body.business.iconUrl;
    expect((await open(first)).statusCode).toBe(200);
    const second = (await save(GIF)).body.business.iconUrl;
    expect(second === first).toBe(false);
    const icon = await open(second);
    expect([icon.statusCode, icon.headers['Content-Type']]).toEqual([200, 'image/gif']);
    expect((await open(first)).statusCode).toBe(404);
    expect((await open(second.replace(business, 'nope'))).statusCode).toBe(404);
    expect((await open(`/api/business?view=logo&of=${business}`)).statusCode).toBe(404);
    expect((await open('/api/business?view=logo')).statusCode).toBe(404);
    expect((await invoke(meHandler)).body.business.iconUrl).toBe(second);
    const { body } = await invoke(businessHandler, { query: { view: 'manifest' } });
    const manifest = typeof body === 'string' ? JSON.parse(body) : body;
    expect([manifest.icons[0].src, manifest.icons[0].type]).toEqual([second, 'image/gif']);
  });
});
