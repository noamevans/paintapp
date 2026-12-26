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
vec2 swirl(vec2 p, float time) {
  for (float i = 1.; i < 5.; i++) { p.x += .62 / i * sin(i * 1.35 * p.y + time * .55 + i * 1.7); p.y += .62 / i * cos(i * 1.25 * p.x + time * .42 + i * .9); }
  return p;
}
void main() {
  vec2 uv = gl_FragCoord.xy / size, p = (gl_FragCoord.xy * 2. - size) / min(size.x, size.y) + touch * .16;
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
  const STILL = ['sunset', 'haze'];
  const parts = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);

  function painter(canvas, keep = false) {
    const gl = canvas.getContext('webgl2', { antialias: false, depth: false, powerPreference: 'low-power', preserveDrawingBuffer: keep });
    if (!gl) return null;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, 'p');
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    const u = Object.fromEntries(['size', 'touch', 't', 'kind', 'count', 'colors'].map(name => [name, gl.getUniformLocation(program, name)]));
    return ({ kind, colors, t, touch = [0, 0] }) => {
      if (gl.isContextLost()) return false;
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(u.size, canvas.width, canvas.height);
      gl.uniform2f(u.touch, ...touch);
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
  let live = null;
  function mount() {
    const place = document.querySelector('.scene');
    if (!place) { live?.canvas.remove(); return; }
    if (!live) {
      const canvas = document.createElement('canvas'), paint = painter(canvas);
      live = { canvas, paint, touch: [0, 0], to: [0, 0], last: 0, asked: 0 };
      if (!paint) return;
      const calm = matchMedia('(prefers-reduced-motion: reduce)');
      const measure = () => {
        // Enough for soft shapes and clean edges, and no more: a phone's own resolution would only make it warm.
        const scale = Math.min(1, Math.sqrt(900000 / (innerWidth * innerHeight)), 1.5) * Math.min(devicePixelRatio || 1, 1.5);
        canvas.width = Math.max(1, Math.round(innerWidth * Math.min(scale, 1.25)));
        canvas.height = Math.max(1, Math.round((document.querySelector('.scene')?.clientHeight || innerHeight) * Math.min(scale, 1.25)));
      };
      const seen = () => [...document.querySelectorAll('.hero, .window')].some(el => { const box = el.getBoundingClientRect(); return box.bottom > 0 && box.top < innerHeight; });
      const frame = now => {
        live.asked = 0;
        const at = document.querySelector('.scene');
        if (!at || document.hidden) return;
        const still = calm.matches || STILL.includes(at.dataset.scene);
        if (now - live.last > 30 && (still || seen())) {
          live.last = now;
          live.touch = live.touch.map((v, i) => v + (live.to[i] - v) * 0.05);
          paint({ kind: at.dataset.scene, colors: at.dataset.colors.split(','), t: still ? 9 : 9 + now / 1000, touch: still ? [0, 0] : live.touch });
        }
        if (!still) ask();
      };
      const ask = () => { if (!live.asked) live.asked = requestAnimationFrame(frame); };
      live.ask = () => { live.last = 0; measure(); ask(); };
      let resizing = 0;
      addEventListener('resize', () => { clearTimeout(resizing); resizing = setTimeout(live.ask, 150); });
      document.addEventListener('visibilitychange', ask);
      addEventListener('pointermove', e => { live.to = [e.clientX / innerWidth * -2 + 1, e.clientY / innerHeight * 2 - 1]; }, { passive: true });
      canvas.addEventListener('webglcontextlost', () => canvas.remove());
    }
    if (!live.paint) return;
    place.append(live.canvas);
    live.ask();
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount); else mount();
  window.EventScene = { mount, picture };
})();
