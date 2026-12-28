// Templates for events' pages that the app makes by itself, and what it learns about which ones are good. A template is a kit
// (KITS in js/event-render.js) that's stored in the database: an opening, titles, a background, fonts and a layout for every section.
// It's learned from two places: how the platform's admin rated earlier templates (admin.html), and the design choices on pages that
// producers published. Only design choices are read from those, never what's written on them. No DOM, no network.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./event-render.js'), require('./event-drawing.js'));
  else root.EventTemplates = factory(root.EventPage, root.EventDrawing);
})(typeof self !== 'undefined' ? self : this, function (P, D) {
  // The parts that can be marked as good or bad on their own, and the choices that belong to each.
  const PARTS = { plan: 'מבנה הדף', opening: 'פתיחה', titles: 'כותרות', back: 'רקע', colors: 'צבעים', fonts: 'גופנים', sections: 'חלקים', footer: 'למטה' };
  const SECTIONS = ['lineup', 'about', 'stands', 'rooms', 'tickets', 'location', 'rules', 'extra'];
  // Openings that fill themselves, so there's no room for a scene in them.
  const STILL = ['poster', 'date', 'split', 'drawn', 'board', 'wall'];
  const HEROES = Object.fromEntries(Object.entries(P.HEROES).filter(([key]) => !['flyer', 'simple'].includes(key))); // without an opening that needs a flyer, and one that isn't an opening of its own
  // The art directions (P.ART) are what templates are built from: each comes from a real site or poster that was taken as a reference. `art`
  // is the frame of the page (its header, panels and footer), `hero` can be the opening of another one, and `skins` says whose design each
  // section wears. null in them is plain.
  const ART = Object.keys(P.ART), isArt = key => typeof key === 'string' && Object.hasOwn(P.ART, key);
  const { ENDLESS } = P;
  const SHAPES = P.SHAPES, ALIGNS = { start: 1, center: 1 }, GROUNDS = { dark: 1, main: 1, accent: 1, second: 1, light: 1 };
  const PACES = { 80: 'צפוף', 120: 'רגיל', 170: 'אוורירי' }, BACKDROPS = { solid: 'צבע אחד', down: 'מעבר למטה', diagonal: 'מעבר באלכסון', center: 'מעבר מהמרכז' }, TILED = ['lineup', 'rooms', 'stands', 'tickets'];
  const FILLS = ['accent', 'second', 'text', 'accent,second', 'bg,accent', 'bg,second'];
  // Colors like those of real flyers: background, two strong ones, lightest and darkest.
  const COLORS = {
    grape: ['#2c1257', '#ff7650', '#b89cff', '#f4ecff', '#140628'], cobalt: ['#1f2bd8', '#ff7a3c', '#c8d2ff', '#ffffff', '#0a0f4d'], cherry: ['#3a0c18', '#f2a48c', '#d9b45f', '#f9e6da', '#1c040a'],
    pool: ['#0b4f6c', '#ffb238', '#7fe0d3', '#f2fffb', '#04202c'], sunny: ['#ffce1f', '#d3202f', '#2b2bb8', '#fffbe8', '#16130a'], candy: ['#f7b6d2', '#b8133f', '#fff0b8', '#fffafc', '#3a0f2c'],
    forest: ['#10382b', '#ffb84d', '#e4623a', '#f3f1dc', '#061a13'], night: ['#0a0a0f', '#ff4d2e', '#8f9bff', '#ffffff', '#000000'], paper: ['#e6e9f0', '#d42a1e', '#2f49c9', '#ffffff', '#12151f'],
    rust: ['#a63a1c', '#ffd98a', '#1d1a4b', '#fff4e2', '#240a04'], mint: ['#bfe9d2', '#e0442c', '#1b5e4b', '#f8fff9', '#0c2a20'], plum: ['#5a1a63', '#ffd23f', '#ff6fae', '#fff2fb', '#23062a'],
    steel: ['#20303f', '#7ad7ff', '#ff8f6b', '#eef5fa', '#0b141c'], orange: ['#ff6a1f', '#1a1446', '#ffe3a6', '#fff8ec', '#210a00'], lilac: ['#cdbcff', '#3b1fb0', '#ff5a5f', '#fbf9ff', '#160a3d'], olive: ['#4b5320', '#f4d35e', '#ee964b', '#faf7e6', '#1b1e09']
  };
  const named = list => Object.fromEntries(['main', 'accent', 'second', 'light', 'dark'].map((key, i) => [key, list[i]]));

  // Made-up events, so that a template is seen as a finished site. No real people or places.
  const lineup = text => text.split(', ').map((item, i) => { const [name, note = ''] = item.split(' / '); return { name, note, startTime: i % 2 ? `${String((21 + i) % 24).padStart(2, '0')}:00` : null, photoDataUrl: null, links: [] }; });
  const EVENTS = {
    club: { label: 'מועדון', title: 'חצות וחצי', tagline: 'האוס, דיסקו ורחבה אחת צפופה', location: 'המרתף, תל אביב', time: '23:00', endTime: '06:00', colors: 'grape', artists: lineup('נועה קירש / דיסקו, תם אורן / האוס, LUMA / לייב, מיקה דור / גרוב, DJ PELE, האחים גל / בק טו בק') },
    trance: { label: 'טראנס', title: 'MOONROOT', tagline: 'לילה ויום ביער', location: 'יער אשתאול', time: '22:00', endTime: '14:00', colors: 'forest', artists: lineup('ASTRAL FERN / Live, KORO, DREAMSEED / Goa Set, NIMA VS TAL / בק טו בק, OCTOPULSE, SOLAR DUST / Sunrise Set, MYCEL') },
    beach: { label: 'חוף', title: 'גל אחרון', tagline: 'שקיעה, מוזיקה ורגליים בחול', location: 'חוף הדקלים, חיפה', time: '17:00', endTime: '00:00', colors: 'pool', artists: lineup('רוני ים / סולו, להקת מלח, DJ COCO, שירה ועומר / אקוסטי') },
    jazz: { label: 'ערב', title: 'ערב של נחושת', tagline: 'ג׳אז, יין וארוחה בשולחנות ארוכים', location: 'בית הבאר, ירושלים', time: '20:00', endTime: '23:30', colors: 'cherry', artists: lineup('רביעיית אלון שדה, תמר ניר / שירה, איתי בן דור / חצוצרה') },
    festival: { label: 'פסטיבל', title: 'פסטיבל כל הצבעים', tagline: 'שלוש במות, אוכל ואומנות רחוב', location: 'פארק הנחל, באר שבע', time: '12:00', endTime: '23:00', colors: 'plum', artists: lineup('מרכבה, דנה ורד / פופ, הקצב הבא / היפ הופ, SABRA SOUND, יובל כהן־לב / אינדי, אורקסטרה 9, תזמורת הרחוב, MAYA RAY') },
    art: { label: 'תערוכה', title: 'חומר ואור', tagline: 'תערוכה, הרצאות ופתיחה חגיגית', location: 'גלריה 14, תל אביב', time: '19:00', endTime: '22:00', colors: 'paper', artists: lineup('גילי שחר / קרמיקה, עדן פלד / צילום, רועי אבן / וידאו, ליאת מור / מיצב') }
  };

  const isColor = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  const pick = (options, value, last) => (typeof value === 'string' && Object.hasOwn(options, value) ? value : last);
  // Whatever was stored, mixed or proposed by the AI: only choices that exist come out, and things that don't go together are put right.
  function cleanTemplate(input) {
    const t = input && typeof input === 'object' ? input : {}, base = P.KITS.liquid;
    const colors = t.colors && ['main', 'accent', 'second', 'light', 'dark'].every(key => isColor(t.colors[key])) ? Object.fromEntries(['main', 'accent', 'second', 'light', 'dark'].map(key => [key, t.colors[key].toLowerCase()])) : named(COLORS.grape);
    const ground = pick(GROUNDS, t.ground, 'dark'), scene = pick(P.SCENES, t.scene, 'none'), hero = pick(HEROES, t.hero, 'flood'), art = isArt(t.art) ? t.art : null, skins = Object.fromEntries(SECTIONS.map(key => [key, isArt(t.skins?.[key]) ? t.skins[key] : null]));
    const out = {
      label: (typeof t.label === 'string' ? t.label.replace(/\s+/g, ' ').trim().slice(0, 30) : '') || 'תבנית', words: (typeof t.words === 'string' ? t.words.replace(/[^\p{L}\p{N}׳ -]/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase().slice(0, 200) : ''),
      ground, art, skins, hero, plan: pick(P.PLANS, t.plan, 'column'), titles: pick(P.TITLES, t.titles, 'huge'), scene, motif: scene === 'none' ? pick(P.MOTIFS, t.motif, 'none') : 'none', edge: scene === 'none' ? 'flat' : pick(P.EDGES, t.edge, 'wave'),
      blend: t.blend === true, shape: pick(SHAPES, t.shape, 'soft'), align: pick(ALIGNS, t.align, 'start'), font: pick(P.FONTS, t.font, base.font), namesFont: pick(P.FONTS, t.namesFont, pick(P.FONTS, t.font, base.namesFont)),
      footer: pick(P.FOOTERS, t.footer, 'columns'), layouts: Object.fromEntries(SECTIONS.map(key => [key, pick(P.layoutsOf(key), t.layouts?.[key], base.layouts[key] || Object.keys(P.layoutsOf(key))[0])])),
      // One or two sections stand out. When all do, none does.
      fills: Object.fromEntries(Object.entries(t.fills && typeof t.fills === 'object' ? t.fills : {}).filter(([key, fill]) => SECTIONS.includes(key) && FILLS.includes(fill)).slice(0, 2)),
      // The same for the cards inside a section.
      tiles: Object.fromEntries(Object.entries(t.tiles && typeof t.tiles === 'object' ? t.tiles : {}).filter(([key, fill]) => TILED.includes(key) && FILLS.includes(fill)).slice(0, 2)),
      order: pick(P.ORDERS, t.order, 'story'), gap: Object.hasOwn(PACES, String(t.gap)) ? Number(t.gap) : 120, backdrop: scene === 'none' ? pick(BACKDROPS, t.backdrop, 'solid') : 'solid',
      photo: pick(P.PHOTOS, t.photo, 'square'), columns: [2, 3, 4, 5].includes(t.columns) ? t.columns : 3, ...(hero === 'drawn' ? { drawing: D.clean(t.drawing) || D.FIRST } : {}),
      colors, palette: P.arrange(colors, ground)
    };
    // Worn-out and dripping letters are for titles. Names and dates are read, so they get a clear font.
    if (['glitch', 'paint', 'grunge', 'bubble', 'block', 'hand'].includes(out.namesFont)) out.namesFont = 'modern';
    // A direction is taken as it was drawn: its section with its own layout, its opening with its own background, its frame with its own footer.
    for (const key of SECTIONS) if (skins[key]) out.layouts[key] = P.KITS[skins[key]].layouts[key] || 'list';
    if (art || isArt(hero)) {
      const { scene: own = 'none', edge: ends = 'flat' } = P.KITS[ENDLESS.includes(art) || !isArt(hero) || (hero === 'duet' && art) ? art : hero];
      if (ENDLESS.includes(art) || isArt(hero) || scene === 'none' || STILL.includes(hero)) Object.assign(out, { scene: own, edge: ends });
      Object.assign(out, { plan: art ? P.KITS[art].plan || 'column' : out.plan, motif: 'none', backdrop: 'solid', ...(art ? { footer: P.KITS[art].footer } : {}) });
    }
    // What the pieces need from each other. Learned the hard way, so it isn't left to taste.
    if (['side', 'upright'].includes(out.titles) && out.align === 'center') out.titles = 'huge';
    if (STILL.includes(hero) && scene !== 'none' && !art) { out.scene = 'none'; out.edge = 'flat'; }
    if (['dense', 'plate', 'cut'].includes(hero) && out.scene === 'none') out.hero = { dense: 'giant', plate: 'board', cut: 'blocks' }[hero]; // their middle is there to show a scene
    if (out.scene === 'optical') { out.edge = 'flat'; out.blend = false; }
    if (out.titles === 'tape' && !skins.lineup && out.layouts.lineup === 'strips') out.layouts.lineup = 'cards';
    if (out.titles === 'tape' && !skins.stands && out.layouts.stands === 'strips') out.layouts.stands = 'tiles';
    out.plan = P.planOf(out.plan, out.hero); // what can't be drawn with this opening isn't stored either
    if (out.plan === 'sheets' && out.layouts.rooms === 'stack') out.layouts.rooms = 'screens';
    if (P.contrast(out.palette.accent, out.palette.bg) < 1.8) out.palette = P.arrange(colors, out.ground = P.contrast(colors.accent, colors.dark) >= 1.8 ? 'dark' : 'light');
    return out;
  }

  // ---------- Learning ----------
  // A section's design by its name: a layout, or a star and the direction it's from.
  const wornBy = (t, key) => (t.skins?.[key] ? `*${t.skins[key]}` : t.layouts?.[key]);
  // Each choice in a design by its name, with the part of the page it belongs to.
  function traitsOf(t) {
    const scene = t.scene || 'none', out = [
      ...(t.art ? [['plan', `art:${t.art}`]] : []),       ['plan', `plan:${t.plan || 'column'}`], ['opening', `hero:${t.hero}`], ['titles', `titles:${t.titles}`], ['back', `scene:${scene}`], ['colors', `ground:${t.ground}`], ['fonts', `font:${t.font}`], ['fonts', `namesFont:${t.namesFont}`],
      ['sections', `shape:${t.shape}`], ['sections', `align:${t.align}`], ['footer', `footer:${t.footer}`], ...Object.keys(t.layouts || {}).filter(key => SECTIONS.includes(key)).map(key => ['sections', `${key}:${wornBy(t, key)}`]),
      ...(scene === 'none' ? [['back', `motif:${t.motif || 'none'}`]] : [['back', `edge:${t.edge || 'flat'}`]]), ...Object.values(t.fills || {}).map(fill => ['sections', `fill:${fill}`]), ...(t.blend ? [['sections', 'blend:true']] : []),
      ...(t.hero === 'drawn' && t.drawing ? [['opening', `place:${t.drawing.place}`], ...D.kindsOf(t.drawing).map(kind => ['opening', `draws:${kind}`])] : []), ...(t.order ? [['sections', `order:${t.order}`]] : []), ...(t.gap ? [['sections', `gap:${t.gap}`]] : []),
      ...(t.backdrop ? [['back', `backdrop:${t.backdrop}`]] : []), ...Object.values(t.tiles || {}).map(fill => ['colors', `tile:${fill}`]), ...(t.photo ? [['sections', `photo:${t.photo}`]] : []),
      ['opening', `hero:${t.hero}+scene:${scene}`], ['titles', `titles:${t.titles}+font:${t.font}`]
    ];
    return out.filter(([, name]) => !/undefined|null/.test(name)).map(([part, name]) => ({ part, name }));
  }
  // A published page as a template: its choices only. What was hidden says nothing about its design.
  function choicesOf(input) {
    const d = P.cleanDesign(input), on = d.sections.filter(s => s.on && SECTIONS.includes(s.key)), ground = d.colors ? Object.keys(GROUNDS).find(key => d.colors[key] === d.palette.bg) : P.contrast(d.palette.bg, '#ffffff') > 7 ? 'dark' : P.contrast(d.palette.bg, '#ffffff') < 1.5 ? 'light' : 'main';
    const own = { ground, titles: d.titles, font: d.font, namesFont: d.namesFont, shape: d.shape, align: d.align, footer: input?.footer && d.footer.on ? d.footer.layout : undefined, blend: d.blend, layouts: Object.fromEntries(on.map(s => [s.key, s.layout])), skins: Object.fromEntries(on.map(s => [s.key, s.skin])) };
    // Beside a flyer that's shown whole there's no opening and no scene, whatever is chosen for them.
    return d.hidden.includes('flyer') || !input?.flyer ? { ...own, art: d.art, plan: d.plan, hero: d.hero, scene: d.scene, motif: d.motif, edge: d.edge, ...(d.scene === 'none' ? { backdrop: d.background } : {}), ...(d.hero === 'drawn' ? { drawing: d.drawing } : {}) } : own;
  }
  const add = (scores, name, value, weight) => { const s = scores[name] ||= { sum: 0, n: 0 }; s.sum += value * weight; s.n += weight; };
  // ratings: [{ template, rating: 1..5, parts: { opening: 1 | -1 } }]. pages: [{ owner, design }] that were published.
  // duels: [{ a, b, choice: 'a' | 'b' | 'both' | 'none', parts }], two templates that were compared.
  function learn(ratings = [], pages = [], duels = []) {
    const scores = {};
    for (const { a, b, choice, parts = [] } of duels) {
      const all = { a: traitsOf(a), b: traitsOf(b) };
      if (choice === 'both' || choice === 'none') { for (const { name } of [...all.a, ...all.b]) add(scores, name, choice === 'both' ? 0.5 : -0.5, 0.4); continue; }
      const [won, lost] = choice === 'a' ? [all.a, all.b] : [all.b, all.a];
      // Only what's different between the two can be the reason. What was named as the reason says the most.
      for (const [mine, other, value] of [[won, lost, 1], [lost, won, -1]]) for (const { part, name } of mine) if (!other.some(t => t.name === name)) add(scores, name, value, parts.includes(part) ? 1.5 : parts.length ? 0.25 : 0.6);
    }
    for (const r of ratings) {
      const overall = (r.rating - 3) / 2;
      // A part that was marked by hand says more about its own choices than the stars, which are about everything.
      for (const { part, name } of traitsOf(r.template)) { const mark = r.parts?.[part]; if (mark) add(scores, name, mark, 2); else add(scores, name, overall, 1); }
    }
    // Pages count less than ratings, and all the pages of one business together count as one, so nobody's habit becomes everybody's.
    const owners = new Map();
    for (const p of pages) owners.set(p.owner, [...(owners.get(p.owner) || []), p.design]);
    for (const designs of owners.values()) {
      const weight = 0.5 / designs.length;
      for (const design of designs) {
        const chosen = traitsOf(choicesOf(design)), kit = P.KITS[design?.kit], usual = new Set(kit ? traitsOf(kit).map(t => t.name) : []);
        // Changing something is a stronger opinion than leaving it as it came.
        for (const { name } of chosen) add(scores, name, kit && !usual.has(name) ? 1 : 0.3, weight);
        if (kit) { const now = new Set(chosen.map(t => t.name)), kinds = new Set(chosen.map(t => t.name.split(':')[0])); for (const name of usual) if (!now.has(name) && !name.includes('+') && kinds.has(name.split(':')[0])) add(scores, name, -0.5, weight); }
      }
    }
    return scores;
  }
  // From -1 to 1. A choice that was seen once or twice isn't judged strongly yet.
  const scoreOf = (scores, name) => { const s = Object.hasOwn(scores, name) ? scores[name] : null; return s ? s.sum / (s.n + 1.5) : 0; };
  const taste = (scores, template) => { const names = traitsOf(template); return names.reduce((sum, t) => sum + scoreOf(scores, t.name), 0) / names.length; };
  // The clearest opinions so far, for showing and for the AI.
  function opinions(scores, count = 10) {
    const all = Object.keys(scores).map(name => ({ name, score: Math.round(scoreOf(scores, name) * 100) / 100 }));
    return { liked: all.filter(t => t.score > 0.12).sort((a, b) => b.score - a.score).slice(0, count), disliked: all.filter(t => t.score < -0.12).sort((a, b) => a.score - b.score).slice(0, count) };
  }
  const LABELS = { art: ['מסגרת', P.ART], plan: ['מבנה', P.PLANS], hero: ['פתיחה', P.HEROES], titles: ['כותרות', P.TITLES], scene: ['רקע חי', P.SCENES], motif: ['דוגמה', P.MOTIFS], edge: ['קצה', P.EDGES], font: ['גופן', P.FONTS], namesFont: ['גופן שמות', P.FONTS], shape: ['פינות', P.SHAPES], align: ['יישור', P.ALIGNS], footer: ['למטה', P.FOOTERS],
    ground: ['צבע הדף', { main: 'הצבע הראשי', dark: 'הכהה', light: 'הבהיר', accent: 'צבע ההדגשה', second: 'הצבע השני' }], fill: ['רקע לחלק', { accent: 'הדגשה', second: 'צבע שני', text: 'הפוך', 'accent,second': 'מעבר בין שני הצבעים', 'bg,accent': 'מעבר להדגשה', 'bg,second': 'מעבר לצבע השני' }], tile: ['משבצות', { accent: 'בצבע ההדגשה', second: 'בצבע השני', text: 'הפוכות', 'accent,second': 'במעבר בין שני הצבעים', 'bg,accent': 'במעבר להדגשה', 'bg,second': 'במעבר לצבע השני' }], place: ['ציור', D.PLACES], draws: ['ציור של', D.KINDS], order: ['סדר', P.ORDERS], gap: ['רווחים', PACES], backdrop: ['צבע הדף', BACKDROPS], photo: ['תמונות', P.PHOTOS],
    blend: ['מעברי צבע', { true: 'במשבצות' }],
    ...Object.fromEntries(SECTIONS.map(key => [key, [P.SECTIONS[key], P.layoutsOf(key)]])) };
  const nameOf = trait => trait.split('+').map(one => { const [kind, value] = one.split(':'), [label, options] = LABELS[kind] || [kind, {}], option = value?.[0] === '*' ? `בעיצוב ${P.ART[value.slice(1)]}` : options[value]; return `${label}: ${(option && option.label) || option || value}`; }).join(' עם ');

  // ---------- Making new ones ----------
  const KEYS = ['art', 'hero', 'titles', 'scene', 'motif', 'ground', 'font', 'shape', 'footer', 'order', 'backdrop'];
  // How many of the things that the eye catches first are different between two templates.
  const distance = (a, b) => KEYS.filter(key => (a[key] || 'none') !== (b[key] || 'none')).length + ((a.plan || 'column') === (b.plan || 'column') ? 0 : 2) + ['lineup', 'about', 'rooms', 'stands'].filter(key => wornBy(a, key) !== wornBy(b, key)).length + (a.colors && b.colors && a.colors.main !== b.colors.main ? 1 : 0) + (a.hero === 'drawn' && b.hero === 'drawn' && D.kindsOf(a.drawing).join() !== D.kindsOf(b.drawing).join() ? 3 : 0);
  // The bones of a template: how the page is built, how it opens and how its stages look. With the same bones two templates feel the same,
  // whatever their colors and backgrounds are.
  const bones = t => [t.art || t.plan || 'column', t.hero, wornBy(t, 'rooms'), wornBy(t, 'lineup')];
  const alike = (a, b) => bones(a).filter((value, i) => value === bones(b)[i]).length;
  const isNew = (template, others) => others.every((o, i) => distance(template, o) >= 4 && alike(template, o) < (i < 30 ? 3 : 4));
  // One of a few options: the better it's liked the likelier, and what was never tried still gets its chance.
  function choose(options, score, random, daring = 0.35) {
    const weights = options.map(option => Math.exp(score(option) * 3.2) + daring), sum = weights.reduce((a, b) => a + b, 0);
    let at = random() * sum;
    return options[weights.findIndex(w => (at -= w) <= 0)] ?? options.at(-1);
  }
  const NOUNS = { blots: 'כתמים', threads: 'חוטים', ribs: 'צלעות', dusk: 'ערב', liquid: 'נוזל', tunnel: 'מערבולת', lava: 'לבה', optical: 'אשליה', kaleido: 'פרח', waves: 'גאות', aurora: 'זוהר', sunset: 'דמדומים', haze: 'ערפל', contour: 'קווים', thermal: 'חום', cells: 'תאים', laser: 'לייזר', ripple: 'אדוות', spray: 'ספריי', horizon: 'אופק', leak: 'אור', streaks: 'יער', melt: 'התכה', foil: 'כסף', torn: 'קרע', disco: 'דיסקו', orb: 'זכוכית', tiedye: 'טאי דאי', slime: 'ריר', forest: 'יער לילי', signs: 'סימנים', silk: 'משי', rims: 'הילה', chrome: 'כרום', asphalt: 'אספלט', wash: 'נייר', flare: 'אור', halo: 'הילה', lens: 'עדשה', paper: 'מחברת', grid: 'רשת', dots: 'קונפטי', stripes: 'פסים', checker: 'שחמט', rays: 'קרניים', rings: 'טבעות', none: 'במה' };
  const nameFor = (t, hue) => `${isArt(t.hero) ? P.ART[t.hero] : t.hero === 'drawn' ? D.KINDS[D.kindsOf(t.drawing).find(kind => !['ray', 'bar', 'wave', 'square'].includes(kind)) || D.kindsOf(t.drawing)[0]] : NOUNS[t.scene === 'none' ? t.motif : t.scene]} ${hue}`;
  const HUES = { grape: 'ענבים', cobalt: 'קובלט', cherry: 'דובדבן', pool: 'בריכה', sunny: 'שמש', candy: 'סוכר', forest: 'יער', night: 'לילה', paper: 'נייר', rust: 'חלודה', mint: 'מנטה', plum: 'שזיף', steel: 'פלדה', orange: 'תפוז', lilac: 'לילך', olive: 'זית' };
  // New templates without the AI are put together from the art directions, so that every part of them is one that was drawn after a
  // reference: a frame, an opening from it or from another, one main direction for some of the sections, and guests for the rest. The four
  // sections that are looked at the most never wear the same one twice in a row. With `leads`, each template in its turn belongs to one of
  // them: its frame, its opening and most of its sections, with guests in two.
  function mix(count, { scores = {}, others = [], leads = [], random = Math.random } = {}) {
    const made = [], left = [...leads], loud = ['about', 'lineup', 'rooms', 'stands'], recent = others.slice(0, 16);
    // What's liked comes more, what was never rated comes too, and what was just used gives way.
    const from = (options, kind, of, daring) => {
      const seen = {}, value = name => (Object.hasOwn(scores, `${kind}:${name}`) ? scoreOf(scores, `${kind}:${name}`) : 0.15);
      if (of) for (const t of [...recent, ...made, ...made]) { const key = of(t); seen[key] = (seen[key] || 0) + 1; }
      const most = Math.max(2, ...Object.values(seen));
      return choose(options, name => value(name) - 1.3 * (seen[name] || 0) / most, random, daring);
    };
    for (let tries = 0, stuck = 0; made.length < count && tries < count * 80; tries++) {
      // A direction whose turn it is may be too close to what already exists, and then another one goes first.
      if (stuck++ > 12) { left.push(left.shift()); stuck = 0; }
      if (!left.length) left.push(...leads);
      const fresh = share => random() < share, daring = made.length % 3 === 2 ? 0.4 : 0.08;
      const lead = tries > count * 50 ? undefined : left[0], art = lead || from(ART, 'art', t => t.art, daring), frame = P.KITS[art];
      // Now and then an opening of the app's own, if such a one is liked.
      const hero = lead || fresh(0.3) ? art : from(fresh(0.85) ? ART : Object.keys(HEROES).filter(key => key !== 'drawn' || fresh(0.5)), 'hero', t => t.hero, daring);
      const main = lead || fresh(0.6) ? art : isArt(hero) ? hero : art, skins = {};
      for (const key of SECTIONS) if (!loud.includes(key)) skins[key] = lead || fresh(0.7) ? main : choose(ART, name => scoreOf(scores, `${key}:*${name}`), random);
      let last = '';
      const turn = fresh(0.5) ? 0 : 1;
      for (const key of loud) last = skins[key] = lead ? (loud.indexOf(key) % 2 === turn ? main : from(ART.filter(name => name !== last && name !== main), key, t => wornBy(t, key).slice(1), daring)) : fresh(0.25) && main !== last ? main : from(ART.filter(name => name !== last), key, t => wornBy(t, key).slice(1), daring);
      const layouts = {};
      for (const key of ['lineup', 'rooms', 'stands']) if (!lead && fresh(0.08) && Object.values(skins).every(Boolean)) { skins[key] = null; layouts[key] = from(Object.keys(P.layoutsOf(key)), key, null, daring); }
      if (new Set(Object.values(skins).filter(Boolean)).size < 3) continue;
      const hue = lead && fresh(0.6) ? lead : choose([...Object.keys(COLORS), ...ART], () => 0, random), kit = P.KITS[hue], letters = P.KITS[fresh(0.6) ? art : from(ART, 'font', null, 1)] || frame, { palette: own } = kit || {};
      // A direction's own colors, or those of a made-up flyer.
      const colors = kit ? { main: own.bg, accent: own.accent, second: own.second || own.text, light: P.contrast(own.bg, '#000000') > P.contrast(own.text, '#000000') ? own.bg : own.text, dark: P.contrast(own.bg, '#000000') > P.contrast(own.text, '#000000') ? own.text : own.bg } : named(COLORS[hue]);
      const template = cleanTemplate({
        art, hero, skins, layouts, titles: frame.titles === 'plain' ? 'huge' : frame.titles, colors, ground: kit ? 'main' : from([...Object.keys(GROUNDS), frame.ground, frame.ground, frame.ground], 'ground', null, 0.1), scene: isArt(hero) ? 'none' : frame.scene && frame.scene !== 'none' ? frame.scene : from(Object.keys(P.SCENES), 'scene', null, 0.3),
        edge: 'round', shape: fresh(0.7) ? frame.shape : from(Object.keys(SHAPES), 'shape', null, 0.4), align: frame.align, font: letters.font, namesFont: letters.namesFont, order: from(Object.keys(P.ORDERS), 'order', null, 0.6), gap: from(Object.keys(PACES), 'gap', null, 0.6),
        photo: fresh(0.5) ? 'square' : 'round', columns: 2 + Math.floor(random() * 3), ...(hero === 'drawn' ? { drawing: D.invent(random) } : {}), words: [...new Set(`${frame.words} ${P.KITS[main].words}`.split(' '))].slice(0, 16).join(' ')
      });
      const name = nameFor(template, kit ? `ב${P.ART[hue]}` : HUES[hue]), taken = [...others, ...made].map(t => t.label);
      template.label = name;
      for (let i = 2; taken.includes(template.label); i++) template.label = `${name} ${i}`;
      // The bar drops while nothing passes it, so there's always an answer.
      if (taste(scores, template) < (daring > 0.1 ? -0.1 : 0.05) - tries / (count * 40) || !isNew(template, [...made, ...others])) continue;
      made.push(template);
      left.shift(); stuck = 0;
    }
    return made;
  }

  // The same template with other choices in the parts that were marked as bad. For when the AI isn't there to read the notes.
  function fix(template, parts, { scores = {}, random = Math.random } = {}) {
    const t = { ...template, layouts: { ...template.layouts } }, bad = key => parts?.[key] < 0;
    const other = (kind, options) => choose(Object.keys(options).filter(key => key !== String(t[kind]) && !(kind === 'titles' && (key === 'plain' || (['side', 'upright'].includes(key) && t.align === 'center'))) && !(kind === 'hero' && ['dense', 'plate', 'cut'].includes(key) && t.scene === 'none')), value => scoreOf(scores, `${kind}:${value}`), random);
    const wear = keys => { t.skins = { ...t.skins }; for (const key of keys) t.skins[key] = choose(ART.filter(name => name !== t.skins[key]), value => scoreOf(scores, `${key}:*${value}`), random); };
    if (t.art || isArt(t.hero)) {
      if (bad('plan')) t.art = other('art', P.ART);
      if (bad('footer') && t.art) t.art = choose(ART.filter(name => P.KITS[name].footer !== P.KITS[t.art].footer), value => scoreOf(scores, `art:${value}`), random);
      if (bad('opening')) t.hero = choose(ART.filter(name => name !== t.hero), value => scoreOf(scores, `hero:${value}`), random);
      if (bad('sections')) wear(SECTIONS.filter(() => random() < 0.8));
      else if (bad('titles')) wear(SECTIONS.filter(key => t.skins[key]).filter((_, i) => i % 2 === 0)); // a section's title is a part of its design
      if (bad('back') && isArt(t.hero) && !bad('opening')) t.hero = choose(ART.filter(name => P.KITS[name].scene !== P.KITS[t.hero].scene), value => scoreOf(scores, `hero:${value}`), random);
    } else if (bad('plan')) t.plan = other('plan', P.PLANS);
    if (bad('opening') && !t.art && !isArt(t.hero)) { if (random() < 0.5) Object.assign(t, { hero: 'drawn', drawing: D.invent(random) }); else t.hero = other('hero', HEROES); }
    if (bad('titles')) t.titles = other('titles', P.TITLES);
    if (bad('back')) { if (t.scene !== 'none') t.scene = other('scene', P.SCENES); else Object.assign(t, { motif: other('motif', P.MOTIFS), backdrop: other('backdrop', BACKDROPS) }); }
    if (bad('colors')) { const hue = choose(Object.keys(COLORS).filter(key => COLORS[key][0] !== t.colors.main), () => 0, random); Object.assign(t, { colors: named(COLORS[hue]), ground: other('ground', GROUNDS) }); }
    if (bad('fonts')) { t.font = other('font', P.FONTS); t.namesFont = t.font; }
    if (bad('sections') && !t.art) { for (const key of SECTIONS) if (random() < 0.7) t.layouts[key] = choose(Object.keys(P.layoutsOf(key)).filter(k => k !== t.layouts[key]), value => scoreOf(scores, `${key}:${value}`), random) || t.layouts[key]; t.fills = {}; t.tiles = {}; }
    if (bad('footer') && !t.art) t.footer = other('footer', P.FOOTERS);
    // An opening that doesn't fit the structure would change the structure, which wasn't asked for, or the other way around.
    if (t.plan === 'halves' && P.planOf('halves', t.hero) !== 'halves') { if (bad('plan')) t.plan = 'sides'; else Object.assign(t, { hero: template.hero === 'arch' ? 'ring' : 'arch' }); }
    return cleanTemplate(t);
  }

  // A template on one of the made-up events, in the shape js/event-render.js draws. With another event it also gets that event's colors.
  function sample(template, key = 'club', ownColors = true) {
    const event = Object.hasOwn(EVENTS, key) ? EVENTS[key] : EVENTS.club, { label, colors, artists, ...rest } = event;
    const design = P.starter({ flyer: {}, font: template.font, namesFont: template.namesFont, colors: ownColors ? template.colors : named(COLORS[colors]), palette: P.arrange(ownColors ? template.colors : named(COLORS[colors]), template.ground) }, { kit: template });
    design.sections.forEach(s => { s.sample = false; });
    return { slug: 'sample', published: true, producerName: 'סטודיו לדוגמה', logoUrl: null, flyerUrl: null, images: {}, design, artists,
      event: { date: '2027-06-17', endDate: '', minAge: 18, contactPhone: '', extraTitle: '', extraText: '', rules: P.RULES, over: false, description: P.blurb(rest.title), ...rest },
      rounds: [{ id: 'a', name: 'מוקדמת', priceCents: 9000, feeCents: 450, state: 'soldout' }, { id: 'b', name: 'סבב שני', priceCents: 12000, feeCents: 600, state: 'open' }, { id: 'c', name: 'בכניסה', priceCents: 15000, feeCents: 750, state: 'open' }] };
  }
  // The library's template that suits the keywords best, with how many of them it answers to. New templates are there for producers to choose,
  // but only those that were rated highly are chosen for them.
  function fromWords(templates, words) {
    const said = (words || []).map(word => word.toLowerCase());
    return (templates || []).filter(t => t.rating >= 4).map(t => { const own = new Set((t.words || '').split(' ')); return { template: t, hits: said.filter(word => own.has(word) || word.split(/\s+/).some(w => own.has(w))).length }; }).sort((a, b) => b.hits - a.hits || (b.template.rating || 0) - (a.template.rating || 0))[0] || { template: null, hits: 0 };
  }
  return { ART, wornBy, PARTS, SECTIONS, HEROES, GROUNDS, ALIGNS, FILLS, COLORS, STILL, bones, EVENTS, cleanTemplate, traitsOf, choicesOf, learn, scoreOf, taste, opinions, nameOf, distance, isNew, mix, fix, PACES, BACKDROPS, TILED, sample, fromWords };
});
