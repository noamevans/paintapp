#!/usr/bin/env node
// Checks the AGENTS.md rules that a script can check, so CI catches a broken rule
// instead of relying on whoever (or whatever) wrote the change having read the file.
//
//   npm run check
//
// Exits non-zero and lists every problem it finds.
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = path.join(__dirname, '..');
const rel = (p) => path.relative(root, p);
const problems = [];
const fail = (msg) => problems.push(msg);

function walk(dir, exts, skip = []) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (skip.some((s) => full === path.join(root, s))) continue;
    if (entry.isDirectory()) out.push(...walk(full, exts, skip));
    else if (exts.includes(path.extname(entry.name))) out.push(full);
  }
  return out;
}

// 1. Every JS file parses.
const jsFiles = [
  ...walk(path.join(root, 'api'), ['.js', '.mjs']),
  ...walk(path.join(root, 'js'), ['.js'], ['js/vendor']),
  ...walk(path.join(root, 'scripts'), ['.js']),
  path.join(root, 'sw.js')
];
for (const file of jsFiles) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (e) {
    fail(`${rel(file)} does not parse:\n${String(e.stderr).trim()}`);
  }
}

// 2. Vercel Hobby allows at most 12 functions. Vercel deploys every source file under api/,
// at any depth, except paths with a segment starting with `_` or `.` (like api/_lib).
const MAX_FUNCTIONS = 12;
function findFunctions(dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (/^[_.]/.test(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...findFunctions(full));
    else if (/\.(js|mjs|cjs|ts|tsx|jsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) out.push(rel(full));
  }
  return out;
}
const functionFiles = findFunctions(path.join(root, 'api')).sort();
if (functionFiles.length > MAX_FUNCTIONS) {
  fail(`${functionFiles.length} serverless functions (max ${MAX_FUNCTIONS} on Vercel Hobby): ${functionFiles.join(', ')}. ` +
    'Add the feature to an existing function behind a `resource` query value instead.');
}

// 3. Every handler is wrapped in tracing.
for (const file of functionFiles) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  if (file.startsWith('api/cron/')) {
    if (!/traceJob\(/.test(src)) fail(`${file} does not run its work inside traceJob(name, fn).`);
  } else if (!/module\.exports\s*=\s*withTracing\(\s*['"]/.test(src)) {
    fail(`${file} must export its handler as module.exports = withTracing('<name>', async (req, res) => { ... }).`);
  }
}

// 4. Every rewrite to a `resource` has a REWRITTEN_ROUTES entry, so traces get the public route name.
const vercel = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
const { REWRITTEN_ROUTES } = require(path.join(root, 'api/_lib/telemetry.js'));
for (const { source, destination } of vercel.rewrites || []) {
  const m = /^\/api\/([^/?]+)\?(.*)$/.exec(destination);
  if (!m) continue;
  const resource = new URLSearchParams(m[2]).get('resource');
  if (!resource) continue;
  const fn = m[1];
  const publicRoute = source.replace(/\/:id$/, '');
  const mapped = REWRITTEN_ROUTES[fn] && REWRITTEN_ROUTES[fn][resource];
  if (!mapped) {
    fail(`vercel.json rewrites ${source} to /api/${fn}?resource=${resource}, but REWRITTEN_ROUTES in ` +
      `api/_lib/telemetry.js has no ${fn}.${resource} entry. Add '${resource}': '${publicRoute}'.`);
  } else if (mapped !== publicRoute) {
    fail(`REWRITTEN_ROUTES.${fn}.${resource} is '${mapped}', but vercel.json serves it at '${publicRoute}'.`);
  }
}

// 5. A tripwire for the most common mistake: request data written straight into a template
// string. It doesn't follow values through variables; CodeQL (a required check on main) does
// that taint analysis, including js/sql-injection.
for (const file of walk(path.join(root, 'api'), ['.js', '.mjs'])) {
  const lines = fs.readFileSync(file, 'utf8').split('\n');
  lines.forEach((line, i) => {
    if (/\$\{\s*(req\.|body\b|request\.)/.test(line)) {
      fail(`${rel(file)}:${i + 1} interpolates req/body data directly into a template string. ` +
        'Pass values as query parameters ($1, $2, ...) instead.');
    }
  });
}

// 6. Every handler that reads req.query.id checks it with isUuid() before using it. A non-uuid
// id in `where id = $1` makes Postgres throw 22P02, which surfaces as a 500 instead of a 404.
const READS_QUERY_ID = /req\.query\.id\b|\{[^}]*\bid\b[^}]*\}\s*=\s*req\.query\b/;
for (const file of functionFiles) {
  const src = fs.readFileSync(path.join(root, file), 'utf8');
  if (READS_QUERY_ID.test(src) && !/\bisUuid\(/.test(src)) {
    fail(`${file} reads req.query.id but never calls isUuid(). Answer 404 for a non-uuid id before any SQL: ` +
      "if (id !== undefined && !isUuid(id)) { res.status(404).json({ error: 'Not found' }); return; } (isUuid is in api/_lib/validate.js).");
  }
}

if (problems.length) {
  console.error(`AGENTS.md rule check failed (${problems.length}):\n`);
  for (const p of problems) console.error(`- ${p}\n`);
  process.exit(1);
}
console.log(`AGENTS.md rules OK: ${jsFiles.length} files parse, ${functionFiles.length}/${MAX_FUNCTIONS} functions, ` +
  `${(vercel.rewrites || []).length} rewrites mapped, handlers traced, no req/body data interpolated directly into template strings, query ids checked with isUuid().`);
