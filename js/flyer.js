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
    const score = f => strength(f.color) * (Math.max(...f.color) / 255) * f.n ** 0.25 * (0.3 + hueGap(f.color, bg));
    const vivid = found.slice(1).filter(f => distance(f.color, bg) > 80).sort((a, b) => score(b) - score(a)).map(f => f.color);
    return { bg, vivid };
  }
  function colors(img) {
    const r = ranked(img);
    return r ? [r.bg, ...r.vivid].slice(0, 6).map(toHex) : [];
  }
  // The first color, its hue moved up to 60 degrees towards the second's.
  function turn(color, towards) {
    const from = hue(color), gap = ((hue(towards) - from + 540) % 360) - 180, h = from + Math.max(-60, Math.min(60, gap));
    const max = Math.max(...color), min = Math.min(...color);
    return [5, 3, 1].map(n => { const k = (n + h / 60) % 6; return max - (max - min) * Math.max(0, Math.min(1, k, 4 - k)); });
  }
  // Backgrounds that belong with this flyer, best first. Each is a whole set of colors for the page.
  function looks(img) {
    const found = clusters(img);
    if (!found.length) return [];
    const light = ([r, g, b]) => (r * 0.3 + g * 0.59 + b * 0.11) / 255;
    const at = (color, target) => { // the same color, at another lightness
      const now = light(color) || 0.001;
      return toHex(now > target ? color.map(v => v * target / now) : color.map(v => v + (255 - v) * (target - now) / (1 - now)));
    };
    const main = found[0].color, r = ranked(img);
    const second = r.vivid.find(c => hueGap(c, main) > 0.12) || r.vivid[0] || main;
    const accent = toHex(r.vivid[0] || (light(main) > 0.5 ? [17, 17, 17] : [255, 255, 255]));
    // Colorful but not the usual background: a page in one of its neighbours' deep shades.
    const deep = strength(main) > 0.12 ? main : second;
    // Two colors from opposite sides of the wheel turn gray halfway, so the second one is only a step away.
    const turned = turn(deep, second);
    const calm = c => { const k = Math.min(1, 96 / Math.max(...c)); return c.map(v => v * k); };
    const dark = { text: '#ffffff', accent }, pale = { text: '#15151a', accent };
    const list = [
      { ...dark, background: 'solid', bg: at(main, Math.min(light(main), 0.15)) },
      { ...dark, background: 'down', bg: at(deep, 0.18), bg2: at(deep, 0.06) },
      { ...dark, background: 'diagonal', bg: at(deep, 0.14), bg2: toHex(calm(turned)) },
      { ...dark, background: 'center', bg: at(deep, 0.07), bg2: at(deep, 0.2) },
      { ...pale, background: 'solid', bg: at(main, Math.max(light(main), 0.93)) },
      { ...pale, background: 'down', bg: at(deep, 0.95), bg2: at(turned, 0.86) }
    ];
    // A light flyer gets the light ones first.
    const ordered = light(main) > 0.55 ? [...list.slice(4), ...list.slice(0, 4)] : list;
    return ordered.map(look => ({ bg2: look.bg, ...look })).filter((look, i, all) => all.findIndex(o => o.background === look.background && o.bg === look.bg && o.bg2 === look.bg2) === i);
  }
  const looksOf = async source => looks(await load(source));
  // A look as part of a design. Accents move to what can be read, which the page does by itself.
  const wear = (design, { background, ...palette }) => ({ ...design, background, palette: { ...design.palette, ...palette } });

  // { reading, reason }: reading is null when the flyer wasn't read, and reason says why.
  async function read(prepared) {
    try {
      const res = await fetch('/api/flyer-reader', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ flyerDataUrl: prepared.flyer, swatches: prepared.swatches }) });
      const answer = res.ok ? await res.json() : { reading: null, reason: 'failed' };
      if (answer.reading) {
        const { design } = answer.reading;
        const [first] = prepared.looks;
        // The background is measured, not guessed; the reader's strongest color is the accent.
        answer.reading.design = { ...(first ? wear(design, { ...first, accent: design.palette.accent }) : design), flyer: { ...design.flyer, ratio: prepared.ratio } };
      }
      return answer;
    } catch {
      return { reading: null, reason: 'failed' };
    }
  }
  const WHY = {
    off: 'קריאת פליירים עדיין לא מחוברת, ולכן לקחנו מהפלייר רק את הצבעים. מלאו את הפרטים.',
    limit: 'קראנו היום את מספר הפליירים המרבי לעסק. לקחנו מהפלייר את הצבעים, מלאו את הפרטים.',
    failed: 'לא הצלחנו לקרוא את הפלייר. לקחנו ממנו את הצבעים, מלאו את הפרטים.'
  };
  return { prepare, logo, photo, read, looksOf, wear, WHY };
})();
