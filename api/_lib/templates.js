// The library of page templates: new ones are made here and offered to producers in the page editor right away. The platform's admin rates,
// edits and deletes them (admin.html), and a low rating takes a template out of the library. What was rated and what producers published decide what's made next (js/event-templates.js).
const { query, withTransaction } = require('./db');
const { askClaude, isConfigured } = require('./claude');
const P = require('../../js/event-render.js');
const D = require('../../js/event-drawing.js');
const T = require('../../js/event-templates.js');
const { KIT_NOTES } = require('./flyer-reader');
const { isUuid, checkImage } = require('./validate');
const { startCamera, canStart, schemaWith, HELD, REJECTED, TO_LOOK } = require('./template-camera');

const WAITING = 10; // how many are ready to be rated
const FRESH = 12; // how many take the place of those that weren't rated
const NOW = 4, MOST = 40; // how many are made when the admin asks, and how many may wait altogether
const DUELS = 300, MAX_REFERENCES = 30, MAX_REFERENCE = 700 * 1024, MAX_THUMB = 40 * 1024;
const MANY = 400; // how many can be changed together
const FROM_AI = 4, AI_RUNS_A_DAY = 20;
const MODEL = process.env.TEMPLATES_MODEL || process.env.EDITOR_MODEL || 'claude-sonnet-5-6';

const SELECT = 'id, template, made_by as "madeBy", rating, parts, note, part_notes as "partNotes", in_library as "inLibrary", rated_at as "ratedAt"';
const LOOKED = `${SELECT}, look`;
const shown = row => ({ ...T.cleanTemplate(row.template), id: `t-${row.id}`, ...(row.look ? { seen: row.look } : {}), // not `look`, which in a kit is a finished page's styles
  madeBy: row.madeBy, rating: row.rating, parts: row.parts, note: row.note, partNotes: row.partNotes, inLibrary: row.inLibrary });

// The templates that producers can choose. Empty before the table exists, so that the editor works without it.
async function library() {
  try {
    const { rows } = await query(`select ${SELECT} from page_templates where in_library and deleted_at is null order by rating desc nulls last, created_at desc limit 80`);
    return rows.map(row => { const { note, partNotes, parts, madeBy, inLibrary, seen, ...template } = shown(row); return template; });
  } catch (err) {
    if (['42P01', '42703'].includes(err.code)) return [];
    throw err;
  }
}

async function learned() {
  const [{ rows: rated }, { rows: pages }, { rows: duels }] = await Promise.all([
    // Deleting a template says that it wasn't good, whatever its rating was.
    query(`select ${SELECT.replace('rating,', 'case when deleted_at is null then rating else least(coalesce(rating, 2), 2) end as rating,')}, fixed, deleted_at is not null as deleted from page_templates where rating is not null or deleted_at is not null order by coalesce(rated_at, deleted_at) desc limit 400`),
    // Only the choices in a design are used (choicesOf). Nothing that a producer wrote goes any further than this process.
    query(`select business_id as owner, design - 'print' - 'images' - 'lines' - 'marks' as design from event_pages where published order by updated_at desc limit 300`),
    query(`select d.choice, d.parts, a.template as a, b.template as b from template_duels d join page_templates a on a.id = d.a join page_templates b on b.id = d.b order by d.created_at desc limit ${DUELS}`)
  ]);
  const chosen = duels.map(d => ({ ...d, a: T.cleanTemplate(d.a), b: T.cleanTemplate(d.b) }));
  return { rated, pages, duels: chosen, scores: T.learn(rated.map(r => ({ template: T.cleanTemplate(r.template), rating: r.rating, parts: r.parts })), pages, chosen) };
}

const list = options => ({ type: 'string', enum: Object.keys(options) });
const object = properties => ({ type: 'object', additionalProperties: false, required: Object.keys(properties), properties });
const whole = description => ({ type: 'integer', description });
const color = { type: 'string', description: '#rrggbb' };
const TEMPLATE = object({
  label: { type: 'string', description: 'A short name in Hebrew, one or two words' }, words: { type: 'string', description: '6 to 12 single words for events that it suits, in Hebrew and English, with spaces between them' },
  colors: object({ main: color, accent: color, second: color, light: color, dark: color }), ground: list(T.GROUNDS), art: { type: 'string', enum: [...T.ART, 'none'], description: 'The frame of the page, a direction. Different in every template' }, plan: { ...list(P.PLANS), description: 'How the whole page is built. Different in every template' }, hero: list(T.HEROES), titles: list(P.TITLES), scene: list(P.SCENES), motif: list(P.MOTIFS), edge: list(P.EDGES),
  blend: { type: 'boolean' }, shape: list(P.SHAPES), align: list(T.ALIGNS), font: list(P.FONTS), namesFont: list(P.FONTS), footer: list(P.FOOTERS),
  skins: object(Object.fromEntries(T.SECTIONS.map(key => [key, { type: 'string', enum: [...T.ART, 'none'] }]))),
  layouts: object(Object.fromEntries(T.SECTIONS.map(key => [key, list(P.layoutsOf(key))]))),
  fills: { type: 'array', items: object({ section: { type: 'string', enum: T.SECTIONS }, fill: { type: 'string', enum: T.FILLS } }) },
  tiles: { type: 'array', items: object({ section: { type: 'string', enum: T.TILED }, fill: { type: 'string', enum: T.FILLS } }) },
  order: list(P.ORDERS), gap: { type: 'integer', enum: Object.keys(T.PACES).map(Number) }, backdrop: list(T.BACKDROPS), photo: list(P.PHOTOS), columns: { type: 'integer', enum: [2, 3, 4, 5] },
  drawing: object({ place: list(D.PLACES), ground: { type: 'string', enum: D.ROLES }, shapes: { type: 'array', description: 'Empty unless hero is drawn', items: object({
    kind: list(D.KINDS), x: whole('-60 to 60'), y: whole('-60 to 60'), size: whole('4 to 140, the width'), turn: whole('degrees'), color: { type: 'string', enum: D.ROLES }, other: { type: 'string', enum: D.ROLES },
    repeat: list(D.REPEATS), count: whole('2 to 24, up to 6 in a grid'), gap: whole('0 to 60'), line: whole('0 is filled, 1 to 6 is only a line'), move: list(D.MOVES) }) } })
});
const SCHEMA = object({ templates: { type: 'array', items: object({ ...TEMPLATE.properties, corrects: { type: 'boolean', description: 'True only for the corrected version that was asked for' } }) } });

const names = options => Object.entries(options).map(([key, value]) => `${key} (${value.label || value})`).join(', ');
const SYSTEM = `You design templates for the ticket pages of events in Israel: clubs, trance parties, festivals, concerts, dinners, exhibitions. Producers have no eye for design, so each template must look finished, striking and professional by itself. The person you work for rates every template, and you learn from it.

Most of all, the person wants templates to look like the references that they collected: sites and posters by good designers. ${T.ART.length} directions were drawn after them, and each is a finished design for everything on a page: ${names(P.ART)}.
What each looks like: ${KIT_NOTES}
So a template is put together from directions:
- art: whose frame the page has: its header, its panels or paper and its footer. Use none only when it was asked for.
- hero: the opening. Each direction's key is also an opening, and an opening of one can stand in the frame of another.
- skins: whose design each section wears, with its title and its layout. Sections are where templates felt repetitive, so about, lineup, rooms and stands should come from at least three directions, never the same one twice in a row, and tickets, location and rules from one main direction that holds the page together. none is a plain section, for which layouts and titles below count. Where a direction is chosen they're ignored.

The rest of the choices, some of which count only where there's no direction:
- colors: like those of a good flyer. main is the background, accent and second are two strong ones that stand out from it and from each other, light and dark are its lightest and darkest. Text is written in light or dark. ground says which of them is behind the page.
- plan, how the whole page is built: ${names(P.PLANS)}. column is one section under the other from edge to edge, and it's what everybody does. halves pins the opening to one half of the screen while the rest runs beside it (only with the openings trail, portal, flood, giant, burst, blocks, ring, arch, upright and drawn). boxes puts sections side by side in boxes of different sizes, with the scene seen between them. sheets covers each section with the next one, in changing colors. sides moves sections from side to side with large plain shapes opposite them. rail runs the event's name along the whole edge of the page.
- hero, the opening: ${names(T.HEROES)}. ${T.STILL.join(', ')} have no scene. upright turns the name on its side at full height; ring runs it around a circle; arch is a gate with the scene seen through it; ticket is one giant ticket with a stub; board gives every detail a row of its own from edge to edge; wall is leaning rows of the name; corners keeps the name small and sure, with the first artists under it and a detail in each corner; cut has a picture cross the end of the name, which changes its color there; warp stretches the letters into waves; trio puts three facts in a row under a glowing name; plate is a ruled frame with cells for the name, the time, the place and the artists around an open picture. plate and cut need a scene. apart pushes the words to opposite edges of a colored panel with a flower turning between them; steps is a calm name whose lines step aside, with a piece of glass drifting over the picture; banner has the name across the page, a row of details in brackets and one large number on a card.
- scene, a living background behind the opening and between groups of sections: ${names(P.SCENES)}. What they look like, after psychedelic posters that the person likes: contour is glowing height lines; thermal is a grainy heat map whose fields flow into each other; cells is a net of strands with grainy stones between them; laser is white-hot beams that cross in the dark; ripple is rings running through a cloth of dots; spray is soft spray-paint stars and rings; horizon is a sun over water printed in dots; leak is light burnt into dark paper; streaks is rushing upwards between trees; melt is a picture stretched until it melts; foil is colored light on hammered foil and works on light pages too; torn is flat inks torn from each other; disco is a mirror ball; orb is glass rings over a net of thin lines; tiedye is dye that burst from the middle; slime is neon goo on an old screen; forest is fir trees on a worn tape; signs is a field of cells with one of two signs in each, whose borders keep moving, sharp and graphic; silk is glowing folds of light on black; rims is grainy grey paper with blots that have color only around their edges; chrome is poured shining metal over fine dots. They look best with vivid colors that are far apart, on a dark ground, with solid heavy lettering. With none, motif is a quiet pattern: ${names(P.MOTIFS)}. edge is how the sections' sheets end over a scene: ${names(P.EDGES)}
- Ideas from posters and festival sites that the person likes: hero dense packs the name and time from edge to edge and leaves the scene open like a picture beneath them; line-up duo turns every photo into black and one color; pills puts names in frames; zigzag moves huge names from side to side; dense is a justified block of names; titles spark have a turning burst beside them; hero blocks puts each line of the name in a solid block, one a step after the other, with the scene whole around them; line-up cloud is filled names of different sizes between two arches; stands shapes are cards at different heights with a big plain shape in each; rooms, the stages of the event, can be lights (stages of different heights under beams), doors (tall gates), reel (large cards pulled aside), circles (touching each other), path (stops along a way) or screens (half a screen of color for each); tickets stubs are paper tickets with a stub; line-up credits is a name with a small raised credit beside it, tracks looks like a music player, and scatter is squares with empty places between them; about numbers adds how many artists, stages and hours there are; rooms and stands checker are a chessboard of words and patterns, and rooms stairs are ruled cells that go down and up; titles upright stand on their side along the section, and titles thrice are between two outlined copies; titles lined are drawn in stripes; titles corners are framed by thin lines with small squares where they cross; motif paper is squared paper, good for bright daytime pages. Bright yellow or cream lettering on a dark page, and black lettering on vivid color, both work.
- titles of the sections: ${names(P.TITLES)}
- font (titles), namesFont (artists, dates): ${names(P.FONTS)}
- layouts: ${T.SECTIONS.map(key => `${key}: ${names(P.layoutsOf(key))}`).join('; ')}
- fills: at most two sections with a color or a gradient behind them. text turns the section's colors around.
- tiles: the same for the cards inside at most two sections. order: ${names(P.ORDERS)}. gap: the room between sections in pixels. backdrop: a gradient behind the page, without a scene. photo and columns: the artists' pictures.
- drawing, for hero drawn: your own illustration, made of up to ${D.MAX} shapes (${names(D.KINDS)}). This is where you invent. It's 100 by 100 around 0,0 with y going down, it's cut at its edges, and the first shapes are at the back. ground is the color behind it. repeat: ${names(D.REPEATS)}; every second one is in the color "other", and gap is the distance between them (in a ring, from the middle to them). move: ${names(D.MOVES)}. place: ${names(D.PLACES)}; above the name it's wide and low, so use it for waves, rows and boards. Think of one clear picture that suits a kind of event: a sun over waves, an eye with rays, nested gates, a flower of leaves, a board of shapes. Few large shapes beat many small ones, and neighbors must differ in color.
- footer: ${names(P.FOOTERS)}. shape: corners. blend: gradients in tiles. align: start is the right side.

The person's strongest complaint is that templates, and above all their sections, feel like the same page in other colors. So art, hero and skins come first: decide on the bones of the page, and only then on its colors. In one answer never use the same art twice, the same hero twice, or the same design twice for the line-up or for the rooms.

What makes one good: one strong idea that everything follows, high contrast between text and background, large solid titles, a lively opening and calm readable sections. Choices that all shout cancel each other out. The templates in one answer must differ clearly from each other and from the ones listed as existing.

The notes are what matters most. They're about exactly what they name: a note on the titles changes titles and nothing else, and it holds for every template from now on, not only for the one it was written on.`;

const summary = t => ({ label: t.label, art: t.art || 'none', skins: Object.fromEntries(T.SECTIONS.map(key => [key, t.skins[key] || 'none'])), plan: t.plan, hero: t.hero, titles: t.titles, scene: t.scene, motif: t.motif, ground: t.ground, font: t.font, namesFont: t.namesFont, shape: t.shape, align: t.align, blend: t.blend, footer: t.footer, layouts: t.layouts, fills: t.fills, tiles: t.tiles, order: t.order, gap: t.gap, backdrop: t.backdrop, ...(t.drawing ? { drawing: t.drawing } : {}), colors: t.colors });
const bare = t => ({ art: t.art || 'none', hero: t.hero, scene: t.scene, font: t.font, ground: t.ground, ...Object.fromEntries(['about', 'lineup', 'rooms', 'stands'].map(key => [key, T.wornBy(t, key)])) });
// What was written about a template, by part.
const notesOf = r => ({ ...(r.note ? { everything: r.note } : {}), ...(r.partNotes || {}) });
const hasNotes = r => Object.keys(notesOf(r)).length > 0;
function brief({ rated, pages, scores, wishes, broken, duels = [] }, others, count) {
  const { liked, disliked } = T.opinions(scores, 14), byRating = [...rated].sort((a, b) => b.rating - a.rating);
  const told = r => ({ stars: r.rating, ...(Object.keys(r.parts || {}).length ? { parts: Object.fromEntries(Object.entries(r.parts).map(([part, mark]) => [part, mark > 0 ? 'good' : 'bad'])) } : {}), ...(hasNotes(r) ? { notes: notesOf(r) } : {}), template: summary(T.cleanTemplate(r.template)) });
  return `Make ${count} new templates.${wishes ? `\nWhat the person asks for now. Follow it in all of them:\n${JSON.stringify(wishes)}` : ''}${broken ? `\nThe first of them is a corrected version of this one (corrects: true). Change what the notes ask for and keep the rest as it is:\n${JSON.stringify(told(broken))}` : ''}
${rated.length ? `The best rated so far:\n${JSON.stringify(byRating.slice(0, 6).filter(r => r.rating >= 4).map(told))}\nThe worst rated:\n${JSON.stringify(byRating.slice(-5).filter(r => r.rating <= 2).map(told))}
Everything they wrote lately, newest first:\n${JSON.stringify(rated.filter(hasNotes).slice(0, 25).map(r => ({ stars: r.rating, about: r.template.label, notes: notesOf(r) })))}` : 'Nothing was rated yet, so make them as different from each other as you can.'}${duels.some(d => ['a', 'b'].includes(d.choice)) ? `\nPairs that they compared, newest first. They preferred the first of each to the second, and parts say what decided it:\n${JSON.stringify(duels.filter(d => ['a', 'b'].includes(d.choice)).slice(0, 12).map(d => ({ better: bare(d[d.choice]), worse: bare(d[d.choice === 'a' ? 'b' : 'a']), ...(d.parts?.length ? { parts: d.parts } : {}) })))}` : ''}
Choices that do well, from ratings and from ${pages.length} pages that producers published, with a score from -1 to 1:\n${JSON.stringify(liked)}\nChoices that do badly:\n${JSON.stringify(disliked)}
Keep away from what does badly. In at least half of them try a combination of directions that isn't in any existing template, and lean on what does well for the rest.
Existing, not to repeat:\n${JSON.stringify(others.slice(0, 40).map(t => [t.art || t.plan || 'column', t.hero, T.wornBy(t, 'rooms'), ...D.kindsOf(t.drawing), t.scene, t.motif, t.titles, t.ground, t.font, T.wornBy(t, 'lineup')].join(' ')))}`;
}
// Fills come back as lists, because a fixed JSON shape has no free keys.
const pairs = list => Object.fromEntries((Array.isArray(list) ? list : []).map(f => [f?.section, f?.fill]));
const fromAnswer = t => T.cleanTemplate({ ...t, fills: pairs(t?.fills), tiles: pairs(t?.tiles) });
const maker = { system: SYSTEM, schema: schemaWith(TEMPLATE), summary, fromAnswer }; // for looking at them (template-camera.js)
async function fromAi(state, others, count) {
  const answer = await askClaude({ what: 'Template making', use: 'templates', model: MODEL, schema: SCHEMA, system: SYSTEM, content: [{ type: 'text', text: brief(state, others, count) }] });
  const made = [];
  for (const t of Array.isArray(answer?.templates) ? answer.templates.slice(0, count) : []) {
    const template = fromAnswer(t), corrects = t?.corrects === true && !!state.broken && !made.some(m => m.corrects);
    // A corrected version is close to the first one, on purpose.
    if (corrects || T.isNew(template, [...others, ...made.map(m => m.template)])) made.push({ template, corrects });
  }
  return made;
}

// Fills the list of templates that wait to be rated, or makes a few more when the admin asks for them. One run at a time: two tabs mustn't pay twice.
async function make({ now = false } = {}) {
  const { rows: [{ waiting }] } = await query('select count(*)::int as waiting from page_templates where rating is null and deleted_at is null and not coalesce(' + REJECTED + ', false)');
  if (waiting >= (now ? MOST : WAITING)) return;
  const { rowCount } = await query(`insert into app_settings (key, value) values ('making-templates', '{}') on conflict (key) do update set updated_at = now() where app_settings.updated_at < now() - interval '80 seconds'`);
  if (!rowCount) return;
  try {
    const state = { ...await learned(), wishes: await wishes() }, { rows } = await query('select template from page_templates order by created_at desc limit 200');
    const kits = Object.entries(P.KITS).filter(([, kit]) => !kit.look && Object.hasOwn(T.HEROES, kit.hero)).map(([, kit]) => kit), others = [...rows.map(r => T.cleanTemplate(r.template)), ...kits];
    let fresh = [], wanted = now ? NOW : WAITING - waiting;
    // The latest template that got notes and has no corrected version yet.
    state.broken = state.rated.find(r => !r.deleted && !r.fixed && r.rating < 5 && (hasNotes(r) || Object.values(r.parts || {}).includes(-1)));
    const { rows: [{ runs }] } = await query(`select count(*)::int as runs from ai_calls where use = 'templates' and created_at > now() - interval '1 day'`);
    if (isConfigured() && runs < AI_RUNS_A_DAY) {
      try { fresh = (await fromAi(state, others, Math.min(FROM_AI, wanted))).map(m => ({ ...m, by: 'ai' })); } catch (err) { console.error('Template making failed:', err.name, /^Template making/.test(err.message) ? err.message : ''); }
    }
    if (state.broken) {
      if (!fresh.some(f => f.corrects) && Object.values(state.broken.parts || {}).includes(-1)) fresh.unshift({ template: T.fix(T.cleanTemplate(state.broken.template), state.broken.parts, { scores: state.scores }), by: 'mix', corrects: true });
      if (fresh.some(f => f.corrects)) await query('update page_templates set fixed = true where id = $1', [state.broken.id]);
    }
    fresh.push(...T.mix(Math.max(0, wanted - fresh.length), { scores: state.scores, others: [...fresh.map(f => f.template), ...others] }).map(template => ({ template, by: 'mix' })));
    for (const { template, by } of fresh) await query('insert into page_templates (template, made_by, in_library, created_at) values ($1, $2, false, clock_timestamp())', [JSON.stringify(template), by]);
  } finally {
    await query(`update app_settings set updated_at = 'epoch' where key = 'making-templates'`);
  }
}

// Takes away the templates that nobody rated and puts new ones in their place, each led by one of the art directions. The old ones leave
// without a trace: they weren't judged, so nothing is learned from them. What was rated, deleted or shown to producers stays.
async function refresh() {
  const state = await learned();
  await withTransaction(async client => {
    await client.query(`select pg_advisory_xact_lock(hashtext('refresh-templates'))`);
    // Those that were compared with another only leave the list, because what was chosen between them still counts.
    await client.query(`update page_templates set look = '{"verdict":"drop","replaced":true}' where rating is null and deleted_at is null and not in_library and exists (select 1 from template_duels d where page_templates.id in (d.a, d.b))`);
    await client.query(`delete from page_templates where rating is null and deleted_at is null and not in_library and (look->>'replaced') is null`);
    const { rows } = await client.query('select template, rating from page_templates order by created_at desc limit 200'), others = rows.map(r => T.cleanTemplate(r.template));
    // The directions that were rated the least come first, and among them the newest.
    const seen = name => rows.filter((r, i) => r.rating !== null && (others[i].art === name || others[i].hero === name)).length;
    const leads = [...T.ART].reverse().sort((a, b) => seen(a) - seen(b)).slice(0, FRESH);
    for (const template of T.mix(FRESH, { scores: state.scores, others, leads })) await client.query(`insert into page_templates (template, made_by, in_library, created_at) values ($1, 'mix', false, clock_timestamp())`, [JSON.stringify(template)]);
  });
}

// What the admin asked for in the next templates, in words. It stays until it's changed.
async function wishes() {
  const { rows } = await query(`select value->>'text' as text from app_settings where key = 'template-wishes'`);
  return rows[0]?.text || '';
}
// One template changed by a request in words. It's only proposed: the admin sees it and decides.
async function change(template, ask) {
  const answer = await askClaude({ what: 'Template change', use: 'templates', model: MODEL, maxTokens: 3000, schema: TEMPLATE, system: SYSTEM,
    content: [{ type: 'text', text: `Here is a template:\n${JSON.stringify(summary(template))}\nChange it by this request, and keep everything that it doesn't touch exactly as it is:\n${JSON.stringify(ask)}` }] });
  return fromAnswer(answer);
}

async function sendAll(res) {
  const [{ rows: all }, { rows: rated }, state, wanted, { rows: duels }, { rows: references }, { rows: [camera] }] = await Promise.all([
    query(`select ${LOOKED}, coalesce(${HELD}, false) as held, coalesce(${REJECTED}, false) as rejected from page_templates where rating is null and deleted_at is null order by created_at, id limit ${MOST * 3}`), query(`select ${LOOKED} from page_templates where rating is not null and deleted_at is null order by rated_at desc limit 300`), learned(), wishes(),
    query('select a, b, choice from template_duels order by created_at desc limit 2000'), query('select id, thumb, style from template_references order by created_at desc'), query(`select updated_at as at from app_settings where key = 'template-camera'`).then(r => ({ rows: [r.rows[0] || {}] }))
  ]);
  const waiting = all.filter(row => !row.held && !row.rejected).slice(0, MOST), id = uuid => `t-${uuid}`;
  const { liked, disliked } = T.opinions(Object.fromEntries(Object.entries(state.scores).filter(([name]) => !name.includes('+'))), 8), named = t => ({ name: T.nameOf(t.name), score: t.score });
  res.setHeader('Cache-Control', 'no-store');
  res.status(200).json({ waiting: waiting.map(shown), checking: all.filter(row => row.held).length, rejected: all.filter(row => row.rejected && !row.look.replaced).slice(-30).reverse().map(shown), references, duels: duels.map(d => ({ a: id(d.a), b: id(d.b), choice: d.choice })),
    camera: { at: camera.at || null, start: canStart(), due: all.some(row => row.held) }, rated: rated.map(shown), ai: isConfigured(), wishes: wanted, learned: { ratings: state.rated.filter(r => !r.deleted).length, deleted: state.rated.filter(r => r.deleted).length, pages: state.pages.length, producers: new Set(state.pages.map(p => p.owner)).size, liked: liked.map(named), disliked: disliked.map(named) } });
}

// Which of two is better, or that both are good or neither is.
async function duel(res, { a, b, choice, parts } = {}) {
  if (!['a', 'b', 'both', 'none'].includes(choice) || a === b) { res.status(400).json({ error: 'Nothing was chosen' }); return; }
  if (!isUuid(a) || !isUuid(b)) { res.status(404).json({ error: 'Not found' }); return; }
  const { rowCount } = await query(`insert into template_duels (a, b, choice, parts) select x.id, y.id, $3, $4 from page_templates x, page_templates y where x.id = $1 and y.id = $2 and x.deleted_at is null and y.deleted_at is null`,
    [a, b, choice, JSON.stringify(Object.keys(T.PARTS).filter(key => Array.isArray(parts) && parts.includes(key)))]);
  res.status(rowCount ? 200 : 404).json(rowCount ? { chosen: choice } : { error: 'Not found' });
}
async function addReference(res, { image, thumb, style } = {}) {
  const problem = !image || !thumb ? 'Image is missing' : checkImage(image, MAX_REFERENCE) || checkImage(thumb, MAX_THUMB);
  if (problem || !/^data:image\/(jpeg|png|webp);base64,/.test(image)) { res.status(400).json({ error: problem || 'Image is not a valid image' }); return; }
  const { rows: [row] } = await query(`insert into template_references (image, thumb, style) select $1, $2, $3 where (select count(*) from template_references) < ${MAX_REFERENCES} returning id, thumb, style`, [image, thumb, T.ART.includes(style) ? style : null]);
  if (!row) { res.status(409).json({ error: `אפשר לשמור עד ${MAX_REFERENCES} תמונות.` }); return; }
  res.status(200).json({ reference: row });
}

const words = (value, most) => (typeof value === 'string' ? value.trim().slice(0, most) : '');
// GET: everything. POST: which of two is better (`duel`), a reference picture (`reference`, `forget`), look at what waits now (`look`), make more, `refresh` those that wait to be rated, or with `ask` propose a change to one template. PATCH with an id: a rating, an edit, or whether producers
// see the template. PATCH with a list of ids: the same for all of them at once, or deleting them. DELETE with an id.
async function handleTemplates(req, res, id) {
  if (req.method === 'GET') { await sendAll(res); return; }
  if (req.method === 'POST') {
    const body = req.body || {}, ask = words(body.ask, 600);
    if (ask) {
      let template = null, reason = isConfigured() ? 'failed' : 'off';
      if (isConfigured()) try { template = await change(T.cleanTemplate(body.template), ask); } catch (err) { console.error('Template change failed:', err.name); }
      res.status(200).json({ template, ...(template ? {} : { reason }) });
      return;
    }
    if (typeof body.wishes === 'string') await query(`insert into app_settings (key, value) values ('template-wishes', $1) on conflict (key) do update set value = excluded.value, updated_at = now()`, [JSON.stringify({ text: words(body.wishes, 1000) })]);
    if (body.duel !== undefined) { await duel(res, body.duel); return; }
    if (body.reference !== undefined) { await addReference(res, body.reference); return; }
    if (typeof body.forget === 'string') {
      const { rowCount } = isUuid(body.forget) ? await query('delete from template_references where id = $1', [body.forget]) : { rowCount: 0 };
      res.status(rowCount ? 200 : 404).json(rowCount ? { forgotten: true } : { error: 'Not found' });
      return;
    }
    if (body.look === true) { res.status(200).json({ started: await startCamera() }); return; }
    if (body.refresh === true) await refresh(); else await make({ now: body.now === true });
    const { rows: [{ due }] } = await query(`select exists (select 1 from page_templates where ${TO_LOOK}) as due`);
    if (due) await startCamera();
    await sendAll(res);
    return;
  }
  if (req.method === 'DELETE' && id) {
    // Pages that already wear it keep their design: it was copied into them.
    const { rowCount } = await query('update page_templates set deleted_at = now(), in_library = false where id = $1 and deleted_at is null', [id]);
    res.status(rowCount ? 200 : 404).json(rowCount ? { deleted: true } : { error: 'Not found' });
    return;
  }
  if (req.method === 'PATCH' && !id && Array.isArray(req.body?.ids)) {
    const ids = [...new Set(req.body.ids)], { inLibrary: on, deleted } = req.body;
    if (!ids.length || ids.length > MANY || (typeof on !== 'boolean') === (deleted !== true)) { res.status(400).json({ error: 'Nothing to change' }); return; }
    if (!ids.every(isUuid)) { res.status(404).json({ error: 'Not found' }); return; }
    // One statement, so either all of them change or none. Those that somebody deleted meanwhile are left as they are.
    const { rows } = await query(`update page_templates set in_library = $2, deleted_at = case when $3 then now() else deleted_at end where id = any($1::uuid[]) and deleted_at is null returning id`, [ids, deleted === true ? false : on, deleted === true]);
    res.status(200).json({ ids: rows.map(row => `t-${row.id}`) });
    return;
  }
  if (req.method !== 'PATCH' || !id) { res.status(405).json({ error: 'Method not allowed' }); return; }
  const { rating, parts, note, partNotes, inLibrary, template } = req.body || {};
  let row;
  if (rating !== undefined) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) { res.status(400).json({ error: 'הדירוג הוא מ־1 עד 5.' }); return; }
    const marks = Object.fromEntries(Object.keys(T.PARTS).filter(key => parts?.[key] === 1 || parts?.[key] === -1).map(key => [key, parts[key]]));
    const about = Object.fromEntries(Object.keys(T.PARTS).map(key => [key, words(partNotes?.[key], 300)]).filter(([, text]) => text));
    // Producers are offered only what got five stars. New notes get a new corrected version.
    ({ rows: [row] } = await query(`update page_templates set rating = $2::int, parts = $3, note = $4, part_notes = $5, in_library = $2::int = 5, fixed = fixed and note = $4 and part_notes = $5::jsonb and parts = $3::jsonb, rated_at = now() where id = $1 and deleted_at is null returning ${SELECT}`, [id, rating, JSON.stringify(marks), words(note, 500), JSON.stringify(about)]));
  } else if (req.body?.show === true) {
    // Claude rejected it, and the admin wants to rate it anyway.
    ({ rows: [row] } = await query(`update page_templates set look = look || '{"verdict":"pass","asked":true}' where id = $1 and deleted_at is null and ${REJECTED} returning ${LOOKED}`, [id]));
  } else if (typeof inLibrary === 'boolean') {
    ({ rows: [row] } = await query(`update page_templates set in_library = $2 where id = $1 and deleted_at is null returning ${SELECT}`, [id, inLibrary]));
  } else if (template && typeof template === 'object') {
    ({ rows: [row] } = await query(`update page_templates set template = $2 where id = $1 and deleted_at is null returning ${SELECT}`, [id, JSON.stringify(T.cleanTemplate(template))]));
  } else { res.status(400).json({ error: 'Nothing to change' }); return; }
  if (!row) { res.status(404).json({ error: 'Not found' }); return; }
  res.status(200).json({ template: shown(row) });
}

module.exports = { handleTemplates, library, brief, maker };
