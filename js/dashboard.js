// ===================================================
// לוח בקרה — Dashboard logic (localStorage-backed)
// ===================================================

const STORAGE_KEY = 'tzviaBenoamDashboard_v1';
const VAPID_PUBLIC_KEY = 'BDRrMD3VS1ZqQBqkq7wyTouC_5_c_eMWGNv2AcmNIdWrqjHTW8COeBUu1dnOvqiGZLApr-OLsd7HTC78LVSb0dI';

// e.target.closest() is unreliable here: picking a day re-renders the calendar grid,
// which detaches the clicked button from the DOM before this bubbles to document
// listeners. composedPath() is captured at dispatch time, so it stays valid.
function eventPathHasClass(e, className) {
  return e.composedPath().some(el => el.classList && el.classList.contains(className));
}

// Compact line-icon set used for action buttons, so rows of actions fit on a phone screen.
const ICONS = {
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.91.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/></svg>',
  navigation: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 11 22 2 13 21 11 13 3 11"/></svg>',
  edit: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.12 2.12 0 0 1 3 3L12 15l-4 1 1-4Z"/></svg>',
  check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>',
  trash: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>',
  pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="12" y1="18" x2="12" y2="11"/><polyline points="9 15 12 18 15 15"/></svg>',
  share: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>',
  bell: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>',
  plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.5 8.5 0 0 1-8.5 8.5 8.4 8.4 0 0 1-4-1L3 20l1-5.5A8.4 8.4 0 0 1 3 11.5 8.5 8.5 0 0 1 11.5 3 8.5 8.5 0 0 1 21 11.5Z"/></svg>',
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9.5 12 3l9 6.5V20a1 1 0 0 1-1 1h-5v-7H9v7H4a1 1 0 0 1-1-1Z"/></svg>',
  list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="8" y="2" width="8" height="4" rx="1"/><path d="M9 4H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2h-3"/><line x1="8" y1="12" x2="16" y2="12"/><line x1="8" y1="16" x2="16" y2="16"/></svg>',
  file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>',
  users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/></svg>',
  wallet: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12V7H5a2 2 0 0 1 0-4h14v4"/><path d="M3 5v14a2 2 0 0 0 2 2h16v-5"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/></svg>',
  undo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 14 4 9 9 4"/><path d="M4 9h10.5A5.5 5.5 0 0 1 20 14.5v0A5.5 5.5 0 0 1 14.5 20H11"/></svg>',
  arrowLink: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="7" y1="17" x2="17" y2="7"/><polyline points="7 7 17 7 17 17"/></svg>',
  camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2Z"/><circle cx="12" cy="13" r="4"/></svg>',
  clock: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>',
  ticket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 9a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4Z"/><path d="M9 9v6"/></svg>',
  percent: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="5" x2="5" y2="19"/><circle cx="6.5" cy="6.5" r="2.5"/><circle cx="17.5" cy="17.5" r="2.5"/></svg>',
  genderFemale: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="5"/><line x1="12" y1="13" x2="12" y2="21"/><line x1="8.5" y1="17.5" x2="15.5" y2="17.5"/></svg>',
  genderMale: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="14" r="5"/><line x1="14" y1="10" x2="20" y2="4"/><polyline points="15 4 20 4 20 9"/></svg>',
  attach: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.44 11.05-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>',
  linkOut: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>',
  instagram: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="20" height="20" rx="5"/><path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37Z"/><line x1="17.5" y1="6.5" x2="17.51" y2="6.5"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/></svg>',
  camera2: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2Z"/><circle cx="12" cy="13" r="4"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/></svg>'
};

// Server errors are English sentences for developers, so people see `fallback` unless the
// server wrote its message for them.
function errorText(body, fallback) {
  return body && /[\u0590-\u05FF]/.test(body.error || '') ? body.error : fallback;
}

// One button of the bar at the bottom of a card: an icon with its name under it.
function cardAction(icon, label, { action, href, external, tone, title } = {}) {
  const inner = `${ICONS[icon]}<span>${label}</span>`;
  const attrs = `class="card-action${tone ? ` is-${tone}` : ''}"${title ? ` title="${title}"` : ''}`;
  return href
    ? `<a ${attrs} href="${escapeHtml(href)}"${external ? ' target="_blank" rel="noopener"' : ''}>${inner}</a>`
    : `<button type="button" ${attrs} data-action="${action}">${inner}</button>`;
}
const wazeUrl = location => `https://waze.com/ul?q=${encodeURIComponent(location || '')}&navigate=yes`;
const jobWhen = job => `${formatDay(job.date)}${job.time ? `, ${escapeHtml(job.time)}` : ''}`;

function instagramUrl(handle) {
  const h = (handle || '').trim();
  if (/^https?:\/\//i.test(h)) return h;
  return `https://instagram.com/${h.replace(/^@/, '')}`;
}

function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  // The local day: toISOString() alone is still on yesterday's date just after midnight here.
  return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

function emptyState() {
  return { jobs: [], staff: [], expenses: [], quotes: [], reminders: [], tasks: [], shifts: [] };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!parsed.quotes) parsed.quotes = [];
      if (!Array.isArray(parsed.reminders)) parsed.reminders = [];
      if (!Array.isArray(parsed.tasks)) parsed.tasks = [];
      if (!Array.isArray(parsed.shifts)) parsed.shifts = [];
      parsed.jobs.forEach(j => {
        if (!Array.isArray(j.staffIds)) {
          j.staffIds = j.staffId ? [j.staffId] : [];
          delete j.staffId;
        }
        // Migrate reminders that used to live nested inside each job/quote into the flat state.reminders list.
        if (Array.isArray(j.reminders)) {
          j.reminders.forEach(r => parsed.reminders.push({ ...r, jobId: j.id, quoteId: null, staffId: r.staffId || null }));
          delete j.reminders;
        }
        delete j.equipment;
      });
      parsed.quotes.forEach(q => {
        if (Array.isArray(q.reminders)) {
          q.reminders.forEach(r => parsed.reminders.push({ ...r, jobId: null, quoteId: q.id, staffId: r.staffId || null }));
          delete q.reminders;
        }
      });
      return parsed;
    }
  } catch (e) { /* ignore corrupt storage */ }
  const empty = emptyState();
  saveState(empty);
  return empty;
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

let state = loadState();

// ---------- Formatting helpers ----------
const currencyFmt = new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: 0 });
const monthFmt = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' });

function formatCurrency(n) { return currencyFmt.format(n || 0); }
// With agorot when there are any, where the exact sum matters.
const exactFmt = new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', minimumFractionDigits: 0, maximumFractionDigits: 2 });
function formatExact(n) { return exactFmt.format(n || 0); }
// formatDate() and isIsoDate() come from js/date-format.js.

// ---------- Bottom nav / page switching ----------
let activePage = localStorage.getItem('tzviaBenoamDashboard_page') || 'home';

function showPage(name) {
  const changed = activePage !== name;
  activePage = name;
  document.body.dataset.page = name; // each page tints the background its own way
  document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.dataset.page === name));
  // A project's page belongs to the projects tab, and a reload returns to the list.
  const tab = name === 'project' ? 'jobs' : name;
  document.querySelectorAll('.bottom-nav-btn').forEach(b => b.classList.toggle('active', b.dataset.page === tab));
  localStorage.setItem('tzviaBenoamDashboard_page', tab);
  window.scrollTo({ top: 0 });
  if (changed) enterPage(document.querySelector('.page.active'));
  document.dispatchEvent(new CustomEvent('page:shown')); // js/inbox.js
}

document.querySelectorAll('.bottom-nav-icon, .dropdown-item-icon').forEach(span => {
  span.innerHTML = ICONS[span.dataset.icon] || '';
});
document.getElementById('bottomNav').addEventListener('click', (e) => {
  const btn = e.target.closest('.bottom-nav-btn');
  if (!btn) return;
  showPage(btn.dataset.page);
  if (btn.dataset.page === 'tickets') loadTicketsPage();
});
document.addEventListener('click', (e) => {
  const gotoBtn = e.target.closest('[data-goto-page]');
  if (gotoBtn) showPage(gotoBtn.dataset.gotoPage);
});

// ---------- Add to Home Screen prompt (enables real notifications on iOS) ----------
const A2HS_DISMISS_KEY = 'tzviaBenoamDashboard_a2hsDismissed';
function isIosSafariNonStandalone() {
  const ua = window.navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/.test(ua) && !window.MSStream;
  const isStandalone = window.navigator.standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  return isIos && !isStandalone;
}
if (isIosSafariNonStandalone() && !localStorage.getItem(A2HS_DISMISS_KEY)) {
  document.getElementById('a2hsBanner').hidden = false;
}
document.getElementById('a2hsDismiss').addEventListener('click', () => {
  localStorage.setItem(A2HS_DISMISS_KEY, '1');
  document.getElementById('a2hsBanner').hidden = true;
});

// ---------- Auth gating & business onboarding ----------
let currentBusiness = null;
let currentUserId = null;

// Mirrors api/_lib/permissions.js: owner/partner always have full access; a manager's
// breadth/edit rights depend on the two flags set at invite time; a worker never does.
// Starts locked down (matches the body's default classes in dashboard.html) so a flash of
// cached local data before the server responds can never show money to a restricted role.
let perms = { role: null, fullAccess: false, canEdit: false, canManageShifts: false, isAdmin: false, staffId: null };

function computePerms(business) {
  const role = business?.role || null;
  const fullAccess = role === 'owner' || role === 'partner' || (role === 'manager' && !!business.canViewMoney);
  const canEdit = role === 'owner' || role === 'partner' || (role === 'manager' && !!business.canEdit);
  const canManageShifts = role === 'owner' || role === 'partner' || role === 'manager';
  const isAdmin = role === 'owner' || role === 'partner';
  return { role, fullAccess, canEdit, canManageShifts, isAdmin, staffId: business?.staffId || null };
}

// Terminology: "jobs" doubles as "events" for event-production businesses. Rather than
// duplicating every job-related page/string, we substitute these exact Hebrew noun forms
// (all grammatically masculine, same as their service-business counterparts, so surrounding
// sentences stay correct) wherever job/project text is shown.
const EVENT_TERMS = {
  'פרויקט': 'אירוע',
  'פרויקטים': 'אירועים',
  'הפרויקט': 'האירוע',
  'הפרויקטים': 'האירועים',
  'לפרויקט': 'לאירוע',
  'לפרויקטים': 'לאירועים'
};
function isEventBusiness() {
  return currentBusiness?.businessType === 'event_production';
}
function applyTheme() {
  const key = `paintapp-theme-${currentBusiness?.id || 'default'}`;
  const theme = localStorage.getItem(key) || (isEventBusiness() ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  const toggle = document.getElementById('themeToggle');
  if (toggle) {
    toggle.dataset.theme = theme;
    toggle.setAttribute('aria-pressed', String(theme === 'dark'));
    toggle.innerHTML = theme === 'dark' ? '<span>כהה</span>' : '<span>בהירה</span>';
  }
}
function t(word) {
  return (isEventBusiness() && EVENT_TERMS[word]) || word;
}

function applyTerminology() {
  const eventMode = isEventBusiness();
  document.getElementById('jobsNavLabel').textContent = t('פרויקטים');
  document.querySelector('.bottom-nav-btn[data-page="jobs"]').setAttribute('aria-label', t('פרויקטים'));
  document.getElementById('jobsPageTitle').textContent = t('פרויקטים');
  document.getElementById('jobsSearch').placeholder = isEventBusiness() ? 'חיפוש לפי שם אירוע' : 'חיפוש לפי שם, לקוח או טלפון';
  document.getElementById('projectBackBtn').textContent = `‹ כל ${t('הפרויקטים')}`;
  document.getElementById('openAddJobBtn').textContent = `הוספת ${t('פרויקט')}`;
  document.getElementById('upcomingJobsTitle').textContent = `${t('פרויקטים')} קרובים`;
  document.getElementById('doneJobsLabel').textContent = `${t('פרויקטים')} שהושלמו`;
  document.getElementById('ongoingJobsEmpty').textContent = `אין ${t('פרויקטים')} בעבודה.`;
  document.getElementById('jobsEmpty').innerHTML = `אין ${t('פרויקטים')} מתוכננים. <span class="needs-edit">לחצו על "הוספת ${t('פרויקט')}" כדי להתחיל.</span>`;
  document.getElementById('doneJobsEmpty').textContent = `אין ${t('פרויקטים')} שהושלמו עדיין.`;
  document.getElementById('quickAddJobLabel').textContent = `הוספת ${t('פרויקט')}`;
  document.getElementById('jobNameLabel').textContent = `שם ${t('הפרויקט')}`;
  document.querySelector('#jobForm [name="description"]').placeholder = `פרטים על היקף ${t('הפרויקט')}`;
  document.getElementById('reminderHostLabel').textContent = eventMode ? 'שיוך לאירוע (לא חובה)' : 'שיוך לפרויקט / הצעת מחיר (לא חובה)';
  document.getElementById('staffAccessRoleWorkerOption').textContent = `עובד: משימות, תזכורות ושעות שלו, ו${t('פרויקטים')} בלי מחירים`;
  document.getElementById('canEditLabelText').textContent = `להוסיף ולערוך ${t('פרויקטים')}, משימות ותזכורות`;
  document.querySelector('#ongoingJobsGroup .job-group-head h3').textContent = eventMode ? 'אירועים' : 'בעבודה כעת';
  document.getElementById('ongoingJobsGroup').hidden = false;
  document.getElementById('upcomingJobsGroup').hidden = eventMode;
  document.getElementById('doneJobsLabel').textContent = eventMode ? 'אירועים קודמים' : `${t('פרויקטים')} שהושלמו`;
}

function applyRoleGating() {
  document.body.classList.toggle('no-money', !perms.fullAccess);
  document.body.classList.toggle('no-edit', !perms.canEdit);
  document.body.classList.toggle('no-admin', !perms.isAdmin);
  document.body.classList.toggle('no-task-toggle', perms.fullAccess && !perms.canEdit);

  const restrictedLevel = perms.role === 'worker' || (perms.role === 'manager' && !perms.fullAccess);
  document.querySelector('.bottom-nav-btn[data-page="quotes"]').hidden = !perms.fullAccess || isEventBusiness();
  document.getElementById('ticketsNavBtn').hidden = !perms.fullAccess || !isEventBusiness();
  document.querySelector('.bottom-nav-btn[data-page="finance"]').hidden = !perms.fullAccess;
  document.getElementById('hoursNavBtn').hidden = !restrictedLevel;
  // The page is remembered between visits, but another business (or role) may not have it: quotes
  // are only for service businesses, tickets only for events. js/inbox.js does this for messages.
  const activeTab = document.querySelector('.bottom-nav-btn.active');
  if (activeTab?.hidden && activeTab.dataset.page !== 'messages') showPage('home');

  document.getElementById('settingsBtn').hidden = !perms.isAdmin;
  document.getElementById('staffPageBtn').hidden = !perms.role;
  document.getElementById('openShiftsManageBtn').hidden = !perms.canManageShifts;
  document.getElementById('openAddStaffBtn').hidden = !perms.isAdmin;

  document.getElementById('quickAddJob').hidden = !perms.canEdit;
  document.getElementById('quickAddTask').hidden = !perms.canEdit;
  document.getElementById('quickAddReminder').hidden = !perms.canEdit;
  document.getElementById('quickAddQuote').hidden = !(perms.fullAccess && perms.canEdit) || isEventBusiness();
  document.getElementById('quickAddScan').hidden = !isEventBusiness();
  document.getElementById('quickAddTicket').hidden = !(perms.fullAccess && isEventBusiness());
  document.getElementById('quickAddCoupon').hidden = !(perms.fullAccess && isEventBusiness());
  document.getElementById('quickAddExpense').hidden = !(perms.fullAccess && perms.canEdit);
  document.getElementById('quickAddStaff').hidden = !perms.isAdmin;

  document.getElementById('openAddJobBtn').hidden = !perms.canEdit;
  document.getElementById('openAddTask').hidden = !perms.canEdit;
  document.getElementById('openAddReminderBtn').hidden = !perms.canEdit;
  document.getElementById('openAddQuoteBtn').hidden = !(perms.fullAccess && perms.canEdit) || isEventBusiness();
  document.getElementById('openAddExpense').hidden = !(perms.fullAccess && perms.canEdit);
  document.getElementById('openAddTicketOrderBtn').hidden = !perms.fullAccess;

  const menuItemsVisible = [...document.querySelectorAll('#quickAddMenu .dropdown-item')].some(btn => !btn.hidden);
  document.getElementById('quickAddToggle').hidden = !menuItemsVisible;
}

// The name and the logo that the phone takes when the app is added to the home screen. New elements in place of the old ones, because a
// browser that already read them doesn't always look again when only the address changes.
function setHomeScreen(business) {
  const icon = business?.iconUrl || 'assets/dashboard-apple-touch-icon.png', mark = `${business?.id || ''}${icon}${business?.name || ''}`;
  if (setHomeScreen.mark === mark) return;
  setHomeScreen.mark = mark;
  for (const [id, href] of [['appleTouchIcon', icon], ['appManifest', `/api/business?view=manifest${business?.iconUrl ? `&v=${business.iconUrl.split('v=').pop()}` : ''}`]]) {
    const old = document.getElementById(id), link = old.cloneNode();
    link.href = href;
    old.replaceWith(link);
  }
  document.querySelector('meta[name="apple-mobile-web-app-title"]').content = business?.name || 'מאנג׳ר';
}

function applyBusinessBranding(business) {
  currentBusiness = business;
  applyTheme();
  perms = computePerms(business);
  document.title = business?.name ? `${business.name} | מאנג׳ר` : 'מאנג׳ר | לוח בקרה';
  const headerLogo = document.getElementById('headerLogoImg');
  if (headerLogo) headerLogo.src = business?.logo_data_url || 'assets/default-logo.png';
  setHomeScreen(business);
  applyTerminology();
  applyRoleGating();
}

async function redeemPendingInvite() {
  const params = new URLSearchParams(window.location.search);
  const token = params.get('invite');
  if (!token) return false;
  try {
    const res = await fetch('/api/invites?action=redeem', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(errorText(err, 'קישור ההזמנה אינו תקין או שכבר נוצל.'));
      return false;
    }
    return true;
  } catch (e) {
    return false;
  }
}

async function migrateLocalDataToServer() {
  const migratedFlag = STORAGE_KEY + '_serverMigrated';
  if (localStorage.getItem(migratedFlag)) return;

  const staffIdMap = {};
  for (const s of state.staff) {
    const res = await fetch('/api/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: s.name, phone: s.phone, role: s.role })
    });
    const { staff } = await res.json();
    staffIdMap[s.id] = staff.id;
  }

  const jobIdMap = {};
  for (const j of state.jobs) {
    const res = await fetch('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: j.title, description: j.description, location: j.location,
        contactName: j.contactName, contactPhone: j.contactPhone,
        // The API now requires a real date; an old local job without one (or with an
        // impossible one like 2026-02-30) gets today's date rather than aborting the
        // import partway, which could repeat its earlier writes on reload.
        date: isIsoDate(j.date) ? j.date : todayISO(), time: j.time,
        price: j.price, staffIds: (j.staffIds || []).map(id => staffIdMap[id]).filter(Boolean)
      })
    });
    const { job } = await res.json();
    if (j.status && j.status !== 'upcoming') {
      await fetch(`/api/jobs/${job.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: j.status })
      });
    }
    jobIdMap[j.id] = job.id;
  }

  const quoteIdMap = {};
  for (const q of state.quotes) {
    const res = await fetch('/api/quotes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: q.title, description: q.description, contactName: q.contactName,
        contactPhone: q.contactPhone, location: q.location, validUntil: q.validUntil,
        // Optional, but the API rejects an invalid one; drop it rather than abort the import.
        jobDate: isIsoDate(q.jobDate) ? q.jobDate : '', lines: q.lines
      })
    });
    const { quote } = await res.json();
    quoteIdMap[q.id] = quote.id;
  }

  for (const x of state.expenses) {
    await fetch('/api/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ description: x.description, amount: x.amount, date: x.date, category: x.category })
    });
  }

  await Promise.all(state.reminders.map(r => fetch('/api/reminders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      text: r.text,
      datetime: r.datetime,
      jobId: r.jobId ? (jobIdMap[r.jobId] || null) : null,
      quoteId: r.quoteId ? (quoteIdMap[r.quoteId] || null) : null,
      staffId: r.staffId ? (staffIdMap[r.staffId] || null) : null
    })
  })));

  localStorage.setItem(migratedFlag, '1');
}

async function bootstrapApp() {
  const authGate = document.getElementById('authGateView');
  const onboarding = document.getElementById('onboardingView');
  const main = document.querySelector('.dash-main');
  const nav = document.getElementById('bottomNav');

  const offline = document.getElementById('offlineView');

  const me = await fetchSession(); // js/auth.js
  if (me.unavailable) {
    // Whether they're signed in is unknown, so don't ask them to sign in. If the dashboard is
    // already on screen, leave it there.
    if (!currentBusiness) {
      offline.hidden = false;
      authGate.hidden = true;
      onboarding.hidden = true;
      main.hidden = true;
      nav.hidden = true;
    }
    return;
  }
  offline.hidden = true;
  if (window.renderAuth) window.renderAuth(me.user);

  if (!me.user) {
    authGate.hidden = false;
    onboarding.hidden = true;
    main.hidden = true;
    nav.hidden = true;
    return;
  }
  if (!me.business) {
    const redeemed = await redeemPendingInvite();
    if (redeemed) {
      history.replaceState(null, '', window.location.pathname);
      return bootstrapApp();
    }
    authGate.hidden = true;
    onboarding.hidden = false;
    main.hidden = true;
    nav.hidden = true;
    return;
  }

  authGate.hidden = true;
  onboarding.hidden = true;
  main.hidden = false;
  nav.hidden = false;
  currentUserId = me.user.id;
  applyBusinessBranding(me.business);
  document.dispatchEvent(new CustomEvent('business:ready')); // js/inbox.js

  try {
    await migrateLocalDataToServer();
  } catch (e) {
    // A failed one-time import must not prevent this business's server data from loading.
    console.error('Local data migration did not complete; continuing with server data:', e);
  }
  await Promise.all([fetchStaff(), fetchJobs(), fetchExpenses(), fetchQuotes(), fetchReminders(), fetchTasks(), fetchShifts()]);
  await Promise.all([fetchJobTicketSummaries(), fetchAllJobRounds()]);
  renderAll();
  if (isEventBusiness() && activePage === 'tickets') loadTicketsPage();

  if ('serviceWorker' in navigator) {
    try {
      const reg = await navigator.serviceWorker.register('/sw.js');
      if (Notification.permission === 'granted') await ensurePushSubscribed(reg);
    } catch (e) { /* unsupported or blocked — push just won't be available this session */ }
  }
}
window.bootstrapApp = bootstrapApp;
document.getElementById('offlineRetryBtn').addEventListener('click', () => bootstrapApp());

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Receipt photos come straight from a phone camera and can be several MB — downscale
// and re-encode as JPEG client-side so the payload stays well under the serverless
// function body-size limit and doesn't bloat the database.
function readImageAsCompressedDataUrl(file, maxDim = 1400, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        if (width > height) { height = Math.round(height * maxDim / width); width = maxDim; }
        else { width = Math.round(width * maxDim / height); height = maxDim; }
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      canvas.getContext('2d').drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

// A logo, small enough for a header and an icon. A photo from a phone is often too large to be saved as it is, or of a kind (HEIC) that an
// icon can't be. PNG keeps a transparent background.
async function readLogo(file) {
  try {
    const image = await createImageBitmap(file, { imageOrientation: 'from-image' }), scale = Math.min(1, 640 / Math.max(image.width, image.height)), canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png');
  } catch { return readFileAsDataUrl(file); }
}

// Modern upload affordance shared by the logo (onboarding + settings) and receipt-photo
// inputs: a dashed dropzone that swaps to an image preview with a round remove button,
// instead of the browser's bare "Choose File" control.
function setupImageDropzone({ inputId, placeholderId, previewId, imgId, removeBtnId }) {
  const input = document.getElementById(inputId);
  const placeholder = document.getElementById(placeholderId);
  const preview = document.getElementById(previewId);
  const img = document.getElementById(imgId);
  const removeBtn = document.getElementById(removeBtnId);

  function showPreview(src) {
    img.src = src;
    preview.hidden = false;
    placeholder.hidden = true;
  }
  function reset() {
    input.value = '';
    img.src = '';
    preview.hidden = true;
    placeholder.hidden = false;
  }
  removeBtn.addEventListener('click', (e) => {
    // The input/preview live inside a <label>, which forwards clicks to the file input —
    // stop that here so removing the image doesn't immediately reopen the file picker.
    e.preventDefault();
    e.stopPropagation();
    reset();
  });
  return { showPreview, reset };
}

const onboardingLogoDropzone = setupImageDropzone({
  inputId: 'onboardingLogoInput', placeholderId: 'onboardingLogoPlaceholder',
  previewId: 'onboardingLogoPreview', imgId: 'onboardingLogoPreviewImg', removeBtnId: 'onboardingLogoRemoveBtn'
});
const settingsLogoDropzone = setupImageDropzone({
  inputId: 'settingsLogoInput', placeholderId: 'settingsLogoPlaceholder',
  previewId: 'settingsLogoPreview', imgId: 'settingsLogoPreviewImg', removeBtnId: 'settingsLogoRemoveBtn'
});
const jobCoverDropzone = setupImageDropzone({
  inputId: 'jobCoverInput', placeholderId: 'jobCoverPlaceholder',
  previewId: 'jobCoverPreview', imgId: 'jobCoverPreviewImg', removeBtnId: 'jobCoverRemoveBtn'
});
document.getElementById('jobCoverInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) { jobCoverDropzone.reset(); return; }
  jobCoverDropzone.showPreview(await readImageAsCompressedDataUrl(file, 1600, 0.75));
});

// The receipt dropzone offers two separate entry points (camera or file picker) instead of
// one implicit click target, so the file system is always reachable alongside the camera.
function setupDualImageDropzone({ cameraInputId, fileInputId, choicesId, previewId, imgId, removeBtnId }) {
  const cameraInput = document.getElementById(cameraInputId);
  const fileInput = document.getElementById(fileInputId);
  const choices = document.getElementById(choicesId);
  const preview = document.getElementById(previewId);
  const img = document.getElementById(imgId);
  const removeBtn = document.getElementById(removeBtnId);

  function showPreview(src) {
    img.src = src;
    preview.hidden = false;
    choices.hidden = true;
  }
  function reset() {
    cameraInput.value = '';
    fileInput.value = '';
    img.src = '';
    preview.hidden = true;
    choices.hidden = false;
  }
  function currentFile() {
    return cameraInput.files[0] || fileInput.files[0] || null;
  }
  removeBtn.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    reset();
  });
  return { showPreview, reset, currentFile };
}

const expenseReceiptDropzone = setupDualImageDropzone({
  cameraInputId: 'expenseReceiptCameraInput', fileInputId: 'expenseReceiptFileInput',
  choicesId: 'expenseReceiptChoices', previewId: 'expenseReceiptPreview', imgId: 'expenseReceiptPreviewImg', removeBtnId: 'expenseReceiptRemoveBtn'
});

document.getElementById('onboardingTypeRow').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-business-type]');
  if (!btn) return;
  document.getElementById('onboardingBusinessType').value = btn.dataset.businessType;
  document.querySelectorAll('#onboardingTypeRow [data-business-type]').forEach((b) => {
    b.classList.toggle('btn-primary', b === btn);
    b.classList.toggle('btn-ghost', b !== btn);
  });
});

document.getElementById('onboardingLogoInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) { onboardingLogoDropzone.reset(); return; }
  onboardingLogoDropzone.showPreview(await readFileAsDataUrl(file));
});

document.getElementById('onboardingForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const file = document.getElementById('onboardingLogoInput').files[0];
  const logoDataUrl = file ? await readLogo(file) : null;
  const submitBtn = form.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  try {
    const res = await fetch('/api/business', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: fd.get('name'),
        address: fd.get('address'),
        phone: fd.get('phone'),
        logoDataUrl,
        businessType: fd.get('businessType')
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(errorText(err, 'השמירה לא הצליחה. נסו שוב.'));
      return;
    }
    await bootstrapApp();
  } finally {
    submitBtn.disabled = false;
  }
});

// ---------- Business settings (profile dropdown) ----------
function openSettingsModal() {
  if (!currentBusiness) return;
  const form = document.getElementById('settingsForm');
  form.reset();
  applyTheme();
  document.getElementById('settingsName').value = currentBusiness.name || '';
  document.getElementById('settingsAddress').value = currentBusiness.address || '';
  document.getElementById('settingsPhone').value = currentBusiness.phone || '';
  if (currentBusiness.logo_data_url) settingsLogoDropzone.showPreview(currentBusiness.logo_data_url);
  else settingsLogoDropzone.reset();
  const pushBtn = document.getElementById('enablePushBtn');
  pushBtn.disabled = false;
  pushBtn.textContent = ('Notification' in window && Notification.permission === 'granted')
    ? 'התראות מופעלות ✓'
    : 'הפעלת התראות בנייד';
  loadBusinessList();
  openModal('settings');
}
document.getElementById('themeToggle').addEventListener('click', () => {
  const nextTheme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem(`paintapp-theme-${currentBusiness?.id || 'default'}`, nextTheme);
  applyTheme();
});

// ---------- Multi-business: list, switch, add ----------
const BUSINESS_TYPE_LABELS = { service: 'עסק שירות', event_production: 'הפקת אירועים' };

async function loadBusinessList() {
  const res = await fetch('/api/business');
  const data = await res.json();
  const list = document.getElementById('businessList');
  list.innerHTML = (data.businesses || []).map(b => `
    <div class="done-job-row" data-id="${b.id}">
      <div class="done-job-info">
        <span class="done-job-title">${escapeHtml(b.name)}</span>
        <span class="done-job-meta">${BUSINESS_TYPE_LABELS[b.businessType] || b.businessType}</span>
      </div>
      <div class="done-job-actions">
        ${b.id === currentBusiness?.id
          ? '<span class="job-status-tag">פעיל</span>'
          : '<button type="button" class="btn btn-ghost btn-sm" data-action="switch-business">מעבר</button>'}
      </div>
    </div>`).join('');
}

document.getElementById('businessList').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action="switch-business"]');
  if (!btn) return;
  const id = btn.closest('[data-id]').dataset.id;
  const res = await fetch('/api/business?action=switch', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ businessId: id })
  });
  if (!res.ok) { alert('לא ניתן היה לעבור לעסק זה.'); return; }
  window.location.reload();
});

document.getElementById('openAddBusinessBtn').addEventListener('click', () => {
  document.getElementById('addBusinessForm').reset();
  document.getElementById('addBusinessTypeField').value = 'service';
  document.getElementById('addBusinessTypeService').className = 'btn btn-primary btn-full';
  document.getElementById('addBusinessTypeEvent').className = 'btn btn-ghost btn-full';
  openModal('addBusiness');
});

document.getElementById('addBusinessTypeRow').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-business-type]');
  if (!btn) return;
  document.getElementById('addBusinessTypeField').value = btn.dataset.businessType;
  document.querySelectorAll('#addBusinessTypeRow [data-business-type]').forEach((b) => {
    b.classList.toggle('btn-primary', b === btn);
    b.classList.toggle('btn-ghost', b !== btn);
  });
});

document.getElementById('addBusinessForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const submitBtn = form.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  try {
    const res = await fetch('/api/business', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: fd.get('name'),
        address: fd.get('address'),
        phone: fd.get('phone'),
        businessType: fd.get('businessType')
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(errorText(err, 'השמירה לא הצליחה. נסו שוב.'));
      return;
    }
    window.location.reload();
  } finally {
    submitBtn.disabled = false;
  }
});

// ---------- Receipts (filterable gallery + PDF export, under Settings) ----------
function getFilteredReceiptExpenses() {
  const start = document.getElementById('receiptsFilterStart').value;
  const end = document.getElementById('receiptsFilterEnd').value;
  return state.expenses
    .filter(x => x.receiptDataUrl)
    .filter(x => (!start || x.date >= start) && (!end || x.date <= end))
    .sort((a, b) => b.date.localeCompare(a.date));
}

function renderReceiptsGallery() {
  const filtered = getFilteredReceiptExpenses();
  document.getElementById('receiptsEmpty').hidden = filtered.length > 0;
  document.getElementById('receiptsGallery').innerHTML = filtered.map(exp => `
    <button type="button" class="receipt-thumb" data-receipt-id="${exp.id}" title="${escapeHtml(exp.description)} • ${formatDate(exp.date)}">
      <img src="${escapeHtml(exp.receiptDataUrl)}" alt="קבלה: ${escapeHtml(exp.description)}">
    </button>`).join('');
}

function openReceiptsModal() {
  renderReceiptsGallery();
  openModal('receipts');
}

document.getElementById('openReceiptsModalBtn').addEventListener('click', openReceiptsModal);
document.getElementById('receiptsFilterStart').addEventListener('change', renderReceiptsGallery);
document.getElementById('receiptsFilterEnd').addEventListener('change', renderReceiptsGallery);
document.getElementById('receiptsFilterClearBtn').addEventListener('click', () => {
  document.getElementById('receiptsFilterStart').value = '';
  document.getElementById('receiptsFilterEnd').value = '';
  renderReceiptsGallery();
});
document.getElementById('receiptsExportBtn').addEventListener('click', async () => {
  const filtered = getFilteredReceiptExpenses();
  if (filtered.length === 0) {
    alert('אין קבלות להצגה בטווח התאריכים שנבחר.');
    return;
  }
  const btn = document.getElementById('receiptsExportBtn');
  btn.disabled = true;
  try {
    await downloadReceiptsPdf(filtered);
  } catch (err) {
    alert('לא ניתן היה ליצור PDF. נסו שוב.');
  } finally {
    btn.disabled = false;
  }
});

document.getElementById('receiptsGallery').addEventListener('click', (e) => {
  const btn = e.target.closest('.receipt-thumb');
  if (!btn) return;
  const exp = state.expenses.find(x => x.id === btn.dataset.receiptId);
  if (exp?.receiptDataUrl) openReceiptView(exp.receiptDataUrl);
});
document.getElementById('staffPageBtn').addEventListener('click', () => {
  closeAccountMenu(); // js/auth.js
  showPage('staff');
});
document.getElementById('settingsBtn').addEventListener('click', () => {
  closeAccountMenu();
  openSettingsModal();
});

document.getElementById('settingsLogoInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) { settingsLogoDropzone.reset(); return; }
  settingsLogoDropzone.showPreview(await readFileAsDataUrl(file));
});

document.getElementById('settingsForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const file = document.getElementById('settingsLogoInput').files[0];
  const logoDataUrl = file ? await readLogo(file) : null;
  const submitBtn = form.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  try {
    const res = await fetch('/api/business', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: fd.get('name'),
        address: fd.get('address'),
        phone: fd.get('phone'),
        logoDataUrl
      })
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      alert(errorText(err, 'השמירה לא הצליחה. נסו שוב.'));
      return;
    }
    const { business } = await res.json();
    applyBusinessBranding({ ...currentBusiness, ...business }); // the answer has no role or permissions
    closeModals();
  } finally {
    submitBtn.disabled = false;
  }
});

document.getElementById('enablePushBtn').addEventListener('click', async (e) => {
  const btn = e.target;
  btn.disabled = true;
  const ok = await ensurePushSubscribed();
  btn.disabled = false;
  if (ok) {
    btn.textContent = 'התראות מופעלות ✓';
  } else {
    alert('ההתראות לא הופעלו. אשרו התראות לאפליקציה בהגדרות הדפדפן. באייפון צריך קודם להוסיף אותה למסך הבית ולפתוח משם.');
  }
});

// ---------- Quick-add header menu ----------
const quickAddToggle = document.getElementById('quickAddToggle');
const quickAddMenu = document.getElementById('quickAddMenu');

function closeQuickAddMenu() {
  quickAddMenu.hidden = true;
  quickAddToggle.setAttribute('aria-expanded', 'false');
}
function toggleQuickAddMenu() {
  const willOpen = quickAddMenu.hidden;
  quickAddMenu.hidden = !willOpen;
  quickAddToggle.setAttribute('aria-expanded', String(willOpen));
}
quickAddToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleQuickAddMenu();
});
document.getElementById('quickAddCloseBtn').addEventListener('click', closeQuickAddMenu);
quickAddMenu.addEventListener('click', (e) => {
  if (e.target === quickAddMenu) closeQuickAddMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeQuickAddMenu();
});
document.getElementById('quickAddJob').addEventListener('click', () => {
  closeQuickAddMenu();
  openAddJobModal();
});
document.getElementById('quickAddQuote').addEventListener('click', () => {
  closeQuickAddMenu();
  openAddQuoteModal();
});
document.getElementById('openAddStaffBtn').addEventListener('click', () => openAddStaffModal());
document.getElementById('quickAddStaff').addEventListener('click', () => {
  closeQuickAddMenu();
  openAddStaffModal();
});
document.getElementById('quickAddReminder').addEventListener('click', () => {
  closeQuickAddMenu();
  openAddReminderGeneric();
});
document.getElementById('quickAddTask').addEventListener('click', () => {
  closeQuickAddMenu();
  openAddTask();
});
document.getElementById('quickAddExpense').addEventListener('click', () => {
  closeQuickAddMenu();
  openAddExpenseModal();
});
document.getElementById('quickAddScan').addEventListener('click', () => {
  closeQuickAddMenu();
  openScanModal();
});
document.getElementById('quickAddTicket').addEventListener('click', () => {
  closeQuickAddMenu();
  showPage('tickets');
  loadTicketsPage().then(() => document.getElementById('openAddTicketOrderBtn').click());
});
document.getElementById('quickAddCoupon').addEventListener('click', () => {
  closeQuickAddMenu();
  showPage('tickets');
  loadTicketsPage().then(() => openCouponModal());
});

// ---------- Modal handling ----------
const overlay = document.getElementById('modalOverlay');
const modals = {
  job: document.getElementById('jobModal'),
  staff: document.getElementById('staffModal'),
  expense: document.getElementById('expenseModal'),
  quote: document.getElementById('quoteModal'),
  reminder: document.getElementById('reminderModal'),
  settings: document.getElementById('settingsModal'),
  invite: document.getElementById('inviteModal'),
  receiptView: document.getElementById('receiptViewModal'),
  receipts: document.getElementById('receiptsModal'),
  task: document.getElementById('taskModal'),
  shiftsManage: document.getElementById('shiftsManageModal'),
  ticketCategory: document.getElementById('ticketCategoryModal'),
  ticketOrder: document.getElementById('ticketOrderModal'),
  ticketQr: document.getElementById('ticketQrModal'),
  ticketSearch: document.getElementById('ticketSearchModal'),
  coupon: document.getElementById('couponModal'),
  eventWizard: document.getElementById('eventWizardModal'),
  eventReview: document.getElementById('eventReviewModal'),
  orderDetail: document.getElementById('orderDetailModal'),
  eventLinks: document.getElementById('eventLinksModal'),
  addBusiness: document.getElementById('addBusinessModal'),
  scan: document.getElementById('scanModal'),
  addFile: document.getElementById('addFileModal'),
  jobFiles: document.getElementById('jobFilesModal')
};

function openModal(name) {
  Object.values(modals).forEach(m => m.classList.remove('open'));
  modals[name].classList.add('open');
  overlay.classList.add('open');
  delete overlay.dataset.typed;
  document.dispatchEvent(new CustomEvent('layer:open')); // js/gestures.js
}
function closeModals() {
  overlay.classList.remove('open');
  Object.values(modals).forEach(m => m.classList.remove('open'));
  stopScanStream();
}
overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModals(); });
document.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', closeModals));
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape' || confirmOverlay.classList.contains('open')) return; // the dialog on top closes first
  if (modals.jobFiles.classList.contains('open') && galleryPhotoId) showGalleryPhoto(null);
  else closeModals();
});

// ---------- Confirmation dialog ----------
const confirmOverlay = document.getElementById('confirmOverlay');
const confirmTitleEl = document.getElementById('confirmTitle');
const confirmMessageEl = document.getElementById('confirmMessage');
const confirmOkBtn = document.getElementById('confirmOkBtn');
const confirmCancelBtn = document.getElementById('confirmCancelBtn');
let confirmResolve = null;

function askConfirm(message, { title = 'אישור פעולה', okLabel = 'אישור', danger = false } = {}) {
  confirmTitleEl.textContent = title;
  confirmMessageEl.textContent = message;
  confirmOkBtn.textContent = okLabel;
  confirmOkBtn.classList.toggle('btn-danger-ghost', danger);
  confirmOkBtn.classList.toggle('btn-primary', !danger);
  confirmOverlay.classList.add('open');
  return new Promise(resolve => { confirmResolve = resolve; });
}
function closeConfirm(result) {
  confirmOverlay.classList.remove('open');
  if (confirmResolve) { confirmResolve(result); confirmResolve = null; }
}
confirmOkBtn.addEventListener('click', () => closeConfirm(true));
confirmCancelBtn.addEventListener('click', () => closeConfirm(false));
confirmOverlay.addEventListener('click', (e) => { if (e.target === confirmOverlay) closeConfirm(false); });
document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && confirmOverlay.classList.contains('open')) closeConfirm(false); });

// Lines of ticket rounds in a form (js/event-wizard.js).
function setupRoundLines(wrap, addBtn) {
  function add() {
    wrap.insertAdjacentHTML('beforeend', `
      <div class="round-line-row">
        <div class="round-line-top">
          <input type="text" class="round-line-name" placeholder="לדוגמה: סבב מוקדם" aria-label="שם הסבב">
          <button type="button" class="quote-line-remove" title="הסרת סבב" aria-label="הסרת סבב">✕</button>
        </div>
        <div class="round-line-bottom">
          <label>כמות <input type="number" class="round-line-qty" min="1" step="1" value="100"></label>
          <label>מחיר (₪) <input type="number" class="round-line-price" placeholder="0" min="0" step="1"></label>
          <label>תאריך אחרון <span class="date-field-wrap"><input type="text" class="round-line-date date-field" placeholder="בחירה" readonly inputmode="none"></span></label>
        </div>
      </div>`);
    setupDateField(wrap.lastElementChild.querySelector('.round-line-date'));
  }
  addBtn.addEventListener('click', add);
  wrap.addEventListener('click', e => e.target.closest('.quote-line-remove')?.closest('.round-line-row').remove());
  return {
    add,
    clear: () => { wrap.innerHTML = ''; },
    read: () => [...wrap.children].map(row => ({
      name: row.querySelector('.round-line-name').value.trim(),
      quantity: Number(row.querySelector('.round-line-qty').value) || 0,
      priceCents: Math.round((Number(row.querySelector('.round-line-price').value) || 0) * 100),
      salesEnd: row.querySelector('.round-line-date').value || null
    })).filter(r => r.name)
  };
}

function openAddJobModal() {
  if (isEventBusiness()) { openEventWizard(); return; }
  document.getElementById('jobForm').reset();
  document.getElementById('jobIdField').value = '';
  document.getElementById('jobModalTitle').textContent = `${t('פרויקט')} חדש`;
  document.getElementById('jobSubmitBtn').textContent = `שמירת ${t('פרויקט')}`;
  populateStaffCheckboxes([]);
  setJobFormFor(false);
  jobCoverDropzone.reset();
  openModal('job');
}

// An event has a cover picture instead of a price, and its place and contact can wait.
function setJobFormFor(event) {
  const form = document.getElementById('jobForm');
  document.getElementById('jobCoverFieldWrap').hidden = !event;
  document.getElementById('jobPriceFieldWrap').hidden = event;
  for (const name of ['location', 'contactName', 'contactPhone']) form.elements[name].required = !event;
}

const ACCESS_ROLE_NOTES = {
  get worker() {
    return `אחרי השמירה תקבלו קישור הזמנה לשליחה לעובד. הוא יתחבר עם חשבון Google שלו ויראה רק את המשימות והתזכורות שלו, ${t('פרויקטים')} בלי מחירים ואת רשימת הצוות, ויוכל לדווח שעות.`;
  },
  manager: 'אחרי השמירה תקבלו קישור הזמנה לשליחה למנהל. הוא יתחבר עם חשבון Google שלו ויראה את מה שסימנתם למעלה.',
  partner: 'אחרי השמירה תקבלו קישור הזמנה לשליחה לשותף. הוא יתחבר עם חשבון Google שלו ותהיה לו גישה מלאה לעסק, בדיוק כמו שלכם.'
};

function updateStaffAccessOptions() {
  const role = document.getElementById('staffAccessRole').value;
  document.getElementById('managerAccessOptions').hidden = role !== 'manager';
  document.getElementById('staffAccessNote').textContent = ACCESS_ROLE_NOTES[role] || '';
}
document.getElementById('staffAccessRole').addEventListener('change', updateStaffAccessOptions);

function openAddStaffModal() {
  document.getElementById('staffForm').reset();
  updateStaffAccessOptions();
  openModal('staff');
}
function openAddExpenseModal() {
  const form = document.getElementById('expenseForm');
  form.reset();
  form.date.value = todayISO();
  expenseReceiptDropzone.reset();
  openModal('expense');
}
document.getElementById('openAddExpense').addEventListener('click', openAddExpenseModal);

function handleReceiptInputChange(otherInputId) {
  return async (e) => {
    const file = e.target.files[0];
    if (!file) { expenseReceiptDropzone.reset(); return; }
    document.getElementById(otherInputId).value = '';
    expenseReceiptDropzone.showPreview(await readImageAsCompressedDataUrl(file));
  };
}
document.getElementById('expenseReceiptCameraInput').addEventListener('change', handleReceiptInputChange('expenseReceiptFileInput'));
document.getElementById('expenseReceiptFileInput').addEventListener('change', handleReceiptInputChange('expenseReceiptCameraInput'));

function openReceiptView(dataUrl) {
  document.getElementById('receiptViewImg').src = dataUrl;
  openModal('receiptView');
}

// ---------- Jobs ----------
function populateStaffCheckboxes(selectedIds = [], wrapId = 'jobStaffChecks') {
  const wrap = document.getElementById(wrapId);
  if (state.staff.length === 0) {
    wrap.innerHTML = '<p class="empty-hint">עדיין לא הוספתם עובדים.</p>';
    return;
  }
  wrap.innerHTML = state.staff.map(s => `
    <label class="staff-check-item">
      <input type="checkbox" name="staffIds" value="${s.id}" ${selectedIds.includes(s.id) ? 'checked' : ''}>
      <span>${escapeHtml(s.name)}</span>
    </label>`).join('');
}

function openEditJob(id) {
  const job = state.jobs.find(j => j.id === id);
  if (!job) return;
  const form = document.getElementById('jobForm');
  form.reset();
  document.getElementById('jobIdField').value = job.id;
  document.getElementById('jobModalTitle').textContent = `עריכת ${t('פרויקט')}`;
  document.getElementById('jobSubmitBtn').textContent = 'שמירת שינויים';
  form.title.value = job.title;
  form.description.value = job.description || '';
  form.location.value = job.location;
  form.contactName.value = job.contactName;
  form.contactPhone.value = job.contactPhone;
  form.date.value = job.date;
  form.time.value = job.time || '';
  form.price.value = job.price || '';
  populateStaffCheckboxes(job.staffIds || []);
  setJobFormFor(isEventBusiness());
  if (job.coverImageDataUrl) jobCoverDropzone.showPreview(job.coverImageDataUrl);
  else jobCoverDropzone.reset();
  openModal('job');
}

// Safe in element content *and* in quoted attribute values (the DOM's own serializer
// leaves quotes alone, which let a stored value break out of src="..." or value="...").
// (The map lives inside the function so calls made before this line runs still work.)
function escapeHtml(str) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(str ?? '').replace(/[&<>"']/g, ch => map[ch]);
}

function normalizePhone(phone) {
  return (phone || '').replace(/[^\d+]/g, '');
}

let projectPageId = null; // the project open on its own page
let doneJobsExpanded = false;

function byDateTime(a, b) { return (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')); }

// By project name, client name or phone number. Phones match however they were typed, with
// dashes or spaces and as 05x or +972 5x.
function jobMatchesSearch(job, search) {
  const text = search.trim().toLowerCase();
  if ([job.title, job.contactName].some(value => (value || '').toLowerCase().includes(text))) return true;
  const digits = value => normalizePhone(value).replace(/^(\+|00)?972/, '0').replace(/\D/g, '');
  return /^[\d\s+().-]+$/.test(text) && digits(text) !== '' && digits(job.contactPhone).includes(digits(text));
}

function renderJobs() {
  const search = document.getElementById('jobsSearch').value;
  const searching = search.trim() !== '';
  const jobs = searching ? state.jobs.filter(j => jobMatchesSearch(j, search)) : state.jobs;
  const activeJobs = jobs.filter(j => j.status !== 'completed').sort(byDateTime);
  const ongoing = activeJobs.filter(j => j.status === 'ongoing');
  const upcoming = activeJobs.filter(j => j.status === 'upcoming');
  const done = jobs.filter(j => j.status === 'completed').sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  renderJobGroup('ongoingJobsList', 'ongoingJobsEmpty', 'ongoingJobsCount', isEventBusiness() ? activeJobs : ongoing);
  // Treat legacy/unrecognized non-completed statuses as upcoming so existing service jobs
  // remain visible instead of disappearing between the status-specific groups.
  renderJobGroup('jobsList', 'jobsEmpty', 'jobsCount', isEventBusiness() ? [] : activeJobs.filter(j => j.status !== 'ongoing'));

  document.getElementById('doneJobsCount').textContent = done.length;
  document.getElementById('doneJobsList').innerHTML = done.map(renderDoneJobRow).join('');
  document.getElementById('doneJobsEmpty').classList.toggle('visible', doneJobsExpanded && done.length === 0);
  // While searching, finished projects open by themselves and groups without a match step aside.
  document.getElementById('doneJobsList').hidden = !doneJobsExpanded && !searching;
  document.querySelectorAll('#jobsPage .job-group').forEach(group => {
    group.classList.toggle('no-match', searching && !group.querySelector('.job-card, .done-job-row'));
  });
  document.getElementById('jobsSearchEmpty').classList.toggle('visible', searching && jobs.length === 0);
  renderProjectPage();
}
document.getElementById('jobsSearch').addEventListener('input', renderJobs);

function renderJobGroup(listId, emptyId, countId, jobs) {
  document.getElementById(countId).textContent = jobs.length;
  document.getElementById(emptyId).classList.toggle('visible', jobs.length === 0);
  document.getElementById(listId).innerHTML = jobs.map(renderJobCard).join('');
}

// The whole card opens the project. Editing and deleting live on the project's own page.
function renderJobCard(job) {
  if (isEventBusiness()) return renderEventCard(job);
  const assigned = (job.staffIds || []).map(id => state.staff.find(s => s.id === id)).filter(Boolean);
  const phone = normalizePhone(job.contactPhone);
  return `
    <article class="job-card" data-id="${job.id}">
      <div class="job-card-top">
        <button type="button" class="job-card-title" data-action="open-project">${escapeHtml(job.title)}</button>
        ${job.price ? `<span class="job-card-price">${formatCurrency(job.price)}</span>` : ''}
      </div>
      <p class="job-card-date">${jobWhen(job)}${job.status === 'ongoing' ? ' <span class="job-status-tag">בעבודה</span>' : ''}</p>
      ${job.description ? `<p class="job-card-desc">${escapeHtml(job.description)}</p>` : ''}
      <div class="job-card-meta">
        ${metaItem('כתובת', job.location)}${metaItem('לקוח', job.contactName)}${metaItem('צוות', assigned.map(s => s.name).join(', '))}
      </div>
      <div class="job-card-actions" data-stop>
        ${phone ? cardAction('phone', 'חיוג', { href: `tel:${phone}` }) : ''}
        ${job.location ? cardAction('navigation', 'ניווט', { href: wazeUrl(job.location), external: true, title: 'ניווט בוויז' }) : ''}
        ${cardAction('attach', 'קבצים', { action: 'open-files' })}
        ${cardAction('check', 'סיום', { action: 'complete', tone: 'good' })}
      </div>
    </article>`;
}

function metaItem(label, value) {
  return value ? `<span class="meta-item"><span class="meta-label">${label}</span>${escapeHtml(value)}</span>` : '';
}

// Event cards skip the service-business layout entirely: no call/navigate (there's no single
// client to reach), and the event's ticket sales sit right on the card.
function renderEventCard(job) {
  const dateLine = `${jobWhen(job)}${job.status === 'ongoing' ? ' <span class="job-status-tag">פעיל</span>' : ''}`;
  const head = job.coverImageDataUrl
    ? `<div class="job-card-cover-wrap">
        <img class="job-card-cover" src="${escapeHtml(job.coverImageDataUrl)}" alt="">
        <div class="job-card-cover-overlay">
          <button type="button" class="job-card-cover-title" data-action="open-project">${escapeHtml(job.title)}</button>
          <span class="job-card-cover-date">${dateLine}</span>
        </div>
      </div>`
    : `<div class="job-card-top"><button type="button" class="job-card-title" data-action="open-project">${escapeHtml(job.title)}</button></div>
      <p class="job-card-date">${dateLine}</p>`;
  return `
    <article class="job-card job-card-event" data-id="${job.id}">
      ${head}
      ${renderEventMiniDashboard(job.id)}
      ${renderRoundProgressBars(job.id)}
      <div class="job-card-actions" data-stop>
        ${cardAction('ticket', 'כרטיסים', { action: 'open-tickets' })}
        ${cardAction('users', 'ניהול', { action: 'open-project', title: 'אמנים, סבבים, צוות ותזכורות' })}
        ${job.pageSlug ? cardAction('linkOut', 'אתר', { href: `/e/${job.pageSlug}`, external: true, title: 'דף המכירה של האירוע' })
          : perms.canEdit ? cardAction('linkOut', 'אתר', { action: 'open-project', title: 'יצירת דף מכירה לאירוע' }) : ''}
        ${cardAction('check', 'סיום', { action: 'complete', tone: 'good' })}
      </div>
    </article>`;
}

function renderEventMiniDashboard(jobId) {
  const s = jobTicketSummaries[jobId] || { ticketsSold: 0, grossRevenue: 0, pendingCount: 0, genderCounts: { male: 0, female: 0, other: 0 } };
  const g = s.genderCounts || { male: 0, female: 0, other: 0 };
  const total = g.male + g.female + g.other;
  const femalePct = total ? Math.round((g.female / total) * 100) : 0;
  const malePct = total ? Math.round((g.male / total) * 100) : 0;
  return `
    <div class="event-mini-dash" data-stop>
      <div class="mini-stat"><span class="mini-stat-label">כרטיסים</span><span class="mini-stat-value">${s.ticketsSold}</span></div>
      <div class="mini-stat"><span class="mini-stat-label">מכירות</span><span class="mini-stat-value">${formatCurrency(s.grossRevenue)}</span></div>
      <div class="mini-stat"><span class="mini-stat-label">ממתינים</span><span class="mini-stat-value">${s.pendingCount}</span></div>
      <div class="mini-stat mini-stat-gender">
        <span class="mini-stat-label">מגדר</span>
        <span class="mini-stat-value gender-badges">
          <span class="gender-badge gender-badge-female" title="נשים">${ICONS.genderFemale}${femalePct}%</span>
          <span class="gender-badge gender-badge-male" title="גברים">${ICONS.genderMale}${malePct}%</span>
        </span>
      </div>
    </div>`;
}

function renderDoneJobRow(job) {
  return `
    <div class="done-job-row" data-id="${job.id}">
      <div class="done-job-info">
        <button type="button" class="done-job-title done-job-open" data-action="open-project">${escapeHtml(job.title)}</button>
        <span class="done-job-meta">${formatDay(job.date)}${job.price ? `, ${formatCurrency(job.price)}` : ''}</span>
      </div>
      <div class="done-job-actions">
        <button type="button" class="icon-btn icon-btn-xs" data-action="open-files" title="תמונות וקבצים" aria-label="תמונות וקבצים">${ICONS.attach}</button>
        <button type="button" class="icon-btn icon-btn-xs" data-action="undo" title="פתיחה מחדש" aria-label="פתיחה מחדש">${ICONS.undo}</button>
        <button type="button" class="icon-btn icon-btn-xs icon-btn-danger" data-action="delete" title="מחיקה" aria-label="מחיקה">${ICONS.trash}</button>
      </div>
    </div>`;
}

function reminderStaffName(r) {
  if (!r.staffId) return '';
  const s = state.staff.find(x => x.id === r.staffId);
  return s ? s.name : '';
}

function renderReminderRows(reminders) {
  const sorted = reminders && reminders.length ? [...reminders].sort((a, b) => a.datetime.localeCompare(b.datetime)) : [];
  if (!sorted.length) return '<p class="empty-hint">אין תזכורות.</p>';
  return sorted.map(r => {
    const staffName = reminderStaffName(r);
    return `
    <div class="reminder-row ${new Date(r.datetime) <= new Date() ? 'past' : ''}">
      <span class="reminder-icon">${ICONS.bell}</span>
      <span class="reminder-text">
        <span class="reminder-title">${escapeHtml(r.text)}</span>
        <span class="reminder-time">${formatReminderDateTime(r.datetime)}${staffName ? `, ${escapeHtml(staffName)}` : ''}</span>
      </span>
      <button type="button" class="icon-btn icon-btn-danger icon-btn-xs" data-action="remove-reminder" data-reminder-id="${r.id}" title="מחיקת תזכורת" aria-label="מחיקת תזכורת">${ICONS.trash}</button>
    </div>
  `;
  }).join('');
}

// The project page: details, staff, reminders and the log. Only the parts that come from the
// project itself are drawn here, so a refresh never wipes a comment that's being written.
function renderProjectPage() {
  if (!projectPageId) return;
  const job = state.jobs.find(j => j.id === projectPageId);
  if (!job) { // deleted, or another business was chosen
    projectPageId = null;
    if (activePage === 'project') showPage('jobs');
    return;
  }
  const event = isEventBusiness();
  const done = job.status === 'completed';
  const tag = done ? 'הושלם' : job.status === 'ongoing' ? 'בעבודה' : '';
  const phone = normalizePhone(job.contactPhone);

  document.getElementById('projectPage').dataset.id = job.id;
  document.getElementById('projectTitle').textContent = job.title;
  // An event's date and place go under its name. On a phone they're all on the bottom of its graphic.
  const cover = document.getElementById('projectCover'), when = document.getElementById('projectWhen');
  const image = event ? job.coverImageDataUrl || '' : '';
  if (image && cover.getAttribute('src') !== image) cover.src = image;
  cover.hidden = !image;
  cover.parentElement.classList.toggle('has-cover', !!image);
  when.hidden = !event;
  when.innerHTML = event ? `<span>${jobWhen(job)}</span>${job.location ? `<span>${escapeHtml(job.location)}</span>` : ''}` : '';
  document.getElementById('projectSummary').innerHTML = `
    <div class="job-card-top">
      ${event && !tag ? '' : `<p class="job-card-date">${event ? '' : jobWhen(job)}${tag ? ` <span class="job-status-tag${done ? ' is-done' : ''}">${tag}</span>` : ''}</p>`}
      ${job.price ? `<span class="job-card-price">${formatCurrency(job.price)}</span>` : ''}
    </div>
    ${job.description ? `<p class="job-card-desc">${escapeHtml(job.description)}</p>` : ''}
    <div class="job-card-meta">
      ${event ? '' : metaItem('כתובת', job.location)}${metaItem('לקוח', job.contactName)}${metaItem('טלפון', job.contactPhone)}
    </div>
    ${event ? renderEventMiniDashboard(job.id) : ''}
    <div class="job-card-actions">
      ${phone ? cardAction('phone', 'חיוג', { href: `tel:${phone}` }) : ''}
      ${job.location ? cardAction('navigation', 'ניווט', { href: wazeUrl(job.location), external: true, title: 'ניווט בוויז' }) : ''}
      ${event && !done ? cardAction('ticket', 'כרטיסים', { action: 'open-tickets' }) : ''}
      ${event && job.pageSlug ? cardAction('linkOut', 'אתר', { href: `/e/${job.pageSlug}`, external: true, title: 'דף המכירה של האירוע' }) : ''}
      ${cardAction('edit', 'עריכה', { action: 'edit' })}
      ${done ? cardAction('undo', 'פתיחה מחדש', { action: 'undo' }) : cardAction('check', 'סיום', { action: 'complete', tone: 'good' })}
      ${cardAction('trash', 'מחיקה', { action: 'delete', tone: 'bad' })}
    </div>`;
  document.getElementById('projectPlan').innerHTML = renderJobExpandedPanel(job);
  document.getElementById('projectLogTitle').textContent = event ? 'יומן האירוע' : 'יומן הפרויקט';
  // An event's page also holds everything there is to manage: its site, rounds and artists. The
  // artists aren't drawn again here, because someone may be writing in them.
  document.getElementById('eventManage').hidden = !event;
  if (event) document.getElementById('eventRounds').innerHTML = renderJobRounds(job);
}

function openProjectPage(id) {
  if (!state.jobs.some(j => j.id === id)) return;
  projectPageId = id;
  renderProjectPage();
  projectComposer.setJob(id);
  jobUpdates = [];
  renderJobUpdates();
  setJobUpdatesStatus('טוען...');
  showPage('project');
  document.dispatchEvent(new CustomEvent('layer:open')); // js/gestures.js
  loadJobUpdates();
  if (isEventBusiness()) loadEventManage(id);
}

function renderJobExpandedPanel(job) {
  const assignedIds = new Set(job.staffIds || []);
  return `
    <div class="job-expand-panel" data-stop>
      <div class="job-expand-col">
        <h4>צוות משויך</h4>
        <div class="staff-toggle-list">
          ${state.staff.length === 0 ? '<p class="empty-hint">אין עובדים ברשימה.</p>' : state.staff.map(s => `
            <button type="button" class="staff-toggle-chip ${assignedIds.has(s.id) ? 'active' : ''}" data-action="toggle-staff" data-staff-id="${s.id}">${escapeHtml(s.name)}</button>
          `).join('')}
        </div>
      </div>
      <div class="job-expand-col">
        <h4>תזכורות</h4>
        <div class="reminder-list">
          ${renderReminderRows(state.reminders.filter(r => r.jobId === job.id))}
        </div>
        <button type="button" class="reminder-add-btn" data-action="open-add-reminder">הוספת תזכורת</button>
      </div>
    </div>`;
}

function setDoneExpanded(expanded) {
  doneJobsExpanded = expanded;
  document.getElementById('doneJobsList').hidden = !expanded;
  document.getElementById('doneJobsToggle').classList.toggle('open', expanded);
  const done = state.jobs.filter(j => j.status === 'completed');
  document.getElementById('doneJobsEmpty').classList.toggle('visible', expanded && done.length === 0);
}
document.getElementById('doneJobsToggle').addEventListener('click', () => setDoneExpanded(!doneJobsExpanded));

async function patchJob(id, patch) {
  await fetch(`/api/jobs/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch)
  });
  await fetchJobs();
}

async function deleteJob(id) {
  const res = await fetch(`/api/jobs/${id}`, { method: 'DELETE' });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    alert(errorText(err, `לא ניתן היה למחוק את ${t('הפרויקט')}, נסו שוב.`));
    return false;
  }
  await fetchJobs();
  await fetchReminders();
  return true;
}

// Shared by the project list and the project page, which offer the same actions.
function handleProjectClick(e) {
  if (e.target.closest('#eventManage')) return; // has a listener of its own
  const openBtn = e.target.closest('[data-action="open-project"], [data-action="open-files"]');
  if (openBtn) {
    const { id } = openBtn.closest('[data-id]').dataset;
    if (openBtn.dataset.action === 'open-files') openGallery(id);
    else openProjectPage(id);
    return;
  }

  const doneRow = e.target.closest('.done-job-row');
  if (doneRow) {
    const id = doneRow.dataset.id;
    const job = state.jobs.find(j => j.id === id);
    if (!job) return;
    const doneActionBtn = e.target.closest('[data-action="undo"], [data-action="delete"]');
    if (!doneActionBtn) { openProjectPage(id); return; }
    if (doneActionBtn.dataset.action === 'undo') {
      patchJob(id, { status: 'upcoming' }).then(renderAll);
    } else {
      askConfirm(`למחוק את ${t('הפרויקט')} "${job.title}"? לא ניתן לשחזר לאחר המחיקה.`, { title: `מחיקת ${t('פרויקט')}`, okLabel: 'מחיקה', danger: true }).then(async ok => {
        if (!ok) return;
        if (!await deleteJob(id)) return;
        renderAll();
      });
    }
    return;
  }

  const card = e.target.closest('.job-card, .project-view');
  if (!card) return;
  const id = card.dataset.id;
  const job = state.jobs.find(j => j.id === id);
  if (!job) return;

  const staffChip = e.target.closest('[data-action="toggle-staff"]');
  if (staffChip) {
    const sid = staffChip.dataset.staffId;
    const set = new Set(job.staffIds || []);
    set.has(sid) ? set.delete(sid) : set.add(sid);
    patchJob(id, { staffIds: [...set] }).then(renderJobs);
    return;
  }

  const addReminderBtn = e.target.closest('[data-action="open-add-reminder"]');
  if (addReminderBtn) {
    openAddReminder('job', id);
    return;
  }

  const removeReminderBtn = e.target.closest('[data-action="remove-reminder"]');
  if (removeReminderBtn) {
    (async () => {
      await fetch(`/api/reminders/${removeReminderBtn.dataset.reminderId}`, { method: 'DELETE' });
      await fetchReminders();
      renderJobs();
      renderHomeReminders();
    })();
    return;
  }

  const actionBtn = e.target.closest('[data-action="complete"], [data-action="undo"], [data-action="delete"], [data-action="edit"], [data-action="open-tickets"]');
  if (actionBtn) {
    const action = actionBtn.dataset.action;
    if (action === 'open-tickets') {
      ticketsJobId = id;
      showPage('tickets');
      loadTicketsPage();
    } else if (action === 'undo') {
      patchJob(id, { status: 'upcoming' }).then(renderAll);
    } else if (action === 'complete') {
      askConfirm(`"${job.title}" יעבור ל${t('פרויקטים')} שהושלמו. אפשר לפתוח אותו מחדש בכל שלב.`, { title: `סיום ${t('פרויקט')}`, okLabel: 'סיום' }).then(async ok => {
        if (!ok) return;
        await patchJob(id, { status: 'completed' });
        renderAll();
        paintBurst();
      });
    } else if (action === 'delete') {
      askConfirm(`למחוק את ${t('הפרויקט')} "${job.title}"? לא ניתן לשחזר לאחר המחיקה.`, { title: `מחיקת ${t('פרויקט')}`, okLabel: 'מחיקה', danger: true }).then(async ok => {
        if (!ok) return;
        if (!await deleteJob(id)) return;
        renderAll();
      });
    } else if (action === 'edit') {
      openEditJob(id);
    }
    return;
  }

  if (card.matches('.job-card') && !e.target.closest('[data-stop]')) openProjectPage(id);

  if (e.target.closest('[data-stop]') || card.classList.contains('project-view')) return;
  openProjectPage(id);
}
document.getElementById('jobsPage').addEventListener('click', handleProjectClick);
document.getElementById('projectPage').addEventListener('click', handleProjectClick);
document.getElementById('projectBackBtn').addEventListener('click', () => showPage('jobs'));

// ---------- Project updates: a dated log of comments and files on each project ----------
const updateDateTimeFmt = new Intl.DateTimeFormat('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
// The browser's own file.type is often empty or wrong (CSV on Windows, for one), so the type
// sent to the server comes from the file name. Keep in step with ATTACHMENT_TYPES in
// api/_lib/validate.js.
const UPDATE_FILE_TYPES = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', gif: 'image/gif', heic: 'image/heic', heif: 'image/heif',
  pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv',
  doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};
const MAX_UPDATE_FILE_BYTES = 3 * 1024 * 1024; // base64 adds a third; Vercel refuses bodies over 4.5MB

let jobUpdates = []; // the log of the project on the project page

function formatFileSize(bytes) {
  return bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function renderUpdate(u) {
  return `
    <article class="job-update" data-update-id="${escapeHtml(u.id)}">
      <div class="job-update-head">
        <strong>${escapeHtml(u.authorName || 'משתמש שהוסר')}</strong>
        <time datetime="${escapeHtml(u.createdAt)}">${updateDateTimeFmt.format(new Date(u.createdAt))}</time>
        ${u.canDelete ? `<button type="button" class="icon-btn icon-btn-xs icon-btn-danger" data-action="delete-update" title="מחיקת עדכון" aria-label="מחיקת עדכון">${ICONS.trash}</button>` : ''}
      </div>
      ${u.body ? `<p class="job-update-body" dir="auto">${escapeHtml(u.body)}</p>` : ''}
      ${u.fileName ? `<button type="button" class="job-update-file" data-action="open-update-file">
        ${u.fileType.startsWith('image/') ? ICONS.camera : ICONS.file}<span class="job-update-file-name" dir="auto">${escapeHtml(u.fileName)}</span><span class="job-update-file-size" dir="ltr">${formatFileSize(u.fileSize)}</span>
      </button>` : ''}
    </article>`;
}

function renderJobUpdates() {
  document.getElementById('jobUpdatesList').innerHTML = jobUpdates.map(renderUpdate).join('');
  document.getElementById('projectFilesCount').textContent = jobUpdates.filter(u => u.fileName).length;
}

function setJobUpdatesStatus(text) {
  const el = document.getElementById('jobUpdatesStatus');
  el.textContent = text;
  el.hidden = !text;
}

// Refreshes the project page and the gallery, whichever of them shows this project.
async function loadJobUpdates(jobId = projectPageId) {
  if (!jobId) return;
  try {
    const res = await fetch(`/api/job-updates?jobId=${jobId}`);
    if (!res.ok) throw new Error(`Updates request failed (${res.status})`);
    const { updates } = await res.json();
    if (jobId === galleryJobId) {
      galleryUpdates = updates;
      renderGallery('');
    }
    if (jobId !== projectPageId) return; // another project was opened meanwhile
    jobUpdates = updates;
    renderJobUpdates();
    setJobUpdatesStatus(updates.length ? '' : 'אין עדיין עדכונים. כתבו הערה או צרפו קובץ כדי להתחיל לעקוב.');
  } catch (e) {
    console.error('Could not load project updates:', e);
    if (jobId === galleryJobId) renderGallery('לא ניתן היה לטעון את הקבצים. נסו שוב.');
    if (jobId === projectPageId) setJobUpdatesStatus('לא ניתן היה לטעון את העדכונים. נסו שוב.');
  }
}

document.getElementById('projectFilesBtn').addEventListener('click', () => openGallery(projectPageId));

// Returns { name, dataUrl, thumb } (thumb for photos only), or throws an Error whose message can be shown as is.
async function prepareUpdateFile(file) {
  const type = UPDATE_FILE_TYPES[file.name.split('.').pop().toLowerCase()];
  if (!type) throw new Error(`לא ניתן לצרף את "${file.name}". אפשר לצרף תמונות, PDF, Word, Excel, CSV וטקסט.`);
  let thumb;
  if (type.startsWith('image/')) {
    try {
      thumb = await readImageAsCompressedDataUrl(file, 320, 0.65);
      if (type !== 'image/gif') return { name: file.name.replace(/\.[^.]+$/, '.jpg'), dataUrl: await readImageAsCompressedDataUrl(file, 1800, 0.78), thumb };
    } catch (e) { /* this browser can't decode it (HEIC outside Safari): send the original */ }
  }
  if (file.size === 0) throw new Error(`הקובץ "${file.name}" ריק.`);
  if (file.size > MAX_UPDATE_FILE_BYTES) throw new Error(`הקובץ "${file.name}" גדול מדי (עד 3MB).`);
  const raw = await readFileAsDataUrl(file);
  return { name: file.name, dataUrl: `data:${type};base64,${raw.slice(raw.indexOf(',') + 1)}`, thumb };
}

async function postJobUpdate(jobId, payload) {
  const res = await fetch('/api/job-updates', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jobId, ...payload })
  });
  if (!res.ok) throw new Error('שמירת העדכון נכשלה, נסו שוב.');
}

// The "write a comment, attach photos and files" form, used on the project page and in the
// quick add-file window. onSaved(jobId) runs after everything was saved.
function setupUpdateComposer(formId, onSaved) {
  const form = document.getElementById(formId);
  const bodyInput = form.querySelector('textarea');
  const submitBtn = form.querySelector('[type="submit"]');
  const chosenEl = form.querySelector('.job-update-chosen');
  const submitLabel = submitBtn.textContent;
  let currentJobId = null;
  let files = [];

  function renderChosen() {
    chosenEl.hidden = files.length === 0;
    chosenEl.innerHTML = files.map((f, i) => `
      <li><span dir="auto">${escapeHtml(f.name)}</span><button type="button" data-remove-file="${i}" aria-label="הסרת ${escapeHtml(f.name)}">✕</button></li>`).join('');
  }
  function reset() {
    form.reset();
    files = [];
    renderChosen();
  }
  // Reopening the same project keeps an unsent comment.
  function setJob(jobId) {
    if (jobId !== currentJobId) reset();
    currentJobId = jobId;
  }

  form.addEventListener('change', (e) => {
    if (e.target.type !== 'file') return;
    files.push(...e.target.files); // photos and files can be picked one after the other
    e.target.value = '';
    renderChosen();
  });
  chosenEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-remove-file]');
    if (!btn || submitBtn.disabled) return;
    files.splice(Number(btn.dataset.removeFile), 1);
    renderChosen();
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const jobId = currentJobId;
    const body = bodyInput.value.trim();
    const sending = [...files];
    if (!body && sending.length === 0) { bodyInput.focus(); return; }

    submitBtn.disabled = true;
    submitBtn.textContent = 'שומר...';
    let saved = 0;
    try {
      // Check every file before sending any, so a bad one doesn't leave half an update behind.
      const prepared = [];
      for (const file of sending) prepared.push(await prepareUpdateFile(file));
      // One file per request keeps each under the request size limit. The comment goes with the first.
      if (!prepared.length) prepared.push(null);
      for (const file of prepared) {
        await postJobUpdate(jobId, { body: saved === 0 ? body : '', ...(file && { fileName: file.name, fileDataUrl: file.dataUrl, thumbDataUrl: file.thumb }) });
        saved++;
      }
      if (jobId === currentJobId) reset();
      onSaved(jobId);
    } catch (err) {
      if (saved > 0 && jobId === currentJobId) {
        // Keep only what wasn't sent, so trying again doesn't save anything twice.
        bodyInput.value = '';
        files = files.filter(f => !sending.slice(0, saved).includes(f));
        renderChosen();
      }
      alert(saved > 0 ? `נשמרו ${saved} מתוך ${sending.length} קבצים. נסו לשלוח שוב את השאר.` : err.message || 'שמירת העדכון נכשלה, נסו שוב.');
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = submitLabel;
      if (jobId === projectPageId) loadJobUpdates();
    }
  });
  return { setJob };
}

const projectComposer = setupUpdateComposer('jobUpdateForm', () => {});
const addFileComposer = setupUpdateComposer('addFileForm', (jobId) => {
  if (modals.addFile.classList.contains('open')) openGallery(jobId);
});

function openAddFile(jobId) {
  const job = state.jobs.find(j => j.id === jobId);
  if (!job) return;
  addFileComposer.setJob(jobId);
  document.getElementById('addFileTitle').textContent = `הוספת קובץ: ${job.title}`;
  openModal('addFile');
}

async function fetchUpdateFile(id) {
  const res = await fetch(`/api/job-updates/${id}`);
  if (!res.ok) throw new Error(`File request failed (${res.status})`);
  return (await res.json()).update;
}

// Hands a file over to the device: the share sheet on a phone (an installed iPhone app has no
// downloads list, and it can save to Photos), a download on a computer.
async function saveUpdateFile(btn, id) {
  btn.disabled = true;
  try {
    const update = await fetchUpdateFile(id);
    const bytes = Uint8Array.from(atob(update.fileDataUrl.split(',')[1]), c => c.charCodeAt(0));
    const file = new File([bytes], update.fileName, { type: update.fileType });
    if (window.matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file] });
        return;
      } catch (err) {
        if (err?.name === 'AbortError') return; // closed the share sheet
      }
    }
    const url = URL.createObjectURL(file);
    const a = document.createElement('a');
    a.href = url;
    a.download = update.fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  } catch (e) {
    console.error('Could not open the file:', e);
    alert('לא ניתן היה לפתוח את הקובץ, נסו שוב.');
  } finally {
    btn.disabled = false;
  }
}

async function deleteUpdate(jobId, id) {
  const ok = await askConfirm('למחוק את העדכון? לא ניתן לשחזר לאחר המחיקה.', { title: 'מחיקת עדכון', okLabel: 'מחיקה', danger: true });
  if (!ok) return;
  const res = await fetch(`/api/job-updates/${id}`, { method: 'DELETE' }).catch(() => null);
  if (!res || !res.ok) alert('מחיקת העדכון נכשלה, נסו שוב.');
  loadJobUpdates(jobId);
}

// Clicks on the entries drawn by renderUpdate(), on the project page and in the gallery.
function handleUpdateClick(e, jobId, updates) {
  const row = e.target.closest('.job-update');
  if (!row) return;
  const id = row.dataset.updateId;
  const fileBtn = e.target.closest('[data-action="open-update-file"]');
  if (fileBtn) {
    if (updates.some(u => u.id === id && isPhoto(u))) openGallery(jobId, id);
    else saveUpdateFile(fileBtn, id);
  } else if (e.target.closest('[data-action="delete-update"]')) {
    deleteUpdate(jobId, id);
  }
}
document.getElementById('jobUpdatesList').addEventListener('click', (e) => handleUpdateClick(e, projectPageId, jobUpdates));
document.getElementById('jobFilesList').addEventListener('click', (e) => handleUpdateClick(e, galleryJobId, galleryUpdates));

// ---------- Project gallery: photo thumbnails, other files below them, and a photo preview ----------
let galleryJobId = null;
let galleryUpdates = [];
let galleryPhotoId = null; // the photo being previewed, or null while the thumbnails show
const galleryFullPhotos = new Map(); // update id -> data URL, for the open project only

function isPhoto(u) {
  return Boolean(u.fileName) && u.fileType.startsWith('image/');
}

function openGallery(jobId, photoId = null) {
  const job = state.jobs.find(j => j.id === jobId);
  if (!job) return;
  if (jobId !== galleryJobId) {
    galleryFullPhotos.clear();
    galleryUpdates = [];
  }
  galleryJobId = jobId;
  if (jobId === projectPageId && jobUpdates.length) galleryUpdates = jobUpdates;
  galleryPhotoId = photoId;
  document.getElementById('jobFilesTitle').textContent = job.title;
  renderGallery(galleryUpdates.length ? '' : 'טוען...');
  openModal('jobFiles');
  loadJobUpdates(jobId);
}

function renderGallery(status) {
  const photos = galleryUpdates.filter(isPhoto);
  const files = galleryUpdates.filter(u => u.fileName && !isPhoto(u));
  document.getElementById('galleryPhotos').innerHTML = photos.map(u => {
    const label = escapeHtml(`תמונה של ${u.authorName || 'משתמש שהוסר'}, ${updateDateTimeFmt.format(new Date(u.createdAt))}`);
    return `<button type="button" class="gallery-tile" data-photo-id="${escapeHtml(u.id)}" aria-label="${label}">${u.thumbDataUrl
      ? `<img src="${escapeHtml(u.thumbDataUrl)}" alt="">`
      : `${ICONS.camera}<span dir="auto">${escapeHtml(u.fileName)}</span>`}</button>`;
  }).join('');
  document.getElementById('galleryFiles').hidden = files.length === 0;
  document.getElementById('jobFilesList').innerHTML = files.map(renderUpdate).join('');
  const statusEl = document.getElementById('jobFilesStatus');
  statusEl.textContent = status || (photos.length || files.length ? '' : 'אין עדיין תמונות או קבצים.');
  statusEl.hidden = !statusEl.textContent;
  showGalleryPhoto(photos.some(u => u.id === galleryPhotoId) ? galleryPhotoId : null);
}

// Opens the preview of one photo, or goes back to the thumbnails with null.
async function showGalleryPhoto(id) {
  galleryPhotoId = id;
  document.getElementById('galleryGrid').hidden = Boolean(id);
  document.getElementById('galleryPreview').hidden = !id;
  document.getElementById('galleryBackBtn').hidden = !id;
  if (!id) return;

  const photos = galleryUpdates.filter(isPhoto);
  const index = photos.findIndex(u => u.id === id);
  const u = photos[index];
  document.getElementById('galleryPrevBtn').disabled = index === 0;
  document.getElementById('galleryNextBtn').disabled = index === photos.length - 1;
  document.getElementById('galleryInfo').innerHTML = `
    <div class="gallery-info-head"><strong>${escapeHtml(u.authorName || 'משתמש שהוסר')}</strong><span dir="ltr">${index + 1} / ${photos.length}</span></div>
    <time datetime="${escapeHtml(u.createdAt)}">${updateDateTimeFmt.format(new Date(u.createdAt))}</time>
    ${u.body ? `<p class="job-update-body" dir="auto">${escapeHtml(u.body)}</p>` : ''}
    <div class="gallery-info-file"><span dir="auto">${escapeHtml(u.fileName)}</span><span dir="ltr">${formatFileSize(u.fileSize)}</span></div>
    <div class="gallery-info-actions">
      <button type="button" class="btn btn-ghost btn-sm" data-action="save-photo">שמירה / שיתוף</button>
      ${u.canDelete ? `<button type="button" class="icon-btn icon-btn-danger" data-action="delete-photo" title="מחיקת תמונה" aria-label="מחיקת תמונה">${ICONS.trash}</button>` : ''}
    </div>`;

  // The small copy shows at once, and the full photo replaces it when it arrives.
  const img = document.getElementById('galleryImage');
  const note = document.getElementById('galleryImageNote');
  const showImage = (src) => {
    img.hidden = !src;
    if (src) img.src = src;
    else img.removeAttribute('src');
  };
  img.alt = u.body || u.fileName;
  img.onerror = () => {
    showImage(null);
    note.textContent = 'הדפדפן הזה לא יכול להציג את התמונה. אפשר לשמור אותה למכשיר.';
  };
  showImage(galleryFullPhotos.get(id) || u.thumbDataUrl);
  note.textContent = img.hidden ? 'טוען...' : '';
  if (galleryFullPhotos.has(id)) return;
  try {
    const { fileDataUrl } = await fetchUpdateFile(id);
    galleryFullPhotos.set(id, fileDataUrl);
    if (id !== galleryPhotoId) return; // moved on to another photo meanwhile
    note.textContent = '';
    showImage(fileDataUrl);
  } catch (e) {
    console.error('Could not load the photo:', e);
    if (id === galleryPhotoId) note.textContent = 'לא ניתן היה לטעון את התמונה המלאה.';
  }
}

function stepGalleryPhoto(step) {
  const photos = galleryUpdates.filter(isPhoto);
  const next = photos[photos.findIndex(u => u.id === galleryPhotoId) + step];
  if (next) showGalleryPhoto(next.id);
}

document.getElementById('galleryPhotos').addEventListener('click', (e) => {
  const tile = e.target.closest('[data-photo-id]');
  if (tile) showGalleryPhoto(tile.dataset.photoId);
});
document.getElementById('galleryAddBtn').addEventListener('click', () => openAddFile(galleryJobId));
document.getElementById('galleryBackBtn').addEventListener('click', () => showGalleryPhoto(null));
document.getElementById('galleryPrevBtn').addEventListener('click', () => stepGalleryPhoto(-1));
document.getElementById('galleryNextBtn').addEventListener('click', () => stepGalleryPhoto(1));
document.getElementById('galleryInfo').addEventListener('click', (e) => {
  const saveBtn = e.target.closest('[data-action="save-photo"]');
  if (saveBtn) saveUpdateFile(saveBtn, galleryPhotoId);
  else if (e.target.closest('[data-action="delete-photo"]')) deleteUpdate(galleryJobId, galleryPhotoId);
});
// Right-to-left: the next photo is on the left, so the left arrow and a swipe to the right go forward.
document.addEventListener('keydown', (e) => {
  if (!galleryPhotoId || !modals.jobFiles.classList.contains('open') || confirmOverlay.classList.contains('open')) return;
  if (e.key === 'ArrowLeft') stepGalleryPhoto(1);
  if (e.key === 'ArrowRight') stepGalleryPhoto(-1);
});
(function setupGallerySwipe() {
  const stage = document.getElementById('galleryStage');
  let start = null;
  stage.addEventListener('touchstart', (e) => {
    // Not while pinching or moving around a zoomed photo.
    const zoomed = (window.visualViewport?.scale || 1) > 1.01;
    start = e.touches.length === 1 && !zoomed ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
  }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (!start) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    start = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.5) stepGalleryPhoto(dx > 0 ? 1 : -1);
  }, { passive: true });
})();

// ---------- Reminders & notifications (optionally linked to a job/quote and/or a staff member) ----------
const reminderTimeFmt = new Intl.DateTimeFormat('he-IL', { hour: '2-digit', minute: '2-digit' });
function formatReminderDateTime(iso) {
  return `${formatDay(iso)}, ${reminderTimeFmt.format(new Date(iso))}`;
}

const reminderHostSelect = document.getElementById('reminderHostSelect');
const reminderStaffSelect = document.getElementById('reminderStaffSelect');

function populateReminderHostSelect(selectedType, selectedId) {
  const options = [
    { type: '', id: '', label: 'ללא שיוך' },
    ...state.jobs.filter(j => j.status !== 'completed').map(j => ({ type: 'job', id: j.id, label: `${t('פרויקט')}: ${j.title}` })),
    ...state.quotes.map(q => ({ type: 'quote', id: q.id, label: `הצעת מחיר: ${q.title}` }))
  ];
  reminderHostSelect.innerHTML = options.map(o => `<option value="${o.type}:${o.id}" ${o.type === selectedType && o.id === selectedId ? 'selected' : ''}>${escapeHtml(o.label)}</option>`).join('');
}

function populateReminderStaffSelect(selectedId) {
  const options = [{ id: '', name: 'ללא שיוך' }, ...state.staff];
  reminderStaffSelect.innerHTML = options.map(s => `<option value="${s.id}" ${s.id === selectedId ? 'selected' : ''}>${escapeHtml(s.name)}</option>`).join('');
}

function openAddReminder(type, id) {
  populateReminderHostSelect(type, id);
  populateReminderStaffSelect('');
  const form = document.getElementById('reminderForm');
  form.reset();
  form.date.value = todayISO();
  openModal('reminder');
}

function openAddReminderGeneric() {
  populateReminderHostSelect('', '');
  populateReminderStaffSelect('');
  const form = document.getElementById('reminderForm');
  form.reset();
  form.date.value = todayISO();
  openModal('reminder');
}

document.getElementById('reminderForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const date = fd.get('date');
  const time = fd.get('time');
  if (!date || !time) return;
  const submitBtn = e.target.querySelector('button[type="submit"]');
  if (submitBtn.disabled) return;
  submitBtn.disabled = true;
  try {
    const [hostType, hostId] = (fd.get('hostRef') || ':').split(':');
    const res = await fetch('/api/reminders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        text: fd.get('text').trim(),
        datetime: `${date}T${time}`,
        jobId: hostType === 'job' ? hostId : null,
        quoteId: hostType === 'quote' ? hostId : null,
        staffId: fd.get('staffId') || null
      })
    });
    if (!res.ok) {
      alert('לא ניתן היה לשמור את התזכורת, נסו שוב.');
      return;
    }
    const { reminder } = await res.json();
    state.reminders.push(reminder);
    closeModals();
    ensurePushSubscribed();
    renderJobs();
    renderQuotes();
    renderHomeReminders();
  } finally {
    submitBtn.disabled = false;
  }
});

function reminderHostTitle(r) {
  if (r.jobId) return state.jobs.find(j => j.id === r.jobId)?.title || '';
  if (r.quoteId) return state.quotes.find(q => q.id === r.quoteId)?.title || '';
  return '';
}

// Notifications now arrive via a real Web Push subscription (see below), delivered by a
// server-side schedule even when the app is closed. This just keeps "past" styling fresh.
function refreshReminderDisplays() {
  renderJobs();
  renderQuotes();
  renderHomeReminders();
}

setInterval(refreshReminderDisplays, 20000);

async function fetchReminders() {
  try {
    const res = await fetch('/api/reminders');
    const data = await res.json();
    state.reminders = data.reminders || [];
  } catch (e) { /* keep whatever was already in state.reminders */ }
}

async function fetchTasks() {
  try {
    const res = await fetch('/api/tasks');
    const data = await res.json();
    state.tasks = data.tasks || [];
  } catch (e) { /* keep whatever was already in state.tasks */ }
}

async function fetchStaff() {
  try {
    const res = await fetch('/api/staff');
    const data = await res.json();
    state.staff = data.staff || [];
  } catch (e) { /* keep whatever was already in state.staff */ }
}

async function fetchJobs() {
  try {
    const res = await fetch('/api/jobs');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Projects request failed (${res.status})`);
    state.jobs = data.jobs || [];
  } catch (e) { console.error('Could not load projects:', e); }
}

async function fetchExpenses() {
  try {
    const res = await fetch('/api/expenses');
    const data = await res.json();
    state.expenses = data.expenses || [];
  } catch (e) { /* keep whatever was already in state.expenses */ }
}

async function fetchQuotes() {
  try {
    const res = await fetch('/api/quotes');
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || `Quotes request failed (${res.status})`);
    state.quotes = data.quotes || [];
  } catch (e) { console.error('Could not load quotes:', e); }
}

async function fetchShifts() {
  try {
    const res = await fetch('/api/shifts');
    const data = await res.json();
    state.shifts = data.shifts || [];
  } catch (e) { /* keep whatever was already in state.shifts */ }
}

async function patchRemindersMatching(matchFn, patch) {
  await Promise.all(state.reminders.filter(matchFn).map(r => fetch(`/api/reminders/${r.id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(patch)
  })));
  await fetchReminders();
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  return Uint8Array.from([...rawData].map(c => c.charCodeAt(0)));
}

let pushSyncedThisSession = false;
async function ensurePushSubscribed(regParam) {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return false;
  if (Notification.permission === 'denied') return false;
  try {
    if (Notification.permission === 'default') {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') return false;
    }
    if (Notification.permission !== 'granted') return false;

    const reg = regParam || await navigator.serviceWorker.ready;
    const desiredKey = urlBase64ToUint8Array(VAPID_PUBLIC_KEY);
    let sub = await reg.pushManager.getSubscription();
    if (sub) {
      const existingKey = sub.options && sub.options.applicationServerKey
        ? new Uint8Array(sub.options.applicationServerKey)
        : null;
      const keyChanged = !existingKey || existingKey.length !== desiredKey.length ||
        !existingKey.every((b, i) => b === desiredKey[i]);
      if (keyChanged) {
        await sub.unsubscribe();
        sub = null;
      }
    }
    if (!sub) {
      sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: desiredKey
      });
      pushSyncedThisSession = false;
    }
    if (!pushSyncedThisSession) {
      await fetch('/api/push?action=subscribe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(sub.toJSON())
      });
      pushSyncedThisSession = true;
    }
    return true;
  } catch (e) {
    return false;
  }
}

// ---------- Auto-start projects once their date/time arrives ----------
async function checkJobAutoStart() {
  const now = new Date();
  const dueJobs = state.jobs.filter(job => {
    if (job.status !== 'upcoming') return false;
    const jobDateTime = new Date(`${job.date}T${job.time || '00:00'}`);
    return jobDateTime <= now;
  });
  if (dueJobs.length === 0) return;
  await Promise.all(dueJobs.map(job => patchJob(job.id, { status: 'ongoing' })));
  renderAll();
}

setInterval(checkJobAutoStart, 20000);

// ---------- Home page: mini finance + combined reminders ----------
function renderHomeStats() {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), 1);
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  const completed = state.jobs.filter(j => j.status === 'completed');
  const income = completed
    .filter(j => { const d = new Date(j.date + 'T00:00:00'); return d >= start && d <= end; })
    .reduce((sum, j) => sum + (j.price || 0), 0);
  const expense = state.expenses
    .filter(x => { const d = new Date(x.date + 'T00:00:00'); return d >= start && d <= end; })
    .reduce((sum, x) => sum + (x.amount || 0), 0);
  const profit = income - expense;
  countTo(document.getElementById('homeStatIncome'), income, formatCurrency);
  countTo(document.getElementById('homeStatExpense'), expense, formatCurrency);
  countTo(document.getElementById('homeStatProfit'), profit, formatCurrency);
  document.getElementById('homeStatProfitCard').classList.toggle('negative', profit < 0);
}

// The top of the home page: the date, what's on today and what is waiting, each a link.
const todayWeekdayFmt = new Intl.DateTimeFormat('he-IL', { weekday: 'long' });
const todayMonthFmt = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' });
let waitingCustomers = null; // from js/inbox.js; null while messaging is off

// The working day as a line: where the day is now, and today's projects at their hours.
const DAY_LINE = { from: 6, to: 22 };
function dayLineSpot(hours) {
  return Math.min(100, Math.max(0, (hours - DAY_LINE.from) / (DAY_LINE.to - DAY_LINE.from) * 100));
}
function renderDayLine(jobs) {
  const now = new Date();
  const hour = now.getHours() + now.getMinutes() / 60;
  const hours = [];
  for (let h = DAY_LINE.from; h <= DAY_LINE.to; h += 4) hours.push(`<span class="day-hour" style="--at:${dayLineSpot(h)}%">${String(h).padStart(2, '0')}</span>`);
  const stops = jobs.filter(j => /^\d{2}:\d{2}/.test(j.time || '')).map(j => {
    const [h, m] = j.time.split(':').map(Number);
    return `<button type="button" tabindex="-1" class="day-stop ${h + m / 60 <= hour ? 'is-past' : ''}" style="--at:${dayLineSpot(h + m / 60)}%" data-open-job="${escapeHtml(j.id)}"></button>`;
  });
  document.getElementById('dayLine').innerHTML = `
    <span class="day-track"><span class="day-done" style="--at:${dayLineSpot(hour)}%"></span></span>
    ${hour >= DAY_LINE.from && hour <= DAY_LINE.to ? `<span class="day-now" style="--at:${dayLineSpot(hour)}%"></span>` : ''}
    ${stops.join('')}${hours.join('')}`;
}
// Keeps the date, the greeting and the line right on a screen that stays open.
setInterval(() => { if (!document.hidden && currentBusiness) renderToday(); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && currentBusiness) renderToday(); });

function greeting(hour) {
  if (hour < 5) return 'לילה טוב';
  if (hour < 12) return 'בוקר טוב';
  if (hour < 17) return 'צהריים טובים';
  return hour < 21 ? 'ערב טוב' : 'לילה טוב';
}

function renderToday() {
  const now = new Date();
  const firstName = document.getElementById('accountDropdownName').textContent.trim().split(/\s+/)[0];
  document.getElementById('todayGreeting').textContent = greeting(now.getHours()) + (firstName ? `, ${firstName}` : '');
  document.getElementById('todayDay').textContent = now.getDate();
  document.getElementById('todayWeekday').textContent = todayWeekdayFmt.format(now);
  document.getElementById('todayMonth').textContent = todayMonthFmt.format(now);

  const today = todayISO();
  const active = state.jobs.filter(j => j.status !== 'completed').sort(byDateTime);
  const now_ = active.filter(j => j.date === today || j.status === 'ongoing');
  const next = active.find(j => j.date > today && j.status !== 'ongoing');
  renderDayLine(active.filter(j => j.date === today));
  const shown = now_.slice(0, 3).map(job => `
    <button type="button" class="today-job" data-open-job="${job.id}">
      <span class="today-time">${job.date === today ? escapeHtml(job.time || 'היום') : 'נמשך'}</span>
      <span class="today-what"><strong>${escapeHtml(job.title)}</strong>${job.location ? `<span>${escapeHtml(job.location)}</span>` : ''}</span>
    </button>`).join('');
  document.getElementById('todayJobs').innerHTML = (shown || `<p>אין ${t('פרויקטים')} להיום.</p>`)
    + (now_.length > 3 ? `<button type="button" class="today-more" data-goto-page="jobs">ועוד ${now_.length - 3}</button>` : '')
    + (!shown && next ? `
    <button type="button" class="today-job" data-open-job="${next.id}">
      <span class="today-time">הבא</span>
      <span class="today-what"><strong>${escapeHtml(next.title)}</strong><span>${jobWhen(next)}</span></span>
    </button>` : '');

  const late = state.tasks.filter(isTaskOverdue).length;
  const links = [
    waitingCustomers ? ['messages', waitingCustomers, waitingCustomers === 1 ? 'לקוח מחכה למענה' : 'לקוחות מחכים למענה', true] : null,
    late ? ['tasks', late, late === 1 ? 'משימה שהגיע זמנה' : 'משימות שהגיע זמנן', true] : null,
    perms.fullAccess && !isEventBusiness() && state.quotes.length
      ? ['quotes', state.quotes.length, state.quotes.length === 1 ? 'הצעת מחיר פתוחה' : 'הצעות מחיר פתוחות', false] : null
  ].filter(Boolean);
  const wrap = document.getElementById('todayLinks');
  // Numbers roll only when they change, so the tiles are kept and updated.
  const shownKeys = links.map(([page]) => page).join();
  if (wrap.dataset.keys !== shownKeys) {
    wrap.dataset.keys = shownKeys;
    wrap.innerHTML = links.map(([page, , , urgent]) =>
      `<button type="button" class="${urgent ? 'is-urgent' : ''}" ${page === 'tasks' ? 'data-scroll-to="homeTasksList"' : `data-goto-page="${page}"`}><b></b><span></span></button>`).join('');
  }
  links.forEach(([, count, label], i) => {
    countTo(wrap.children[i].querySelector('b'), count);
    wrap.children[i].querySelector('span').textContent = label;
  });
}
document.addEventListener('inbox:waiting', (e) => { waitingCustomers = e.detail; renderToday(); });
document.getElementById('homePage').addEventListener('click', (e) => {
  const job = e.target.closest('[data-open-job]');
  if (job) openProjectPage(job.dataset.openJob);
  const target = e.target.closest('[data-scroll-to]');
  if (target) document.getElementById(target.dataset.scrollTo).scrollIntoView({ behavior: 'smooth', block: 'center' });
});

function allRemindersFlat() {
  return [...state.reminders].sort((a, b) => a.datetime.localeCompare(b.datetime));
}

function renderHomeReminders() {
  const all = allRemindersFlat();
  document.getElementById('homeRemindersCount').textContent = all.length;
  document.getElementById('homeRemindersEmpty').classList.toggle('visible', all.length === 0);
  document.getElementById('homeRemindersList').innerHTML = all.map(r => {
    const type = r.jobId ? 'job' : (r.quoteId ? 'quote' : null);
    const hostId = r.jobId || r.quoteId;
    const hostTitle = reminderHostTitle(r);
    const staffName = reminderStaffName(r);
    const tags = [type ? `${type === 'job' ? t('פרויקט') : 'הצעת מחיר'}: ${escapeHtml(hostTitle)}` : null, staffName ? escapeHtml(staffName) : null].filter(Boolean).join(', ');
    return `
    <div class="home-reminder-row ${new Date(r.datetime) <= new Date() ? 'past' : ''} ${isMine(r.staffId ? [r.staffId] : []) ? 'mine' : ''}">
      <span class="reminder-icon">${ICONS.bell}</span>
      <div class="home-reminder-body">
        <span class="reminder-title">${escapeHtml(r.text)}</span>
        ${tags ? `<span class="home-reminder-host">${tags}</span>` : ''}
        <span class="reminder-time">${formatReminderDateTime(r.datetime)}</span>
      </div>
      <div class="home-reminder-actions">
        ${type ? `<button type="button" class="icon-btn icon-btn-xs" data-goto-type="${type}" data-goto-id="${hostId}" title="${type === 'job' ? `ל${t('פרויקט')}` : 'להצעת המחיר'}" aria-label="${type === 'job' ? `ל${t('פרויקט')}` : 'להצעת המחיר'}">${ICONS.arrowLink}</button>` : ''}
        <button type="button" class="icon-btn icon-btn-danger icon-btn-xs" data-action="delete-reminder" data-reminder-id="${r.id}" title="מחיקת תזכורת" aria-label="מחיקת תזכורת">${ICONS.trash}</button>
      </div>
    </div>`;
  }).join('');
}

document.getElementById('homeRemindersList').addEventListener('click', (e) => {
  const deleteBtn = e.target.closest('[data-action="delete-reminder"]');
  if (deleteBtn) {
    askConfirm('למחוק את התזכורת?', { title: 'מחיקת תזכורת', okLabel: 'מחיקה' }).then(async (ok) => {
      if (!ok) return;
      await fetch(`/api/reminders/${deleteBtn.dataset.reminderId}`, { method: 'DELETE' });
      await fetchReminders();
      renderHomeReminders();
      renderJobs();
      renderQuotes();
    });
    return;
  }
  const btn = e.target.closest('[data-goto-type]');
  if (!btn) return;
  const type = btn.dataset.gotoType;
  const id = btn.dataset.gotoId;
  if (type === 'job') {
    openProjectPage(id);
  } else {
    expandedQuoteId = id;
    renderQuotes();
    showPage('quotes');
    requestAnimationFrame(() => document.querySelector(`#quotesPage .job-card[data-id="${id}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
  }
});

// ---------- Home page: tasks ----------
function taskStaffNames(t) {
  return (t.staffIds || []).map(id => state.staff.find(s => s.id === id)?.name).filter(Boolean).join(', ');
}
function isTaskOverdue(t) {
  return !t.done && !!t.dueDate && t.dueDate <= todayISO();
}

// A full-access manager sees every task (unfiltered), so their own assigned ones are
// surfaced to the top and highlighted rather than hidden. Owner/partner see no change at
// all; a restricted worker/manager's list is already server-filtered down to just theirs.
function isMine(staffIds) {
  return perms.role === 'manager' && perms.fullAccess && perms.staffId && (staffIds || []).includes(perms.staffId);
}

function renderHomeTasks() {
  const sorted = [...state.tasks].sort((a, b) => Number(a.done) - Number(b.done) || Number(isMine(b.staffIds)) - Number(isMine(a.staffIds)));
  const openCount = state.tasks.filter(t => !t.done).length;
  document.getElementById('homeTasksCount').textContent = openCount;
  document.getElementById('homeTasksEmpty').classList.toggle('visible', sorted.length === 0);
  document.getElementById('homeTasksList').innerHTML = sorted.map(t => {
    const staffNames = taskStaffNames(t);
    const tags = [t.dueDate ? `עד ${formatDay(t.dueDate)}` : null, staffNames ? escapeHtml(staffNames) : null].filter(Boolean).join(', ');
    return `
    <div class="home-task-row ${t.done ? 'done' : ''} ${isTaskOverdue(t) ? 'overdue' : ''} ${isMine(t.staffIds) ? 'mine' : ''}">
      <input type="checkbox" class="home-task-checkbox" data-task-id="${t.id}" ${t.done ? 'checked' : ''} aria-label="סימון כהושלם">
      <div class="home-task-body">
        <span class="home-task-text">${escapeHtml(t.text)}</span>
        ${tags ? `<span class="home-task-meta">${tags}</span>` : ''}
      </div>
      <div class="home-task-actions">
        <button type="button" class="icon-btn icon-btn-xs" data-action="edit-task" data-task-id="${t.id}" title="עריכת משימה" aria-label="עריכת משימה">${ICONS.edit}</button>
        <button type="button" class="icon-btn icon-btn-danger icon-btn-xs" data-action="delete-task" data-task-id="${t.id}" title="מחיקת משימה" aria-label="מחיקת משימה">${ICONS.trash}</button>
      </div>
    </div>`;
  }).join('');
}

function openAddTask() {
  const form = document.getElementById('taskForm');
  form.reset();
  document.getElementById('taskIdField').value = '';
  document.getElementById('taskModalTitle').textContent = 'משימה חדשה';
  document.getElementById('taskSubmitBtn').textContent = 'שמירת משימה';
  populateStaffCheckboxes([], 'taskStaffChecks');
  openModal('task');
}

function openEditTask(id) {
  const task = state.tasks.find(t => t.id === id);
  if (!task) return;
  const form = document.getElementById('taskForm');
  form.reset();
  document.getElementById('taskIdField').value = task.id;
  document.getElementById('taskModalTitle').textContent = 'עריכת משימה';
  document.getElementById('taskSubmitBtn').textContent = 'שמירת שינויים';
  form.text.value = task.text;
  form.dueDate.value = task.dueDate || '';
  populateStaffCheckboxes(task.staffIds || [], 'taskStaffChecks');
  openModal('task');
}

document.getElementById('openAddTask').addEventListener('click', openAddTask);
document.getElementById('openAddReminderBtn').addEventListener('click', openAddReminderGeneric);
document.getElementById('openAddJobBtn').addEventListener('click', openAddJobModal);
document.getElementById('openAddQuoteBtn').addEventListener('click', openAddQuoteModal);

document.getElementById('taskForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  if (submitBtn.disabled) return;
  submitBtn.disabled = true;
  try {
    const fd = new FormData(e.target);
    const id = document.getElementById('taskIdField').value;
    const body = {
      text: fd.get('text').trim(),
      dueDate: fd.get('dueDate') || null,
      staffIds: fd.getAll('staffIds')
    };
    await fetch(id ? `/api/tasks/${id}` : '/api/tasks', {
      method: id ? 'PATCH' : 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    await fetchTasks();
    closeModals();
    renderHomeTasks();
  } finally {
    submitBtn.disabled = false;
  }
});

document.getElementById('homeTasksList').addEventListener('change', async (e) => {
  const checkbox = e.target.closest('.home-task-checkbox');
  if (!checkbox) return;
  if (checkbox.checked) {
    const box = checkbox.getBoundingClientRect();
    paintBurst(box.left + box.width / 2, box.top + box.height / 2, 12);
  }
  await fetch(`/api/tasks/${checkbox.dataset.taskId}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ done: checkbox.checked })
  });
  await fetchTasks();
  renderHomeTasks();
  renderToday();
});

document.getElementById('homeTasksList').addEventListener('click', async (e) => {
  const editBtn = e.target.closest('[data-action="edit-task"]');
  if (editBtn) {
    openEditTask(editBtn.dataset.taskId);
    return;
  }
  const deleteBtn = e.target.closest('[data-action="delete-task"]');
  if (!deleteBtn) return;
  await fetch(`/api/tasks/${deleteBtn.dataset.taskId}`, { method: 'DELETE' });
  await fetchTasks();
  renderHomeTasks();
});

document.getElementById('jobForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  if (submitBtn.disabled) return;
  submitBtn.disabled = true;
  try {
    const fd = new FormData(e.target);
    // The date field is readonly (it opens our date picker), and browsers skip `required`
    // on readonly inputs, so check it here. The API rejects a missing date too.
    if (!fd.get('date')) {
      alert('יש לבחור תאריך.');
      e.target.querySelector('[name="date"]').scrollIntoView({ block: 'center' });
      return;
    }
    const id = document.getElementById('jobIdField').value;
    const coverFile = document.getElementById('jobCoverInput').files[0];
    const data = {
      title: fd.get('title').trim(),
      description: fd.get('description').trim(),
      location: fd.get('location').trim(),
      contactName: fd.get('contactName').trim(),
      contactPhone: fd.get('contactPhone').trim(),
      date: fd.get('date'),
      time: fd.get('time') || '',
      price: Number(fd.get('price')) || 0,
      staffIds: fd.getAll('staffIds'),
      coverImageDataUrl: coverFile ? await readImageAsCompressedDataUrl(coverFile, 1600, 0.75) : null
    };
    if (id) {
      const res = await fetch(`/api/jobs/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(errorText(err, 'לא ניתן היה לשמור את הפרויקט. נסו שוב.'));
        return;
      }
    } else {
      const res = await fetch('/api/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      const created = await res.json().catch(() => ({}));
      if (!res.ok) {
        alert(errorText(created, 'לא ניתן היה ליצור את הפרויקט. נסו שוב.'));
        return;
      }
    }
    await fetchJobs();
    if (isEventBusiness()) await fetchAllJobRounds();
    closeModals();
    renderAll();
  } finally {
    submitBtn.disabled = false;
  }
});

// ---------- Staff ----------
function toWhatsappPhone(phone) {
  const digits = normalizePhone(phone).replace('+', '');
  return digits.startsWith('0') ? '972' + digits.slice(1) : digits;
}

function renderStaff() {
  const list = document.getElementById('staffList');
  const empty = document.getElementById('staffEmpty');
  document.getElementById('staffCount').textContent = state.staff.length;
  empty.classList.toggle('visible', state.staff.length === 0);

  list.innerHTML = state.staff.map(s => `
    <div class="staff-chip" data-id="${s.id}">
      <span class="staff-avatar" aria-hidden="true">${escapeHtml(s.name.trim().charAt(0))}</span>
      <span class="staff-info">
        <span class="staff-name">${escapeHtml(s.name)}</span>
        <span class="staff-role">${escapeHtml([s.role, s.phone ? '' : 'אין מספר טלפון'].filter(Boolean).join(', '))}</span>
      </span>
      ${s.phone ? `
        <a class="icon-btn icon-btn-xs" href="tel:${normalizePhone(s.phone)}" title="חיוג" aria-label="חיוג אל ${escapeHtml(s.name)}">${ICONS.phone}</a>
        <a class="icon-btn icon-btn-xs icon-btn-whatsapp" href="https://wa.me/${toWhatsappPhone(s.phone)}" target="_blank" rel="noopener" title="וואטסאפ" aria-label="וואטסאפ אל ${escapeHtml(s.name)}">${ICONS.chat}</a>` : ''}
      ${perms.isAdmin ? `<button type="button" class="icon-btn icon-btn-xs icon-btn-danger" data-action="delete" title="הסרת עובד" aria-label="הסרת ${escapeHtml(s.name)}">${ICONS.trash}</button>` : ''}
    </div>`).join('');
}

document.getElementById('staffList').addEventListener('click', (e) => {
  const delBtn = e.target.closest('[data-action="delete"]');
  if (!delBtn) return;
  const chip = e.target.closest('.staff-chip');
  const id = chip.dataset.id;
  const s = state.staff.find(x => x.id === id);
  askConfirm(`להסיר את ${s ? s.name : 'העובד'} מרשימת הצוות?`, { title: 'הסרת עובד', okLabel: 'הסרה', danger: true }).then(async ok => {
    if (!ok) return;
    const res = await fetch(`/api/staff/${id}`, { method: 'DELETE' }).catch(() => null);
    if (!res || !res.ok) {
      alert('לא ניתן היה להסיר את העובד. עובד שנשלחה לו הזמנה, שהתחבר או שיש לו משמרות לא ניתן להסרה כרגע.');
      return;
    }
    await Promise.all([fetchStaff(), fetchJobs(), fetchReminders()]);
    renderAll();
  });
});

function openInviteModal(url, name, email) {
  document.getElementById('inviteStaffName').textContent = name;
  document.getElementById('inviteLinkInput').value = url;
  document.getElementById('inviteCopyBtn').textContent = 'העתקת קישור';
  document.getElementById('inviteWhatsappBtn').href =
    `https://wa.me/?text=${encodeURIComponent(`היי ${name}, הצטרף/י אליי בניהול העסק דרך הקישור הבא: ${url}`)}`;
  const emailBtn = document.getElementById('inviteEmailBtn');
  if (email) {
    emailBtn.hidden = false;
    emailBtn.href = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent('הזמנה לניהול העסק')}&body=${encodeURIComponent(`היי ${name},\n\nהצטרף/י אליי בניהול העסק דרך הקישור הבא (התחברות עם חשבון Google):\n${url}`)}`;
  } else {
    emailBtn.hidden = true;
  }
  openModal('invite');
}

document.getElementById('inviteCopyBtn').addEventListener('click', async () => {
  const input = document.getElementById('inviteLinkInput');
  try {
    await navigator.clipboard.writeText(input.value);
  } catch (e) {
    input.select();
    document.execCommand('copy');
  }
  document.getElementById('inviteCopyBtn').textContent = 'הקישור הועתק';
});

document.getElementById('staffForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  if (submitBtn.disabled) return;
  submitBtn.disabled = true;
  try {
    const fd = new FormData(e.target);
    const name = fd.get('name').trim();
    const email = fd.get('email').trim();
    const accessRole = fd.get('accessRole');
    const res = await fetch('/api/staff', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, phone: fd.get('phone').trim(), role: fd.get('role').trim() })
    });
    const { staff: newStaff } = await res.json();
    await fetchStaff();
    closeModals();
    renderAll();

    if (newStaff) {
      const inviteRes = await fetch('/api/invites', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: accessRole,
          staffId: newStaff.id,
          canViewMoney: fd.get('canViewMoney') === 'on',
          canEdit: fd.get('canEdit') === 'on'
        })
      });
      if (inviteRes.ok) {
        const { url } = await inviteRes.json();
        openInviteModal(url, name, email);
      }
    }
  } finally {
    submitBtn.disabled = false;
  }
});

// ---------- Expenses & stats ----------
function renderExpenses() {
  const list = document.getElementById('expensesList');
  const empty = document.getElementById('expensesEmpty');
  const { start, end } = getPeriodRange();
  const inRange = state.expenses.filter(x => {
    const d = new Date(x.date + 'T00:00:00');
    return d >= start && d <= end;
  });
  const sorted = [...inRange].sort((a, b) => b.date.localeCompare(a.date));
  empty.innerHTML = state.expenses.length === 0 ? 'עדיין אין הוצאות. <span class="needs-edit">לחצו על "הוספת הוצאה" כדי לרשום אחת.</span>' : 'אין הוצאות בתקופה שנבחרה.';
  empty.classList.toggle('visible', sorted.length === 0);

  list.innerHTML = sorted.map(exp => `
    <div class="expense-row" data-id="${exp.id}">
      <div class="expense-info">
        <span class="expense-desc">${escapeHtml(exp.description)}</span>
        <span class="expense-meta">${formatDay(exp.date)}, ${escapeHtml(exp.category || 'אחר')}</span>
      </div>
      <div class="expense-row-actions">
        ${exp.receiptDataUrl ? `<button type="button" class="icon-btn icon-btn-xs" data-action="view-receipt" title="הצגת קבלה" aria-label="הצגת קבלה">${ICONS.camera}</button>` : ''}
        <span class="expense-amount">${formatCurrency(exp.amount)}</span>
        <button type="button" class="icon-btn icon-btn-xs icon-btn-danger expense-remove" data-action="delete" title="מחיקת הוצאה" aria-label="מחיקת הוצאה">${ICONS.trash}</button>
      </div>
    </div>`).join('');
}

document.getElementById('expensesList').addEventListener('click', (e) => {
  const row = e.target.closest('.expense-row');
  if (!row) return;
  if (e.target.closest('[data-action="view-receipt"]')) {
    const exp = state.expenses.find(x => x.id === row.dataset.id);
    if (exp?.receiptDataUrl) openReceiptView(exp.receiptDataUrl);
    return;
  }
  const btn = e.target.closest('button[data-action="delete"]');
  if (!btn) return;
  askConfirm('למחוק את ההוצאה הזו?', { title: 'מחיקת הוצאה', okLabel: 'מחיקה', danger: true }).then(async ok => {
    if (!ok) return;
    await fetch(`/api/expenses/${row.dataset.id}`, { method: 'DELETE' });
    await fetchExpenses();
    renderAll();
  });
});

document.getElementById('expenseForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const submitBtn = e.target.querySelector('button[type="submit"]');
  if (submitBtn.disabled) return;
  submitBtn.disabled = true;
  try {
    const fd = new FormData(e.target);
    const receiptFile = expenseReceiptDropzone.currentFile();
    const receiptDataUrl = receiptFile ? await readImageAsCompressedDataUrl(receiptFile) : null;
    await fetch('/api/expenses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        description: fd.get('description').trim(),
        amount: Number(fd.get('amount')) || 0,
        date: fd.get('date'),
        category: fd.get('category'),
        receiptDataUrl
      })
    });
    await fetchExpenses();
    closeModals();
    renderAll();
  } finally {
    submitBtn.disabled = false;
  }
});

function startOfWeek(d) {
  const date = new Date(d);
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() - date.getDay()); // Sunday start
  return date;
}

let statsPeriod = 'month';
let customRange = { start: '', end: '' };

const customRangeToggle = document.getElementById('customRangeToggle');
const customRangePop = document.getElementById('customRangePop');
const customRangeActive = document.getElementById('customRangeActive');
const customRangeBadge = document.getElementById('customRangeBadge');

function getPeriodRange() {
  if (statsPeriod === 'custom' && customRange.start && customRange.end) {
    const start = new Date(customRange.start + 'T00:00:00');
    const end = new Date(customRange.end + 'T23:59:59');
    return start <= end ? { start, end } : { start: end, end: start };
  }
  const now = new Date();
  const start = {
    week: startOfWeek(now),
    month: new Date(now.getFullYear(), now.getMonth(), 1),
    year: new Date(now.getFullYear(), 0, 1)
  }[statsPeriod];
  const end = new Date(now);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}

document.getElementById('periodTabs').addEventListener('click', (e) => {
  const btn = e.target.closest('.period-tab');
  if (!btn) return;
  statsPeriod = btn.dataset.period;
  document.querySelectorAll('.period-tab').forEach(t => t.setAttribute('aria-pressed', String(t === btn)));
  customRangeToggle.classList.remove('active');
  customRangeActive.hidden = true;
  renderStats();
  renderExpenses();
});

customRangeToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  customRangePop.hidden = !customRangePop.hidden;
});
document.addEventListener('click', (e) => {
  if (!customRangePop.hidden && !e.target.closest('.custom-range-wrap') && !eventPathHasClass(e, 'date-picker-pop')) {
    customRangePop.hidden = true;
  }
});
document.getElementById('applyRangeBtn').addEventListener('click', () => {
  const startVal = document.getElementById('rangeStartInput').value;
  const endVal = document.getElementById('rangeEndInput').value;
  if (!startVal || !endVal) return;
  customRange = startVal <= endVal ? { start: startVal, end: endVal } : { start: endVal, end: startVal };
  statsPeriod = 'custom';
  document.querySelectorAll('.period-tab').forEach(t => t.setAttribute('aria-pressed', 'false'));
  customRangeToggle.classList.add('active');
  customRangeBadge.textContent = `${formatDate(customRange.start)} - ${formatDate(customRange.end)}`;
  customRangeActive.hidden = false;
  customRangePop.hidden = true;
  renderStats();
  renderExpenses();
});
document.getElementById('clearRangeBtn').addEventListener('click', () => {
  statsPeriod = 'month';
  customRange = { start: '', end: '' };
  customRangeToggle.classList.remove('active');
  customRangeActive.hidden = true;
  document.querySelectorAll('.period-tab').forEach(t => t.setAttribute('aria-pressed', String(t.dataset.period === 'month')));
  renderStats();
  renderExpenses();
});

function renderStats() {
  const { start, end } = getPeriodRange();

  const completed = state.jobs.filter(j => j.status === 'completed');

  const income = completed
    .filter(j => { const d = new Date(j.date + 'T00:00:00'); return d >= start && d <= end; })
    .reduce((sum, j) => sum + (j.price || 0), 0);

  const expense = state.expenses
    .filter(x => { const d = new Date(x.date + 'T00:00:00'); return d >= start && d <= end; })
    .reduce((sum, x) => sum + (x.amount || 0), 0);

  const profit = income - expense;

  countTo(document.getElementById('statIncome'), income, formatCurrency);
  countTo(document.getElementById('statExpense'), expense, formatCurrency);
  countTo(document.getElementById('statProfit'), profit, formatCurrency);
  document.getElementById('statProfitCard').classList.toggle('negative', profit < 0);
}

// ---------- Quotes ----------
function quoteTotal(q) {
  return (q.lines || []).reduce((sum, l) => sum + (l.price || 0) * (l.qty || 1), 0);
}

function renumberQuoteLines() {
  document.querySelectorAll('#quoteLines .quote-line-row').forEach((row, i) => {
    row.querySelector('.quote-line-index').textContent = i + 1;
  });
}

function addQuoteLineRow(text = '', qty = 1, price = '') {
  const wrap = document.getElementById('quoteLines');
  const row = document.createElement('div');
  row.className = 'quote-line-row';
  row.innerHTML = `
    <span class="quote-line-index"></span>
    <input type="text" class="quote-line-text" placeholder="לדוגמה: צביעת קירות וגמר" value="${escapeHtml(text)}">
    <input type="number" class="quote-line-qty" placeholder="1" min="1" step="1" value="${qty || 1}">
    <input type="number" class="quote-line-price" placeholder="0" min="0" step="1" value="${price}">
    <button type="button" class="quote-line-remove" title="הסרת שורה" aria-label="הסרת שורה">✕</button>`;
  wrap.appendChild(row);
  renumberQuoteLines();
  updateQuoteTotal();
}

document.getElementById('addQuoteLine').addEventListener('click', () => addQuoteLineRow());

document.getElementById('quoteLines').addEventListener('input', updateQuoteTotal);
document.getElementById('quoteLines').addEventListener('click', (e) => {
  if (!e.target.classList.contains('quote-line-remove')) return;
  const rows = document.querySelectorAll('#quoteLines .quote-line-row');
  if (rows.length > 1) e.target.closest('.quote-line-row').remove();
  renumberQuoteLines();
  updateQuoteTotal();
});

function getQuoteLinesFromForm() {
  return [...document.querySelectorAll('#quoteLines .quote-line-row')]
    .map(row => ({
      text: row.querySelector('.quote-line-text').value.trim(),
      qty: Number(row.querySelector('.quote-line-qty').value) || 1,
      price: Number(row.querySelector('.quote-line-price').value) || 0
    }))
    .filter(l => l.text || l.price);
}

function updateQuoteTotal() {
  const total = getQuoteLinesFromForm().reduce((sum, l) => sum + l.price * l.qty, 0);
  document.getElementById('quoteTotalDisplay').textContent = formatCurrency(total);
}

function buildQuoteFromForm() {
  const fd = new FormData(document.getElementById('quoteForm'));
  return {
    title: fd.get('title').trim() || 'הצעת מחיר',
    description: fd.get('description').trim(),
    contactName: fd.get('contactName').trim(),
    contactPhone: fd.get('contactPhone').trim(),
    location: fd.get('location').trim(),
    validUntil: fd.get('validUntil') || '',
    createdAt: todayISO(),
    lines: getQuoteLinesFromForm()
  };
}

function openAddQuoteModal() {
  const form = document.getElementById('quoteForm');
  form.reset();
  document.getElementById('quoteIdField').value = '';
  document.getElementById('quoteModalTitle').textContent = 'הצעת מחיר חדשה';
  document.getElementById('quoteLines').innerHTML = '';
  addQuoteLineRow();
  form.validUntil.value = todayISO(14);
  form.jobDate.value = todayISO(7);
  openModal('quote');
}

function openEditQuote(id) {
  const q = state.quotes.find(x => x.id === id);
  if (!q) return;
  const form = document.getElementById('quoteForm');
  form.reset();
  document.getElementById('quoteIdField').value = q.id;
  document.getElementById('quoteModalTitle').textContent = 'עריכת הצעת מחיר';
  form.title.value = q.title;
  form.description.value = q.description || '';
  form.contactName.value = q.contactName;
  form.contactPhone.value = q.contactPhone;
  form.location.value = q.location;
  form.validUntil.value = q.validUntil || '';
  form.jobDate.value = q.jobDate || '';
  document.getElementById('quoteLines').innerHTML = '';
  (q.lines && q.lines.length ? q.lines : [{ text: '', qty: 1, price: '' }]).forEach(l => addQuoteLineRow(l.text, l.qty, l.price));
  openModal('quote');
}

document.getElementById('quoteForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const lines = getQuoteLinesFromForm();
  if (lines.length === 0) {
    alert('יש להוסיף לפחות שורה אחת עם תיאור ומחיר');
    return;
  }
  const submitBtn = e.target.querySelector('button[type="submit"]');
  if (submitBtn.disabled) return;
  submitBtn.disabled = true;
  try {
    const fd = new FormData(e.target);
    const id = document.getElementById('quoteIdField').value;
    const data = {
      title: fd.get('title').trim(),
      description: fd.get('description').trim(),
      contactName: fd.get('contactName').trim(),
      contactPhone: fd.get('contactPhone').trim(),
      location: fd.get('location').trim(),
      validUntil: fd.get('validUntil') || '',
      jobDate: fd.get('jobDate') || '',
      lines
    };
    if (id) {
      const res = await fetch(`/api/quotes/${id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(errorText(err, 'לא ניתן היה לשמור את הצעת המחיר. נסו שוב.'));
        return;
      }
    } else {
      const res = await fetch('/api/quotes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(errorText(err, 'לא ניתן היה ליצור את הצעת המחיר. נסו שוב.'));
        return;
      }
    }
    await fetchQuotes();
    closeModals();
    renderAll();
  } finally {
    submitBtn.disabled = false;
  }
});

// The first entry in the new project's log: that the quote was approved, with the quote itself.
async function saveQuoteToProject(q, jobId) {
  const pdf = await renderQuoteToPdfBlob(q);
  await postJobUpdate(jobId, {
    body: `הצעת המחיר אושרה: ${q.title}${q.description ? `\n\n${q.description}` : ''}`.slice(0, 4000),
    fileName: `הצעת מחיר - ${q.contactName || q.title}.pdf`,
    fileDataUrl: await readFileAsDataUrl(pdf),
    hasPrices: true // hidden from members who can't see money
  });
}

function approveQuote(id) {
  const q = state.quotes.find(x => x.id === id);
  if (!q) return;
  askConfirm(`ייווצר פרויקט חדש מההצעה "${q.title}", וההצעה תישמר בקבצים שלו.`, { title: 'אישור הצעת מחיר', okLabel: 'אישור ויצירת פרויקט' }).then(async ok => {
    if (!ok) return;
    const jobRes = await fetch('/api/jobs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: q.title,
        description: q.description || '',
        location: q.location,
        contactName: q.contactName,
        contactPhone: q.contactPhone,
        // Jobs need a real date; an older quote may hold none or an invalid one.
        date: isIsoDate(q.jobDate) ? q.jobDate : todayISO(7),
        time: '',
        price: quoteTotal(q),
        staffIds: []
      })
    });
    const data = await jobRes.json().catch(() => ({}));
    if (!jobRes.ok || !data.job) {
      // Keep the quote: it's only deleted once its job exists.
      alert(errorText(data, `לא ניתן היה ליצור ${t('פרויקט')} מהצעת המחיר. נסו שוב.`));
      return;
    }
    const newJob = data.job;
    await patchRemindersMatching(r => r.quoteId === id, { quoteId: null, jobId: newJob.id });
    try {
      await saveQuoteToProject(q, newJob.id);
      await fetch(`/api/quotes/${id}`, { method: 'DELETE' });
    } catch (err) {
      console.error('Could not save the quote to its project:', err);
      alert('הפרויקט נוצר, אבל לא ניתן היה לשמור בו את הצעת המחיר. ההצעה נשארה ברשימת הצעות המחיר.');
    }
    await Promise.all([fetchJobs(), fetchQuotes()]);
    renderAll();
    paintBurst();
  });
}

let expandedQuoteId = null;

function renderQuotes() {
  const list = document.getElementById('quotesList');
  const empty = document.getElementById('quotesEmpty');
  const quotes = [...state.quotes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  document.getElementById('quotesCount').textContent = quotes.length;
  empty.classList.toggle('visible', quotes.length === 0);

  list.innerHTML = quotes.map(renderQuoteCard).join('');
}

function renderQuoteCard(q) {
  const expanded = expandedQuoteId === q.id;
  const reminders = state.reminders.filter(r => r.quoteId === q.id);
  const phone = normalizePhone(q.contactPhone);
  return `
    <article class="job-card quote-card ${expanded ? 'expanded' : ''}" data-id="${q.id}">
      <div class="job-card-top">
        <span class="job-card-title">${escapeHtml(q.title)}</span>
        <span class="job-card-price">${formatCurrency(quoteTotal(q))}</span>
      </div>
      <p class="job-card-date">נוצרה ${formatDay(q.createdAt)}${isIsoDate(q.validUntil) ? `, בתוקף עד ${formatDay(q.validUntil)}` : ''}</p>
      ${q.description ? `<p class="job-card-desc">${escapeHtml(q.description)}</p>` : ''}
      <div class="job-card-meta">${metaItem('לקוח', q.contactName)}${metaItem('כתובת', q.location)}</div>
      <div class="quote-card-main" data-stop>
        <button type="button" class="btn btn-primary btn-sm" data-action="approve" title="ההצעה תהפוך לפרויקט ותישמר בקבצים שלו">אישור ויצירת פרויקט</button>
        <button type="button" class="link-btn" data-action="toggle-expand" aria-expanded="${expanded}">תזכורות (${reminders.length})</button>
      </div>
      ${expanded ? `
      <div class="quote-reminders" data-stop>
        <div class="reminder-list">${renderReminderRows(reminders)}</div>
        <button type="button" class="reminder-add-btn" data-action="open-add-reminder">הוספת תזכורת</button>
      </div>` : ''}
      <div class="job-card-actions" data-stop>
        ${phone ? cardAction('phone', 'חיוג', { href: `tel:${phone}` }) : ''}
        ${cardAction('pdf', 'PDF', { action: 'pdf', title: 'הורדת PDF' })}
        ${cardAction('share', 'שיתוף', { action: 'share' })}
        ${cardAction('edit', 'עריכה', { action: 'edit' })}
        ${cardAction('trash', 'מחיקה', { action: 'delete', tone: 'bad' })}
      </div>
    </article>`;
}

document.getElementById('quotesPage').addEventListener('click', (e) => {
  const card = e.target.closest('.quote-card');
  if (!card) return;
  const id = card.dataset.id;
  const q = state.quotes.find(x => x.id === id);
  if (!q) return;

  const addReminderBtn = e.target.closest('[data-action="open-add-reminder"]');
  if (addReminderBtn) {
    openAddReminder('quote', id);
    return;
  }

  const removeReminderBtn = e.target.closest('[data-action="remove-reminder"]');
  if (removeReminderBtn) {
    (async () => {
      await fetch(`/api/reminders/${removeReminderBtn.dataset.reminderId}`, { method: 'DELETE' });
      await fetchReminders();
      renderQuotes();
      renderHomeReminders();
    })();
    return;
  }

  const actionBtn = e.target.closest('[data-action="edit"], [data-action="delete"], [data-action="approve"], [data-action="pdf"], [data-action="share"]');
  if (actionBtn) {
    const action = actionBtn.dataset.action;
    if (action === 'edit') {
      openEditQuote(id);
    } else if (action === 'delete') {
      askConfirm(`למחוק את הצעת המחיר "${q.title}"? לא ניתן לשחזר לאחר המחיקה.`, { title: 'מחיקת הצעת מחיר', okLabel: 'מחיקה', danger: true }).then(async ok => {
        if (!ok) return;
        await fetch(`/api/quotes/${id}`, { method: 'DELETE' });
        await Promise.all([fetchQuotes(), fetchReminders()]);
        renderAll();
      });
    } else if (action === 'approve') {
      approveQuote(id);
    } else if (action === 'pdf') {
      downloadQuotePdf(q);
    } else if (action === 'share') {
      shareQuotePdf(q);
    }
    return;
  }

  if (!e.target.closest('[data-action="toggle-expand"]')) return;
  expandedQuoteId = expandedQuoteId === id ? null : id;
  renderQuotes();
});

document.getElementById('quotePdfBtn').addEventListener('click', () => downloadQuotePdf(buildQuoteFromForm()));
document.getElementById('quoteShareBtn').addEventListener('click', () => shareQuotePdf(buildQuoteFromForm()));

// ---------- Quote document rendering (PDF / share) ----------
function buildQuoteDocHtml(q) {
  const lines = q.lines && q.lines.length ? q.lines : [{ text: 'אין פריטים', qty: 1, price: 0 }];
  const total = quoteTotal(q);
  const businessName = currentBusiness?.name || 'העסק שלי';
  const businessLogo = currentBusiness?.logo_data_url || 'assets/default-logo.png';
  const businessContact = [currentBusiness?.phone, currentBusiness?.address].filter(Boolean).map(escapeHtml).join(' • ');
  return `
    <div class="quote-doc">
      <div class="quote-doc-head">
        <img src="${escapeHtml(businessLogo)}" class="quote-doc-logo">
        <div class="quote-doc-head-text">
          <h1>הצעת מחיר</h1>
          <p>תאריך: ${formatDate(q.createdAt || todayISO())}${q.validUntil ? ' • בתוקף עד ' + formatDate(q.validUntil) : ''}</p>
        </div>
      </div>
      <div class="quote-doc-parties">
        <div><strong>מאת:</strong> ${escapeHtml(businessName)}${businessContact ? ' • ' + businessContact : ''}</div>
        <div><strong>עבור:</strong> ${escapeHtml(q.contactName || '')}${q.contactPhone ? ' • ' + escapeHtml(q.contactPhone) : ''}${q.location ? ' • ' + escapeHtml(q.location) : ''}</div>
      </div>
      <h2 class="quote-doc-title">${escapeHtml(q.title || '')}</h2>
      ${q.description ? `<p class="quote-doc-desc">${escapeHtml(q.description)}</p>` : ''}
      <table class="quote-doc-table">
        <thead><tr><th>תיאור</th><th>כמות</th><th>מחיר יחידה</th><th>סה"כ</th></tr></thead>
        <tbody>${lines.map(l => `<tr><td>${escapeHtml(l.text)}</td><td>${l.qty || 1}</td><td>${formatCurrency(l.price)}</td><td>${formatCurrency((l.price || 0) * (l.qty || 1))}</td></tr>`).join('')}</tbody>
        <tfoot><tr><td colspan="3">סה"כ לתשלום</td><td>${formatCurrency(total)}</td></tr></tfoot>
      </table>
      <p class="quote-doc-note">המחירים כוללים מע"מ. ההצעה כפופה לתיאום מועד ביצוע מול הלקוח.</p>
      <div class="quote-doc-footer">${escapeHtml(businessName)}</div>
    </div>`;
}

// Hebrew text needs to be rendered by the browser (jsPDF's built-in fonts are Latin-only),
// so every exported PDF in this app renders an off-screen HTML element to a canvas via
// html2canvas first, then paginates that single tall image across as many A4 pages as needed.
async function renderElementToPdfBlob(target) {
  const canvas = await html2canvas(target, { scale: 2, backgroundColor: '#ffffff' });

  const { jsPDF } = window.jspdf;
  const pdf = new jsPDF({ unit: 'mm', format: 'a4' });
  const pageWidth = pdf.internal.pageSize.getWidth();
  const pageHeight = pdf.internal.pageSize.getHeight();
  const imgWidth = pageWidth;
  const imgHeight = (canvas.height * imgWidth) / canvas.width;
  const imgData = canvas.toDataURL('image/jpeg', 0.95);

  let heightLeft = imgHeight;
  let position = 0;
  pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
  heightLeft -= pageHeight;
  while (heightLeft > 0) {
    position -= pageHeight;
    pdf.addPage();
    pdf.addImage(imgData, 'JPEG', 0, position, imgWidth, imgHeight);
    heightLeft -= pageHeight;
  }

  return pdf.output('blob');
}

async function renderQuoteToPdfBlob(q) {
  const wrapper = document.createElement('div');
  wrapper.className = 'quote-doc-wrapper';
  wrapper.innerHTML = buildQuoteDocHtml(q);
  document.body.appendChild(wrapper);
  const blob = await renderElementToPdfBlob(wrapper.querySelector('.quote-doc'));
  document.body.removeChild(wrapper);
  return blob;
}

function buildReceiptsDocHtml(expenses) {
  const total = expenses.reduce((sum, x) => sum + x.amount, 0);
  const dates = expenses.map(x => x.date).sort();
  const rangeLabel = dates.length ? `${formatDate(dates[0])} – ${formatDate(dates[dates.length - 1])}` : '';
  return `
    <div class="receipts-doc">
      <div class="receipts-doc-head">
        <h1>קבלות — ${escapeHtml(currentBusiness?.name || 'העסק שלי')}</h1>
        <p>${rangeLabel} • ${expenses.length} קבלות • סה"כ ${formatCurrency(total)}</p>
      </div>
      ${expenses.map(exp => `
        <div class="receipts-doc-item">
          <img src="${escapeHtml(exp.receiptDataUrl)}" alt="">
          <div class="receipts-doc-caption">
            <strong>${escapeHtml(exp.description)}</strong>
            <span>${formatDate(exp.date)} • ${escapeHtml(exp.category || 'אחר')} • ${formatCurrency(exp.amount)}</span>
          </div>
        </div>`).join('')}
    </div>`;
}

async function downloadReceiptsPdf(expenses) {
  const wrapper = document.createElement('div');
  wrapper.className = 'quote-doc-wrapper';
  wrapper.innerHTML = buildReceiptsDocHtml(expenses);
  document.body.appendChild(wrapper);
  const blob = await renderElementToPdfBlob(wrapper.querySelector('.receipts-doc'));
  document.body.removeChild(wrapper);

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'קבלות.pdf';
  a.click();
  URL.revokeObjectURL(url);
}

async function downloadQuotePdf(q) {
  try {
    const blob = await renderQuoteToPdfBlob(q);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `הצעת-מחיר-${q.contactName || 'ללא-שם-לקוח'}.pdf`;
    a.click();
    URL.revokeObjectURL(url);
  } catch (err) {
    alert('לא ניתן היה ליצור PDF. נסו שוב.');
  }
}

async function shareQuotePdf(q) {
  try {
    const blob = await renderQuoteToPdfBlob(q);
    const file = new File([blob], `הצעת מחיר - ${q.contactName || 'ללא שם לקוח'}.pdf`, { type: 'application/pdf' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], title: 'הצעת מחיר', text: `הצעת מחיר מ${currentBusiness?.name || 'העסק שלי'} — ${q.title}` });
    } else {
      downloadQuotePdf(q);
    }
  } catch (err) {
    if (err?.name !== 'AbortError') alert('לא ניתן היה לשתף את ההצעה. הקובץ הורד במקום.');
  }
}

// ---------- Date picker popover (shows which days already have a job) ----------
const datePickerPop = document.createElement('div');
datePickerPop.className = 'date-picker-pop';
datePickerPop.hidden = true;
datePickerPop.innerHTML = `
  <div class="calendar-nav">
    <button type="button" class="icon-btn" data-dp-prev aria-label="החודש הקודם">‹</button>
    <span class="calendar-label" data-dp-label></span>
    <button type="button" class="icon-btn" data-dp-next aria-label="החודש הבא">›</button>
  </div>
  <div class="calendar-weekdays"><span>א</span><span>ב</span><span>ג</span><span>ד</span><span>ה</span><span>ו</span><span>ש</span></div>
  <div class="calendar-grid" data-dp-grid></div>
  <p class="date-picker-hint" id="datePickerHint"></p>
  <button type="button" class="link-btn" data-dp-clear>ניקוי התאריך</button>`;
document.body.appendChild(datePickerPop);

let dpCursor = new Date();
let dpInput = null;

function getExcludeJobIdForInput(input) {
  if (input.closest('#jobForm')) return document.getElementById('jobIdField').value || null;
  return null;
}

function dpRender() {
  const grid = datePickerPop.querySelector('[data-dp-grid]');
  datePickerPop.querySelector('[data-dp-label]').textContent = monthFmt.format(dpCursor);

  const year = dpCursor.getFullYear();
  const month = dpCursor.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const confirmBusy = dpInput && dpInput.hasAttribute('data-confirm-busy');
  const excludeId = confirmBusy ? getExcludeJobIdForInput(dpInput) : null;
  const jobDates = new Set(state.jobs.filter(j => j.id !== excludeId).map(j => j.date));
  const today = todayISO();
  const selected = dpInput ? dpInput.value : '';

  let cells = '';
  for (let i = 0; i < firstWeekday; i++) cells += `<button class="cal-day" disabled></button>`;
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const classes = ['cal-day'];
    if (iso === today) classes.push('today');
    if (iso === selected) classes.push('selected');
    const hasJob = jobDates.has(iso);
    if (hasJob && confirmBusy) classes.push('busy');
    cells += `<button type="button" class="${classes.join(' ')}" data-date="${iso}">${day}${hasJob ? '<span class="dot"></span>' : ''}</button>`;
  }
  grid.innerHTML = cells;
}

function positionDatePicker(input) {
  const r = input.getBoundingClientRect();
  const popWidth = datePickerPop.offsetWidth;
  const popHeight = datePickerPop.offsetHeight;
  let left = r.left;
  if (left + popWidth > window.innerWidth - 10) left = window.innerWidth - popWidth - 10;
  if (left < 10) left = 10;
  let top = r.bottom + 6;
  if (top + popHeight > window.innerHeight) top = Math.max(10, r.top - popHeight - 6);
  datePickerPop.style.left = `${left}px`;
  datePickerPop.style.top = `${top}px`;
}

const datePickerHintEl = datePickerPop.querySelector('.date-picker-hint');

function openDatePicker(input, { hint, cursorDate } = {}) {
  dpInput = input;
  dpCursor = input.value ? new Date(input.value + 'T00:00:00') : new Date(cursorDate || new Date());
  dpCursor.setDate(1);
  dpRender();
  datePickerHintEl.textContent = hint || `סימון כתום: כבר יש ${t('פרויקט')} בתאריך הזה`;
  datePickerPop.querySelector('[data-dp-clear]').hidden = input.required || !input.value;
  datePickerPop.hidden = false; // before positioning: a hidden element has no size
  positionDatePicker(input);
}
function closeDatePicker() {
  datePickerPop.hidden = true;
  dpInput = null;
}

datePickerPop.addEventListener('click', (e) => {
  if (e.target.closest('[data-dp-clear]')) {
    dpInput.value = '';
    dpInput.dispatchEvent(new Event('change', { bubbles: true }));
    closeDatePicker();
    return;
  }
  if (e.target.closest('[data-dp-prev]')) { dpCursor.setMonth(dpCursor.getMonth() - 1); dpRender(); return; }
  if (e.target.closest('[data-dp-next]')) { dpCursor.setMonth(dpCursor.getMonth() + 1); dpRender(); return; }
  const dayBtn = e.target.closest('.cal-day[data-date]');
  if (!dayBtn || !dpInput) return;

  const picked = dayBtn.dataset.date;
  const input = dpInput;

  const commitPick = () => {
    const isRangeStart = input.id === 'rangeStartInput';
    input.value = picked;
    input.dispatchEvent(new Event('change', { bubbles: true }));
    if (isRangeStart) {
      openDatePicker(document.getElementById('rangeEndInput'), {
        hint: 'עכשיו בחרו את תאריך הסיום',
        cursorDate: picked + 'T00:00:00'
      });
    } else {
      closeDatePicker();
    }
  };

  const confirmBusy = input.hasAttribute('data-confirm-busy');
  const excludeId = confirmBusy ? getExcludeJobIdForInput(input) : null;
  const busyJobs = confirmBusy ? state.jobs.filter(j => j.date === picked && j.id !== excludeId) : [];

  if (busyJobs.length > 0) {
    const names = busyJobs.map(j => `"${j.title}"${j.time ? ' בשעה ' + j.time : ''}`).join(', ');
    askConfirm(`ב-${formatDate(picked)} כבר קיים ${t('פרויקט')} מתוכנן: ${names}. להוסיף ${t('פרויקט')} נוסף באותו תאריך?`, { title: 'תאריך תפוס', okLabel: `הוספת ${t('פרויקט')} נוסף` }).then(ok => {
      if (ok) commitPick();
    });
  } else {
    commitPick();
  }
});
const inputValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value');

// Every date in the app is picked here. The input keeps the ISO date, which is what forms send;
// people see it written the usual way in a label over it.
function setupDateField(input) {
  const shown = document.createElement('span');
  shown.className = 'date-field-text';
  shown.setAttribute('aria-hidden', 'true');
  input.after(shown);
  const show = () => {
    const iso = inputValue.get.call(input);
    shown.textContent = iso ? formatDate(iso) : '';
    input.classList.toggle('has-date', !!iso);
  };
  Object.defineProperty(input, 'value', {
    configurable: true,
    get: () => inputValue.get.call(input),
    set: (iso) => { inputValue.set.call(input, isIsoDate(iso) ? iso : ''); show(); }
  });
  if (input.form) input.form.addEventListener('reset', () => setTimeout(show, 0));
  // Without this, a tap would open it twice (focus, then click), and the first time could put
  // the popup under the finger.
  input.addEventListener('mousedown', (e) => e.preventDefault());
  input.addEventListener('click', (e) => {
    e.stopPropagation();
    openDatePicker(input);
  });
  input.addEventListener('focus', () => { openDatePicker(input); setTimeout(() => input.blur(), 0); });
  input.addEventListener('keydown', (e) => e.preventDefault());
  input.addEventListener('paste', (e) => e.preventDefault());
}
document.querySelectorAll('.date-field').forEach(setupDateField);
document.addEventListener('click', (e) => {
  if (!datePickerPop.hidden && !eventPathHasClass(e, 'date-picker-pop') && !e.target.classList.contains('date-field')) {
    closeDatePicker();
  }
});
document.addEventListener('scroll', (e) => {
  if (datePickerPop.hidden || !dpInput || datePickerPop.contains(e.target)) return;
  // Follow the field, and close only once it's scrolled away.
  const { top, bottom } = dpInput.getBoundingClientRect();
  if (bottom < 0 || top > window.innerHeight) closeDatePicker(); else positionDatePicker(dpInput);
}, true);
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeDatePicker(); });
window.addEventListener('resize', () => { if (!datePickerPop.hidden && dpInput) positionDatePicker(dpInput); });

// ---------- Calendar / schedule ----------
let calCursor = new Date();
calCursor.setDate(1);
let calSelectedDate = todayISO();

function renderCalendar() {
  const grid = document.getElementById('calendarGrid');
  document.getElementById('calLabel').textContent = monthFmt.format(calCursor);

  const year = calCursor.getFullYear();
  const month = calCursor.getMonth();
  const firstWeekday = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();

  const jobDates = new Set(state.jobs.map(j => j.date));
  const today = todayISO();

  let cells = '';
  for (let i = 0; i < firstWeekday; i++) {
    cells += `<button class="cal-day" disabled></button>`;
  }
  for (let day = 1; day <= daysInMonth; day++) {
    const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const classes = ['cal-day'];
    if (iso === today) classes.push('today');
    if (iso === calSelectedDate) classes.push('selected');
    cells += `<button class="${classes.join(' ')}" data-date="${iso}" type="button">${day}${jobDates.has(iso) ? '<span class="dot"></span>' : ''}</button>`;
  }
  grid.innerHTML = cells;
  renderAgenda();
}

function renderAgenda() {
  const title = document.getElementById('agendaTitle');
  const list = document.getElementById('agendaList');
  const jobsOnDay = state.jobs
    .filter(j => j.date === calSelectedDate)
    .sort((a, b) => (a.time || '').localeCompare(b.time || ''));

  title.textContent = `${t('פרויקטים')}: ${formatDay(calSelectedDate)}`;

  if (jobsOnDay.length === 0) {
    list.innerHTML = `<p class="empty-hint">אין ${t('פרויקטים')} ביום הזה.</p>`;
    return;
  }
  list.innerHTML = jobsOnDay.map(job => `
    <button type="button" class="agenda-item" data-open-job="${job.id}">
      <strong>${escapeHtml(job.title)}</strong>
      <span>${[job.time, job.location, job.contactName].filter(Boolean).map(escapeHtml).join(', ')}</span>
    </button>`).join('');
}

document.getElementById('calendarGrid').addEventListener('click', (e) => {
  const btn = e.target.closest('.cal-day[data-date]');
  if (!btn) return;
  calSelectedDate = btn.dataset.date;
  renderCalendar();
});

document.getElementById('calPrev').addEventListener('click', () => {
  calCursor.setMonth(calCursor.getMonth() - 1);
  renderCalendar();
});
document.getElementById('calNext').addEventListener('click', () => {
  calCursor.setMonth(calCursor.getMonth() + 1);
  renderCalendar();
});

// ---------- Hours (worker / restricted-manager clock in/out) ----------
function shiftDurationMs(shift, now = new Date()) {
  const start = new Date(shift.clockIn);
  const end = shift.clockOut ? new Date(shift.clockOut) : now;
  return Math.max(0, end - start);
}
function formatHours(ms) {
  return (ms / 3600000).toFixed(1);
}
const shiftDateTimeFmt = new Intl.DateTimeFormat('he-IL', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
function formatShiftTime(iso) { return shiftDateTimeFmt.format(new Date(iso)); }

function myOpenShift() {
  return state.shifts.find(s => !s.clockOut && s.staffId === perms.staffId);
}

function renderHoursPage() {
  const mine = state.shifts.filter(s => s.staffId === perms.staffId).sort((a, b) => b.clockIn.localeCompare(a.clockIn));
  const open = myOpenShift();
  const toggleBtn = document.getElementById('clockToggleBtn');
  toggleBtn.textContent = open ? 'סיום משמרת' : 'התחלת משמרת';
  toggleBtn.classList.toggle('btn-danger-ghost', !!open);
  toggleBtn.classList.toggle('btn-primary', !open);

  document.getElementById('shiftsEmpty').classList.toggle('visible', mine.length === 0);
  document.getElementById('shiftsList').innerHTML = mine.map(s => `
    <div class="shift-row ${!s.clockOut ? 'open' : ''}">
      <div class="shift-row-body">
        <span class="shift-row-name">${formatShiftTime(s.clockIn)} ${s.clockOut ? '– ' + formatShiftTime(s.clockOut) : '(פעיל)'}</span>
      </div>
      <span class="shift-row-duration">${formatHours(shiftDurationMs(s))} שעות</span>
    </div>`).join('');

  const totalMs = mine.reduce((sum, s) => sum + shiftDurationMs(s), 0);
  document.getElementById('hoursSummaryTotal').textContent = formatHours(totalMs);
}

document.getElementById('clockToggleBtn').addEventListener('click', async () => {
  const btn = document.getElementById('clockToggleBtn');
  btn.disabled = true;
  try {
    const open = myOpenShift();
    if (open) {
      await fetch(`/api/shifts/${open.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clockOut: true })
      });
    } else {
      const res = await fetch('/api/shifts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(errorText(err, 'לא ניתן היה להתחיל משמרת.'));
        return;
      }
    }
    await fetchShifts();
    renderHoursPage();
  } finally {
    btn.disabled = false;
  }
});

// ---------- Shift management (staff page, owner/partner/manager) ----------
function shiftsManageSelectedStaffId() {
  return document.getElementById('shiftsManageStaffSelect').value;
}

function renderShiftsManage() {
  const select = document.getElementById('shiftsManageStaffSelect');
  const prev = select.value;
  select.innerHTML = state.staff.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
  if (prev && state.staff.some(s => s.id === prev)) select.value = prev;

  const staffId = select.value;
  const mine = state.shifts.filter(s => s.staffId === staffId).sort((a, b) => b.clockIn.localeCompare(a.clockIn));
  document.getElementById('shiftsManageEmpty').classList.toggle('visible', mine.length === 0);
  document.getElementById('shiftsManageList').innerHTML = mine.map(s => `
    <div class="shift-row ${!s.clockOut ? 'open' : ''}" data-id="${s.id}">
      <div class="shift-row-body">
        <span class="shift-row-name">${formatShiftTime(s.clockIn)} ${s.clockOut ? '– ' + formatShiftTime(s.clockOut) : '(פעיל)'}</span>
      </div>
      <span class="shift-row-duration">${formatHours(shiftDurationMs(s))} שעות</span>
      <div class="shift-row-actions">
        <button type="button" class="icon-btn icon-btn-danger icon-btn-xs" data-action="delete-shift" data-id="${s.id}" title="מחיקת משמרת" aria-label="מחיקת משמרת">${ICONS.trash}</button>
      </div>
    </div>`).join('');

  const totalMs = mine.reduce((sum, s) => sum + shiftDurationMs(s), 0);
  document.getElementById('shiftsManageTotal').textContent = formatHours(totalMs);
}

function openShiftsManageModal() {
  renderShiftsManage();
  openModal('shiftsManage');
}
document.getElementById('openShiftsManageBtn').addEventListener('click', openShiftsManageModal);
document.getElementById('shiftsManageStaffSelect').addEventListener('change', renderShiftsManage);

document.getElementById('shiftAddForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const staffId = shiftsManageSelectedStaffId();
  if (!staffId) return;
  const clockIn = document.getElementById('shiftAddClockIn').value;
  const clockOut = document.getElementById('shiftAddClockOut').value;
  if (!clockIn) return;
  await fetch('/api/shifts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ staffId, clockIn: new Date(clockIn).toISOString(), clockOut: clockOut ? new Date(clockOut).toISOString() : null })
  });
  e.target.reset();
  await fetchShifts();
  renderShiftsManage();
  renderHoursPage();
});

document.getElementById('shiftsManageList').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action="delete-shift"]');
  if (!btn) return;
  const ok = await askConfirm('למחוק את המשמרת?', { title: 'מחיקת משמרת', okLabel: 'מחיקה', danger: true });
  if (!ok) return;
  await fetch(`/api/shifts/${btn.dataset.id}`, { method: 'DELETE' });
  await fetchShifts();
  renderShiftsManage();
  renderHoursPage();
});

// ---------- Ticketing (event production) ----------
const GENDER_LABELS = { female: 'אישה', male: 'גבר' };
let ticketsJobId = null;
let ticketsData = { categories: [], orders: [] };

function eventJobsForTickets() {
  return state.jobs.filter(j => j.status !== 'completed');
}

function updateTicketsEventPickerMeta() {
  const job = state.jobs.find(j => j.id === ticketsJobId);
  const meta = document.getElementById('ticketsEventPickerMeta');
  meta.textContent = job ? `${formatDay(job.date)}${job.location ? `, ${job.location}` : ''}` : '';
}

function populateTicketsEventSelect() {
  const select = document.getElementById('ticketsEventSelect');
  const jobs = eventJobsForTickets();
  const keep = jobs.some(j => j.id === ticketsJobId) ? ticketsJobId : (jobs[0]?.id || null);
  select.innerHTML = jobs.map(j => `<option value="${j.id}" ${j.id === keep ? 'selected' : ''}>${escapeHtml(j.title)}</option>`).join('')
    || '<option value="">אין אירועים עדיין</option>';
  ticketsJobId = keep;
  updateTicketsEventPickerMeta();
}

async function loadTicketsPage() {
  populateTicketsEventSelect();
  if (!ticketsJobId) {
    ticketsData = { categories: [], orders: [] };
    renderTicketsLists();
    return;
  }
  const [catRes, ordRes, sumRes] = await Promise.all([
    fetch(`/api/ticket-categories?jobId=${ticketsJobId}`),
    fetch(`/api/ticket-orders?jobId=${ticketsJobId}`),
    fetch(`/api/ticket-summary?jobId=${ticketsJobId}`)
  ]);
  const [cat, ord, sum] = await Promise.all([catRes.json(), ordRes.json(), sumRes.json()]);
  ticketsData = { categories: cat.categories || [], orders: ord.orders || [] };
  renderTicketsLists();
  if (sum.summary) renderTicketsStats(sum.summary);
}

async function refreshTicketsPage() {
  if (ticketsJobId) await loadTicketsPage();
}

document.getElementById('ticketsEventSelect').addEventListener('change', (e) => {
  ticketsJobId = e.target.value || null;
  updateTicketsEventPickerMeta();
  loadTicketsPage();
});
document.querySelector('.event-picker').addEventListener('click', (e) => {
  if (e.target.closest('select')) return;
  const select = document.getElementById('ticketsEventSelect');
  if (typeof select.showPicker === 'function') select.showPicker();
  else select.focus();
});

let ticketsLatestSummary = null;
let ticketsExtendedOpen = true;

function renderTicketsStats(summary) {
  ticketsLatestSummary = summary;
  document.getElementById('ticketsStatSold').textContent = summary.ticketsSold;
  document.getElementById('ticketsStatTotal').textContent = formatCurrency(summary.grossRevenue);
  document.getElementById('ticketsStatPending').textContent = summary.pendingCount;
  const g = summary.genderCounts || { male: 0, female: 0, other: 0 };
  const total = g.male + g.female + g.other;
  const femalePct = total ? Math.round((g.female / total) * 100) : 0;
  const malePct = total ? Math.round((g.male / total) * 100) : 0;
  document.getElementById('ticketsStatGender').innerHTML = total
    ? `<span class="gender-badge gender-badge-female" title="נשים">${ICONS.genderFemale}${femalePct}%</span>
       <span class="gender-badge gender-badge-male" title="גברים">${ICONS.genderMale}${malePct}%</span>`
    : '—';
  renderTicketsExtendedStats();
}

function renderTicketsExtendedStats() {
  const box = document.getElementById('ticketExtendedStats');
  box.hidden = false;
  const summary = ticketsLatestSummary;
  if (!ticketsExtendedOpen || !summary) return;
  document.getElementById('ticketsStatAvgAge').textContent = summary.averageAge ? Math.round(summary.averageAge) : '—';
  const averageTicketPrice = summary.ticketsSold > 0 ? summary.grossRevenue / summary.ticketsSold : null;
  document.getElementById('ticketsStatAvgPrice').textContent = averageTicketPrice == null ? '—' : formatCurrency(averageTicketPrice);
  const breakdown = (summary.staffBreakdown || []).filter(b => b.qty > 0);
  const maxQty = Math.max(1, ...breakdown.map(b => b.qty));
  document.getElementById('ticketsStaffChart').innerHTML = breakdown.length
    ? breakdown.map(b => `
      <div class="staff-chart-row">
        <span class="staff-chart-name">${escapeHtml(b.staffName)}</span>
        <div class="staff-chart-track"><div class="staff-chart-fill" style="width:${Math.round((b.qty / maxQty) * 100)}%"></div></div>
        <span class="staff-chart-value">${b.qty}</span>
      </div>`).join('')
    : '<p class="empty-hint">אין עדיין מכירות מאושרות.</p>';
}

const GENDER_ROW_CLASS = { male: 'ticket-row-male', female: 'ticket-row-female' };

function ticketOrderRow(o) {
  const avatar = o.buyerPhotoDataUrl
    ? `<img class="staff-avatar" style="width:40px;height:40px;object-fit:cover" src="${escapeHtml(o.buyerPhotoDataUrl)}" alt="">`
    : `<span class="staff-avatar ticket-default-avatar" style="width:40px;height:40px;font-size:0.9rem">${escapeHtml((o.buyerName || '?').trim().charAt(0))}</span>`;
  const nameLine = `${escapeHtml(o.buyerName || 'ללא שם')}${o.buyerAge ? `, ${o.buyerAge}` : ''}`;
  const subParts = [];
  if (o.categoryName) subParts.push(escapeHtml(o.categoryName));
  if (o.couponCode) subParts.push(`קוד: ${escapeHtml(o.couponCode)}`);
  const genderClass = GENDER_ROW_CLASS[o.buyerGender] || '';
  const contact = `
        ${o.buyerInstagram ? `<a class="icon-btn icon-btn-xs" href="${escapeHtml(instagramUrl(o.buyerInstagram))}" target="_blank" rel="noopener" title="אינסטגרם" aria-label="אינסטגרם">${ICONS.instagram}</a>` : ''}
        ${o.fromPage ? `<button type="button" class="icon-btn icon-btn-xs" data-action="order-details" title="פרטי ההזמנה" aria-label="פרטי ההזמנה">${ICONS.list}</button>` : ''}
        ${o.buyerPhone ? `
          <a class="icon-btn icon-btn-xs" ${o.fromPage ? 'hidden' : ''} href="tel:${normalizePhone(o.buyerPhone)}" title="חיוג" aria-label="חיוג">${ICONS.phone}</a>
          <a class="icon-btn icon-btn-xs icon-btn-whatsapp" href="https://wa.me/${toWhatsappPhone(o.buyerPhone)}" target="_blank" rel="noopener" title="וואטסאפ" aria-label="וואטסאפ">${ICONS.chat}</a>` : ''}`;
  const status = o.status === 'confirmed'
    ? `<button type="button" class="icon-btn icon-btn-xs" data-action="view-codes" title="הצגת הקוד" aria-label="הצגת הקוד">${ICONS.ticket}</button>`
    : o.status === 'denied' ? '<span class="job-status-tag is-bad">נדחה</span>' : '';
  const pending = o.status === 'pending';
  return `
    <div class="ticket-swipe-shell ${pending ? 'ticket-swipe-pending' : ''}" data-id="${o.id}" data-status="${o.status}">
    ${pending ? `
    <div class="ticket-swipe-actions">
      <button type="button" class="is-good" data-action="approve-order">${ICONS.check}<span>אישור</span></button>
      <button type="button" class="is-bad" data-action="deny-order">${ICONS.trash}<span>דחייה</span></button>
    </div>` : ''}
    <div class="done-job-row ticket-order-row ${genderClass}" title="${o.buyerGender ? (GENDER_LABELS[o.buyerGender] || '') : ''}">
      ${avatar}
      <div class="done-job-info">
        <span class="done-job-title">${nameLine}</span>
        <span class="done-job-meta">${subParts.join(', ')}</span>
      </div>
      <div class="done-job-actions">${contact}${status}</div>
    </div>
    </div>`;
}

let ticketsOrdersQuery = '';
let ticketsStatus = 'pending'; // which list the tickets page shows

// Pending rows slide to the left and uncover approve and reject. Every list that renders
// ticketOrderRow() needs this, or those buttons can't be reached there.
const TICKET_SLIDE = 148;
function openTicketRow(shell) {
  document.querySelectorAll('.ticket-swipe-shell.is-open').forEach(row => { if (row !== shell) row.classList.remove('is-open'); });
  shell?.classList.add('is-open');
}
function setupTicketSwipe(listId) {
  const list = document.getElementById(listId);
  let start = null;
  const finish = () => {
    if (!start) return null;
    const { shell } = start;
    start = null;
    shell.classList.remove('is-sliding');
    shell.style.removeProperty('--slide');
    return shell;
  };
  list.addEventListener('pointerdown', (e) => {
    const shell = e.target.closest('.ticket-swipe-pending');
    if (!shell || e.target.closest('a, button')) return;
    start = { shell, x: e.clientX, y: e.clientY, from: shell.classList.contains('is-open') ? TICKET_SLIDE : 0 };
  });
  list.addEventListener('pointermove', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    if (Math.abs(dx) < 8 && !start.shell.classList.contains('is-sliding')) return;
    start.shell.classList.add('is-sliding');
    const slide = start.from - dx;
    start.shell.style.setProperty('--slide', `${Math.min(TICKET_SLIDE, Math.max(0, slide))}px`);
  });
  list.addEventListener('pointerup', (e) => {
    if (!start) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;
    const shell = finish();
    if (Math.abs(dx) < Math.abs(dy)) return;
    if (Math.abs(dx) < 10 && window.matchMedia('(min-width: 1000px)').matches) {
      if (shell.classList.contains('is-open')) shell.classList.remove('is-open'); else openTicketRow(shell);
    } else if (Math.abs(dx) >= 40) {
      if (dx < 0) openTicketRow(shell); else shell.classList.remove('is-open');
    }
  });
  list.addEventListener('pointercancel', finish);
  // From the keyboard, reaching a row's buttons opens it.
  list.addEventListener('focusin', (e) => {
    if (e.target.closest('.ticket-swipe-actions')) openTicketRow(e.target.closest('.ticket-swipe-shell'));
  });
}
setupTicketSwipe('ticketsOrdersList');
setupTicketSwipe('ticketsSearchResultsList');

function matchesOrderQuery(o, query) {
  if (!query) return true;
  const digitsQuery = query.replace(/\D/g, '');
  if (digitsQuery && (o.buyerPhone || '').replace(/\D/g, '').includes(digitsQuery)) return true;
  const haystack = `${o.buyerName || ''} ${o.buyerPhone || ''} ${o.categoryName || ''} ${o.buyerInstagram || ''}`.toLowerCase();
  return haystack.includes(query);
}

document.getElementById('ticketsOrdersSearch').addEventListener('input', (e) => {
  ticketsOrdersQuery = e.target.value.trim().toLowerCase();
  renderTicketSearchResults();
});
document.getElementById('ticketsSearchOpen').addEventListener('click', () => {
  openModal('ticketSearch');
  ticketsOrdersQuery = '';
  document.getElementById('ticketsOrdersSearch').value = '';
  renderTicketSearchResults();
  document.getElementById('ticketsOrdersSearch').focus();
});
function renderTicketSearchResults() {
  const matches = ticketsData.orders.filter(o => matchesOrderQuery(o, ticketsOrdersQuery));
  document.getElementById('ticketsSearchResultsList').innerHTML = matches.map(ticketOrderRow).join('');
  document.getElementById('ticketsSearchEmpty').classList.toggle('visible', matches.length === 0);
}
document.getElementById('ticketsStatusTabs').addEventListener('click', (e) => {
  const tab = e.target.closest('[data-status]');
  if (!tab) return;
  ticketsStatus = tab.dataset.status;
  renderTicketsLists();
});

function renderTicketsLists() {
  const byStatus = status => ticketsData.orders.filter(o => o.status === status);
  document.getElementById('ticketsPendingCount').textContent = byStatus('pending').length;
  document.getElementById('ticketsConfirmedCount').textContent = byStatus('confirmed').length;
  document.querySelectorAll('#ticketsStatusTabs [data-status]').forEach(tab =>
    tab.setAttribute('aria-pressed', String(tab.dataset.status === ticketsStatus)));
  const orders = byStatus(ticketsStatus);
  document.getElementById('ticketsOrdersEmpty').classList.toggle('visible', orders.length === 0);
  document.getElementById('ticketsSlideHint').hidden = ticketsStatus !== 'pending' || orders.length === 0;
  document.getElementById('ticketsOrdersList').innerHTML = orders.map(ticketOrderRow).join('');
  renderTicketSearchResults();
}

function openTicketQrModal(tickets) {
  document.getElementById('ticketQrList').innerHTML = tickets.map(tkt => `
    <div class="done-job-row">
      <img src="${escapeHtml(tkt.qrDataUrl)}" alt="QR" style="width:120px;height:120px">
      <span class="done-job-title">${escapeHtml(tkt.code)}</span>
    </div>`).join('');
  openModal('ticketQr');
}

const handleTicketOrderClick = async (e) => {
  if (e.target.closest('[data-action="order-details"]')) {
    document.dispatchEvent(new CustomEvent('order:open', { detail: { id: e.target.closest('[data-id]').dataset.id } })); // js/event-wizard.js
    return;
  }
  const row = e.target.closest('[data-id]');
  if (!row) return;
  const id = row.dataset.id;

  if (e.target.closest('[data-action="approve-order"]')) {
    const res = await fetch(`/api/ticket-orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'confirmed' })
    });
    const data = await res.json();
    if (!res.ok) { alert(errorText(data, 'לא ניתן היה לאשר את הכרטיס.')); return; }
    await refreshTicketsPage();
    if (data.tickets && data.tickets.length) openTicketQrModal(data.tickets);
    return;
  }
  if (e.target.closest('[data-action="deny-order"]')) {
    const ok = await askConfirm('לדחות את הבקשה? המקום בסבב ישוחרר.', { title: 'דחיית כרטיס', okLabel: 'דחייה', danger: true });
    if (!ok) return;
    await fetch(`/api/ticket-orders/${id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'denied' })
    });
    await refreshTicketsPage();
    return;
  }
  if (e.target.closest('[data-action="view-codes"]')) {
    const res = await fetch(`/api/tickets?orderId=${id}`);
    const data = await res.json();
    openTicketQrModal(data.tickets || []);
    return;
  }
};
document.getElementById('ticketsOrdersList').addEventListener('click', handleTicketOrderClick);
document.getElementById('ticketsSearchResultsList').addEventListener('click', handleTicketOrderClick);

const ticketOrderPhotoDropzone = setupImageDropzone({
  inputId: 'ticketOrderPhotoInput', placeholderId: 'ticketOrderPhotoPlaceholder',
  previewId: 'ticketOrderPhotoPreview', imgId: 'ticketOrderPhotoPreviewImg', removeBtnId: 'ticketOrderPhotoRemoveBtn'
});
document.getElementById('ticketOrderPhotoInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) { ticketOrderPhotoDropzone.reset(); return; }
  ticketOrderPhotoDropzone.showPreview(await readImageAsCompressedDataUrl(file, 500, 0.75));
});

document.getElementById('openAddTicketOrderBtn').addEventListener('click', () => {
  if (!ticketsJobId) { alert('יש לבחור אירוע תחילה.'); return; }
  if (!ticketsData.categories.length) { alert('יש להוסיף סבב כרטיסים לאירוע לפני הוספת כרטיס.'); return; }
  const form = document.getElementById('ticketOrderForm');
  form.reset();
  ticketOrderPhotoDropzone.reset();
  const select = document.getElementById('ticketOrderCategorySelect');
  select.innerHTML = ticketsData.categories.map(c =>
    `<option value="${c.id}">${escapeHtml(c.name)} — ${formatCurrency(c.priceCents / 100)} (נותרו ${c.quantity - c.soldCount})</option>`
  ).join('');
  const staffSelect = document.getElementById('ticketOrderStaffSelect');
  staffSelect.innerHTML = '<option value="">לא צוין</option>' +
    state.staff.map(s => `<option value="${s.id}">${escapeHtml(s.name)}</option>`).join('');
  openModal('ticketOrder');
});

document.getElementById('ticketOrderForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const submitBtn = form.querySelector('button[type="submit"]');
  submitBtn.disabled = true;
  try {
    const body = {
      jobId: ticketsJobId,
      ticketCategoryId: fd.get('ticketCategoryId'),
      quantity: 1,
      buyerName: fd.get('buyerName'),
      buyerAge: fd.get('buyerAge'),
      buyerGender: fd.get('buyerGender'),
      buyerPhone: fd.get('buyerPhone'),
      buyerInstagram: fd.get('buyerInstagram'),
      couponCode: fd.get('couponCode'),
      soldByStaffId: fd.get('soldByStaffId') || null,
      buyerPhotoDataUrl: document.getElementById('ticketOrderPhotoInput').files[0]
        ? document.getElementById('ticketOrderPhotoPreviewImg').src
        : null
    };
    const res = await fetch('/api/ticket-orders', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body)
    });
    const data = await res.json();
    if (!res.ok) { alert(errorText(data, 'לא ניתן היה להוסיף את הכרטיס.')); return; }
    closeModals();
    await refreshTicketsPage();
  } finally {
    submitBtn.disabled = false;
  }
});

// ---------- Coupon codes ----------
async function openCouponModal() {
  if (!ticketsJobId) { alert('יש לבחור אירוע תחילה.'); return; }
  document.getElementById('couponForm').reset();
  await loadCoupons();
  openModal('coupon');
}

async function loadCoupons() {
  const res = await fetch(`/api/coupons?jobId=${ticketsJobId}`);
  const data = await res.json();
  renderCoupons(data.coupons || []);
}

function renderCoupons(coupons) {
  const list = document.getElementById('couponsList');
  const empty = document.getElementById('couponsEmpty');
  empty.classList.toggle('visible', coupons.length === 0);
  list.innerHTML = coupons.map(c => `
    <div class="done-job-row" data-id="${c.id}">
      <div class="done-job-info">
        <span class="done-job-title">${escapeHtml(c.code)}</span>
        <span class="done-job-meta">${c.discountType === 'amount' ? formatCurrency(c.discountValue) + ' הנחה' : c.discountValue + '% הנחה'}</span>
      </div>
      <div class="done-job-actions">
        <button type="button" class="icon-btn icon-btn-xs icon-btn-danger" data-action="delete-coupon" title="מחיקה" aria-label="מחיקה">${ICONS.trash}</button>
      </div>
    </div>`).join('');
}

document.getElementById('couponForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const res = await fetch('/api/coupons', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      jobId: ticketsJobId,
      code: fd.get('code'),
      discountType: fd.get('discountType'),
      discountValue: fd.get('discountValue')
    })
  });
  const data = await res.json();
  if (!res.ok) { alert(errorText(data, 'לא ניתן היה ליצור את קוד ההנחה.')); return; }
  form.reset();
  await loadCoupons();
});

document.getElementById('couponsList').addEventListener('click', async (e) => {
  const row = e.target.closest('[data-id]');
  if (!row || !e.target.closest('[data-action="delete-coupon"]')) return;
  const ok = await askConfirm('למחוק את קוד ההנחה?', { title: 'מחיקת קוד הנחה', okLabel: 'מחיקה', danger: true });
  if (!ok) return;
  await fetch(`/api/coupons/${row.dataset.id}`, { method: 'DELETE' });
  await loadCoupons();
});

// ---------- Ticket rounds (in the event's expand panel) + per-card inline stats ----------
let jobRoundsCache = {};
let jobTicketSummaries = {};
let activeRoundJobId = null;

async function fetchJobRounds(jobId) {
  const res = await fetch(`/api/ticket-categories?jobId=${jobId}`);
  const data = await res.json();
  jobRoundsCache[jobId] = data.categories || [];
}

// Bulk fetch (no jobId) in one call, so every event card can show its round progress
// bars without issuing one request per card.
async function fetchAllJobRounds() {
  if (!isEventBusiness()) { jobRoundsCache = {}; return; }
  const res = await fetch('/api/ticket-categories');
  const data = await res.json();
  const byJob = {};
  state.jobs.forEach(j => { byJob[j.id] = []; });
  (data.categories || []).forEach(c => {
    if (!byJob[c.jobId]) byJob[c.jobId] = [];
    byJob[c.jobId].push(c);
  });
  jobRoundsCache = byJob;
}

async function fetchJobTicketSummaries() {
  if (!isEventBusiness()) { jobTicketSummaries = {}; return; }
  const res = await fetch('/api/ticket-summary');
  const data = await res.json();
  jobTicketSummaries = {};
  (data.summaries || []).forEach(s => { jobTicketSummaries[s.jobId] = s; });
}

function roundProgressPct(round) {
  return Math.min(100, Math.round((round.soldCount / Math.max(1, round.quantity)) * 100));
}

function roundIsClosed(round) {
  return round.salesEnd && new Date(round.salesEnd + 'T23:59:59') < new Date();
}

// Shown directly on the (non-expanded) event card, so sales momentum is visible at a glance.
function renderRoundProgressBars(jobId) {
  const rounds = jobRoundsCache[jobId];
  if (!rounds || !rounds.length) return '';
  return `<div class="event-rounds-card" data-stop><div class="event-rounds-progress">${rounds.map(r => {
    const pct = roundProgressPct(r);
    const closed = roundIsClosed(r);
    return `
    <div class="round-progress-row ${pct >= 100 ? 'sold-out' : ''}">
      <div class="round-progress-top">
        <span class="round-progress-name">${escapeHtml(r.name)}</span>
        <span class="round-progress-pct">${pct}%</span>
      </div>
      <div class="round-progress-track"><div class="round-progress-fill" style="width:${pct}%"></div></div>
      <div class="round-progress-sub">
        <span>${r.soldCount}/${r.quantity} נמכרו</span>
        <span>${formatCurrency(r.priceCents / 100)}</span>
        ${r.salesEnd ? `<span class="${closed ? 'round-progress-closed' : ''}">${closed ? 'המכירה נסגרה' : 'עד ' + formatDate(r.salesEnd)}</span>` : ''}
      </div>
    </div>`;
  }).join('')}</div></div>`;
}

function renderJobRounds(job) {
  const rounds = jobRoundsCache[job.id];
  if (!rounds) return '<p class="empty-hint">טוען סבבים...</p>';
  if (!rounds.length) return '<p class="empty-hint">עדיין לא נוספו סבבי כרטיסים.</p>';
  return rounds.map(c => `
    <div class="done-job-row" data-id="${c.id}" data-job-id="${job.id}">
      <div class="done-job-info">
        <span class="done-job-title">${escapeHtml(c.name)}</span>
        <span class="done-job-meta">${formatCurrency(c.priceCents / 100)}, ${c.soldCount} / ${c.quantity} נמכרו${c.salesEnd ? ' • עד ' + formatDate(c.salesEnd) : ''}</span>
      </div>
      <div class="done-job-actions">
        <button type="button" class="icon-btn icon-btn-xs" data-action="edit-round" title="עריכה" aria-label="עריכה">${ICONS.edit}</button>
        <button type="button" class="icon-btn icon-btn-xs icon-btn-danger" data-action="delete-round" title="מחיקה" aria-label="מחיקה">${ICONS.trash}</button>
      </div>
    </div>`).join('');
}

// What buyers on the event's site pay on top of the price. The rate is in api/_lib/billing.js.
function showFeeNote() {
  const price = Number(document.getElementById('ticketCategoryForm').price.value) || 0;
  const bps = currentBusiness?.platformFeeBps || 500, fee = Math.round(price * bps / 100) / 100;
  document.getElementById('ticketCategoryFeeNote').textContent = price
    ? `המחיר מגיע אליכם במלואו. באתר הקונים משלמים גם ${bps / 100}% דמי רכישה אונליין: ${formatExact(price)} + ${formatExact(fee)} = ${formatExact(price + fee)}.`
    : `המחיר מגיע אליכם במלואו. באתר הקונים משלמים גם ${bps / 100}% דמי רכישה אונליין. בכרטיס חינם אין דמי רכישה.`;
}
document.getElementById('ticketCategoryForm').price.addEventListener('input', showFeeNote);

function openAddRoundModal(jobId) {
  activeRoundJobId = jobId;
  const form = document.getElementById('ticketCategoryForm');
  form.reset();
  document.getElementById('ticketCategoryIdField').value = '';
  document.getElementById('ticketCategoryModalTitle').textContent = 'סבב כרטיסים חדש';
  document.getElementById('ticketCategorySubmitBtn').textContent = 'שמירת סבב';
  showFeeNote();
  openModal('ticketCategory');
}

document.getElementById('ticketCategoryForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const form = e.target;
  const fd = new FormData(form);
  const id = document.getElementById('ticketCategoryIdField').value;
  const body = {
    jobId: activeRoundJobId,
    name: fd.get('name'),
    priceCents: Math.round((Number(fd.get('price')) || 0) * 100),
    quantity: Number(fd.get('quantity')) || 0,
    salesEnd: fd.get('salesEnd') || null
  };
  const res = await fetch(id ? `/api/ticket-categories/${id}` : '/api/ticket-categories', {
    method: id ? 'PATCH' : 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body)
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    alert(errorText(err, 'השמירה לא הצליחה. נסו שוב.'));
    return;
  }
  closeModals();
  await fetchJobRounds(activeRoundJobId);
  renderJobs();
});

// ---------- Managing an event, on its own page: its site, ticket rounds and artists ----------
async function loadEventManage(jobId) {
  document.dispatchEvent(new CustomEvent('event-detail:open', { detail: { jobId } })); // js/event-wizard.js
  await Promise.all([
    loadArtists(jobId),
    jobRoundsCache[jobId] ? null : fetchJobRounds(jobId).then(renderProjectPage)
  ]);
}

document.getElementById('eventManage').addEventListener('click', async (e) => {
  const job = state.jobs.find(j => j.id === projectPageId);
  if (!job) return;

  if (e.target.closest('[data-action="open-add-round"]')) {
    openAddRoundModal(job.id);
    return;
  }

  const roundRow = e.target.closest('.done-job-row[data-job-id]');
  if (roundRow) {
    const round = (jobRoundsCache[job.id] || []).find(c => c.id === roundRow.dataset.id);
    if (!round) return;
    if (e.target.closest('[data-action="edit-round"]')) {
      activeRoundJobId = job.id;
      document.getElementById('ticketCategoryIdField').value = round.id;
      document.getElementById('ticketCategoryModalTitle').textContent = 'עריכת סבב';
      document.getElementById('ticketCategorySubmitBtn').textContent = 'שמירת שינויים';
      const form = document.getElementById('ticketCategoryForm');
      form.name.value = round.name;
      form.price.value = round.priceCents / 100;
      form.quantity.value = round.quantity;
      form.salesEnd.value = round.salesEnd || '';
      showFeeNote();
      openModal('ticketCategory');
      return;
    }
    if (e.target.closest('[data-action="delete-round"]')) {
      const ok = await askConfirm(`למחוק את הסבב "${round.name}"?`, { title: 'מחיקת סבב', okLabel: 'מחיקה', danger: true });
      if (!ok) return;
      const res = await fetch(`/api/ticket-categories/${round.id}`, { method: 'DELETE' });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        alert(errorText(err, 'לא ניתן למחוק את הסבב.'));
        return;
      }
      await fetchJobRounds(job.id);
      renderJobs();
      return;
    }
  }

  handleArtistLineClick(e);
});

// ---------- Artist lineup ----------
// Saved by itself a moment after every change, always the whole list. A list belongs to the event it
// was loaded for, so moving on to another event first sends what's waiting.
let artistsJobId = null;
let artistsTimer = null;
let artistsSaving = Promise.resolve();
const artistsStatus = (text, bad = false) => {
  const el = document.getElementById('artistsStatus');
  el.textContent = text;
  el.classList.toggle('is-bad', bad);
};
function saveArtistsSoon() {
  if (!artistsJobId || !perms.canEdit) return;
  clearTimeout(artistsTimer);
  artistsTimer = setTimeout(saveArtistsNow, 700);
}
function saveArtistsNow() {
  if (!artistsTimer) return artistsSaving;
  clearTimeout(artistsTimer);
  artistsTimer = null;
  const jobId = artistsJobId, artists = collectArtistsFromForm();
  artistsStatus('שומרים');
  artistsSaving = artistsSaving.then(async () => {
    const res = await fetch(`/api/event-artists?jobId=${jobId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ artists }) }).catch(() => null);
    if (res?.ok) { if (artistsJobId === jobId && !artistsTimer) artistsStatus('נשמר'); return; }
    if (artistsJobId === jobId) artistsStatus('לא נשמר. שנו משהו כדי לנסות שוב.', true);
    else alert('השינוי האחרון באמנים לא נשמר. פתחו את האירוע ובדקו אותם.');
  });
  return artistsSaving;
}
window.addEventListener('beforeunload', e => { if (artistsTimer) { saveArtistsNow(); e.preventDefault(); } });
function artistLinkRowHtml(link = '') {
  return `
    <div class="artist-link-row">
      <input type="url" class="artist-link-input" placeholder="https://instagram.com/..." value="${escapeHtml(link)}">
      <button type="button" class="artist-link-remove" data-action="remove-artist-link" aria-label="הסרת קישור">✕</button>
    </div>`;
}

function artistLineRowHtml(artist = {}) {
  const links = artist.links || [];
  if (artist.savedView) return `<div class="artist-line-row artist-line-saved">
    ${artist.photoDataUrl ? `<img class="artist-line-avatar-img" src="${escapeHtml(artist.photoDataUrl)}" alt="">` : `<span class="artist-saved-avatar">${escapeHtml((artist.name || '?').slice(0,1))}</span>`}
    <span class="artist-saved-who"><strong class="artist-saved-name"><bdi>${escapeHtml(artist.name || '')}</bdi></strong><span class="artist-saved-note">${escapeHtml(artist.note || '')}</span></span><span class="artist-saved-time">${escapeHtml(artist.startTime || '')}</span>
    <button type="button" class="icon-btn icon-btn-xs" data-action="edit-artist" aria-label="עריכת אמן" title="עריכה">${ICONS.edit}</button>
    <button type="button" class="icon-btn icon-btn-xs icon-btn-danger" data-action="remove-artist" aria-label="הסרת אמן" title="הסרה">${ICONS.trash}</button>
    ${links.map((url, i) => `<a class="icon-btn icon-btn-xs" href="${escapeHtml(url)}" target="_blank" rel="noopener" aria-label="קישור ${i+1}" title="פתיחת קישור">${ICONS.link}</a>`).join('')}
  </div>`;
  return `
    <div class="artist-line-row">
      <div class="artist-line-top">
        <label class="artist-line-avatar-btn">
          ${artist.photoDataUrl
            ? `<img class="artist-line-avatar-img" src="${escapeHtml(artist.photoDataUrl)}" alt="">`
            : `<span class="artist-line-avatar-placeholder">${ICONS.camera2}</span>`}
          <input type="file" accept="image/*" class="artist-line-photo-input" hidden>
        </label>
        <input type="text" class="artist-line-name" dir="auto" placeholder="שם האמן/ית" value="${escapeHtml(artist.name || '')}">
        <input type="time" class="artist-line-time" title="שעת הופעה" value="${escapeHtml(artist.startTime || '')}">
        <button type="button" class="quote-line-remove" data-action="remove-artist" title="הסרת אמן" aria-label="הסרת אמן">✕</button>
        <button type="button" class="icon-btn icon-btn-xs artist-finalize-btn" data-action="finalize-artist" title="סיום עריכה" aria-label="סיום עריכה">${ICONS.check}</button>
      </div>
      <input type="text" class="artist-line-note" dir="auto" aria-label="שורה מתחת לשם" placeholder="שורה מתחת לשם: לייבל, קרו או סוג הסט" maxlength="120" value="${escapeHtml(artist.note || '')}">
      <div class="artist-line-links">${(artist.links || []).map(artistLinkRowHtml).join('')}</div>
      <button type="button" class="artist-line-add-link" data-action="add-artist-link">${ICONS.link} הוספת קישור</button>
    </div>`;
}

function addArtistLineRow(artist = {}) {
  document.getElementById('artistLines').insertAdjacentHTML('beforeend', artistLineRowHtml(artist));
}
document.getElementById('addArtistLineBtn').addEventListener('click', () => {
  if (!artistsJobId) return;
  addArtistLineRow();
  document.querySelector('#artistLines .artist-line-row:last-child .artist-line-name').focus();
});

async function loadArtists(jobId) {
  await saveArtistsNow();
  if (projectPageId !== jobId) return;
  artistsJobId = null; // nothing is saved until the list on the screen is this event's
  const wrap = document.getElementById('artistLines');
  wrap.innerHTML = '<p class="empty-hint">טוענים את האמנים</p>';
  artistsStatus('');
  const res = await fetch(`/api/event-artists?jobId=${jobId}`).catch(() => null);
  const data = res?.ok ? await res.json().catch(() => null) : null;
  if (projectPageId !== jobId) return;
  if (!data) { wrap.innerHTML = '<p class="empty-hint">האמנים לא נטענו. צאו מהאירוע ופתחו אותו שוב.</p>'; return; }
  wrap.innerHTML = '';
  (data.artists || []).forEach(a => addArtistLineRow({ ...a, savedView: true }));
  artistsJobId = jobId;
}

// An artist whose row was closed with the check mark: text and links instead of fields.
function readSavedArtistRow(row) {
  const time = row.querySelector('.artist-saved-time').textContent;
  return {
    name: row.querySelector('.artist-saved-name').textContent,
    note: row.querySelector('.artist-saved-note').textContent,
    startTime: /^\d/.test(time) ? time : null,
    photoDataUrl: row.querySelector('.artist-line-avatar-img')?.getAttribute('src') || null,
    links: [...row.querySelectorAll('a')].map(a => a.getAttribute('href'))
  };
}

function handleArtistLineClick(e) {
  if (e.target.closest('[data-action="edit-artist"]')) {
    const row = e.target.closest('.artist-line-row');
    row.outerHTML = artistLineRowHtml(readSavedArtistRow(row));
    return;
  }
  if (e.target.closest('[data-action="finalize-artist"]')) {
    const row = e.target.closest('.artist-line-row');
    const artist = { name: row.querySelector('.artist-line-name').value.trim(), note: row.querySelector('.artist-line-note').value.trim(), startTime: row.querySelector('.artist-line-time').value, photoDataUrl: row.querySelector('.artist-line-avatar-img')?.src || null, links: [...row.querySelectorAll('.artist-link-input')].map(i => i.value.trim()).filter(Boolean) };
    if (!artist.name) { row.querySelector('.artist-line-name').focus(); return; }
    row.outerHTML = artistLineRowHtml({ ...artist, savedView: true });
    saveArtistsSoon();
    return;
  }
  if (e.target.closest('[data-action="remove-artist"]')) {
    e.target.closest('.artist-line-row').remove();
    saveArtistsSoon();
    return;
  }
  if (e.target.closest('[data-action="add-artist-link"]')) {
    e.target.closest('.artist-line-row').querySelector('.artist-line-links').insertAdjacentHTML('beforeend', artistLinkRowHtml());
    return;
  }
  if (e.target.closest('[data-action="remove-artist-link"]')) {
    e.target.closest('.artist-link-row').remove();
    saveArtistsSoon();
  }
}

document.getElementById('artistLines').addEventListener('input', e => { if (e.target.type !== 'file') saveArtistsSoon(); });
document.getElementById('artistLines').addEventListener('change', async (e) => {
  if (!e.target.classList.contains('artist-line-photo-input')) return;
  const file = e.target.files[0];
  if (!file) return;
  const dataUrl = await readImageAsCompressedDataUrl(file, 400, 0.75);
  const btn = e.target.closest('.artist-line-avatar-btn');
  const placeholder = btn.querySelector('.artist-line-avatar-placeholder');
  let img = btn.querySelector('.artist-line-avatar-img');
  if (!img) {
    img = document.createElement('img');
    img.className = 'artist-line-avatar-img';
    btn.prepend(img);
  }
  img.src = dataUrl;
  if (placeholder) placeholder.remove();
  saveArtistsSoon();
});

function collectArtistsFromForm() {
  return [...document.querySelectorAll('#artistLines .artist-line-row')].map(row => row.classList.contains('artist-line-saved') ? readSavedArtistRow(row) : ({
    name: row.querySelector('.artist-line-name').value.trim(),
    note: row.querySelector('.artist-line-note').value.trim(),
    startTime: row.querySelector('.artist-line-time').value || null,
    photoDataUrl: row.querySelector('.artist-line-avatar-img')?.getAttribute('src') || null,
    links: [...row.querySelectorAll('.artist-link-input')].map(i => i.value.trim()).filter(Boolean)
  })).filter(a => a.name);
}

let scanStream = null;
let scanLoopActive = false;
let lastScannedCode = null;
let lastScanTime = 0;
const scanCanvas = document.createElement('canvas');

function stopScanStream() {
  scanLoopActive = false;
  if (scanStream) {
    scanStream.getTracks().forEach(t => t.stop());
    scanStream = null;
  }
}

async function openScanModal() {
  openModal('scan');
  const banner = document.getElementById('scanResultBanner');
  banner.textContent = 'כוונו את המצלמה לקוד ה-QR שבכרטיס';
  banner.className = 'scan-result-banner';
  lastScannedCode = null;
  try {
    scanStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' } });
    const video = document.getElementById('scanVideo');
    video.srcObject = scanStream;
    scanLoopActive = true;
    requestAnimationFrame(scanLoop);
  } catch (err) {
    banner.textContent = 'אין גישה למצלמה. אשרו לאפליקציה להשתמש במצלמה בהגדרות הדפדפן, ופתחו את הסורק שוב.';
    banner.className = 'scan-result-banner scan-result-error';
  }
}

function scanLoop() {
  if (!scanLoopActive) return;
  const video = document.getElementById('scanVideo');
  if (video.readyState === video.HAVE_ENOUGH_DATA) {
    scanCanvas.width = video.videoWidth;
    scanCanvas.height = video.videoHeight;
    const ctx = scanCanvas.getContext('2d');
    ctx.drawImage(video, 0, 0, scanCanvas.width, scanCanvas.height);
    const imageData = ctx.getImageData(0, 0, scanCanvas.width, scanCanvas.height);
    const result = jsQR(imageData.data, imageData.width, imageData.height);
    if (result && result.data && (result.data !== lastScannedCode || Date.now() - lastScanTime > 3000)) {
      lastScannedCode = result.data;
      lastScanTime = Date.now();
      handleScannedCode(result.data);
    }
  }
  requestAnimationFrame(scanLoop);
}

async function handleScannedCode(code) {
  const banner = document.getElementById('scanResultBanner');
  banner.textContent = 'בודק...';
  banner.className = 'scan-result-banner';
  try {
    const res = await fetch('/api/tickets?action=checkin', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code })
    });
    const data = await res.json();
    if (res.ok) {
      banner.textContent = `✓ כניסה אושרה: ${data.ticket.categoryName}${data.ticket.buyerName ? ', ' + data.ticket.buyerName : ''}`;
      banner.className = 'scan-result-banner scan-result-success';
      refreshTicketsPage();
    } else if (res.status === 409) {
      banner.textContent = '✕ הכרטיס כבר נוצל בעבר.';
      banner.className = 'scan-result-banner scan-result-error';
    } else {
      banner.textContent = `✕ ${data.error || 'קוד לא תקין.'}`;
      banner.className = 'scan-result-banner scan-result-error';
    }
  } catch (err) {
    banner.textContent = '✕ שגיאת רשת באימות הכרטיס.';
    banner.className = 'scan-result-banner scan-result-error';
  }
}


// ---------- Render all ----------
// Each view renders on its own (renderEach() in js/render-each.js): one that throws must
// not stop the views after it, and the error is still reported to Faro.
function renderAll() {
  renderEach([renderToday, renderJobs, renderStaff, renderQuotes, renderExpenses, renderStats, renderHomeStats,
    renderCalendar, renderHomeReminders, renderHomeTasks, renderReceiptsGallery, renderHoursPage]);
}

renderAll();
checkJobAutoStart();
showPage(activePage);
bootstrapApp();
