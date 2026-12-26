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
  const count = shape => shape.reduce((n, v) => n + v, 0);
  function pixels(img, box, widest) {
    const sw = img.naturalWidth * box.width, sh = img.naturalHeight * box.height;
    const w = Math.max(1, Math.round(Math.min(widest, sw))), h = Math.max(1, Math.round(sh * w / sw));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, img.naturalWidth * box.x, img.naturalHeight * box.y, sw, sh, 0, 0, w, h);
    return { w, h, rgb: smooth(ctx.getImageData(0, 0, w, h)) };
  }

  // ---------- Redrawing it ----------
  // A flyer is a small picture. Enlarged, it goes soft, so the page never shows it larger than it is.
  // Instead its artwork is redrawn as flat shapes in its own few colors, like a screen print, which
  // stay sharp at any size.

  // The few colors that a picture is best drawn with, light to dark, and which one each pixel gets.
  function reduce(rgb, inside, amount) {
    const at = [], n = rgb.length / 3, step = Math.max(1, Math.floor(n / 9000));
    for (let p = 0; p < n; p += step) if (!inside || inside[p]) at.push(p);
    if (!at.length) return null;
    const far = (p, c) => (rgb[p * 3] - c[0]) ** 2 * 0.9 + (rgb[p * 3 + 1] - c[1]) ** 2 * 1.3 + (rgb[p * 3 + 2] - c[2]) ** 2 * 0.8;
    const pixel = p => [rgb[p * 3], rgb[p * 3 + 1], rgb[p * 3 + 2]];
    // Start from colors that are far apart, so a small but striking color gets its own shape.
    const centers = [pixel(at[at.length >> 1])];
    const gap = at.map(p => far(p, centers[0]));
    while (centers.length < amount) {
      const order = gap.map((g, i) => [g, i]).sort((a, b) => b[0] - a[0]);
      const next = pixel(at[order[Math.floor(order.length * 0.012)][1]]);
      if (far(at[order[0][1]], pixel(at[order[0][1]])) !== 0 || order[Math.floor(order.length * 0.012)][0] < 60) break;
      centers.push(next);
      at.forEach((p, i) => { gap[i] = Math.min(gap[i], far(p, next)); });
    }
    const nearest = p => { let best = 0, d = Infinity; centers.forEach((c, i) => { const v = far(p, c); if (v < d) { d = v; best = i; } }); return best; };
    for (let round = 0; round < 14; round++) {
      const sums = centers.map(() => [0, 0, 0, 0]);
      for (const p of at) { const t = sums[nearest(p)]; t[0] += rgb[p * 3]; t[1] += rgb[p * 3 + 1]; t[2] += rgb[p * 3 + 2]; t[3]++; }
      sums.forEach((t, i) => { if (t[3]) centers[i] = [t[0] / t[3], t[1] / t[3], t[2] / t[3]]; });
    }
    const light = c => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11;
    centers.sort((a, b) => light(b) - light(a));
    const label = new Uint8Array(n);
    for (let p = 0; p < n; p++) label[p] = nearest(p);
    // Averages are a little gray; a print's inks aren't.
    const inks = centers.map(c => { const l = light(c); return c.map(v => Math.min(255, Math.max(0, l + (v - l) * 1.14))); });
    return { label, inks };
  }

  // The outlines of a shape as one path, on a grid ten times finer than the pixels. The shape is
  // softened first and its edge is taken where it's half covered, which turns stairs into curves.
  function outline(shape, w, h, smallest, loose) {
    const W = w + 2, H = h + 2, soft = new Float32Array(W * H);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = Math.min(w - 1, Math.max(0, x + dx)), yy = Math.min(h - 1, Math.max(0, y + dy));
        sum += shape[yy * w + xx] * (4 >> (Math.abs(dx) + Math.abs(dy)));
      }
      soft[(y + 1) * W + x + 1] = sum / 16;
    }
    // Every crossing of the edge with the grid leads to the next one; T, R, B, L are a cell's sides.
    const next = new Map(), T = 0, R = 1, B = 2, L = 3;
    const turns = [[], [[L, T]], [[T, R]], [[L, R]], [[R, B]], [[L, T], [R, B]], [[T, B]], [[L, B]], [[B, L]], [[B, T]], [[T, R], [B, L]], [[B, R]], [[R, L]], [[R, T]], [[T, L]], []];
    for (let y = 0; y < H - 1; y++) for (let x = 0; x < W - 1; x++) {
      const p = y * W + x;
      const kind = (soft[p] >= 0.5 ? 1 : 0) | (soft[p + 1] >= 0.5 ? 2 : 0) | (soft[p + W + 1] >= 0.5 ? 4 : 0) | (soft[p + W] >= 0.5 ? 8 : 0);
      if (!kind || kind === 15) continue;
      const side = [p * 2, (p + 1) * 2 + 1, (p + W) * 2, p * 2 + 1];
      for (const [from, to] of turns[kind]) next.set(side[from], side[to]);
    }
    const place = id => {
      const p = id >> 1, x = p % W, y = (p - x) / W, q = id & 1 ? p + W : p + 1;
      const t = (0.5 - soft[p]) / (soft[q] - soft[p]);
      const cx = Math.min(w, Math.max(0, (id & 1 ? x : x + t) - 0.5)), cy = Math.min(h, Math.max(0, (id & 1 ? y + t : y) - 0.5));
      return [cx * 10, cy * 10];
    };
    let d = '';
    for (const start of next.keys()) {
      if (next.get(start) === -1) continue;
      const loop = [];
      for (let id = start; next.get(id) !== undefined && next.get(id) !== -1;) { loop.push(place(id)); const to = next.get(id); next.set(id, -1); id = to; }
      let area = 0;
      loop.forEach((a, i) => { const b = loop[(i + 1) % loop.length]; area += a[0] * b[1] - b[0] * a[1]; });
      if (Math.abs(area) / 200 < smallest) continue;
      const points = simplify(loop, loose).map(p => p.map(Math.round));
      if (points.length < 3) continue;
      let [x, y] = points[0];
      d += `M${x} ${y}l`;
      d += points.slice(1).map(([a, b]) => { const part = `${a - x} ${b - y}`; x = a; y = b; return part; }).join(' ').replace(/ -/g, '-');
      d += 'Z';
    }
    return d;
  }
  // Leaves out points that a straight line passes within `loose` of.
  function simplify(points, loose) {
    const keep = new Uint8Array(points.length), todo = [[0, points.length - 1]];
    keep[0] = keep[points.length - 1] = 1;
    while (todo.length) {
      const [a, b] = todo.pop(), [ax, ay] = points[a], dx = points[b][0] - ax, dy = points[b][1] - ay, length = Math.hypot(dx, dy);
      let far = loose, at = 0;
      for (let i = a + 1; i < b; i++) {
        const [x, y] = points[i];
        const off = length ? Math.abs((x - ax) * dy - (y - ay) * dx) / length : Math.hypot(x - ax, y - ay);
        if (off > far) { far = off; at = i; }
      }
      if (at) { keep[at] = 1; todo.push([a, at], [at, b]); }
    }
    return points.filter((_, i) => keep[i]);
  }

  // Layers go on top of each other from light to dark: each holds its own color and everything
  // darker, so no gap can show between two shapes.
  function redraw({ w, h, rgb }, shape, amount) {
    const reduced = reduce(rgb, shape, amount);
    if (!reduced) return null;
    for (let loose = 3.4, smallest = 7; ; loose += 1.6, smallest *= 1.8) {
      const layers = reduced.inks.map((ink, i) => {
        const part = new Uint8Array(w * h);
        for (let p = 0; p < w * h; p++) part[p] = reduced.label[p] >= i && (!shape || shape[p]) ? 1 : 0;
        return [toHex(ink), i === 0 && !shape ? `M0 0l${w * 10} 0 0 ${h * 10}-${w * 10} 0Z` : outline(part, w, h, smallest, loose)];
      }).filter(l => l[1]);
      if (layers.reduce((n, l) => n + l[1].length, 0) < 330000 || smallest > 90) return layers.length ? { w, h, layers } : null;
    }
  }

  // The scenery that stands on the flyer's bottom edge, without the sky behind it. Text written in the
  // sky doesn't touch the ground, so it goes with the sky.
  function sceneShape({ w, h, rgb }) {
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
    if (share < 0.12 || share > 0.8 || topRow > 0.15 || bottomRow < 0.6) return null;
    return spread(ground, w, h, 0); // the outermost pixel always holds some sky
  }

  // One small object. The box is widened a little, and whatever its edge can reach is background.
  function pieceOf(img, box) {
    const pad = 0.08, clamp = v => Math.min(1, Math.max(0, v));
    const x = clamp(box.x - box.width * pad), y = clamp(box.y - box.height * pad);
    const area = { x, y, width: clamp(box.x + box.width * (1 + pad)) - x, height: clamp(box.y + box.height * (1 + pad)) - y };
    const picture = pixels(img, area, 500), { w, h, rgb } = picture;
    if (w < 24 || h < 24) return null;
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
    return redraw(picture, spread(full, w, h, 0), 7);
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

  const pause = () => new Promise(done => setTimeout(done, 0)); // lets the screen show what's going on
  // Makes everything a design draws from the picture itself. Returns the design, with the exact page
  // color and the drawings it has, and the drawings (see cleanPrints in js/event-render.js).
  async function build(source, design, { colors: takeColors = true } = {}) {
    const img = await load(source), prints = {};
    const art = { ...design.art, ratio: img.naturalHeight / img.naturalWidth };
    await pause();
    prints.hero = redraw(pixels(img, { x: 0, y: 0, width: 1, height: art.heroBottom }, 1300), null, 9);
    await pause();
    // Without a box for the main artwork the opening will do, unless the title is written in it:
    // the layouts that use this one add the title themselves.
    const main = art.main || (art.hasTitle ? null : { x: 0.06, y: 0, width: 0.88, height: art.heroBottom });
    if (main) prints.main = redraw(pixels(img, main, 1100), null, 9);
    await pause();
    if (art.sceneTop < 0.97) {
      const picture = pixels(img, { x: 0, y: art.sceneTop, width: 1, height: 1 - art.sceneTop }, 1200);
      const shape = sceneShape(picture);
      if (shape) prints.scene = redraw(picture, shape, 8);
    }
    let n = 0;
    for (const box of art.pieces || []) {
      await pause();
      const piece = pieceOf(img, box);
      if (piece) prints[`piece${n++}`] = piece;
    }
    for (const key of Object.keys(prints)) if (!prints[key]) delete prints[key];
    art.prints = Object.fromEntries(Object.entries(prints).map(([key, p]) => [key, p.w / p.h]));
    const [r, g, b] = [1, 3, 5].map(i => parseInt(design.palette.text.slice(i, i + 2), 16));
    const darkText = r * 0.3 + g * 0.59 + b * 0.11 < 110;
    const palette = darkText || !takeColors ? design.palette : { ...design.palette, bg: ground(img, design.palette.bg) };
    return { design: { ...design, art, palette }, prints };
  }

  // { reading, reason }: reading is null when the flyer wasn't read, and reason says why.
  async function read(prepared) {
    try {
      const res = await fetch('/api/flyer-reader', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ flyerDataUrl: prepared.flyer, swatches: prepared.swatches }) });
      const answer = res.ok ? await res.json() : { reading: null, reason: 'failed' };
      if (answer.reading) {
        // The reader picks what suits the flyer; everything else comes from this event's own arrangement.
        const { design, prints } = await build(prepared.flyer, answer.reading.design);
        const { hero, edge, frame, effect, align } = design;
        answer.reading.design = { ...EventPage.arrange(design, EventPage.seedOf(prepared.flyer.slice(-600))), hero, edge, frame, effect, align };
        answer.reading.prints = prints;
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
  return { prepare, logo, read, build, WHY };
})();
