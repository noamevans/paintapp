export const BASE_URL = __ENV.BASE_URL;

if (!BASE_URL) {
  throw new Error('Set BASE_URL to an isolated preview or staging URL; never target production.');
}

const hostname = new URL(BASE_URL).hostname;
if (hostname === 'paintapp-kohl.vercel.app') {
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
