// Links that show where buyers come from: one for each staff member who sells, or one with a name for each place the page is shared.
// Loaded after dashboard.js, whose state and helpers it uses. The server's side is api/_lib/event-links.js.
(function () {
  const $ = id => document.getElementById(id);
  const list = $('linksList'), people = $('linkStaff'), form = $('linkNameForm'), kinds = $('linkKind');
  let jobId = null, data = null, kind = 'staff';

  const urlOf = link => `${location.origin}/e/${data.page.slug}?via=${link.code}`;
  const some = (n, one, many) => (n === 1 ? one : `${n.toLocaleString('he-IL')} ${many}`);
  const results = l => (!l.visits && !l.orders ? 'עוד לא נכנסו דרכו' : [some(l.visits, 'כניסה אחת', 'כניסות'), some(l.orders, 'הזמנה אחת', 'הזמנות'), some(l.tickets, 'כרטיס אחד', 'כרטיסים'),
    ...(l.incomeCents ? [formatCurrency(l.incomeCents / 100)] : [])].join(', '));

  async function ask(path, method = 'GET', body) {
    const res = await fetch(path, body ? { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { method }).catch(() => null);
    const answer = await res?.json().catch(() => ({}));
    if (res?.ok) return answer;
    alert(errorText(answer, 'הפעולה לא הצליחה. בדקו את החיבור ונסו שוב.'));
    return null;
  }

  function render() {
    kinds.hidden = !perms.canEdit;
    kinds.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.kind === kind)));
    form.hidden = !perms.canEdit || kind !== 'name';
    people.hidden = !perms.canEdit || kind !== 'staff';
    const free = state.staff.filter(s => !data.links.some(l => l.staffId === s.id));
    people.innerHTML = !state.staff.length ? '<p class="empty-hint">עוד אין אנשי צוות ברשימה. אפשר להוסיף אותם בעמוד הצוות.</p>'
      : !free.length ? '<p class="empty-hint">לכל אנשי הצוות כבר יש קישור.</p>'
      : `<p class="empty-hint">בחרו למי ליצור קישור. מה שיימכר דרכו יירשם על שמם.</p><div class="staff-toggle-list">${free.map(s =>
        `<button type="button" class="staff-toggle-chip" data-staff="${s.id}">${escapeHtml(s.name)}</button>`).join('')}${free.length > 1 ? '<button type="button" class="link-btn" data-staff="all">לכולם</button>' : ''}</div>`;

    const most = Math.max(1, ...data.links.map(l => l.orders), data.plain?.orders || 0);
    const bar = n => `<div class="staff-chart-track"><div class="staff-chart-fill" style="width:${Math.round(n / most * 100)}%"></div></div>`;
    list.innerHTML = `${data.page.published ? '' : '<p class="empty-hint">הדף עוד טיוטה. הקישורים יעבדו אחרי שתפרסמו אותו.</p>'}
      ${data.links.map(l => `<article class="link-row" data-link="${l.id}">
        <div class="link-row-top"><div class="link-row-who"><strong>${escapeHtml(l.name)}</strong><span>${results(l)}</span></div>
          <div class="done-job-actions">
            <button type="button" class="icon-btn" data-do="copy" title="העתקת הקישור" aria-label="העתקת הקישור של ${escapeHtml(l.name)}">${ICONS.link}</button>
            <button type="button" class="icon-btn" data-do="send" title="שליחה" aria-label="שליחת הקישור של ${escapeHtml(l.name)}">${ICONS.share}</button>
            ${perms.canEdit ? `<button type="button" class="icon-btn icon-btn-danger" data-do="delete" title="מחיקה" aria-label="מחיקת הקישור של ${escapeHtml(l.name)}">${ICONS.trash}</button>` : ''}
          </div></div>${bar(l.orders)}</article>`).join('')}
      ${data.links.length && data.plain ? `<article class="link-row is-plain"><div class="link-row-who"><strong>בלי קישור מעקב</strong><span>${some(data.plain.orders, 'הזמנה אחת', 'הזמנות')}, ${some(data.plain.tickets, 'כרטיס אחד', 'כרטיסים')}</span></div>${bar(data.plain.orders)}</article>` : ''}
      ${data.links.length ? '' : '<p class="empty-hint">עוד אין קישורים. הראשון שתיצרו יופיע כאן.</p>'}`;
  }

  async function copy(link, button) {
    try {
      await navigator.clipboard.writeText(urlOf(link));
      const was = button.innerHTML;
      button.innerHTML = ICONS.check;
      button.classList.add('is-done');
      setTimeout(() => { button.innerHTML = was; button.classList.remove('is-done'); }, 1600);
    } catch { prompt('העתיקו את הקישור:', urlOf(link)); }
  }
  // To the staff member themselves when there's a phone number, and otherwise the phone's own share sheet.
  function send(link, button) {
    const phone = state.staff.find(s => s.id === link.staffId)?.phone;
    if (phone) window.open(`https://wa.me/${toWhatsappPhone(phone)}?text=${encodeURIComponent(`הקישור שלך למכירת כרטיסים: ${urlOf(link)}`)}`, '_blank', 'noopener');
    else if (navigator.share) navigator.share({ url: urlOf(link) }).catch(() => {});
    else copy(link, button);
  }

  async function create(body) {
    const made = await ask(`/api/event-links?jobId=${jobId}`, 'POST', body);
    if (made) { data = made; render(); }
    return !!made;
  }

  document.addEventListener('event-links:open', async e => {
    jobId = e.detail.jobId;
    list.innerHTML = '<p class="empty-hint">טוענים את הקישורים</p>';
    people.innerHTML = '';
    kinds.hidden = form.hidden = true;
    openModal('eventLinks');
    const asked = jobId, answer = await ask(`/api/event-links?jobId=${asked}`);
    if (asked !== jobId) return;
    if (!answer?.page) { closeModals(); return; }
    data = answer;
    if (!state.staff.length) kind = 'name';
    render();
  });
  kinds.addEventListener('click', e => {
    const button = e.target.closest('[data-kind]');
    if (!button || !data) return;
    kind = button.dataset.kind;
    render();
    if (kind === 'name') form.elements.name.focus();
  });
  people.addEventListener('click', async e => {
    const button = e.target.closest('[data-staff]');
    if (!button) return;
    people.querySelectorAll('button').forEach(b => { b.disabled = true; });
    const staffIds = button.dataset.staff === 'all' ? [...people.querySelectorAll('.staff-toggle-chip')].map(b => b.dataset.staff) : [button.dataset.staff];
    if (!await create({ staffIds })) render();
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    if (await create({ name: form.elements.name.value })) { form.reset(); delete overlay.dataset.typed; }
    button.disabled = false;
  });
  list.addEventListener('click', async e => {
    const button = e.target.closest('[data-do]'), link = button && data.links.find(l => l.id === button.closest('[data-link]').dataset.link);
    if (!link) return;
    if (button.dataset.do === 'copy') copy(link, button);
    if (button.dataset.do === 'send') send(link, button);
    if (button.dataset.do !== 'delete' ||
      !await askConfirm('הקישור עדיין יפתח את הדף, אבל לא תראו יותר כמה הזמינו דרכו. הזמנות קיימות לא ישתנו.', { title: `מחיקת הקישור של ${link.name}`, okLabel: 'מחיקה', danger: true })) return;
    if (await ask(`/api/event-links/${link.id}`, 'DELETE')) { data.links = data.links.filter(l => l !== link); render(); }
  });

  // Staff who don't manage the event see only the link that's theirs, with what came through it.
  document.addEventListener('my-link:show', async e => {
    const { box } = e.detail, asked = e.detail.jobId;
    jobId = asked;
    const res = await fetch(`/api/event-links?jobId=${asked}`).catch(() => null);
    const answer = res?.ok ? await res.json() : null;
    if (jobId !== asked || !answer?.page?.published || !answer.links.length) return;
    data = answer;
    const link = data.links[0];
    box.innerHTML = `<div class="event-page-head"><h4>הקישור שלי למכירה</h4></div><p class="empty-hint">${results(link)}</p>
      <div class="card-actions event-page-actions"><button type="button" class="card-action" data-mine="share">${ICONS.share}<span>שיתוף</span></button><button type="button" class="card-action" data-mine="copy">${ICONS.link}<span>העתקה</span></button></div>`;
    box.hidden = false;
    box.querySelectorAll('[data-mine]').forEach(b => b.addEventListener('click', async () => {
      if (b.dataset.mine === 'share' && navigator.share) { navigator.share({ url: urlOf(link) }).catch(() => {}); return; }
      try { await navigator.clipboard.writeText(urlOf(link)); b.querySelector('span').textContent = 'הועתק'; } catch { prompt('העתיקו את הקישור:', urlOf(link)); }
    }));
  });
})();
