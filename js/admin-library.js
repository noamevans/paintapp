// The library of page templates (admin.html): what producers can choose from, with editing, hiding and deleting. `TemplateLibrary.edit()` opens
// the editor for one template and is also used while rating. Loaded after admin.js, whose fetchJson and escapeHtml it uses.
const TemplateLibrary = (() => {
  const T = EventTemplates, P = EventPage, D = EventDrawing, V = TemplateView, panel = document.getElementById('libraryPanel');
  const PAGE = 12;
  let all = null, ai = false, filter = 'all', search = '', count = PAGE, asking = null, said = '', picking = false, sure = false;
  const picked = new Set(); // the templates that are marked, by id

  // ---------- The list ----------
  const FILTERS = { all: 'הכול', on: 'מוצגות', off: 'מוסתרות' };
  const found = () => all.filter(t => (filter === 'all' || t.inLibrary === (filter === 'on')) && `${t.label} ${t.words}`.toLowerCase().includes(search.toLowerCase()));
  function draw() {
    panel.innerHTML = `<p class="admin-panel-hint">המפיקים רואים רק תבניות שקיבלו חמישה כוכבים, בעורך תחת "תבנית". אפשר גם להציג או להסתיר תבנית כאן בעצמכם. שינוי או מחיקה לא נוגעים בדפים שכבר נבנו.</p>
      <div class="lib-bar"><div class="tpl-view" role="group" aria-label="מה מוצג">${Object.entries(FILTERS).map(([key, label]) => `<button type="button" data-filter="${key}" aria-pressed="${filter === key}">${label}</button>`).join('')}</div>
        <input type="search" id="librarySearch" placeholder="חיפוש לפי שם או סוג אירוע" aria-label="חיפוש תבנית" value="${escapeHtml(search)}"><button type="button" class="btn btn-ghost btn-sm" data-pick aria-pressed="${picking}">בחירת כמה</button></div>
      <div class="lib-many" role="group" aria-label="פעולות על מה שנבחר" hidden></div>
      <p class="tpl-count" id="librarySaid" role="status"></p><ul class="lib-grid"></ul><button type="button" class="btn btn-ghost lib-more" data-more>להציג עוד</button>`;
    list();
  }
  // While choosing, a card is one large button that marks it, and what's done to all the marked ones is in the bar.
  function bar() {
    const box = panel.querySelector('.lib-many'), some = found(), n = picked.size, every = some.length > 0 && some.every(t => picked.has(t.id)), none = n ? '' : ' disabled';
    box.hidden = !picking;
    panel.querySelector('[data-pick]').setAttribute('aria-pressed', String(picking));
    panel.querySelector('[data-pick]').textContent = picking ? 'סיום בחירה' : 'בחירת כמה';
    if (!picking) { box.replaceChildren(); return; }
    box.innerHTML = sure ? `<strong>למחוק ${n === 1 ? 'תבנית אחת' : `${n} תבניות`} לתמיד?</strong><button type="button" class="btn btn-sm is-danger" data-many="delete">כן, למחוק</button><button type="button" class="btn btn-ghost btn-sm" data-many="keep">לא</button>`
      : `<strong>${n ? (n === 1 ? 'נבחרה אחת' : `נבחרו ${n}`) : 'בחרו תבניות'}</strong><button type="button" class="btn btn-ghost btn-sm" data-many="${every ? 'none' : 'every'}">${every ? 'ניקוי הבחירה' : `בחירת כל ה־${some.length}`}</button><button type="button" class="btn btn-ghost btn-sm" data-many="low">שקיבלו פחות מ־5 כוכבים</button>
        <span class="lib-do"><button type="button" class="btn btn-ghost btn-sm" data-many="show"${none}>להציג למפיקים</button><button type="button" class="btn btn-ghost btn-sm" data-many="hide"${none}>להסתיר</button><button type="button" class="btn btn-sm is-danger" data-many="ask"${none}>מחיקה</button></span>`;
  }
  async function many(what) {
    const ids = [...picked];
    if (what === 'every') found().forEach(t => picked.add(t.id));
    else if (what === 'none') found().forEach(t => picked.delete(t.id));
    else if (what === 'low') found().filter(t => t.rating && t.rating < 5).forEach(t => picked.add(t.id));
    else if (what === 'ask' || what === 'keep') sure = what === 'ask';
    else {
      panel.querySelectorAll('.lib-many button').forEach(b => { b.disabled = true; });
      try {
        const { ids: done } = await V.send('', 'PATCH', { ids: ids.map(id => id.slice(2)), ...(what === 'delete' ? { deleted: true } : { inLibrary: what === 'show' }) }), changed = new Set(what === 'delete' ? ids : done), count = done.length === 1 ? 'תבנית אחת' : `${done.length} תבניות`;
        // What wasn't deleted now had already been, by somebody else, so it leaves this list too.
        all = what === 'delete' ? all.filter(t => !changed.has(t.id)) : all.map(t => (changed.has(t.id) ? { ...t, inLibrary: what === 'show' } : t));
        said = { delete: `נמחקו: ${count}.`, show: `מוצגות למפיקים: ${count}.`, hide: `הוסתרו מהמפיקים: ${count}.` }[what];
        picked.clear();
      } catch { said = 'השינוי לא נשמר, ושום תבנית לא השתנתה. נסו שוב.'; }
      sure = false;
      list();
      V.changed.tell('library');
      return;
    }
    if (what === 'low' && !picked.size) said = 'אין כאן תבניות שדורגו בפחות מ־5 כוכבים.'; else said = '';
    list();
    panel.querySelector(sure ? '[data-many="keep"]' : `[data-many="${{ every: 'none', none: 'every', keep: 'ask' }[what] || what}"]`)?.focus();
  }
  const card = t => picking ? `<li class="lib-card is-choice${t.inLibrary ? '' : ' is-off'}${picked.has(t.id) ? ' is-picked' : ''}"><button type="button" class="lib-choose" data-mark="${t.id}" aria-pressed="${picked.has(t.id)}"><span class="lib-shot"></span><span class="lib-check" aria-hidden="true"></span><span class="lib-about"><strong>${escapeHtml(t.label)}</strong><small>${t.rating ? `${t.rating} מתוך 5 כוכבים` : 'עוד לא דורגה'}${t.inLibrary ? '' : ', מוסתרת'}</small></span></button></li>`
    : `<li class="lib-card${t.inLibrary ? '' : ' is-off'}"><button type="button" class="lib-shot" data-edit="${t.id}" aria-label="עריכת ${escapeHtml(t.label)}"></button>
      <div class="lib-about"><strong>${escapeHtml(t.label)}</strong><small>${t.rating ? `${t.rating} מתוך 5 כוכבים` : 'עוד לא דורגה'}, ${V.by[t.madeBy] || ''}</small></div>
      <div class="lib-tools">${asking === t.id ? `<span>למחוק לתמיד?</span><button type="button" class="is-danger" data-delete="${t.id}">כן, למחוק</button><button type="button" data-keep="${t.id}">לא</button>` : `<button type="button" data-edit="${t.id}">עריכה</button><button type="button" class="is-danger" data-ask="${t.id}">מחיקה</button><label><input type="checkbox" data-share="${t.id}"${t.inLibrary ? ' checked' : ''}> למפיקים</label>`}</div></li>`;
  function list() {
    const some = found(), grid = panel.querySelector('.lib-grid'), old = new Map([...grid.children].map(li => [li.dataset.id, li]));
    // A card that didn't change stays as it is, so its picture isn't loaded again.
    grid.replaceChildren(...some.slice(0, count).map(t => {
      const key = JSON.stringify([t, asking === t.id, picking]), was = old.get(t.id);
      if (was?.key === key) { if (picking) { was.classList.toggle('is-picked', picked.has(t.id)); was.querySelector('[data-mark]').setAttribute('aria-pressed', String(picked.has(t.id))); } return was; }
      const box = document.createElement('ul');
      box.innerHTML = card(t);
      const li = box.firstElementChild;
      li.dataset.id = t.id;
      li.key = key;
      V.picture(li.querySelector('.lib-shot'), t);
      return li;
    }));
    for (const id of picked) if (!all.some(t => t.id === id)) picked.delete(id); // deleted meanwhile, in another place
    bar();
    panel.querySelector('[data-more]').hidden = some.length <= count;
    document.getElementById('librarySaid').textContent = said || (some.length ? `${some.length} תבניות` : all.length ? 'אין תבניות כאלה.' : 'עוד אין תבניות. הן יופיעו כאן כשיוכנו.');
  }
  async function load() {
    try {
      const data = await fetchJson('/api/admin-templates');
      ai = data.ai;
      all = [...data.waiting].reverse().concat(data.rated);
    } catch { if (!all) panel.innerHTML = '<p class="admin-panel-hint">התבניות לא נטענו. ייתכן שצריך להריץ את עדכון מסד הנתונים. <button type="button" class="btn btn-ghost btn-sm" data-reload>ניסיון נוסף</button></p>'; return; }
    if (panel.querySelector('.lib-grid')) list(); else draw();
  }
  const put = t => { all = (all || []).map(x => (x.id === t.id ? t : x)); };
  panel.addEventListener('input', e => { if (e.target.id === 'librarySearch') { search = e.target.value.trim(); count = PAGE; said = ''; list(); } });
  panel.addEventListener('change', async e => {
    const id = e.target.dataset.share, on = e.target.checked;
    if (!id) return;
    try { put((await V.send(`/${id.slice(2)}`, 'PATCH', { inLibrary: on })).template); said = on ? 'התבנית מוצגת למפיקים.' : 'התבנית מוסתרת מהמפיקים.'; } catch { said = 'השינוי לא נשמר. נסו שוב.'; e.target.checked = !on; }
    list();
    V.changed.tell('library');
  });
  panel.addEventListener('click', async e => {
    const d = e.target.closest('button')?.dataset;
    if (!d) return;
    if ('pick' in d) { picking = !picking; picked.clear(); sure = false; asking = null; said = ''; list(); } else if (d.mark) { if (!picked.delete(d.mark)) picked.add(d.mark); sure = false; said = ''; list(); } else if (d.many) many(d.many);
    else if (d.filter) { filter = d.filter; count = PAGE; said = ''; panel.querySelectorAll('[data-filter]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.filter === filter))); list(); } else if ('more' in d) { count += PAGE; list(); } else if ('reload' in d) load();
    else if (d.ask || d.keep) { asking = d.ask || null; list(); panel.querySelector(`[data-id="${d.ask || d.keep}"] .lib-tools button`)?.focus(); } else if (d.edit) edit(all.find(t => t.id === d.edit), { ai, saved: t => { put(t); said = 'התבנית נשמרה.'; list(); V.changed.tell('library'); } });
    else if (d.delete) {
      asking = null;
      try { await V.send(`/${d.delete.slice(2)}`, 'DELETE'); all = all.filter(t => t.id !== d.delete); said = 'התבנית נמחקה.'; } catch { said = 'המחיקה לא הצליחה. נסו שוב.'; }
      list();
      V.changed.tell('library');
    }
  });
  V.changed.hear('library', () => { if (all) { said = ''; load(); } });
  new IntersectionObserver((seen, watch) => { if (seen.some(s => s.isIntersecting)) { watch.disconnect(); load(); } }, { rootMargin: '300px' }).observe(document.getElementById('librarySection'));

  // ---------- The editor ----------
  const ROLES = { accent: 'הדגשה', second: 'שני', text: 'טקסט', bg: 'רקע' }, COLORS = { main: 'ראשי', accent: 'הדגשה', second: 'שני', light: 'בהיר', dark: 'כהה' };
  const GROUND = { dark: 'הכהה', main: 'הראשי', accent: 'ההדגשה', second: 'השני', light: 'הבהיר' }, FILL = { '': 'רגיל', accent: 'הדגשה', second: 'צבע שני', text: 'הפוך', 'accent,second': 'מעבר: הדגשה ושני', 'bg,accent': 'מעבר להדגשה', 'bg,second': 'מעבר לשני' };
  const labels = options => Object.fromEntries(Object.entries(options).map(([key, o]) => [key, o.label || o]));
  const choice = (path, label, options, value, more = '') => `<label>${label}<select data-to="${path}"${more}>${Object.entries(options).map(([key, name]) => `<option value="${key}"${String(value) === key ? ' selected' : ''}>${escapeHtml(name)}</option>`).join('')}</select></label>`;
  const number = (path, label, value, low, high) => `<label>${label}<input type="number" data-to="${path}" data-number min="${low}" max="${high}" value="${value}" inputmode="numeric" dir="ltr"></label>`;
  const group = (key, title, body, open) => `<details class="ted-group" data-group="${key}"${open ? ' open' : ''}><summary>${title}</summary><div class="ted-fields">${body}</div></details>`;
  function fields(t, open) {
    const still = T.STILL.includes(t.hero), none = { '': 'בלי' }, own = Object.hasOwn(P.ART, t.hero), is = key => open.has(key);
    const shape = (s, i) => `<details class="ted-shape" data-group="shape${i}"${is(`shape${i}`) ? ' open' : ''}><summary>${i + 1}. ${D.KINDS[s.kind]}</summary><div class="ted-fields">${choice(`drawing.shapes.${i}.kind`, 'צורה', D.KINDS, s.kind)}
        <div class="ted-two">${choice(`drawing.shapes.${i}.color`, 'צבע', ROLES, s.color)}${choice(`drawing.shapes.${i}.other`, 'צבע לסירוגין', ROLES, s.other)}${number(`drawing.shapes.${i}.size`, 'גודל', s.size, 4, 140)}${number(`drawing.shapes.${i}.turn`, 'סיבוב', s.turn, -180, 180)}${number(`drawing.shapes.${i}.x`, 'ימינה', s.x, -60, 60)}${number(`drawing.shapes.${i}.y`, 'למטה', s.y, -60, 60)}
        ${choice(`drawing.shapes.${i}.repeat`, 'חזרה', D.REPEATS, s.repeat)}${s.repeat === 'one' ? '' : number(`drawing.shapes.${i}.count`, 'כמה', s.count, 2, s.repeat === 'grid' ? 6 : 24)}${['ring', 'row', 'grid'].includes(s.repeat) ? number(`drawing.shapes.${i}.gap`, 'מרחק', s.gap, 0, 60) : ''}${number(`drawing.shapes.${i}.line`, 'קו בלבד (0 מלא)', s.line, 0, 6)}${choice(`drawing.shapes.${i}.move`, 'תנועה', D.MOVES, s.move)}</div>
        ${t.drawing.shapes.length > 1 ? `<button type="button" class="btn btn-ghost btn-sm" data-shape-off="${i}">הסרת הצורה</button>` : ''}</div></details>`;
    return `${ai ? `<form class="ted-fields" id="templateAsk"><label>שינוי במילים, עם Claude<textarea name="ask" rows="2" maxlength="600" dir="auto" placeholder="למשל: שהשמש תהיה גדולה יותר ומאחורי השם, וכותרות רגועות יותר"></textarea></label><button type="submit" class="btn btn-ghost btn-sm">לשנות</button><p class="admin-panel-hint ted-say" role="status"></p></form>` : ''}
      ${group('name', 'שם ומילים', `<label>שם<input type="text" data-to="label" maxlength="30" value="${escapeHtml(t.label)}"></label><label>לאילו אירועים (מילים עם רווחים)<textarea data-to="words" rows="2" maxlength="200">${escapeHtml(t.words)}</textarea></label>`, is('name'))}
      ${group('colors', 'צבעים', `<div class="ted-colors">${Object.entries(COLORS).map(([key, label]) => `<label>${label}<input type="color" data-to="colors.${key}" value="${t.colors[key]}"></label>`).join('')}</div>${choice('ground', 'הצבע שמאחורי הדף', GROUND, t.ground)}<p class="admin-panel-hint">בדף עם פלייר, הצבעים של הפלייר מחליפים את אלה.</p>`, is('colors'))}
      ${group('plan', 'מבנה הדף', choice('art', 'מסגרת: למעלה, צדדים ולמטה', { ...none, ...P.ART }, t.art || '') + (t.art ? '<p class="admin-panel-hint">המסגרת קובעת גם את מבנה הדף ואת החלק שלמטה.</p>' : choice('plan', 'איך הדף בנוי', P.PLANS, t.plan)) + '<p class="admin-panel-hint">"פתיחה צמודה" מתאימה רק לחלק מהפתיחות. באחרות היא הופכת לקופסאות. בטלפון תמיד יש טור אחד.</p>', is('plan'))}
      ${group('opening', 'פתיחה', `${choice('hero', 'סוג', T.HEROES, t.hero)}${t.drawing ? `<div class="ted-two">${choice('drawing.place', 'איפה הציור', D.PLACES, t.drawing.place)}${choice('drawing.ground', 'הרקע של הציור', ROLES, t.drawing.ground)}</div><button type="button" class="btn btn-ghost btn-sm" data-invent>ציור אחר</button>${t.drawing.shapes.map(shape).join('')}${t.drawing.shapes.length < D.MAX ? '<button type="button" class="btn btn-ghost btn-sm" data-shape-more>הוספת צורה</button>' : ''}` : ''}`, is('opening'))}
      ${group('back', 'רקע', own ? '<p class="admin-panel-hint">לפתיחה שנבחרה יש רקע משלה.</p>' : `${choice('scene', 'רקע חי', P.SCENES, t.scene, still ? ' disabled' : '')}${still ? '<p class="admin-panel-hint">לפתיחה שנבחרה אין רקע חי.</p>' : ''}${t.scene === 'none' ? choice('motif', 'דוגמה', P.MOTIFS, t.motif) + choice('backdrop', 'צבע הדף', T.BACKDROPS, t.backdrop) : choice('edge', 'קצה של החלקים', P.EDGES, t.edge)}`, is('back'))}
      ${group('letters', 'כותרות וגופנים', `${choice('titles', 'כותרות של חלקים', P.TITLES, t.titles)}${choice('font', 'גופן הכותרות', labels(P.FONTS), t.font)}${choice('namesFont', 'גופן השמות', labels(P.FONTS), t.namesFont)}`, is('letters'))}
      ${group('sections', 'חלקים', `${choice('order', 'סדר', P.ORDERS, t.order)}<div class="ted-two">${choice('gap', 'רווחים', T.PACES, t.gap)}${choice('align', 'יישור', { start: 'ימין', center: 'מרכז' }, t.align)}${choice('shape', 'פינות', P.SHAPES, t.shape)}${choice('photo', 'תמונות', P.PHOTOS, t.photo)}</div><label class="ted-check"><input type="checkbox" data-to="blend"${t.blend ? ' checked' : ''}> מעברי צבע במשבצות</label>
        ${T.SECTIONS.map(key => `${choice(`skins.${key}`, `${P.SECTIONS[key]}: עיצוב מלא`, { '': 'בלי, סידור פשוט', ...P.ART }, t.skins[key] || '')}${t.skins[key] ? '' : `<div class="ted-two">${choice(`layouts.${key}`, P.SECTIONS[key], labels(P.layoutsOf(key)), t.layouts[key])}${choice(`fills.${key}`, 'רקע', FILL, t.fills[key] || '')}</div>${T.TILED.includes(key) ? choice(`tiles.${key}`, `משבצות: ${P.SECTIONS[key]}`, FILL, t.tiles[key] || '') : ''}`}`).join('')}<p class="admin-panel-hint">עד שני חלקים עם רקע משלהם, ועד שניים עם משבצות בצבע.</p>`, is('sections'))}
      ${t.art ? '' : group('footer', 'למטה', choice('footer', 'סידור', P.FOOTERS, t.footer), is('footer'))}`;
  }
  function edit(template, { ai: withAi, saved }) {
    ai = withAi;
    const { id } = template, dialog = document.createElement('dialog'), open = new Set(['name']);
    let t = T.cleanTemplate(template), first = JSON.stringify(t), view = V.first(), timer, sure = false;
    dialog.className = 'tpl-editor';
    dialog.setAttribute('aria-labelledby', 'templateEditorTitle');
    dialog.innerHTML = `<div class="ted-head"><h2 id="templateEditorTitle">עריכת תבנית</h2>${V.views(view)}<button type="button" class="btn btn-ghost btn-sm" data-close>סגירה</button><button type="button" class="btn btn-primary btn-sm" data-save disabled>שמירה</button></div><div class="ted-panel"></div><div class="tpl-stage"><iframe title="התבנית"></iframe></div>`;
    const box = dialog.querySelector('.ted-panel'), stage = dialog.querySelector('.tpl-stage'), frame = stage.querySelector('iframe'), save = dialog.querySelector('[data-save]'), close = dialog.querySelector('[data-close]');
    const dirty = () => JSON.stringify(t) !== first, fit = () => V.fit(stage, view);
    function paint() { // the page is drawn again where it was scrolled to
      const y = frame.contentWindow?.scrollY || 0;
      frame.onload = () => { if (y) frame.contentWindow.scrollTo({ top: y, behavior: 'instant' }); };
      frame.srcdoc = V.html({ ...t, id });
    }
    function show({ still = false } = {}) {
      save.disabled = !dirty();
      sure = false; close.textContent = 'סגירה';
      clearTimeout(timer);
      timer = setTimeout(paint, 200);
      if (still) return;
      const on = document.activeElement?.dataset?.to, y = box.scrollTop, asked = box.querySelector('[name="ask"]')?.value;
      box.innerHTML = fields(t, open);
      if (asked) box.querySelector('[name="ask"]').value = asked;
      box.scrollTop = y;
      if (on) box.querySelector(`[data-to="${on}"]`)?.focus({ preventScroll: true });
    }
    box.addEventListener('toggle', e => { const key = e.target.dataset.group; if (key) open[e.target.open ? 'add' : 'delete'](key); }, true);
    const change = e => {
      const { to } = e.target.dataset;
      if (!to) return;
      const value = e.target.type === 'checkbox' ? e.target.checked : 'number' in e.target.dataset ? Number(e.target.value) : e.target.value, next = structuredClone(t), path = to.split('.');
      if ('number' in e.target.dataset && e.target.value === '') return;
      let at = next;
      for (const key of path.slice(0, -1)) at = at[key];
      if (value === '' && ['fills', 'tiles'].includes(path[0])) delete at[path.at(-1)]; else at[path.at(-1)] = value;
      // Of the sections with a color of their own the last one that was chosen counts, and the oldest gives way.
      if (['fills', 'tiles'].includes(path[0]) && value) { const own = next[path[0]]; delete own[path[1]]; next[path[0]] = Object.fromEntries([...Object.entries(own).slice(-1), [path[1], value]]); }
      t = T.cleanTemplate(next);
      show({ still: ['text', 'textarea', 'color', 'number'].includes(e.target.type) });
    };
    box.addEventListener('change', change);
    box.addEventListener('input', e => { if (e.target.dataset.to === 'label' || e.target.dataset.to === 'words' || e.target.type === 'color') change(e); });
    box.addEventListener('submit', async e => {
      e.preventDefault();
      const ask = e.target.elements.ask.value.trim(), button = e.target.querySelector('button'), told = () => box.querySelector('.ted-say');
      if (!ask) return;
      button.disabled = true;
      told().textContent = 'Claude עובד על זה…';
      let answer = null;
      try { answer = await V.send('', 'POST', { ask, template: t }); } catch { /* told below */ }
      if (!dialog.isConnected) return;
      if (answer?.template) { t = T.cleanTemplate({ ...answer.template, words: t.words }); box.querySelector('[name="ask"]').value = ''; show(); told().textContent = 'שונה. עוד לא נשמר.'; } else { button.disabled = false; told().textContent = answer?.reason === 'off' ? 'Claude לא מחובר.' : 'זה לא הצליח. נסו שוב.'; }
    });
    dialog.addEventListener('click', async e => {
      const d = e.target.closest('button')?.dataset;
      if (!d) return;
      if (d.view) { view = d.view; dialog.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view))); fit(); } else if ('close' in d) leave(); else if ('invent' in d) { t = T.cleanTemplate({ ...t, drawing: { ...D.invent(), place: t.drawing.place } }); show(); } else if (d.shapeOff) { t.drawing.shapes.splice(Number(d.shapeOff), 1); t = T.cleanTemplate(t); show(); } else if ('shapeMore' in d) { open.add(`shape${t.drawing.shapes.length}`); t = T.cleanTemplate({ ...t, drawing: { ...t.drawing, shapes: [...t.drawing.shapes, { kind: 'circle', size: 24, color: 'accent' }] } }); show(); } else if ('save' in d) {
        save.disabled = true;
        try { const { template: done } = await V.send(`/${id.slice(2)}`, 'PATCH', { template: t }); dialog.close(); saved(done); } catch { save.disabled = false; save.textContent = 'לא נשמר, לנסות שוב'; }
      }
    });
    // Closing with changes asks once more, in the same button.
    function leave() { if (dirty() && !sure) { sure = true; close.textContent = 'לסגור בלי לשמור?'; return; } dialog.close(); }
    dialog.addEventListener('cancel', e => { e.preventDefault(); leave(); });
    dialog.addEventListener('close', () => { clearTimeout(timer); window.removeEventListener('resize', fit); dialog.remove(); });
    window.addEventListener('resize', fit);
    document.body.append(dialog);
    dialog.showModal();
    box.innerHTML = fields(t, open);
    fit();
    paint();
  }
  return { edit };
})();
