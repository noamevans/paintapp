// Takes pictures of the new page templates for Claude to look at (api/_lib/template-camera.js). Runs in a GitHub workflow,
// .github/workflows/template-camera.yml, which has a browser and no password: GitHub signs who it is.
//   node scripts/template-camera.js --any            says whether anything waits, before a browser is installed
//   node scripts/template-camera.js                  takes the pictures and sends them
//   node scripts/template-camera.js --try <folder>   saves pictures of three new templates here, and sends nothing
const fs = require('fs');
const http = require('http');
const path = require('path');
const root = path.join(__dirname, '..');
const T = require('../js/event-templates.js');
const P = require('../js/event-render.js');

const APP = (process.env.APP_URL || 'https://paintapp-kohl.vercel.app').replace(/\/$/, ''), AUDIENCE = 'paintapp-templates';
const EVENTS = Object.keys(T.EVENTS), TYPES = { '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

let signed = { token: '', at: 0 };
async function token() {
  if (Date.now() - signed.at < 120000) return signed.token;
  const { ACTIONS_ID_TOKEN_REQUEST_URL: url, ACTIONS_ID_TOKEN_REQUEST_TOKEN: secret } = process.env;
  if (!url || !secret) throw new Error('No GitHub token: the workflow needs "id-token: write"');
  const response = await fetch(`${url}&audience=${AUDIENCE}`, { headers: { authorization: `Bearer ${secret}` } });
  if (!response.ok) throw new Error(`GitHub gave no token (${response.status})`);
  signed = { token: (await response.json()).value, at: Date.now() };
  return signed.token;
}
async function ask(body) {
  const response = await fetch(`${APP}/api/template-camera`, { method: body ? 'POST' : 'GET', headers: { authorization: `Bearer ${await token()}`, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}), signal: AbortSignal.timeout(70000) });
  return { status: response.status, data: await response.json().catch(() => ({})) };
}

// Runs in the page: text that's cut, covered, out of the page or too small.
function faults() {
  const out = [], W = innerWidth, items = [], skip = '[aria-hidden="true"],.unseen,.strips,.title-tape,.notice,.marquee,.again,.running,[tabindex],dialog,script,style,summary~*,.menu,.top-nav,.buy-bar';
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) {
    const el = n.parentElement;
    if (!n.data.trim() || el.closest(skip)) continue;
    const css = getComputedStyle(el), range = document.createRange();
    if (css.visibility === 'hidden' || css.display === 'none') continue;
    range.selectNodeContents(n);
    const b = range.getBoundingClientRect(), part = el.closest('.part')?.dataset.section || el.closest('.part')?.id || (el.closest('.hero') ? 'opening' : el.closest('.foot') ? 'footer' : 'header'), text = n.data.trim().slice(0, 24);
    if (!b.width || !b.height || el.getBoundingClientRect().width < 3) continue; // the last is only for screen readers
    let cut = false, still = false;
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const s = getComputedStyle(a), box = a.getBoundingClientRect(), h = b.height * 0.16;
      if (/fixed|sticky/.test(s.position)) still = true;
      if (/hidden|clip/.test(s.overflowX) && (b.left < box.left - 3 || b.right > box.right + 3)) cut = true;
      if (/hidden|clip/.test(s.overflowY) && (b.top + h < box.top - 3 || b.bottom - h > box.bottom + 3)) cut = true;
    }
    if (cut) out.push(`cut in ${part}: "${text}"`);
    if (!still && (b.left < -2 || b.right > W + 2)) out.push(`outside the page in ${part}: "${text}"`);
    if (parseFloat(css.fontSize) < 11) out.push(`tiny in ${part}: "${text}"`);
    items.push({ b, el, part, text, still });
  }
  items.forEach((x, i) => items.slice(i + 1, i + 60).forEach(y => {
    if (x.part !== y.part || x.still !== y.still || x.el === y.el || x.el.contains(y.el) || y.el.contains(x.el) || x.el.closest('p') && x.el.closest('p') === y.el.closest('p')) return;
    const across = Math.min(x.b.right, y.b.right) - Math.max(x.b.left, y.b.left), down = Math.min(x.b.bottom - x.b.height * 0.2, y.b.bottom - y.b.height * 0.2) - Math.max(x.b.top + x.b.height * 0.2, y.b.top + y.b.height * 0.2);
    if (across > 3 && down > 3 && across * down > 0.12 * Math.min(x.b.width * x.b.height, y.b.width * y.b.height)) out.push(`"${x.text}" over "${y.text}" in ${x.part}`);
  }));
  if (document.documentElement.scrollWidth - W > 1) out.push('the page is wider than the screen');
  return [...new Set(out)].slice(0, 10);
}

// Everything that comes in while scrolling has to be there before a picture of the whole page is taken.
async function open(browser, url, { width, height, phone = false }) {
  const page = await browser.newPage({ viewport: { width, height }, isMobile: phone, hasTouch: phone });
  await page.goto(url);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  return page;
}
async function whole(page) {
  // Without movement: a text that fills with color while it's read would be caught half pale. The bar at the bottom of a phone would cover the middle.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.addStyleTag({ content: '.buy-bar { visibility: hidden !important; }' });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(900);
  const tall = await page.evaluate(() => document.documentElement.scrollHeight), step = page.viewportSize().height * 0.6;
  for (let y = 0; y < tall; y += step) { await page.evaluate(top => scrollTo({ top, behavior: 'instant' }), y); await page.waitForTimeout(110); }
  await page.waitForTimeout(900);
  const found = await page.evaluate(faults);
  await page.evaluate(() => scrollTo({ top: 0, behavior: 'instant' }));
  await page.waitForTimeout(250);
  return { found, picture: await page.screenshot({ fullPage: true, type: 'jpeg', quality: 82 }) };
}
// A long page as columns side by side, so that it's read at a size at which letters are still letters.
async function columns(browser, picture, { width, columns: most, height }) {
  const sheet = await browser.newPage({ viewport: { width: 100, height: 100 } });
  await sheet.setContent('<body style="margin:0;background:#8a8a8a"><canvas></canvas></body>');
  await sheet.evaluate(async ({ src, width, most, height }) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const tall = image.height * width / image.width, count = Math.min(most, Math.ceil(tall / height)), canvas = document.querySelector('canvas'), gap = 14, last = count === 1 ? tall : height;
    Object.assign(canvas, { width: count * width + (count - 1) * gap, height: last });
    canvas.style.display = 'block';
    const draw = canvas.getContext('2d');
    for (let i = 0; i < count; i++) { draw.save(); draw.beginPath(); draw.rect(i * (width + gap), 0, width, last); draw.clip(); draw.drawImage(image, i * (width + gap), -i * height, width, tall); draw.restore(); }
  }, { src: `data:image/jpeg;base64,${picture.toString('base64')}`, width, most, height });
  const out = await sheet.locator('canvas').screenshot({ type: 'jpeg', quality: 78 });
  await sheet.close();
  return out;
}

async function shoot(browser, base, template) {
  const url = `${base}/`, desk = await open(browser, url, { width: 1280, height: 800 }), opening = await desk.screenshot({ type: 'jpeg', quality: 80 }), computer = await whole(desk);
  await desk.close();
  const small = await open(browser, url, { width: 375, height: 667, phone: true }), phone = await whole(small);
  await small.close();
  const tiny = await open(browser, url, { width: 320, height: 568, phone: true }), narrow = await whole(tiny);
  await tiny.close();
  return {
    shots: { opening, computer: await columns(browser, computer.picture, { width: 620, columns: 3, height: 1500 }), phone: await columns(browser, phone.picture, { width: 340, columns: 5, height: 1500 }) },
    faults: [...computer.found.map(f => `computer: ${f}`), ...phone.found.map(f => `phone: ${f}`), ...narrow.found.filter(f => !phone.found.includes(f)).slice(0, 4).map(f => `small phone: ${f}`)]
  };
}

async function main() {
  const [mode, folder] = process.argv.slice(2);
  if (mode === '--any') {
    const { status, data } = await ask();
    if (status !== 200) throw new Error(`The app answered ${status}`);
    console.log(`${data.templates.length} waiting`);
    if (process.env.GITHUB_OUTPUT) fs.appendFileSync(process.env.GITHUB_OUTPUT, `waiting=${data.templates.length}\n`);
    return;
  }
  const { chromium } = require('@playwright/test');
  let html = '';
  const server = http.createServer((req, res) => {
    const file = path.join(root, decodeURIComponent(req.url.split('?')[0])), type = TYPES[path.extname(file)];
    if (/^\/(css|js|assets)\//.test(req.url) && file.startsWith(root + path.sep) && type && fs.existsSync(file)) { res.setHeader('content-type', type); res.end(fs.readFileSync(file)); } else { res.setHeader('content-type', 'text/html; charset=utf-8'); res.end(html); }
  });
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  // Living backgrounds need WebGL, which on a machine without a graphics card is drawn by the processor.
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] }), base = `http://127.0.0.1:${server.address().port}`;
  const dress = (template, id) => { html = P.documentHtml(T.sample(template, EVENTS[parseInt(String(id).slice(0, 6), 16) % EVENTS.length])); };
  let failed = 0;
  try {
    if (mode === '--try') {
      for (const [i, template] of T.mix(3).entries()) {
        dress(template, `00000${i}`);
        const { shots, faults: found } = await shoot(browser, base, template);
        for (const [name, shot] of Object.entries(shots)) fs.writeFileSync(path.join(folder, `${i}-${name}.jpg`), shot);
        console.log(i, template.art, template.hero, found);
      }
      return;
    }
    // Those that were fixed come back for their second look, in the same run.
    for (let round = 0; round < 3; round++) {
      const { status, data } = await ask();
      if (status !== 200) throw new Error(`The app answered ${status}`);
      if (!data.templates.length) break;
      for (const { id, looked, template } of data.templates) {
        try {
          dress(template, id);
          const { shots, faults: found } = await shoot(browser, base, template);
          const answer = await ask({ id, looked, faults: found, shots: Object.fromEntries(Object.entries(shots).map(([name, shot]) => [name, `data:image/jpeg;base64,${shot.toString('base64')}`])) });
          console.log(id.slice(0, 8), answer.status, answer.data.verdict || answer.data.error || '', answer.data.score || '');
          if (answer.status === 409) return; // the budget or the day's limit
          if (answer.status !== 200 && answer.status !== 404) failed++;
        } catch (err) { failed++; console.log(id.slice(0, 8), 'failed:', err.message.split('\n')[0]); }
      }
      if (failed) break;
    }
  } finally { await browser.close(); server.close(); }
  if (failed) throw new Error(`${failed} weren't looked at`);
}
main().catch(err => { console.error(err.message); process.exitCode = 1; });
