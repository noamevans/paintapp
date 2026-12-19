// The database connection must always verify Supabase's certificate, whatever TLS parameters
// the connection string carries. Checked through pg's own parser, which is what decides.
const ConnectionParameters = require('pg/lib/connection-parameters');
const { pgConnectionConfig, SUPABASE_ROOT_CA } = require('../../api/_lib/pg-ssl');

const effectiveSsl = url => new ConnectionParameters(pgConnectionConfig(url)).ssl;
const BASE = 'postgres://user:secret@db.example.test:6543/postgres';

describe('pgConnectionConfig', () => {
  const previous = process.env.POSTGRES_SSL;
  beforeEach(() => { delete process.env.POSTGRES_SSL; });
  afterAll(() => { if (previous === undefined) delete process.env.POSTGRES_SSL; else process.env.POSTGRES_SSL = previous; });

  it('verifies the server certificate against the Supabase root CA', () => {
    const ssl = effectiveSsl(BASE);
    expect(ssl.rejectUnauthorized).toBe(true);
    expect(ssl.ca).toBe(SUPABASE_ROOT_CA);
  });

  it.each([
    'ssl=0', 'ssl=false', 'ssl=no-verify', 'ssl=1',
    'sslmode=disable', 'sslmode=no-verify', 'sslmode=require', 'sslmode=prefer',
    'sslrootcert=/tmp/evil.pem', 'sslcert=/tmp/c.pem&sslkey=/tmp/k.pem', 'uselibpqcompat=true&sslmode=require'
  ])('ignores a ?%s override in the connection string', query => {
    const ssl = effectiveSsl(`${BASE}?${query}`);
    expect(ssl).toEqual(expect.objectContaining({ rejectUnauthorized: true, ca: SUPABASE_ROOT_CA }));
  });

  it('keeps the other connection-string parameters', () => {
    const { connectionString } = pgConnectionConfig(`${BASE}?ssl=0&sslmode=require&supa=base-pooler.x&pgbouncer=true`);
    const params = new URL(connectionString).searchParams;
    expect(params.get('supa')).toBe('base-pooler.x');
    expect(params.get('pgbouncer')).toBe('true');
    expect(params.has('ssl') || params.has('sslmode')).toBe(false);
  });

  it('turns TLS off only through POSTGRES_SSL=false, for a local test database', () => {
    process.env.POSTGRES_SSL = 'false';
    expect(effectiveSsl(BASE)).toBe(false);
  });
});
