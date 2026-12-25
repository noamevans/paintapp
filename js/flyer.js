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
    let flyer = jpeg(img, 1700, 0.84);
    if (flyer.length > 2.4e6) flyer = jpeg(img, 1400, 0.7);
    return { flyer, cover: jpeg(img, 1000, 0.72), swatches: colors(img), palette: palette(img), ratio: img.naturalHeight / img.naturalWidth };
  }

  // Logos keep their see-through background.
  async function logo(source, box) {
    const canvas = draw(await load(source), 600, box);
    const png = canvas.toDataURL('image/png');
    return png.length < 800e3 ? png : canvas.toDataURL('image/webp', 0.85);
  }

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
  function palette(img) {
    const r = ranked(img);
    if (!r) return null;
    const light = r.bg[0] * 0.3 + r.bg[1] * 0.59 + r.bg[2] * 0.11 > 140;
    const ink = light ? '#111111' : '#ffffff';
    const accent = r.vivid[0];
    const accent2 = r.vivid.find(c => accent && distance(c, accent) > 90);
    return { bg: toHex(r.bg), text: ink, accent: accent ? toHex(accent) : ink, accent2: toHex(accent2 || accent || r.bg.map(v => 255 - v)) };
  }

  // { reading, reason }: reading is null when the flyer wasn't read, and reason says why.
  async function read(prepared) {
    try {
      const res = await fetch('/api/flyer-reader', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ flyerDataUrl: prepared.flyer, swatches: prepared.swatches }) });
      const answer = res.ok ? await res.json() : { reading: null, reason: 'failed' };
      if (answer.reading) answer.reading.design.art.ratio = prepared.ratio;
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
  return { prepare, logo, read, WHY };
})();
