const { query, withTransaction } = require('./_lib/db');
const { getUserIdFromRequest, getActiveBusinessIdFromRequest, setSessionCookie } = require('./_lib/session');
const { getBusinessForUser, getBusinessesForUser, BUSINESS_TYPES } = require('./_lib/business');
const { withTracing, securityEvent, setRequestIdentity } = require('./_lib/telemetry');
const { checkImage, isUuid, RASTER_IMAGE_TYPES } = require('./_lib/validate');
const { requireSuperAdmin } = require('./_lib/admin');
const { handleAdminResource } = require('./_lib/admin-dashboard');

const MAX_LOGO_BYTES = 2 * 1024 * 1024; // 2MB, counting the base64 data URL string itself
const GRAFANA_BASE_URL = 'https://punynautilus2473.grafana.net';
const GRAFANA_PROM_UID = 'grafanacloud-prom';
const GRAFANA_LOGS_UID = 'grafanacloud-logs';
const GRAFANA_USAGE_UID = 'grafanacloud-usage';

async function handleAdminGrafana(res) {
  const token = process.env.GRAFANA_API_TOKEN;
  if (!token) {
    res.status(503).json({ error: 'Grafana read token is not configured' });
    return;
  }
  const queries = {
    website: '100 * avg(avg_over_time(probe_success{job="paintapp-site"}[5m]))',
    api: '100 * avg(avg_over_time(probe_success{job="paintapp-health"}[5m]))',
    postgres: 'max(pg_up{supabase_project_ref="czkkdskwgxdyliwneutm"})'
  };
  async function instant(expr) {
    const url = new URL(`${GRAFANA_BASE_URL}/api/datasources/proxy/uid/${GRAFANA_PROM_UID}/api/v1/query`);
    url.searchParams.set('query', expr);
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error(`Grafana query failed (${response.status})`);
    const data = await response.json();
    const value = Number(data.data?.result?.[0]?.value?.[1]);
    return Number.isFinite(value) ? value : null;
  }
  async function logInstant(expr) {
    const url = new URL(`${GRAFANA_BASE_URL}/api/datasources/proxy/uid/${GRAFANA_LOGS_UID}/loki/api/v1/query`);
    url.searchParams.set('query', expr);
    url.searchParams.set('time', String(Math.floor(Date.now() / 1000)));
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error(`Grafana log query failed (${response.status})`);
    const data = await response.json();
    const value = Number(data.data?.result?.[0]?.value?.[1]);
    return Number.isFinite(value) ? value : null;
  }
  async function usageInstant(expr) {
    const url = new URL(`${GRAFANA_BASE_URL}/api/datasources/proxy/uid/${GRAFANA_USAGE_UID}/api/v1/query`);
    url.searchParams.set('query', expr);
    const response = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error(`Grafana usage query failed (${response.status})`);
    const data = await response.json();
    const value = Number(data.data?.result?.[0]?.value?.[1]);
    return Number.isFinite(value) ? value : null;
  }
  async function optionalQuery(fn) {
    try { return await fn(); } catch (err) {
      console.warn('Optional Grafana admin query unavailable:', err.message);
      return null;
    }
  }
  try {
    const [values, avgLoadMs, avgResponseMs, grafanaSpendUsd, vercelSpendUsd] = await Promise.all([
      Promise.all(Object.values(queries).map(instant)),
      optionalQuery(() => logInstant('avg_over_time({service_name="paintapp", deployment_environment=~"production|preview", kind="measurement"} | logfmt | type="web-vitals" | value_lcp!="" | unwrap value_lcp [24h])')),
      optionalQuery(() => logInstant('avg_over_time({service_name="paintapp", deployment_environment=~"production|preview", kind="event"} | logfmt | event_name="faro.tracing.fetch" | event_data_url_template=~".*/api/.*" | unwrap event_data_duration_ns [24h]) / 1000000')),
      optionalQuery(() => usageInstant('max(avg without(monetary) (grafanacloud_org_total_overage))')),
      optionalQuery(() => logInstant('max(last_over_time({service_name="paintapp-vercel", deployment_environment_name="production"} | event_name="vercel.usage" | vercel_usage_id="total" | unwrap vercel_usage_billed_usd [31d]))'))
    ]);
    const chartUrl = new URL(`${GRAFANA_BASE_URL}/api/datasources/proxy/uid/${GRAFANA_PROM_UID}/api/v1/query_range`);
    chartUrl.searchParams.set('query', queries.website);
    chartUrl.searchParams.set('start', String(Math.floor(Date.now() / 1000) - 86400));
    chartUrl.searchParams.set('end', String(Math.floor(Date.now() / 1000)));
    chartUrl.searchParams.set('step', '1800');
    const chartResponse = await fetch(chartUrl, { headers: { Authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(7000) });
    let points = [];
    if (chartResponse.ok) {
      const chartData = await chartResponse.json();
      points = chartData.data?.result?.[0]?.values || [];
    } else console.warn(`Grafana uptime history unavailable (${chartResponse.status})`);
    res.setHeader('Cache-Control', 'private, max-age=60');
    res.status(200).json({
      checkedAt: new Date().toISOString(),
      statuses: { website: values[0], api: values[1], postgres: values[2] },
      performance24h: { avgLoadMs, avgResponseMs },
      spend: { vercelUsd: vercelSpendUsd, supabaseUsd: 0, grafanaUsd: grafanaSpendUsd },
      uptime24h: points.map(([time, value]) => [Number(time), Number(value)]).filter(([, value]) => Number.isFinite(value))
    });
  } catch (err) {
    console.error('Grafana admin query failed:', err.message);
    res.status(502).json({ error: 'Grafana data is temporarily unavailable' });
  }
}

const DEFAULT_ICONS = [
  { src: '/assets/dashboard-icon-192.png', sizes: '192x192', type: 'image/png' },
  { src: '/assets/dashboard-icon-512.png', sizes: '512x512', type: 'image/png' }
];

async function handleLogo(req, res) {
  const userId = getUserIdFromRequest(req);
  const business = userId ? await getBusinessForUser(userId, getActiveBusinessIdFromRequest(req)) : null;
  if (!business || !business.logo_data_url) {
    res.status(404).end();
    return;
  }
  const match = /^data:image\/([a-z0-9.+-]+);base64,(.+)$/i.exec(business.logo_data_url);
  // Serve raster images only: a logo stored before validation could be SVG (or anything),
  // and served from our origin it would run as a page. The sandbox CSP is a second guard.
  if (!match || !RASTER_IMAGE_TYPES.includes(match[1].toLowerCase())) {
    res.status(404).end();
    return;
  }
  const [, subtype, base64] = match;
  res.setHeader('Content-Type', `image/${subtype.toLowerCase()}`);
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.status(200).send(Buffer.from(base64, 'base64'));
}

async function handleManifest(req, res) {
  if (req.query.view === 'admin-manifest') {
    res.setHeader('Content-Type', 'application/manifest+json');
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.status(200).json({
      name: 'מאנג׳ר | לוח ניהול־על', short_name: 'ניהול־על', description: 'לוח ניהול־על',
      start_url: '/admin.html', scope: '/', display: 'standalone',
      background_color: '#0a0b0f', theme_color: '#122a4d', lang: 'he', dir: 'rtl',
      icons: [
        { src: '/assets/dashboard-icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any maskable' },
        { src: '/assets/dashboard-icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' }
      ]
    });
    return;
  }
  const userId = getUserIdFromRequest(req);
  const business = userId ? await getBusinessForUser(userId, getActiveBusinessIdFromRequest(req)) : null;

  const icons = business && business.logo_data_url
    ? [{ src: '/api/business?view=logo', sizes: 'any', type: 'image/png', purpose: 'any maskable' }]
    : DEFAULT_ICONS;

  const manifest = {
    name: business?.name ? `${business.name} | מאנג׳ר` : 'מאנג׳ר',
    short_name: business?.name || 'מאנג׳ר',
    description: 'לוח בקרה לניהול עסק',
    start_url: '/dashboard.html',
    scope: '/',
    display: 'standalone',
    background_color: '#0d2c57',
    theme_color: '#122a4d',
    lang: 'he',
    dir: 'rtl',
    icons
  };

  res.setHeader('Content-Type', 'application/manifest+json');
  res.setHeader('Cache-Control', 'private, max-age=60');
  res.status(200).json(manifest);
}

module.exports = withTracing('business', async (req, res) => {
  if (req.query.view === 'logo') return handleLogo(req, res);
  if (req.query.view === 'manifest' || req.query.view === 'admin-manifest') return handleManifest(req, res);

  if (typeof req.query.resource === 'string' && req.query.resource.startsWith('admin-')) {
    // Session and admin check first, so a forged cookie still logs session.invalid and a
    // refusal is still a logged 403. That lookup only uses the verified session's user id.
    const adminUser = await requireSuperAdmin(req, res);
    if (!adminUser) return;
    // admin-findings/:id and admin-product/:id: a non-uuid id can't match a row, and Postgres
    // would reject it with a 500.
    if (req.query.id !== undefined && !isUuid(req.query.id)) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    if (req.query.resource === 'admin-grafana') {
      if (req.method !== 'GET') { res.status(405).json({ error: 'Method not allowed' }); return; }
      await handleAdminGrafana(res);
      return;
    }
    await handleAdminResource(req, res, req.query.resource, adminUser);
    return;
  }

  const userId = getUserIdFromRequest(req);
  if (!userId) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }

  if (req.method === 'GET') {
    const businesses = await getBusinessesForUser(userId);
    res.status(200).json({ businesses });
    return;
  }

  if (req.method === 'POST' && req.query.action === 'switch') {
    const { businessId } = req.body || {};
    // Attribute the request to the caller's current (verified) business first, so a
    // refused switch is logged as authz.denied with their business and role.
    const current = await getBusinessForUser(userId, getActiveBusinessIdFromRequest(req));
    setRequestIdentity(req, { userId, business: current });
    const business = isUuid(businessId) ? await getBusinessForUser(userId, businessId) : null;
    if (!business || business.id !== businessId) {
      res.status(403).json({ error: 'Not a member of this business' });
      return;
    }
    setRequestIdentity(req, { userId, business });
    securityEvent(req, 'business.switched', { 'app.business.from_id': current ? String(current.id) : '' });
    setSessionCookie(res, userId, business.id);
    res.status(200).json({ business });
    return;
  }

  if (req.method === 'POST') {
    // Always creates a new business — this is both the first-business onboarding flow and
    // "add another business" from Settings. A user may own/belong to several businesses.
    const { name, address, phone, logoDataUrl, businessType } = req.body || {};
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'Business name is required' });
      return;
    }
    const logoError = checkImage(logoDataUrl, MAX_LOGO_BYTES, 'Logo image');
    if (logoError) {
      res.status(400).json({ error: logoError });
      return;
    }
    const type = BUSINESS_TYPES.includes(businessType) ? businessType : 'service';

    // One transaction: a business without its owner membership would be unreachable
    // (and unaudited). business.created is emitted only after the commit.
    const business = await withTransaction(async (client) => {
      const { rows } = await client.query(
        `insert into businesses (owner_user_id, name, address, phone, logo_data_url, business_type)
         values ($1, $2, $3, $4, $5, $6)
         returning id, name, address, phone, logo_data_url, business_type as "businessType"`,
        [userId, name.trim(), (address || '').trim(), (phone || '').trim(), logoDataUrl || null, type]
      );
      await client.query(
        `insert into business_members (business_id, user_id, role) values ($1, $2, 'owner')`,
        [rows[0].id, userId]
      );
      return rows[0];
    });
    setRequestIdentity(req, { userId, business: { id: business.id, role: 'owner' } });
    securityEvent(req, 'business.created', { 'app.business.type': type });

    setSessionCookie(res, userId, business.id);
    res.status(200).json({ business });
    return;
  }

  if (req.method === 'PUT') {
    const existing = await getBusinessForUser(userId, getActiveBusinessIdFromRequest(req));
    setRequestIdentity(req, { userId, business: existing });
    if (!existing) {
      res.status(404).json({ error: 'No business found for this user' });
      return;
    }

    const { name, address, phone, logoDataUrl } = req.body || {};
    if (!name || !name.trim()) {
      res.status(400).json({ error: 'Business name is required' });
      return;
    }
    const logoError = checkImage(logoDataUrl, MAX_LOGO_BYTES, 'Logo image');
    if (logoError) {
      res.status(400).json({ error: logoError });
      return;
    }

    const { rows } = await query(
      `update businesses
       set name = $2, address = $3, phone = $4, logo_data_url = coalesce($5, logo_data_url)
       where id = $1
       returning id, name, address, phone, logo_data_url, business_type as "businessType"`,
      [existing.id, name.trim(), (address || '').trim(), (phone || '').trim(), logoDataUrl || null]
    );

    securityEvent(req, 'business.settings_updated', { 'app.logo_changed': !!logoDataUrl });
    res.status(200).json({ business: rows[0] });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
});
