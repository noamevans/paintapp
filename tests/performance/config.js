import { isProductionHost } from './host-guard.mjs';

export const BASE_URL = __ENV.BASE_URL;

if (!BASE_URL) {
  throw new Error('Set BASE_URL to an isolated preview or staging URL; never target production.');
}
if (BASE_URL.includes('?') || BASE_URL.includes('#')) {
  throw new Error('BASE_URL must not include a query string or fragment.');
}

const match = BASE_URL.match(/^https?:\/\/([^/?#]+)(?:[/?#]|$)/i);
if (!match || match[1].includes('@')) {
  throw new Error('BASE_URL must be an absolute HTTP or HTTPS URL without credentials.');
}
const hostname = match[1].replace(/:\d+$/, '');
if (isProductionHost(hostname)) {
  throw new Error('Performance tests are blocked against the production hostname.');
}

export const SESSION_TOKEN = __ENV.SESSION_TOKEN;
if (!SESSION_TOKEN) {
  throw new Error('Set SESSION_TOKEN to a seeded test account session for authenticated API checks.');
}

export const API_PARAMS = {
  headers: { Cookie: `session=${SESSION_TOKEN}` }
};

export function url(path) {
  return `${BASE_URL.replace(/\/$/, '')}${path}`;
}
