// The page editor (event-editor.html?event=<id>), in the way of a site builder: click anything on the page
// to change it there, or use the tools on the side. Every change is drawn at once by the same code that
// draws the real page (js/event-render.js); nothing reaches buyers until it's saved.
(function () {
  const $ = id => document.getElementById(id);
  const P = EventPage, T = EventText;
  const jobId = new URLSearchParams(location.search).get('event') || '';
  const panel = $('editorPanel'), frame = $('editorPreview'), bar = $('editorBar'), stage = $('editorStage');
  const narrow = matchMedia('(max-width: 859px)');
  let page = null; // what's on the screen now, in the shape js/event-render.js draws
  const changed = {}; // what a save has to send
  let tab = 'layout'; // the open tool
  let picked = {}; // what's chosen on the page: { section, style } or { section, button }
  let marked = null; // the words highlighted in it: { key, style, from, to, text }
  let caret = null; // the last place in a text of a few lines where the cursor was: { path, from, to }
  let templates = []; // the library's, made by the app and rated by the platform (js/event-templates.js)
  const kitNamed = key => (Object.hasOwn(P.KITS, key) ? key : templates.find(t => t.id === key));
  let looks = []; // backgrounds measured from the flyer
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const hebrew = (data, fallback) => (/[\u0590-\u05FF]/.test(data?.error || '') ? data.error : fallback);
  const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const ICONS = {
    ai: icon('<path d="M11 4l1.7 4.8 4.8 1.7-4.8 1.7L11 17l-1.7-4.8-4.8-1.7 4.8-1.7zM18.5 14.5l.9 2.6 2.6.9-2.6.9-.9 2.6-.9-2.6-2.6-.9 2.6-.9z"/>'), layout: icon('<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M12 4v16M15 9h3M15 13h3"/>'), sections: icon('<rect x="4" y="4" width="16" height="4.5" rx="1.5"/><rect x="4" y="11" width="16" height="4.5" rx="1.5"/><path d="M4 20h16"/>'),
    design: icon('<path d="M12 3.5c4 4.3 6 7.4 6 10.2a6 6 0 0 1-12 0c0-2.8 2-5.9 6-10.2z"/><path d="M12 17a3.2 3.2 0 0 0 3-3"/>'), images: icon('<rect x="3" y="4" width="18" height="16" rx="2.5"/><circle cx="8.5" cy="9.5" r="1.7"/><path d="M4 18l5-5 3.5 3.5L16 13l4.5 4.5"/>'),
    settings: icon('<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'), back: icon('<path d="M9 5l7 7-7 7"/>'), close: icon('<path d="M6 6l12 12M18 6L6 18"/>'),
    up: icon('<path d="M6 14l6-6 6 6"/>'), down: icon('<path d="M6 10l6 6 6-6"/>'), eye: icon('<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>'),
    eyeOff: icon('<path d="M4 4l16 16M9.5 5.9A9.5 9.5 0 0 1 12 5.5c6 0 9.5 6.5 9.5 6.5a16 16 0 0 1-3 3.7M6 8a16 16 0 0 0-3.5 4S6 18.5 12 18.5c1.3 0 2.5-.3 3.5-.7"/>'),
    grip: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/><circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/><circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/></svg>',
    undo: icon('<path d="M15 6l5 5-5 5M20 11H9a5 5 0 0 0 0 10h2" transform="translate(0 -2)"/>'), redo: icon('<path d="M9 6l-5 5 5 5M4 11h11a5 5 0 0 1 0 10h-2" transform="translate(0 -2)"/>')
  };
  const TABS = { ai: 'AI', layout: 'תבנית', sections: 'חלקים', design: 'עיצוב', images: 'תמונות', settings: 'הגדרות' };

  function status(text, bad = false) {
    $('editorStatus').textContent = text;
    $('editorStatus').classList.toggle('is-bad', bad);
  }

  // ---------- Reading and changing what's on the page ----------
  // Every control names the one thing it changes: design.width, flyer.size, palette.bg, show.tagline,
  // section.lineup.title, style.about.title:font, button.heroBuy:bg, header.bg, event.rules, page.slug, artist.2.name.
  const sectionOf = key => page.design.sections.find(s => s.key === key);
  function where(path) {
    const [kind, ...rest] = path.split('.');
    if (kind === 'drawing') return [page.design.drawing, rest[0], 'design'];
    if (kind === 'design') return [page.design, rest[0], 'design'];
    if (kind === 'flyer') return [page.design.flyer, rest[0], 'design'];
    if (kind === 'header') return [page.design.header, rest[0], 'design'];
    if (kind === 'footer') return [page.design.footer, rest[0], 'design'];
    if (kind === 'footlink') return [page.design.footer.links[rest[0]], rest[1], 'design'];
    if (kind === 'tickets') return [page.design.tickets, rest[0], 'design'];
    if (kind === 'cost') return [page.design.cost, rest[0], 'design'];
    if (kind === 'palette') return [page.design.palette, rest[0], 'design'];
    if (kind === 'section') return [sectionOf(rest[0]), rest[1], 'design'];
    if (kind === 'event') return [page.event, rest[0], rest[0] === 'title' || rest[0] === 'description' ? rest[0] : 'details'];
    if (kind === 'card') return [sectionOf('lineup').cards, page.artists[rest[0]]?.name, 'design'];
    if (kind === 'item') return [sectionOf(rest[0])?.items[rest[1]], rest[2], 'design'];
    if (kind === 'artist') return [page.artists[rest[0]], rest[1], 'artists'];
    return [page, rest[0], rest[0]];
  }
  // The event's name and the one in the header, each with its line breaks, which are kept in the design.
  const NAMES = { 'event.title': 'title', 'brand.text': 'brand' };
  const nameIn = path => (path === 'event.title' || page.design.brandName === 'event' ? [page.event, 'title', 'title'] : [page, 'producerName', 'producerName']);
  function setName(path, value, redraw) {
    const [holder, key, part] = nameIn(path), at = NAMES[path], before = get(path);
    if (!P.flat(value)) return;
    holder[key] = P.flat(value);
    if (/\S\s*\n\s*\S/.test(value)) page.design.lines[at] = value.trim(); else delete page.design.lines[at];
    const parts = P.follow(page.design.marks[at], before, get(path));
    if (parts.length) page.design.marks[at] = parts; else delete page.design.marks[at];
    $('editorTitle').textContent = page.event.title;
    touch([part, 'design'], redraw);
  }
  // While words are highlighted, the tools for that text show and change only those words.
  const isMarked = target => marked?.style === target;
  const partAt = () => P.partsIn(page.design.marks[marked.key], marked.text).find(m => m.from <= marked.from && m.to > marked.from) || {};
  const styleOf = target => (isMarked(target) ? { ...page.design.styles[target], size: undefined, ...partAt() } : page.design.styles[target] || {});
  function restyle(patch) {
    const parts = P.restyle(page.design.marks[marked.key], marked.text, marked.from, marked.to, patch);
    if (parts.length) page.design.marks[marked.key] = parts; else delete page.design.marks[marked.key];
  }
  // The name under which a text keeps its highlighted parts, for the fields that hold a text.
  const markKey = path => {
    if (NAMES[path]) return NAMES[path];
    const [kind, a, b] = path.split('.');
    return kind === 'event' ? a : kind === 'section' && b === 'heading' ? `heading:${a}` : kind === 'section' && b === 'text' ? `part:${a}` : kind === 'artist' && b === 'name' ? `name:${page.artists[a].name}` : '';
  };
  function get(path) {
    if (NAMES[path]) { const [holder, key] = nameIn(path); return P.lined(page.design, NAMES[path], holder[key]); }
    if (path.startsWith('show.')) return !page.design.hidden.includes(path.slice(5));
    if (path.startsWith('style.')) { const [target, key] = path.slice(6).split(':'); return styleOf(target)[key]; }
    if (path.startsWith('button.')) { const [id, key] = path.slice(7).split(':'); return page.design.buttons[id]?.[key]; }
    if (path.startsWith('strip.')) { const [id, key] = path.slice(6).split(':'); return page.design.strips[id]?.[key]; }
    if (path.startsWith('spot.')) { const [id, key] = path.slice(5).split(':'); return page.design.spots[id]?.[key]; }
    if (path.startsWith('block.')) { const [id, key] = path.slice(6).split(':'); return page.design.blocks[id]?.[key]; }
    const [holder, key] = where(path);
    return holder?.[key];
  }
  const kind0 = path => path.split('.')[0];
  function set(path, value, { redraw = true } = {}) {
    remember(path);
    if (NAMES[path]) { setName(path, value, redraw); return; }
    if (path.startsWith('strip.') && value === false && !path.endsWith(':bold')) value = undefined;
    let what = 'design';
    if (path.startsWith('item.') && !path.endsWith('.color')) sectionOf(path.split('.')[1]).sample = false; // once it's changed it isn't an example any more
    if (path.startsWith('show.')) {
      const key = path.slice(5);
      page.design.hidden = value ? page.design.hidden.filter(k => k !== key) : [...new Set([...page.design.hidden, key])];
    } else if (path.startsWith('style.')) {
      const [target, key] = path.slice(6).split(':');
      if (isMarked(target)) { restyle({ [key]: value === '' ? undefined : value }); touch('design', redraw); return; }
      const style = { ...page.design.styles[target] };
      if (value === undefined || value === '') delete style[key]; else style[key] = value;
      page.design.styles[target] = style;
    } else if (path.startsWith('button.')) {
      const [id, key] = path.slice(7).split(':');
      const button = { ...page.design.buttons[id] };
      if (value === undefined || value === '') delete button[key]; else button[key] = value;
      page.design.buttons[id] = button;
    } else if (path.startsWith('spot.')) {
      const [id, key] = path.slice(5).split(':');
      const spot = { ...page.design.spots[id] };
      if (!value) delete spot[key]; else spot[key] = value;
      page.design.spots[id] = spot;
    } else if (path.startsWith('block.')) {
      const [id, key] = path.slice(6).split(':');
      const block = { ...page.design.blocks[id] };
      if (value === undefined || value === '') delete block[key]; else block[key] = value;
      page.design.blocks[id] = block;
    } else if (path.startsWith('strip.')) {
      const [id, key] = path.slice(6).split(':');
      const strip = { ...page.design.strips[id] };
      if (value === undefined || value === '') delete strip[key]; else strip[key] = value;
      // A color for the background means there is one.
      if (key === 'bg') delete strip.clear;
      if (key === 'line') delete strip.plain;
      page.design.strips[id] = strip;
    } else if (path === 'header.bg' && typeof value === 'boolean') {
      page.design.header.bg = value ? (page.design.background === 'center' ? page.design.palette.bg2 : page.design.palette.bg) : null;
    } else {
      const [holder, key, part] = where(path);
      // Colored words stay on their words while the text around them changes.
      const from = markKey(path), before = holder[key];
      holder[key] = value;
      // An artist's card keeps its color under the artist's new name.
      const cards = kind0(path) === 'artist' && key === 'name' ? sectionOf('lineup').cards : null;
      if (cards && Object.hasOwn(cards, before)) { cards[value] = cards[before]; delete cards[before]; touch('design', false); }
      what = part;
      if (from && page.design.marks[from] && typeof before === 'string') {
        const parts = P.follow(page.design.marks[from], before, value), to = markKey(path);
        delete page.design.marks[from];
        if (parts.length) page.design.marks[to] = parts;
        what = [part, 'design'];
      }
      // One spacing for the whole page again: a section's own is given up.
      if (path === 'design.gap') page.design.sections.forEach(s => { s.space = null; });
    }
    touch(what, redraw);
  }
  function touch(what, redraw = true) {
    [].concat(what).forEach(key => { changed[key] = true; });
    $('editorSave').disabled = false;
    status('יש שינויים שלא נשמרו');
    saveSoon();
    if (redraw) draw();
  }

  // ---------- Undo ----------
  // Pictures are kept as they are and the rest as text, so a long history stays small.
  const past = [], future = [];
  let lastPath = '', lastAt = 0;
  const snapshot = () => ({
    text: JSON.stringify([page.design, page.event, page.producerName, page.slug]), flyerUrl: page.flyerUrl, cover: page.cover, logoUrl: page.logoUrl, images: { ...page.images }, artists: page.artists.map(a => ({ ...a })), looks
  });
  // Called before a change. Moving one slider or typing in one field is a single step.
  function remember(path) {
    const now = Date.now();
    const same = path && path === lastPath && now - lastAt < 1200;
    lastPath = path; lastAt = now;
    if (same) return;
    past.push(snapshot());
    if (past.length > 80) past.shift();
    future.length = 0;
    showHistory();
  }
  function showHistory() { $('editorUndo').disabled = !past.length; $('editorRedo').disabled = !future.length; }
  function travel(from, to) {
    if (!from.length) return;
    to.push(snapshot());
    const s = from.pop(), before = page;
    const [design, event, producerName, slug] = JSON.parse(s.text);
    page = { ...page, design, event, producerName, slug, flyerUrl: s.flyerUrl, cover: s.cover, logoUrl: s.logoUrl, images: s.images, artists: s.artists };
    looks = s.looks;
    marked = null;
    lastPath = '';
    showHistory();
    touch(['design', 'title', 'description', 'details', 'producerName', 'slug', 'artists', 'images', ...(before.flyerUrl === page.flyerUrl ? [] : ['flyer']), ...(before.logoUrl === page.logoUrl ? [] : ['logo'])]);
    showPanel();
  }
  const undo = () => travel(past, future), redo = () => travel(future, past);
  $('editorUndo').innerHTML = ICONS.undo;
  $('editorRedo').innerHTML = ICONS.redo;
  document.querySelector('.editor-back').innerHTML = ICONS.back;
  $('editorUndo').addEventListener('click', undo);
  $('editorRedo').addEventListener('click', redo);
  function shortcuts(e) {
    if (e.key === 'Escape' && !e.target.closest?.('dialog')) { writing?.blur(); pick({}); return; }
    if (!(e.ctrlKey || e.metaKey) || e.code !== 'KeyZ' || e.target.closest?.('input:not([type="range"], [type="checkbox"], [type="color"])')) return;
    e.preventDefault();
    writing?.blur(); // lists aren't in the browser's own history, so texts go back through this one
    (e.shiftKey ? redo : undo)();
  }
  document.addEventListener('keydown', shortcuts);

  // ---------- Controls ----------
  const pressed = on => `aria-pressed="${!!on}"`;
  const toggle = (path, label) => `<label class="switch"><span>${label}</span><input type="checkbox" role="switch" data-set="${path}"${get(path) ? ' checked' : ''}></label>`;
  const segments = (path, options, label) => `<div class="field"><span>${label}</span><div class="segmented" role="group" aria-label="${label}">${Object.entries(options).map(([value, name]) =>
    `<button type="button" data-set="${path}" data-value="${value}" ${pressed((get(path) ?? '') === value)}>${name}</button>`).join('')}</div></div>`;
  const slider = (path, label, min, max, step, unit, value = get(path)) => `<label class="field"><span>${label} <output>${esc(value)}${unit}</output></span><input type="range" data-set="${path}" data-unit="${unit}" min="${min}" max="${max}" step="${step}" value="${esc(value)}"></label>`;
  const field = (path, label, attrs = '') => `<label class="field">${label}<input data-set="${path}" value="${esc(get(path))}" ${attrs}></label>`;
  const area = (path, label, rows, max, hint = '') => `<label class="field">${label}<textarea data-set="${path}" dir="auto" rows="${rows}" maxlength="${max}" placeholder="${hint}">${esc(get(path))}</textarea></label>`;
  const color = (path, label, value = get(path)) => `<label><input type="color" data-set="${path}" value="${esc(value)}"> ${label}</label>`;
  const group = (title, html) => `<section class="group">${title ? `<h3>${title}</h3>` : ''}${html}</section>`;

  // A panel with many controls is sorted into categories, one of them open at a time. All the controls are always there, so that
  // clicking something on the page can open the category that its control is in.
  const CATS = { style: 'סגנונות', opening: 'פתיחה', back: 'רקע', page: 'מבנה', words: 'לפי מילים', colors: 'צבעים', fonts: 'כותרות וגופנים', corners: 'פינות', details: 'פרטים', shown: 'מה רואים', content: 'תוכן', template: 'סידור', look: 'עיצוב', button: 'כפתורים', place: 'מיקום' };
  const inCat = (cat, html) => html.replaceAll('<section class="group"', `<section class="group" data-cat="${cat}"`);
  const openCat = {}; // the category that was last open in each panel
  function showCats() {
    const groups = [...panel.querySelectorAll('.group[data-cat]')], cats = [...new Set(groups.map(g => g.dataset.cat))];
    if (cats.length < 2) return;
    const now = cats.includes(openCat[tab]) ? openCat[tab] : cats[0];
    panel.querySelector('.panel-head').insertAdjacentHTML('beforeend', `<div class="panel-cats" role="group" aria-label="קטגוריות">${cats.map(cat => `<button type="button" data-cat-pick="${cat}" ${pressed(cat === now)}>${CATS[cat]}</button>`).join('')}</div>`);
    groups.forEach(g => { g.hidden = g.dataset.cat !== now; });
  }
  // Opens the category of one control and brings the control into view.
  function goTo(control, block) {
    const group = control?.closest('.group');
    if (!group) return;
    if (control.closest('details')) unfolded.add(control.closest('details').dataset.fold);
    if (group.hidden || control.closest('details:not([open])')) {
      const { set: path, row } = control.dataset;
      openCat[tab] = group.dataset.cat;
      showPanel();
      control = panel.querySelector(row ? `[data-row="${CSS.escape(row)}"]` : `[data-set="${CSS.escape(path || '')}"]`) || control;
    }
    (control.closest('.group') || group).scrollIntoView({ block });
  }

  // The font a piece of lettering has when none was chosen for it.
  const ownFont = target => ({ title: page.design.font, names: page.design.namesFont })[P.STYLES[target]];
  const fontPicker = (path, chosen, usual) => `<select data-set="${path}" aria-label="גופן"><option value="">${usual}</option>${Object.entries(P.FONTS).map(([key, f]) => `<option value="${key}"${chosen === key ? ' selected' : ''}>${f.label}</option>`).join('')}</select>`;
  const stepper = (attr, id, size, min, max) => `<div class="stepper" role="group" aria-label="גודל"><button type="button" class="tool" data-${attr}="${id}" data-by="-0.1" aria-label="הקטנה" title="הקטנה"${size <= min ? ' disabled' : ''}>א−</button><button type="button" class="tool" data-${attr}="${id}" data-by="0.1" aria-label="הגדלה" title="הגדלה"${size >= max ? ' disabled' : ''}>א+</button></div>`;
  const pickColor = (path, value, label) => `<input type="color" data-set="${path}" value="${esc(value)}" aria-label="${label}" title="${label}">`;
  // One color, or two that run into each other. Both are kept in one value, with a comma between them.
  function fillPicker(path, value, shown, label, reset = '') {
    const [first, second] = P.stops(value || shown);
    return `<div class="fill-picker"><span>${label}</span><input type="color" data-fill="${path}" data-at="0" value="${esc(first)}" aria-label="${label}">${second ? `<input type="color" data-fill="${path}" data-at="1" value="${esc(second)}" aria-label="${label}: הצבע השני">` : ''}
      <button type="button" class="tool" data-blend="${path}" data-value="${esc(second ? first : `${first},${P.stops(P.colorsFor(page.design).tones.find(tone => tone !== first) || darker(first))[0]}`)}" ${pressed(second)}>מעבר צבע</button>${value && reset ? `<button type="button" class="link-btn" data-clear="${path}">${reset}</button>` : ''}</div>`;
  }
  // Which place goes with a text or a button, if it can have one of its own.
  const spotOf = ({ style, button }) => (button ? (button === 'heroBuy' ? button : isAdded(button) ? `${button}.link` : '') : style === 'when' || style === 'place' ? 'facts' : /^(lineup|rooms|stands)\.text$/.test(style || '') ? style.replace('.text', '.cards') : P.SPOTS.includes(style) ? style : '');
  const ALIGN_ICONS = { right: icon('<path d="M4 6h16M10 12h10M6 18h14"/>'), center: icon('<path d="M4 6h16M7 12h10M5 18h14"/>'), left: icon('<path d="M4 6h16M4 12h10M4 18h14"/>') };
  const alignTools = path => Object.entries(P.PULLS).map(([side, label]) => `<button type="button" class="tool" data-set="${path}" data-value="${get(path) === side ? '' : side}" ${pressed(get(path) === side)} aria-label="יישור: ${label}" title="יישור: ${label}">${ALIGN_ICONS[side]}</button>`).join('');
  function spotTools(spot) {
    const s = page.design.spots[spot] || {};
    return `<div class="field"><span>יישור</span><div class="type-tools is-row" role="group" aria-label="יישור">${alignTools(`spot.${spot}:align`)}</div></div>${slider(`spot.${spot}:up`, 'רווח מעל', -60, 240, 2, '', s.up ?? 0)}${slider(`spot.${spot}:down`, 'רווח מתחת', -60, 240, 2, '', s.down ?? 0)}${P.WIDENED.includes(spot) ? wideTools(spot === 'facts' ? { section: 'intro', style: 'when' } : spot === 'tagline' ? { section: 'intro', style: spot } : { section: spot.split('.')[0], ...(spot === 'location.text' ? { style: spot } : { cards: true }) }, `spot.${spot}:wide`, s.wide) : ''}`;
  }
  // The width of a thing, as it is now on the page until it's chosen. `path` is what the slider changes.
  function wideTools(next, path, value) {
    const w = widthOf(next);
    return !w && value === undefined ? '' : `${slider(path, 'רוחב', w?.min ?? 30, w?.max ?? 100, w?.step ?? 1, w?.unit ?? '%', value ?? Math.round(w.now()))}${w?.unit === '%' && w.room < TIGHT ? '<p class="hint">הרוחב ישתנה במחשב. בטלפון הכול נשאר רחב, כדי שיהיה נוח לקרוא.</p>' : ''}${value === undefined ? '' : `<button type="button" class="link-btn" data-rewide="${path}">חזרה לרוחב הרגיל</button>`}`;
  }
  const darker = hex => `#${[1, 3, 5].map(i => Math.round(parseInt(hex.slice(i, i + 2), 16) * 0.45).toString(16).padStart(2, '0')).join('')}`;
  // What's needed less often is folded, and stays open once it was opened.
  const unfolded = new Set();
  const fold = (key, title, html) => `<details class="fold" data-fold="${key}"${unfolded.has(key) ? ' open' : ''}><summary>${title}</summary><div class="fold-in">${html}</div></details>`;
  panel.addEventListener('toggle', e => { const key = e.target.dataset?.fold; if (key) unfolded[e.target.open ? 'add' : 'delete'](key); }, true);
  function typeTools(target, onBar = false) {
    const style = styleOf(target), base = ownFont(target), c = P.colorsFor(page.design), only = isMarked(target);
    const bold = style.bold ?? P.startsBold(target), depth = style.depth || 0;
    const inside = sectionOf(target.split('.')[0]), behind = page.design.blocks[target]?.bg || inside?.bg, on = target === 'ticket.text' ? P.stripColors(page.design, 'ticket', c).on : target === 'brand' ? P.headerOf(page.design, c).on : target.startsWith('footer.') ? P.footerOf(page.design, c).on : behind ? [behind] : c.on;
    const shown = style.color || (target === 'brand' ? P.headerOf(page.design, c).color : P.startColor(page.design, target));
    const weak = style.color && !style.stroke && P.worst(style.color, on) < 3; // a line around the letters separates them from any background
    const deep = `<button type="button" class="tool is-deep" data-set="style.${target}:depth" data-value="${depth ? 0 : 5}" ${pressed(depth)} aria-label="אותיות תלת־ממדיות" title="אותיות תלת־ממדיות">3D</button>`
      + `<button type="button" class="tool is-lined" data-set="style.${target}:stroke" data-value="${style.stroke ? 0 : 4}" ${pressed(style.stroke)} aria-label="קו מסביב לאותיות" title="קו מסביב לאותיות">א</button>`
      + (style.stroke ? pickColor(`style.${target}:strokeColor`, style.strokeColor || (P.contrast('#ffffff', shown) > P.contrast('#000000', shown) ? '#ffffff' : '#000000'), 'צבע הקו מסביב') : '')
      + (depth ? pickColor(`style.${target}:shade`, style.shade || darker(shown), 'צבע הצד של האותיות') : '');
    const font = fontPicker(`style.${target}:font`, style.font, base ? `${P.FONTS[base].label} (כמו בדף)` : 'גופן רגיל');
    const bolder = `<button type="button" class="tool is-bold" data-set="style.${target}:bold" data-value="${!bold}" ${pressed(bold)} aria-label="מודגש" title="מודגש">B</button>`;
    const ink = pickColor(`style.${target}:color`, shown, 'צבע'), size = stepper('size', target, style.size || 1, 0.5, 2);
    const warning = weak ? '<p class="hint is-bad">קשה לקרוא את הצבע הזה על הרקע</p>' : '';
    // On a computer the panel is open beside the bar, so the bar is short and covers less of the page.
    if (onBar) return `<div class="type-tools">${font}${bolder}${ink}${size}${only || narrow.matches ? deep : ''}${warning}</div>`;
    const sliders = slider(`style.${target}:spacing`, 'רווח בין האותיות', -5, 40, 1, '', style.spacing ?? 0) + (only || P.BLOCKS.includes(target) || target === 'ticket.text' ? '' : slider(`style.${target}:line`, 'גובה השורה', 0.7, 2.6, 0.05, '', style.line ?? 1.1))
      + (style.stroke ? slider(`style.${target}:stroke`, 'עובי הקו', 1, 10, 1, '', style.stroke) : '') + (depth ? slider(`style.${target}:depth`, 'עומק', 1, 10, 1, '', depth) : '');
    const spot = !only && target !== 'when' && spotOf({ style: target });
    return `${only ? '<p class="hint is-on">העיצוב כאן חל רק על המילים שסימנתם בדף.</p>' : ''}<div class="type-row">${font}</div><div class="type-row">${bolder}<button type="button" class="tool is-italic" data-set="style.${target}:italic" data-value="${!style.italic}" ${pressed(style.italic)} aria-label="נטוי" title="נטוי">I</button><button type="button" class="tool is-underline" data-set="style.${target}:underline" data-value="${!style.underline}" ${pressed(style.underline)} aria-label="קו תחתון" title="קו תחתון">U</button>${size}${ink}</div>
      ${warning}${fold('letters', 'אפקטים ורווחים באותיות', `<div class="type-row">${deep}</div>${sliders}`)}${spot ? fold('spot', 'מיקום', spotTools(spot)) : ''}
      ${only || Object.keys(page.design.styles[target] || {}).length ? `<button type="button" class="link-btn" data-plain="${target}">${only ? 'ביטול העיצוב של המילים האלה' : 'חזרה לעיצוב של הדף'}</button>` : ''}`;
  }
  const MARK_HINT = '<p class="hint">רוצים צבע אחר רק לחלק מהמילים? סמנו אותן בדף עצמו.</p>';

  // How a text of a few lines is laid out. The text itself is `path`, and its lists are part of it.
  const LISTS = { '•': 'רשימה עם נקודות', '✓': 'רשימה עם סימני וי', '–': 'רשימה עם קווים', 1: 'רשימה ממוספרת' };
  const textPath = target => ({ 'about.text': 'event.description', 'extra.text': 'event.extraText', 'rules.text': 'event.rules' })[target] || `section.${target.replace(/\.text$/, '')}.text`;
  function listTools(target, kinds = Object.keys(LISTS)) {
    const path = textPath(target), here = caret?.path === path ? T.kindAt(get(path) || '', caret.from) : '';
    return kinds.map(kind => `<button type="button" class="tool" data-list="${kind}" data-path="${path}" ${pressed(here === kind)} aria-label="${LISTS[kind]}" title="${LISTS[kind]}">${kind === '1' ? '1.' : kind}</button>`).join('');
  }
  function blockTools(target) {
    const b = page.design.blocks[target] || {};
    return group('הפסקה', `<div class="field"><span>רשימה</span><div class="type-tools is-row" role="group" aria-label="רשימה">${listTools(target)}</div></div>
      <p class="hint">הרשימה חלה על השורה שהסמן בה, או על השורות שסימנתם. אנטר מוסיף פריט, ואנטר בפריט ריק מסיים את הרשימה.</p>
      ${segments(`block.${target}:align`, { '': 'כמו בדף', ...P.LEANS }, 'יישור')}${slider(`block.${target}:line`, 'מרווח בין השורות', 1, 2.6, 0.05, '', b.line ?? 1.65)}${wideTools({ section: target.split('.')[0], style: target }, `block.${target}:wide`, b.wide)}
      <div class="colors"><label>${pickColor(`block.${target}:bg`, b.bg || P.colorsFor(page.design).bg, 'צבע מאחורי הפסקה')} צבע מאחורי הפסקה</label></div>
      ${b.bg ? `<button type="button" class="link-btn" data-unbox="${target}">בלי צבע מאחורי הפסקה</button>` : ''}${Object.keys(b).length ? `<button type="button" class="link-btn" data-unblock="${target}">חזרה לפסקה רגילה</button>` : ''}`);
  }

  // Each button's own words, colors, corners and size. An added section's words are kept with the section.
  const BUTTON_NAMES = { topBuy: 'הכפתור למעלה', heroBuy: 'הכפתור ליד הכותרת', buyBar: 'הכפתור בפס למטה בטלפון', order: 'כפתורי ההזמנה' };
  function buttonTools(id, onBar = false) {
    const b = page.design.buttons[id] || {}, c = P.colorsFor(page.design), inside = id === 'order' || id === 'buyBar' || id === 'topBuy';
    const outline = b.fill === 'outline', bg = (b.bg && P.stops(b.bg)[0]) || (id === 'topBuy' ? c.ui.surface : inside ? c.ui.accent : c.go);
    const ink = b.color || (outline ? (b.bg ? bg : c.text) : b.bg ? P.inkFor(null, b.bg) : id === 'topBuy' ? c.ui.ink : inside ? c.ui.onAccent : c.onGo);
    const weak = (b.color || b.bg) && (outline ? P.worst(ink, inside ? [c.ui.surface] : c.on) : P.contrast(ink, bg)) < 3;
    const colors = `${pickColor(`button.${id}:bg`, bg, outline ? 'צבע המסגרת' : 'צבע הכפתור')}${pickColor(`button.${id}:color`, ink, 'צבע הטקסט')}`;
    const fill = `<button type="button" class="tool" data-set="button.${id}:fill" data-value="${outline ? '' : 'outline'}" ${pressed(outline)}>מסגרת בלבד</button>`;
    if (onBar) return `<div class="type-tools">${colors}${fill}${stepper('bsize', id, b.size || 1, 0.7, 1.6)}</div>`;
    const bold = b.bold ?? true;
    return `${P.BUTTONS[id] ? `<label class="field">מה כתוב על הכפתור<input data-set="button.${id}:text" value="${esc(b.text || '')}" dir="auto" maxlength="40" placeholder="${P.BUTTONS[id]}"></label>` : ''}
      ${outline ? `<div class="colors"><label>${pickColor(`button.${id}:bg`, bg, 'צבע המסגרת')} מסגרת</label></div>` : fillPicker(`button.${id}:bg`, b.bg, bg, 'צבע הכפתור')}<div class="colors"><label>${pickColor(`button.${id}:color`, ink, 'צבע הטקסט')} טקסט</label></div>
      ${segments(`button.${id}:fill`, { '': P.FILLS.fill, outline: P.FILLS.outline }, 'סגנון')}${segments(`button.${id}:shape`, { '': 'כמו בדף', ...P.SHAPES }, 'פינות')}
      <div class="type-tools">${fontPicker(`button.${id}:font`, b.font, 'גופן רגיל')}<button type="button" class="tool is-bold" data-set="button.${id}:bold" data-value="${!bold}" ${pressed(bold)} aria-label="מודגש" title="מודגש">B</button>${stepper('bsize', id, b.size || 1, 0.7, 1.6)}</div>${wideTools({ button: id }, `button.${id}:wide`, b.wide)}${spotOf({ button: id }) ? spotTools(spotOf({ button: id })) : ''}
      ${weak ? '<p class="hint is-bad">קשה לקרוא את הטקסט על הכפתור הזה</p>' : ''}${Object.keys(b).length ? `<button type="button" class="link-btn" data-bplain="${id}">חזרה לעיצוב הרגיל</button>` : ''}`;
  }
  // The strips: the bar at the bottom of a phone, and the row of each ticket.
  function stripTools(id, onBar = false) {
    const s = page.design.strips[id] || {}, v = P.stripColors(page.design, id), base = v.bg === 'transparent' ? v.on[0] : v.bg;
    const weak = [s.color, s.price].some(c => c && P.worst(c, v.on) < 3), price = s.price || v.ink, line = s.line || (s.plain ? v.quiet : v.line);
    if (onBar) return `<div class="type-tools">${pickColor(`strip.${id}:bg`, base, 'צבע הרקע')}${pickColor(`strip.${id}:color`, v.ink, 'צבע הטקסט')}${pickColor(`strip.${id}:price`, price, id === 'buyBar' ? 'צבע המשפט' : 'צבע המחיר')}${stepper('ssize', id, s.size || 1, 0.8, 1.5)}</div>`;
    return `${id === 'buyBar' ? `<label class="field">מה כתוב בפס<input data-set="strip.buyBar:text" value="${esc(s.text || '')}" dir="auto" maxlength="60" placeholder="המחיר, למשל: כרטיסים מ־189 ₪"></label>` : ''}
      <div class="colors"><label>${pickColor(`strip.${id}:bg`, base, 'צבע הרקע')} רקע</label>${id === 'ticket' ? `<label>${pickColor('strip.ticket:color', v.ink, 'צבע הטקסט')} טקסט</label>` : ''}<label>${pickColor(`strip.${id}:price`, price, id === 'buyBar' ? 'צבע המשפט' : 'צבע המחיר')} ${id === 'buyBar' ? 'טקסט' : 'מחיר'}</label><label>${pickColor(`strip.${id}:line`, line, 'צבע הקו')} קו</label></div>
      ${id === 'ticket' ? toggle('strip.ticket:clear', 'בלי רקע') : toggle('strip.buyBar:float', 'צף מעל הדף')}${toggle(`strip.${id}:plain`, 'בלי קו')}
      ${id === 'ticket' || s.float ? segments(`strip.${id}:shape`, { '': 'כמו בדף', ...P.SHAPES }, 'פינות') : ''}
      <div class="type-tools">${fontPicker(`strip.${id}:font`, s.font, 'גופן רגיל')}<button type="button" class="tool is-bold" data-set="strip.${id}:bold" data-value="${!(s.bold ?? true)}" ${pressed(s.bold ?? true)} aria-label="מודגש" title="מודגש">B</button>${stepper('ssize', id, s.size || 1, 0.8, 1.5)}</div>
      ${weak ? '<p class="hint is-bad">קשה לקרוא את הצבע הזה על הרקע של הפס</p>' : ''}${Object.keys(s).length ? `<button type="button" class="link-btn" data-splain="${id}">חזרה לעיצוב הרגיל</button>` : ''}`;
  }
  const isPhoneView = () => narrow.matches || stage.classList.contains('is-phone');
  const buyBarGroup = () => group('הפס למטה בטלפון', toggle('show.buyBar', 'להציג') + (!get('show.buyBar') ? '' : `${isPhoneView() ? '' : '<button type="button" class="btn btn-ghost btn-sm" data-phone>תצוגת טלפון, כדי לראות אותו</button>'}${stripTools('buyBar')}`))
    + (get('show.buyBar') ? buttonGroup('buyBar') : '');
  const buttonGroup = (id, show) => `<section class="group" data-group="${id}"><h3>${BUTTON_NAMES[id] || 'עיצוב הכפתור'}</h3>${show ? toggle(show, 'להציג') : ''}${!show || get(show) ? buttonTools(id) : ''}</section>`;

  // Tiny drawings of the sections' templates: x, y, width, height on a 48 by 28 card. A leading ~ is lighter.
  const SKETCHES = {
    added: { big: '6 4 38 4,4 11 40 4,14 18 30 4', panel: '~3 3 42 22,20 8 20 3,10 13 30 3,24 18 16 3', text: '28 4 16 4,12 12 32 2,12 16 32 2,20 20 24 2', image: '30 2 14 3,~4 8 40 12,12 23 32 2', beside: '~4 4 18 20,30 6 14 4,26 13 18 2,26 17 18 2', split: '30 5 14 5,4 5 22 2,4 9 22 2,10 13 16 2', words: '32 5 12 6,18 5 11 6,4 5 11 6,26 15 18 6,10 15 13 6', link: '28 4 16 4,12 11 32 2,20 15 24 2,28 20 16 6' },
    plan: { column: '4 3 40 6,4 11 40 6,4 19 40 6', halves: '25 2 20 24,~4 2 18 6,~4 10 18 7,~4 19 18 7', boxes: '~20 2 25 8,3 2 15 8,~3 12 42 6,~27 20 18 6,3 20 22 6', sheets: '~8 2 32 8,~6 7 36 9,4 13 40 14', sides: '~16 3 28 6,4 11 28 6,~16 19 28 6,38 11 6 6,5 3 6 6,5 19 6 6', rail: '40 1 6 26,~4 4 33 5,~4 12 33 5,~4 20 33 5' },
    stands: { checker: '36 2 11 11,~36 14 11 11,~24 2 11 11,24 14 11 11,12 2 11 11,~12 14 11 11,~0 2 11 11,0 14 11 11', reel: '~32 4 14 20,~16 4 14 20,~0 4 14 20,34 8 10 4,18 8 10 4,1 8 10 4', circles: '~32 3 12 12,~20 7 12 12,~8 3 12 12,~26 16 11 10,~13 17 11 10', shapes: '~33 3 11 13,~20 7 11 13,~7 3 11 13,~33 18 11 8,~20 22 11 4,~7 18 11 8,35 9 7 5,22 13 7 5,9 9 7 5', tiles: '25 4 19 9,~4 4 19 9,~32 15 12 9,18 15 12 9,~4 15 12 9', stickers: '30 4 14 9,~15 6 13 9,3 3 10 9,~24 16 15 8,8 16 13 9', rows: '26 5 18 4,4 11 40 1,30 14 14 4,4 20 40 1,24 23 20 3', strips: '~0 5 48 8,4 7 12 4,20 7 10 4,34 7 12 4,~0 15 48 8,2 17 9 4,15 17 14 4,33 17 11 4' },
    rooms: { checker: '~25 2 20 11,3 2 20 11,25 15 20 11,~3 15 20 11', stairs: '~32 2 13 11,~18 14 13 11,~4 2 13 11,34 9 8 2,20 21 8 2,6 9 8 2', lights: '~32 12 12 14,~18 16 12 10,~4 19 12 7,34 2 2 10,40 2 2 10,20 6 2 10,26 6 2 10,6 9 2 10,12 9 2 10', doors: '~33 5 11 22,~18.5 9 11 18,~4 5 11 22,35 20 7 3,20.5 20 7 3,6 20 7 3', reel: '~32 4 14 20,~16 4 14 20,~0 4 14 20,34 8 10 4,18 8 10 4,1 8 10 4', circles: '~27 2 14 14,~11 4 14 14,~20 14 13 13', path: '23.5 1 1 26,28 3 16 4,4 11 16 4,28 19 16 4', screens: '~24 1 24 8,4 3 14 3,~0 10 24 8,30 12 14 3,~24 19 24 8,4 21 14 3', stack: '~8 3 32 20,~6 7 36 18,4 12 40 15', panels: '~31 4 14 20,~18 4 11 20,~4 4 12 20,33 17 10 3,20 17 7 3,6 17 8 3', giant: '6 4 38 7,14 13 30 6,10 21 34 5', columns: '32 5 12 2,18 5 12 2,4 5 12 2,34 10 10 3,20 10 10 3,6 10 10 3,34 16 10 6,20 16 10 6,6 16 10 6' },
    lineup: { scatter: '~32 2 7 7,~23 2 7 7,~5 2 7 7,~41 15 7 7,~14 15 7 7,32 10 7 2,23 10 7 2,5 10 7 2,41 23 7 2,14 23 7 2', credits: '26 4 18 5,17 4 7 2,22 12 22 5,13 12 7 2,28 20 16 5,18 20 8 2', tracks: '~39 3 5 5,26 4 11 3,~11 3 1 5,~13 2 1 7,~15 4 1 3,~17 3 1 5,~19 2 1 7,~39 12 5 5,24 13 13 3,~11 12 1 5,~13 13 1 3,~15 11 1 7,~17 12 1 5,~39 21 5 5,27 22 10 3,~11 20 1 7,~13 21 1 5,~15 20 1 7,~17 22 1 3', cloud: '~26 4 12 5,~11 4 13 5,~28 11 11 5,~9 11 17 5,~24 18 14 5,~12 18 10 5,43 3 2 22,3 3 2 22', duo: '34 3 10 3,~34 8 10 10,19 3 10 3,~19 8 10 10,4 3 10 3,~4 8 10 10,34 21 8 2,19 21 8 2,4 21 8 2', pills: '~28 3 16 6,~8 3 18 6,~24 11 20 6,~6 11 16 6,~30 19 14 6,~10 19 18 6,31 5 10 2,11 5 12 2,27 13 14 2,9 13 10 2,33 21 8 2,13 21 12 2', zigzag: '16 3 28 6,4 11 22 5,14 18 30 7', dense: '4 4 40 4,4 11 40 4,4 18 40 4', cards: '~32 3 12 22,~18 3 12 22,~4 3 12 22,34 20 8 3,20 20 8 3,6 20 8 3', giant: '4 3 40 7,16 12 28 6,8 20 36 6', strips: '~0 3 48 7,3 5 14 3,20 5 10 3,33 5 13 3,~0 11 48 7,1 13 9 3,13 13 15 3,31 13 12 3,~0 19 48 7,5 21 12 3,20 21 16 3,39 21 8 3', table: '26 4 18 4,4 5 8 2,4 10 40 1,30 12 14 4,4 13 8 2,4 18 40 1,22 20 22 4,4 21 8 2', photos: '~34 3 10 10,~19 3 10 10,~4 3 10 10,34 15 10 2,19 15 10 2,4 15 10 2,~34 20 10 6,~19 20 10 6,~4 20 10 6', poster: '28 4 16 5,8 4 17 5,32 12 12 5,14 12 15 5,24 20 20 5', tiers: '8 3 36 9,26 15 18 5,8 15 15 5,34 23 10 2,22 23 9 2,10 23 9 2', list: '26 4 18 3,4 9 40 1,30 12 14 3,4 17 40 1,24 20 20 3,4 25 40 1' },
    about: { numbers: '10 3 34 2,16 7 28 2,~34 13 10 9,~19 13 10 9,~4 13 10 9,35 24 8 2,20 24 8 2,5 24 8 2', big: '6 4 38 4,4 11 40 4,14 18 30 4', light: '6 4 38 4,4 11 40 4,~14 18 30 4', panel: '~3 3 42 22,20 8 20 3,10 13 30 3,24 18 16 3', columns: '30 3 14 4,26 11 18 2,26 15 18 2,30 19 14 2,4 11 18 2,4 15 18 2,8 19 14 2', text: '28 4 16 4,12 12 32 2,12 16 32 2,20 20 24 2', split: '30 5 14 5,4 5 22 2,4 9 22 2,10 13 16 2,4 19 22 2' },
    tickets: { stubs: '~17 4 27 9,~4 4 11 9,~17 15 27 9,~4 15 11 9,30 7 10 3,30 18 10 3', list: '~4 4 40 9,~4 15 40 9,8 7 8 3,8 18 8 3', cards: '~25 4 19 20,~4 4 19 20,28 18 13 3,7 18 13 3' },
    extra: { big: '6 4 38 4,4 11 40 4,14 18 30 4', panel: '~3 3 42 22,20 8 20 3,10 13 30 3,24 18 16 3', text: '28 4 16 4,12 12 32 2,12 16 32 2,20 20 24 2', split: '30 7 14 5,4 7 22 2,4 11 22 2,10 15 16 2', words: '32 5 12 6,18 5 11 6,4 5 11 6,26 15 18 6,10 15 13 6' },
    location: { big: '6 4 38 9,30 18 14 6,14 18 14 6', panel: '~3 3 42 22,14 7 26 5,28 16 12 5,14 16 12 5', text: '28 6 16 4,20 14 24 3,30 20 14 2', split: '30 9 14 5,10 9 16 3,14 15 12 2' },
    rules: { rows: '20 5 24 2,4 9 40 1,24 12 20 2,4 16 40 1,18 19 26 2,4 23 40 1', grid: '~25 3 19 10,~4 3 19 10,~25 15 19 10,~4 15 19 10,29 7 12 2,8 7 12 2,29 19 12 2,8 19 12 2', small: '34 5 10 2,22 11 22 1,22 14 22 1,22 17 22 1,22 20 14 1', fold: '34 9 10 2,28 15 16 2' }
  };
  const sketch = (key, value) => `<svg viewBox="0 0 48 28" aria-hidden="true">${SKETCHES[key][value].split(',').map(r => { const [x, y, w, h] = r.replace('~', '').split(' '); return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(1.5, h / 2)}"${r[0] === '~' ? ' opacity=".35"' : ''}/>`; }).join('')}</svg>`;

  // ---------- The panels ----------
  const flyerColors = () => (page.flyerUrl ? looks[0]?.colors || page.design.colors : null);
  // A small drawing of each opening, in the page's own colors and lettering and with the event's own name.
  function art(hero, look = {}) {
    const d = P.cleanDesign({ ...page.design, styles: {}, flyer: {}, ...(look.ground && flyerColors() ? { colors: flyerColors(), palette: P.arrange(flyerColors(), look.ground), background: 'solid' } : look.palette ? { palette: look.palette, background: 'solid' } : {}), font: look.font || page.design.font, namesFont: look.namesFont || page.design.namesFont });
    const c = P.colorsFor(d), f = P.FONTS[d.font], [red, two = red] = c.tones, ink = fill => P.inkOf(d.colors, fill);
    const lines = P.nameLines(P.flat(page.event.title) || 'שם').slice(0, 3).map(l => l.text);
    const face = `font-family="${[f.latin, f.title].filter(Boolean).join(',')}" font-weight="${f.weights.at(-1)}" text-anchor="middle"`;
    // The name in a box: x and width, the middle of its height, and the most it may take of it.
    const words = (x, w, y, h, fill, more = '') => { const size = Math.min(h / lines.length / 0.95, ...lines.map(l => w / P.widthOf(f, l))); return lines.map((l, i) => `<text x="${x + w / 2}" y="${(y + (i - (lines.length - 1) / 2) * size * 0.98 + size * 0.35).toFixed(1)}" font-size="${size.toFixed(1)}" fill="${fill}" ${face} ${more}>${esc(l)}</text>`).join(''); };
    const bar = (x, y, w, h, fill, o = 1) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${fill}" opacity="${o}"/>`;
    const facts = (x, y) => bar(x, y, 34, 3, c.text) + bar(x + 10, y + 6, 24, 3, c.text);
    const button = (x, y) => `<rect x="${x}" y="${y}" width="28" height="10" rx="${{ sharp: 0, soft: 3, round: 5 }[look.shape || page.design.shape]}" fill="${c.go}"/>`;
    const id = `m${hero}${look.motif || ''}`, tint = `stroke="${c.text}" stroke-opacity=".16" fill="none"`;
    const motif = { paper: `<pattern id="${id}" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M4 0V16M8 0V16M12 0V16M0 4H16M0 8H16M0 12H16" ${tint} stroke-width=".4"/><path d="M0 0H16M0 0V16" ${tint}/></pattern>`, grid: `<pattern id="${id}" width="16" height="16" patternUnits="userSpaceOnUse"><path d="M0 0H16M0 0V16" ${tint}/></pattern>`, dots: `<pattern id="${id}" width="10" height="10" patternUnits="userSpaceOnUse"><circle cx="5" cy="5" r="1.4" fill="${c.text}" opacity=".16"/></pattern>`, stripes: `<pattern id="${id}" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="6" height="12" fill="${c.text}" opacity=".08"/></pattern>`, checker: `<pattern id="${id}" width="20" height="20" patternUnits="userSpaceOnUse"><path d="M0 0h10v10H0zM10 10h10v10H10z" fill="${c.text}" opacity=".07"/></pattern>` }[look.motif];
    const back = motif ? `<defs>${motif}</defs><rect width="160" height="100" fill="url(#${id})"/>` : look.motif === 'rays' ? `<g fill="${c.text}" opacity=".09">${Array.from({ length: 12 }, (_, i) => `<path d="M80 50L200 34V66z" transform="rotate(${i * 30} 80 50)"/>`).join('')}</g>` : look.motif === 'rings' ? [20, 34, 48, 62, 76, 90].map(r => `<circle cx="80" cy="50" r="${r}" ${tint}/>`).join('') : '';
    // The part under the name is the page's own color, as on the page itself.
    const scene = look.scene && look.scene !== 'none' && hero !== 'simple' ? EventScene.picture(look.scene, P.sceneColors(d, c, look.scene)) : '', halo = scene ? `stroke="${c.bg}" stroke-width="5" paint-order="stroke" stroke-linejoin="round"` : '';
    const low = () => (scene ? bar(0, 72, 160, 28, c.bg) : '') + facts(118, 80) + button(8, 80);
    const front = {
      // The flyer whole at the side, on a gradient, under a dark strip.
      beside: () => { const { palette, buttons } = P.lookOf(d.colors, true), paint = palette.text || c.text; return `<defs><linearGradient id="m-beside" x2="0" y2="1"><stop stop-color="${palette.bg || c.bg}"/><stop offset="1" stop-color="${palette.bg2 || c.bg2}"/></linearGradient></defs><rect width="160" height="100" fill="url(#m-beside)"/><image href="${esc(page.flyerUrl || '')}" x="88" y="18" width="64" height="76"/>` + bar(0, 0, 160, 11, '#000000') + bar(132, 4, 20, 3, '#ffffff') + bar(48, 22, 32, 4, paint) + [30, 35, 40].map(y => bar(18, y, 62, 2, paint, 0.7)).join('') + bar(26, 50, 54, 7, paint) + bar(38, 60, 42, 7, paint) + bar(18, 75, 62, 17, '#000000') + `<rect x="22" y="79" width="20" height="9" rx="4.5" fill="${buttons.order.bg}"/>`; },
      flyer: () => `${words(8, 64, 38, 36, c.text)}${bar(38, 62, 34, 3, c.text)}${button(44, 72)}<image href="${esc(page.flyerUrl || '')}" x="84" y="6" width="70" height="88"/>`,
      trail: () => { const under = [[9, c.tones[2] || red], [6, two], [3, red]].map(([y, color]) => words(10, 140, 34 + y, 44, color)).join(''); return under + words(10, 140, 34, 44, c.text, halo) + low(); },
      portal: () => `<ellipse cx="80" cy="36" rx="66" ry="32" fill="${c.bg}"/>${words(28, 104, 36, 40, c.text)}${low()}`,
      flood: () => words(8, 144, 42, 54, c.text, halo) + low(),
      simple: () => words(35, 90, 32, 26, c.text) + bar(58, 52, 44, 3, c.text) + bar(64, 60, 32, 3, c.accent) + button(66, 72),
      giant: () => words(8, 144, 43, 62, c.text) + bar(50, 80, 102, 1.5, c.text) + facts(118, 85) + button(8, 84),
      burst: () => `<circle cx="80" cy="42" r="30" fill="${red}"/><circle cx="80" cy="42" r="35" fill="none" stroke="${red}"/>${words(16, 128, 42, 46, c.text, `stroke="${c.bg}" stroke-width="4" paint-order="stroke" stroke-linejoin="round"`)}${bar(60, 79, 40, 3, c.text)}${button(66, 86)}`,
      tape: () => `<g transform="rotate(-3 80 16)">${bar(-10, 11, 180, 11, red)}${[4, 44, 84, 124].map(x => bar(x, 15, 26, 3, ink(red))).join('')}</g>${words(16, 128, 47, 36, c.text)}${facts(118, 68)}${button(8, 68)}<g transform="rotate(2 80 90)">${bar(-10, 86, 180, 11, two)}${[14, 54, 94, 134].map(x => bar(x, 90, 26, 3, ink(two))).join('')}</g>`,
      echo: () => { const one = P.flat(page.event.title) || 'שם', size = 15, w = P.widthOf(f, one) * size + 6; return [9, 24, 71, 86].map((y, row) => Array.from({ length: Math.ceil(200 / w) + 1 }, (_, i) => `<text x="${i * w - row * 9}" y="${y + 5}" font-size="${size}" ${face} fill="none" stroke="${c.text}" stroke-opacity=".6" stroke-width=".5">${esc(one)}</text>`).join('')).join('') + words(20, 120, 48, 28, scene ? c.text : c.accent, halo); },
      poster: () => `<rect x="7" y="7" width="146" height="86" fill="none" stroke="${c.text}" stroke-width="1.6"/>${bar(114, 13, 34, 3, c.text)}${bar(12, 13, 24, 3, c.text)}${bar(12, 21, 136, 1.4, c.text)}${words(14, 132, 50, 46, c.text)}${bar(108, 83, 40, 3, c.text)}${button(12, 79)}`,
      date: () => { const n = P.FONTS[d.namesFont], [, m, day] = (page.event.date || '2027-01-01').split('-'); return `<rect x="7" y="7" width="58" height="86" rx="5" fill="${red}"/>${[day, m].map((t, i) => `<text x="36" y="${44 + i * 40}" font-size="${Math.min(38, 48 / P.widthOf(n, t))}" fill="${ink(red)}" font-family="${[n.latin, n.title].filter(Boolean).join(',')}" font-weight="${n.weights.at(-1)}" text-anchor="middle">${t}</text>`).join('')}${words(74, 78, 36, 40, c.text)}${facts(118, 66)}${button(124, 80)}`; },
      drawn: () => { const drawing = look.drawing || page.design.drawing || EventDrawing.FIRST, box = { side: [0, 0, 78, 100], top: [0, 0, 160, 50], behind: [0, 0, 160, 74] }[drawing.place], colors = { accent: d.palette.accent, second: d.palette.second || c.text, text: c.text, bg: c.bg }; return EventDrawing.svg(drawing, colors).replace('<svg ', `<svg x="${box[0]}" y="${box[1]}" width="${box[2]}" height="${box[3]}" `).replace(/ class="d-\w+"/g, '') + ({ side: () => words(84, 70, 40, 44, c.text) + facts(118, 68) + button(124, 80), top: () => words(8, 144, 64, 22, c.text) + facts(118, 82) + button(8, 82), behind: () => words(12, 136, 38, 42, c.text, `stroke="${c.bg}" stroke-width="5" paint-order="stroke" stroke-linejoin="round"`) + facts(118, 82) + button(8, 82) })[drawing.place](); },
      dense: () => bar(0, 0, 160, 52, c.bg) + words(6, 148, 21, 30, c.text) + bar(96, 42, 56, 5, c.text) + bar(8, 42, 30, 3, c.text) + (scene ? '' : bar(0, 54, 160, 22, red)) + bar(0, 76, 160, 24, c.bg) + bar(108, 86, 44, 3, c.text) + button(8, 82),
      blocks: () => { const size = Math.min(20, ...lines.map(l => 104 / P.widthOf(f, l))); return lines.map((l, i) => { const w = P.widthOf(f, l) * size + 12, right = 152 - i * 16, y = 74 - (lines.length - i) * size * 1.12, fill = i % 2 ? two : c.text; return bar(right - w - 1.5, y - 1.5, w + 3, size * 1.1 + 3, c.bg) + bar(right - w, y, w, size * 1.1, fill) + `<text x="${right - w / 2}" y="${y + size * 0.9}" font-size="${size}" fill="${i % 2 ? ink(two) : P.inkOf(d.colors, c.text)}" ${face}>${esc(l)}</text>`; }).join('') + bar(104, 78, 48, 14, c.bg) + facts(114, 80) + button(8, 80); },
      upright: () => { const size = Math.min(34, 74 / lines.length, 92 / Math.max(...lines.map(l => P.widthOf(f, l)))); return lines.map((l, i) => `<text transform="translate(${152 - size * (0.72 + i * 0.96)} 50) rotate(90)" font-size="${size}" fill="${c.text}" ${face} ${halo}>${esc(l)}</text>`).join('') + (scene ? bar(16, 58, 46, 18, c.bg) : '') + facts(24, 63) + button(30, 80); },
      ring: () => `<circle cx="108" cy="50" r="47" fill="${c.bg}"/><circle cx="108" cy="50" r="34" fill="none" stroke="${red}" stroke-width="1.5"/><circle cx="108" cy="50" r="40" fill="none" stroke="${c.text}" stroke-width="5" stroke-dasharray="7 4 3 5 8 4"/>${words(80, 56, 50, 34, c.text)}` + (scene ? bar(12, 58, 42, 16, c.bg) : '') + facts(16, 62) + button(22, 80),
      arch: () => { const gate = (x, w, top, fill) => `<path d="M${x} 78V${top + w / 2}a${w / 2} ${w / 2} 0 0 1 ${w} 0V78z" fill="${fill}"/>`; return (scene ? `<path d="M0 0H160V100H0zM48 78V38a32 32 0 0 1 64 0V78z" fill="${c.bg}" fill-rule="evenodd"/>` : gate(48, 64, 6, red) + gate(56, 48, 14, c.bg) + gate(61, 38, 19, two) + gate(70, 20, 28, c.bg)) + words(24, 112, 48, 34, c.text, `stroke="${c.bg}" stroke-width="5" paint-order="stroke" stroke-linejoin="round"`) + facts(8, 84) + bar(118, 86, 34, 3, c.text) + `<rect x="66" y="83" width="28" height="10" rx="3" fill="${c.go}"/>`; },
      ticket: () => { const on = ink(red); return `<rect x="8" y="8" width="144" height="84" rx="6" fill="${red}"/><circle cx="50" cy="8" r="6" fill="${c.bg}"/><circle cx="50" cy="92" r="6" fill="${c.bg}"/><path d="M50 16V84" stroke="${c.bg}" stroke-width="1.6" stroke-dasharray="3 3"/>${words(58, 88, 50, 56, on)}` + bar(15, 34, 28, 3, on) + bar(21, 41, 22, 3, on) + `<rect x="14" y="72" width="29" height="10" rx="4" fill="${on}"/>`; },
      board: () => words(20, 132, 26, 34, c.text) + [50, 62, 82].map(y => bar(0, y, 160, 1.2, c.text)).join('') + bar(80, 62, 1.2, 20, c.text) + bar(108, 55, 44, 3, c.text) + bar(116, 70, 36, 5, c.text) + bar(36, 70, 36, 4, c.text) + bar(0, 83, 160, 17, two) + bar(66, 90, 28, 3, ink(two)),
      wall: () => `<g transform="rotate(-5 80 28)">${[red, two, c.text].map((fill, i) => { const size = 13; return bar(-10, 4 + i * 16, 180, 16, fill) + [0, 1, 2].map(n => `<text x="${20 + n * 62 - i * 14}" y="${16.4 + i * 16}" font-size="${Math.min(size, 54 / P.widthOf(f, lines[0]))}" fill="${fill === c.text ? P.inkOf(d.colors, c.text) : ink(fill)}" ${face}>${esc(lines[0])}</text>`).join(''); }).join('')}</g>` + words(76, 76, 72, 20, c.text) + facts(118, 86) + button(8, 84),
      corners: () => words(84, 68, 26, 26, c.text, halo) + [48, 55, 62].map((y, i) => bar(112 - i * 6, y, 40 + i * 6, 3.4, c.text)).join('') + bar(8, 14, 30, 3, c.text) + bar(118, 88, 34, 3, c.text) + bar(8, 88, 30, 3, c.text) + `<rect x="66" y="84" width="28" height="10" rx="3" fill="${c.go}"/>`,
      cut: () => { const id2 = 'art-cut', name = fill => words(10, 140, 38, 44, fill), box = 'M28 50H132V100H28z'; return `<defs><clipPath id="${id2}"><path d="${box}"/></clipPath></defs>` + (scene ? `<path d="M0 0H160V100H0zM28 50V100H132V50z" fill="${c.bg}" fill-rule="evenodd"/>` : `<path d="${box}" fill="${red}"/>`) + name(c.text) + `<g clip-path="url(#${id2})">${name(scene ? c.bg : ink(red))}</g>` + facts(118, 7) + `<rect x="66" y="84" width="28" height="10" rx="3" fill="${c.go}"/>`; },
      warp: () => `<g transform="translate(80 46) skewX(-7) scale(1 1.5) translate(-80 -46)">${words(22, 116, 46, 40, c.text, halo)}</g>` + facts(118, 86) + button(8, 84),
      trio: () => bar(56, 14, 48, 3, c.text) + words(24, 112, 42, 34, c.text, halo) + (scene ? bar(14, 66, 132, 15, c.bg) : '') + [24, 68, 112].map(x => bar(x, 70, 24, 6, c.text)).join('') + bar(57, 67, 1, 12, c.text) + bar(102, 67, 1, 12, c.text) + `<rect x="66" y="85" width="28" height="10" rx="3" fill="${c.go}"/>`,
      plate: () => bar(12, 8, 136, 34, c.bg) + bar(12, 74, 136, 18, c.bg) + words(18, 124, 20, 18, c.text) + `<path d="M12 8H148V92H12zM12 31H148M12 42H148M12 74H148M62 31V42M52 74V92" fill="none" stroke="${c.text}" stroke-width="1.2"/>` + bar(24, 35, 26, 3, c.text) + bar(86, 35, 40, 3, c.text) + [79, 85].map(y => bar(104, y, 36, 3, c.text) + bar(62, y, 28, 3, c.text)).join('') + `<rect x="18" y="78" width="28" height="10" rx="2" fill="${c.go}"/>`,
      duet: () => bar(14, 0, 132, 78, c.bg) + bar(14, 84, 132, 16, c.bg) + lines.map((l, i) => { const [a, ...b] = l.split(' '), size = Math.min(25, 58 / lines.length, 118 / P.widthOf(f, l)), y = 14 + (i + 0.8) * (54 / lines.length), one = !b.length; return `<text x="${one ? 20 : 140}" y="${y}" font-size="${size}" fill="${c.text}" ${face.replace('middle', one ? 'start' : 'end')}>${esc(a)}</text>` + (one ? '' : `<text x="20" y="${y}" font-size="${size}" fill="${c.text}" ${face.replace('middle', 'start')}>${esc(b.join(' '))}</text>`); }).join('') + `<g transform="translate(80 40)" fill="none">${[-62, 0, 62].map(a => `<g transform="rotate(${a})"><ellipse rx="17" ry="6.5" stroke="#333" stroke-width="5"/><ellipse rx="17" ry="6.5" stroke="#fff" stroke-width="3"/></g>`).join('')}</g>` + bar(20, 68, 120, 1.4, c.text) + bar(112, 72, 28, 2.4, c.text) + bar(20, 71, 20, 6, c.text),
      binary: () => lines.map((l, i) => { const size = Math.min(26, 56 / lines.length, 120 / P.widthOf(f, l)), w = P.widthOf(f, l) * size + 8, y = 24 + i * size * 1.16, x = 152 - w - i * 14; return bar(x, y, w, size * 1.16, c.bg) + `<text x="${x + w / 2}" y="${y + size * 0.92}" font-size="${size}" fill="${c.text}" ${face}>${esc(l)}</text>`; }).join('') + bar(6, 8, 34, 9, c.bg) + bar(10, 11.5, 26, 2, c.text) + bar(100, 87, 52, 7, c.bg) + bar(104, 89.5, 44, 2, c.text) + bar(6, 84, 28, 10, c.text),
      portrait: () => bar(0, 11, 160, 0.5, c.text, 0.5) + [104, 84, 64].map(x => bar(x, 5, 12, 2, c.text)).join('') + words(12, 136, 62, 40, c.text) + bar(116, 22, 32, 2.4, c.text) + [22, 26, 30].map(y => bar(12, y, 18, 1.8, c.text)).join('') + bar(114, 88, 34, 3, c.text) + `<rect x="12" y="84" width="28" height="10" rx="5" fill="${c.text}"/>`,
      gazette: () => { const line = `stroke="${c.text}" stroke-width=".9" fill="none"`; return words(26, 130, 32, 38, c.text) + `<path d="M0 11H160M0 56H160M112 56V100M76 56V100M40 56V100M40 79H112M0 79H40" ${line}/><g fill="none" stroke="${red}" stroke-width="3">${[0, 9, 18, 27, 36].map(y => `<path d="M113 ${60 + y}c10-9 14 9 24 2s14-6 24 1"/>`).join('')}</g><path d="M58 60c1 7 3 8 8 8c-5 0-7 1-8 8c-1-7-3-8-8-8c5 0 7-1 8-8z" fill="${c.text}"/>` + bar(40, 79, 36, 21, c.text) + bar(82, 62, 24, 3, c.text) + bar(82, 68, 18, 3, c.text) + bar(84, 85, 22, 2.4, c.text) + bar(6, 62, 28, 3, c.text) + bar(6, 85, 28, 2, c.text) + bar(12, 90, 22, 2, c.text); },
      cover: () => { const one = P.flat(page.event.title) || 'שם', size = Math.min(46, 146 / P.widthOf(f, one)); return bar(0, 11, 160, 0.5, red) + `<text x="80" y="${26 + size * 0.7}" font-size="${size}" fill="${red}" ${face}>${esc(one)}</text><circle cx="80" cy="70" r="25" fill="#101010" stroke="#444"/><circle cx="80" cy="70" r="16" fill="none" stroke="#333"/><circle cx="80" cy="70" r="7" fill="${red}"/>` + bar(0, 78, 160, 7, red) + bar(0, 85, 160, 15, c.bg) + bar(100, 90, 52, 5, red) + `<ellipse cx="22" cy="92.5" rx="14" ry="5" fill="${red}"/>`; },
      halo: () => { const thin = face.replace(/font-weight="\d+"/, `font-weight="${f.weights[0]}"`); return lines.map((l, i) => { const size = Math.min(24, 48 / lines.length, 104 / P.widthOf(f, l)); return `<text x="${150 - (i % 2) * 20}" y="${20 + (i + 0.7) * size * 1.02}" font-size="${size}" fill="${c.text}" ${thin.replace('middle', 'end')}>${esc(l)}</text>`; }).join('') + `<rect x="46" y="66" width="36" height="27" rx="4" fill="${c.text}"/><rect x="7" y="66" width="36" height="27" rx="4" fill="${c.bg}" fill-opacity=".6" stroke="${c.text}" stroke-opacity=".3"/>` + bar(56, 84, 20, 3, c.bg) + bar(18, 84, 20, 3, c.text) + `<rect x="118" y="82" width="32" height="11" rx="5.5" fill="${c.text}"/>`; },
      cycle: () => words(20, 132, 26, 40, red) + bar(112, 54, 40, 2.4, c.text) + bar(66, 54, 34, 2.4, c.text) + `<rect x="8" y="50" width="26" height="9" rx="4.5" fill="${red}"/>` + [8, 45, 82, 119].map((x, i) => { const fill = i % 2 ? two : red; return bar(x, 64, 34, 36, fill) + Array.from({ length: 12 }, (_, n) => `<path d="M${x + 17} 84L${x + 17 + 26 * Math.cos(n * Math.PI / 6 - 0.09)} ${84 + 26 * Math.sin(n * Math.PI / 6 - 0.09)}L${x + 17 + 26 * Math.cos(n * Math.PI / 6 + 0.09)} ${84 + 26 * Math.sin(n * Math.PI / 6 + 0.09)}Z" fill="#000" clip-path="url(#face${i})"/>`).join('') + `<clipPath id="face${i}"><rect x="${x}" y="64" width="34" height="36"/></clipPath><circle cx="${x + 17}" cy="84" r="8" fill="#000"/>`; }).join(''),
      agency: () => words(8, 144, 30, 44, c.text) + [118, 70, 8].map(x => `<path d="M${x + 3} 58h-3v6h3M${x + 31} 58h3v6h-3" fill="none" stroke="${c.text}" stroke-width=".9"/>` + bar(x + 6, 60, 22, 2.2, c.text)).join('') + bar(96, 72, 56, 4, c.text) + bar(8, 72, 26, 22, c.text, 0.22) + bar(24, 76, 6, 8, c.text) + `<rect x="124" y="85" width="28" height="9" fill="none" stroke="${c.text}"/>`,
      index: () => { const paper = c.bg; return bar(0, 0, 160, 100, red) + `<path d="M5 100V14a5 5 0 0 1 5-5H150a5 5 0 0 1 5 5V100z" fill="${paper}"/>` + [6, 34, 62, 90, 118, 142].map(x => bar(x, 3, 16, 2, ink(red))).join('') + words(14, 132, 30, 30, red) + `<rect x="60" y="49" width="90" height="7" rx="3.5" fill="${red}"/>` + bar(12, 50, 34, 5, red) + Array.from({ length: 9 }, (_, y) => Array.from({ length: 11 }, (_, x) => (Math.hypot(x - 5, y - 5) < 5.2 ? `<circle cx="${62 + x * 3.6}" cy="${62 + y * 3.6}" r="${(1.7 - y * 0.12).toFixed(2)}" fill="${red}"/>` : '')).join('')).join('') + `<text x="80" y="99" font-size="${Math.min(18, 110 / P.widthOf(f, P.flat(page.event.title) || 'שם'))}" fill="${c.text}" ${face}>${esc(P.flat(page.event.title) || 'שם')}</text>`; },
      parade: () => `<defs><linearGradient id="m-parade" x1="1" x2="0" y2=".6"><stop stop-color="${two}"/><stop offset="1" stop-color="${red}"/></linearGradient></defs><rect x="4" y="4" width="152" height="92" rx="4" fill="none" stroke="${red}" stroke-width=".8"/><text x="126" y="28" font-size="13" fill="none" stroke="${red}" stroke-width=".6" ${face}>${(page.event.date || '2027').slice(0, 4)}</text>${words(24, 112, 47, 34, 'url(#m-parade)')}` + bar(104, 74, 32, 2.6, red) + bar(112, 80, 24, 2.6, red) + `<rect x="24" y="74" width="28" height="10" rx="3" fill="${red}"/>`,
      numerals: () => { const one = lines.at(-1), size = Math.min(34, 62 / lines.length, 120 / P.widthOf(f, one)), w = P.widthOf(f, one) * size; return `<defs><radialGradient id="m-blur"><stop stop-color="${red}"/><stop offset="1" stop-color="${red}" stop-opacity="0"/></radialGradient></defs><circle cx="46" cy="44" r="46" fill="url(#m-blur)"/>` + lines.map((l, i) => `<text x="${i === lines.length - 1 && i ? 16 + w / 2 : 150 - P.widthOf(f, l) * size / 2}" y="${16 + (i + 0.75) * size * 1.05}" font-size="${size}" fill="${c.text}" ${face.replace(/font-weight="\d+"/, `font-weight="${f.weights[0]}"`)}>${esc(l)}</text>`).join('') + `<ellipse cx="${(lines.length > 1 ? 16 : 150 - w) + w / 2}" cy="${16 + (lines.length - 0.6) * size * 1.05}" rx="${w / 2 + 6}" ry="${size * 0.56}" fill="none" stroke="${two}" stroke-width="1.4" transform="rotate(-3 80 40)"/>` + button(118, 86); },
      triple: () => { const one = P.flat(page.event.title) || 'שם', size = Math.min(20, 140 / P.widthOf(f, one)), on = ink(red); return bar(0, 0, 160, 80, red) + `<circle cx="70" cy="64" r="34" fill="${on}" opacity=".28"/>` + [0, 1, 2].map(i => `<text x="${152 - P.widthOf(f, one) * size / 2}" y="${size + 4 + i * size}" font-size="${size}" ${face} ${i < 2 ? `fill="none" stroke="${on}" stroke-width=".6"` : `fill="${on}"`}>${esc(one)}</text>`).join('') + `<ellipse cx="78" cy="58" rx="58" ry="20" fill="none" stroke="#fff" stroke-width=".9" transform="rotate(-10 78 58)"/>` + bar(0, 80, 160, 20, on) + bar(112, 88, 40, 3, red) + bar(8, 85, 28, 10, red); },
      timeline: () => `<rect x="3" y="3" width="154" height="94" fill="none" stroke="${red}" stroke-width=".8"/>${words(20, 120, 26, 44, c.text, halo)}` + bar(116, 80, 34, 2.4, c.text) + bar(10, 76, 30, 2.4, c.text) + `<rect x="10" y="83" width="26" height="8" fill="${red}"/>`,
      rhythm: () => bar(0, 0, 9, 100, red) + bar(151, 0, 9, 100, red) + [10, 18, 26, 34].map((y, i) => bar(80 - [22, 17, 24, 14][i], y, [44, 34, 48, 28][i], 4.6, red)).join('') + [[20, 12], [30, 34], [128, 8], [120, 32]].map(([x, y], i) => bar(x, y, 10, 13, i % 2 ? two : c.text)).join('') + words(16, 128, 50, 32, c.text) + bar(0, 87, 160, 13, red) + bar(68, 92, 24, 3, ink(red)),
      blots: () => words(8, 144, 32, 44, c.text) + [60, 66, 72, 78].map((y, i) => bar(152 - [36, 28, 34, 24][i], y, [36, 28, 34, 24][i], 3.2, c.text)).join('') + `<text x="26" y="80" font-size="26" fill="${c.text}" ${face}>${(page.event.date || '2027-01-17').slice(8, 10)}</text><rect x="112" y="86" width="40" height="9" fill="none" stroke="${c.text}" stroke-width="1.4"/>`,
      doodle: () => bar(0, 0, 160, 9, red) + bar(0, 9, 160, 47, two) + `<g fill="none" stroke="${ink(two)}" stroke-width="2" stroke-linecap="round">${[14, 40, 66, 92, 118, 144].map((x, i) => `<path transform="translate(${x} ${22 + (i % 2) * 14}) rotate(${i * 23})" d="${['M-7 0c3-9 6-9 7 0s5 9 8 0', 'M-6-6 6 6M6-6-6 6', 'M0-7V7M-7 0H7', 'M-7 5-3-6 1 5 5-6 9 5'][i % 4]}"/>`).join('')}</g>` + words(8, 140, 40, 36, c.text, `stroke="${c.bg}" stroke-width="6" paint-order="stroke" stroke-linejoin="round"`) + bar(112, 86, 40, 3, c.text) + button(8, 82),
      posters: () => words(70, 82, 22, 42, c.text) + [[8, 10, c.text], [28, 18, two], [48, 28, red]].map(([x, y, fill]) => bar(x, y, 17, 46, fill) + bar(x, y + 49, 12, 2, c.text)).join('') + bar(116, 72, 36, 2.6, red) + bar(124, 82, 28, 9, red),
      threads: () => words(40, 80, 28, 34, c.text) + bar(62, 68, 36, 2.4, c.text) + bar(118, 88, 34, 2.4, c.text) + button(8, 84),
      countdown: () => words(30, 100, 22, 32, c.text) + [44, 63, 82, 101].map(x => `<rect x="${x}" y="47" width="16" height="15" rx="3" fill="none" stroke="${c.text}" stroke-width=".7"/>${bar(x + 4, 51, 8, 5, red)}`).join('') + `<g transform="rotate(5 80 82)">${bar(-10, 77, 180, 10, c.text)}</g><g transform="rotate(-5 80 82)">${bar(-10, 77, 180, 10, two)}${[10, 50, 90, 130].map(x => bar(x, 80.5, 26, 3, ink(two))).join('')}</g>`,
      ribs: () => { const one = P.flat(page.event.title) || 'שם', size = Math.min(26, 124 / P.widthOf(f, one)); return bar(12, 6, 136, 94, c.bg) + [0, 45, 90, 135].map(a => `<path d="M134 11V27" stroke="${c.text}" stroke-width="2" transform="rotate(${a} 134 19)"/>`).join('') + bar(18, 13, 30, 2.4, c.text) + bar(70, 13, 34, 2.4, c.text) + `<text x="${142 - P.widthOf(f, one) * size / 2}" y="54" font-size="${size}" fill="${c.text}" ${face.replace(/font-weight="\d+"/, `font-weight="${f.weights[0]}"`)}>${esc(one)}</text>` + (scene ? `<svg x="18" y="60" width="124" height="28" viewBox="18 60 124 28"><image href="${scene}" width="160" height="100" preserveAspectRatio="none"/></svg>` : bar(18, 60, 124, 28, two)) + bar(116, 91, 26, 9, c.text); },
      program: () => `<path d="M0 11H160" stroke="${c.text}" stroke-width=".5" opacity=".5"/><text x="${152 - P.widthOf(f, '17') * 7.5}" y="28" font-size="15" fill="${red}" ${face}>${(page.event.date || '2027-01-17').slice(8, 10)}</text>` + bar(8, 17, 30, 2.4, c.text) + words(24, 112, 50, 38, c.text) + bar(56, 77, 48, 2.4, c.text) + bar(64, 85, 32, 9, red),
      dusk: () => `<defs><linearGradient id="m-sun" x2="0" y2="1"><stop stop-color="#fff" stop-opacity=".8"/><stop offset="1" stop-color="${red}" stop-opacity="0"/></linearGradient></defs><circle cx="80" cy="34" r="24" fill="url(#m-sun)"/>` + words(20, 120, 34, 38, c.text) + bar(116, 82, 36, 2.6, c.text) + `<rect x="8" y="78" width="30" height="10" rx="4" fill="${c.text}"/><path d="M0 100V98a8 8 0 0 1 8-6H152a8 8 0 0 1 8 6V100z" fill="${c.bg}"/>`,
      apart: () => bar(8, 6, 144, 88, red) + lines.slice(0, 3).map((line, i, all) => { const step = 60 / all.length, size = Math.min(step * 0.9, 78 / P.widthOf(f, line)), left = i % 2 ? 14 : 146 - P.widthOf(f, line) * size; return `<text x="${left + P.widthOf(f, line) * size / 2}" y="${14 + step * (i + 0.76)}" text-anchor="middle" font-size="${size}" fill="${ink(red)}" ${face}>${esc(line)}</text>`; }).join('') + `<g transform="translate(80 45)" fill="${two}">${[0, 60, 120, 180, 240, 300].map(a => `<path transform="rotate(${a})" d="M0-1C3-5 3-13 0-18C-3-13-3-5 0-1Z"/>`).join('')}</g>` + bar(14, 78, 132, 1, ink(red)) + bar(110, 83, 36, 4, ink(red)) + `<rect x="14" y="82" width="28" height="9" rx="3" fill="${ink(red)}"/>`,
      steps: () => lines.slice(0, 3).map((line, i, all) => { const step = 52 / all.length, size = Math.min(step * 0.8, 74 / P.widthOf(f, line)); return `<text x="${152 - [6, 40, 22][i] - P.widthOf(f, line) * size / 2}" y="${12 + step * (i + 0.8)}" text-anchor="middle" font-size="${size}" fill="${c.text}" ${face} ${halo}>${esc(line)}</text>`; }).join('') + `<circle cx="30" cy="42" r="15" fill="${scene ? c.bg : red}" fill-opacity="${scene ? 0.5 : 1}" stroke="${c.text}" stroke-width=".8"/>` + bar(112, 86, 40, 4, c.text) + bar(66, 86, 32, 3, c.text) + `<rect x="8" y="82" width="28" height="10" rx="3" fill="${c.go}"/>`,
      banner: () => words(8, 144, 26, 34, c.text, halo) + [118, 72, 8].map(x => bar(x, 48, 34, 2.6, c.text)).join('') + bar(112, 66, 40, 4, c.text) + bar(124, 73, 28, 4, c.text) + `<rect x="124" y="84" width="28" height="10" rx="3" fill="${c.go}"/>` + bar(8, 58, 38, 36, red) + bar(14, 64, 18, 14, ink(red)) + bar(14, 84, 22, 3, ink(red)),
      split: () => bar(70, 0, 90, 100, red) + words(76, 78, 50, 60, ink(red)) + bar(16, 38, 40, 5, c.text) + bar(20, 50, 32, 3, c.text) + bar(24, 57, 24, 3, c.text) + button(22, 68)
    }[hero];
    return `<svg class="art" viewBox="0 0 160 100" aria-hidden="true" direction="ltr"><rect width="160" height="100" fill="${c.bg}"/>${scene ? `<image href="${scene}" width="160" height="100" preserveAspectRatio="none"/>${hero === 'flyer' ? bar(0, 0, 80, 100, c.bg) : ''}` : back}${front()}</svg>`;
  }
  let addAfter = ''; // where the next added section goes
  const isAdded = key => P.ADDED.includes(key), isSection = key => !!sectionOf(key);
  // Changes asked for in words (api/_lib/page-assistant.js).
  const IDEAS = ['תעשה את הדף יותר פסיכדלי', 'תכתוב מחדש את הטקסט על האירוע, קצר יותר', 'תסדר את התקנון בנקודות ברורות', 'רקע אחר לחלק של הכרטיסים', 'רקע חי אחר', 'תוסיף חלק על חניה', 'כותרות גדולות יותר'];
  const AI_WHY = {
    off: 'העריכה עם AI עדיין לא מחוברת. צריך להגדיר את ANTHROPIC_API_KEY ב־Vercel.', limit: 'הגעתם למספר הבקשות המרבי להיום. אפשר להמשיך לערוך ידנית, ולנסות שוב מחר.', failed: 'הבקשה לא הצליחה. נסו שוב, אולי במילים אחרות.'
  };
  let draft = '', asking = false, aiOn = '', aiCard = null, aiElement = ''; // what's being typed, whether an answer is on its way, and the section and card it's about
  // The card that was last clicked: { path, name }, with the name that its color goes by.
  let card = null;
  const cardAt = el => {
    const item = el.closest('[data-item]')?.dataset.item, artist = el.closest('[data-artist]')?.dataset.artist;
    if (item) { const [key, i] = item.split('.'); return { path: `card.${item}`, name: sectionOf(key)?.items[i]?.name || '', section: key }; }
    return artist !== undefined && page.artists[artist] ? { path: `card.lineup.${artist}`, name: page.artists[artist].name, section: 'lineup' } : null;
  };
  const asks = []; // { prompt, reply, bad, at }, newest first; at: how long the history was right after the change
  async function ask(prompt) {
    if (!prompt.trim() || asking) return;
    asking = true;
    draft = prompt;
    status('ה־AI עובד על הבקשה');
    showPanel();
    let result = null;
    try {
      const { title, tagline, description, extraTitle, extraText, rules } = page.event;
      const res = await fetch('/api/page-assistant', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt, before: asks.filter(a => !a.bad).slice(0, 6).map(a => a.prompt).reverse(), page: { event: { title, tagline, description, extraTitle, extraText, rules }, design: { ...page.design, colors: flyerColors() || page.design.colors }, artists: page.artists.map(a => a.name), hasFlyer: !!page.flyerUrl, section: aiOn, card: aiCard, element: aiElement } })
      });
      result = res.ok ? await res.json() : null;
    } catch { /* told below */ }
    asking = false;
    const { answer, reason } = result || {};
    if (!answer) { asks.unshift({ prompt, reply: AI_WHY[reason] || AI_WHY.failed, bad: true }); status('הבקשה לא בוצעה', true); showPanel(); return; }
    writing?.blur();
    const next = EventChanges.apply({ ...page, colors: flyerColors() }, answer.changes);
    if (next.done) {
      remember('');
      Object.assign(page, { design: next.design, event: next.event });
      touch(['design', 'title', 'description', 'details']);
    } else status(Object.keys(changed).length ? 'יש שינויים שלא נשמרו' : '');
    // It says it's done only when something was really changed.
    asks.unshift({ prompt, reply: answer.reply && (next.done || !answer.changes.length) ? answer.reply : next.done ? 'בוצע.' : 'לא הצלחתי לעשות את זה. נסו לנסח אחרת.', at: next.done ? past.length : 0 });
    asks.length = Math.min(asks.length, 20);
    draft = '';
    showPanel();
  }
  const isTemplate = t => Object.entries(t.flyer).every(([key, value]) => (key === 'side' && t.flyer.place !== 'side') || page.design.flyer[key] === value) && page.design.width === t.width;
  function miniPage(t) {
    const pic = `<div class="pic">${page.flyerUrl ? `<img src="${esc(page.flyerUrl)}" alt="">` : '<b></b>'}</div>`;
    const lines = n => `<div>${'<i></i>'.repeat(n)}</div>`;
    const { place, side } = t.flyer;
    return `<span class="mini${place === 'side' ? '' : ' is-column'}${t.width <= 600 ? ' is-wide' : ''}">${place === 'below' ? lines(2) + pic : place === 'top' ? pic + lines(3) : side === 'start' ? pic + lines(t.flyer.sticky ? 8 : 3) : lines(t.flyer.sticky ? 8 : 3) + pic}</span>`;
  }
  // Everything that can be hidden, by where it is on the page.
  const SHOWN = {
    'למעלה בדף': ['brand', 'menu', 'share', 'topBuy'], 'בפתיחה': ['flyer', 'title', 'tagline', 'when', 'hours', 'place', 'heroBuy'], 'בליינאפ': ['photos', 'names', 'notes', 'times', 'links'],
    'בכרטיסים': ['prices', 'cost', 'buyBar'], 'בשאר הדף': ['minAge', 'maps', 'phone'], 'למטה בדף': ['footer', 'footMenu', 'footInfo', 'footRights']
  };
  const PANELS = {
    ai: () => ['עריכה עם AI', group('', `<label class="field">מה לשנות בדף?<textarea data-ask dir="auto" rows="4" maxlength="1500" placeholder="לדוגמה: תעשה את הפתיחה יותר פרועה, ותוסיף חלק על חניה"${asking ? ' disabled' : ''}>${esc(draft)}</textarea></label>
        <button type="button" class="btn btn-primary btn-sm" data-send${asking ? ' disabled' : ''}>${asking ? 'עובדים על זה' : 'שליחה'}</button>
        ${aiOn && (isSection(aiOn) || aiElement) ? `<p class="hint is-on">הבקשה היא על ${aiElement ? `"${esc(elementName(aiElement))}" ב${esc(aiOn === 'intro' ? 'פתיחה' : aiOn === 'brand' ? 'חלק העליון' : aiOn === 'foot' ? 'חלק התחתון' : name(aiOn))}` : aiCard ? `הכרטיס "${esc(aiCard.name)}"` : `החלק "${esc(name(aiOn))}"`}. <button type="button" class="link-btn" data-ai-all>על כל הדף</button></p>` : ''}
        <p class="hint">השינויים מופיעים מיד בדף ונשמרים רק כשלוחצים על "שמירה".</p>`)
      + (asks.length ? group('', `<div role="log" aria-label="הבקשות שלכם"><ul class="asks">${asks.map((a, i) => `<li><p class="ask">${esc(a.prompt)}</p><p class="answer${a.bad ? ' is-bad' : ''}">${esc(a.reply)}</p>${a.at && i === 0 && a.at === past.length ? '<button type="button" class="link-btn" data-ai-undo>ביטול השינוי הזה</button>' : ''}</li>`).join('')}</ul></div>`) : '')
      + group('רעיונות', `<div class="chips">${IDEAS.map(idea => `<button type="button" class="tool" data-idea>${idea}</button>`).join('')}</div>`)],
    layout() {
      const { flyer } = page.design, showing = page.flyerUrl && get('show.flyer');
      const more = templates.length ? group('עוד סגנונות', `<div class="cards is-art">${templates.map(t => `<button type="button" data-kit="${t.id}" ${pressed(page.design.kit === t.id)}>${art(t.hero, page.flyerUrl ? { motif: t.motif, scene: t.scene, shape: t.shape, ground: t.ground, palette: t.palette, drawing: t.drawing } : t)}${esc(t.label)}</button>`).join('')}</div>`) : '';
      const kits = group('סגנון האתר', `<div class="cards is-art">${Object.entries(P.KITS).filter(([key, kit]) => (!kit.old || page.design.kit === key) && (kit.hero !== 'flyer' || page.flyerUrl)).map(([key, kit]) => `<button type="button" data-kit="${key}" ${pressed(page.design.kit === key)}>${art(kit.look && page.flyerUrl ? 'beside' : kit.hero, page.flyerUrl ? { motif: kit.motif, scene: kit.scene, shape: kit.shape, ground: kit.ground, palette: kit.palette } : kit)}${kit.label}</button>`).join('')}</div>
        <p class="hint">סגנון מחליף את הפתיחה, הכותרות והעיצוב של כל החלקים. ${page.flyerUrl ? 'כולם משתמשים רק בצבעים של הפלייר, כל אחד בסידור אחר. הטקסטים נשארים.' : 'הטקסטים נשארים.'}</p>`);
      const use = page.flyerUrl ? group('הפלייר עצמו', `<div class="field"><div class="segmented" role="group" aria-label="איפה מופיע הפלייר"><button type="button" data-use="style" ${pressed(!showing && page.design.hero !== 'flyer')}>בלי הפלייר</button><button type="button" data-use="hero" ${pressed(!showing && page.design.hero === 'flyer')}>בתוך הפתיחה</button><button type="button" data-use="show" ${pressed(showing)}>לצד כל הדף</button></div></div>${!showing && page.design.hero === 'flyer' ? segments('flyer.side', P.SIDES, 'צד במחשב') : ''}`)
        : group('יש פלייר?', '<p class="hint">ניקח ממנו צבעים, גופנים וסגנון, או נציג אותו עצמו בדף.</p><button type="button" class="btn btn-ghost btn-sm" data-image="flyer">הוספת פלייר</button>');
      const looksOfPage = inCat('opening', showing ? '' : group('הפתיחה', `${designButton('intro')}<div class="cards is-art">${Object.entries(P.HEROES).filter(([key]) => key !== 'flyer' || page.flyerUrl).map(([key, label]) => `<button type="button" data-set="design.hero" data-value="${key}" ${pressed(page.design.hero === key)}>${art(key, { motif: page.design.motif, scene: page.design.scene })}${label}</button>`).join('')}</div>`) + (page.design.hero === 'drawn' && page.design.drawing ? group('הציור', segments('drawing.place', EventDrawing.PLACES, 'איפה הציור') + '<button type="button" class="btn btn-ghost btn-sm" data-draw>ציור אחר</button><p class="hint">כל לחיצה ממציאה ציור חדש בצבעים של הדף.</p>') : ''));
      const again = group('עיצוב מחדש', `<label class="field">מילות מפתח, 5 עד 10, עם פסיקים<input data-words value="${esc(page.design.keywords.join(', '))}" dir="auto" maxlength="320" placeholder="טכנו, חוף, זריחה, צעיר, פרוע"></label>
        <button type="button" class="btn btn-ghost btn-sm" data-read>${page.flyerUrl ? 'עיצוב לפי הפלייר והמילים' : 'עיצוב לפי המילים'}</button><p class="hint">הטקסטים והסדר נשארים. אפשר לחזור אחורה עם "ביטול".</p>`);
      return ['תבנית', inCat('style', kits + more) + inCat('opening', use) + looksOfPage + inCat('opening', showing ? group('איך מציגים את הפלייר', `<div class="cards">${Object.entries(P.TEMPLATES).map(([key, t]) => `<button type="button" data-template="${key}" ${pressed(isTemplate(t))}>${miniPage(t)}${t.label}</button>`).join('')}</div>`)
        + group('הפלייר', segments('flyer.place', P.PLACES, 'מיקום')
          + (flyer.place === 'side' ? segments('flyer.side', P.SIDES, 'צד') + toggle('flyer.sticky', 'נשאר במקום בזמן הגלילה') : '')
          + slider('flyer.size', 'גודל', 20, 100, 1, '%')
          + (flyer.place === 'side' ? '<p class="hint">בטלפון אין מקום לשניהם, ולכן הפלייר מופיע שלם למעלה והשאר אחריו.</p>' : ''))
        : '')
        + inCat('page', (showing ? '' : group('מבנה הדף', `<div class="cards" role="group" aria-label="מבנה הדף">${Object.entries(P.PLANS).map(([key, label]) => `<button type="button" data-set="design.plan" data-value="${key}" ${pressed(P.planOf(page.design.plan, page.design.hero) === key)}>${sketch('plan', key)}${label}</button>`).join('')}</div><p class="hint">כך הדף בנוי במחשב. בטלפון יש תמיד טור אחד.${P.planOf('halves', page.design.hero) === 'halves' ? '' : ' לפתיחה שבחרתם אין גרסה צמודה, ובמקומה יוצגו קופסאות.'}</p>`)) + group('כל הדף', segments('design.align', P.ALIGNS, 'יישור הטקסט') + slider('design.gap', 'רווח בין החלקים', 16, 200, 4, '') + slider('design.width', 'רוחב הדף', 520, 1320, 20, ''))) + inCat('words', again)];
    },
    sections() {
      const list = page.design.sections;
      return ['חלקים', group('', `<p class="hint">לחצו על חלק כדי לערוך אותו. הסדר כאן הוא הסדר בדף.</p>
        <ul class="parts"><li><button type="button" class="part-open" data-open="brand">למעלה בדף: תפריט, לוגו וכפתור</button></li><li><button type="button" class="part-open" data-open="intro">פתיחה: שם, תאריך ומקום</button></li></ul>
        <ul class="parts" id="partList">${list.map((s, i) => `<li data-key="${s.key}" draggable="true"${s.on ? '' : ' class="is-off"'}><span class="part-grip" aria-hidden="true">${ICONS.grip}</span><button type="button" class="part-open" data-open="${s.key}">${esc(name(s.key))}${s.on ? '' : ' (מוסתר)'}</button>
          <button type="button" class="icon-btn icon-btn-xs" data-move="-1" data-key="${s.key}" aria-label="${esc(name(s.key))}: למעלה" title="למעלה"${i ? '' : ' disabled'}>${ICONS.up}</button>
          <button type="button" class="icon-btn icon-btn-xs" data-move="1" data-key="${s.key}" aria-label="${esc(name(s.key))}: למטה" title="למטה"${i < list.length - 1 ? '' : ' disabled'}>${ICONS.down}</button>
          <button type="button" class="icon-btn icon-btn-xs" data-toggle="${s.key}" aria-label="${esc(name(s.key))}: ${s.on ? 'הסתרה' : 'הצגה'}" title="${s.on ? 'הסתרה' : 'הצגה'}">${s.on ? ICONS.eye : ICONS.eyeOff}</button></li>`).join('')}</ul>
        <ul class="parts"><li${page.design.footer.on ? '' : ' class="is-off"'}><button type="button" class="part-open" data-open="foot">למטה בדף: שם, קישורים וזכויות${page.design.footer.on ? '' : ' (מוסתר)'}</button></li></ul>
        `)
        + group('', `<button type="button" class="link-btn" data-titles>${list.some(s => s.title) ? 'הסתרת כל הכותרות' : 'הצגת כל הכותרות'}</button>`)];
    },
    design() {
      const d = page.design, gradient = d.background !== 'solid', showing = page.flyerUrl && get('show.flyer');
      return ['עיצוב', inCat('colors', group('צבעי הדף', `${looks.length ? `<div class="looks" role="group" aria-label="רקעים שמתאימים לפלייר">${looks.map((look, i) => { const w = Flyer.wear(d, look), c = P.colorsFor(P.cleanDesign(w)); return `<button type="button" data-look="${i}" ${pressed(d.background === look.background && d.palette.bg === look.bg && (d.background === 'solid' || d.palette.bg2 === look.bg2))} aria-label="סידור ${i + 1} של צבעי הפלייר" style="background:linear-gradient(90deg,${c.tones[1] || c.tones[0]} 14%,${c.tones[0]} 14% 28%,${c.bg} 28%);color:${c.accent}">אב</button>`; }).join('')}</div><p class="hint">הצבעים של הפלייר בדיוק כמו שהם, בסידורים שונים</p>` : ''}
        ${page.flyerUrl ? '' : `<div class="looks" role="group" aria-label="צבעים מוכנים">${Object.entries(P.KITS).map(([key, { palette }]) => { const c = P.colorsFor(P.cleanDesign({ flyer: {}, palette })); return `<button type="button" data-colors="${key}" ${pressed(['bg', 'text', 'accent'].every(k => page.design.palette[k] === palette[k]))} aria-label="צבעים: ${P.KITS[key].label}" style="background:linear-gradient(90deg,${c.tones[1]} 18%,${c.bg} 18%);color:${c.accent}">אב</button>`; }).join('')}</div><p class="hint">סט צבעים מוכן</p>`}
        ${segments('design.background', P.BACKGROUNDS, 'צבע אחד, או מעבר בין שניים')}
        <div class="colors">${color('palette.bg', gradient ? 'צבע ראשון' : 'צבע הרקע')}${gradient ? color('palette.bg2', 'צבע שני') : ''}</div>`)
        + group('צבעי הטקסט וההדגשות', `<div class="colors">${color('palette.text', 'טקסט')}${color('palette.accent', 'הדגשה')}${color('palette.second', 'צבע נוסף', page.design.palette.second || page.design.palette.text)}</div><p class="hint">צבע ההדגשה הוא של שמות האמנים, הכפתורים והכותרות הצבועות. הצבע הנוסף מתחלף איתו במשבצות וברצועות. אם צבע קשה לקריאה על הרקע, הדף מתאים אותו מעט.</p>`)
        ) + inCat('back', (showing ? group('רקע חי', '<p class="hint">רקע חי מופיע כשהפלייר לא נמצא לצד כל הדף. משנים את זה תחת "תבנית", בפתיחה.</p>') : group('רקע חי', `<div class="scenes" role="group" aria-label="רקע חי">${Object.entries(P.SCENES).map(([key, label]) => `<button type="button" data-set="design.scene" data-value="${key}" ${pressed(page.design.scene === key)}>${key === 'none' ? '<span></span>' : `<img src="${EventScene.picture(key, P.sceneColors(page.design, P.colorsFor(page.design), key), 160, 100)}" alt="">`}${label}</button>`).join('')}</div>
          <p class="hint">הרקע מאחורי הפתיחה ובין החלקים. הטקסטים תמיד על משטח אחיד, כדי שיהיה קל לקרוא.</p>${page.design.scene === 'none' ? '' : segments('design.edge', P.EDGES, 'איך המשטח נגמר')}${toggle('design.blend', 'מעברי צבע במשבצות')}`))
        + (page.design.scene !== 'none' && !showing ? '' : group('דוגמה ברקע', `<div class="chips" role="group" aria-label="דוגמה ברקע">${Object.entries(P.MOTIFS).map(([key, label]) => `<button type="button" class="tool" data-set="design.motif" data-value="${key}" ${pressed(page.design.motif === key)}>${label}</button>`).join('')}</div>`)))
        + inCat('fonts', group('הכותרות של כל החלקים', `<div class="chips" role="group" aria-label="הכותרות של כל החלקים">${Object.entries(P.TITLES).map(([key, label]) => `<button type="button" class="tool" data-set="design.titles" data-value="${key}" ${pressed(page.design.titles === key && (page.design.allTitles || !page.design.sections.some(s => s.skin)))}>${label}</button>`).join('')}</div>`))
        + inCat('fonts', group('גופן הכותרות', fontCards('font')) + group('גופן האמנים והתאריך', fontCards('namesFont')))
        + inCat('corners', group('', segments('design.shape', P.SHAPES, 'פינות של כפתורים ומשבצות')))];
    },
    add() {
      const hidden = page.design.sections.filter(s => !s.on), room = P.ADDED.some(key => !sectionOf(key));
      return ['הוספת חלק', group('חלק חדש', room ? `<div class="cards">${Object.entries(NEW_PARTS).map(([key, part]) => `<button type="button" data-new="${key}">${sketch('added', key)}${part.label}</button>`).join('')}</div>` : '<p class="hint">הגעתם למספר המרבי של חלקים חדשים. מחקו אחד כדי להוסיף אחר.</p>')
        + (hidden.length ? group('חלקים מוסתרים', hidden.map(s => `<button type="button" class="btn btn-ghost btn-sm" data-toggle="${s.key}">${esc(name(s.key))}: הצגה</button>`).join('')) : '')];
    },
    images: () => ['תמונות', (P.PICTURES[page.design.hero] ? group('תמונה בפתיחה', picture('section:opening', page.images.opening) + '<p class="hint">תמונה חזקה אחת היא מה שהופך את הדף הזה למקצועי: צילום של אומן, קהל או רגע מהאירוע. תמונה של דמות עם רקע שקוף (PNG) תעמוד לפני השם. בלי תמונה תופיע התמונה הראשונה מהליינאפ.</p>') : '') + group('פלייר', picture('flyer', page.flyerUrl) + (page.flyerUrl ? '<button type="button" class="link-btn" data-read>עיצוב הדף מחדש לפי הפלייר</button>' : '')) + group('לוגו', picture('logo', page.logoUrl))
      + group('תמונות של אמנים', '<p class="hint">מוסיפים ומחליפים אותן בתוך הליינאפ.</p><button type="button" class="btn btn-ghost btn-sm" data-open="lineup">לליינאפ</button>')],
    settings: () => ['הגדרות', inCat('details', group('כתובת הדף', field('page.slug', 'השם שבקישור', 'dir="ltr" maxlength="60" autocapitalize="none" spellcheck="false"') + '<p class="hint">אותיות באנגלית קטנות, ספרות ומקפים. אחרי שינוי, קישורים ששלחתם קודם יפסיקו לעבוד, גם קישורים לכרטיסים.</p>')
      + group('פרטים', field('page.producerName', 'שם ההפקה', 'dir="auto" maxlength="100"') + field('event.contactPhone', 'טלפון לשאלות (לא חובה)', 'type="tel" dir="ltr" maxlength="30"') + field('event.minAge', 'גיל מינימלי', 'type="number" min="0" max="99" placeholder="ללא הגבלה"'))
      ) + inCat('shown', Object.entries(SHOWN).map(([title, keys]) => group(title, keys.map(key => toggle(`show.${key}`, P.ELEMENTS[key])).join(''))).join('') + group('', '<p class="hint">חלקים שלמים מסתירים תחת "חלקים". מחיר, גיל מינימלי ותקנון מופיעים תמיד בטופס ההזמנה, גם כשהם מוסתרים בדף.</p>'))],
    brand() {
      const { header, stickyTop } = page.design, ink = P.headerOf(page.design).color;
      return ['למעלה בדף', inCat('content', group('', toggle('design.stickyTop', 'נשאר למעלה בזמן הגלילה') + toggle('show.menu', 'תפריט לחלקי הדף') + toggle('show.share', 'כפתור שיתוף') + toggle('show.brand', 'לוגו או שם') + (page.logoUrl ? '' : segments('design.brandName', P.BRANDS, 'אין לוגו. מה יופיע?')))
        + (page.logoUrl ? '' : group('השם למעלה', area('brand.text', page.design.brandName === 'event' ? 'שם האירוע' : 'שם ההפקה', 2, 100) + typeTools('brand') + MARK_HINT)) + group('לוגו', picture('logo', page.logoUrl)))
        + inCat('look', group('עיצוב הפס', toggle('header.bg', 'צבע רקע משלו') + `<div class="colors">${header.bg ? color('header.bg', 'רקע') : ''}${color('header.color', 'תפריט ושם', ink)}</div>${header.color ? '<button type="button" class="link-btn" data-clear="header.color">חזרה לצבע הטקסט של הדף</button>' : ''}`
          + toggle('header.line', 'קו דק מתחת') + slider('header.height', 'גובה', 48, 160, 2, '', header.height ?? (stickyTop ? 68 : 84)) + segments('header.place', P.HEADER_PLACES, 'מיקום הלוגו או השם')
          + (page.logoUrl ? slider('header.logo', 'גודל הלוגו', 24, 130, 2, '', header.logo ?? 52) : ''))
        ) + inCat('button', buttonGroup('topBuy', 'show.topBuy'))];
    },
    foot() {
      const { footer } = page.design, look = P.footerOf(page.design), own = footer.bg || footer.color;
      if (!footer.on) return ['למטה בדף', group('', `<p class="hint">החלק התחתון מוסתר.</p>${toggle('footer.on', 'להציג את החלק התחתון')}`)];
      return ['למטה בדף', inCat('content', group('', toggle('footer.on', 'להציג את החלק התחתון') + ['footer', 'footMenu', 'footInfo', 'phone', 'footRights'].map(key => toggle(`show.${key}`, P.ELEMENTS[key])).join(''))
        + group('משפט משלכם', area('footer.text', 'טקסט', 3, 600) + typeTools('footer.text')) + (!page.logoUrl || footer.layout === 'giant' ? group('השם', '<p class="hint">את השם עצמו משנים בהגדרות.</p>' + typeTools('footer.name')) : '')
        + group('קישורים', footer.links.map((l, i) => `<div class="item-edit" data-row="footlink.${i}">${field(`footlink.${i}.name`, 'מה כתוב', 'dir="auto" maxlength="40" placeholder="אינסטגרם"')}${field(`footlink.${i}.url`, 'כתובת', 'dir="ltr" inputmode="url" maxlength="500" placeholder="instagram.com/..."')}<button type="button" class="link-btn" data-unlink="${i}">הסרת הקישור</button></div>`).join('')
          + (footer.links.length < P.MAX_LINKS ? '<button type="button" class="btn btn-ghost btn-sm" data-link-more>הוספת קישור</button>' : '')))
        + inCat('look', group('סידור', segments('footer.layout', P.FOOTERS, 'איך זה מסודר') + slider('footer.space', 'גובה', 12, 160, 4, '', footer.space ?? 44) + toggle('footer.line', 'קו דק מעל'))
          + group('צבעים', fillPicker('footer.bg', footer.bg, look.fill, 'רקע') + (footer.bg?.includes(',') ? segments('footer.turn', P.TURNS, 'כיוון המעבר') : '') + `<div class="colors">${color('footer.color', 'טקסט', look.color)}</div>${own ? '<button type="button" class="link-btn" data-foot-plain>חזרה לצבע של החלק העליון</button>' : '<p class="hint">כרגע בצבע של החלק העליון, ומשתנה יחד איתו.</p>'}`))];
    },
    intro: () => ['פתיחה', inCat('content', group('שם האירוע', toggle('show.title', 'להציג את שם האירוע') + area('event.title', 'שם האירוע', 2, 120) + typeTools('title') + MARK_HINT)
      + group('שורת משנה', toggle('show.tagline', 'להציג') + area('event.tagline', 'טקסט', 2, 160) + typeTools('tagline')))
      + inCat('details', group('תאריך ושעה', toggle('show.when', 'להציג') + (get('show.when') ? dateFormats() + (page.event.time ? toggle('show.hours', 'גם שעה') : '') + typeTools('when') : '')) + group('מקום', toggle('show.place', 'להציג') + typeTools('place') + '<p class="hint">תאריך, שעה ומקום משנים בעמוד האירוע באפליקציה.</p>'))
      + inCat('button', buttonGroup('heroBuy', 'show.heroBuy'))]
  };
  const name = key => (key === 'extra' && page.event.extraTitle) || (isAdded(key) && (sectionOf(key)?.heading || 'חלק חדש')) || P.SECTIONS[key];
  // Every way to write the date, shown with this event's own date.
  const dateFormats = () => `<div class="dates" role="group" aria-label="איך לכתוב את התאריך">${P.DATE_FORMATS.map(format => `<button type="button" data-set="design.dateFormat" data-value="${format}" ${pressed(page.design.dateFormat === format)}>${esc(P.eventDates(page.event, format))}</button>`).join('')}</div>`;
  const designButton = key => `<button type="button" class="btn btn-primary btn-sm" data-designs="${key}">${key === 'intro' ? 'החלפת הפתיחה' : 'החלפת העיצוב'}</button>`;
  const NEW_PARTS = {
    text: { label: 'כותרת וטקסט', layout: 'text' }, image: { label: 'תמונה וטקסט', layout: 'text' },
    beside: { label: 'תמונה לצד טקסט', layout: 'beside' }, words: { label: 'מילים גדולות', layout: 'words' }, link: { label: 'טקסט וכפתור לקישור', layout: 'text' }
  };
  const fontCards = key => `<div class="fonts" role="group">${Object.entries(P.FONTS).map(([value, f]) => `<button type="button" data-set="design.${key}" data-value="${value}" ${pressed(page.design[key] === value)}><b style="font-family:${[f.latin, f.title].filter(Boolean).map(n => `'${n}'`).join(',')}">לילה Night</b><span>${f.label}</span></button>`).join('')}</div>`;
  const picture = (kind, url) => `<div class="picture">${url ? `<img src="${esc(url)}" alt="${kind === 'logo' ? 'הלוגו' : 'הפלייר'}">` : ''}<div class="button-pair"><button type="button" class="btn btn-ghost btn-sm" data-image="${kind}">${url ? 'החלפה' : 'הוספה'}</button>${url ? `<button type="button" class="link-btn" data-remove="${kind}">הסרה</button>` : ''}</div></div>`;

  function sectionPanel(key) {
    const s = sectionOf(key);
    const heading = key === 'extra' ? 'event.extraTitle' : `section.${key}.heading`;
    // Whether the title shows comes first, and with it everything about how the title looks.
    let html = inCat('content', group('כותרת', toggle(`section.${key}.title`, 'להציג את הכותרת') + (s.title ? area(heading, 'טקסט הכותרת', 2, 80, P.HEADINGS[key] || 'כותרת') + typeTools(`${key}.title`) : '')));
    html += inCat('template', group('עיצוב החלק', `${designButton(key)}${s.skin ? `<p class="hint">עכשיו: ${P.ART[s.skin]}</p>` : ''}`) + group('סידור פשוט', `<div class="cards" role="group" aria-label="תבנית">${Object.entries(P.layoutsOf(key)).map(([value, label]) => `<button type="button" data-set="section.${key}.layout" data-value="${value}" ${pressed(!s.skin && s.layout === value)}>${sketch(isAdded(key) ? 'added' : key, value)}${label}</button>`).join('')}</div>
      ${key === 'lineup' && ['photos', 'cards'].includes(s.layout) ? slider('section.lineup.columns', 'אמנים בשורה', 2, 6, 1, '') + (s.layout === 'photos' ? segments('section.lineup.photo', P.PHOTOS, 'צורת התמונה') : '') : ''}`));
    if (P.ITEMS.includes(key)) html += inCat('content', (s.sample ? group('', `<p class="hint is-on">אלה דוגמאות שלנו. הקונים יראו את החלק הזה רק אחרי שתשנו אותן או תאשרו שהן נכונות.</p><button type="button" class="btn btn-primary btn-sm" data-approve="${key}">זה נכון, להציג לקונים</button>`) : '')
      + group(key === 'rooms' ? 'החדרים' : 'הדוכנים', `${s.items.map((item, i) => itemRow(key, item, i)).join('')}${s.items.length < P.MAX_ITEMS ? `<button type="button" class="btn btn-ghost btn-sm" data-item-add="${key}">${key === 'rooms' ? 'הוספת חדר' : 'הוספת דוכן'}</button>` : ''}`))
      + inCat('look', group('שמות', typeTools(`${key}.text`)));
    if (key === 'lineup') html += inCat('look', group('שמות האמנים', typeTools('lineup.text') + '<p class="hint">כדי לצבוע אמן אחד, סמנו את השם שלו בדף עצמו.</p>')) + inCat('content', group('אמנים', `${page.artists.map(artistRow).join('')}<button type="button" class="btn btn-ghost btn-sm" data-artist-add>הוספת אמן</button>`)
      + group('מה רואים על כל אמן', toggle('show.photos', 'תמונות') + toggle('show.names', 'שמות') + toggle('show.notes', 'שורה מתחת לשם') + toggle('show.times', 'שעות הופעה') + toggle('show.links', 'קישורים')));
    if (isAdded(key)) {
      html += inCat('content', group('טקסט', area(`section.${key}.text`, 'מה כתוב בחלק הזה', 6, 4000) + typeTools(`${key}.text`) + (s.layout === 'words' ? '<p class="hint">במילים גדולות מפרידים בין הפריטים בפסיק.</p>' : '')) + group('תמונה', picture(`section:${key}`, page.images[key]))) + inCat('look', s.layout === 'words' ? '' : blockTools(`${key}.text`))
        + inCat('button', group('כפתור לקישור', field(`section.${key}.link`, 'כתובת', 'dir="ltr" maxlength="500" placeholder="instagram.com/..." autocapitalize="none" spellcheck="false"') + field(`section.${key}.linkText`, 'מה כתוב על הכפתור', 'dir="auto" maxlength="60"') + (s.link ? buttonTools(key) : '')));
    }
    if (key === 'about') html += inCat('content', group('טקסט', area('event.description', 'על האירוע', 8, 4000) + typeTools('about.text') + MARK_HINT)) + inCat('look', blockTools('about.text'));
    if (key === 'extra') html += inCat('content', group('טקסט', area('event.extraText', 'דוכנים, אוכל, חניה או כל דבר אחר', 6, 4000) + typeTools('extra.text') + (s.layout === 'words' ? '<p class="hint">במילים גדולות מפרידים בין הפריטים בפסיק.</p>' : ''))) + inCat('look', s.layout === 'words' ? '' : blockTools('extra.text'));
    if (key === 'rules') html += inCat('content', group('טקסט', area('event.rules', 'תקנון', 12, 12000) + typeTools('rules.text'))) + inCat('look', blockTools('rules.text'));
    if (key === 'location') html += inCat('content', group('כתובת', `${toggle('show.maps', 'קישורי ניווט')}${typeTools('location.text')}<p class="hint">את הכתובת משנים בעמוד האירוע באפליקציה.</p>`));
    if (key === 'tickets') html += inCat('look', group('השורה של כל כרטיס', stripTools('ticket')) + group('כל הרשימה', spotTools('tickets.cards'))) + inCat('content', group('הטקסט הקטן בכרטיס', toggle('show.cost', 'להציג ממה מורכב המחיר') + (get('show.cost') ? `${field('cost.ticket', 'ליד מחיר הכרטיס', `dir="auto" maxlength="40" placeholder="${P.COST.ticket}"`)}${field('cost.fee', 'ליד העמלה', `dir="auto" maxlength="40" placeholder="${P.COST.fee}"`)}` : '') + toggle('tickets.date', 'להציג את תאריך האירוע') + toggle('tickets.until', 'להציג עד מתי מוכרים') + segments('tickets.left', P.LEFT, 'כמה כרטיסים נשארו') + `<p class="hint">${page.design.tickets.left === 'low' ? `יופיע כשיישארו ${P.FEW} כרטיסים או פחות. ` : ''}את תאריך סיום המכירה קובעים בסבב, בעמוד האירוע באפליקציה.</p>` + typeTools('ticket.text')) + group('', toggle('show.prices', 'מחירים') + '<p class="hint">המחיר בדף הוא מה שמשלמים בסך הכול, כולל דמי הרכישה אונליין. סבבים ומחירים משנים בעמוד האירוע באפליקציה.</p>')) + inCat('button', buttonGroup('order') + buyBarGroup());
    const own = P.sectionColors(page.design, s), filled = ['rooms', 'stands'].includes(key) || s.layout === 'panel' || (key === 'lineup' && ['cards', 'strips'].includes(s.layout)) || (key === 'rules' && s.layout === 'grid');
    html += inCat('look', group('צבעים של החלק', `${fillPicker(`section.${key}.bg`, s.bg, own.bg, 'רקע החלק', 'בלי')}${filled ? fillPicker(`section.${key}.tile`, s.tile, own.tones[0], 'כל הכרטיסים', 'כמו בדף') : ''}
      ${[s.bg, s.tile, ...(s.items || []).map(i => i.color), ...Object.values(s.cards || {})].some(f => f?.includes(',')) ? segments(`section.${key}.turn`, P.TURNS, 'כיוון מעבר הצבע') : ''}
      <p class="hint">הטקסט מתאים את עצמו לצבע שבחרתם.${P.ITEMS.includes(key) || (key === 'lineup' && s.layout === 'cards') ? ' לכל כרטיס אפשר לבחור צבע משלו ברשימה, תחת "תוכן".' : ''}</p>`));
    html += inCat('place', group('מיקום ורווח', segments(`section.${key}.align`, { '': 'כמו בדף', ...P.ALIGNS }, 'יישור') + slider(`section.${key}.space`, 'רווח מעל החלק', 0, 240, 4, '', s.space ?? page.design.gap) + (s.on ? wideTools({ section: key }, `section.${key}.wide`, s.wide) : '') + (narrow.matches ? '' : '<p class="hint">אפשר גם לגרור בדף את הידיות שבצדדים של מה שבחרתם: כותרת, טקסט, רשימה, כפתור או חלק שלם.</p>'))
      + group('', `<button type="button" class="btn btn-ghost btn-sm" data-toggle="${key}">${s.on ? 'הסתרת החלק מהדף' : 'הצגת החלק בדף'}</button>${isAdded(key) ? `<button type="button" class="link-btn is-bad" data-delete="${key}">מחיקת החלק</button>` : ''}${key === 'rules' && s.on ? '<p class="hint">גם כשהתקנון מוסתר, הקונים קוראים ומאשרים אותו בטופס ההזמנה.</p>' : ''}`));
    return html;
  }
  // The color of one card, beside its name in the list.
  const cardPicker = (path, chosen, s, i) => fillPicker(path, chosen, P.cardColor(page.design, s, i, chosen), 'צבע הכרטיס', 'כמו השאר');
  const itemRow = (key, item, i) => `<div class="item-edit" data-row="${key}.${i}">
    <input data-set="item.${key}.${i}.name" value="${esc(item.name)}" dir="auto" maxlength="80" placeholder="שם" aria-label="שם">
    <div class="artist-buttons"><button type="button" class="icon-btn icon-btn-xs" data-item-up="${key}.${i}" aria-label="${esc(item.name)}: למעלה" title="למעלה"${i ? '' : ' disabled'}>${ICONS.up}</button><button type="button" class="icon-btn icon-btn-xs" data-item-remove="${key}.${i}" aria-label="${esc(item.name)}: הסרה" title="הסרה">${ICONS.close}</button></div>
    <input data-set="item.${key}.${i}.note" value="${esc(item.note)}" dir="auto" maxlength="100" placeholder="${key === 'rooms' ? 'סגנון המוזיקה' : 'שורה קטנה'}" aria-label="שורה קטנה">
    <textarea data-set="item.${key}.${i}.text" dir="auto" rows="2" maxlength="600" placeholder="${key === 'rooms' ? 'מי מנגן שם, או משפט על המקום' : 'משפט (לא חובה)'}" aria-label="משפט">${esc(item.text)}</textarea>
    ${cardPicker(`item.${key}.${i}.color`, item.color, sectionOf(key), i)}</div>`;
  const artistRow = (a, i, all) => `<div class="artist-edit" data-row="${i}">
    <button type="button" class="artist-face" data-image="artist" data-index="${i}" aria-label="תמונה של ${esc(a.name || 'האמן')}">${a.photoDataUrl ? `<img src="${esc(a.photoDataUrl)}" alt="">` : 'הוספת תמונה'}</button>
    <input data-set="artist.${i}.name" value="${esc(a.name)}" dir="auto" maxlength="100" placeholder="שם האמן" aria-label="שם האמן">
    <div class="artist-buttons"><button type="button" class="icon-btn icon-btn-xs" data-artist-up="${i}" aria-label="${esc(a.name)}: למעלה" title="למעלה"${i ? '' : ' disabled'}>${ICONS.up}</button><button type="button" class="icon-btn icon-btn-xs" data-artist-remove="${i}" aria-label="${esc(a.name)}: הסרה" title="הסרה">${ICONS.close}</button></div>
    <div class="pair"><input data-set="artist.${i}.note" value="${esc(a.note)}" dir="auto" maxlength="120" placeholder="שורה מתחת לשם" aria-label="שורה מתחת לשם"><input type="time" data-set="artist.${i}.startTime" value="${esc(a.startTime)}" aria-label="שעת הופעה"></div>${sectionOf('lineup').layout === 'cards' ? cardPicker(`card.${i}`, sectionOf('lineup').cards[a.name], sectionOf('lineup'), i) : ''}</div>`;

  let shown = '';
  function showPanel() {
    if (!Object.hasOwn(PANELS, tab) && !isSection(tab)) tab = 'sections'; // it was just deleted, or undone
    const inSection = isSection(tab);
    const plainPanel = inSection ? null : PANELS[tab](), title = inSection ? name(tab) : plainPanel[0], html = inSection ? sectionPanel(tab) : plainPanel[1];
    const at = shown === tab ? panel.scrollTop : 0, fonts = [...panel.querySelectorAll('.fonts')].map(el => el.scrollTop);
    // Focus stays on the same control when the panel is drawn again around it.
    const f = panel.contains(document.activeElement) ? document.activeElement : null;
    const focus = f && ['data-set', 'data-value', 'data-size', 'data-bsize', 'data-ssize', 'data-by', 'data-list', 'data-blend', 'data-fill', 'data-at', 'data-template', 'data-look', 'data-toggle', 'data-key', 'data-move'].filter(a => f.hasAttribute(a) && !(a === 'data-value' && f.matches('.is-bold, .is-deep'))).map(a => `[${a}="${CSS.escape(f.getAttribute(a))}"]`).join('');
    panel.innerHTML = `<div class="panel-head"><button type="button" class="panel-pull" data-pull aria-expanded="${$('editorMain').classList.contains('is-tall')}" aria-label="חלונית גבוהה"></button>${inSection || ['intro', 'brand', 'foot', 'add'].includes(tab) ? `<button type="button" class="icon-btn icon-btn-xs" data-open="sections" aria-label="חזרה לכל החלקים" title="חזרה לכל החלקים">${ICONS.back}</button>` : ''}<h2 id="panelTitle">${esc(title)}</h2>${tab === 'sections' ? '<button type="button" class="btn btn-primary btn-sm" data-add="">הוספת חלק</button>' : ''}<button type="button" class="icon-btn icon-btn-xs panel-close" data-close aria-label="סגירה">${ICONS.close}</button>${inSection || ['intro', 'brand', 'foot', 'ai'].includes(tab) ? jumpList() : ''}</div>${html}`;
    showCats();
    const c = P.colorsFor(page.design);
    panel.style.cssText = `--mini-bg:${P.backgroundCss(page.design)};--mini-ink:${c.text}`;
    panel.scrollTop = at;
    if (shown === tab) panel.querySelectorAll('.fonts').forEach((el, i) => { el.scrollTop = fonts[i] || 0; });
    else panel.querySelectorAll('.fonts').forEach(el => { const on = el.querySelector('[aria-pressed="true"]'); if (on) el.scrollTop = on.offsetTop - el.offsetTop - 8; });
    if (focus) panel.querySelector(focus)?.focus({ preventScroll: true });
    shown = tab;
    const main = inSection || ['intro', 'brand', 'foot', 'add'].includes(tab) ? 'sections' : tab;
    $('editorRail').innerHTML = Object.entries(TABS).map(([key, label]) => `<button type="button" data-open="${key}" ${pressed(key === main && (!narrow.matches || $('editorMain').classList.contains('has-panel')))}>${ICONS[key]}${label}</button>`).join('');
    $('editorTitle').textContent = page.event.title;
    $('editorOpen').href = `/e/${page.slug}`;
    $('editorPublish').hidden = page.published;
    $('editorSave').textContent = page.published ? 'עדכון הדף' : 'שמירה';
    // One main button: publishing a draft, or updating a page that's on the air.
    $('editorSave').classList.toggle('btn-primary', page.published);
    $('editorSave').classList.toggle('btn-ghost', !page.published);
    document.body.classList.toggle('is-draft', !page.published);
    uncover();
    showBar();
  }
  // On a phone the page's own bar at the bottom would take most of what's left above an open panel, unless it's what's being edited.
  function uncover() { doc()?.documentElement?.classList.toggle('is-covered', narrow.matches && $('editorMain').classList.contains('has-panel') && picked.strip !== 'buyBar' && picked.button !== 'buyBar'); }
  // A panel's name goes into the HTML of its controls, so only the names that exist are taken.
  const panelNamed = next => [...Object.keys(PANELS), ...page.design.sections.map(s => s.key)].find(key => key === next) || 'sections';
  function open(next) {
    tab = panelNamed(next);
    $('editorMain').classList.add('has-panel');
    showPanel();
  }

  // One listener for the panel and for the bar on the page: both hold the same controls.
  function change(e) {
    const el = e.target.closest('[data-set]');
    if (e.target.matches('[data-ask]')) { draft = e.target.value; return; }
    if (e.target.matches('[data-words]')) { remember('words'); page.design.keywords = P.cleanWords(e.target.value.split(',')); touch('design', false); return; }
    if (e.target.dataset.fill) {
      const inputs = [...e.target.closest('.fill-picker').querySelectorAll('[data-fill]')];
      writing?.blur();
      set(word(e.target.dataset.fill), inputs.map(input => word(input.value)).join(','));
      return;
    }
    if (e.target.matches('[data-jump]')) { jump(e.target); return; }
    if (!el || el.tagName === 'BUTTON') return;
    writing?.blur();
    const path = el.dataset.set;
    let value = el.type === 'checkbox' ? el.checked : el.type === 'range' ? Number(el.value) : ['color', 'select-one'].includes(el.type) ? word(el.value) : el.value;
    if (path === 'event.minAge') value = Number(value) || null;
    if (NAMES[path] && !value.trim()) return; // a name is never empty
    if (path === 'page.slug') value = value.trim();
    if (path.endsWith(':font') && !value) value = undefined;
    if (path === 'header.bg' && el.type === 'checkbox') value = el.checked;
    set(path, value);
    if (el.type === 'range') { el.closest('.field').querySelector('output').textContent = value + el.dataset.unit; if (path === 'design.gap') return; }
    // Typing and dragging go on undisturbed; anything else may change which controls are shown.
    if (el.tagName === 'SELECT' || el.type === 'checkbox') showPanel();
  }
  const settle = e => { if (e.target.matches('input[type="color"], input[type="range"]')) showPanel(); };

  // What a button says it does: names, numbers and colors only. They go on into the page's design and from there into HTML.
  const word = value => value.replace(/[^\w .,#:%•✓–-]/g, '');
  const plain = data => Object.fromEntries(Object.entries(data).map(([key, value]) => [key, word(value)]));
  function act(e) {
    const el = e.target.closest('button');
    if (!el) return;
    const d = plain(el.dataset);
    if (d.list) { makeList(d.path, d.list); return; }
    if (d.use) {
      remember('');
      // Out of the opening, it goes back to the kit's own.
      const usual = P.kitOf(kitNamed(page.design.kit))?.hero;
      if (d.use === 'hero') page.design.hero = 'flyer'; else if (page.design.hero === 'flyer') page.design.hero = usual && usual !== 'flyer' ? usual : 'flood';
      page.design.hidden = d.use === 'show' ? page.design.hidden.filter(k => k !== 'flyer') : [...new Set([...page.design.hidden.filter(k => !P.kitOf(kitNamed(page.design.kit))?.look || k !== 'title'), 'flyer'])];
      touch('design');
      showPanel();
      later(() => doc()?.scrollingElement.scrollTo({ top: 0, behavior: 'smooth' }));
      return;
    }
    if (d.designs) { writing?.blur(); showDesigns(d.designs); return; }
    if (d.blend) { set(d.blend, d.value); showPanel(); return; }
    if (d.catPick) { openCat[tab] = d.catPick; showPanel(); panel.scrollTop = 0; panel.querySelector(`[data-cat-pick="${d.catPick}"]`)?.focus({ preventScroll: true }); return; }
    if (d.send !== undefined) { ask(panel.querySelector('[data-ask]').value); return; }
    if (d.idea !== undefined) { ask(el.textContent); return; }
    if (d.aiAll !== undefined) { aiOn = ''; aiCard = null; aiElement = ''; picked = {}; paintPicked(); showPanel(); return; }
    if (d.aiUndo !== undefined) { undo(); return; }
    if (d.aiOpen !== undefined) { aiOn = d.aiOpen; aiCard = card?.section === aiOn ? card : null; aiElement = picked.style || picked.button || ''; writing?.blur(); open('ai'); panel.querySelector('[data-ask]')?.focus(); return; } // while writing, it goes on from the same place
    writing?.blur();
    if (d.set !== undefined) {
      const value = d.value === 'true' ? true : d.value === 'false' ? false : d.set.endsWith(':depth') ? Number(d.value) || (isMarked(d.set.slice(6, -6)) ? 0 : undefined) : d.value;
      // The simple opening has no room for a scene, so choosing one brings a large opening too.
      if (d.set === 'design.hero' && value === 'drawn' && !page.design.drawing) page.design.drawing = EventDrawing.invent();
      if (d.set === 'design.scene' && value !== 'none' && page.design.hero === 'simple') set('design.hero', 'flood');
      if (d.set === 'design.hero') { remember(''); page.design = P.openWith(page.design, value); touch('design'); showPanel(); return; }
      if (d.set === 'design.titles') { remember(''); Object.assign(page.design, { titles: value, allTitles: true }); touch('design'); showPanel(); return; }
      const laid = /^section\.(\w+)\.layout$/.exec(d.set);
      if (laid) { remember(''); Object.assign(sectionOf(laid[1]), P.dressSection(sectionOf(laid[1]), null, value)); touch('design'); showPanel(); return; }
      set(d.set, d.set.endsWith('.align') && d.set.startsWith('section.') ? value || null : value);
      showPanel();
    } else if (d.more !== undefined) pick(picked, { more: true }); // all the tools for what's chosen now
    else if (d.open) { if (isSection(d.open) || ['intro', 'brand', 'foot'].includes(d.open)) pick({ section: d.open }, { scroll: true }); else { if (Object.hasOwn(TABS, d.open)) picked = {}; paintPicked(); if (narrow.matches && el.closest('.editor-rail') && tab === d.open && $('editorMain').classList.contains('has-panel')) closePanel(); else open(d.open); } }
    else if (d.close !== undefined) closePanel();
    else if (d.size) {
      const size = Math.round(Math.min(2, Math.max(0.5, (styleOf(d.size).size || 1) + Number(d.by))) * 10) / 10;
      set(`style.${d.size}:size`, size === 1 ? undefined : size);
      showPanel();
    } else if (d.bsize) {
      const size = Math.round(Math.min(1.6, Math.max(0.7, (page.design.buttons[d.bsize]?.size || 1) + Number(d.by))) * 10) / 10;
      set(`button.${d.bsize}:size`, size === 1 ? undefined : size);
      showPanel();
    } else if (d.rewide) { set(d.rewide, undefined); showPanel(); later(showPanel); } else if (d.plain) { remember(''); if (isMarked(d.plain)) restyle(null); else delete page.design.styles[d.plain]; touch('design'); showPanel(); }
    else if (d.bplain) { remember(''); delete page.design.buttons[d.bplain]; touch('design'); showPanel(); }
    else if (d.ssize) {
      const size = Math.round(Math.min(1.5, Math.max(0.8, (page.design.strips[d.ssize]?.size || 1) + Number(d.by))) * 10) / 10;
      set(`strip.${d.ssize}:size`, size === 1 ? undefined : size);
      showPanel();
    } else if (d.splain) { remember(''); delete page.design.strips[d.splain]; touch('design'); showPanel(); }
    else if (d.unblock) { remember(''); delete page.design.blocks[d.unblock]; touch('design'); showPanel(); }
    else if (d.unbox) { set(`block.${d.unbox}:bg`, undefined); showPanel(); }
    else if (d.phone !== undefined) { $('editorView').querySelector('[data-view="phone"]').click(); showPanel(); }
    else if (d.clear) { set(d.clear, null); showPanel(); }
    else if (d.template) {
      remember('');
      const t = P.TEMPLATES[d.template];
      Object.assign(page.design, { width: t.width, align: t.align, flyer: { ...page.design.flyer, ...t.flyer } });
      touch('design');
      showPanel();
      later(() => doc()?.scrollingElement.scrollTo({ top: 0, behavior: 'smooth' }));
    } else if (d.kit) {
      remember('');
      page.design = P.cleanDesign(P.wearKit(page.design, kitNamed(d.kit), { fonts: !page.flyerUrl, palette: !page.flyerUrl, colors: flyerColors() }));
      touch('design');
      showPanel();
      later(() => doc()?.scrollingElement.scrollTo({ top: 0, behavior: 'smooth' }));
    } else if (d.colors) { remember(''); page.design.palette = { ...page.design.palette, ...P.KITS[d.colors].palette }; page.design.background = 'solid'; page.design.colors = null; touch('design'); showPanel(); }
    else if (d.approve) { set(`section.${d.approve}.sample`, false); showPanel(); }
    else if ('linkMore' in d || d.unlink) {
      remember('');
      const { links } = page.design.footer;
      if (d.unlink) links.splice(Number(d.unlink), 1); else links.push({ name: '', url: '' });
      touch('design');
      showPanel();
      if (!d.unlink) panel.querySelector(`[data-set="footlink.${links.length - 1}.name"]`)?.focus();
    } else if ('draw' in d) { remember(''); page.design.drawing = { ...EventDrawing.invent(), place: page.design.drawing.place }; touch('design'); showPanel();
    } else if ('footPlain' in d) { remember(''); Object.assign(page.design.footer, { bg: null, color: null }); touch('design'); showPanel(); }
    else if (d.itemAdd) {
      remember('');
      const items = sectionOf(d.itemAdd).items;
      items.push({ name: '', note: '', text: '' });
      touch('design');
      showPanel();
      panel.querySelector(`[data-set="item.${d.itemAdd}.${items.length - 1}.name"]`).focus();
    } else if (d.itemRemove || d.itemUp) {
      remember('');
      const [key, i] = (d.itemRemove || d.itemUp).split('.'), s = sectionOf(key), [item] = s.items.splice(Number(i), 1);
      if (d.itemUp) s.items.splice(i - 1, 0, item); else s.sample = false;
      touch('design');
      showPanel();
    } else if (d.look) { remember(''); page.design = Flyer.wear(page.design, looks[d.look]); touch('design'); showPanel(); }
    else if (d.move) move(d.key, Number(d.move));
    else if (d.toggle) {
      const s = sectionOf(d.toggle);
      // Rooms and stands that were never filled in start from examples.
      if (!s.on && P.ITEMS.includes(s.key) && !s.items.length) Object.assign(s, { items: P.SAMPLES[s.key].map(item => ({ ...item })), sample: true });
      set(`section.${d.toggle}.on`, !s.on);
      if (!s.on && tab === d.toggle) { picked = {}; tab = 'sections'; }
      showPanel();
      if (s.on) reveal(s.key);
    } else if (d.add !== undefined) { addAfter = d.add; picked = {}; paintPicked(); open('add'); }
    else if (d.new) {
      remember('');
      const key = P.ADDED.find(k => !sectionOf(k)), list = page.design.sections, at = list.findIndex(s => s.key === addAfter);
      const added = { key, on: true, title: true, heading: '', layout: NEW_PARTS[d.new].layout, align: null, space: null, text: '', link: '', linkText: '' };
      // Beside the section it was added from; otherwise at the end, above the rules.
      const rules = list.findIndex(s => s.key === 'rules');
      list.splice(at >= 0 ? at + 1 : rules === list.length - 1 ? rules : list.length, 0, added);
      addAfter = '';
      delete page.images[key];
      touch(['design', 'images']);
      pick({ section: key }, { scroll: true });
    } else if (d.delete) {
      remember('');
      page.design.sections = page.design.sections.filter(s => s.key !== d.delete);
      for (const target of Object.keys(page.design.styles)) if (target.startsWith(`${d.delete}.`)) delete page.design.styles[target];
      delete page.design.buttons[d.delete];
      delete page.design.blocks[`${d.delete}.text`];
      for (const key of [`heading:${d.delete}`, `part:${d.delete}`]) delete page.design.marks[key];
      delete page.images[d.delete];
      picked = {};
      tab = 'sections';
      touch(['design', 'images']);
      showPanel();
      status('החלק נמחק. אפשר להחזיר אותו עם "ביטול"');
    } else if (d.titles !== undefined) {
      remember('');
      const on = page.design.sections.every(s => !s.title);
      page.design.sections.forEach(s => { s.title = on; });
      touch('design');
      showPanel();
    } else if (d.image) { fileFor = { kind: d.image, index: Number(d.index) }; $('editorFile').click(); }
    else if (d.remove) {
      remember('');
      if (d.remove.startsWith('section:')) { delete page.images[d.remove.slice(8)]; d.remove = 'images'; } else if (d.remove === 'logo') page.logoUrl = null; else { page.flyerUrl = page.cover = null; looks = []; }
      touch(el.dataset.remove);
      showPanel();
    } else if (d.read !== undefined) readAgain(el);
    else if (d.artistAdd !== undefined) {
      remember('');
      page.artists.push({ name: '', note: '', startTime: null, photoDataUrl: null, links: [] });
      showPanel();
      panel.querySelector(`[data-set="artist.${page.artists.length - 1}.name"]`).focus();
    } else if (d.artistRemove) { remember(''); page.artists.splice(Number(d.artistRemove), 1); touch('artists'); showPanel(); }
    else if (d.artistUp) { remember(''); const i = Number(d.artistUp); page.artists.splice(i - 1, 0, page.artists.splice(i, 1)[0]); touch('artists'); showPanel(); }
  }
  for (const el of [panel, bar, $('editorRail')]) {
    el.addEventListener('click', act);
    el.addEventListener('input', change);
    el.addEventListener('change', settle);
  }
  // Pressing a list button leaves the cursor in the text.
  for (const el of [panel, bar]) el.addEventListener('mousedown', e => { if (e.target.closest('[data-list]')) e.preventDefault(); });
  // The same lists while typing in the panel.
  const areaOf = e => (e.target.matches?.('textarea[data-set]') ? e.target : null);
  const noteArea = e => { const el = areaOf(e); if (el) { caret = { path: el.dataset.set, from: el.selectionStart, to: el.selectionEnd }; showLists(); } };
  for (const type of ['keyup', 'click', 'select', 'input']) panel.addEventListener(type, noteArea);
  panel.addEventListener('beforeinput', e => {
    const el = areaOf(e), step = el && /\.(description|extraText|rules|text)$/.test(el.dataset.set) && el.dataset.set !== 'brand.text' && !e.isComposing && typing(e.inputType, el.value, el.selectionStart, el.selectionEnd);
    if (step) { e.preventDefault(); makeEdits(el.dataset.set, el.value, step); }
  });
  panel.addEventListener('submit', e => e.preventDefault());
  panel.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches('[data-ask]')) { e.preventDefault(); ask(e.target.value); } });
  function closePanel() { $('editorMain').classList.remove('has-panel', 'is-tall'); showPanel(); }
  // On a phone the panel's handle is pulled up for more room and down to close. A press on it does the same as pulling up.
  let pull = null;
  const setTall = on => { $('editorMain').classList.toggle('is-tall', on); panel.querySelector('[data-pull]')?.setAttribute('aria-expanded', String(on)); };
  panel.addEventListener('pointerdown', e => {
    const handle = e.target.closest('[data-pull]');
    if (!handle) return;
    handle.setPointerCapture(e.pointerId);
    pull = { y: e.clientY, h: panel.offsetHeight, moved: false };
  });
  panel.addEventListener('pointermove', e => {
    if (!pull) return;
    const by = pull.y - e.clientY;
    if (Math.abs(by) > 6) pull.moved = true;
    if (pull.moved) panel.style.flexBasis = `${Math.max(90, pull.h + by)}px`;
  });
  for (const type of ['pointerup', 'pointercancel']) panel.addEventListener(type, () => {
    if (!pull) return;
    const { h, moved } = pull, now = panel.offsetHeight;
    pull = null;
    panel.style.flexBasis = '';
    if (!moved) return; // a press, which arrives as a click
    pulled = Date.now();
    if (now < h - 60) { if ($('editorMain').classList.contains('is-tall')) setTall(false); else closePanel(); } else if (now > h + 40) setTall(true);
  });
  let pulled = 0;
  panel.addEventListener('click', e => { if (e.target.closest('[data-pull]') && Date.now() - pulled > 300) setTall(!$('editorMain').classList.contains('is-tall')); });

  function move(key, step) {
    const list = page.design.sections, from = list.findIndex(s => s.key === key), to = from + step;
    if (to < 0 || to >= list.length) return;
    remember('');
    list.splice(to, 0, list.splice(from, 1)[0]);
    touch('design');
    showPanel();
    reveal(key);
  }
  // Dragging a row in the list of sections, for those with a mouse; the arrows do the same for everyone.
  let dragged = null;
  panel.addEventListener('dragstart', e => { dragged = e.target.closest?.('#partList li')?.dataset.key || null; });
  panel.addEventListener('dragover', e => {
    const row = e.target.closest('#partList li');
    if (!dragged || !row) return;
    e.preventDefault();
    panel.querySelectorAll('.is-over').forEach(el => el.classList.remove('is-over'));
    row.classList.add('is-over');
  });
  panel.addEventListener('drop', e => {
    const row = e.target.closest('#partList li'), list = page.design.sections;
    if (!dragged || !row) return;
    e.preventDefault();
    move(dragged, list.findIndex(s => s.key === row.dataset.key) - list.findIndex(s => s.key === dragged));
  });
  panel.addEventListener('dragend', () => { dragged = null; panel.querySelectorAll('.is-over').forEach(el => el.classList.remove('is-over')); });

  // ---------- Another design for one part of the page ----------
  // Every design is shown on the producer's own text, as it would look on this page. A few pages are drawn at a time, only while they're
  // in view, because a phone has no room for all of them.
  const designs = $('designDialog'), pics = $('designList');
  let choices = [], choosing = '', drawing = null;
  function designsOf(key) {
    if (key === 'intro') return Object.entries(P.HEROES).filter(([hero]) => hero !== 'flyer' || page.flyerUrl).map(([hero, label]) => ({ hero, label, full: Object.hasOwn(P.ART, hero), now: page.design.hero === hero })).sort((a, b) => b.full - a.full);
    const s = sectionOf(key), usual = P.dressSection(s, null);
    return [...Object.entries(P.ART).map(([skin, label]) => ({ ...P.dressSection(s, skin), label, full: true })), ...Object.entries(P.layoutsOf(key)).map(([layout, label]) => ({ ...P.dressSection(usual, null, layout), label }))].map(({ skin, layout, label, full = false }) => ({ skin, layout, label, full, now: (s.skin || null) === skin && s.layout === layout }));
  }
  function wearing(choice) {
    const design = JSON.parse(JSON.stringify(page.design));
    if (choice.hero) return P.cleanDesign({ ...P.openWith(design, choice.hero), hidden: [...new Set([...design.hidden, 'flyer'])], ...(choice.hero === 'drawn' ? { drawing: design.drawing || (drawing ||= EventDrawing.invent()) } : {}) });
    design.sections = design.sections.map(s => (s.key === choosing ? P.dressSection(s, choice.skin, choice.layout) : s));
    return P.cleanDesign(design);
  }
  // What isn't written yet is shown with ordinary words, or there would be nothing to choose by.
  function pieceOf(choice) {
    const design = wearing(choice), e = page.event, wide = narrow.matches ? 390 : 1280, scene = design.scene !== 'none' && design.hero !== 'simple' ? EventScene.picture(design.scene, P.sceneColors(design, P.colorsFor(design), design.scene), wide < 600 ? 390 : 960, wide < 600 ? 680 : 600) : '';
    const artists = page.artists.filter(a => a.name).slice(0, 9), s = design.sections.find(x => x.key === choosing);
    if (s && P.ITEMS.includes(s.key) && !s.items.some(item => item.name)) s.items = P.SAMPLES[s.key];
    if (s && isAdded(s.key) && !s.text) s.text = 'כאן יופיע הטקסט שתכתבו';
    return { wide, html: P.pieceHtml({ ...page, design, artists: artists.length ? artists : ['אומן ראשון', 'אומנית שנייה', 'להקה', 'DJ אורח'].map(name => ({ name, note: 'סגנון', startTime: null, links: [] })),
      event: { ...e, description: e.description || P.blurb(P.flat(e.title)), rules: e.rules || P.RULES, extraText: e.extraText || 'כאן יופיע הטקסט שתכתבו', location: e.location || 'המקום' } }, choosing, scene) };
  }
  const near = new IntersectionObserver(seen => {
    for (const { target, isIntersecting } of seen) {
      const old = target.querySelector('iframe');
      if (!isIntersecting) { old?.remove(); continue; }
      if (old || !choices[target.dataset.pic]) continue;
      const { wide, html } = pieceOf(choices[target.dataset.pic]), view = document.createElement('iframe'), scale = target.clientWidth / wide;
      const tall = h => { view.style.height = `${h}px`; target.style.height = `${Math.round(h * scale)}px`; target.classList.add('is-ready'); };
      Object.assign(view, { tabIndex: -1, title: '' });
      view.style.cssText = `width:${wide}px;height:${wide < 600 ? 680 : 800}px;transform:scale(${scale})`;
      view.addEventListener('load', () => {
        const inside = view.contentDocument, size = () => { const part = inside.querySelector('.page'); if (view.isConnected) tall(choosing === 'intro' ? (wide < 600 ? 680 : 800) : Math.min(part?.offsetHeight || 400, wide < 600 ? 620 : 900)); };
        size();
        inside.fonts?.ready.then(size);
      });
      view.srcdoc = html;
      target.append(view);
    }
  }, { root: pics, rootMargin: '200px 0px' });
  function showDesigns(key) {
    choosing = key;
    choices = designsOf(key);
    $('designTitle').textContent = key === 'intro' ? 'איזו פתיחה?' : `איזה עיצוב ל"${name(key)}"?`;
    const list = full => choices.map((c, i) => (c.full === full ? `<li><div class="design-pic${key === 'intro' ? ' is-tall' : ''}" data-pic="${i}" dir="ltr" aria-hidden="true"></div><button type="button" data-choice="${i}" ${pressed(c.now)}>${esc(c.label)}</button></li>` : '')).join('');
    pics.innerHTML = `<h3>עיצובים מלאים</h3><ul>${list(true)}</ul><h3>${key === 'intro' ? 'עוד פתיחות' : 'סידורים פשוטים'}</h3><ul>${list(false)}</ul>`;
    designs.showModal();
    pics.scrollTop = 0;
    pics.querySelectorAll('[data-pic]').forEach(el => near.observe(el));
  }
  designs.addEventListener('close', () => { if (designs.open) return; near.disconnect(); pics.innerHTML = ''; choices = []; });
  designs.addEventListener('click', e => {
    if (e.target === designs || e.target.closest('[data-designs-close]')) { designs.close(); return; }
    const choice = choices[e.target.closest('[data-choice]')?.dataset.choice], key = choosing;
    if (!choice) return;
    remember('');
    page.design = wearing(choice);
    touch('design');
    designs.close();
    showPanel();
    if (key === 'intro') later(() => doc()?.scrollingElement.scrollTo({ top: 0, behavior: 'smooth' })); else reveal(key);
  });

  // ---------- The page itself ----------
  const doc = () => frame.contentDocument;
  const later = fn => setTimeout(fn, 60); // after the next drawing
  let drawn = false, waiting = false, scale = 1, writing = null;
  // Lines are measured again, and strips go on from where they were instead of from their start.
  function settleMovement() {
    frame.contentWindow.EventMotion?.fit();
    frame.contentWindow.EventScene?.mount();
    for (const movement of doc().getAnimations()) movement.startTime = 0;
  }
  let holding = false, late = false; // a press on the page that hasn't ended yet, and a drawing that waits for it
  function letGo() { holding = false; if (late) { late = false; draw(); } }
  // Only the body is swapped after the first time, so the page keeps its place and pictures don't blink.
  function draw() {
    if (!drawn) { drawn = true; frame.srcdoc = P.documentHtml(page, { live: false, edit: true }); return; }
    if (waiting || writing || !doc()?.getElementById('event-font')) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      if (writing) return;
      if (holding) { late = true; return; } // the page is drawn once the button is let go: what's being clicked must still be there
      const d = doc(), next = new DOMParser().parseFromString(P.documentHtml(page, { live: false, edit: true }), 'text/html');
      const font = d.getElementById('event-font'), href = next.getElementById('event-font').getAttribute('href');
      if (font.getAttribute('href') !== href) font.setAttribute('href', href);
      const images = new Map([...d.images].map(img => [img.getAttribute('src'), img]));
      const at = d.scrollingElement.scrollTop, body = d.adoptNode(next.body);
      for (const img of body.querySelectorAll('img')) {
        const old = images.get(img.getAttribute('src'));
        if (!old) continue;
        images.delete(img.getAttribute('src'));
        for (const a of ['style', 'alt', 'class']) { if (img.hasAttribute(a)) old.setAttribute(a, img.getAttribute(a)); else old.removeAttribute(a); }
        img.replaceWith(old);
      }
      d.body.replaceWith(body);
      settleMovement();
      d.scrollingElement.scrollTo({ top: at, behavior: 'instant' });
      highlight();
      paintPicked();
    });
  }
  // On a computer the page is shown at a computer's width and made smaller to fit, as buyers see it there.
  function fit() {
    const w = stage.clientWidth, h = stage.clientHeight, phone = stage.classList.contains('is-phone');
    const width = narrow.matches ? w : phone ? 390 : Math.max(1280, w), height = phone && !narrow.matches ? Math.min(844, h - 48) : 0;
    scale = narrow.matches || phone ? 1 : w / width;
    const left = phone && !narrow.matches ? (w - width) / 2 : 0, top = height ? (h - height) / 2 : 0;
    frame.style.cssText = `width:${width}px;height:${height || h / scale}px;left:${left}px;top:${top}px;transform:scale(${scale})`;
    showBar();
  }
  new ResizeObserver(fit).observe(stage);

  // ---------- Lines and lists ----------
  // In a title a line is only a line, whatever it starts with.
  const typing = (type, text, from, to, plain = false) => (type === 'insertLineBreak' || type === 'insertParagraph' ? plain ? { edits: [{ at: from, cut: to - from, put: '\n' }], from: from + 1, to: from + 1 } : T.enter(text, from, to) : type === 'deleteContentBackward' && !plain ? T.back(text, from, to) : null);
  function showLists() {
    for (const el of document.querySelectorAll('[data-list]')) el.setAttribute('aria-pressed', String(caret?.path === el.dataset.path && T.kindAt(caret.text ?? (get(caret.path) || ''), caret.from) === el.dataset.list));
  }
  // Makes the edits in the text as it is on the screen, which may end in lines that nothing was written on yet.
  function makeEdits(path, text, { edits, from, to }) {
    const after = T.apply(text, edits), max = Number(panel.querySelector(`textarea[data-set="${path}"]`)?.maxLength) || (path === 'event.rules' ? 12000 : 4000);
    if (after.length > max && after.length > text.length) return;
    // One at a time from the end, so that words with a look of their own keep it.
    marked = null;
    let now = text;
    for (const edit of [...edits].reverse()) { now = T.apply(now, [edit]); set(path, now.replace(/\n+$/, ''), { redraw: false }); }
    caret = { path, from, to, text: after };
    const area = panel.querySelector(`textarea[data-set="${path}"]`);
    if (area) { area.value = after; if (document.activeElement === area) area.setSelectionRange(from, to); }
    if (writing && pathOf(writing.dataset.text) === path) {
      rewrite(writing, after, from, to);
      placeBar(writing);
    } else draw();
    showLists();
  }
  function rewrite(el, text, from, to) {
    // A line that ends the text needs something after it to be seen.
    const draw = TITLE.test(el.dataset.text) ? P.lettering : P.written;
    el.innerHTML = draw(P.cleanDesign(page.design), el.dataset.style, el.dataset.mark || el.dataset.text, text) + (text.endsWith('\n') ? '<br>' : '');
    selectIn(el, from, to);
  }
  // Letters typed right after an item's mark land inside it, and a mark can be typed by hand: the items are then put in order.
  function tidy(el) {
    const text = typed(el), marks = T.linesOf(text).map(l => l.mark).filter(Boolean), now = [...el.querySelectorAll('.item-mark')].map(m => m.textContent);
    const at = marks.join('\n') === now.join('\n') ? null : placeIn(el);
    if (at) rewrite(el, text, at.from, at.to);
  }
  function makeList(path, kind) {
    const live = writing && pathOf(writing.dataset.text) === path ? writing : null, text = live ? typed(live) : get(path) || '';
    const at = live ? placeIn(live) || caret : caret?.path === path && caret.from <= text.length ? caret : { from: 0, to: text.length };
    makeEdits(path, text, T.list(text, at.from, Math.min(at.to, text.length), kind));
  }
  // What's written in a place on the page: its text, with a new line wherever the browser broke one.
  function typed(el) {
    let text = '';
    (function read(node) {
      for (const n of node.childNodes) {
        if (n.nodeType === 3) text += n.data;
        else if (n.nodeName === 'BR') text += '\n';
        else { if (/^(DIV|P)$/.test(n.nodeName) && text && !text.endsWith('\n')) text += '\n'; read(n); }
      }
    })(el);
    return text.replace(/\u00a0/g, ' ').replace(/\n$/, '');
  }
  // Where the selection is inside a text on the page, counted in letters.
  function placeIn(el) {
    const sel = doc().getSelection();
    if (!sel.rangeCount || !el.contains(sel.anchorNode)) return null;
    const range = sel.getRangeAt(0), before = doc().createRange();
    before.selectNodeContents(el);
    before.setEnd(range.startContainer, range.startOffset);
    const from = lengthOf(before.cloneContents());
    return { from, to: from + lengthOf(range.cloneContents()) };
  }
  function selectIn(el, from, to) {
    const d = doc(), walk = d.createTreeWalker(el, NodeFilter.SHOW_TEXT), range = d.createRange();
    range.selectNodeContents(el);
    let at = 0, last = null;
    const ends = [[from, 'setStart'], [to, 'setEnd']];
    for (let node; (node = walk.nextNode()); at += node.length) {
      last = node;
      // Between two pieces the later one is meant: that's where a new line, or the words after a mark, begin.
      for (const end of ends) if (end[0] >= at && end[0] <= at + node.length) range[end[1]](node, end[0] - at);
    }
    if (!last) range.collapse(true);
    d.getSelection().removeAllRanges();
    d.getSelection().addRange(range);
  }

  // ---------- Highlighted words ----------
  const lengthOf = node => node.textContent.length + (node.querySelectorAll ? node.querySelectorAll('br').length : 0);
  function readMarked() {
    const d = doc(), sel = d.getSelection();
    if (!sel.rangeCount || sel.isCollapsed) return;
    const range = sel.getRangeAt(0), inside = node => (node.nodeType === 1 ? node : node.parentElement)?.closest('[data-mark]');
    const el = inside(range.startContainer) || inside(range.endContainer);
    if (!el || !el.dataset.style) return;
    const part = range.cloneRange(), all = d.createRange();
    all.selectNodeContents(el);
    if (part.compareBoundaryPoints(Range.START_TO_START, all) < 0) part.setStart(all.startContainer, all.startOffset);
    if (part.compareBoundaryPoints(Range.END_TO_END, all) > 0) part.setEnd(all.endContainer, all.endOffset);
    all.setEnd(part.startContainer, part.startOffset);
    const at = Number(el.dataset.at), key = el.dataset.mark, from = at + lengthOf(all.cloneContents()), to = from + lengthOf(part.cloneContents());
    if (to <= from || (marked && marked.key === key && marked.from === from && marked.to === to)) return;
    // A piece of a longer text is counted from the start of all of it.
    const field = el.dataset.at !== '0' || el.closest('.words') ? pathOf(key) : '';
    marked = { key, style: el.dataset.style, from, to, text: field ? get(field) : writing === el ? typed(el) : el.textContent };
    picked = { section: el.closest('[data-section]')?.dataset.section, style: el.dataset.style };
    if (narrow.matches || panel.contains(document.activeElement)) showBar(); else showPanel();
  }
  // Puts the highlight back on the same words after the page was drawn again.
  function highlight() {
    if (!marked) return;
    const d = doc(), range = d.createRange();
    let set = false;
    for (const el of d.querySelectorAll('[data-mark]')) {
      if (el.dataset.mark !== marked.key) continue;
      let at = Number(el.dataset.at);
      const walk = d.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      for (let node; (node = walk.nextNode()); at += node.length) {
        if (!set && marked.from < at + node.length && marked.from >= at) { range.setStart(node, marked.from - at); set = true; }
        if (set && marked.to <= at + node.length && marked.to > at) { range.setEnd(node, marked.to - at); d.getSelection().removeAllRanges(); d.getSelection().addRange(range); return; }
      }
    }
    if (!set) marked = null;
  }

  const find = ({ section, style, button, strip, at }) => {
    const d = doc();
    if (!d?.body) return null;
    if (at) { const el = d.querySelector(at); if (el) return el; }
    if (strip) { const el = d.querySelector(`[data-strip="${strip}"]`); if (el?.offsetParent) return el; }
    if (button) { const el = d.querySelector(`[data-button="${button}"]`); if (el?.offsetParent) return el; }
    if (style && isMarked(style)) { const el = [...d.querySelectorAll('[data-mark]')].filter(x => x.dataset.mark === marked.key && Number(x.dataset.at) <= marked.from).at(-1); if (el) return el; }
    return (style && [...d.querySelectorAll(`[data-style="${style}"]`)].find(el => !el.classList.contains('unseen'))) || (section && d.querySelector(`[data-section="${section}"]`)) || null;
  };
  const reveal = key => later(() => find({ section: key })?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }));
  function paintPicked() {
    doc()?.querySelectorAll('.is-picked').forEach(el => el.classList.remove('is-picked'));
    find(picked)?.classList.add('is-picked');
    showBar();
  }
  // Choosing something, on the page or in the list: its own panel opens beside it.
  function pick(next, { scroll = false, more = false } = {}) {
    picked = next;
    if (!next.style || !isMarked(next.style)) marked = null;
    if (next.section) hideTip();
    paintPicked();
    if (next.section) {
      const to = next.section === 'flyer' ? 'layout' : next.section;
      if (next.section === 'flyer') openCat.layout = 'opening';
      if (narrow.matches && !scroll && !more) { tab = panelNamed(to); showPanel(); } else open(to);
      if (next.style) goTo(panel.querySelector(`[data-set^="style.${CSS.escape(next.style)}:"]`), 'start');
      if (next.strip) goTo(panel.querySelector(`[data-set^="strip.${next.strip}:"]`), 'start');
      if (next.button) goTo(panel.querySelector(`[data-set^="button.${next.button}:"]`), 'start');
    }
    if (scroll) reveal(next.section);
    if (more) later(() => find(next)?.scrollIntoView({ behavior: 'smooth', block: 'center' })); // the panel took half of the screen
  }

  // ---------- Choosing by name: a section, and then one thing in it ----------
  // The list is read from the page itself, so it holds exactly what's there now.
  const elementName = key => STYLE_NAMES[key] || BUTTON_NAMES[key] || (isAdded(key) ? 'כפתור הקישור' : key.endsWith('.title') ? 'כותרת' : ['rooms.text', 'stands.text'].includes(key) ? 'השמות בכרטיסים' : key === 'location.text' ? 'כתובת' : key.endsWith('.text') ? 'טקסט' : key);
  function elementsOf(section) {
    const root = section && doc()?.querySelector(`[data-section="${section}"]`), out = new Map();
    if (!root) return out;
    const all = section === 'tickets' ? [root, ...doc().querySelectorAll('[data-strip="buyBar"]')] : [root];
    for (const el of all.flatMap(r => [r, ...r.querySelectorAll('[data-style], [data-button], [data-strip], [data-item], [data-artist]')])) {
      const { style, button, strip, item, artist } = el.dataset;
      if (strip) out.set(`strip:${strip}`, strip === 'buyBar' ? 'הפס למטה בטלפון' : 'השורה של כל כרטיס');
      if (item !== undefined || artist !== undefined) { const c = cardAt(el); if (c?.name) out.set(`card:${item !== undefined ? `item="${item}"` : `artist="${artist}"`}`, `${section === 'lineup' ? 'אמן' : section === 'rooms' ? 'חדר' : 'דוכן'}: ${c.name}`); }
      if (style) out.set(`style:${style}`, elementName(style));
      if (button) out.set(`button:${button}`, elementName(button));
    }
    return out;
  }
  function jumpList() {
    const inside = tab === 'ai' ? aiOn : tab === 'sections' ? '' : tab, now = picked.at ? `card:${picked.at.slice(6, -1)}` : picked.style ? `style:${picked.style}` : picked.button ? `button:${picked.button}` : picked.strip ? `strip:${picked.strip}` : '';
    const option = (value, label, chosen) => `<option value="${esc(value)}"${value === chosen ? ' selected' : ''}>${esc(label)}</option>`;
    const elements = elementsOf(inside);
    return `<div class="jump"><select data-jump="section" aria-label="בחירת חלק">${option('', tab === 'ai' ? 'כל הדף' : 'בחירת חלק', inside)}${option('brand', 'למעלה בדף', inside)}${option('intro', 'פתיחה', inside)}${page.design.sections.filter(s => s.on).map(s => option(s.key, name(s.key), inside)).join('')}${page.design.footer.on ? option('foot', 'למטה בדף', inside) : ''}</select>
      <select data-jump="element" aria-label="בחירת אלמנט"${elements.size ? '' : ' disabled'}>${option('', inside ? 'כל החלק' : 'בחירת אלמנט', now)}${[...elements].map(([value, label]) => option(value, label, now)).join('')}</select></div>`;
  }
  function jump(el) {
    const both = el.closest('.jump').querySelectorAll('select');
    // Only names that are really there: what's chosen goes on to be drawn in the controls.
    const section = ['brand', 'intro', 'foot', ...page.design.sections.map(s => s.key)].find(key => key === both[0].value) || '';
    const chosen = el.dataset.jump === 'element' ? [...elementsOf(section).keys()].find(key => key === both[1].value) || '' : '';
    const cut = chosen.indexOf(':'), kind = chosen.slice(0, cut), value = chosen.slice(cut + 1), inAi = tab === 'ai';
    const next = section ? { section, ...(kind === 'card' ? { at: `[data-${value}]` } : kind ? { [kind]: value } : {}) } : {};
    card = kind === 'card' ? cardAt(doc().querySelector(next.at)) : null;
    if (inAi) {
      // In the AI's panel choosing says what the request is about, and the panel stays.
      aiOn = section; aiCard = card; aiElement = ['style', 'button'].includes(kind) ? value : '';
      picked = next; marked = null;
      paintPicked(); showPanel();
    } else if (!section) { picked = {}; paintPicked(); open('sections'); } else {
      pick(next);
      const row = kind === 'card' && panel.querySelector(`[data-row="${/"(.*)"/.exec(value)[1]}"]`);
      if (row) goTo(row, 'nearest');
    }
    later(() => find(next)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    const again = panel.querySelector(`[data-jump="${el.dataset.jump}"]`);
    again?.focus({ preventScroll: true });
  }

  const STYLE_NAMES = { title: 'שם האירוע', tagline: 'שורת משנה', when: 'תאריך', place: 'מקום', brand: 'השם למעלה', 'lineup.text': 'שמות האמנים', 'ticket.text': 'טקסט קטן', 'footer.name': 'שם ההפקה', 'footer.text': 'משפט משלכם' };
  // ---------- Width ----------
  // What a choice on the page changes when it's made wider or narrower, and how wide it is now. Titles are as wide as their letters are large.
  const rooms = new WeakMap(); // by element: every drawing makes new ones
  function roomOf(el) {
    const at = doc().defaultView.innerWidth;
    if (rooms.get(el)?.at === at) return rooms.get(el).room;
    const own = el.getAttribute('style');
    for (const [name, value] of [['width', '100%'], ['max-width', 'none']]) el.style.setProperty(name, value, 'important');
    const room = el.offsetWidth;
    if (own === null) el.removeAttribute('style'); else el.setAttribute('style', own);
    rooms.set(el, { at, room });
    return room;
  }
  // The sides that move: both of what stands in the middle, and otherwise the one that has room beside it.
  function sidesOf(w) {
    const r = w.rect(), holder = w.el.parentElement, out = holder.getBoundingClientRect(), css = getComputedStyle(holder), before = r.left - out.left - parseFloat(css.paddingLeft), after = out.right - r.right - parseFloat(css.paddingRight);
    if (before > 5 && after > 5 && Math.abs(before - after) < 8) return 'both';
    if (before <= 5 && after <= 5) return w.middle ? 'both' : 'left';
    return before > after ? 'left' : 'right';
  }
  function widthOf({ section, style, button, strip, at, cards } = picked) {
    const d = doc();
    if (!d?.body || (style && isMarked(style))) return null;
    const box = (el, path, more = {}) => {
      if (!el?.offsetWidth || el.classList.contains('unseen')) return null;
      const room = roomOf(el), rect = () => el.getBoundingClientRect();
      return { path, unit: '%', min: 30, max: 100, step: 1, el, rect, room, now: () => Math.min(100, rect().width / room * 100), ...more };
    };
    if (button) { const el = find({ button }); return el?.offsetWidth ? { path: `button.${button}:wide`, unit: '', min: 100, max: 560, step: 2, el, rect: () => el.getBoundingClientRect(), room: 100, now: () => el.offsetWidth } : null; }
    if (strip === 'buyBar') return null;
    if (strip || cards || at || style === 'ticket.text' || /^(lineup|rooms|stands)\.text$/.test(style || '')) { const el = d.querySelector(`[data-section="${section}"] :is(.tickets, .lineup, .rooms-list, .stands-list)`); return box(el, `spot.${section}.cards:wide`, { min: 20, middle: page.design.spots[`${section}.cards`]?.align === 'center' }); }
    if (style === 'title' || style?.endsWith('.title')) {
      const el = find({ style }), rows = el ? [...el.querySelectorAll('.rise')] : [];
      if (!el?.offsetWidth || el.classList.contains('unseen')) return null;
      const rect = () => { const all = (rows.length ? rows : [el]).map(row => { const r = d.createRange(); r.selectNodeContents(row); return r.getBoundingClientRect(); }), left = Math.min(...all.map(r => r.left)), right = Math.max(...all.map(r => r.right)), whole = el.getBoundingClientRect(); return { left, right, top: whole.top, bottom: whole.bottom, width: right - left, height: whole.height }; };
      return { path: `style.${style}:size`, unit: '×', min: 0.5, max: 2, step: 0.05, el, rect, letters: true, middle: d.defaultView.getComputedStyle(el).textAlign === 'center', now: () => page.design.styles[style]?.size || 1 };
    }
    if (P.BLOCKS.includes(style)) { const text = find({ style }); return box(text?.closest('.prose') || text, `block.${style}:wide`, { middle: page.design.blocks[style]?.align === 'center' }); }
    const spot = spotOf({ style });
    if (style) return P.WIDENED.includes(spot) ? box(spot === 'facts' ? d.querySelector('.facts') : find({ style }), `spot.${spot}:wide`, { min: 20, middle: page.design.spots[spot]?.align === 'center' }) : null;
    return section && isSection(section) ? box(d.querySelector(`[data-section="${section}"]`), `section.${section}.wide`, { middle: (sectionOf(section).align || page.design.align) === 'center' }) : null;
  }
  const grips = ['left', 'right'].map(side => { const grip = document.createElement('div'); grip.className = 'width-grip'; grip.dataset.side = side; grip.hidden = true; grip.setAttribute('aria-hidden', 'true'); stage.append(grip); return grip; });
  const TIGHT = 420; // narrower than this, a phone, everything keeps its room
  let pulling = null;
  function placeGrips() {
    const found = bar.hidden ? null : widthOf(), w = found && found.unit === '%' && found.room < TIGHT ? null : found, sides = w && !pulling && sidesOf(w), r = w?.rect(), left = parseFloat(frame.style.left), top = parseFloat(frame.style.top);
    for (const grip of grips) {
      grip.hidden = !w || (pulling ? pulling.grip !== grip : sides !== 'both' && sides !== grip.dataset.side);
      if (grip.hidden) continue;
      const x = left + r[grip.dataset.side] * scale, from = Math.max(0, top + r.top * scale), to = Math.min(stage.clientHeight, top + r.bottom * scale);
      grip.style.visibility = to - from < 12 ? 'hidden' : '';
      grip.style.transform = `translate(${Math.max(left + 9, Math.min(left + frame.offsetWidth * scale - 9, x))}px, ${(from + to) / 2}px)`;
      grip.style.setProperty('--tall', `${Math.max(26, Math.min(56, to - from))}px`); // no taller than what it's for, so that it doesn't cover what's beside it
      grip.dataset.now = pulling ? `${w.letters ? Math.round(w.now() * 100) / 100 : Math.round(w.now())}${w.unit}` : '';
    }
  }
  for (const grip of grips) {
    grip.addEventListener('pointerdown', e => {
      const w = widthOf();
      if (!w || e.button > 0) return;
      e.preventDefault();
      grip.setPointerCapture(e.pointerId);
      pulling = { grip, x: e.clientX, width: w.rect().width, value: w.now(), both: sidesOf(w) === 'both' ? 2 : 1, moved: false };
      doc().activeElement?.blur(); // what's being written is finished first, or the page wouldn't be drawn again
      stage.classList.add('is-pulling');
      placeGrips();
    });
    grip.addEventListener('pointermove', e => {
      const w = pulling && widthOf();
      if (!w) return;
      if (!pulling.moved && Math.abs(e.clientX - pulling.x) < 3) return;
      pulling.moved = true;
      // What stands in the middle changes on both sides, so the grip stays under the finger only if it changes twice as much.
      const width = pulling.width + (grip.dataset.side === 'right' ? 1 : -1) * pulling.both * (e.clientX - pulling.x) / scale;
      const value = w.letters ? pulling.value * width / pulling.width : w.unit === '%' ? width / w.room * 100 : width, step = w.letters ? 0.01 : 1;
      const next = Math.round(Math.min(w.max, Math.max(w.min, value)) / step) * step;
      set(w.path, Math.round(next * 100) / 100);
    });
    for (const type of ['pointerup', 'pointercancel']) grip.addEventListener(type, () => {
      if (!pulling) return;
      const { moved } = pulling;
      pulling = null;
      stage.classList.remove('is-pulling');
      if (moved) showPanel();
      placeGrips();
    });
  }
  function showBar() {
    const el = page && find(picked);
    bar.hidden = !el || (narrow.matches && $('editorMain').classList.contains('has-panel'));
    if (bar.hidden) { placeGrips(); return; }
    const [section, style, button, strip] = [picked.section, picked.style, picked.button, picked.strip].map(key => key && esc(key)), s = sectionOf(section);
    let html;
    if (strip) {
      html = `<strong>${strip === 'buyBar' ? 'הפס למטה' : 'שורת הכרטיס'}</strong>${stripTools(strip, true)}${strip === 'buyBar' ? `<button type="button" class="tool" data-set="show.buyBar" data-value="false" aria-label="הסתרה" title="הסתרה">${ICONS.eyeOff}</button>` : ''}`;
    } else if (button) {
      const show = { topBuy: 'show.topBuy', heroBuy: 'show.heroBuy', buyBar: 'show.buyBar' }[button];
      html = `<strong>כפתור</strong>${buttonTools(button, true)}${spotOf({ button }) ? alignTools(`spot.${spotOf({ button })}:align`) : ''}${show ? `<button type="button" class="tool" data-set="${show}" data-value="false" aria-label="הסתרה" title="הסתרה">${ICONS.eyeOff}</button>` : ''}`;
    } else if (style) {
      const hide = style === 'ticket.text' ? 'data-set="show.cost" data-value="false"' : style === 'title' || style === 'tagline' || style === 'when' || style === 'place' || style === 'brand' ? `data-set="show.${style}" data-value="false"` : style.endsWith('.title') ? `data-set="section.${section}.title" data-value="false"` : '';
      html = `<strong${isMarked(style) ? ' class="is-on"' : ''}>${isMarked(style) ? 'המילים שסימנתם' : STYLE_NAMES[style] || (style.endsWith('.title') ? 'כותרת' : 'טקסט')}</strong>${typeTools(style, true)}${isMarked(style) ? '' : P.BLOCKS.includes(style) ? alignTools(`block.${style}:align`) : spotOf({ style }) ? alignTools(`spot.${spotOf({ style })}:align`) : ''}${P.BLOCKS.includes(style) && s?.layout !== 'words' ? listTools(style, ['•', '1']) : ''}${isMarked(style) ? `<button type="button" class="tool" data-plain="${style}">איפוס</button>` : hide ? `<button type="button" class="tool" ${hide} aria-label="הסתרה" title="הסתרה">${ICONS.eyeOff}</button>` : ''}`;
    } else if (section === 'flyer') {
      const f = page.design.flyer, inside = !get('show.flyer');
      html = `<strong>פלייר</strong><button type="button" class="tool" data-image="flyer">החלפה</button>${inside || f.place === 'side' ? `<button type="button" class="tool" data-set="flyer.side" data-value="${f.side === 'start' ? 'end' : 'start'}">לצד ${f.side === 'start' ? 'שמאל' : 'ימין'}</button>` : ''}${!inside && f.place === 'side' ? `<button type="button" class="tool" data-set="flyer.sticky" data-value="${!f.sticky}" ${pressed(f.sticky)}>נשאר במקום</button>` : ''}<button type="button" class="tool" data-use="style" aria-label="הסתרה" title="הסתרה">${ICONS.eyeOff}</button>`;
    } else if (s) {
      const i = page.design.sections.indexOf(s);
      html = `<strong>${esc(name(section))}</strong><button type="button" class="tool" data-designs="${section}">החלפת עיצוב</button><button type="button" class="tool" data-move="-1" data-key="${section}" aria-label="הזזה למעלה" title="הזזה למעלה"${i ? '' : ' disabled'}>${ICONS.up}</button><button type="button" class="tool" data-move="1" data-key="${section}" aria-label="הזזה למטה" title="הזזה למטה"${i < page.design.sections.length - 1 ? '' : ' disabled'}>${ICONS.down}</button>
        ${s.title ? '' : `<button type="button" class="tool" data-set="section.${section}.title" data-value="true">הצגת הכותרת</button>`}<button type="button" class="tool" data-toggle="${section}" aria-label="הסתרת החלק" title="הסתרת החלק">${ICONS.eyeOff}</button><button type="button" class="tool" data-add="${section}">הוספת חלק מתחת</button>`;
    } else html = section === 'brand'
      ? `<strong>למעלה בדף</strong><button type="button" class="tool" data-set="design.stickyTop" data-value="${!page.design.stickyTop}" ${pressed(page.design.stickyTop)}>נשאר למעלה</button><button type="button" class="tool" data-set="show.menu" data-value="${!get('show.menu')}" ${pressed(get('show.menu'))}>תפריט</button>` : section === 'foot'
      ? `<strong>למטה בדף</strong>${Object.entries(P.FOOTERS).map(([key, label]) => `<button type="button" class="tool" data-set="footer.layout" data-value="${key}" ${pressed(page.design.footer.layout === key)}>${label}</button>`).join('')}` : `<strong>פתיחה</strong>${page.flyerUrl && get('show.flyer') ? '' : '<button type="button" class="tool" data-designs="intro">החלפת עיצוב</button>'}`;
    if (section && section !== 'flyer') html += `<button type="button" class="tool is-ai" data-ai-open="${section}" aria-label="עריכה עם AI" title="עריכה עם AI">${ICONS.ai}</button>`;
    if (narrow.matches) html += `<button type="button" class="tool" data-more data-open="${section === 'flyer' ? 'layout' : section}">עוד</button>`;
    // An open color picker belongs to the control under it, so that control mustn't be replaced.
    if (bar.dataset.html !== html && !(document.activeElement?.type === 'color' && bar.contains(document.activeElement))) { bar.innerHTML = html; bar.dataset.html = html; }
    placeBar(el);
  }
  // Above what was clicked, or below it when there's no room, and always inside the stage.
  function placeBar(el) {
    placeGrips();
    const r = el.getBoundingClientRect(), left = parseFloat(frame.style.left), top = parseFloat(frame.style.top);
    const w = bar.offsetWidth, h = bar.offsetHeight, y = top + r.top * scale, end = top + r.bottom * scale;
    const limit = stage.clientHeight - h - 8;
    bar.style.visibility = end < 0 || y > stage.clientHeight ? 'hidden' : '';
    if (narrow.matches) { bar.style.left = `${(stage.clientWidth - w) / 2}px`; bar.style.top = `${Math.max(8, limit - (doc().querySelector('.buy-bar')?.offsetHeight || 0))}px`; return; } // above the page's own bar, which can be tapped too
    bar.style.left = `${Math.max(8, Math.min(stage.clientWidth - w - 8, left + (r.left + r.width / 2) * scale - w / 2))}px`;
    bar.style.top = `${Math.max(8, Math.min(limit, y - h - 14 >= 8 ? y - h - 14 : end + 14))}px`;
  }

  // ---------- Writing on the page ----------
  // Which value a text on the page belongs to: a section's title, an added section's text, or the event's own.
  const TITLE = /^(title|brand|tagline|extraTitle|footText|heading:|item:)/; // short texts: lines, and no lists
  const pathOf = text => (text.startsWith('heading:') ? `section.${text.slice(8)}.heading` : text.startsWith('part:') ? `section.${text.slice(5)}.text` : text.startsWith('item:') ? `item.${text.slice(5)}` : text === 'brand' ? 'brand.text' : text === 'footText' ? 'footer.text' : `event.${text}`);
  let marking = 0, pressing = false;
  panel.addEventListener('pointerdown', () => { pressing = true; });
  for (const type of ['pointerup', 'pointercancel']) document.addEventListener(type, () => { setTimeout(() => { pressing = false; }); });
  function finish(el) {
    if (writing !== el) return;
    writing = null;
    el.removeAttribute('contenteditable');
    draw();
    if (!['intro', 'brand', 'foot'].includes(shown) && !isSection(shown)) return;
    // Not under a finger or a cursor that is just now pressing something in the panel: that would lose the press.
    setTimeout(() => { if (!pressing && !writing && !panel.contains(document.activeElement)) showPanel(); });
  }
  frame.addEventListener('load', () => {
    const d = doc();
    if (!d.getElementById('event-font')) return;
    d.head.insertAdjacentHTML('beforeend', '<style>.is-covered .buy-bar { display: none !important; }</style>');
    uncover();
    // The place for writing opens before the click lands, so the cursor goes where it was pointed.
    d.addEventListener('mousedown', e => {
      holding = true;
      marked = null;
      d.getSelection().removeAllRanges();
      const el = e.target.closest('[data-text]');
      if (!el || el === writing) return;
      el.setAttribute('contenteditable', 'plaintext-only');
      if (el.contentEditable !== 'plaintext-only') el.contentEditable = 'true';
      writing = el;
    });
    // Marking words with a mouse, the keyboard or a finger: the tools then apply to them alone.
    d.addEventListener('selectionchange', () => { clearTimeout(marking); marking = setTimeout(readMarked, 120); if (writing && !TITLE.test(writing.dataset.text)) { const at = placeIn(writing); if (at) { caret = { path: pathOf(writing.dataset.text), ...at, text: typed(writing) }; showLists(); } } });
    d.addEventListener('click', e => {
      e.preventDefault(); // links and buttons do nothing here
      const button = e.target.closest('[data-button]')?.dataset.button;
      if (button) { pick({ section: button === 'topBuy' ? 'brand' : button === 'heroBuy' ? 'intro' : button === 'order' || button === 'buyBar' ? 'tickets' : button, button }); return; }
      const strip = e.target.closest('[data-strip]')?.dataset.strip;
      if (strip && !e.target.closest('[data-strip] [data-style]')) { pick({ section: 'tickets', strip }); return; }
      const style = e.target.closest('[data-style]'), section = e.target.closest('[data-section]');
      pick(section ? { section: section.dataset.section, style: style?.dataset.style } : {});
      card = cardAt(e.target);
      const item = e.target.closest('[data-item]');
      if (item && !narrow.matches) panel.querySelector(`[data-row="${item.dataset.item}"]`)?.scrollIntoView({ block: 'nearest' });
      const artist = e.target.closest('[data-artist]');
      if (artist && !narrow.matches) panel.querySelector(`[data-row="${artist.dataset.artist}"]`)?.scrollIntoView({ block: 'nearest' });
    });
    // After the click itself, which comes right behind the release. A release outside of the page counts too.
    d.addEventListener('mouseup', () => setTimeout(letGo));
    d.documentElement.addEventListener('mouseleave', () => { if (holding) letGo(); });
    d.addEventListener('focusout', e => { if (e.target === writing) finish(e.target); });
    d.addEventListener('beforeinput', e => {
      if (!writing || e.isComposing) return;
      const text = typed(writing), at = placeIn(writing), step = at && typing(e.inputType, text, at.from, at.to, TITLE.test(writing.dataset.text));
      if (!step) return;
      e.preventDefault();
      makeEdits(pathOf(writing.dataset.text), text, step);
    });
    d.addEventListener('input', e => {
      const text = e.target.dataset?.text;
      if (!text) return;
      const path = pathOf(text), value = typed(e.target).replace(/\n+$/, '');
      if (NAMES[path] && !value.trim()) return; // a name is never empty
      marked = null;
      set(path, value, { redraw: false });
      if (!e.isComposing && !TITLE.test(text)) tidy(e.target);
      frame.contentWindow.EventMotion?.fit();
      const same = panel.querySelector(`[data-set="${path}"]`);
      if (same) same.value = value;
      const el = find(picked);
      if (el) placeBar(el);
    });
    d.addEventListener('compositionend', e => { if (e.target === writing && !TITLE.test(writing.dataset.text)) tidy(writing); });
    d.addEventListener('keydown', e => {
      shortcuts(e);
    });
    d.addEventListener('scroll', () => { const el = page && find(picked); if (el) placeBar(el); }, { passive: true });
    paintPicked();
  });

  // ---------- Pictures ----------
  let fileFor = null;
  $('editorFile').addEventListener('change', async e => {
    const file = e.target.files[0], { kind, index } = fileFor || {};
    e.target.value = '';
    if (!file) return;
    try {
      if (kind.startsWith('section:')) {
        const image = await Flyer.photo(file, 1300);
        remember('');
        page.images[kind.slice(8)] = image;
        touch('images');
      } else if (kind === 'logo') {
        const logo = await Flyer.logo(file);
        remember('');
        page.logoUrl = logo;
        touch('logo');
      } else if (kind === 'artist') {
        const photo = await Flyer.photo(file);
        remember('');
        page.artists[index].photoDataUrl = photo;
        touch('artists');
      } else {
        const flyer = await Flyer.prepare(file);
        remember('');
        const first = !page.flyerUrl;
        Object.assign(page, { flyerUrl: flyer.flyer, cover: flyer.cover });
        looks = flyer.looks;
        redesign(flyer, null);
        if (first) page.design.hidden = [...new Set([...page.design.hidden, 'flyer'])];
        page.design.flyer = { ...page.design.flyer, ratio: flyer.ratio };
        touch(['flyer', 'design']);
      }
      showPanel();
    } catch { status('לא ניתן היה לפתוח את התמונה. נסו קובץ JPG או PNG.', true); }
  });
  // The whole page in the flyer's style. Sections keep their order, texts, items and whatever was hidden.
  function redesign(flyer, reading) {
    const { kit, palette, colors, background, font, namesFont, styles, align } = Flyer.design(flyer, reading, { words: page.design.keywords, templates });
    const worn = P.wearKit(page.design, kitNamed(kit), { fonts: false, palette: false, colors: null }), keep = { ...worn.styles };
    for (const target of ['title', 'lineup.text']) { if (styles[target]) keep[target] = styles[target]; else delete keep[target]; }
    page.design = P.cleanDesign({ ...worn, palette, colors, background, font, namesFont, align, styles: keep });
  }
  async function readAgain(button) {
    const url = page.flyerUrl;
    button.disabled = true;
    status('מעצבים מחדש. זה לוקח עד דקה');
    try {
      const flyer = url ? await Flyer.prepare(await (await fetch(url)).blob()) : null;
      const { reading } = await Flyer.read(flyer, page.design.keywords);
      if (page.flyerUrl !== url) return;
      remember('');
      looks = flyer?.looks || [];
      redesign(flyer, reading);
      touch('design');
      if (!reading) status(flyer ? 'לקחנו מהפלייר את הצבעים, ואת הסגנון בחרנו לפי מילות המפתח' : 'הסגנון נבחר לפי מילות המפתח');
      showPanel();
    } catch { status('הפלייר לא נטען. נסו שוב.', true); } finally { button.disabled = false; }
  }

  // ---------- Saving ----------
  $('editorView').addEventListener('click', e => {
    const button = e.target.closest('[data-view]');
    if (!button) return;
    stage.classList.toggle('is-phone', button.dataset.view === 'phone');
    $('editorView').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
    fit();
  });
  const send = async (url, body) => {
    const res = await fetch(url, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    return { ok: res?.ok, data: await res?.json().catch(() => ({})) };
  };
  // A page that nobody sees yet saves itself a moment after the last change. One that's on the air never does: there, buyers get a change
  // only when the producer says so. A new picture waits for the button as well, because saving it clears the steps that can be undone.
  let soon = 0;
  function saveSoon() {
    clearTimeout(soon);
    if (page.published) return;
    soon = setTimeout(() => {
      const keys = Object.keys(changed), busy = writing || holding || asking || document.querySelector('dialog[open]') || document.activeElement?.matches?.('input, textarea, select') || bar.contains(document.activeElement);
      if (!keys.length || ['flyer', 'logo', 'images', 'artists', 'slug'].some(key => changed[key])) return;
      if (busy) saveSoon(); else save();
    }, 3000);
  }
  const isNew = url => !url || url.startsWith('data:'); // a picture that's already on the server isn't sent again
  async function save(extra = {}) {
    clearTimeout(soon);
    writing?.blur();
    const e = page.event;
    const values = {
      design: () => ({ design: page.design }), title: () => ({ title: e.title }), description: () => ({ description: e.description }),
      details: () => ({ details: { tagline: e.tagline, endTime: e.endTime, endDate: e.endDate, minAge: e.minAge, contactPhone: e.contactPhone, extraTitle: e.extraTitle, extraText: e.extraText, rules: e.rules } }),
      producerName: () => ({ producerName: page.producerName }), slug: () => ({ slug: page.slug }), artists: () => ({}),
      images: () => ({ images: Object.fromEntries(['opening', ...P.ADDED].filter(key => isNew(page.images[key])).map(key => [key, page.images[key] || null])) }),
      logo: () => (isNew(page.logoUrl) ? { logoDataUrl: page.logoUrl } : {}), flyer: () => (isNew(page.flyerUrl) ? { flyerDataUrl: page.flyerUrl, coverDataUrl: page.cover } : {})
    };
    const sending = Object.keys(changed);
    const body = Object.assign({}, ...sending.map(key => values[key]()), extra);
    const artists = page.artists.filter(a => a.name.trim()).map(({ name, note, startTime, photoDataUrl, links }) => ({ name, note, startTime: startTime || null, photoDataUrl, links }));
    sending.forEach(key => delete changed[key]);
    $('editorSave').disabled = true;
    status('שומרים');
    let result = sending.includes('artists') ? await send(`/api/event-artists?jobId=${encodeURIComponent(jobId)}`, { artists }) : { ok: true };
    if (result.ok) result = await send(`/api/event-pages?jobId=${encodeURIComponent(jobId)}`, body);
    if (!result.ok) {
      sending.forEach(key => { changed[key] = true; });
      $('editorSave').disabled = false;
      status(hebrew(result.data, 'לא נשמר. בדקו את החיבור ונסו שוב.'), true);
      return false;
    }
    if (Object.keys(changed).length) { page.published = result.data.page.published; saveSoon(); return true; } // changed again while saving
    // The steps before this one point at pictures that have just been replaced on the server.
    if (sending.some(key => key === 'flyer' || key === 'logo' || (key === 'images' && Object.values(page.images).some(url => url.startsWith('data:'))))) { past.length = future.length = 0; showHistory(); }
    page = result.data.page;
    draw();
    showPanel();
    status(page.published ? 'נשמר, והדף באוויר עודכן' : 'הטיוטה נשמרה');
    return true;
  }
  $('editorSave').addEventListener('click', () => save());
  $('editorPublish').addEventListener('click', () => {
    const examples = page.design.sections.filter(s => s.on && s.sample).map(s => name(s.key));
    $('editorDialogText').textContent = (examples.length ? `בחלקים האלה עוד יש דוגמאות שלנו, והקונים לא יראו אותם: ${examples.join(', ')}. ` : '') + (page.rounds.length ? 'כל מי שיש לו את הקישור יראה את הדף ויוכל להזמין כרטיסים.' : 'כל מי שיש לו את הקישור יראה את הדף. עוד אין סבבי כרטיסים, ולכן אי אפשר יהיה להזמין.');
    $('editorDialog').returnValue = '';
    $('editorDialog').showModal();
  });
  $('editorDialog').addEventListener('close', async () => { if ($('editorDialog').returnValue === 'yes' && await save({ published: true })) { showPanel(); status('הדף באוויר'); showLive(); } });
  // What comes right after publishing: the link.
  const pageUrl = () => `${location.origin}/e/${page.slug}`;
  function showLive() {
    $('liveLink').textContent = pageUrl().replace(/^https?:\/\//, '');
    $('liveLink').href = `/e/${encodeURIComponent(page.slug)}`;
    $('liveDialog').showModal();
  }
  $('liveShare').addEventListener('click', async e => {
    const button = e.currentTarget;
    try {
      if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: page.event.title, url: pageUrl() });
      else { await navigator.clipboard.writeText(pageUrl()); button.textContent = 'הקישור הועתק'; }
    } catch (err) { if (err.name !== 'AbortError') prompt('העתיקו את הקישור:', pageUrl()); }
  });
  window.addEventListener('beforeunload', e => { if (Object.keys(changed).length) e.preventDefault(); });
  narrow.addEventListener('change', () => { fit(); showPanel(); });

  // Until something on the page was clicked for the first time in this browser.
  function hideTip() {
    if ($('editorTip').hidden) return;
    $('editorTip').hidden = true;
    try { localStorage.setItem('editor-tip', 'seen'); } catch { /* it will show again next time */ }
  }
  function showTip() { try { $('editorTip').hidden = localStorage.getItem('editor-tip') === 'seen'; } catch { $('editorTip').hidden = false; } }

  (async function start() {
    const res = await fetch(`/api/event-pages?jobId=${encodeURIComponent(jobId)}`).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok || !data.page) {
      $('editorMessage').innerHTML = res?.status === 401 ? 'צריך להתחבר קודם. <a href="dashboard.html">להתחברות</a>'
        : res?.ok ? 'לאירוע הזה עוד אין דף. יוצרים אותו בעמוד האירוע באפליקציה.' : esc(res?.status === 404 ? 'האירוע לא נמצא. בדקו שבחרתם את העסק הנכון באפליקציה.' : 'הדף לא נטען. רעננו כדי לנסות שוב.');
      return;
    }
    page = data.page;
    templates = data.templates || [];
    document.title = `עיצוב: ${page.event.title}`;
    $('editorMessage').hidden = true;
    $('editorMain').hidden = false;
    showPanel();
    fit();
    draw();
    status(page.published ? 'הדף באוויר' : 'טיוטה, רק אתם רואים');
    showTip();
    // The font cards show the fonts themselves. Only the letters on them are loaded.
    const families = [...new Set(Object.values(P.FONTS).flatMap(f => [f.latin, f.title]).filter(Boolean))].map(f => `family=${f.replace(/ /g, '+')}`).join('&');
    document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?${esc(families)}&amp;text=${encodeURIComponent('לילהNight ')}&amp;display=swap">`);
    if (page.flyerUrl) looks = await Flyer.looksOf(page.flyerUrl).catch(() => []);
    if (tab === 'design' || tab === 'layout') showPanel();
  })();
})();
