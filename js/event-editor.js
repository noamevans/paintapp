// The page editor (event-editor.html?event=<id>). Every change is drawn at once by the same code
// that draws the real page (js/event-render.js); nothing reaches buyers until it's saved.
(function () {
  const $ = id => document.getElementById(id);
  const jobId = new URLSearchParams(location.search).get('event') || '';
  const form = $('editorForm');
  const frame = $('editorPreview');
  let page = null; // what's on the screen now, in the shape js/event-render.js draws
  const changed = {}; // what a save has to send

  const CHOICES = { template: EventPage.TEMPLATES, theme: EventPage.THEMES, align: EventPage.ALIGNS, shape: EventPage.SHAPES, texture: EventPage.TEXTURES, effect: EventPage.EFFECTS, brandName: EventPage.BRANDS };
  const FIELDS = ['title', 'tagline', 'description', 'contactPhone', 'minAge', 'extraTitle', 'extraText', 'rules'];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const hebrew = (data, fallback) => (/[\u0590-\u05FF]/.test(data?.error || '') ? data.error : fallback);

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

  function fill() {
    const d = page.design;
    document.title = `עיצוב: ${page.event.title}`;
    $('editorTitle').textContent = page.event.title;
    for (const [key, options] of Object.entries(CHOICES)) {
      form.querySelector(`[data-choice="${key}"]`).innerHTML = Object.entries(options).map(([value, label]) =>
        `<button type="button" data-value="${value}" aria-pressed="${d[key] === value}"${key === 'template' && value !== 'classic' && !page.flyerUrl ? ' disabled title="קודם מעלים פלייר"' : ''}>${label}</button>`).join('');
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
    const { art, template } = page.design;
    $('editorArt').hidden = template !== 'site' || !page.flyerUrl;
    form.elements.heroBottom.value = art.heroBottom;
    form.elements.sceneTop.value = art.scene ? art.sceneTop : art.footTop;
    form.elements.hasTitle.checked = art.hasTitle;
  }
  function showAllTitles() {
    $('editorAllTitles').textContent = page.design.sections.some(s => s.title) ? 'הסתרת כל הכותרות' : 'הצגת כל הכותרות';
  }
  function fillSections() {
    const list = page.design.sections;
    $('editorSections').innerHTML = list.map((s, i) => `<li data-key="${s.key}">
      <label><input type="checkbox"${s.on ? ' checked' : ''}> ${EventPage.SECTIONS[s.key]}</label>
      <button type="button" class="title-toggle" data-title aria-pressed="${s.title}" aria-label="${EventPage.SECTIONS[s.key]}: הצגת הכותרת">כותרת</button>
      <button type="button" class="icon-btn icon-btn-xs" data-move="-1" aria-label="${EventPage.SECTIONS[s.key]}: הזזה למעלה" title="למעלה"${i === 0 ? ' disabled' : ''}>↑</button>
      <button type="button" class="icon-btn icon-btn-xs" data-move="1" aria-label="${EventPage.SECTIONS[s.key]}: הזזה למטה" title="למטה"${i === list.length - 1 ? ' disabled' : ''}>↓</button></li>`).join('');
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
      mark('design');
    }
    const titled = e.target.closest('[data-title]');
    if (titled) {
      const section = page.design.sections.find(s => s.key === titled.closest('li').dataset.key);
      section.title = !section.title;
      titled.setAttribute('aria-pressed', String(section.title));
      showAllTitles();
      mark('design');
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
      page.design.sections.find(s => s.key === part.dataset.key).on = e.target.checked;
      mark('design');
    } else if (Object.hasOwn(EventPage.PALETTE, name)) {
      page.design.palette[name] = value;
      // Dark and light pages have a background and text of their own.
      if ((name === 'bg' || name === 'text') && page.design.theme !== 'match') form.querySelector('[data-value="match"]').click();
      mark('design');
    } else if (name === 'heroBottom' || name === 'sceneTop' || name === 'hasTitle') {
      const { art } = page.design;
      art[name] = name === 'hasTitle' ? e.target.checked : Number(value);
      if (name === 'sceneTop') { art.footTop = art.sceneTop; art.scene = ''; }
      if (name === 'heroBottom') art.seam = [];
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
    page.design.template = 'poster';
    page.design.art = { ...page.design.art, ratio: flyer.ratio };
    page.design.theme = 'match';
    if (flyer.palette) page.design.palette = flyer.palette;
    fill();
    mark('flyer', 'design');
    status('קוראים את העיצוב של הפלייר');
    const answer = await Flyer.read(flyer);
    if (page.flyerUrl !== flyer.flyer) return;
    if (answer.reading) page.design = { ...answer.reading.design, sections: page.design.sections, hidden: page.design.hidden, brandName: page.design.brandName };
    fill();
    mark('design');
    if (!answer.reading) status('לקחנו מהפלייר את הצבעים. יש שינויים שלא נשמרו');
  }));
  $('editorLogoRemove').addEventListener('click', () => { page.logoUrl = null; fill(); mark('logo'); });
  $('editorFlyerRemove').addEventListener('click', () => { page.flyerUrl = page.cover = null; page.design.template = 'classic'; fill(); mark('flyer', 'design'); });
  // Moving a cut shows a plain edge at once, and the exact one when the finger rests.
  let cutTimer, cutRun = 0;
  function recut() {
    clearTimeout(cutTimer);
    const mine = ++cutRun;
    cutTimer = setTimeout(async () => {
      const url = page.flyerUrl, { art } = page.design;
      // Pieces that are already cut out stay as they are.
      const built = await Flyer.build(url, { ...page.design, art: { ...art, pieces: [] } }).catch(() => null);
      if (!built || mine !== cutRun || page.flyerUrl !== url) return;
      Object.assign(page.design.art, { seam: built.art.seam, scene: built.art.scene });
      mark('design');
    }, 350);
  }
  // Reads the flyer again and builds the design from the start; sections and what's hidden stay.
  $('editorFromFlyer').addEventListener('click', async e => {
    const button = e.currentTarget, url = page.flyerUrl;
    button.disabled = true;
    status('קוראים את הפלייר ובונים את העיצוב. זה לוקח עד דקה');
    try {
      const flyer = await Flyer.prepare(await (await fetch(url)).blob());
      const answer = await Flyer.read(flyer);
      if (page.flyerUrl !== url) return;
      const { sections, hidden, brandName } = page.design;
      page.design = answer.reading ? { ...answer.reading.design, sections, hidden, brandName }
        : await Flyer.build(url, { ...page.design, theme: 'match', palette: flyer.palette || page.design.palette });
      fill();
      mark('design');
      if (!answer.reading) status('לא הצלחנו לקרוא את הפלייר, אז עדכנו רק את הצבעים והחיתוכים');
    } catch {
      status('הפלייר לא נטען. נסו שוב.', true);
    } finally {
      button.disabled = false;
    }
  });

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
      logo: () => ({ logoDataUrl: page.logoUrl }), flyer: () => ({ flyerDataUrl: page.flyerUrl, coverDataUrl: page.cover })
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
  })();
})();
