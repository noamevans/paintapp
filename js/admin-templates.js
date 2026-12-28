// Rating the page templates that the app makes (admin.html). Ratings and notes decide what's made next. A template is in the producers'
// library from the start, and one or two stars take it out. Loaded after admin.js, whose fetchJson and escapeHtml it uses.
(function () {
  const T = EventTemplates, V = TemplateView, panel = document.getElementById('templatesPanel');
  let data = null, now = null, marks = {}, said = {}, stars = 0, event = '', view = V.first(), making = false, problem = '', back = null;
  // Comparing two instead of rating one. The way that was used last is the one that opens.
  const D = TemplateDuel, duel = { on: false, pair: null, view: 'phone', reasons: new Set(), skipped: new Set(), asked: new Set(), decision: null, busy: false };
  try { duel.on = localStorage.getItem('templates-duel') === '1'; } catch { /* no storage, so it opens with the stars */ }
  const dueling = () => duel.on && !now?.rating && D.can(data);

  function show(t) {
    now = t;
    event = t ? V.eventFor(t) : '';
    stars = t?.rating || 0;
    marks = { ...t?.parts };
    said = { ...t?.partNotes };
    draw();
    paint();
  }
  // Stays with the same two until something is chosen, unless one of them is gone.
  function nextPair() {
    const here = id => [...data.waiting, ...data.rated].find(t => t.id === id);
    duel.pair = duel.pair?.map(t => here(t.id)).every(Boolean) ? duel.pair.map(t => here(t.id)) : D.next(data, duel.skipped);
  }
  function paint() {
    if (data && dueling()) { D.paint(panel, duel); return; }
    const frame = document.getElementById('templateFrame');
    if (frame && now) frame.srcdoc = V.html(now, event);
    V.fit(panel.querySelector('.tpl-stage'), view);
  }
  const markOf = key => (marks[key] > 0 ? 'טוב' : marks[key] < 0 ? 'לא טוב' : 'לא סומן'), face = key => (marks[key] > 0 ? '👍 ' : marks[key] < 0 ? '👎 ' : '');
  // Whatever was marked gets a line of its own, so that a note says exactly what it's about.
  const noteLines = () => Object.keys(T.PARTS).filter(key => marks[key]).map(key => `<label>${T.PARTS[key]}<input data-about="${key}" maxlength="300" dir="auto" autocomplete="off" placeholder="${marks[key] > 0 ? 'מה טוב כאן?' : 'מה לשנות?'}" value="${escapeHtml(said[key] || '')}"></label>`).join('');
  const ladder = (title, list) => `<div><h4>${title}</h4>${list.length ? `<ul class="tpl-taste">${list.map(t => `<li><span>${escapeHtml(t.name)}</span><b dir="ltr">${t.score > 0 ? '+' : ''}${t.score}</b></li>`).join('')}</ul>` : '<p class="admin-panel-hint">עוד מעט דירוגים מדי.</p>'}</div>`;
  const countText = () => (problem ? escapeHtml(problem) : `${data.waiting.length ? `${data.waiting.length} ממתינות לדירוג` : ''}${making ? `${data.waiting.length ? ', ו' : ''}מכינים עוד. זה לוקח עד דקה.` : ''}`);
  function tellCount() { const count = panel.querySelector('.tpl-count'); if (count) { count.textContent = ''; count.innerHTML = countText(); } const button = panel.querySelector('[data-make-now]'); if (button) button.disabled = making; }
  function draw() {
    if (dueling()) nextPair();
    const { learned } = data, again = now?.rating;
    const wish = panel.querySelector('#templateWish')?.value ?? data.wishes, open = panel.querySelector('.tpl-more')?.open;
    const rater = now ? `<div class="tpl-bar"><div class="tpl-name"><strong>${escapeHtml(now.label)}</strong><small>${V.by[now.madeBy] || ''}</small>${TemplateLooks.note(now)}</div>
        <label class="tpl-pick"><span class="sr-only">אירוע לדוגמה</span><select data-event>${V.EVENTS.map(key => `<option value="${key}"${key === event ? ' selected' : ''}>${T.EVENTS[key].label}${key === V.eventFor(now) ? '' : ', בצבעים אחרים'}</option>`).join('')}</select></label>${V.views(view)}</div>
      <div class="tpl-stage is-${view}"><iframe id="templateFrame" title="התבנית: ${escapeHtml(now.label)}"></iframe></div>
      <form class="tpl-form" id="templateForm">
        <div class="tpl-stars" role="radiogroup" aria-label="דירוג">${[1, 2, 3, 4, 5].map(n => `<label class="${n <= stars ? 'is-on' : ''}"><input type="radio" name="stars" value="${n}"${n === stars ? ' checked' : ''}><span aria-hidden="true">★</span><span class="sr-only">${n} מתוך 5</span></label>`).join('')}</div>
        <div class="tpl-parts" role="group" aria-label="מה טוב ומה לא">${Object.entries(T.PARTS).map(([key, label]) => `<button type="button" data-part="${key}" class="${marks[key] > 0 ? 'is-good' : marks[key] < 0 ? 'is-bad' : ''}" aria-label="${label}: ${markOf(key)}">${face(key)}${label}</button>`).join('')}</div>
        <p class="admin-panel-hint">לחיצה על חלק מסמנת שהוא טוב, ועוד אחת שהוא לא טוב. לכל חלק שסומן אפשר לכתוב הערה.</p>
        <div class="tpl-notes">${noteLines()}</div>
        <textarea name="note" rows="2" maxlength="500" dir="auto" placeholder="הערה על כל התבנית (לא חובה)" aria-label="הערה על כל התבנית">${escapeHtml(now.note || '')}</textarea>
        <div class="tpl-send"><button type="submit" class="btn btn-primary"${stars ? '' : ' disabled'}>${again ? 'שמירת הדירוג' : 'שמירה והבאה'}</button><button type="button" class="btn btn-ghost" data-edit>עריכה</button>${again ? '<button type="button" class="btn btn-ghost" data-next>חזרה לממתינות</button>' : back ? '<button type="button" class="btn btn-ghost" data-back>הקודמת</button>' : ''}</div>
      </form>` : `<div class="tpl-empty"><p>${making || problem ? '' : 'אין תבניות שממתינות לדירוג.'}</p></div>`;
    panel.innerHTML = `<form class="tpl-wish" id="templateWishForm"><label for="templateWish">מה לנסות בתבניות הבאות?</label><textarea id="templateWish" rows="2" maxlength="1000" dir="auto" placeholder="למשל: יותר איורים של טבע, רקעים בהירים, פחות שמות ענקיים">${escapeHtml(wish || '')}</textarea>
        <div><button type="submit" class="btn btn-primary btn-sm" data-make-now${making ? ' disabled' : ''}>להכין 4 עכשיו</button><span class="admin-panel-hint">${data.ai ? 'הבקשה נשמרת וממשיכה לתבניות הבאות עד שתשנו אותה.' : 'Claude לא מחובר, ולכן אי אפשר לקרוא בקשות והערות במילים. הדירוגים והסימונים כן משפיעים.'}</span></div></form>
      <p class="tpl-count" role="status">${countText()}</p>${data.waiting.length && !again ? '<p class="tpl-refresh"><button type="button" class="btn btn-ghost btn-sm" data-refresh>להחליף את הממתינות בתבניות חדשות</button></p>' : ''}${TemplateLooks.status(data)}${!again && D.can(data) ? `<div class="tpl-view tpl-way" role="group" aria-label="איך לדרג"><button type="button" data-way="stars" aria-pressed="${!duel.on}">בכוכבים</button><button type="button" data-way="duel" aria-pressed="${duel.on}">מה עדיף?</button></div>` : ''}${dueling() ? D.html(duel) : rater}
      <details class="tpl-more"${open ? ' open' : ''}><summary>מה למדנו עד עכשיו</summary><p class="admin-panel-hint">מ־${learned.ratings} דירוגים, ${learned.deleted} מחיקות ו־${learned.pages} דפים שפורסמו אצל ${learned.producers} מפיקים. מהדפים לומדים רק את בחירות העיצוב, לא את התוכן.</p>
        <div class="tpl-learned">${ladder('עובד טוב', learned.liked)}${ladder('עובד פחות', learned.disliked)}</div>
        <button type="button" class="btn btn-ghost btn-sm" data-copy>העתקת סיכום ל־Claude</button> <span class="admin-panel-hint" id="templatesCopied" role="status"></span></details>`;
    TemplateLooks.show(data, async id => { data = await fetchJson('/api/admin-templates'); if (duel.on) redrawAll(); else show(data.waiting.find(t => t.id === id) || data.waiting[0] || null); panel.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
    watchLooks();
  }
  const redrawAll = () => { draw(); paint(); };
  // While templates are being looked at: whether some are ready.
  let watching = 0, until = 0;
  function watchLooks(more = 0) {
    if (more) until = Date.now() + more;
    if (watching || !data.checking || Date.now() > until) return;
    watching = setTimeout(async () => {
      watching = 0;
      const before = data.waiting.length;
      if (!document.hidden) try { data = await fetchJson('/api/admin-templates'); } catch { /* next time */ }
      if (data.waiting.length !== before && !now && !duel.pair) show(data.waiting[0] || null); else { const line = panel.querySelector('.look-status'); if (line) line.outerHTML = TemplateLooks.status(data) || '<p class="look-status" role="status">הבדיקה הסתיימה.</p>'; tellCount(); }
      watchLooks();
    }, 25000);
  }
  // Changes in the form alone: the site above it mustn't start over.
  function redraw() {
    const form = panel.querySelector('.tpl-form');
    if (!form) return;
    form.querySelectorAll('.tpl-stars label').forEach((label, i) => label.classList.toggle('is-on', i < stars));
    form.querySelectorAll('[data-part]').forEach(b => { const key = b.dataset.part; b.className = marks[key] > 0 ? 'is-good' : marks[key] < 0 ? 'is-bad' : ''; b.textContent = face(key) + T.PARTS[key]; b.setAttribute('aria-label', `${T.PARTS[key]}: ${markOf(key)}`); });
    form.querySelector('[type="submit"]').disabled = !stars;
  }

  // Only when the admin asks: templates aren't made by themselves.
  async function more(body = {}) {
    if (making) return;
    making = true; problem = '';
    tellCount();
    const before = data.waiting.length;
    let fresh = null;
    try { fresh = await V.send('', 'POST', body); } catch { problem = 'לא הצלחנו להכין תבניות. נסו שוב.'; }
    making = false;
    if (fresh) { data = fresh; watchLooks(12 * 60000); V.changed.tell('rating'); if (body.now && data.waiting.length <= before && !data.checking) problem = 'יש כבר הרבה תבניות שממתינות. דרגו כמה מהן קודם.'; }
    if (!now && data.waiting.length) show(data.waiting[0]); else if (duel.on || !now) redrawAll(); else tellCount();
  }
  async function load() {
    try { data = await fetchJson('/api/admin-templates'); } catch { panel.innerHTML = '<p class="admin-panel-hint">התבניות לא נטענו. ייתכן שצריך להריץ את עדכון מסד הנתונים. <button type="button" class="btn btn-ghost btn-sm" data-reload>ניסיון נוסף</button></p>'; return; }
    show(data.waiting[0] || null);
  }

  async function choose(choice) {
    const [a, b] = duel.pair;
    if (duel.busy) return;
    problem = '';
    if (choice === 'skip') duel.skipped.add(D.key(a.id, b.id));
    else {
      duel.busy = true;
      panel.querySelectorAll('[data-better]').forEach(button => { button.disabled = true; });
      try { await V.send('', 'POST', { duel: { a: a.id.slice(2), b: b.id.slice(2), choice, parts: [...duel.reasons] } }); } catch { problem = 'הבחירה לא נשמרה. נסו שוב.'; }
      duel.busy = false;
      if (problem) { redrawAll(); return; }
      data.duels.unshift({ a: a.id, b: b.id, choice });
      duel.decision = D.decided(data, [a, b], duel.asked);
    }
    duel.reasons.clear();
    duel.pair = null;
    redrawAll();
    panel.querySelector('.tpl-way').scrollIntoView({ block: 'start', behavior: 'smooth' });
  }
  // Five stars or out, for a template that won or lost again and again.
  async function decide(yes) {
    const { t, good } = duel.decision;
    duel.asked.add(t.id);
    if (yes) {
      problem = '';
      try {
        if (good) data.rated.unshift((await V.send(`/${t.id.slice(2)}`, 'PATCH', { rating: 5, parts: t.parts, partNotes: t.partNotes, note: t.note })).template); else await V.send(`/${t.id.slice(2)}`, 'DELETE');
        data.waiting = data.waiting.filter(w => w.id !== t.id);
        if (now?.id === t.id) now = data.waiting[0] || null;
        V.changed.tell('rating');
      } catch { problem = 'השינוי לא נשמר. נסו שוב.'; duel.asked.delete(t.id); }
    }
    if (!problem) duel.decision = null;
    redrawAll();
  }

  panel.addEventListener('submit', async e => {
    e.preventDefault();
    if (e.target.id === 'templateWishForm') { more({ now: true, wishes: e.target.querySelector('textarea').value }); return; }
    const t = now, body = { rating: stars, parts: marks, partNotes: Object.fromEntries(Object.entries(said).filter(([key]) => marks[key])), note: e.target.elements.note.value }, send = e.target.querySelector('[type="submit"]');
    send.disabled = true;
    let saved;
    try { saved = (await V.send(`/${t.id.slice(2)}`, 'PATCH', body)).template; } catch { problem = 'הדירוג לא נשמר. נסו שוב.'; tellCount(); send.disabled = false; return; }
    problem = '';
    data.waiting = data.waiting.filter(w => w.id !== t.id);
    data.rated = [saved, ...data.rated.filter(r => r.id !== t.id)];
    if (!t.rating) { data.learned.ratings++; back = t.id; }
    show(data.waiting[0] || null);
    V.changed.tell('rating');
    panel.querySelector('.tpl-count').scrollIntoView({ block: 'start', behavior: 'smooth' });
    fetchJson('/api/admin-templates').then(fresh => { data = fresh; }).catch(() => {}); // what was learned from this rating
  });
  panel.addEventListener('change', e => {
    if (e.target.name === 'stars') { stars = Number(e.target.value); redraw(); } else if ('event' in e.target.dataset) { event = e.target.value; paint(); }
  });
  panel.addEventListener('input', e => { const key = e.target.dataset.about; if (key) said[key] = e.target.value; });
  panel.addEventListener('click', async e => {
    const button = e.target.closest('button'), d = button?.dataset;
    if (!d) return;
    if (d.refresh !== undefined) {
      if (making || !confirm(`${data.waiting.length} התבניות שממתינות לדירוג יימחקו, ו־12 חדשות יבואו במקומן. מה שכבר דורג או נמצא בספרייה נשאר.`)) return;
      making = true; problem = ''; tellCount(); button.disabled = true;
      try { data = await V.send('', 'POST', { refresh: true }); watchLooks(12 * 60000); duel.pair = null; V.changed.tell('rating'); } catch { problem = 'לא הצלחנו להחליף את התבניות. נסו שוב.'; }
      making = false;
      if (problem) { button.disabled = false; tellCount(); } else show(data.waiting[0] || null);
      return;
    }
    if (d.lookNow !== undefined) {
      button.disabled = true;
      let started = false;
      try { ({ started } = await V.send('', 'POST', { look: true })); } catch { /* told below */ }
      button.textContent = started ? 'הבדיקה התחילה' : 'לא הצליח להתחיל';
      if (started) watchLooks(12 * 60000);
      return;
    }
    if (d.way) {
      duel.on = d.way === 'duel';
      try { localStorage.setItem('templates-duel', duel.on ? '1' : '0'); } catch { /* only for this visit */ }
      redrawAll();
      panel.querySelector(`[data-way="${d.way}"]`)?.focus();
      return;
    }
    if (d.reason) { if (!duel.reasons.delete(d.reason)) duel.reasons.add(d.reason); button.setAttribute('aria-pressed', String(duel.reasons.has(d.reason))); return; }
    if (d.better) { await choose(d.better); return; }
    if (d.decide) { await decide(d.decide === 'yes'); return; }
    if (d.view && dueling()) {
      duel.view = d.view;
      panel.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === duel.view)));
      panel.querySelector('.duel').className = `duel is-${duel.view}`;
      D.fit(panel, duel.view);
      return;
    }
    if (d.part) {
      marks[d.part] = { undefined: 1, 1: -1 }[marks[d.part]];
      if (!marks[d.part]) delete marks[d.part];
      redraw();
      panel.querySelector('.tpl-notes').innerHTML = noteLines();
    } else if (d.view) {
      view = d.view;
      panel.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
      panel.querySelector('.tpl-stage').className = `tpl-stage is-${view}`;
      V.fit(panel.querySelector('.tpl-stage'), view);
    } else if ('back' in d) { const t = data.rated.find(r => r.id === back); if (t) show(t); } else if ('next' in d) show(data.waiting[0] || null);
    else if ('edit' in d) TemplateLibrary.edit(now, { ai: data.ai, saved: t => { const at = data.waiting.findIndex(w => w.id === t.id); if (at >= 0) data.waiting[at] = t; data.rated = data.rated.map(r => (r.id === t.id ? t : r)); const kept = { stars, marks, said, note: panel.querySelector('.tpl-form textarea').value }; now = { ...t, note: kept.note }; draw(); ({ stars, marks, said } = kept); redraw(); panel.querySelector('.tpl-notes').innerHTML = noteLines(); paint(); } });
    else if ('reload' in d) load(); else if ('copy' in d) {
      const { learned, rated } = data, line = t => `${t.name} (${t.score})`;
      const text = [`דירוגים: ${learned.ratings}, מחיקות: ${learned.deleted}, דפים שפורסמו: ${learned.pages}`, ...(data.wishes ? [`בקשה: "${data.wishes}"`] : []), `עובד טוב: ${learned.liked.map(line).join(' | ')}`, `עובד פחות: ${learned.disliked.map(line).join(' | ')}`,
        ...rated.slice(0, 60).map(t => `${t.rating}/5 ${t.label}: ${t.hero}${t.drawing ? ` (${EventDrawing.kindsOf(t.drawing).join(', ')})` : ''}, ${t.scene === 'none' ? t.motif : t.scene}, ${t.titles}, ${t.font}, ${Object.entries(t.layouts).map(l => l.join('=')).join(' ')}${Object.entries(t.parts).map(([k, m]) => ` [${m > 0 ? '+' : '-'}${k}${t.partNotes?.[k] ? `: "${t.partNotes[k]}"` : ''}]`).join('')}${t.note ? ` "${t.note}"` : ''}`)].join('\n');
      const told = document.getElementById('templatesCopied');
      try { await navigator.clipboard.writeText(text); told.textContent = 'הועתק'; } catch { told.textContent = 'ההעתקה לא הצליחה'; }
    }
  });
  window.addEventListener('resize', () => (data && dueling() ? D.fit(panel, duel.view) : V.fit(panel.querySelector('.tpl-stage'), view)));
  // Something was edited or deleted in the library below.
  V.changed.hear('rating', async () => {
    if (!data) return;
    try { data = await fetchJson('/api/admin-templates'); } catch { return; }
    const same = now && [...data.waiting, ...data.rated].find(t => t.id === now.id);
    if (dueling()) { if (!duel.decision) redrawAll(); return; }
    if (!same) show(data.waiting[0] || null); else { if (JSON.stringify(V.html(same, event)) !== JSON.stringify(V.html(now, event))) { now = { ...same, note: now.note }; paint(); } tellCount(); }
  });
  // Loaded only when it's reached: the page above it is opened far more often than templates are rated.
  new IntersectionObserver((seen, watch) => { if (seen.some(s => s.isIntersecting)) { watch.disconnect(); load(); } }, { rootMargin: '300px' }).observe(document.getElementById('templatesSection'));
})();
