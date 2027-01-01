// What the person at the door sees after a scan. A scan only reads the ticket; it's used once they approve the entry.
// The camera and the reading of the code are in dashboard.js (openScanModal, scanLoop), which this is loaded after.
(function () {
  const screen = document.getElementById('scanResult'), banner = document.getElementById('scanResultBanner');
  const IDLE = 'כוונו את המצלמה לקוד שבכרטיס';
  let code = null, turn = 0;

  const icon = body => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  const MARKS = { yes: icon('<path d="m5 12.5 4.5 4.5L19 7.5"/>'), no: icon('<path d="M7 7l10 10M17 7 7 17"/>'), again: icon('<path d="M12 7.5V12l3 2"/><circle cx="12" cy="12" r="8.5"/>'), ask: icon('<path d="M12 7v6.5M12 17h.01"/>') };
  const BUTTONS = { approve: 'אישור כניסה', cancel: 'ביטול', next: 'לכרטיס הבא', retry: 'ניסיון נוסף' };
  const dotted = iso => (iso ? iso.slice(0, 10).split('-').reverse().map(Number).join('.') : '');
  const eventLine = t => [t.eventTitle, t.categoryName].filter(Boolean).join(', ');

  // tone is the color of the whole screen, so the answer is clear from a distance: go, done, warn or stop.
  function show({ tone, mark, title, name, text, facts = [], event, buttons }) {
    screen.className = `scan-result is-${tone}`;
    screen.innerHTML = `<div class="scan-result-top"><p class="scan-result-state">${MARKS[mark]}<span id="scanResultTitle" tabindex="-1">${escapeHtml(title)}</span></p>
      ${name ? `<h4 dir="auto">${escapeHtml(name)}</h4>` : ''}
      ${facts.length ? `<dl>${facts.map(([label, value]) => `<div><dt>${label}</dt><dd><bdi>${escapeHtml(value)}</bdi></dd></div>`).join('')}</dl>` : ''}
      ${text ? `<p class="scan-result-text">${escapeHtml(text)}</p>` : ''}${event ? `<p class="scan-result-event">${escapeHtml(event)}</p>` : ''}</div>
      ${buttons ? `<div class="scan-result-actions">${buttons.map((key, i) => `<button type="button" class="${i ? 'is-second' : ''}" data-scan="${key}">${BUTTONS[key]}</button>`).join('')}</div>` : ''}`;
    screen.hidden = false;
    document.getElementById('scanResultTitle').focus({ preventScroll: true });
  }
  const missing = () => show({ tone: 'stop', mark: 'no', title: 'הכרטיס לא קיים', text: 'הקוד הזה לא שייך לאף כרטיס אצלכם. אולי ההזמנה בוטלה, או שזה כרטיס למקום אחר.', buttons: ['next'] });
  const offline = () => show({ tone: 'warn', mark: 'ask', title: 'הכרטיס לא נבדק', text: 'אין חיבור לאינטרנט. בדקו את החיבור ונסו שוב.', buttons: ['retry', 'cancel'] });
  function used(t) {
    const at = new Date(t.checkedInAt), time = at.toLocaleTimeString('he-IL', { hour: '2-digit', minute: '2-digit' });
    const today = at.toDateString() === new Date().toDateString();
    show({ tone: 'stop', mark: 'again', title: 'הכרטיס כבר נסרק', name: t.buyerName, text: `נכנסו איתו ${today ? 'היום' : `ב-${at.getDate()}.${at.getMonth() + 1}`} בשעה ${time}.`, event: eventLine(t), buttons: ['next'] });
  }
  function legit(t) {
    const passport = /^P/.test(t.idNumber || '');
    const other = t.day === 'ahead' ? `האירוע רק ב-${dotted(t.date)}` : t.day === 'past' ? `האירוע היה ב-${dotted(t.date)}` : '';
    show({
      tone: other ? 'warn' : 'go', mark: other ? 'ask' : 'yes', title: other || 'כרטיס תקף', name: t.buyerName || 'ללא שם',
      facts: [[passport ? 'מספר דרכון' : 'תעודת זהות', t.idNumber ? t.idNumber.replace(/^P/, '') : 'לא נמסרה'],
        ['תאריך לידה', t.birthDate ? `${dotted(t.birthDate)} (גיל ${t.age})` : t.age ? `לא נמסר (גיל ${t.age})` : 'לא נמסר']],
      event: eventLine(t), buttons: ['approve', 'cancel']
    });
  }

  async function ask(action) {
    const res = await fetch(`/api/tickets?action=${action}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) }).catch(() => null);
    const data = await res?.json().catch(() => null);
    return { status: res?.status || 0, ticket: data?.ticket };
  }
  // What to do with an answer that isn't "fine". Returns false when it was fine.
  function refused({ status, ticket }) {
    if (status === 200 && ticket) return false;
    if (status === 409 && ticket) used(ticket); else if (status === 404) missing(); else offline();
    return true;
  }
  async function read() {
    const mine = ++turn;
    banner.textContent = 'בודקים את הכרטיס';
    const answer = await ask('scan');
    if (mine !== turn || !modals.scan.classList.contains('open')) return;
    banner.textContent = IDLE;
    if (!refused(answer)) legit(answer.ticket);
  }
  let approving = false;
  async function approve(again = false) {
    approving = true;
    const mine = ++turn;
    screen.querySelectorAll('button').forEach(b => { b.disabled = true; });
    let answer = await ask('checkin');
    if (mine !== turn) return;
    // The approval did arrive before, and only its answer got lost on the way.
    if (again && answer.status === 409 && answer.ticket?.byMe) answer = { ...answer, status: 200 };
    if (refused(answer)) return;
    approving = false;
    show({ tone: 'done', mark: 'yes', title: 'הכניסה אושרה', name: answer.ticket.buyerName });
    refreshTicketsPage();
    setTimeout(() => { if (mine === turn) resume(); }, 1400);
  }
  // Back to the camera. The same code is left alone for a moment, or it would be read again right away.
  function resume() {
    closeScanResult();
    lastScannedCode = code;
    lastScanTime = Date.now();
  }

  window.closeScanResult = () => { turn++; approving = false; screen.hidden = true; screen.innerHTML = ''; banner.textContent = IDLE; };
  window.handleScannedCode = value => { code = value; approving = false; read(); };
  screen.addEventListener('click', e => {
    const action = e.target.closest('[data-scan]')?.dataset.scan;
    if (action === 'approve') approve();
    else if (action === 'retry') { if (approving) approve(true); else { screen.hidden = true; read(); } } else if (action) resume();
  });
})();
