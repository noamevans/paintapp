// The living background of some event pages: psychedelic patterns and gradients drawn on the graphics card, in the page's own colors.
// It's drawn small and stretched, stops when none of it is in view, and stays still for people who asked for less movement. Where it
// can't be drawn, the page keeps the still gradient that css/event-looks.css puts in its place. The editor also uses it for thumbnails.
(function () {
  const KINDS = ['liquid', 'tunnel', 'lava', 'optical', 'kaleido', 'waves', 'aurora', 'sunset', 'haze'];
  const VERTEX = '#version 300 es\nin vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  // `bands` paints flat stripes of the exact colors, with only a pixel between them; `blend` goes smoothly from one to the next.
  const FRAGMENT = `#version 300 es
precision highp float;
uniform vec2 size, touch;
uniform vec3 tap;
uniform float t;
uniform int kind, count;
uniform vec3 colors[5];
out vec4 paint;
const float PI = 3.14159265;
vec3 color(float i) { return colors[int(mod(i, float(count)))]; }
vec3 bands(float v) {
  float x = v * float(count), i = floor(x), soft = min(fwidth(x) * 1.2, .5);
  return mix(color(i), color(i + 1.), smoothstep(1. - soft, 1., x - i));
}
vec3 blend(float v) { float x = clamp(v, 0., 1.) * float(count - 1), i = min(floor(x), float(count - 2)); return mix(color(i), color(i + 1.), smoothstep(0., 1., x - i)); }
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// A ring that runs out from where somebody tapped: its strength here, and how far it moves what it passes. tap.z is how long ago it was.
float ring(vec2 at) { float d = length(at - tap.xy) - tap.z * 1.5; return tap.z < 0. ? 0. : exp(-d * d * 26.) * smoothstep(2.6, .4, tap.z) * smoothstep(0., .12, tap.z); }
vec2 push(vec2 at) { vec2 d = at - tap.xy; return d / max(length(d), .05) * ring(at) * -.17; }
vec2 swirl(vec2 p, float time) {
  for (float i = 1.; i < 5.; i++) { p.x += .62 / i * sin(i * 1.35 * p.y + time * .55 + i * 1.7); p.y += .62 / i * cos(i * 1.25 * p.x + time * .42 + i * .9); }
  return p;
}
void main() {
  vec2 uv = gl_FragCoord.xy / size, p = (gl_FragCoord.xy * 2. - size) / min(size.x, size.y); p += push(p) + touch * .16;
  float far = length(p), angle = atan(p.y, p.x);
  if (kind == 0) { vec2 q = swirl(p * 1.25, t); paint.rgb = bands(.21 * (q.x + q.y) + .1 * sin(q.x * 2.2) + t * .012); }
  else if (kind == 1) paint.rgb = bands(far * .62 - t * .07 + .055 * sin(angle * 6. + t * .4) + .05 * sin(angle * 3. - far * 3.4 + t * .6));
  else if (kind == 2) {
    float sum = 0.;
    for (float i = 0.; i < 9.; i++) {
      vec2 c = vec2(sin(t * (.13 + i * .021) + i * 2.4) * size.x / min(size.x, size.y) * .95, sin(t * (.17 + i * .017) + i * 1.3) * 1.05);
      sum += (.05 + .035 * fract(i * .37)) / (dot(p - c, p - c) + .012);
    }
    float level = log2(sum + .001) * .85 + .1, soft = min(fwidth(level) * 1.2, .5), i = floor(level);
    vec3 a = level < 0. ? colors[0] : color(1. + mod(i, float(count - 1))), b = i + 1. < 0. ? colors[0] : color(1. + mod(i + 1., float(count - 1)));
    paint.rgb = mix(a, b, smoothstep(1. - soft, 1., level - i));
  }
  else if (kind == 3) {
    vec2 q = p, c = vec2(.55 * sin(t * .23), .4 * cos(t * .19)), d = p - c, e = p + c * 1.5;
    q += d * .75 * exp(-dot(d, d) * 2.2) + e * -.6 * exp(-dot(e, e) * 1.6);
    q.y += .13 * sin(q.x * 2.6 + t * .35);
    float x = q.y * 7. + t * .12, s = abs(fract(x) - .5) * 2., soft = fwidth(x) * 2.;
    paint.rgb = mix(colors[0], colors[1], smoothstep(.5 - soft, .5 + soft, s));
  }
  else if (kind == 4) {
    float part = PI / 6., a = abs(mod(angle + t * .03, part * 2.) - part);
    vec2 q = swirl(vec2(cos(a), sin(a)) * far * 1.9 + vec2(t * .05, 0.), t * .8);
    paint.rgb = bands(.2 * (q.x - q.y) + far * .22 - t * .02);
  }
  else if (kind == 5) {
    float y = uv.y * 1.5 + .13 * sin(p.x * 1.9 + t * .35) + .05 * sin(p.x * 4.1 - t * .5);
    paint.rgb = bands(y * (1. + .35 * uv.y) - t * .025);
  }
  else if (kind == 6) {
    vec2 q = swirl(p * .5, t * .7);
    paint.rgb = blend(.5 + .5 * sin(q.x * 1.25 + q.y * .9 + 1.2)) ;
  }
  else if (kind == 7) {
    paint.rgb = mix(color(3.), colors[0], smoothstep(.0, .85, uv.y));
    vec2 c = p - vec2(0., .12); float r = length(c), slit = smoothstep(.0, fwidth(c.y), abs(fract(c.y * 7.) - .5) - clamp(.12 - c.y * .55, .0, .42));
    float sun = smoothstep(.74, .74 - fwidth(r) * 1.5, r) * (c.y > .2 ? 1. : slit);
    paint.rgb = mix(paint.rgb, mix(color(1.), color(2.), clamp(.5 - c.y * .7, 0., 1.)), sun);
  }
  else {
    vec2 q = swirl(p * .42 + 2., 3.);
    paint.rgb = blend(.5 + .42 * sin(q.x * 1.6) + .3 * cos(q.y * 1.3 + 1.));
    paint.rgb += (hash(gl_FragCoord.xy) - .5) * .09;
  }
  if (kind == 6 || kind == 7) paint.rgb += (hash(gl_FragCoord.xy) - .5) * .02; // so that slow gradients don't show steps
  paint.a = 1.;
}`;
  // Each of these is a small program of its own, so a phone prepares only the one that its page has. `colors[0]` is the page's background.
  const START = FRAGMENT.slice(0, FRAGMENT.indexOf('void main() {')) + `
float grain() { return hash(floor(gl_FragCoord.xy)) - .5; }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p), s = f * f * f * (f * (f * 6. - 15.) + 10.);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), s.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), s.x), s.y);
}
float cloud(vec2 p) { return noise(p) * .57 + noise(p * 2.03 + 7.1) * .29 + noise(p * 4.1 + 3.7) * .14; }
vec3 ramp(float v) { float x = fract(v) * float(count), i = floor(x); return mix(color(i), color(i + 1.), smoothstep(.12, .88, x - i)); }
vec3 climb(float v) { float x = clamp(v, 0., .999) * float(count - 1), i = floor(x); return mix(color(i), color(i + 1.), smoothstep(0., 1., x - i)); }
void main() {
  vec2 uv = gl_FragCoord.xy / size, p = (gl_FragCoord.xy * 2. - size) / min(size.x, size.y), still = p; p += push(p) + touch * .1;
  float far = length(p), angle = atan(p.y, p.x), px = 2. / min(size.x, size.y);
`;
  const MORE = {
    // Glowing height lines, close together on the slopes and far apart on the tops.
    contour: `
      vec2 q = p * .62 + vec2(t * .016, -t * .011);
      float h = noise(q + 3.) + .5 * noise(q * 1.7 + vec2(9., t * .03)) + .12 * sin(q.x * 2.3 + q.y * 1.4), x = h * 25. - t * .12;
      float d = abs(fract(x) - .5), w = fwidth(x), line = 1. - smoothstep(w * .55, w * 1.7, d), glow = exp(-d * 6.5) * .3 * smoothstep(.9, .1, w);
      vec3 ink = mix(color(1.), color(2.), smoothstep(.45, 1.05, h));
      paint.rgb = mix(colors[0], ink, clamp(line + glow, 0., 1.));`,
    // Heat seen through grain: soft fields of color that flow into each other.
    thermal: `
      vec2 q = p * .55, w = vec2(cloud(q + t * .02), cloud(q + vec2(5.2, 1.3) - t * .017));
      float v = cloud(q + 1.9 * w + vec2(1.7, 9.2)) * 1.75 + .1 * sin(t * .05);
      paint.rgb = ramp(v + grain() * .15);`,
    // A net of strands with grainy stones between them.
    cells: `
      vec2 q = p * mat2(.8, .6, -.6, .8) * vec2(2.1, 1.15) + .35 * vec2(sin(p.y * 1.3 + t * .08), cos(p.x * 1.1 - t * .07)), base = floor(q), f = fract(q);
      float a = 9., b = 9.;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
        vec2 g = vec2(x, y), o = vec2(hash(base + g), hash(base + g + 31.7));
        o = .5 + .42 * sin(t * .16 + 6.28 * o);
        float d = length(g + o - f);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      float gap = b - a + grain() * .1, inside = smoothstep(.27, .37, gap), rim = smoothstep(.1, .2, gap) * (1. - inside);
      vec3 net = mix(color(1.), color(2.), smoothstep(.35, .75, cloud(p * .9 + 4.) + grain() * .3)), stone = mix(color(2.), color(3.), step(.0, grain() + .18));
      paint.rgb = mix(mix(net, colors[0], rim), stone, inside);`,
    // Beams that bend and cross, white-hot in the middle.
    laser: `
      float heat = 0.;
      for (float i = 0.; i < 5.; i++) {
        float turn = i * 1.27 + .5 + .16 * sin(t * .11 + i * 2.1);
        vec2 q = p * mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
        float bend = .17 * sin(q.x * 1.1 + i * 1.9 + t * .13) + .55 * sin(i * 2.7 + t * .05), d = abs(q.y - bend), fade = .45 + .55 * smoothstep(1.7, .1, abs(q.x - .7 * sin(i * 3.1 + t * .09)));
        heat += fade * .034 / (d + .026);
      }
      heat = (heat - .16) * (1. + grain() * .3);
      vec3 beam = mix(color(2.), color(1.), smoothstep(.42, .62, heat));
      paint.rgb = mix(mix(colors[0], beam, smoothstep(.05, .48, heat)), color(3.), smoothstep(.95, 1.5, heat));`,
    // A cloth of small dots with rings running through it.
    ripple: `
      float side = p.x * .8 + p.y * .6, r = length(p * vec2(1., .86) + vec2(.1, -.05)), phase = r * 8.5 - t * .5 + 2.1 * smoothstep(-.12, .12, side + .1 * sin(p.y * 6.)), h = sin(phase);
      vec2 cell = gl_FragCoord.xy / 7.5 + normalize(p + .001) * h * 1.7;
      float dot = length(fract(cell) - .5), size2 = mix(.2, .47, smoothstep(-.7, 1., h)), on = 1. - smoothstep(size2 - .1, size2 + .1, dot);
      vec3 ink = mix(color(2.), color(1.), smoothstep(-.2, .95, h));
      paint.rgb = mix(colors[0], ink, on * mix(.6, 1., smoothstep(-.5, .6, h)));`,
    // Stars and arcs from a spray can, with soft edges.
    spray: `
      vec3 paper = mix(colors[0], color(2.), smoothstep(.36, .62, cloud(p * .85 + t * .012) + grain() * .16));
      for (float i = 0.; i < 7.; i++) {
        vec2 c = vec2((fract(i * .618 + .12) * 2. - 1.) * size.x / min(size.x, size.y), (fract(i * .3819 + .3) * 2. - 1.) * size.y / min(size.x, size.y)) + .07 * vec2(sin(t * .14 + i), cos(t * .12 + i * 2.)), d = p - c;
        float r = length(d), a = atan(d.y, d.x) + t * .025 * (mod(i, 2.) * 2. - 1.) + i, reach = .3 + .16 * hash(vec2(i, 3.));
        float arm = abs(mod(a, 1.25664) - .62832), shape = reach * 1.25 / (1. + 4.2 * arm) - r;
        if (mod(i, 3.) == 2.) shape = .07 - abs(r - reach);
        paper = mix(paper, color(1. + mod(i, 3.)), smoothstep(-.07, .09, shape + grain() * .1) * .94);
      }
      paint.rgb = paper;`,
    // A printed sun over water, made of dots.
    horizon: `
      float low = -.12, warm = exp(-length((p - vec2(0., low + .12)) * vec2(.72, 1.25)) * 1.75), y = p.y - low;
      float glint = exp(-abs(p.x + .03 * sin(y * 60. + t * 1.3)) * (7. + y * 3.)) * step(y, 0.) * (.55 + .45 * sin(y * 85. + t * 1.6 + sin(p.x * 14.)));
      float v = y > 0. ? .2 + .85 * warm + .16 * (1. - uv.y) : .4 + .75 * warm * .55 + y * .42 + .1 * sin(y * 55. + p.x * 3. - t * .7) * noise(vec2(p.x * 5., y * 26.)) + .62 * glint;
      vec2 g = fract(gl_FragCoord.xy / 4.6 * mat2(.9, .43, -.43, .9)) - .5;
      paint.rgb = climb(v + (.23 - length(g)) * .2 + grain() * .07);`,
    // Light that leaked onto dark paper through an old scanner.
    leak: `
      float row = floor(uv.y * 90.), tear = (hash(vec2(row, 4.)) - .5) * .09 * step(.62, hash(vec2(row, floor(t * .35)))) * smoothstep(.1, -.7, p.x);
      vec2 q = p + vec2(tear + .06 * sin(p.y * 2.1 + t * .16), .04 * sin(p.x * 2.7 - t * .13));
      float ring = length(q * vec2(.95, .74) - vec2(.24, -.04)) - .74 - .06 * sin(t * .1) + grain() * .06;
      float band = exp(-ring * ring * 19.), inner = exp(-pow(ring + .2, 2.) * 42.), outer = exp(-pow(ring - .25, 2.) * 34.);
      vec3 paper = colors[0] * (1. + grain() * .16);
      paint.rgb = mix(paper, color(2.), inner * .85);
      paint.rgb = mix(paint.rgb, color(3.), outer * .75);
      paint.rgb = mix(paint.rgb, color(1.), smoothstep(.18, .8, band));
      float fold = min(abs(p.y - .42 - .006 * sin(p.x * 40.)), abs(p.y + .56 + .005 * sin(p.x * 33.)));
      paint.rgb = mix(paint.rgb, color(3.), (1. - smoothstep(px * .5, px * 2.4, fold)) * .4 * noise(vec2(p.x * 26., 2.)));`,
    // Flying upwards between the trees: rounded bars and rough cones that run to the middle.
    streaks: `
      paint.rgb = colors[0] * (1. + grain() * .22);
      for (float k = 0.; k < 3.; k++) {
        float n = 11. + k * 9., slot = (angle / (2. * PI) + .5) * n + k * .37, id = floor(slot), side = fract(slot) - .5, rnd = hash(vec2(mod(id, n), k + 5.));
        if (rnd < .3) continue;
        float start = .36 + .75 * hash(vec2(mod(id, n), k + 9.)) + .06 * sin(t * (.2 + rnd * .3) + rnd * 20.), across = side * far * 2. * PI / n, along = far - start;
        bool cone = k < 1.;
        float wide = cone ? .3 * smoothstep(0., 1.3, along) + .035 * (noise(p * 26.) - .4) : .016 + .034 * hash(vec2(id, k + 2.)), d = along > 0. ? abs(across) - wide : length(vec2(across, along)) - (cone ? 0. : wide);
        vec3 ink = cone ? mix(color(2.), colors[0] * .6, step(.6, noise(p * 34.) + grain() * .5) * .75) : color(1. + 2. * step(.72, rnd));
        paint.rgb = mix(paint.rgb, ink * (1. + grain() * .16), 1. - smoothstep(-px, px * 1.5, d));
      }`,
    // A picture that melted: stretched sideways in one place and downwards in the next, with dark outlines.
    melt: `
      float which = smoothstep(.46, .54, noise(p * .8 + 2.)), s = t * .035;
      vec2 a = vec2(p.x * .75, p.y * 4.6 + .7 * sin(p.x * 2.4 + s * 3.)), b = vec2(p.x * 4.2 + .6 * sin(p.y * 2. - s * 2.), p.y * .62);
      float v = cloud(mix(a, b, which) + vec2(s, -s) + 5.) * 2.6, x = v + grain() * .11, i = floor(x * 1.6), f = fract(x * 1.6);
      vec3 one = color(1. + mod(i, float(count - 1))), two = color(1. + mod(i + 1., float(count - 1)));
      paint.rgb = mix(mix(one, two, smoothstep(.1, .6, f)), colors[0], smoothstep(.62, .76, f) * (1. - smoothstep(.9, 1., f)));`,
    // Colored light on hammered foil.
    foil: `
      vec2 q = p * .52 + vec2(t * .02, -t * .014), w = vec2(cloud(q + 1.7), cloud(q + 8.3));
      float a = smoothstep(.4, .62, cloud(q + w * 1.3)), b = smoothstep(.47, .66, cloud(q * 1.1 + w.yx * 1.5 + 4.4));
      vec3 light = mix(colors[0], color(2.), a);
      light = mix(light, color(1.), b);
      vec2 bump = p * 34.;
      float rise = noise(bump) + .5 * noise(bump * 2.1) - noise(bump + vec2(.38, .3)) - .5 * noise(bump * 2.1 + vec2(.6, .5));
      paint.rgb = light + rise * .17 + grain() * .13;`,
    // Flat inks that were torn, or printed a little beside each other.
    torn: `
      vec2 q = p * vec2(.62, 1.25) + vec2(t * .012, 0.), w = vec2(cloud(q + 2.), cloud(q + 6.));
      float v = cloud(q + w * 1.1) * 7.2 + uv.y * 1.6 + (noise(p * 38.) - .5) * .32 * noise(p * 3.) + grain() * .24 * smoothstep(.35, .75, noise(p * 2.2 + 9.));
      paint.rgb = color(floor(v)) * (1. + grain() * .1);`,
    // A mirror ball that turns, with its light around it.
    disco: `
      vec2 c = vec2(.0, .06), d = (p - c) / .84; float r = length(d);
      float beam = pow(noise(p / max(far, .001) * 3.4 + vec2(40. + t * .05, 7. - t * .04)), 3.) * smoothstep(2.4, .7, far) * 1.5;
      paint.rgb = mix(colors[0], color(2.), clamp(beam + grain() * .1, 0., .9));
      if (r < 1.) {
        vec3 n = vec3(d, sqrt(1. - r * r)); float lat = asin(n.y), rows = 13., row = floor(lat * rows), n2 = max(4., floor(cos((row + .5) / rows) * 42.)), lon = (atan(n.x, n.z) + t * .1) / (2. * PI) * n2;
        vec2 cell = vec2(floor(lon), row), f = vec2(fract(lon), fract(lat * rows));
        float spark = hash(cell + 3.), lit = clamp(dot(n, normalize(vec3(-.5, .65, .6))), 0., 1.), v = lit * .75 + (spark - .5) * .55 + .16 * sin(t * .8 + spark * 40.);
        vec3 glass = mix(mix(colors[0], color(2.), smoothstep(-.1, .4, v)), color(1.), smoothstep(.35, .72, v));
        glass = mix(glass, color(3.), smoothstep(.88, 1.02, v));
        float gap = min(min(f.x, 1. - f.x) * 1.1, min(f.y, 1. - f.y));
        paint.rgb = mix(paint.rgb, mix(colors[0], glass, smoothstep(.02, .1, gap)) * (1. + grain() * .16), 1. - smoothstep(1. - px * 2., 1., r));
      }`,
    // Rings of glass inside each other over a net of thin lines.
    orb: `
      vec2 g = vec2(p.x, p.y + 1.25); float net = min(abs(fract(atan(g.x, g.y) * 4.) - .5) * length(g) / 4., abs(fract(length(g * vec2(.8, 1.)) * 2.4) - .5) / 2.4);
      float heat = .1 * (1. - uv.y) + .34 * (1. - smoothstep(px * .6, px * 2.2, net));
      for (float i = 0.; i < 5.; i++) {
        float size2 = .84 - i * .15, sway = .03 * sin(t * .3 + i * .8);
        vec2 d = (p - vec2(sway * i, .16 - i * .135)) * vec2(1., .86 + i * .13); float r = length(d) - size2, side = atan(d.x, d.y) + .5 * sin(t * .13 + i);
        float moon = pow(.5 + .5 * cos(side - (mod(i, 2.) * 2.4)), 1.5);
        heat = mix(heat, heat * .25, 1. - smoothstep(-.02, .0, r));
        heat += moon * (r < 0. ? exp(r * (7. + i * 3.)) : exp(-r * (15. + i * 8.))) * 1.1;
      }
      paint.rgb = climb((heat + grain() * .16) * .68);`,
    // Dye that burst from the middle of a cloth.
    tiedye: `
      vec2 way = p / max(far, .001); float open2 = smoothstep(.02, .9, far);
      float finger = noise(way * 4.6 + 20.) * .62 + noise(way * 11. + far * .7 + 3.) * .3 + noise(way * 21. + far * 2.) * .12, v = far * 1.35 - finger * .95 * open2 - t * .018 + .1 * cloud(p * 2.4 + t * .03);
      float x = v * float(count) * .82 + 8., i = floor(x), f = fract(x);
      paint.rgb = mix(color(i), color(i + 1.), smoothstep(.62, .97, f));
      paint.rgb = mix(paint.rgb, color(i + 1.), .3 * step(.5, fract(f * 4.)) * smoothstep(.1, .5, f));
      paint.rgb = mix(paint.rgb, color(3.), step(.9965, hash(floor(gl_FragCoord.xy / 2.))) * .7);`,
    // Slime on the glass of an old screen.
    slime: `
      float shift = (hash(vec2(floor(uv.y * 120.), floor(t * 3.))) - .5) * .012;
      vec2 q = p * .85 + vec2(shift, 0.), w = vec2(cloud(q + t * .025), cloud(q + 4. - t * .02));
      float one = abs(noise(q * 1.5 + w * 1.6) - .5), two = abs(noise(q * 1.25 + w.yx * 1.8 + 11.) - .5);
      float a = smoothstep(.13, .045, one), b = smoothstep(.12, .05, two);
      vec3 goo = mix(colors[0], color(1.) * (.62 + .38 * smoothstep(.1, .0, one)), a);
      goo = mix(goo, mix(color(2.), color(3.), .35 * smoothstep(.04, .0, two)), b * (1. - a * .55));
      goo = mix(goo, color(2.), smoothstep(.055, .0, abs(a - .5) - .1) * .28 * (1. - b));
      vec2 dots = gl_FragCoord.xy;
      paint.rgb = goo * (.8 + .2 * sin(dots.y * 2.1)) * (.92 + .08 * sin(dots.x * 2.1)) * 1.12 + grain() * .05;`,
    // A forest at a strange hour, taped over many times.
    forest: `
      float line = floor(gl_FragCoord.y / 2.), low = smoothstep(.2, .0, uv.y), slip = (hash(vec2(line, floor(t * 5.))) - .5) * (.012 + low * .16);
      vec2 q = vec2(p.x + slip, p.y);
      vec3 sky = mix(color(1.), color(2.), smoothstep(.95, .1, uv.y + .16 * noise(q * 1.5 + t * .04) + grain() * .2));
      sky = mix(sky, color(3.), .75 * smoothstep(.34, .3, length(q - vec2(.42, .52)) + grain() * .03));
      for (float k = 0.; k < 3.; k++) {
        float wide = .17 + k * .1, id = floor(q.x / wide + k * .37), x = (fract(q.x / wide + k * .37) - .5) * wide, rnd = hash(vec2(id, k + 3.)), top = -.34 + k * -.16 + (.3 + .85 * rnd) * (1. - k * .12), down = top - q.y;
        float step2 = fract(down * 9. + rnd), branch = down * .17 * (.55 + .75 * step2) + .012 * (noise(q * 40.) - .5), tree = down > 0. ? 1. - smoothstep(branch - px, branch + px * 2., abs(x + .01 * sin(q.y * 9. + rnd * 9.))) : 0.;
        sky = mix(sky, mix(colors[0], color(2.), .42 - k * .2), tree);
      }
      sky = mix(sky, colors[0], smoothstep(-.6, -.72, q.y + .05 * noise(q * 6.)));
      paint.rgb = sky * (.84 + .16 * sin(gl_FragCoord.y * 1.9)) * 1.08 + low * step(.86, hash(vec2(line, floor(t * 6. + gl_FragCoord.x / 90.)))) * color(3.) * .5 + grain() * .09;`,
    // Two signs that share a field. Each cell holds one of them and is taken over from its middle, and a tap sends a wave of changes out.
    signs: `
      float cell = max(size.x, size.y) / 36.; vec2 g = gl_FragCoord.xy / cell, id = floor(g), f = fract(g) - .5, q = id * vec2(.085, .1);
      vec2 mid = ((id + .5) * cell * 2. - size) / min(size.x, size.y);
      float v = cloud(q + vec2(t * .07, t * .03)) + .1 * noise(id * .7 + t * .35) + ring(mid) * .34 * (hash(id) > .5 ? 1. : -1.), edge = max(abs(f.x), abs(f.y)), aa = 1. / cell;
      float on = smoothstep(-.035, .035, v - .54), third = step(.67, v), box = 1. - smoothstep(-aa, aa, edge - on * .52);
      vec3 full = mix(color(1.), color(2.), third);
      float cross2 = (1. - smoothstep(-aa, aa, abs(abs(f.x) - abs(f.y)) * .707 - .045)) * (1. - smoothstep(-aa, aa, edge - .2)), round2 = 1. - smoothstep(-aa, aa, abs(length(f) - .17) - .05);
      paint.rgb = mix(mix(colors[0], color(1.), cross2 * .85), mix(full, colors[0], round2 * step(.6, on)), box);`,
    // Folds of light on a dark cloth: sharp on one side, fading on the other, and hottest at the edge.
    silk: `
      vec2 q = p * mat2(.77, .64, -.64, .77), s = q * vec2(.62, .2), w = vec2(cloud(s + t * .016), cloud(s * 1.2 + 6. - t * .013));
      float x = q.x * .95 + w.x * 3.6 + .5 * sin(q.y * .8 + w.y * 3.4 + t * .08), fold = fract(x * .66 + t * .012);
      float lit = pow(smoothstep(.0, .84, fold) * smoothstep(1., .87, fold), 2.1) * smoothstep(.3, .62, cloud(q * vec2(.7, .34) + w.yx * 1.1 + 3.));
      vec2 dots = sin(gl_FragCoord.xy * 1.15);
      paint.rgb = climb(lit * 1.12) * (.95 + .05 * dots.x * dots.y) + grain() * .05;`,
    // Blots on grey, printed paper that only have color around their edges.
    rims: `
      vec2 q = p * .5 + vec2(t * .012, -t * .01), w = vec2(cloud(q * 1.1 + 2.), cloud(q * 1.1 + 7.3));
      float v = noise(q * 1.7 + w * 2.3) * .8 + .2 * noise(q * 3.1 + 5.), d = (v - .5) * 7.5 + grain() * .3;
      vec3 paper = mix(colors[0], color(3.), .06 + .42 * smoothstep(.25, .8, cloud(p * .7 + 9. + t * .01)));
      vec3 c = mix(paper, color(2.), smoothstep(-1.05, -.35, d));
      c = mix(c, color(1.), smoothstep(-.3, .12, d));
      c = mix(c, mix(color(1.), color(3.), .55), smoothstep(.2, .62, d));
      paint.rgb = mix(c, mix(paper, color(3.), .35), smoothstep(.8, 1.7, d)) + grain() * .13;`,
    // Rough asphalt under a low light: grit, pits and cracks. In the page's darkest color and its lightest.
    asphalt: `
      vec2 q = p * 1.15 + vec2(3.1, 1.7); float lit = smoothstep(1.7, -1.5, p.x + p.y * .35 + .5 * cloud(p * .6)), rough = 0., a = .5;
      vec2 r = q * 7.; for (int i = 0; i < 5; i++) { rough += a * abs(noise(r) * 2. - 1.); r = r * 2.07 + 9.3; a *= .56; }
      vec2 r2 = (q + vec2(.012, .012)) * 7.; float other = 0.; a = .5; for (int i = 0; i < 5; i++) { other += a * abs(noise(r2) * 2. - 1.); r2 = r2 * 2.07 + 9.3; a *= .56; }
      float relief = (rough - other) * 2.6, pits = smoothstep(.36, .2, cloud(q * 3.4 + 5.)), v = .2 + .32 * lit + relief * (.5 + lit) + .5 * grain();
      vec3 dark = dot(colors[0], vec3(.3, .59, .11)) < dot(color(3.), vec3(.3, .59, .11)) ? colors[0] : color(3.); dark = mix(dark, vec3(0.02), .75);
      paint.rgb = mix(dark, vec3(.86, .85, .83), clamp(v * (1. - .8 * pits), 0., 1.) * .8);`,
    // Color that was sprayed softly on grainy printing paper. Pale enough to be written on.
    wash: `
      vec2 q = p * .42 + vec2(0., t * .012); float one = smoothstep(.46, .72, cloud(q + vec2(1.4, 3.))), two = smoothstep(.5, .74, cloud(q * 1.1 + vec2(6.2, .4)));
      vec3 c = mix(colors[0], color(1.), one * .42); c = mix(c, color(2.), two * .38);
      paint.rgb = c + grain() * .17;`,
    // One strong light from the side, with a soft body standing in it.
    flare: `
      float side = smoothstep(-1.5, 1.5, p.x * -1. + .25 * p.y), breath = .5 + .5 * sin(t * .11);
      vec2 b = p - vec2(.1 + .05 * sin(t * .07), -.25); b.x += .13 * sin(b.y * 2.1 + t * .09);
      float body = smoothstep(1.02, .2, length(b * vec2(1.25, .74))), rim = exp(-7. * abs(length(b * vec2(1.25, .74)) - .62)), hair = noise(vec2(atan(b.y, b.x) * 9., length(b) * 2.2 - t * .05));
      vec3 c = mix(colors[0], color(1.), .16 + .84 * smoothstep(.1, .95, side + .25 * cloud(p * .8 + t * .02)));
      c = mix(c, mix(colors[0], color(1.), .1), body * .92);
      c += (mix(color(1.), color(3.), .62) - c) * rim * (.25 + .6 * hair) * smoothstep(-.7, .7, p.x * -1. + p.y * .8 + .2);
      // White letters stand on this one, so the light of a pale color is dimmer.
      c *= min(1., .3 / max(dot(color(1.), vec3(.3, .59, .11)), .01));
      paint.rgb = c * (1. - .35 * smoothstep(.6, 1.9, length(p * vec2(.6, .9)))) + grain() * .1;`,
    // A large soft lens of color, seen through ribbed glass: bright in its body, with dark rims on both sides.
    lens: `
      vec2 q = p; q.x += .06 * sin(p.y * 1.7 + t * .13); float sway = .1 * sin(t * .08), rib = sin((q.x - sway) * 5.2 + .7 * cloud(p * .7 + t * .02));
      float body = smoothstep(1.15, .0, length((q - vec2(sway, .32)) * vec2(1.05, .74))), rims = smoothstep(.55, .95, abs(q.x - sway) * 1.05 + .16 * rib) * smoothstep(1.75, .9, abs(q.x - sway));
      vec3 c = mix(colors[0], color(1.), smoothstep(.12, .62, body + .05 * rib)); c = mix(c, color(2.), rims * smoothstep(-1.1, .7, p.y) * .72);
      c = mix(c, colors[0], smoothstep(.35, 1., .5 + .5 * sin((q.x - sway) * 9. + p.y * 1.4)) * smoothstep(.75, .3, body) * .5);
      paint.rgb = mix(c, colors[0], smoothstep(.1, -.95, p.y)) + grain() * .045;`,
    // A glowing ball half out of the frame, hottest in its middle, in a dark room.
    halo: `
      vec2 c1 = vec2(-1.15 + .08 * sin(t * .09), .28 + .06 * cos(t * .07)); float d = length((p - c1) * vec2(1., .92)), edge = smoothstep(1.12, .32, d);
      vec3 c = mix(colors[0], color(1.), pow(edge, 1.35)); c = mix(c, color(2.), pow(smoothstep(.74, .0, length(p - c1 - vec2(-.2, -.22))), 1.5) * .95);
      float low = smoothstep(.9, .0, length((p - vec2(1.5, -1.25)) * vec2(.8, 1.2))); c = mix(c, color(1.), low * .4);
      paint.rgb = c + grain() * .085;`,
    // Soft-edged spots of all the colors, like light through leaves. Letters stand straight on it, so it stays pale on a light page and deep on a dark one.
    blots: `
      vec2 q = p * .92 + vec2(t * .012, -t * .008); q += .4 * (vec2(noise(q * 1.4 + 3.), noise(q * 1.4 + 8.)) - .5); const vec3 W = vec3(.3, .59, .11);
      float pale = step(.4, dot(colors[0], W)); vec3 c = colors[0];
      for (int i = 0; i < 6; i++) { float k = float(i), n = noise(q * (1.45 + .22 * k) + vec2(k * 7.3 + 1.1, k * 3.7 + t * .014)); c = mix(c, color(i == 0 || i == 3 ? 1. : i == 1 || i == 4 ? 2. : i == 2 ? 3. : 0.), smoothstep(.54, .64, n) * .94); }
      float l = dot(c, W); c = pale > .5 ? mix(vec3(1.), c, l < .62 ? .38 / (1. - l) : 1.) : c * min(1., .2 / max(l, .01));
      paint.rgb = c + grain() * .07;`,
    // Twisted cables at different depths in the dark, some of them out of focus, with colored light on one side.
    threads: `
      const vec3 W = vec3(.3, .59, .11); float day = step(.4, dot(colors[0], W)); vec3 c = colors[0] * mix(.6, 1., day), pale = dot(color(3.), W) > .3 ? color(3.) : vec3(.9); pale = mix(pale, colors[0] * .55, day);
      for (int i = 0; i < 9; i++) {
        float k = float(i), a = (i % 3 == 0 ? -.62 : i % 3 == 1 ? .12 : -.06) + .09 * sin(k * 2.7) + .012 * sin(t * .13 + k), o = -1.25 + .33 * k + .02 * sin(t * .1 + k * 1.9), near = fract(k * .37 + .1);
        vec2 n = vec2(-sin(a), cos(a)); float along = dot(p, vec2(n.y, -n.x)), d = dot(p, n) - o - .035 * sin(along * 1.3 + k), soft = near > .72 ? .055 : near > .5 ? .018 : .004, w = near > .72 ? .035 : .011;
        float body = smoothstep(w + soft, max(w - soft, 0.), abs(d)), twist = .5 + .5 * sin(along * 70. + d * 190.);
        c = mix(c, mix(pale * (.35 + .65 * twist), color(1.), smoothstep(-.4, .8, sin(along * 1.7 + k * 2.1)) * .75), body * (near > .72 ? .5 : .9));
        c += (1. - day) * color(1.) * exp(-abs(d) * 26.) * .22 * (.5 + .5 * sin(along * 1.7 + k * 2.1));
        vec2 at = vec2(fract(along * 1.15 + k * .3) - .5, d * 1.15); c += (1. - day) * pale * exp(-dot(at, at) * 5200.) * 1.4 * step(near, .72);
      }
      float hole = exp(-dot(still, still) * mix(5., 2.4, day)); paint.rgb = mix(c * (1. - .72 * hole), mix(c, colors[0], .3 + .66 * hole), day) + grain() * .05;`,
    // Curved ribs side by side, with a light that passes over them.
    ribs: `
      float bend = .42 * sin(p.y * .9 + .5 * sin(p.x * .7 + t * .05)) + .22 * p.y * p.x, x = (p.x + bend) * 7.5, f = fract(x), i = floor(x);
      float lit = smoothstep(.95, .1, abs(p.y * .8 - .35 * sin(i * .32 + t * .12) + .2)), side = smoothstep(0., .5, f) * smoothstep(1., .62, f); const vec3 W = vec3(.3, .59, .11);
      vec3 deep = dot(color(1.), W) < dot(color(2.), W) ? color(1.) : color(2.), warm = dot(color(1.), W) < dot(color(2.), W) ? color(2.) : color(1.);
      vec3 c = mix(deep * .5, warm, side * (.35 + .65 * lit)); c = mix(c, mix(warm, colors[0], .75), pow(side, 3.) * lit * .8); c += (.5 - f) * .08;
      paint.rgb = c * smoothstep(-.02, .1, f) + grain() * .03;`,
    // Evening light that fills a wall from one side and burns out on the other.
    dusk: `
      vec2 q = p + vec2(.05 * sin(t * .1), .04 * cos(t * .08)); float x = q.x + .22 * sin(q.y * 1.1 + t * .06), l;
      vec3 c = mix(color(1.), color(2.) * .5, smoothstep(-.1, 1.7, x)); c = mix(c, color(1.) * .62, smoothstep(.0, -1.2, q.y) * .7);
      c = mix(c, mix(color(1.), vec3(1.), .1), exp(-dot(q - vec2(.15, .2), q - vec2(.15, .2)) * 2.2) * .6); l = dot(c, vec3(.3, .59, .11));
      c = dot(colors[0], vec3(.3, .59, .11)) > .4 ? mix(vec3(1.), c, l < .6 ? .4 / (1. - l) : 1.) : c * min(1., .3 / max(l, .01)) * (1. - .3 * smoothstep(.9, 2.2, far));
      paint.rgb = c + grain() * .05;`,
    // Poured metal in the page's colors, over a sheet of small dots.
    chrome: `
      vec2 q = p * .72 + vec2(t * .018, -t * .012), w = vec2(noise(q * 1.15 + 1.4), noise(q * 1.15 + 8.2));
      float tube = .13 - abs(noise(q * 1.9 + w * 2.3 + t * .02) - .5), h = sqrt(clamp(tube / .13, 0., 1.)), there = smoothstep(.0, .015, tube);
      vec2 n = vec2(dFdx(h), dFdy(h)) / px * .085;
      float turn = n.x * .9 + n.y * .7;
      vec3 metal = ramp(.36 * turn + .55 * h + .5 * w.x + t * .01) * (.3 + .85 * smoothstep(-1.1, .9, turn + h * .6));
      metal += color(3.) * (pow(.5 + .5 * sin(turn * 3.6 + h * 6. + w.y * 5.), 9.) * .75 + smoothstep(.2, .02, h) * .25);
      vec2 cell = fract(gl_FragCoord.xy / 9.) - .5;
      vec3 sheet = mix(colors[0], color(3.), smoothstep(.2, .1, length(cell)) * .13 * noise(p * 1.3 + 4.));
      paint.rgb = mix(sheet, metal, there) + grain() * .04;`
  };
  const STILL = ['sunset', 'haze'];
  const parts = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

  function painter(canvas, keep = false) {
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'low-power', preserveDrawingBuffer: keep });
    if (!gl) return null;
    const programs = {};
    function prepare(which) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, which ? `${START}${MORE[which]}\n  paint.a = 1.;\n}` : FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'p');
    gl.linkProgram(program);
    return gl.getProgramParameter(program, gl.LINK_STATUS) ? { program, u: Object.fromEntries(['size', 'touch', 'tap', 't', 'kind', 'count', 'colors'].map(name => [name, gl.getUniformLocation(program, name)])) } : null;
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return ({ kind, colors, t, touch = [0, 0], tap = null }) => {
      if (gl.isContextLost()) return false;
      const which = Object.hasOwn(MORE, kind) ? kind : '', ready = which in programs ? programs[which] : programs[which] = prepare(which);
      if (!ready) return false;
      const { u } = ready;
      gl.useProgram(ready.program);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u.size, canvas.width, canvas.height);
      gl.uniform2f(u.touch, ...touch);
      const least = Math.min(canvas.width, canvas.height);
      gl.uniform3f(u.tap, ...(tap ? [(tap.x * 2 - 1) * canvas.width / least, (tap.y * 2 - 1) * canvas.height / least, tap.age] : [0, 0, -1]));
      gl.uniform1f(u.t, t);
      gl.uniform1i(u.kind, KINDS.indexOf(kind));
      const list = colors.slice(0, 5);
      gl.uniform1i(u.count, list.length);
      gl.uniform3fv(u.colors, list.concat(Array(5 - list.length).fill('#000000')).flatMap(parts));
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return true;
    };
  }

  // One picture of a scene, for the editor's thumbnails.
  let small = null;
  const pictures = new Map();
  function picture(kind, colors, width = 320, height = 200) {
    const key = [kind, width, ...colors].join();
    if (pictures.has(key)) return pictures.get(key);
    if (!small) { const canvas = document.createElement('canvas'); small = { canvas, paint: painter(canvas, true) }; }
    if (!small.paint) return '';
    Object.assign(small.canvas, { width, height });
    const url = small.paint({ kind, colors, t: 9 }) ? small.canvas.toDataURL('image/jpeg', 0.85) : '';
    pictures.set(key, url);
    return url;
  }

  // The scene of the page itself. mount() can be called again after the page was drawn again: the same canvas moves to its new place.
  let live = null, lost = 0, listening = false;
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), sceneNow = () => document.querySelector('.scene');
  const ask = () => { if (live?.paint && !live.asked) live.asked = requestAnimationFrame(frame); };
  // Changing the size of a canvas empties it, so that's done only when the size is really another one. Safari on an iPhone says that the
  // window was resized each time its bar slides away, which is in the middle of every scroll.
  function measure() {
    const at = sceneNow(), wide = at?.clientWidth || innerWidth, high = at?.clientHeight || innerHeight;
    // Enough for soft shapes and clean edges, and no more: a phone's own resolution would only make it warm.
    const scale = Math.min(1.25, Math.min(1, Math.sqrt(900000 / (wide * high))) * Math.min(devicePixelRatio || 1, 1.5)), width = Math.max(1, Math.round(wide * scale)), height = Math.max(1, Math.round(high * scale));
    if (live.canvas.width === width && live.canvas.height === height) return;
    Object.assign(live.canvas, { width, height });
    live.empty = true;
  }
  // Where the scene shows: at the opening and the windows, and in some structures all along the page.
  const open = () => document.body.matches('.p-boxes, .p-sides, .z-duet, .z-gazette, .z-ribs');
  const seen = () => [...document.querySelectorAll('.hero, .window')].some(el => { const box = el.getBoundingClientRect(); return box.bottom > 0 && box.top < innerHeight; });
  function frame(now) {
    live.asked = 0;
    const at = sceneNow();
    if (!at || document.hidden) return;
    const still = calm.matches || STILL.includes(at.dataset.scene), shows = still || seen(), wait = shows ? 30 : 90;
    // An empty canvas is always filled, also when nobody seems to be looking.
    if (live.empty || (now - live.last > wait && (shows || open()))) {
      live.last = now;
      live.touch = live.touch.map((v, i) => v + (live.to[i] - v) * 0.05);
      live.empty = !live.paint({ kind: at.dataset.scene, colors: at.dataset.colors.split(','), t: still ? 9 : 9 + now / 1000, touch: still ? [0, 0] : live.touch, tap: still || !live.tap ? null : { ...live.tap, age: (now - live.tap.at) / 1000 } });
    }
    if (!still) ask();
  }
  function listen() {
    if (listening) return;
    listening = true;
    let resizing = 0;
    addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(() => { if (live?.paint) { measure(); if (live.empty) ask(); } }, 150); });
    // Coming back to the page, also by the browser's back button: what was drawn may be gone.
    const back = () => { if (document.hidden) return; if (live?.paint) { live.empty = true; ask(); } else mount(); };
    document.addEventListener('visibilitychange', back);
    addEventListener('pageshow', back);
    addEventListener('pointermove', e => { if (live) live.to = [e.clientX / innerWidth * -2 + 1, e.clientY / innerHeight * 2 - 1]; }, { passive: true });
    // A tap on the scene sends a ring through it. A swipe doesn't: a click comes only when the finger stayed.
    addEventListener('click', e => {
      const at = sceneNow();
      if (!live || !at || !e.target.closest?.('.hero, .window') || e.target.closest('a, button, summary')) return;
      live.tap = { x: e.clientX / innerWidth, y: 1 - e.clientY / (at.clientHeight || innerHeight), at: performance.now() };
    });
  }
  function mount() {
    const place = sceneNow();
    if (!place) { live?.canvas.remove(); return; }
    if (!live) {
      const canvas = document.createElement('canvas'), paint = painter(canvas);
      live = { canvas, paint, touch: [0, 0], to: [0, 0], last: 0, asked: 0, empty: true };
      if (!paint) return;
      listen();
      // A phone that needs its memory takes the drawing away. The gradient behind it is there meanwhile, and a new one is made.
      canvas.addEventListener('webglcontextlost', () => {
        canvas.remove();
        if (live?.canvas !== canvas) return;
        cancelAnimationFrame(live.asked);
        live = null;
        if (lost++ < 4) setTimeout(() => { if (!live && !document.hidden) mount(); }, 600);
      });
    }
    if (!live.paint) return;
    place.append(live.canvas);
    measure();
    live.empty = true;
    ask();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  window.EventScene = { mount, picture };
})();
