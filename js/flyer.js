// What the browser does with a flyer or a logo before it's sent: makes it small enough, takes the
// main colors out of it, and asks the server to read it. Used when creating an event
// (js/event-wizard.js) and in the page editor (js/event-editor.js).
const Flyer = (() => {
  async function load(source) {
    const url = typeof source === 'string' ? source : URL.createObjectURL(source);
    try {
      const img = new Image();
      img.src = url;
      await img.decode();
      return img;
    } finally {
      if (url !== source) URL.revokeObjectURL(url);
    }
  }
  function draw(img, maxSide, box = { x: 0, y: 0, width: 1, height: 1 }) {
    const w = img.naturalWidth * box.width, h = img.naturalHeight * box.height;
    const scale = Math.min(1, maxSide / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * scale));
    canvas.height = Math.max(1, Math.round(h * scale));
    canvas.getContext('2d', { willReadFrequently: true }).drawImage(img, img.naturalWidth * box.x, img.naturalHeight * box.y, w, h, 0, 0, canvas.width, canvas.height);
    return canvas;
  }
  const jpeg = (img, maxSide, quality) => draw(img, maxSide).toDataURL('image/jpeg', quality);

  // The flyer itself, and a smaller one for the event's card and for link previews in chats.
  async function prepare(file) {
    const img = await load(file);
    let flyer = jpeg(img, 2000, 0.84);
    if (flyer.length > 1.9e6) flyer = jpeg(img, 1500, 0.72);
    return { flyer, cover: jpeg(img, 1000, 0.72), swatches: colors(img), looks: looks(img), ratio: img.naturalHeight / img.naturalWidth };
  }

  // Logos keep their see-through background.
  async function logo(source, box) {
    const canvas = draw(await load(source), 600, box);
    const png = canvas.toDataURL('image/png');
    return png.length < 800e3 ? png : canvas.toDataURL('image/webp', 0.85);
  }

  // An artist's picture for the line-up, small because a page can hold dozens; or a section's, larger.
  const photo = async (file, side = 480) => jpeg(await load(file), side, 0.8);

  const toHex = c => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
  const distance = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const strength = ([r, g, b]) => { const max = Math.max(r, g, b); return max ? (max - Math.min(r, g, b)) / max * (max / 255) ** 0.5 : 0; };

  function hue([r, g, b]) {
    const max = Math.max(r, g, b), span = max - Math.min(r, g, b);
    if (!span) return 0;
    return ((max === r ? (g - b) / span : max === g ? (b - r) / span + 2 : (r - g) / span + 4) * 60 + 360) % 360;
  }
  const hueGap = (a, b) => { const gap = Math.abs(hue(a) - hue(b)); return Math.min(gap, 360 - gap) / 180; };

  // Pixels that look alike are counted together; what's left is the few colors the eye would name.
  function clusters(img) {
    const { data } = draw(img, 96).getContext('2d').getImageData(0, 0, 96, 96);
    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 200) continue;
      const key = (data[i] >> 4) << 8 | (data[i + 1] >> 4) << 4 | data[i + 2] >> 4;
      const b = buckets.get(key) || { n: 0, sum: [0, 0, 0] };
      b.n++;
      for (let c = 0; c < 3; c++) b.sum[c] += data[i + c];
      buckets.set(key, b);
    }
    const found = [];
    for (const b of [...buckets.values()].sort((x, y) => y.n - x.n)) {
      const color = b.sum.map(v => v / b.n);
      const near = found.find(f => distance(f.color, color) < 46);
      if (near) near.n += b.n; else found.push({ color, n: b.n });
    }
    return found.sort((a, b) => b.n - a.n);
  }
  function ranked(img) {
    const found = clusters(img);
    if (!found.length) return null;
    const bg = found[0].color;
    // The accent is what jumps out: strong, bright and of another hue than the background.
    const score = f => strength(f.color) ** 1.5 * (Math.max(...f.color) / 255) ** 2 * f.n ** 0.2 * (0.3 + hueGap(f.color, bg));
    const vivid = found.slice(1).filter(f => distance(f.color, bg) > 80).sort((a, b) => score(b) - score(a)).map(f => f.color);
    return { bg, vivid };
  }
  function colors(img) {
    const r = ranked(img);
    if (!r) return [];
    const { light, dark } = colorsIn(img);
    return [...new Set([...[r.bg, ...r.vivid].slice(0, 6).map(toHex), light, dark])];
  }
  // The colors the flyer is made of, as they are in it.
  function colorsIn(img) {
    const found = clusters(img), r = ranked(img);
    if (!r) return null;
    const light = ([r, g, b]) => (r * 0.3 + g * 0.59 + b * 0.11) / 255, all = found.reduce((sum, f) => sum + f.n, 0);
    const seen = found.filter(f => f.n / all > 0.004).map(f => f.color).sort((a, b) => light(a) - light(b));
    const accent = r.vivid[0] || (light(r.bg) > 0.5 ? seen[0] : seen.at(-1));
    const second = r.vivid.slice(1).find(c => distance(c, accent) > 90) || (light(accent) > light(r.bg) ? seen[0] : seen.at(-1));
    return { main: toHex(r.bg), accent: toHex(accent), second: toHex(second), light: toHex(seen.at(-1)), dark: toHex(seen[0]) };
  }
  // The same colors in every arrangement, each with another of them behind the page. Nothing is mixed, darkened or added.
  function looks(img) {
    const colors = colorsIn(img);
    return colors ? arrangements(colors) : [];
  }
  const arrangements = colors => ['main', 'dark', 'light', 'accent', 'second'].map(ground => ({ background: 'solid', colors, ...EventPage.arrange(colors, ground) })).filter((look, i, list) => list.findIndex(o => o.bg === look.bg) === i);
  // The kit for a flyer that nothing read: the producer's keywords decide, and without them the flyer's background.
  function kitFor(words, colors) {
    const said = EventPage.kitFromWords(words);
    if (said || !colors) return said || 'warehouse';
    const parts = [1, 3, 5].map(i => parseInt(colors.main.slice(i, i + 2), 16)), vivid = strength(parts) > 0.35;
    return EventPage.contrast(colors.main, '#ffffff') < 1.6 ? 'gallery' : vivid ? 'liquid' : 'warehouse';
  }
  // A whole new design: the flyer's colors and lettering, or colors that suit the keywords, on one of the page's kits.
  function design(prepared, reading, { use = 'style', words = [], templates = [] } = {}) {
    const colors = prepared?.looks[0]?.colors || null, style = reading?.style || {}, suits = EventTemplates.fromWords(templates, words);
    // The reader's choice, else the library's template that answers to the most keywords, else a kit.
    const kit = templates.find(t => t.id === style.kit) || (EventPage.KITS[style.kit] && style.kit) || (suits.hits ? suits.template : kitFor(words, colors)), usual = EventPage.kitOf(kit);
    const base = { ...(reading?.design || { font: usual.font, namesFont: usual.namesFont, palette: usual.palette }), keywords: words, colors: colors && reading ? named(colors, prepared.swatches, reading.design.palette) : colors };
    const page = EventPage.starter({ ...base, flyer: { ...EventPage.TEMPLATES.stickyRight.flyer, ratio: prepared?.ratio } }, { kit, align: style.align, rooms: reading?.rooms, stands: reading?.stands, showFlyer: use === 'show' && !!prepared });
    // The flyer itself inside the opening of whichever kit was chosen.
    if (use === 'hero' && prepared) page.hero = 'flyer';
    // The name's own color only if it can still be seen on this background.
    const title = { ...page.styles.title };
    if (title.color && !title.stroke && EventPage.worst(title.color, EventPage.colorsFor(page).on) < 2.6) { delete title.color; page.styles = { ...page.styles, title }; }
    return page;
  }
  // The reader says which of the measured colors are the strong ones. What it names is taken from the measured ones only.
  function named(colors, swatches, { accent, second }) {
    const parts = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
    const near = hex => (hex ? swatches.filter(s => distance(parts(s), parts(colors.main)) > 60).sort((a, b) => distance(parts(a), parts(hex)) - distance(parts(b), parts(hex)))[0] : null);
    const first = near(accent) || colors.accent, next = near(second);
    return { ...colors, accent: first, second: next && next !== first ? next : colors.second !== first ? colors.second : colors.accent };
  }
  const looksOf = async source => looks(await load(source));
  // A look as part of a design. Accents move to what can be read, which the page does by itself.
  const wear = (design, { background, colors, ...palette }) => ({ ...design, background, colors, palette: { ...design.palette, ...palette } });

  // { reading, reason }: reading is null when nothing was read, and reason says why. There may be a flyer, keywords or both.
  async function read(prepared, words = []) {
    try {
      const res = await fetch('/api/flyer-reader', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ flyerDataUrl: prepared?.flyer, swatches: prepared?.swatches, keywords: words }) });
      return res.ok ? await res.json() : { reading: null, reason: 'failed' };
    } catch {
      return { reading: null, reason: 'failed' };
    }
  }
  const WHY = {
    off: 'קריאת פליירים עדיין לא מחוברת, ולכן לקחנו מהפלייר רק את הצבעים. מלאו את הפרטים.',
    limit: 'קראנו היום את מספר הפליירים המרבי לעסק. לקחנו מהפלייר את הצבעים, מלאו את הפרטים.',
    failed: 'לא הצלחנו לקרוא את הפלייר. לקחנו ממנו את הצבעים, מלאו את הפרטים.'
  };
  return { prepare, logo, photo, read, looksOf, wear, design, WHY };
})();
