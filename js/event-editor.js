// The page editor (event-editor.html?event=<id>). Every change is drawn at once by the same code
// that draws the real page (js/event-render.js); nothing reaches buyers until it's saved.
(function () {
  const $ = id => document.getElementById(id);
  const jobId = new URLSearchParams(location.search).get('event') || '';
  const form = $('editorForm');
  const frame = $('editorPreview');
  let page = null; // what's on the screen now, in the shape js/event-render.js draws
  const changed = {}; // what a save has to send

  const CHOICES = { hero: EventPage.HEROES, heroTone: EventPage.TONES, frame: EventPage.FRAMES, edge: EventPage.EDGES, theme: EventPage.THEMES, align: EventPage.ALIGNS, shape: EventPage.SHAPES, texture: EventPage.TEXTURES, effect: EventPage.EFFECTS, brandName: EventPage.BRANDS };
  const FIELDS = ['title', 'tagline', 'description', 'contactPhone', 'minAge', 'extraTitle', 'extraText', 'rules'];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const hebrew = (data, fallback) => (/[\u0590-\u05FF]/.test(data?.error || '') ? data.error : fallback);

  // A tiny drawing of each template: x, y, width, height on a 48 by 28 card. A leading ~ is artwork.
  const SKETCHES = {
    hero: { print: '~0 0 48 17,28 20 16 3,4 20 10 4', frame: '10 2 28 6,~6 7 36 14,28 23 14 2', split: '26 6 18 6,30 15 14 2,34 19 10 4,~4 3 18 22', type: '6 6 36 9,24 18 18 2,32 22 10 4', poster: '26 6 18 6,30 15 14 2,34 19 10 4,~8 2 12 24' },
    lineup: { poster: '28 4 16 5,8 4 17 5,32 12 12 5,14 12 15 5,24 20 20 5', tiers: '8 3 36 9,26 15 18 5,8 15 15 5,34 23 10 2,22 23 9 2,10 23 9 2', list: '26 4 18 3,4 9 40 1,30 12 14 3,4 17 40 1,24 20 20 3,4 25 40 1', cards: '~33 4 12 20,~18 4 12 20,~3 4 12 20' },
    about: { text: '28 4 16 4,12 12 32 2,12 16 32 2,20 20 24 2', lead: '10 4 34 4,16 10 28 4,18 18 26 2,24 22 20 2', split: '30 5 14 5,4 5 22 2,4 9 22 2,10 13 16 2,4 19 22 2', box: '4 3 40 1,4 24 40 1,4 3 1 22,43 3 1 22,14 9 24 2,14 13 24 2,20 17 18 2' },
    tickets: { list: '~4 4 40 9,~4 15 40 9,8 7 8 3,8 18 8 3', cards: '~25 4 19 20,~4 4 19 20,28 18 13 3,7 18 13 3', stubs: '~17 4 27 9,~4 4 12 9,~17 15 27 9,~4 15 12 9' },
    extra: { text: '28 4 16 4,12 12 32 2,12 16 32 2', words: '32 5 12 6,18 5 11 6,4 5 11 6,26 15 18 6,10 15 13 6', split: '30 7 14 5,4 7 22 2,4 11 22 2,10 15 16 2', box: '4 3 40 1,4 24 40 1,4 3 1 22,43 3 1 22,14 9 24 2,14 13 24 2' },
    location: { text: '28 6 16 4,20 14 24 3,30 20 14 2', split: '30 9 14 5,10 9 16 3,14 15 12 2', box: '4 3 40 1,4 24 40 1,4 3 1 22,43 3 1 22,18 9 20 3,24 15 14 2' },
    rules: { small: '34 5 10 2,22 11 22 1,22 14 22 1,22 17 22 1,22 20 14 1', columns: '34 5 10 2,26 11 18 1,26 14 18 1,26 17 18 1,4 11 18 1,4 14 18 1,4 17 18 1', fold: '34 9 10 2,28 15 16 2' }
  };
  const sketch = (kind, value) => (SKETCHES[kind]?.[value] ? `<svg viewBox="0 0 48 28" aria-hidden="true">${SKETCHES[kind][value].split(',').map(r => { const [x, y, w, h] = r.replace('~', '').split(' '); return `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${Math.min(1.5, h / 2)}"${r[0] === '~' ? ' opacity=".3"' : ''}/>`; }).join('')}</svg>` : '');

  function status(text, bad = false) {
    $('editorStatus').textContent = text;
    $('editorStatus').classList.toggle('is-bad', bad);
  }
  function mark(...keys) {
    keys.forEach(key => { changed[key] = true; });
    $('editorSave').disabled = false;
    status('יש שינויים שלא נשמרו');
    draw();
  }

  const paintTones = () => document.querySelectorAll('.tones button').forEach(b => { b.style.cssText = swatch(b.dataset.tone || b.dataset.value); });
  // Brings the part being changed into view.
  const show = key => setTimeout(() => frame.contentDocument?.getElementById(key)?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }), 80);

  // The first drawing fills the frame; later ones swap only the body, so the page keeps its place.
  let drawn = false, waiting = false;
  function draw() {
    const doc = frame.contentDocument;
    if (!drawn || !doc?.getElementById('event-font')) { drawn = true; frame.srcdoc = EventPage.documentHtml(page, { live: false }); return; }
    if (waiting) return;
    waiting = true;
    requestAnimationFrame(() => {
      waiting = false;
      const next = new DOMParser().parseFromString(EventPage.documentHtml(page, { live: false }), 'text/html');
      const font = doc.getElementById('event-font'), href = next.getElementById('event-font').getAttribute('href');
      if (font.getAttribute('href') !== href) font.setAttribute('href', href);
      const at = doc.scrollingElement.scrollTop;
      doc.body.replaceWith(doc.adoptNode(next.body));
      doc.scrollingElement.scrollTo({ top: at, behavior: 'instant' });
    });
  }
  // Links in the preview would leave the page inside the frame; in-page ones just scroll.
  frame.addEventListener('load', () => frame.contentDocument.addEventListener('click', e => {
    const link = e.target.closest('a');
    if (!link) return;
    e.preventDefault();
    const target = link.getAttribute('href');
    if (target?.startsWith('#')) frame.contentDocument.getElementById(target.slice(1))?.scrollIntoView({ behavior: 'smooth' });
  }));

  // Why an opening can't be chosen now, or nothing.
  const missing = hero => (hero === 'print' && !page.design.art.prints.hero || (hero === 'frame' || hero === 'split') && !page.design.art.prints.main ? 'אין איור מתאים מהפלייר' : hero === 'poster' && !page.flyerUrl ? 'קודם מעלים פלייר' : '');
  const swatch = tone => { const c = EventPage.colorsFor(page.design, tone); return `--tone:${c.bg};--tone-ink:${c.text}`; };
  function fill() {
    const d = page.design;
    document.title = `עיצוב: ${page.event.title}`;
    $('editorTitle').textContent = page.event.title;
    for (const [key, options] of Object.entries(CHOICES)) {
      form.querySelector(`[data-choice="${key}"]`).innerHTML = Object.entries(options).map(([value, label]) =>
        `<button type="button" data-value="${value}" aria-pressed="${d[key] === value}"${key === 'hero' && missing(value) ? ` disabled title="${missing(value)}"` : ''}${key === 'heroTone' ? ` style="${swatch(value)}"` : ''}>${sketch(key, value)}${label}</button>`).join('');
    }
    for (const key of ['font', 'namesFont']) form.elements[key].innerHTML = Object.entries(EventPage.FONTS).map(([value, f]) => `<option value="${value}"${d[key] === value ? ' selected' : ''}>${f.label}</option>`).join('');
    for (const key of Object.keys(EventPage.PALETTE)) form.elements[key].value = d.palette[key];
    showArt();
    $('editorBrand').hidden = !!page.logoUrl;
    $('editorElements').innerHTML = Object.entries(EventPage.ELEMENTS).map(([key, label]) => `<label class="art-check"><input type="checkbox" data-element="${key}"${d.hidden.includes(key) ? '' : ' checked'}> ${label}</label>`).join('');
    $('editorFromFlyer').hidden = !page.flyerUrl;
    for (const key of FIELDS) form.elements[key].value = page.event[key] || '';
    form.elements.producerName.value = page.producerName;
    form.elements.slug.value = page.slug;
    for (const [kind, url] of [['Logo', page.logoUrl], ['Flyer', page.flyerUrl]]) {
      $(`editor${kind}`).hidden = $(`editor${kind}Remove`).hidden = !url;
      if (url) $(`editor${kind}`).src = url;
    }
    fillSections();
  }
  function showArt() {
    const { art, hero, gap } = page.design;
    $('editorArt').closest('details').hidden = !page.flyerUrl;
    $('editorFrame').hidden = hero !== 'frame' && hero !== 'split';
    form.elements.heroBottom.value = art.heroBottom;
    form.elements.sceneTop.value = art.sceneTop;
    form.elements.hasTitle.checked = art.hasTitle;
    form.elements.gap.value = gap;
  }
  function showAllTitles() {
    $('editorAllTitles').textContent = page.design.sections.some(s => s.title) ? 'הסתרת כל הכותרות' : 'הצגת כל הכותרות';
  }
  function fillSections() {
    const list = page.design.sections, opened = [...document.querySelectorAll('#editorSections details[open]')].map(el => el.closest('li').dataset.key);
    $('editorSections').innerHTML = list.map((s, i) => {
      const name = EventPage.SECTIONS[s.key];
      return `<li data-key="${s.key}"><div class="part-row">
        <label><input type="checkbox" data-part="on"${s.on ? ' checked' : ''}${s.key === 'rules' ? ' disabled title="הקונים חייבים לראות את התקנון"' : ''}> ${name}</label>
        <button type="button" class="icon-btn icon-btn-xs" data-move="-1" aria-label="${name}: הזזה למעלה" title="למעלה"${i === 0 ? ' disabled' : ''}>↑</button>
        <button type="button" class="icon-btn icon-btn-xs" data-move="1" aria-label="${name}: הזזה למטה" title="למטה"${i === list.length - 1 ? ' disabled' : ''}>↓</button></div>
        <details class="fold"${opened.includes(s.key) ? ' open' : ''}><summary aria-label="${name}: תבנית, רקע ורווח">תבנית, רקע ורווח</summary>
          <div class="choice-grid is-small" role="group" aria-label="${name}: תבנית">${Object.entries(EventPage.LAYOUTS[s.key]).map(([value, label]) => `<button type="button" data-layout="${value}" aria-pressed="${s.layout === value}">${sketch(s.key, value)}${label}</button>`).join('')}</div>
          <div class="tones" role="group" aria-label="${name}: רקע">${Object.entries(EventPage.TONES).map(([value, label]) => `<button type="button" data-tone="${value}" aria-pressed="${s.tone === value}" style="${swatch(value)}">${label}</button>`).join('')}</div>
          <label>רווח בחלק הזה <input type="range" data-part="space" min="0" max="240" step="4" value="${s.space ?? page.design.gap}"></label>
          <label class="art-check"><input type="checkbox" data-part="title"${s.title ? ' checked' : ''}> להציג את הכותרת</label>
        </details></li>`;
    }).join('');
    showAllTitles();
  }

  form.addEventListener('submit', e => e.preventDefault());
  form.addEventListener('click', e => {
    const choice = e.target.closest('[data-value]');
    if (choice) {
      const group = choice.closest('[data-choice]');
      page.design[group.dataset.choice] = choice.dataset.value;
      group.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === choice)));
      showArt();
      if (group.dataset.choice === 'theme') paintTones();
      mark('design');
    }
    const option = e.target.closest('[data-layout], [data-tone]');
    if (option) {
      const section = page.design.sections.find(s => s.key === option.closest('li').dataset.key);
      Object.assign(section, option.dataset.layout ? { layout: option.dataset.layout } : { tone: option.dataset.tone });
      option.parentElement.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === option)));
      mark('design');
      show(section.key);
    }
    if (e.target.closest('#editorAllTitles')) {
      const show = page.design.sections.every(s => !s.title);
      page.design.sections.forEach(s => { s.title = show; });
      fillSections();
      mark('design');
    }
    const move = e.target.closest('[data-move]');
    if (move) {
      const list = page.design.sections, key = move.closest('li').dataset.key, step = Number(move.dataset.move);
      const from = list.findIndex(s => s.key === key);
      list.splice(from + step, 0, list.splice(from, 1)[0]);
      fillSections();
      const row = $('editorSections').querySelector(`[data-key="${key}"]`);
      (row.querySelector(`[data-move="${step}"]:not(:disabled)`) || row.querySelector('[data-move]:not(:disabled)')).focus();
      mark('design');
    }
  });
  form.addEventListener('input', e => {
    const { name, value } = e.target;
    const part = e.target.closest('#editorSections li');
    if (e.target.dataset.element) {
      const key = e.target.dataset.element;
      page.design.hidden = e.target.checked ? page.design.hidden.filter(k => k !== key) : [...page.design.hidden, key];
      mark('design');
    } else if (part) {
      const section = page.design.sections.find(s => s.key === part.dataset.key), what = e.target.dataset.part;
      section[what] = what === 'space' ? Number(value) : e.target.checked;
      if (what === 'title') showAllTitles();
      mark('design');
    } else if (name === 'gap') {
      // One spacing for the whole page again: a section's own is given up.
      page.design.gap = Number(value);
      page.design.sections.forEach(s => { s.space = null; });
      document.querySelectorAll('#editorSections [data-part="space"]').forEach(el => { el.value = value; });
      mark('design');
    } else if (Object.hasOwn(EventPage.PALETTE, name)) {
      page.design.palette[name] = value;
      paintTones();
      // Dark and light pages have a background and text of their own.
      if ((name === 'bg' || name === 'text') && page.design.theme !== 'match') form.querySelector('[data-value="match"]').click();
      mark('design');
    } else if (name === 'heroBottom' || name === 'sceneTop' || name === 'hasTitle') {
      const { art } = page.design;
      art[name] = name === 'hasTitle' ? e.target.checked : Number(value);
      mark('design');
      if (name !== 'hasTitle') recut();
    } else if (name === 'font' || name === 'namesFont') {
      page.design[name] = value;
      mark('design');
    } else if (FIELDS.includes(name)) {
      page.event[name] = name === 'minAge' ? Number(value) || null : value;
      mark(name === 'title' || name === 'description' ? name : 'details');
    } else if (name === 'producerName' || name === 'slug') {
      page[name] = value.trim();
      mark(name);
    }
  });

  // ---------- Pictures ----------
  async function picked(e, use) {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try { await use(file); } catch { status('לא ניתן היה לפתוח את התמונה. נסו קובץ JPG או PNG.', true); }
  }
  $('editorLogoInput').addEventListener('change', e => picked(e, async file => {
    page.logoUrl = await Flyer.logo(file);
    fill();
    mark('logo');
  }));
  $('editorFlyerInput').addEventListener('change', e => picked(e, async file => {
    const flyer = await Flyer.prepare(file);
    page.flyerUrl = flyer.flyer;
    page.cover = flyer.cover;
    remember();
    page.design = { ...page.design, hero: 'poster', theme: 'match', art: EventPage.cleanDesign({ art: { ratio: flyer.ratio, heroBottom: 0.5 } }).art, palette: flyer.palette || page.design.palette };
    usePrints({});
    fill();
    mark('flyer', 'prints', 'design');
    status('קוראים את העיצוב של הפלייר');
    const answer = await Flyer.read(flyer);
    if (page.flyerUrl === flyer.flyer) await useReading(answer, flyer);
  }));
  $('editorLogoRemove').addEventListener('click', () => { page.logoUrl = null; fill(); mark('logo'); });
  $('editorFlyerRemove').addEventListener('click', () => { page.flyerUrl = page.cover = null; page.design.hero = 'type'; page.design.art = EventPage.cleanDesign({}).art; usePrints({}); fill(); mark('flyer', 'prints', 'design'); });
  // Drawings live as addresses, like the ones that come from the server.
  function usePrints(prints) {
    for (const url of Object.values(page.prints || {})) if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    page.newPrints = prints;
    page.prints = Object.fromEntries(Object.entries(EventPage.cleanPrints(prints)).map(([key, p]) => [key, URL.createObjectURL(new Blob([EventPage.printSvg(p)], { type: 'image/svg+xml' }))]));
  }
  // The artwork is redrawn when the finger rests on a cut.
  let cutTimer, cutRun = 0;
  function recut() {
    clearTimeout(cutTimer);
    const mine = ++cutRun;
    cutTimer = setTimeout(async () => {
      const url = page.flyerUrl;
      status('מציירים מחדש את האיור');
      const built = await Flyer.build(url, page.design, { colors: false }).catch(() => null);
      if (!built || mine !== cutRun || page.flyerUrl !== url) return;
      page.design.art = built.design.art;
      usePrints(built.prints);
      fill();
      mark('prints', 'design');
    }, 450);
  }

  // Other designs for the same event, and the way back.
  const history = [];
  let seed = 0;
  function remember() {
    history.push(JSON.stringify(page.design));
    $('editorUndo').disabled = false;
  }
  $('editorShuffle').addEventListener('click', () => {
    remember();
    if (!seed) seed = EventPage.seedOf(page.event.title + page.slug) % 1000;
    let next = page.design;
    // The next one that opens differently, so every press is a visible change.
    for (let i = 0; i < 12 && next.hero === page.design.hero; i++) next = EventPage.arrange(page.design, seed += 7);
    page.design = next;
    fill();
    mark('design');
    setTimeout(() => frame.contentDocument?.scrollingElement?.scrollTo({ top: 0, behavior: 'instant' }), 80);
  });
  $('editorUndo').addEventListener('click', () => {
    const { art } = page.design;
    page.design = { ...JSON.parse(history.pop()), art };
    $('editorUndo').disabled = !history.length;
    fill();
    mark('design');
  });
  // Reads the flyer again and builds the design from the start; what's hidden stays hidden.
  $('editorFromFlyer').addEventListener('click', async e => {
    const button = e.currentTarget, url = page.flyerUrl;
    button.disabled = true;
    status('קוראים את הפלייר ובונים עיצוב. זה לוקח עד דקה');
    try {
      const flyer = await Flyer.prepare(await (await fetch(url)).blob());
      const answer = await Flyer.read(flyer);
      if (page.flyerUrl !== url) return;
      remember();
      await useReading(answer, flyer);
    } catch {
      status('הפלייר לא נטען. נסו שוב.', true);
    } finally {
      button.disabled = false;
    }
  });
  async function useReading(answer, flyer) {
    const { hidden, brandName } = page.design;
    let built = answer.reading;
    if (!built) {
      built = await Flyer.build(flyer.flyer, { ...page.design, theme: 'match', palette: flyer.palette || page.design.palette });
      built.design = EventPage.arrange(built.design, EventPage.seedOf(flyer.flyer.slice(-600)));
    }
    const on = new Map(page.design.sections.map(s => [s.key, s.on]));
    page.design = { ...built.design, hidden, brandName, sections: built.design.sections.map(s => ({ ...s, on: on.get(s.key) ?? true })) };
    usePrints(built.prints);
    fill();
    mark('prints', 'design');
    if (!answer.reading) status('לא הצלחנו לקרוא את הפלייר, אז בנינו עיצוב מהצבעים ומהאיור שלו');
  }

  $('editorView').addEventListener('click', e => {
    const button = e.target.closest('[data-view]');
    if (!button) return;
    document.querySelector('.editor-stage').classList.toggle('is-phone', button.dataset.view === 'phone');
    $('editorView').querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b === button)));
  });

  $('editorSave').addEventListener('click', async () => {
    const e = page.event;
    const values = {
      design: () => ({ design: page.design }), title: () => ({ title: e.title }), description: () => ({ description: e.description }),
      details: () => ({ details: { tagline: e.tagline, endTime: e.endTime, endDate: e.endDate, minAge: e.minAge, contactPhone: e.contactPhone, extraTitle: e.extraTitle, extraText: e.extraText, rules: e.rules } }),
      producerName: () => ({ producerName: page.producerName }), slug: () => ({ slug: page.slug }),
      logo: () => ({ logoDataUrl: page.logoUrl }), prints: () => ({ prints: page.newPrints || {} }), flyer: () => ({ flyerDataUrl: page.flyerUrl, coverDataUrl: page.cover })
    };
    const sending = Object.keys(changed);
    const body = Object.assign({}, ...sending.map(key => values[key]()));
    sending.forEach(key => delete changed[key]);
    $('editorSave').disabled = true;
    status('שומרים');
    const res = await fetch(`/api/event-pages?jobId=${encodeURIComponent(jobId)}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) {
      sending.forEach(key => { changed[key] = true; });
      $('editorSave').disabled = false;
      status(hebrew(data, 'לא נשמר. בדקו את החיבור ונסו שוב.'), true);
      return;
    }
    if (Object.keys(changed).length) return; // changed again while saving
    page = data.page;
    fill();
    draw();
    status(page.published ? 'נשמר, והדף באוויר עודכן' : 'נשמר');
  });
  window.addEventListener('beforeunload', e => { if (Object.keys(changed).length) e.preventDefault(); });

  (async function start() {
    const res = await fetch(`/api/event-pages?jobId=${encodeURIComponent(jobId)}`).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok || !data.page) {
      $('editorMessage').innerHTML = res?.status === 401 ? 'צריך להתחבר קודם. <a href="dashboard.html">להתחברות</a>'
        : res?.ok ? 'לאירוע הזה עוד אין דף. יוצרים אותו במסך ניהול האירוע.' : esc(res?.status === 404 ? 'האירוע לא נמצא. בדקו שבחרתם את העסק הנכון באפליקציה.' : 'הדף לא נטען. רעננו כדי לנסות שוב.');
      return;
    }
    page = data.page;
    $('editorMessage').hidden = true;
    $('editorMain').hidden = false;
    fill();
    draw();
    // A page from before its artwork was redrawn gets it now.
    if (page.flyerUrl && !Object.keys(page.prints).length) recut();
  })();
})();
