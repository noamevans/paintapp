const { toRecord, templatePath, scrubMessage, handleVercelDrain } = require('../../api/_lib/vercel-drain');
const { summarize, monthRange } = require('../../api/_lib/vercel-usage');

const base = {
  environment: 'production', source: 'lambda', level: 'error', statusCode: 504, requestId: 'r1',
  message: 'Task timed out after 300 seconds',
  proxy: { path: '/api/ticket-orders/3fa85f64-5717-4562-b3fc-2c963f66afa6?token=abc', method: 'GET', clientIp: '1.2.3.4', userAgent: ['UA'], referer: 'https://r/?q=1' }
};

function mockRes() {
  const res = { headers: {}, statusCode: 0, body: null };
  res.setHeader = (k, v) => { res.headers[k] = v; };
  res.status = (c) => { res.statusCode = c; return res; };
  res.json = (b) => { res.body = b; return res; };
  return res;
}

describe('vercel log drain', () => {
  it('exports only known routes, so no id or address survives in a path', () => {
    expect(templatePath('/api/ticket-orders/3fa85f64-5717-4562-b3fc-2c963f66afa6?token=abc#x')).toBe('/api/ticket-orders/:id');
    expect(templatePath('/api/jobs/bob@example.com')).toBe('/api/jobs/:id');
    expect(templatePath('/api/jobs/bob%40example.com')).toBe('/api/jobs/:id');
    expect(templatePath('/api/staff')).toBe('/api/staff');
    expect(templatePath('/api/nobody/secret@example.com')).toBe('/api/other');
    expect(templatePath('/some/jane.doe')).toBe('/other');
  });

  it('redacts before cutting, and tokens before phone numbers', () => {
    // An email that crosses the 1000-character cut is redacted whole, not left in part.
    expect(scrubMessage('x'.repeat(990) + 'bob@example.com')).toBe('[email]');
    expect(scrubMessage('x'.repeat(995) + ' bob@example.com')).not.toMatch(/bob|@/);
    // Digits inside a long token don't split it.
    expect(scrubMessage('abcDEF1234567890123456789012345678901234xyz tail')).toBe('[token] tail');
    expect(scrubMessage('call +972 50-123-4567')).toBe('call [number]');
  });

  it('redacts emails, phones, tokens and URL queries in messages', () => {
    const out = scrubMessage('bob@example.com Bearer abc.def eyJhbGciOiJIUzI1NiJ9.e30.sig +972 50-123-4567 https://x.app/a?code=SECRET');
    expect(out).not.toMatch(/bob@|abc\.def|eyJ|123-4567|SECRET/);
  });

  it('cleans URLs and /api paths inside messages', () => {
    const out = scrubMessage('GET /api/auth?token=short-secret#session-fragment failed; see https://x.vercel.app/api/jobs/12345/photos?k=v#f and /api/jobs/bob@example.com');
    expect(out).not.toMatch(/short-secret|session-fragment|12345|k=v|bob/);
    expect(out).toContain('/api/auth');
    expect(out).toContain('https://x.vercel.app/api/other');
    expect(out).toContain('/api/jobs/:id');
  });

  it('drops credentials from URLs in messages', () => {
    const out = scrubMessage('connect to https://admin:hunter2@db.example.com:5432/app?sslmode=require failed; postgres://u:p%40ss@host/db and ftp://bob@files.example.com/x');
    expect(out).not.toMatch(/admin|hunter2|p%40ss|u:p|bob|sslmode/);
    expect(out).toContain('https://db.example.com:5432');
    expect(out).toContain('files.example.com');
  });

  it('classifies a crash that comes after the 1,000-character cut', () => {
    const r = toRecord({ ...base, statusCode: 500, message: 'x '.repeat(800) + 'Runtime exited with error: exit status 1' });
    expect(r.attributes['vercel.problem']).toBe('crash');
    expect(r.body.length).toBeLessThanOrEqual(1000);
  });

  it('keeps no client ip, user agent or referer, and classifies timeouts', () => {
    const r = toRecord(base);
    const text = JSON.stringify(r);
    expect(text).not.toMatch(/1\.2\.3\.4|UA|https:\/\/r|token=/);
    expect(r.attributes['vercel.problem']).toBe('timeout');
    expect(r.attributes['url.path']).toBe('/api/ticket-orders/:id');
    expect(r.severity).toBe('ERROR');
  });

  it('classifies crashes and ignores preview and its own requests', () => {
    expect(toRecord({ ...base, statusCode: 500, message: 'Error: Runtime exited with error: exit status 1' }).attributes['vercel.problem']).toBe('crash');
    expect(toRecord({ ...base, environment: 'preview' })).toBeNull();
    expect(toRecord({ ...base, proxy: { path: '/api/vercel-drain' } })).toBeNull();
  });

  it('is off without a secret and rejects a wrong one', async () => {
    const saved = process.env.VERCEL_DRAIN_SECRET;
    try {
      delete process.env.VERCEL_DRAIN_SECRET;
      let res = mockRes();
      await handleVercelDrain({ method: 'POST', headers: {}, body: [base] }, res);
      expect(res.statusCode).toBe(404);

      process.env.VERCEL_DRAIN_SECRET = 'right-secret';
      res = mockRes();
      await handleVercelDrain({ method: 'POST', headers: { 'x-paintapp-drain-secret': 'wrong' }, body: [base] }, res);
      expect(res.statusCode).toBe(401);

      // A test ping without our header gets a 200 and nothing is read; a verify code is echoed if set.
      process.env.VERCEL_DRAIN_VERIFY = 'verify-code';
      res = mockRes();
      await handleVercelDrain({ method: 'POST', headers: {}, body: [base] }, res);
      expect(res.statusCode).toBe(200);
      expect(res.body.kept).toBe(0);
      expect(res.headers['x-vercel-verify']).toBe('verify-code');
      delete process.env.VERCEL_DRAIN_VERIFY;

      res = mockRes();
      await handleVercelDrain({ method: 'POST', headers: { 'x-paintapp-drain-secret': 'right-secret' }, body: JSON.stringify(base) + '\n' + JSON.stringify({ ...base, environment: 'preview' }) }, res);
      expect(res.statusCode).toBe(200);
      expect(res.body).toEqual({ ok: true, received: 2, kept: 1 });
    } finally {
      if (saved === undefined) delete process.env.VERCEL_DRAIN_SECRET; else process.env.VERCEL_DRAIN_SECRET = saved;
    }
  });
});

describe('vercel billed usage', () => {
  it('sums usage lines per resource and skips the plan fee', () => {
    const lines = [
      { ChargeCategory: 'Usage', ServiceName: 'Function Invocations', ConsumedQuantity: 1200, ConsumedUnit: 'Invocations', EffectiveCost: 0.001, BilledCost: 0 },
      { ChargeCategory: 'Usage', ServiceName: 'Function Invocations', ConsumedQuantity: 800, EffectiveCost: 0.001, BilledCost: 0 },
      { ChargeCategory: 'Purchase', ServiceName: 'Pro Plan', EffectiveCost: 20, BilledCost: 20 },
      { ChargeCategory: 'Usage', ServiceName: 'Fast Data Transfer', ConsumedQuantity: 2.5, ConsumedUnit: 'GB', EffectiveCost: 0.375, BilledCost: 0.1 }
    ].map((l) => JSON.stringify(l)).join('\n') + '\nnot json\n';
    const { byId, total } = summarize(lines);
    expect(byId.invocations.quantity).toBe(2000);
    expect(byId.transfer.billedUsd).toBeCloseTo(0.1);
    expect(total.billedUsd).toBeCloseTo(0.1);
    expect(total.effectiveUsd).toBeCloseTo(0.377);
  });

  it('takes credit used from Credit lines when present', () => {
    const lines = [
      { ChargeCategory: 'Usage', ServiceName: 'Fluid Active CPU', ConsumedQuantity: 2, EffectiveCost: 12, BilledCost: 12 },
      { ChargeCategory: 'Credit', ServiceName: 'Pro monthly credit', EffectiveCost: -12, BilledCost: -12 }
    ].map((l) => JSON.stringify(l)).join('\n');
    const { total } = summarize(lines);
    expect(total.creditUsd).toBeCloseTo(12);
    expect(total.creditSource).toBe('credit-lines');
  });

  it('derives credit used as effective minus billed when there are no Credit lines', () => {
    const lines = [
      { ChargeCategory: 'Usage', ServiceName: 'Fluid Active CPU', ConsumedQuantity: 2, EffectiveCost: 5, BilledCost: 1 }
    ].map((l) => JSON.stringify(l)).join('\n');
    const { total } = summarize(lines);
    expect(total.creditUsd).toBeCloseTo(4);
    expect(total.creditSource).toBe('effective-minus-billed');
    expect(summarize('').total.creditUsd).toBe(0);
  });

  it('covers the month so far, through today', () => {
    expect(monthRange(new Date('2026-12-31T23:30:00Z'))).toEqual({ from: '2026-12-01T00:00:00.000Z', to: '2027-01-01T00:00:00.000Z' });
  });
});
