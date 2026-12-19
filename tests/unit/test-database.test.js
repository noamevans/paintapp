const { assertDisposableDatabase } = require('../support/test-database');

describe('disposable database guard', () => {
  const originalPostgresUrl = process.env.POSTGRES_URL;
  const originalRemoteOverride = process.env.ALLOW_REMOTE_TEST_DATABASE;

  afterEach(() => {
    if (originalPostgresUrl === undefined) delete process.env.POSTGRES_URL;
    else process.env.POSTGRES_URL = originalPostgresUrl;
    if (originalRemoteOverride === undefined) delete process.env.ALLOW_REMOTE_TEST_DATABASE;
    else process.env.ALLOW_REMOTE_TEST_DATABASE = originalRemoteOverride;
  });

  it.each([
    'postgres://paintapp:paintapp@localhost/paintapp_test',
    'postgres://paintapp:paintapp@localhost/paintapp_test?host=127.0.0.1',
    'postgres://paintapp:paintapp@localhost/paintapp_test?host=production.example&host=localhost'
  ])('allows local effective host in %s', connectionString => {
    process.env.POSTGRES_URL = connectionString;
    delete process.env.ALLOW_REMOTE_TEST_DATABASE;
    expect(assertDisposableDatabase).not.toThrow();
  });

  it.each([
    'postgres://paintapp:paintapp@localhost/paintapp_test?host=production.example',
    'postgres://paintapp:paintapp@localhost/paintapp_test?host=localhost&host=production.example',
    'postgres://paintapp:paintapp@localhost/paintapp_test?host=localhost,production.example'
  ])('rejects remote effective host in %s', connectionString => {
    process.env.POSTGRES_URL = connectionString;
    delete process.env.ALLOW_REMOTE_TEST_DATABASE;
    expect(assertDisposableDatabase).toThrow(/production\.example/);
  });

  it('requires an explicit override to allow a remote effective host', () => {
    process.env.POSTGRES_URL = 'postgres://paintapp:paintapp@localhost/paintapp_test?host=production.example';
    process.env.ALLOW_REMOTE_TEST_DATABASE = '1';
    expect(assertDisposableDatabase).not.toThrow();
  });
});
