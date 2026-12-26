// Rating the page templates that the app makes (admin.html). Each one is shown as a finished site of a made-up event. Ratings decide what's
// made next, and good templates join the library that producers choose from. Loaded after admin.js, whose fetchJson and escapeHtml it uses.
(function () {
  const T = EventTemplates, P = EventPage, panel = document.getElementById('templatesPanel');
  let data = null, now = null, marks = {}, stars = 0, event = '', view = matchMedia('(max-width: 700px)').matches ? 'phone' : 'computer', making = false, problem = '', back = [];
  const EVENTS = Object.keys(T.EVENTS);
  const pressed = on => `aria-pressed="${on}"`;
  const eventFor = t => EVENTS[parseInt(t.id.slice(2, 8), 16) % EVENTS.length]; // always the same one for the same template
  const by = { ai: 'Claude', mix: 'שילוב אוטומטי' };
  const send = (url, method, body) => fetchJson(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });

  function show(t) {
    now = t;
    event = t ? eventFor(t) : '';
    stars = t?.rating || 0;
    marks = { ...t?.parts };
    draw();
    paint();
  }
  // The site itself. In the template's own colors on its own event, and on another event in that one's colors, as it'll be with a flyer.
  function paint() {
    const frame = document.getElementById('templateFrame');
    if (frame && now) frame.srcdoc = P.documentHtml(T.sample(now, event, event === eventFor(now)), { live: false });
    fit();
  }
  function fit() {
    const stage = panel.querySelector('.tpl-stage'), frame = document.getElementById('templateFrame');
    if (!stage || !frame) return;
    const wide = view === 'phone' ? 390 : 1280, scale = Math.min(1, stage.clientWidth / wide);
    Object.assign(frame.style, { width: `${wide}px`, height: `${stage.clientHeight / scale}px`, transform: `scale(${scale})`, left: `${(stage.clientWidth - wide * scale) / 2}px` });
  }

  const swatches = t => `<span class="tpl-colors" aria-hidden="true">${[t.palette.bg, t.palette.accent, t.palette.second, t.palette.text].map(c => `<i style="background:${escapeHtml(c)}"></i>`).join('')}</span>`;
  const ladder = (title, list, empty) => `<div><h4>${title}</h4>${list.length ? `<ul class="tpl-taste">${list.map(t => `<li><span>${escapeHtml(t.name)}</span><b dir="ltr">${t.score > 0 ? '+' : ''}${t.score}</b></li>`).join('')}</ul>` : `<p class="admin-panel-hint">${empty}</p>`}</div>`;
  function draw() {
    const left = data.waiting.length, { learned } = data, again = now?.rating;
    const rater = now ? `<div class="tpl-bar"><div class="tpl-name"><strong>${escapeHtml(now.label)}</strong><small>${by[now.madeBy] || ''}</small></div>
        <label class="tpl-pick"><span class="sr-only">אירוע לדוגמה</span><select data-event>${EVENTS.map(key => `<option value="${key}"${key === event ? ' selected' : ''}>${T.EVENTS[key].label}${key === eventFor(now) ? '' : ', בצבעים אחרים'}</option>`).join('')}</select></label>
        <div class="tpl-view" role="group" aria-label="תצוגה"><button type="button" data-view="phone" ${pressed(view === 'phone')}>טלפון</button><button type="button" data-view="computer" ${pressed(view === 'computer')}>מחשב</button></div></div>
      <div class="tpl-stage is-${view}"><iframe id="templateFrame" title="התבנית: ${escapeHtml(now.label)}"></iframe></div>
      <form class="tpl-form" id="templateForm">
        <div class="tpl-stars" role="radiogroup" aria-label="דירוג">${[1, 2, 3, 4, 5].map(n => `<label class="${n <= stars ? 'is-on' : ''}"><input type="radio" name="stars" value="${n}"${n === stars ? ' checked' : ''}><span aria-hidden="true">★</span><span class="sr-only">${n} מתוך 5</span></label>`).join('')}</div>
        <div class="tpl-parts" role="group" aria-label="מה טוב ומה לא">${Object.entries(T.PARTS).map(([key, label]) => `<button type="button" data-part="${key}" class="${marks[key] > 0 ? 'is-good' : marks[key] < 0 ? 'is-bad' : ''}" aria-label="${label}: ${marks[key] > 0 ? 'טוב' : marks[key] < 0 ? 'לא טוב' : 'לא סומן'}">${marks[key] > 0 ? '👍 ' : marks[key] < 0 ? '👎 ' : ''}${label}</button>`).join('')}</div>
        <p class="admin-panel-hint">לחיצה על חלק מסמנת שהוא טוב, ועוד אחת שהוא לא טוב. לא חובה.</p>
        <textarea name="note" rows="2" maxlength="500" dir="auto" placeholder="משהו שכדאי ללמוד מזה? (לא חובה)" aria-label="הערה">${escapeHtml(now.note || '')}</textarea>
        <div class="tpl-send"><button type="submit" class="btn btn-primary"${stars ? '' : ' disabled'}>${again ? 'שמירת הדירוג' : 'שמירה והבאה'}</button>${again ? '<button type="button" class="btn btn-ghost" data-next>חזרה לממתינות</button>' : back.length ? '<button type="button" class="btn btn-ghost" data-back>הקודמת</button>' : ''}</div>
      </form>` : `<div class="tpl-empty"><p>${making ? 'מכינים תבניות חדשות לפי מה שלמדנו. זה לוקח עד דקה.' : problem ? '' : 'אין תבניות שממתינות לדירוג.'}</p>${making ? '' : '<button type="button" class="btn btn-primary" data-make>להכין תבניות</button>'}</div>`;
    const liked = data.rated.filter(t => t.inLibrary);
    const row = t => `<li><button type="button" class="tpl-open" data-show="${t.id}">${swatches(t)}<span><strong>${escapeHtml(t.label)}</strong><small>${'★'.repeat(t.rating)}</small></span></button><label class="tpl-share"><input type="checkbox" data-share="${t.id}"${t.inLibrary ? ' checked' : ''}> למפיקים</label></li>`;
    const typed = panel.querySelector('textarea'), kept = typed && typed.dataset.of === now?.id ? typed.value : null;
    panel.innerHTML = `<p class="tpl-count" role="status">${left ? `${left} ממתינות לדירוג` : ''}${left && making ? ', ועוד בדרך' : ''}${problem ? ` <span class="tpl-problem">${escapeHtml(problem)}</span>` : ''}</p>${rater}
      <details class="tpl-more"><summary>מה למדנו עד עכשיו</summary><p class="admin-panel-hint">מ־${learned.ratings} דירוגים שלך ומ־${learned.pages} דפים שפורסמו אצל ${learned.producers} מפיקים. מהדפים לומדים רק את בחירות העיצוב, לא את התוכן. ${data.ai ? '' : 'Claude לא מחובר, ולכן התבניות נוצרות בשילוב אוטומטי של מה שעבד.'}</p>
        <div class="tpl-learned">${ladder('עובד טוב', learned.liked, 'עוד מעט דירוגים מדי.')}${ladder('עובד פחות', learned.disliked, 'עוד מעט דירוגים מדי.')}</div>
        <button type="button" class="btn btn-ghost btn-sm" data-copy>העתקת סיכום ל־Claude</button> <span class="admin-panel-hint" id="templatesCopied" role="status"></span></details>
      <details class="tpl-more"${data.rated.length && !now ? ' open' : ''}><summary>הספרייה: ${liked.length} מוצעות למפיקים, ${data.rated.length} דורגו</summary>
        <p class="admin-panel-hint">תבנית שקיבלה 4 כוכבים או יותר נכנסת לספרייה ומופיעה למפיקים בעורך, תחת "תבנית". אפשר להוציא ולהחזיר כאן.</p><ul class="tpl-library">${data.rated.map(row).join('')}</ul></details>`;
    const note = panel.querySelector('textarea');
    if (note) { note.dataset.of = now.id; if (kept !== null) note.value = kept; }
  }
  // Changes in the form alone: the site above it mustn't start over.
  function redraw() {
    const frame = document.getElementById('templateFrame'), form = panel.querySelector('.tpl-form');
    if (!frame || !form) { draw(); paint(); return; }
    const open = [...panel.querySelectorAll('details')].map(d => d.open), focused = document.activeElement?.closest?.('.tpl-form') && [document.activeElement.dataset.part, document.activeElement.value];
    const note = form.elements.note.value;
    form.querySelectorAll('.tpl-stars label').forEach((label, i) => label.classList.toggle('is-on', i < stars));
    form.querySelectorAll('[data-part]').forEach(b => { const m = marks[b.dataset.part], label = T.PARTS[b.dataset.part]; b.className = m > 0 ? 'is-good' : m < 0 ? 'is-bad' : ''; b.textContent = `${m > 0 ? '👍 ' : m < 0 ? '👎 ' : ''}${label}`; b.setAttribute('aria-label', `${label}: ${m > 0 ? 'טוב' : m < 0 ? 'לא טוב' : 'לא סומן'}`); });
    form.querySelector('[type="submit"]').disabled = !stars;
    form.elements.note.value = note;
    panel.querySelectorAll('details').forEach((d, i) => { d.open = open[i]; });
    if (focused?.[0]) form.querySelector(`[data-part="${focused[0]}"]`)?.focus();
  }

  // Makes more in the background while the last ones are still being rated.
  async function more() {
    if (making) return;
    making = true; problem = '';
    if (!now) draw();
    let fresh = null;
    try { fresh = await send('/api/admin-templates', 'POST'); } catch { problem = 'לא הצלחנו להכין תבניות. נסו שוב.'; }
    making = false;
    if (fresh) data = fresh;
    if (!now) { if (data.waiting.length) show(data.waiting[0]); else draw(); } else { const count = panel.querySelector('.tpl-count'); if (count) count.textContent = `${data.waiting.length} ממתינות לדירוג`; }
  }
  async function load() {
    try { data = await fetchJson('/api/admin-templates'); } catch { panel.innerHTML = '<p class="admin-panel-hint">התבניות לא נטענו. ייתכן שצריך להריץ את עדכון מסד הנתונים. <button type="button" class="btn btn-ghost btn-sm" data-reload>ניסיון נוסף</button></p>'; return; }
    show(data.waiting[0] || null);
    if (data.waiting.length < 4) more();
  }

  panel.addEventListener('submit', async e => {
    e.preventDefault();
    const t = now, body = { rating: stars, parts: marks, note: e.target.elements.note.value }, first = !t.rating;
    e.target.querySelector('[type="submit"]').disabled = true;
    let saved;
    try { saved = (await send(`/api/admin-templates/${t.id.slice(2)}`, 'PATCH', body)).template; } catch { problem = 'הדירוג לא נשמר. נסו שוב.'; panel.querySelector('.tpl-count').textContent = problem; e.target.querySelector('[type="submit"]').disabled = false; return; }
    problem = '';
    data.waiting = data.waiting.filter(w => w.id !== t.id);
    data.rated = [saved, ...data.rated.filter(r => r.id !== t.id)];
    if (first) { data.learned.ratings++; back = [t.id]; }
    show(data.waiting[0] || null);
    panel.scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (data.waiting.length < 4) more(); else fetchJson('/api/admin-templates').then(fresh => { data = fresh; }).catch(() => {}); // what was learned from this rating
  });
  panel.addEventListener('change', async e => {
    const d = e.target.dataset;
    if (e.target.name === 'stars') { stars = Number(e.target.value); redraw(); } else if ('event' in d) { event = e.target.value; paint(); } else if (d.share) {
      const t = data.rated.find(r => r.id === d.share), on = e.target.checked;
      try { await send(`/api/admin-templates/${d.share.slice(2)}`, 'PATCH', { inLibrary: on }); t.inLibrary = on; } catch { e.target.checked = !on; }
    }
  });
  panel.addEventListener('click', async e => {
    const button = e.target.closest('button'), d = button?.dataset;
    if (!d) return;
    if (d.part) { marks[d.part] = { undefined: 1, 1: -1 }[marks[d.part]]; if (!marks[d.part]) delete marks[d.part]; redraw(); } else if (d.view) {
      view = d.view;
      panel.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === view)));
      panel.querySelector('.tpl-stage').className = `tpl-stage is-${view}`;
      fit();
    } else if (d.show || 'back' in d) { const t = data.rated.find(r => r.id === (d.show || back[0])); if (t) { show(t); panel.scrollIntoView({ block: 'start', behavior: 'smooth' }); } } else if ('next' in d) show(data.waiting[0] || null);
    else if ('make' in d) more(); else if ('reload' in d) load(); else if ('copy' in d) {
      const { learned, rated } = data, line = t => `${t.name} (${t.score})`;
      const text = [`דירוגים: ${learned.ratings}, דפים שפורסמו: ${learned.pages}`, `עובד טוב: ${learned.liked.map(line).join(' | ')}`, `עובד פחות: ${learned.disliked.map(line).join(' | ')}`, ...rated.slice(0, 60).map(t => `${t.rating}/5 ${t.label}: ${t.hero}, ${t.scene === 'none' ? t.motif : t.scene}, ${t.titles}, ${t.font}, ${Object.entries(t.layouts).map(l => l.join('=')).join(' ')}${Object.keys(t.parts).length ? ` [${Object.entries(t.parts).map(([k, m]) => (m > 0 ? '+' : '-') + k).join(' ')}]` : ''}${t.note ? ` "${t.note}"` : ''}`)].join('\n');
      const said = document.getElementById('templatesCopied');
      try { await navigator.clipboard.writeText(text); said.textContent = 'הועתק'; } catch { said.textContent = 'ההעתקה לא הצליחה'; }
    }
  });
  window.addEventListener('resize', fit);
  // Loaded only when it's reached: the page above it is opened far more often than templates are rated.
  new IntersectionObserver((seen, watch) => { if (seen.some(s => s.isIntersecting)) { watch.disconnect(); load(); } }, { rootMargin: '300px' }).observe(document.getElementById('templatesSection'));
})();
