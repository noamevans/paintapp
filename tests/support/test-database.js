// The integration and E2E suites insert and delete rows. Refuse to run them against anything
// but a local database, so a shell that still has the production POSTGRES_URL loaded (for
// example after `vercel env pull`) cannot touch real data.
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

function assertDisposableDatabase() {
  const raw = process.env.POSTGRES_URL;
  if (!raw) {
    throw new Error('POSTGRES_URL must point to a disposable local test database.');
  }
  let hostnames;
  try {
    const connection = new URL(raw);
    const hostOverrides = connection.searchParams.getAll('host');
    const effectiveHost = hostOverrides[hostOverrides.length - 1] || connection.hostname;
    hostnames = effectiveHost.split(',').map(host => host.trim().toLowerCase());
  } catch {
    throw new Error('POSTGRES_URL is not a valid connection URL.');
  }
  const remoteHosts = hostnames.filter(host => !LOCAL_HOSTS.has(host));
  if (remoteHosts.length && process.env.ALLOW_REMOTE_TEST_DATABASE !== '1') {
    throw new Error(
      `Refusing to run database tests against "${remoteHosts.join(', ')}". These tests write and delete rows; ` +
      'use a local disposable database, or set ALLOW_REMOTE_TEST_DATABASE=1 if this remote ' +
      'database really is disposable.'
    );
  }
}

module.exports = { assertDisposableDatabase };
