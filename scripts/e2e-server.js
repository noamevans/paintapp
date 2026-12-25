// Local browser-test server: static files plus the real Vercel handlers and rewrites.
// This is test-only infrastructure; it is never deployed.
const http = require('node:http');
const fs = require('node:fs/promises');
const path = require('node:path');
const { URL } = require('node:url');

const root = path.resolve(__dirname, '..');
const port = Number(process.env.E2E_PORT || 4391);
process.env.SESSION_SECRET ||= 'local-e2e-only-session-secret';

const rewrites = require('../vercel.json').rewrites.map(({ source, destination }) => {
  const names = [];
  const pattern = source.split('/').map(part => {
    if (part.startsWith(':')) {
      names.push(part.slice(1));
      return '([^/]+)';
    }
    return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }).join('/');
  return { regex: new RegExp(`^${pattern}$`), names, destination };
});

// Serve only what the deployed site serves to browsers, never repo files such as .env.local.
const PUBLIC_FILES = new Set(['/index.html', '/dashboard.html', '/admin.html', '/event-editor.html', '/manifest.webmanifest', '/sw.js']);
const PUBLIC_DIRS = ['/css/', '/js/', '/assets/'];
const isPublicPath = pathname => PUBLIC_FILES.has(pathname) ||
  (PUBLIC_DIRS.some(dir => pathname.startsWith(dir)) && !pathname.split('/').some(part => part.startsWith('.')));

const handlers = new Map();
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json'
};

function rewriteRequest(pathname, searchParams) {
  for (const rule of rewrites) {
    const match = pathname.match(rule.regex);
    if (!match) continue;
    let destination = rule.destination;
    rule.names.forEach((name, index) => {
      destination = destination.replaceAll(`:${name}`, encodeURIComponent(match[index + 1]));
    });
    const target = new URL(destination, 'http://localhost');
    for (const [key, value] of searchParams) target.searchParams.set(key, value);
    return { pathname: target.pathname, query: Object.fromEntries(target.searchParams) };
  }
  return { pathname, query: Object.fromEntries(searchParams) };
}

async function serveApi(req, res, url) {
  const route = rewriteRequest(url.pathname, url.searchParams);
  const filename = path.resolve(root, `.${route.pathname}.js`);
  // Only top-level functions are routable, as on Vercel (api/_lib/* are helpers, not endpoints).
  if (path.dirname(filename) !== path.join(root, 'api')) {
    res.writeHead(404).end();
    return;
  }

  let handler = handlers.get(filename);
  if (!handler) {
    try {
      handler = require(filename);
      handlers.set(filename, handler);
    } catch (error) {
      if (error.code === 'MODULE_NOT_FOUND') {
        res.writeHead(404).end();
        return;
      }
      throw error;
    }
  }

  let body;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8');
    if (raw) {
      try { body = JSON.parse(raw); } catch { body = raw; }
    }
  }
  req.query = route.query;
  req.body = body;
  req.originalUrl = req.url;

  const response = {
    statusCode: 200,
    get headersSent() { return res.headersSent; },
    setHeader: (name, value) => res.setHeader(name, value),
    status(code) { this.statusCode = code; return this; },
    json(value) {
      if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.statusCode = this.statusCode;
      res.end(JSON.stringify(value));
      return this;
    },
    send(value) {
      res.statusCode = this.statusCode;
      res.end(value);
      return this;
    },
    end(value) { res.statusCode = this.statusCode; res.end(value); }
  };

  await handler(req, response);
  if (!res.writableEnded) response.end();
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname.startsWith('/api/') || url.pathname.startsWith('/e/')) {
      await serveApi(req, res, url);
      return;
    }

    const relative = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const filename = path.resolve(root, `.${relative}`);
    if (!isPublicPath(relative) || !filename.startsWith(root + path.sep)) {
      res.writeHead(404).end();
      return;
    }
    const data = await fs.readFile(filename);
    res.writeHead(200, { 'Content-Type': mime[path.extname(filename)] || 'application/octet-stream' });
    res.end(data);
  } catch (error) {
    if (error.code === 'ENOENT') {
      res.writeHead(404).end('Not found');
      return;
    }
    console.error('E2E server request failed:', error.message);
    if (!res.headersSent) res.writeHead(500);
    res.end('Internal server error');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`E2E test server listening on http://127.0.0.1:${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => server.close(() => process.exit(0)));
}
