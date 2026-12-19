const PRODUCTION_HOSTS = new Set([
  'paintapp-kohl.vercel.app',
  'paintapp-git-main-noam-evans-projects.vercel.app'
]);

export function isProductionHost(hostname) {
  return PRODUCTION_HOSTS.has(hostname.replace(/\.$/, '').toLowerCase());
}
