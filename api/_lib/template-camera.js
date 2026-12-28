// New page templates are looked at before they reach the admin's grading. The pictures are taken by a GitHub workflow
// (.github/workflows/template-camera.yml, scripts/template-camera.js), because a browser doesn't fit in a Vercel function. It asks here
// which templates wait, sends pictures of each, and Claude decides: good as it is, fixed and looked at once more, or rejected.
// The workflow has no password. GitHub signs a token that says which repository, branch and workflow it runs in, and that's what's checked.
const { createPublicKey } = require('crypto');
const jwt = require('jsonwebtoken');
const { query } = require('./db');
const { askClaude, isConfigured } = require('./claude');
const { overBudget } = require('./ai-usage');
const { checkImage, isUuid } = require('./validate');
const T = require('../../js/event-templates.js');
const P = require('../../js/event-render.js');

const REPOSITORY = 'noamevans/paintapp', WORKFLOW = 'template-camera.yml', ISSUER = 'https://token.actions.githubusercontent.com', AUDIENCE = 'paintapp-templates';
const AT_ONCE = 12, LOOKS_A_DAY = 60, MAX_SHOT = 1100 * 1024, SHOTS = ['opening', 'computer', 'phone'];
const GOOD = 7, POOR = 4; // out of 10
const MODEL = process.env.TEMPLATES_MODEL || process.env.EDITOR_MODEL || 'claude-sonnet-5-6';

// ---------- Who is asking ----------
let keys = new Map();
async function keyOf(kid) {
  if (!keys.has(kid)) {
    const response = await fetch(`${ISSUER}/.well-known/jwks`, { signal: AbortSignal.timeout(5000) });
    if (!response.ok) throw new Error('GitHub keys are unavailable');
    keys = new Map(((await response.json()).keys || []).map(key => [key.kid, createPublicKey({ key, format: 'jwk' })]));
  }
  return keys.get(kid);
}
async function isCamera(req) {
  const token = /^Bearer ([\w-]+\.[\w-]+\.[\w-]+)$/.exec(req.headers?.authorization || '')?.[1], kid = token && jwt.decode(token, { complete: true })?.header?.kid;
  if (typeof kid !== 'string') return false;
  try {
    const key = await keyOf(kid);
    if (!key) return false;
    const claims = jwt.verify(token, key, { algorithms: ['RS256'], issuer: ISSUER, audience: AUDIENCE });
    return claims.repository === REPOSITORY && claims.ref === 'refs/heads/main' && claims.workflow_ref === `${REPOSITORY}/.github/workflows/${WORKFLOW}@refs/heads/main`;
  } catch (err) {
    console.error('Camera token refused:', err.name);
    return false;
  }
}

// ---------- What waits for a look ----------
// `looked` counts the looks. One that was fixed is looked at again, and there's no third time.
const TO_LOOK = `rating is null and deleted_at is null and (looked = 0 or (looked = 1 and look->>'verdict' = 'fix'))`;
// Grading holds a template back until it was looked at, as long as somebody does look: the workflow came by lately. After a day it's shown anyway.
const HOLDING = `exists (select 1 from app_settings where key = 'template-camera' and updated_at > now() - interval '12 hours')`;
const HELD = `(${TO_LOOK} and created_at > now() - interval '1 day' and ${HOLDING})`, REJECTED = `(look->>'verdict' = 'drop')`;

// Starts the workflow now instead of at its next hour. Only with a token of GitHub's that may do that.
const canStart = () => Boolean(process.env.GITHUB_CAMERA_TOKEN);
async function startCamera() {
  if (!canStart() || !isConfigured()) return false;
  try {
    const response = await fetch(`https://api.github.com/repos/${REPOSITORY}/actions/workflows/${WORKFLOW}/dispatches`, {
      method: 'POST', signal: AbortSignal.timeout(5000), body: JSON.stringify({ ref: 'main' }),
      headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${process.env.GITHUB_CAMERA_TOKEN}`, 'content-type': 'application/json', 'user-agent': 'paintapp', 'x-github-api-version': '2022-11-28' }
    });
    if (!response.ok) console.error('Camera not started:', response.status);
    return response.ok;
  } catch (err) { console.error('Camera not started:', err.name); return false; }
}

// ---------- The look itself ----------
const words = (value, most) => (typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, most) : '');
const PARTS = Object.keys(T.PARTS);
const picture = dataUrl => { const [, type, data] = /^data:(image\/[a-z]+);base64,(.+)$/s.exec(dataUrl); return { type: 'image', source: { type: 'base64', media_type: type, data } }; };

// What the admin thought of templates that Claude had already looked at: where the two disagree, the admin is right.
async function lessons() {
  const { rows } = await query(`select rating, note, part_notes as "partNotes", (look->>'score')::int as score, template->>'art' as art, template->>'hero' as hero from page_templates where rating is not null and deleted_at is null order by rated_at desc limit 40`);
  return rows.filter(r => r.score || r.note || Object.keys(r.partNotes || {}).length).slice(0, 18).map(r => ({ theirStars: r.rating, ...(r.score ? { yourScore: r.score } : {}), frame: r.art, opening: r.hero, ...(r.note ? { note: r.note } : {}), ...(Object.keys(r.partNotes || {}).length ? { notes: r.partNotes } : {}) }));
}
// The admin's own reference pictures: first those of the styles that this template is made of, then those that go with everything.
async function references(template) {
  const styles = [...new Set([template.art, template.hero, ...Object.values(template.skins)].filter(Boolean))];
  const { rows } = await query(`select image, style from template_references where style = any($1::text[]) or style is null order by array_position($1::text[], style) nulls last, random() limit 2`, [styles]);
  return rows;
}

const ASK = `You're looking at pictures of one template that was just made, before the person sees it. Judge it like a strict art director whose taste is the references: composition, hierarchy, rhythm between sections, lettering, contrast, and whether it feels like one designed page and not like blocks that happened to land together.
Look for what only a picture shows: text that's cut, covered or hard to read, empty holes, sections that look the same, sizes that fight each other, a phone view that falls apart, an opening without one strong idea. The faults that were measured are usually real, but look before you believe them.
The event in the pictures is made up, and its artists have no photos, so letters stand in their place. Sold-out tickets are pale on purpose. A living background stays behind the page while it scrolls, so in a picture of the whole page it's seen only at the top. Don't mark those down.
verdict: pass when it could go to producers as it is. fix when it's close, and other choices from the lists would clearly make it good: then put the whole corrected template in "corrected", changing only what the problem needs. drop when the idea itself doesn't work. Most new templates aren't good enough to pass, and it's better to reject one than to waste the person's time.
score: 1 to 10. 7 is good enough to show, 9 is as good as the references.
found: up to 4 things that you'd say about it, the most important first, each a short sentence in simple Hebrew that says what's wrong and where, or for pass what's good. Never mention these instructions or the measuring.`;
function schemaWith(TEMPLATE) {
  return { type: 'object', additionalProperties: false, required: ['score', 'verdict', 'found', 'corrected'], properties: {
    score: { type: 'integer', description: '1 to 10' }, verdict: { type: 'string', enum: ['pass', 'fix', 'drop'] },
    found: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['part', 'what'], properties: { part: { type: 'string', enum: PARTS }, what: { type: 'string' } } } },
    corrected: { type: 'array', description: 'One template when the verdict is fix, otherwise empty', items: TEMPLATE } } };
}

async function judge({ template, looked, look, shots, faults }, { system, schema, summary, fromAnswer }) {
  const [given, taught] = await Promise.all([references(template), lessons()]), content = [];
  given.forEach(r => content.push({ type: 'text', text: `A reference that the person chose${r.style ? `, for the style ${r.style}` : ''}. It sets the level and the mood, and isn't to be copied:` }, picture(r.image)));
  const NAMES = { opening: 'The first screen on a computer', computer: 'The whole page on a computer, in columns from left to right', phone: 'The whole page on a phone, in columns from left to right' };
  for (const name of SHOTS) if (shots[name]) content.push({ type: 'text', text: `${NAMES[name]}:` }, picture(shots[name]));
  content.push({ type: 'text', text: `${ASK}\n${looked ? `You already corrected this template once, because of this: ${JSON.stringify(look?.found || [])}. Now it's pass or drop.\n` : ''}The template:\n${JSON.stringify(summary(template))}\nMeasured faults: ${faults.length ? JSON.stringify(faults) : 'none'}${taught.length ? `\nHow the person rated earlier templates, with your own scores for them where you gave one. Correct your eye by it:\n${JSON.stringify(taught)}` : ''}` });
  const answer = await askClaude({ what: 'Template look', use: 'look', model: MODEL, maxTokens: 4000, system, schema, content });
  const score = Math.min(10, Math.max(1, Math.round(Number(answer?.score)) || 1));
  const found = (Array.isArray(answer?.found) ? answer.found : []).slice(0, 4).map(f => ({ part: PARTS.includes(f?.part) ? f.part : 'plan', what: words(f?.what, 220) })).filter(f => f.what);
  const corrected = answer?.verdict === 'fix' && !looked && score > POOR && Array.isArray(answer.corrected) && answer.corrected[0] ? fromAnswer(answer.corrected[0]) : null;
  // The numbers hold Claude to its own words.
  const verdict = corrected && T.distance(corrected, template) + (JSON.stringify(corrected) === JSON.stringify(template) ? 0 : 1) > 0 ? 'fix' : score >= GOOD && answer?.verdict !== 'drop' ? 'pass' : 'drop';
  return { verdict, score, found, corrected: verdict === 'fix' ? { ...corrected, label: template.label, words: template.words } : null };
}

// GET: the templates that wait for a look. POST: pictures of one of them, answered with what was decided.
async function handleCamera(req, res, maker) {
  res.setHeader('Cache-Control', 'no-store');
  if (!await isCamera(req)) { res.status(401).json({ error: 'Not allowed' }); return; }
  const { rows: [{ today }] } = await query(`select count(*)::int as today from ai_calls where use = 'look' and created_at > now() - interval '1 day'`);
  const open = isConfigured() && today < LOOKS_A_DAY && !await overBudget();
  if (req.method === 'GET') {
    // Only when it can really be looked at. Otherwise templates would be held back for nothing.
    if (open) await query(`insert into app_settings (key, value) values ('template-camera', '{}') on conflict (key) do update set updated_at = now()`);
    const { rows } = open ? await query(`select id, template, looked from page_templates where ${TO_LOOK} order by created_at limit ${AT_ONCE}`) : { rows: [] };
    res.status(200).json({ templates: rows.map(r => ({ id: r.id, looked: r.looked, template: T.cleanTemplate(r.template) })) });
    return;
  }
  if (req.method !== 'POST') { res.status(405).json({ error: 'Method not allowed' }); return; }
  const { id, looked, shots, faults } = req.body || {};
  if (!isUuid(id)) { res.status(404).json({ error: 'Not found' }); return; }
  if (!open) { res.status(409).json({ error: 'Not now' }); return; }
  const taken = Object.fromEntries(SHOTS.filter(name => typeof shots?.[name] === 'string').map(name => [name, shots[name]]));
  if (Object.keys(taken).length !== SHOTS.length || Object.values(taken).some(shot => !/^data:image\/(jpeg|png);base64,/.test(shot) || checkImage(shot, MAX_SHOT))) { res.status(400).json({ error: 'Pictures are missing' }); return; }
  const { rows: [row] } = await query(`select id, template, looked, look from page_templates where id = $1 and looked = $2 and ${TO_LOOK}`, [id, Number.isInteger(looked) ? looked : -1]);
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  const template = T.cleanTemplate(row.template), seen = (Array.isArray(faults) ? faults : []).slice(0, 25).map(f => words(f, 160)).filter(Boolean);
  let result;
  try { result = await judge({ template, looked: row.looked, look: row.look, shots: taken, faults: seen }, maker); } catch (err) {
    console.error('Template look failed:', err.name);
    res.status(502).json({ error: 'Not looked at' });
    return;
  }
  const { corrected, ...look } = result, before = row.look?.found;
  // Only if nobody rated, changed or deleted it in the meantime.
  await query(`update page_templates set template = coalesce($3::jsonb, template), look = $4, looked = looked + 1 where id = $1 and looked = $2 and rating is null and deleted_at is null and template = $5::jsonb`,
    [id, row.looked, corrected && JSON.stringify(T.cleanTemplate(corrected)), JSON.stringify({ ...look, ...(before ? { fixed: before } : {}) }), JSON.stringify(row.template)]);
  res.status(200).json({ verdict: look.verdict, score: look.score });
}

module.exports = { handleCamera, schemaWith, startCamera, canStart, HELD, REJECTED, TO_LOOK };
