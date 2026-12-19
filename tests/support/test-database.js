// The integration and E2E suites insert and delete rows. Refuse to run them against anything
// but a local database, so a shell that still has the production POSTGRES_URL loaded (for
// example after `vercel env pull`) cannot touch real data.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function assertDisposableDatabase() {
  const raw = process.env.POSTGRES_URL;
  if (!raw) {
    throw new Error('POSTGRES_URL must point to a disposable local test database.');
  }
  let hostname;
  try {
    hostname = new URL(raw).hostname.toLowerCase();
  } catch {
    throw new Error('POSTGRES_URL is not a valid connection URL.');
  }
  if (!LOCAL_HOSTS.has(hostname) && process.env.ALLOW_REMOTE_TEST_DATABASE !== '1') {
    throw new Error(
      `Refusing to run database tests against "${hostname}". These tests write and delete rows; ` +
      'use a local disposable database, or set ALLOW_REMOTE_TEST_DATABASE=1 if this remote ' +
      'database really is disposable.'
    );
  }
}

module.exports = { assertDisposableDatabase };
