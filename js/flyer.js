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

  // ---------- Cutting the artwork out ----------
  // Colors evened out where they're nearly the same, with edges left sharp, so that film grain
  // doesn't stop the fill below. Returns three bytes a pixel.
  function smooth({ data, width: w, height: h }) {
    const out = new Uint8Array(w * h * 3), reach = 3;
    const near = Float32Array.from({ length: 766 }, (_, d) => Math.exp(-(d * d) / 5400));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4, r = data[i], g = data[i + 1], b = data[i + 2];
        let sum = 0, sr = 0, sg = 0, sb = 0;
        for (let dy = -reach; dy <= reach; dy++) {
          const yy = y + dy;
          if (yy < 0 || yy >= h) continue;
          for (let dx = -reach; dx <= reach; dx++) {
            const xx = x + dx;
            if (xx < 0 || xx >= w) continue;
            const j = (yy * w + xx) * 4;
            const k = near[Math.abs(data[j] - r) + Math.abs(data[j + 1] - g) + Math.abs(data[j + 2] - b)];
            sum += k; sr += k * data[j]; sg += k * data[j + 1]; sb += k * data[j + 2];
          }
        }
        const o = (y * w + x) * 3;
        out[o] = sr / sum; out[o + 1] = sg / sum; out[o + 2] = sb / sum;
      }
    }
    return out;
  }
  // Everything reached from the seeds. step(from, to) says whether the fill may go on.
  function fill(w, h, seeds, step) {
    const seen = new Uint8Array(w * h), stack = [];
    for (const s of seeds) if (!seen[s]) { seen[s] = 1; stack.push(s); }
    while (stack.length) {
      const p = stack.pop(), x = p % w;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
        if (q >= 0 && q < w * h && !seen[q] && step(p, q)) { seen[q] = 1; stack.push(q); }
      }
    }
    return seen;
  }
  // The separate shapes in a picture of ones and zeros, each as its list of pixels.
  function parts(shape, w, h) {
    const seen = new Uint8Array(w * h), all = [];
    for (let start = 0; start < w * h; start++) {
      if (!shape[start] || seen[start]) continue;
      const pixels = [start];
      seen[start] = 1;
      for (let i = 0; i < pixels.length; i++) {
        const p = pixels[i], x = p % w;
        for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, p - w, p + w]) {
          if (q >= 0 && q < w * h && shape[q] && !seen[q]) { seen[q] = 1; pixels.push(q); }
        }
      }
      all.push(pixels);
    }
    return all;
  }
  const alike = (rgb, tolerance) => (p, q) => Math.abs(rgb[p * 3] - rgb[q * 3]) <= tolerance && Math.abs(rgb[p * 3 + 1] - rgb[q * 3 + 1]) <= tolerance && Math.abs(rgb[p * 3 + 2] - rgb[q * 3 + 2]) <= tolerance;
  const range = (from, to, by = 1) => { const all = []; for (let i = from; i < to; i += by) all.push(i); return all; };
  // Grows (value 1) or shrinks (value 0) the shape by one pixel.
  function spread(shape, w, h, value) {
    const out = shape.slice();
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (shape[p] !== value) continue;
      if (x > 0) out[p - 1] = value;
      if (x < w - 1) out[p + 1] = value;
      if (y > 0) out[p - w] = value;
      if (y < h - 1) out[p + w] = value;
    }
    return out;
  }
  // The shape as a see-through PNG, for CSS mask-image. One pixel is taken off around it, because the
  // outermost one always holds some of the old background, and the edge is softened by less than a pixel.
  function maskOf(shape, w, h) {
    const inner = spread(shape, w, h, 0);
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d'), image = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let sum = 0, n = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const k = 4 >> (Math.abs(dx) + Math.abs(dy));
        const yy = Math.min(h - 1, Math.max(0, y + dy)), xx = Math.min(w - 1, Math.max(0, x + dx));
        sum += k * inner[yy * w + xx]; n += k;
      }
      image.data[(y * w + x) * 4 + 3] = Math.round(255 * sum / n);
    }
    ctx.putImageData(image, 0, 0);
    return canvas.toDataURL('image/png');
  }
  const count = shape => shape.reduce((n, v) => n + v, 0);

  // The scenery that stands on the flyer's bottom edge, without the sky behind it. Text written in the
  // sky doesn't touch the ground, so it goes with the sky.
  function cutScene(img, top) {
    const canvas = draw(img, 1e9, { x: 0, y: top, width: 1, height: 1 - top });
    const w = Math.min(1200, canvas.width), h = Math.round(canvas.height * w / canvas.width);
    const small = document.createElement('canvas');
    small.width = w; small.height = h;
    const ctx = small.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(canvas, 0, 0, w, h);
    const rgb = smooth(ctx.getImageData(0, 0, w, h));
    const above = range(0, w);
    const careful = fill(w, h, above, alike(rgb, 3)), sky = fill(w, h, above, alike(rgb, 7));
    // The bolder fill clears bright spots and haze, but may also run into a sun or a moon. A big shape
    // that only it reached, away from the sides, is such a thing, and stays.
    const extra = sky.map((v, p) => (v && !careful[p] ? 1 : 0));
    for (const part of parts(extra, w, h)) {
      if (part.length > 0.02 * w * h && !part.some(p => p % w < 3 || p % w > w - 4)) for (const p of part) sky[p] = 0;
    }
    let ground = sky.map(v => 1 - v);
    // Thin threads between the ground and things floating in the sky are cut before looking at what's connected.
    const thin = spread(spread(ground, w, h, 0), w, h, 0);
    const standing = fill(w, h, range((h - 1) * w, h * w).filter(p => thin[p]), (_, q) => thin[q]);
    const back = spread(spread(spread(standing, w, h, 1), w, h, 1), w, h, 1);
    ground = ground.map((v, p) => v & back[p]);
    const outside = fill(w, h, above.filter(p => !ground[p]), (_, q) => !ground[q]);
    ground = outside.map(v => 1 - v);
    const share = count(ground) / (w * h), topRow = count(ground.subarray(0, w * 2)) / (w * 2), bottomRow = count(ground.subarray((h - 1) * w)) / w;
    if (share < 0.12 || share > 0.8 || topRow > 0.15 || bottomRow < 0.6) return '';
    return maskOf(ground, w, h);
  }

  // One small object. The box is widened a little, and whatever its edge can reach is background.
  function cutPiece(img, box) {
    const pad = 0.08, clamp = v => Math.min(1, Math.max(0, v));
    const x = clamp(box.x - box.width * pad), y = clamp(box.y - box.height * pad);
    const area = { x, y, width: clamp(box.x + box.width * (1 + pad)) - x, height: clamp(box.y + box.height * (1 + pad)) - y };
    const canvas = draw(img, 420, area), w = canvas.width, h = canvas.height;
    if (w < 24 || h < 24) return null;
    const rgb = smooth(canvas.getContext('2d').getImageData(0, 0, w, h));
    const edge = [...range(0, w), ...range((h - 1) * w, h * w), ...range(0, w * h, w), ...range(w - 1, w * h, w)];
    // Fill only from edge pixels of the usual color there, so an object that touches the edge isn't eaten.
    const usual = [0, 1, 2].map(c => edge.map(p => rgb[p * 3 + c]).sort((a, b) => a - b)[edge.length >> 1]);
    const start = edge.filter(p => Math.hypot(...usual.map((v, c) => v - rgb[p * 3 + c])) < 40);
    if (start.length < edge.length * 0.7) return null; // not on a plain background
    const outside = fill(w, h, start, alike(rgb, 7));
    const solid = outside.map(v => 1 - v), core = spread(solid, w, h, 0);
    const biggest = parts(core, w, h).sort((a, b) => b.length - a.length)[0];
    if (!biggest || biggest.length < 0.08 * w * h || biggest.length > 0.8 * w * h) return null;
    const best = new Uint8Array(w * h);
    for (const p of biggest) best[p] = 1;
    const full = spread(spread(best, w, h, 1), w, h, 1).map((v, p) => v & solid[p]);
    return { ...area, mask: maskOf(full, w, h) };
  }

  // The background's colors along the row where the opening ends. Lettering, halos and lines that
  // cross it are left out: they'd run down the page as streaks.
  function seam(img, at) {
    const w = 240, canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = 1;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    const rows = Math.max(2, Math.round(img.naturalHeight * 0.006)), y = Math.max(0, Math.round(img.naturalHeight * at) - rows);
    ctx.drawImage(img, 0, y, img.naturalWidth, rows, 0, 0, w, 1);
    const { data } = ctx.getImageData(0, 0, w, 1);
    const middle = pixels => [0, 1, 2].map(c => pixels.map(x => data[x * 4 + c]).sort((a, b) => a - b)[pixels.length >> 1]);
    const usual = middle(range(0, w));
    return range(0, 13).map(i => {
      const from = Math.max(0, Math.round(i * w / 12) - 10), to = Math.min(w, Math.round(i * w / 12) + 10);
      const color = middle(range(from, to));
      return toHex(distance(color, usual) > 70 ? usual : usual.map((v, c) => v * 0.7 + color[c] * 0.3));
    });
  }

  // A deep tone for the page that's really in the flyer: the background if it's dark, otherwise the biggest
  // dark area that has some color.
  function ground(img, fallback) {
    const light = ([r, g, b]) => (r * 0.3 + g * 0.59 + b * 0.11) / 255;
    const found = clusters(img);
    if (found.length && light(found[0].color) < 0.14) return toHex(found[0].color); // already dark
    const all = found.reduce((n, f) => n + f.n, 0);
    // Close in hue to the background above all, so the opening runs into the page without a change of color.
    const family = f => f.n * (1.02 - hueGap(f.color, found[0].color)) ** 3;
    const deep = found.filter(f => f.n > all * 0.015 && light(f.color) > 0.08 && light(f.color) < 0.27 && strength(f.color) > 0.25).sort((a, b) => family(b) - family(a))[0];
    if (!deep) return fallback;
    const k = Math.min(1, 0.155 / light(deep.color));
    return toHex(deep.color.map(v => v * k));
  }

  // Fills in everything a 'site' design takes from the picture itself: sharp cuts and exact colors.
  async function build(source, design) {
    const img = await load(source);
    const art = { ...design.art, ratio: img.naturalHeight / img.naturalWidth };
    art.seam = seam(img, art.heroBottom);
    art.scene = art.sceneTop < 0.97 ? cutScene(img, art.sceneTop) : '';
    art.pieces = (art.pieces || []).map(box => cutPiece(img, box)).filter(Boolean).slice(0, 4);
    const darkText = parseInt(design.palette.text.slice(1, 3), 16) * 0.3 + parseInt(design.palette.text.slice(3, 5), 16) * 0.59 + parseInt(design.palette.text.slice(5, 7), 16) * 0.11 < 110;
    const palette = darkText ? design.palette : { ...design.palette, bg: ground(img, design.palette.bg) };
    return { ...design, art, palette };
  }

  // { reading, reason }: reading is null when the flyer wasn't read, and reason says why.
  async function read(prepared) {
    try {
      const res = await fetch('/api/flyer-reader', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ flyerDataUrl: prepared.flyer, swatches: prepared.swatches }) });
      const answer = res.ok ? await res.json() : { reading: null, reason: 'failed' };
      if (answer.reading) answer.reading.design = await build(prepared.flyer, answer.reading.design);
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
  return { prepare, logo, read, build, WHY };
})();
