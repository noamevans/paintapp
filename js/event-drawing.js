// Drawings for the opening of an event's page: a few simple shapes, repeated, turned and set beside each other. They're kept as numbers and
// names, so the template maker (js/event-templates.js) and Claude can invent new ones, and only what's listed here is ever drawn. Colors are
// parts of the page (accent, second, text, bg), so a drawing always wears the page's own colors. No DOM, no network.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EventDrawing = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const PLACES = { side: 'בצד השם', top: 'מעל השם', behind: 'מאחורי השם' };
  const ROLES = ['accent', 'second', 'text', 'bg'];
  const REPEATS = { one: 'פעם אחת', nest: 'זה בתוך זה', ring: 'במעגל', fan: 'מניפה', row: 'שורה', grid: 'לוח' };
  const MOVES = { still: 'עומד', spin: 'מסתובב', pulse: 'נושם', drift: 'צף', sway: 'מתנדנד' };
  const n = value => Number(value.toFixed(2)), at = (angle, r) => `${n(Math.sin(angle) * r)} ${n(-Math.cos(angle) * r)}`;
  const loop = (points, count = points) => Array.from({ length: count }, (_, i) => i / points * Math.PI * 2);
  const star = (points, inner) => `M${loop(points * 2).map((a, i) => at(a, i % 2 ? inner : 10)).join('L')}Z`;
  // A closed curve through a ring of points that are near and far in turns: petals, clouds and drops of paint.
  const soft = radii => { const p = radii.map((r, i) => [Math.sin(i / radii.length * Math.PI * 2) * r, -Math.cos(i / radii.length * Math.PI * 2) * r]), mid = (a, b) => `${n((a[0] + b[0]) / 2)} ${n((a[1] + b[1]) / 2)}`; return `M${mid(p.at(-1), p[0])}${p.map((q, i) => `Q${n(q[0])} ${n(q[1])} ${mid(q, p[(i + 1) % p.length])}`).join('')}Z`; };
  // Every shape fits in a circle of 10 around 0,0.
  const KINDS = {
    circle: ['עיגול', 'M0-10A10 10 0 1 1 0 10A10 10 0 1 1 0-10Z'], half: ['חצי עיגול', 'M-10 5A10 10 0 0 1 10 5Z'], square: ['ריבוע', 'M-7.5-7.5H7.5V7.5H-7.5Z'], triangle: ['משולש', 'M0-10L8.7 5H-8.7Z'], diamond: ['מעוין', 'M0-10L6.5 0L0 10L-6.5 0Z'],
    star: ['כוכב', star(8, 4.4)], spark: ['ניצוץ', 'M0-10Q1.2-1.2 10 0Q1.2 1.2 0 10Q-1.2 1.2-10 0Q-1.2-1.2 0-10Z'], burst: ['פיצוץ', star(18, 7.4)], flower: ['פרח', soft(loop(16).map((_, i) => (i % 2 ? 4.2 : 12.4)))], cloud: ['כתם', soft([11.5, 7, 9.5, 12.5, 7.5, 10, 11.5, 6.6, 12, 8.5])],
    moon: ['סהר', 'M3.4-9.4A10 10 0 1 0 9.4 3.4A8.2 8.2 0 0 1 3.4-9.4Z'], drop: ['טיפה', 'M0-10C3-5 7-1.5 7 3A7 7 0 0 1-7 3C-7-1.5-3-5 0-10Z'], leaf: ['עלה', 'M0-10C7-5 7 5 0 10C-7 5-7-5 0-10Z'], arch: ['קשת', 'M-6.5 10V-3.5A6.5 6.5 0 0 1 6.5-3.5V10Z'],
    eye: ['עין', 'M-10 0Q0-9.5 10 0Q0 9.5-10 0ZM0-3.4A3.4 3.4 0 1 0 0 3.4A3.4 3.4 0 1 0 0-3.4Z'], bolt: ['ברק', 'M2.5-10L-6 1.5H-.6L-2.5 10L6-2H.8Z'], cross: ['פלוס', 'M-3-10H3V-3H10V3H3V10H-3V3H-10V-3H-3Z'], ray: ['קרן', 'M0 0L-1.7-10H1.7Z'],
    wave: ['גל', `M-10-2.2${Array.from({ length: 5 }, (_, i) => `q1-2.6 2 0t2 0`).join('')}V2.2${Array.from({ length: 5 }, () => 'q-1-2.6-2 0t-2 0').join('')}Z`], bar: ['פס', 'M-10-1.4H10V1.4H-10Z']
  };
  const MAX = 9, COUNT = 24;

  const between = (value, low, high, last) => (typeof value === 'number' && Number.isFinite(value) ? Math.min(high, Math.max(low, Math.round(value))) : last);
  const pick = (options, value, last) => (typeof value === 'string' && Object.hasOwn(options, value) ? value : last), role = (value, last) => (ROLES.includes(value) ? value : last);
  // Whatever was stored or proposed: known names and numbers within bounds. null when nothing can be drawn from it.
  function clean(input) {
    if (!input || typeof input !== 'object' || !Array.isArray(input.shapes)) return null;
    const ground = role(input.ground, 'bg'), shapes = input.shapes.slice(0, MAX).filter(s => s && Object.hasOwn(KINDS, String(s.kind))).map(s => {
      const color = role(s.color, 'accent'), repeat = pick(REPEATS, s.repeat, 'one');
      return { kind: s.kind, x: between(s.x, -60, 60, 0), y: between(s.y, -60, 60, 0), size: between(s.size, 4, 140, 40), turn: between(s.turn, -180, 180, 0), color, other: role(s.other, color), repeat, count: repeat === 'one' ? 1 : between(s.count, 2, repeat === 'grid' ? 6 : COUNT, 6), gap: between(s.gap, 0, 60, 20), line: between(s.line, 0, 6, 0), move: pick(MOVES, s.move, 'still') };
    });
    // The first shape is drawn on the ground, so it can't be of the same color.
    return shapes.length && shapes.some(s => s.color !== ground || s.other !== ground) ? { place: pick(PLACES, input.place, 'side'), ground, shapes } : null;
  }

  // One shape with its repeats. The drawing is 100 by 100 around the middle, and whatever is beyond the edge of its place is cut off.
  function layer(s, paint) {
    const scale = s.size / 20, one = (color, how, thin = 1) => `<path d="${KINDS[s.kind][1]}"${how ? ` transform="${how}"` : ''} ${s.line ? `fill="none" stroke="${paint(color)}" stroke-width="${n(s.line / scale / thin / 2)}"` : `fill="${paint(color)}" fill-rule="evenodd"`}/>`;
    const color = i => (i % 2 ? s.other : s.color), all = Array.from({ length: s.count });
    const body = {
      one: () => one(s.color, ''), nest: () => all.map((_, i) => { const k = n(1 - i / s.count); return one(color(i), `scale(${k})`, k); }).join(''),
      ring: () => all.map((_, i) => one(color(i), `rotate(${n(i * 360 / s.count)}) translate(0 ${n(-(s.gap + s.size / 2) / scale)})`)).join(''),
      fan: () => all.map((_, i) => one(color(i), `rotate(${n(i * 360 / s.count)})`)).join(''), row: () => all.map((_, i) => one(color(i), `translate(${n((i - (s.count - 1) / 2) * (s.size + s.gap) / scale)} 0)`)).join(''),
      grid: () => all.map((_, y) => all.map((__, x) => one(color(x + y), `translate(${n((x - (s.count - 1) / 2) * (s.size + s.gap) / scale)} ${n((y - (s.count - 1) / 2) * (s.size + s.gap) / scale)})`)).join('')).join('')
    }[s.repeat]();
    return `<g transform="translate(${s.x} ${s.y}) rotate(${s.turn}) scale(${n(scale)})"><g class="d-${s.move}">${body}</g></g>`;
  }
  // `colors`: { accent, second, text, bg } as anything SVG takes for a color.
  function svg(drawing, colors) {
    const paint = key => colors[key];
    return `<svg viewBox="-50 -50 100 100" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false"><rect x="-300" y="-300" width="600" height="600" fill="${paint(drawing.ground)}"/>${drawing.shapes.map((s, i) => layer(s, paint)).join('')}</svg>`;
  }

  // ---------- Inventing ----------
  // Each idea is a composition that holds together, and what it's made of changes every time.
  function invent(random = Math.random, like = () => 0) {
    const from = list => list[Math.floor(random() * list.length)], num = (low, high) => Math.round(low + random() * (high - low)), yes = share => random() < share;
    // Shapes that did well come up more, and every shape can come up.
    const shape = list => { const w = list.map(k => Math.exp(like(k) * 3)); let left = random() * w.reduce((a, b) => a + b, 0); return list[w.findIndex(x => (left -= x) <= 0)] || list[0]; };
    const ground = from(['accent', 'second', 'bg', 'text', 'accent', 'second']), others = ROLES.filter(r => r !== ground), [a, b, c] = [...others].sort(() => random() - 0.5);
    const s = (kind, x, y, size, more = {}) => ({ kind, x, y, size, turn: 0, color: a, other: a, repeat: 'one', count: 1, gap: 0, line: 0, move: 'still', ...more });
    const round = ['circle', 'flower', 'burst', 'star', 'cloud'], any = Object.keys(KINDS).filter(k => !['wave', 'bar', 'ray', 'half', 'arch'].includes(k)), x = from([0, 0, -14, 16]), y = from([0, -8, 10]);
    const small = (count = 3) => Array.from({ length: count }, () => s(shape(['spark', 'star', 'circle', 'diamond', 'cross', 'flower']), from([-1, 1]) * num(26, 46), from([-1, 1]) * num(20, 44), num(6, 15), { color: from([b, c]), move: from(['spin', 'pulse', 'drift']) }));
    const ideas = {
      sun: () => [s('ray', x, y, 190, { color: b, other: b, repeat: 'fan', count: num(9, 18), move: 'spin' }), s(shape(round), x, y, num(54, 74), { color: a, other: c, repeat: 'nest', count: num(3, 7), move: yes(0.5) ? 'spin' : 'pulse' })],
      bloom: () => [s(shape(['leaf', 'drop', 'circle', 'arch', 'eye']), x, y, num(26, 38), { color: a, other: b, repeat: 'ring', count: num(7, 12), gap: num(6, 14), move: 'spin' }), s(shape(round), x, y, num(26, 40), { color: c, other: a, repeat: 'nest', count: num(1, 4) + 1, move: 'pulse' }), ...small(2)],
      board: () => { const count = num(3, 5), size = Math.round(100 / count); return [s('square', 0, 0, Math.round(size * 1.34), { color: a, other: b, repeat: 'grid', count, gap: 0 }), s(shape(any), 0, 0, Math.round(size * 0.8), { color: b, other: c, repeat: 'grid', count, gap: Math.round(size * 0.54), move: 'still' })]; },
      orbit: () => [s('circle', x, y, num(92, 130), { color: b, other: b, repeat: 'nest', count: num(4, 7), line: num(1, 2) }), s(shape(['circle', 'flower', 'burst']), x, y, num(26, 40), { color: a, other: c, repeat: 'nest', count: num(2, 4), move: 'pulse' }), s(shape(any), x, y, num(7, 13), { color: c, other: a, repeat: 'ring', count: num(3, 6), gap: num(24, 34), move: 'spin' })],
      sea: () => [s(shape(['circle', 'moon', 'half', 'burst']), from([-18, 0, 20]), num(-22, -12), num(34, 52), { color: a, other: c, repeat: 'nest', count: num(1, 4) + 1, move: 'drift' }), ...[14, 26, 38, 50].map((top, i) => s('wave', 0, top, 128, { color: [b, c][i % 2], move: 'sway' }))],
      gates: () => [s('arch', 0, num(4, 12), num(104, 128), { color: a, other: b, repeat: 'nest', count: num(4, 7) }), s(shape(['eye', 'star', 'circle', 'flower', 'moon']), 0, num(12, 20), num(14, 22), { color: c, move: 'pulse' }), ...small(2)],
      watch: () => [s('ray', 0, 0, 170, { color: b, other: b, repeat: 'fan', count: num(14, 24), move: 'spin' }), s('eye', 0, 0, num(84, 100), { color: a }), s(shape(['circle', 'star', 'flower', 'burst']), 0, 0, num(16, 24), { color: c, other: b, repeat: 'nest', count: 2, move: 'spin' })],
      party: () => Array.from({ length: num(5, 7) }, (_, i) => s(shape(any), [-28, 26, -4, 32, -34, 6, -12][i], [-26, -30, 2, 14, 22, 36, -44][i] + num(-4, 4), num(24, 46), { turn: num(-40, 40), color: others[i % 3], other: others[(i + 1) % 3], ...(yes(0.35) ? { repeat: 'nest', count: num(2, 4) } : {}), ...(yes(0.2) ? { line: num(2, 3) } : {}), move: from(['spin', 'drift', 'sway', 'pulse']) })),
      rows: () => { const kind = shape(any), k = num(4, 5), step = 100 / k; return Array.from({ length: k }, (_, i) => s(i % 2 ? shape(any) : kind, 0, Math.round(-50 + step * (i + 0.5)), Math.round(step * 0.86), { color: others[i % 3], other: others[(i + 1) % 3], repeat: 'row', count: 9, gap: Math.round(step * 0.16), move: 'sway' })); }
    };
    const idea = from(Object.keys(ideas));
    return clean({ place: from(['sea', 'rows', 'board', 'party'].includes(idea) ? ['side', 'top', 'behind'] : ['side', 'side', 'behind']) /* above the name it's wide and low, and one round shape would be cut */, ground, shapes: ideas[idea]() });
  }
  const FIRST = clean({ place: 'side', ground: 'accent', shapes: [{ kind: 'ray', size: 140, color: 'second', repeat: 'fan', count: 12, move: 'spin' }, { kind: 'flower', size: 62, color: 'bg', other: 'text', repeat: 'nest', count: 4, move: 'pulse' }] });
  // What it's made of, biggest first: what's learned from it and what makes two drawings different.
  const kindsOf = drawing => [...new Set([...(drawing?.shapes || [])].sort((p, q) => q.size - p.size).map(s => s.kind))].slice(0, 3);
  return { PLACES, ROLES, REPEATS, MOVES, KINDS: Object.fromEntries(Object.entries(KINDS).map(([key, [label]]) => [key, label])), MAX, clean, svg, invent, FIRST, kindsOf };
});
