// Decisions the session module makes before it ever asks the database. Database-backed
// behaviour (revocation, expiry, sliding) is covered in tests/integration/sessions.test.js.
const { getUserIdFromRequest, getActiveBusinessIdFromRequest, hashToken } = require('../../api/_lib/session');

describe('session cookie handling without a database', () => {
  it('treats a request without a session cookie as anonymous', async () => {
    expect(await getUserIdFromRequest({ headers: {} })).toBeNull();
    expect(await getActiveBusinessIdFromRequest({ headers: { cookie: 'theme=dark' } })).toBeNull();
  });

  it('ignores the old signed-JWT cookie', async () => {
    const req = { headers: { cookie: 'session=eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiJ4In0.c2ln' } };
    expect(await getUserIdFromRequest(req)).toBeNull();
  });

  it('rejects a malformed token without looking it up', async () => {
    for (const value of ['short', 'x'.repeat(44), `${'A'.repeat(42)}=`, '%E0%A4%A']) {
      expect(await getUserIdFromRequest({ headers: { cookie: `sid=${value}` } })).toBeNull();
    }
  });

  it('stores tokens as a SHA-256 hex digest, never the token itself', () => {
    const token = 'A'.repeat(43);
    expect(hashToken(token)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashToken(token)).toBe(hashToken(token));
    expect(hashToken(token)).not.toContain(token);
  });
});
