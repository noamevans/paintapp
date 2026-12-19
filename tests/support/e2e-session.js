// The seeded owner's session token for the browser E2E suite. global-setup.js stores its hash
// in the (disposable) test database; the spec sends it as the `sid` cookie.
module.exports = { E2E_SESSION_TOKEN: 'e2e-seeded-owner-session-token-000000000000' };
