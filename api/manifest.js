const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');

const DEFAULT_ICONS = [
  { src: '/assets/dashboard-icon-192.png', sizes: '192x192', type: 'image/png' },
  { src: '/assets/dashboard-icon-512.png', sizes: '512x512', type: 'image/png' }
];

module.exports = async (req, res) => {
  const userId = getUserIdFromRequest(req);
  const business = userId ? await getBusinessForUser(userId) : null;

  const icons = business && business.logo_data_url
    ? [{ src: '/api/business-logo', sizes: 'any', type: 'image/png', purpose: 'any maskable' }]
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
};
