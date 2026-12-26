// The library of page templates: new ones are made here, rated by the platform's admin (admin.html), and the good ones are offered to
// producers in the page editor. What was rated and what producers published decide what's made next (js/event-templates.js).
const { query } = require('./db');
const { askClaude, isConfigured } = require('./claude');
const P = require('../../js/event-render.js');
const T = require('../../js/event-templates.js');

const WAITING = 10; // how many are ready to be rated
const FROM_AI = 6, AI_RUNS_A_DAY = 20;
const MODEL = process.env.TEMPLATES_MODEL || process.env.EDITOR_MODEL || 'claude-sonnet-5-6';

const SELECT = 'id, template, made_by as "madeBy", rating, parts, note, in_library as "inLibrary", rated_at as "ratedAt"';
const shown = row => ({ ...T.cleanTemplate(row.template), id: `t-${row.id}`, madeBy: row.madeBy, rating: row.rating, parts: row.parts, note: row.note, inLibrary: row.inLibrary });

// The templates that producers can choose. Empty before the table exists, so that the editor works without it.
async function library() {
  try {
    const { rows } = await query(`select ${SELECT} from page_templates where in_library order by rating desc, rated_at desc limit 60`);
    return rows.map(row => { const { note, parts, madeBy, inLibrary, ...template } = shown(row); return template; });
  } catch (err) {
    if (err.code === '42P01') return [];
    throw err;
  }
}

async function learned() {
  const [{ rows: rated }, { rows: pages }] = await Promise.all([
    query(`select ${SELECT} from page_templates where rating is not null order by rated_at desc limit 400`),
    // Only the choices in a design are used (choicesOf). Nothing that a producer wrote goes any further than this process.
    query(`select business_id as owner, design - 'print' - 'images' - 'lines' - 'marks' as design from event_pages where published order by updated_at desc limit 300`)
  ]);
  return { rated, pages, scores: T.learn(rated.map(r => ({ template: T.cleanTemplate(r.template), rating: r.rating, parts: r.parts })), pages) };
}

const list = options => ({ type: 'string', enum: Object.keys(options) });
const object = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const color = { type: 'string', description: '#rrggbb' };
const SCHEMA = object({ templates: { type: 'array', items: object({
  label: { type: 'string', description: 'A short name in Hebrew, one or two words' }, words: { type: 'string', description: '6 to 12 single words for events that it suits, in Hebrew and English, with spaces between them' },
  colors: object({ main: color, accent: color, second: color, light: color, dark: color }), ground: list(T.GROUNDS), hero: list(T.HEROES), titles: list(P.TITLES), scene: list(P.SCENES), motif: list(P.MOTIFS), edge: list(P.EDGES),
  blend: { type: 'boolean' }, shape: list(P.SHAPES), align: list(T.ALIGNS), font: list(P.FONTS), namesFont: list(P.FONTS), footer: list(P.FOOTERS),
  layouts: object(Object.fromEntries(T.SECTIONS.map(key => [key, list(P.layoutsOf(key))]))),
  fills: { type: 'array', items: object({ section: { type: 'string', enum: [...T.SECTIONS, 'tickets'] }, fill: { type: 'string', enum: T.FILLS } }) }
}) } });

const names = options => Object.entries(options).map(([key, value]) => `${key} (${value.label || value})`).join(', ');
const SYSTEM = `You design templates for the ticket pages of events in Israel: clubs, trance parties, festivals, concerts, dinners, exhibitions. Producers have no eye for design, so each template must look finished, striking and professional by itself. The person you work for rates every template, and you learn from it.

A template is a set of choices:
- colors: like those of a good flyer. main is the background, accent and second are two strong ones that stand out from it and from each other, light and dark are its lightest and darkest. Text is written in light or dark. ground says which of them is behind the page.
- hero, the opening: ${names(T.HEROES)}. poster, date and split have no scene.
- scene, a living background behind the opening and between groups of sections: ${names(P.SCENES)}. With none, motif is a quiet pattern: ${names(P.MOTIFS)}. edge is how the sections' sheets end over a scene: ${names(P.EDGES)}
- titles of the sections: ${names(P.TITLES)}
- font (titles), namesFont (artists, dates): ${names(P.FONTS)}
- layouts: ${T.SECTIONS.map(key => `${key}: ${names(P.layoutsOf(key))}`).join('; ')}
- fills: at most two sections with a color or a gradient behind them. text turns the section's colors around.
- footer: ${names(P.FOOTERS)}. shape: corners. blend: gradients in tiles. align: start is the right side.

What makes one good: one strong idea that everything follows, high contrast between text and background, large solid titles, a lively opening and calm readable sections. Choices that all shout cancel each other out. The templates in one answer must differ clearly from each other and from the ones listed as existing.`;

const summary = t => ({ label: t.label, hero: t.hero, titles: t.titles, scene: t.scene, motif: t.motif, ground: t.ground, font: t.font, namesFont: t.namesFont, shape: t.shape, align: t.align, blend: t.blend, footer: t.footer, layouts: t.layouts, fills: t.fills, colors: t.colors });
function brief({ rated, pages, scores }, others, count) {
  const { liked, disliked } = T.opinions(scores, 14), byRating = [...rated].sort((a, b) => b.rating - a.rating);
  const told = r => ({ stars: r.rating, ...(Object.keys(r.parts || {}).length ? { parts: Object.fromEntries(Object.entries(r.parts).map(([part, mark]) => [part, mark > 0 ? 'good' : 'bad'])) } : {}), ...(r.note ? { note: r.note } : {}), template: summary(T.cleanTemplate(r.template)) });
  return `Make ${count} new templates.
${rated.length ? `The best rated so far:\n${JSON.stringify(byRating.slice(0, 6).filter(r => r.rating >= 4).map(told))}\nThe worst rated:\n${JSON.stringify(byRating.slice(-5).filter(r => r.rating <= 2).map(told))}
What they said most recently:\n${JSON.stringify(rated.filter(r => r.note).slice(0, 12).map(r => ({ stars: r.rating, note: r.note })))}` : 'Nothing was rated yet, so make them as different from each other as you can.'}
Choices that do well, from ratings and from ${pages.length} pages that producers published, with a score from -1 to 1:\n${JSON.stringify(liked)}\nChoices that do badly:\n${JSON.stringify(disliked)}
Lean on what does well, keep away from what does badly, and let about a third of them try something that wasn't tried yet.
Existing, not to repeat:\n${JSON.stringify(others.slice(0, 40).map(t => [t.hero, t.scene, t.motif, t.titles, t.ground, t.font, t.layouts.lineup].join(' ')))}`;
}
async function fromAi(state, others, count) {
  const answer = await askClaude({ what: 'Template making', use: 'templates', model: MODEL, schema: SCHEMA, system: SYSTEM, content: [{ type: 'text', text: brief(state, others, count) }] });
  const made = [];
  for (const t of Array.isArray(answer?.templates) ? answer.templates.slice(0, count) : []) {
    const template = T.cleanTemplate({ ...t, fills: Object.fromEntries((Array.isArray(t?.fills) ? t.fills : []).map(f => [f?.section, f?.fill])) });
    if (T.isNew(template, [...others, ...made])) made.push(template);
  }
  return made;
}

// Fills the list of templates that wait to be rated. One run at a time: two tabs mustn't pay twice.
async function make() {
  const { rows: [{ waiting }] } = await query('select count(*)::int as waiting from page_templates where rating is null');
  if (waiting >= WAITING) return;
  const { rowCount } = await query(`insert into app_settings (key, value) values ('making-templates', '{}') on conflict (key) do update set updated_at = now() where app_settings.updated_at < now() - interval '80 seconds'`);
  if (!rowCount) return;
  try {
    const state = await learned(), { rows } = await query('select template from page_templates order by created_at desc limit 200');
    const kits = Object.entries(P.KITS).filter(([, kit]) => Object.hasOwn(T.HEROES, kit.hero)).map(([, kit]) => kit), others = [...rows.map(r => T.cleanTemplate(r.template)), ...kits];
    let fresh = [], wanted = WAITING - waiting;
    const { rows: [{ runs }] } = await query(`select count(*)::int as runs from ai_calls where use = 'templates' and created_at > now() - interval '1 day'`);
    if (isConfigured() && runs < AI_RUNS_A_DAY) {
      try { fresh = (await fromAi(state, others, Math.min(FROM_AI, wanted))).map(template => ({ template, by: 'ai' })); } catch (err) { console.error('Template making failed:', err.name, /^Template making/.test(err.message) ? err.message : ''); }
    }
    const good = state.rated.filter(r => r.rating >= 4).slice(0, 40).map(r => T.cleanTemplate(r.template));
    fresh.push(...T.mix(wanted - fresh.length, { scores: state.scores, others: [...others, ...fresh.map(f => f.template)], good }).map(template => ({ template, by: 'mix' })));
    for (const { template, by } of fresh) await query('insert into page_templates (template, made_by, created_at) values ($1, $2, clock_timestamp())', [JSON.stringify(template), by]);
  } finally {
    await query(`update app_settings set updated_at = 'epoch' where key = 'making-templates'`);
  }
}

async function sendAll(res) {
  const [{ rows: waiting }, { rows: rated }, state] = await Promise.all([
    query(`select ${SELECT} from page_templates where rating is null order by created_at, id limit ${WAITING + 5}`), query(`select ${SELECT} from page_templates where rating is not null order by rated_at desc limit 200`), learned()
  ]);
  const { liked, disliked } = T.opinions(Object.fromEntries(Object.entries(state.scores).filter(([name]) => !name.includes('+'))), 8), named = t => ({ name: T.nameOf(t.name), score: t.score });
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ waiting: waiting.map(shown), rated: rated.map(shown), ai: isConfigured(), learned: { ratings: state.rated.length, pages: state.pages.length, producers: new Set(state.pages.map(p => p.owner)).size, liked: liked.map(named), disliked: disliked.map(named) } });
}

// GET: everything. POST: make more. PATCH with an id: a rating, or whether producers see the template.
async function handleTemplates(req, res, id) {
  if (req.method === 'GET') { await sendAll(res); return; }
  if (req.method === 'POST') { await make(); await sendAll(res); return; }
  if (req.method !== 'PATCH' || !id) { res.status(405).json({ error: 'Method not allowed' }); return; }
  const { rating, parts, note, inLibrary } = req.body || {};
  let row;
  if (rating !== undefined) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) { res.status(400).json({ error: 'הדירוג הוא מ־1 עד 5.' }); return; }
    const marks = Object.fromEntries(Object.keys(T.PARTS).filter(key => parts?.[key] === 1 || parts?.[key] === -1).map(key => [key, parts[key]]));
    // From four stars a template is good enough for producers.
    ({ rows: [row] } = await query(`update page_templates set rating = $2::int, parts = $3, note = $4, in_library = $2::int >= 4, rated_at = now() where id = $1 returning ${SELECT}`, [id, rating, JSON.stringify(marks), typeof note === 'string' ? note.trim().slice(0, 500) : '']));
  } else if (typeof inLibrary === 'boolean') {
    ({ rows: [row] } = await query(`update page_templates set in_library = $2 where id = $1 and rating is not null returning ${SELECT}`, [id, inLibrary]));
  } else { res.status(400).json({ error: 'Nothing to change' }); return; }
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  res.status(200).json({ template: shown(row) });
}

module.exports = { handleTemplates, library, brief };
