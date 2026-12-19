const jwt = require('jsonwebtoken');

process.env.SESSION_SECRET = 'unit-test-session-secret';
const { getUserIdFromRequest, getActiveBusinessIdFromRequest } = require('../../api/_lib/session');

function requestFor(payload, secret = process.env.SESSION_SECRET) {
  const token = jwt.sign(payload, secret, { expiresIn: 60 });
  return { headers: { cookie: `session=${token}` } };
}

describe('session decoding', () => {
  it('returns user and active business from a valid session', () => {
    const req = requestFor({ userId: 'user-1', businessId: 'business-1' });
    expect(getUserIdFromRequest(req)).toBe('user-1');
    expect(getActiveBusinessIdFromRequest(req)).toBe('business-1');
  });

  it('treats missing or invalid sessions as anonymous', () => {
    expect(getUserIdFromRequest({ headers: {} })).toBeNull();
    const req = requestFor({ userId: 'forged' }, 'wrong-secret');
    expect(getUserIdFromRequest(req)).toBeNull();
  });
});
