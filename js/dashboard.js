// ===================================================
// לוח בקרה — Dashboard logic (localStorage-backed)
// ===================================================

const STORAGE_KEY = 'tzviaBenoamDashboard_v1';

// e.target.closest() is unreliable here: picking a day re-renders the calendar grid,
// which detaches the clicked button from the DOM before this bubbles to document
// listeners. composedPath() is captured at dispatch time, so it stays valid.
function eventPathHasClass(e, className) {
  return e.composedPath().some(el => el.classList && el.classList.contains(className));
}

function todayISO(offsetDays = 0) {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
}

function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function seedState() {
  return {
    jobs: [
      {
        id: uid(), title: 'צביעת סלון ומטבח', description: 'צביעה מלאה בגוון לבן שבור, כולל שפכטל קל לפני הצבע.',
        location: 'רחוב הרצל 12, רמת גן', contactName: 'מיכל כהן', contactPhone: '0521234567',
        date: todayISO(3), time: '09:00', price: 3200, staffIds: [], equipment: [], status: 'upcoming'
      },
      {
        id: uid(), title: 'צביעת חזית בניין', description: 'חזית 4 קומות, צבע אקרילי עמיד לתנאי מזג אוויר.',
        location: 'שדרות ירושלים 45, חולון', contactName: 'יוסי (ועד בית)', contactPhone: '0541112233',
        date: todayISO(7), time: '08:00', price: 14000, staffIds: [], equipment: [], status: 'upcoming'
      },
      {
        id: uid(), title: 'חדר ילדים', description: 'קיר אחד בגוון טורקיז, שאר החדר לבן.',
        location: 'רחוב ביאליק 8, פתח תקווה', contactName: 'דנה לוי', contactPhone: '0509998877',
        date: todayISO(-2), time: '10:00', price: 1500, staffIds: [], equipment: [], status: 'completed'
      }
    ],
    staff: [
      { id: uid(), name: 'איתי שמעוני', phone: '0521112233', role: 'צבע ראשי' },
      { id: uid(), name: 'רועי אברהם', phone: '0533334455', role: 'עוזר צבע' }
    ],
    expenses: [
      { id: uid(), description: 'חומרי צבע', amount: 850, date: todayISO(-5), category: 'חומרים' },
      { id: uid(), description: 'דלק לרכב העבודה', amount: 320, date: todayISO(-3), category: 'דלק' },
      { id: uid(), description: 'מברשות וגלילים', amount: 180, date: todayISO(-10), category: 'ציוד' }
    ],
    quotes: [
      {
        id: uid(), title: 'צביעת חדר מדרגות', description: 'צביעת קירות ותקרה בחדר מדרגות משותף, כולל תיקוני שפכטל.',
        location: 'רחוב סוקולוב 3, הרצליה', contactName: 'ועד בית סוקולוב 3', contactPhone: '0528889977',
        validUntil: todayISO(10), jobDate: todayISO(14),
        lines: [
          { text: 'הכנת קירות ושפכטל', price: 900 },
          { text: 'צביעת קירות ותקרה - שתי ידיים', price: 2600 },
          { text: 'חומרי צבע וציוד', price: 500 }
        ],
        status: 'pending', createdAt: todayISO(-1)
      }
    ]
  };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (!parsed.quotes) parsed.quotes = [];
      parsed.jobs.forEach(j => {
        if (!Array.isArray(j.staffIds)) {
          j.staffIds = j.staffId ? [j.staffId] : [];
          delete j.staffId;
        }
        if (!Array.isArray(j.equipment)) j.equipment = [];
      });
      return parsed;
    }
  } catch (e) { /* ignore corrupt storage */ }
  const seeded = seedState();
  saveState(seeded);
  return seeded;
}

function saveState(state) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

let state = loadState();

// ---------- Formatting helpers ----------
const currencyFmt = new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: 0 });
const dateFmt = new Intl.DateTimeFormat('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' });
const monthFmt = new Intl.DateTimeFormat('he-IL', { month: 'long', year: 'numeric' });

function formatCurrency(n) { return currencyFmt.format(n || 0); }
function formatDate(iso) { return dateFmt.format(new Date(iso + 'T00:00:00')); }

// ---------- Header dropdown menu ----------
const menuToggle = document.getElementById('menuToggle');
const dashMenu = document.getElementById('dashMenu');

function closeDashMenu() {
  dashMenu.hidden = true;
  menuToggle.setAttribute('aria-expanded', 'false');
}
function toggleDashMenu() {
  const willOpen = dashMenu.hidden;
  dashMenu.hidden = !willOpen;
  menuToggle.setAttribute('aria-expanded', String(willOpen));
}
menuToggle.addEventListener('click', (e) => {
  e.stopPropagation();
  toggleDashMenu();
});
dashMenu.addEventListener('click', (e) => {
  if (e.target.closest('button')) closeDashMenu();
});
document.addEventListener('click', (e) => {
  if (!dashMenu.hidden && !e.target.closest('.dash-header-menu-zone')) closeDashMenu();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closeDashMenu();
});

// ---------- Modal handling ----------
const overlay = document.getElementById('modalOverlay');
const modals = {
  job: document.getElementById('jobModal'),
  staff: document.getElementById('staffModal'),
  expense: document.getElementById('expenseModal'),
  schedule: document.getElementById('scheduleModal'),
  quote: document.getElementById('quoteModal')
};

function openModal(name) {
  Object.values(modals).forEach(m => m.classList.remove('open'));
  modals[name].classList.add('open');
  overlay.classList.add('open');
}
function closeModals() {
  overlay.classList.remove('open');
  Object.values(modals).forEach(m => m.classList.remove('open'));
}
overlay.addEventListener('click', (e) => { if (e.target === overlay) closeModals(); });
document.querySelectorAll('[data-close]').forEach(btn => btn.addEventListener('click', closeModals));
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeModals(); });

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

document.getElementById('openAddJob').addEventListener('click', () => {
  document.getElementById('jobForm').reset();
  document.getElementById('jobIdField').value = '';
  document.getElementById('jobModalTitle').textContent = 'עבודה חדשה';
  document.getElementById('jobSubmitBtn').textContent = 'שמירת עבודה';
  populateStaffCheckboxes([]);
  openModal('job');
});
document.getElementById('openAddStaff').addEventListener('click', () => {
  document.getElementById('staffForm').reset();
  openModal('staff');
});
document.getElementById('openAddExpense').addEventListener('click', () => {
  const form = document.getElementById('expenseForm');
  form.reset();
  form.date.value = todayISO();
  openModal('expense');
});
document.getElementById('openSchedule').addEventListener('click', () => {
  renderCalendar();
  openModal('schedule');
});

// ---------- Jobs ----------
function populateStaffCheckboxes(selectedIds = []) {
  const wrap = document.getElementById('jobStaffChecks');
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
  document.getElementById('jobModalTitle').textContent = 'עריכת עבודה';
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
  openModal('job');
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str ?? '';
  return div.innerHTML;
}

function normalizePhone(phone) {
  return (phone || '').replace(/[^\d+]/g, '');
}

let expandedJobId = null;

function renderJobs() {
  const list = document.getElementById('jobsList');
  const empty = document.getElementById('jobsEmpty');
  const upcoming = state.jobs
    .filter(j => j.status === 'upcoming')
    .sort((a, b) => (a.date + (a.time || '')).localeCompare(b.date + (b.time || '')));

  document.getElementById('jobsCount').textContent = upcoming.length;
  empty.classList.toggle('visible', upcoming.length === 0);

  list.innerHTML = upcoming.map(renderJobCard).join('');
}

function renderJobCard(job) {
  const assigned = (job.staffIds || []).map(id => state.staff.find(s => s.id === id)).filter(Boolean);
  const wazeUrl = 'https://waze.com/ul?q=' + encodeURIComponent(job.location) + '&navigate=yes';
  const expanded = expandedJobId === job.id;
  return `
    <div class="job-card ${expanded ? 'expanded' : ''}" data-id="${job.id}">
      <div class="job-card-top">
        <span class="job-card-title">${escapeHtml(job.title)}</span>
        <span class="job-card-date">${formatDate(job.date)}${job.time ? ' • ' + job.time : ''}</span>
      </div>
      ${job.description ? `<p class="job-card-desc">${escapeHtml(job.description)}</p>` : ''}
      <div class="job-card-meta">
        <span class="meta-item"><span class="meta-label">כתובת</span>${escapeHtml(job.location)}</span>
        <span class="meta-item"><span class="meta-label">לקוח</span>${escapeHtml(job.contactName)}</span>
        ${assigned.length ? `<span class="meta-item"><span class="meta-label">צוות</span>${assigned.map(s => escapeHtml(s.name)).join(', ')}</span>` : ''}
        ${job.price ? `<span class="job-card-price">${formatCurrency(job.price)}</span>` : ''}
      </div>
      <div class="job-card-actions" data-stop>
        <a class="btn btn-ghost btn-sm" href="tel:${normalizePhone(job.contactPhone)}">התקשרות ללקוח</a>
        <a class="btn btn-ghost btn-sm" href="${wazeUrl}" target="_blank" rel="noopener">ניווט בוויז</a>
        <button type="button" class="btn btn-ghost btn-sm" data-action="edit">עריכה</button>
        <button type="button" class="btn btn-success-ghost btn-sm" data-action="complete">✓ סימון כבוצע</button>
        <button type="button" class="btn btn-danger-ghost btn-sm" data-action="delete">מחיקה</button>
      </div>
      <button type="button" class="job-card-expand-toggle" data-action="toggle-expand">${expanded ? 'הסתרת פרטים ▲' : 'הצגת פרטים, צוות וציוד ▼'}</button>
      ${expanded ? renderJobExpandedPanel(job, assigned) : ''}
    </div>`;
}

function renderJobExpandedPanel(job, assigned) {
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
        <h4>ציוד נדרש</h4>
        <div class="equipment-list">
          ${(job.equipment || []).map((item, i) => `
            <span class="equipment-tag">${escapeHtml(item)}<button type="button" class="equipment-remove" data-action="remove-equipment" data-index="${i}">✕</button></span>
          `).join('') || '<p class="empty-hint">לא הוגדר ציוד.</p>'}
        </div>
        <form class="equipment-add-form" data-action="add-equipment-form">
          <input type="text" class="equipment-add-input" placeholder="הוספת פריט ציוד">
          <button type="submit" class="btn btn-ghost btn-sm">הוספה</button>
        </form>
      </div>
    </div>`;
}

document.getElementById('jobsList').addEventListener('click', (e) => {
  const card = e.target.closest('.job-card');
  if (!card) return;
  const id = card.dataset.id;
  const job = state.jobs.find(j => j.id === id);
  if (!job) return;

  const staffChip = e.target.closest('[data-action="toggle-staff"]');
  if (staffChip) {
    const sid = staffChip.dataset.staffId;
    const set = new Set(job.staffIds || []);
    set.has(sid) ? set.delete(sid) : set.add(sid);
    job.staffIds = [...set];
    saveState(state);
    renderJobs();
    return;
  }

  const removeEq = e.target.closest('[data-action="remove-equipment"]');
  if (removeEq) {
    job.equipment.splice(Number(removeEq.dataset.index), 1);
    saveState(state);
    renderJobs();
    return;
  }

  const actionBtn = e.target.closest('[data-action="complete"], [data-action="delete"], [data-action="edit"]');
  if (actionBtn) {
    const action = actionBtn.dataset.action;
    if (action === 'complete') {
      askConfirm(`לסמן את העבודה "${job.title}" כבוצעה?`, { title: 'אישור סיום עבודה', okLabel: 'סימון כבוצע' }).then(ok => {
        if (!ok) return;
        job.status = 'completed';
        saveState(state);
        renderAll();
      });
    } else if (action === 'delete') {
      askConfirm(`למחוק את העבודה "${job.title}"? לא ניתן לשחזר לאחר המחיקה.`, { title: 'מחיקת עבודה', okLabel: 'מחיקה', danger: true }).then(ok => {
        if (!ok) return;
        state.jobs = state.jobs.filter(j => j.id !== id);
        if (expandedJobId === id) expandedJobId = null;
        saveState(state);
        renderAll();
      });
    } else if (action === 'edit') {
      openEditJob(id);
    }
    return;
  }

  if (e.target.closest('[data-stop]')) return;

  expandedJobId = expandedJobId === id ? null : id;
  renderJobs();
});

document.getElementById('jobsList').addEventListener('submit', (e) => {
  const form = e.target.closest('[data-action="add-equipment-form"]');
  if (!form) return;
  e.preventDefault();
  const card = e.target.closest('.job-card');
  const job = state.jobs.find(j => j.id === card.dataset.id);
  const input = form.querySelector('.equipment-add-input');
  const val = input.value.trim();
  if (!val) return;
  job.equipment = job.equipment || [];
  job.equipment.push(val);
  saveState(state);
  renderJobs();
});

document.getElementById('jobForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const id = document.getElementById('jobIdField').value;
  const data = {
    title: fd.get('title').trim(),
    description: fd.get('description').trim(),
    location: fd.get('location').trim(),
    contactName: fd.get('contactName').trim(),
    contactPhone: fd.get('contactPhone').trim(),
    date: fd.get('date'),
    time: fd.get('time') || '',
    price: Number(fd.get('price')) || 0,
    staffIds: fd.getAll('staffIds')
  };
  if (id) {
    const job = state.jobs.find(j => j.id === id);
    Object.assign(job, data);
  } else {
    state.jobs.push({ id: uid(), status: 'upcoming', equipment: [], ...data });
  }
  saveState(state);
  closeModals();
  renderAll();
});

// ---------- Staff ----------
let expandedStaffId = null;

function toWhatsappPhone(phone) {
  const digits = normalizePhone(phone).replace('+', '');
  return digits.startsWith('0') ? '972' + digits.slice(1) : digits;
}

function renderStaff() {
  const list = document.getElementById('staffList');
  const empty = document.getElementById('staffEmpty');
  document.getElementById('staffCount').textContent = state.staff.length;
  empty.classList.toggle('visible', state.staff.length === 0);

  list.innerHTML = state.staff.map(s => {
    const expanded = expandedStaffId === s.id;
    return `
    <div class="staff-chip ${expanded ? 'expanded' : ''}" data-id="${s.id}">
      <div class="staff-chip-row" data-action="toggle-expand">
        <span class="staff-avatar">${escapeHtml(s.name.trim().charAt(0))}</span>
        <span class="staff-info">
          <span class="staff-name">${escapeHtml(s.name)}</span>
          <span class="staff-role">${escapeHtml(s.role || '')}</span>
        </span>
        <button class="staff-remove" data-action="delete" title="הסרת עובד" data-stop>✕</button>
      </div>
      ${expanded ? `
        <div class="staff-expand-panel" data-stop>
          ${s.phone ? `
            <a class="btn btn-ghost btn-sm" href="tel:${normalizePhone(s.phone)}">התקשרות</a>
            <a class="btn btn-whatsapp btn-sm" href="https://wa.me/${toWhatsappPhone(s.phone)}" target="_blank" rel="noopener">וואטסאפ</a>
          ` : `<p class="empty-hint">לא הוגדר מספר טלפון.</p>`}
        </div>` : ''}
    </div>`;
  }).join('');
}

document.getElementById('staffList').addEventListener('click', (e) => {
  const chip = e.target.closest('.staff-chip');
  if (!chip) return;
  const id = chip.dataset.id;

  const delBtn = e.target.closest('[data-action="delete"]');
  if (delBtn) {
    const s = state.staff.find(x => x.id === id);
    askConfirm(`להסיר את ${s ? s.name : 'העובד'} מרשימת הצוות?`, { title: 'הסרת עובד', okLabel: 'הסרה', danger: true }).then(ok => {
      if (!ok) return;
      state.staff = state.staff.filter(x => x.id !== id);
      state.jobs.forEach(j => { if (j.staffIds) j.staffIds = j.staffIds.filter(sid => sid !== id); });
      if (expandedStaffId === id) expandedStaffId = null;
      saveState(state);
      renderAll();
    });
    return;
  }

  if (e.target.closest('[data-stop]')) return;

  expandedStaffId = expandedStaffId === id ? null : id;
  renderStaff();
});

document.getElementById('staffForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  state.staff.push({
    id: uid(),
    name: fd.get('name').trim(),
    phone: fd.get('phone').trim(),
    role: fd.get('role').trim()
  });
  saveState(state);
  closeModals();
  renderAll();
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
  empty.textContent = state.expenses.length === 0 ? 'עדיין לא נוספו הוצאות.' : 'אין הוצאות בטווח התאריכים שנבחר.';
  empty.classList.toggle('visible', sorted.length === 0);

  list.innerHTML = sorted.map(exp => `
    <div class="expense-row" data-id="${exp.id}">
      <div class="expense-info">
        <span class="expense-desc">${escapeHtml(exp.description)}</span>
        <span class="expense-meta">${formatDate(exp.date)} • ${escapeHtml(exp.category || 'אחר')}</span>
      </div>
      <div class="expense-row-actions">
        <span class="expense-amount">${formatCurrency(exp.amount)}</span>
        <button class="expense-remove" data-action="delete" title="מחיקת הוצאה">✕</button>
      </div>
    </div>`).join('');
}

document.getElementById('expensesList').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action="delete"]');
  if (!btn) return;
  const row = e.target.closest('.expense-row');
  askConfirm('למחוק את ההוצאה הזו?', { title: 'מחיקת הוצאה', okLabel: 'מחיקה', danger: true }).then(ok => {
    if (!ok) return;
    state.expenses = state.expenses.filter(x => x.id !== row.dataset.id);
    saveState(state);
    renderAll();
  });
});

document.getElementById('expenseForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  state.expenses.push({
    id: uid(),
    description: fd.get('description').trim(),
    amount: Number(fd.get('amount')) || 0,
    date: fd.get('date'),
    category: fd.get('category')
  });
  saveState(state);
  closeModals();
  renderAll();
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
  document.querySelectorAll('.period-tab').forEach(t => t.classList.toggle('active', t === btn));
  customRangeToggle.classList.remove('active');
  customRangeBadge.hidden = true;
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
  document.querySelectorAll('.period-tab').forEach(t => t.classList.remove('active'));
  customRangeToggle.classList.add('active');
  customRangeBadge.textContent = `${formatDate(customRange.start)} - ${formatDate(customRange.end)}`;
  customRangeBadge.hidden = false;
  customRangePop.hidden = true;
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

  document.getElementById('statIncome').textContent = formatCurrency(income);
  document.getElementById('statExpense').textContent = formatCurrency(expense);
  document.getElementById('statProfit').textContent = formatCurrency(profit);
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

document.getElementById('openAddQuote').addEventListener('click', () => {
  const form = document.getElementById('quoteForm');
  form.reset();
  document.getElementById('quoteIdField').value = '';
  document.getElementById('quoteModalTitle').textContent = 'הצעת מחיר חדשה';
  document.getElementById('quoteLines').innerHTML = '';
  addQuoteLineRow();
  form.validUntil.value = todayISO(14);
  form.jobDate.value = todayISO(7);
  openModal('quote');
});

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

document.getElementById('quoteForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const fd = new FormData(e.target);
  const lines = getQuoteLinesFromForm();
  if (lines.length === 0) {
    alert('יש להוסיף לפחות שורה אחת עם תיאור ומחיר');
    return;
  }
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
    const q = state.quotes.find(x => x.id === id);
    Object.assign(q, data);
  } else {
    state.quotes.push({ id: uid(), status: 'pending', createdAt: todayISO(), ...data });
  }
  saveState(state);
  closeModals();
  renderAll();
});

function approveQuote(id) {
  const q = state.quotes.find(x => x.id === id);
  if (!q) return;
  askConfirm(`לאשר את הצעת המחיר "${q.title}" וליצור ממנה עבודה חדשה?`, { title: 'אישור הצעת מחיר', okLabel: 'אישור ויצירת עבודה' }).then(ok => {
    if (!ok) return;
    state.jobs.push({
      id: uid(),
      title: q.title,
      description: q.description || '',
      location: q.location,
      contactName: q.contactName,
      contactPhone: q.contactPhone,
      date: q.jobDate || todayISO(7),
      time: '',
      price: quoteTotal(q),
      staffIds: [],
      equipment: [],
      status: 'upcoming'
    });
    state.quotes = state.quotes.filter(x => x.id !== id);
    saveState(state);
    renderAll();
  });
}

function renderQuotes() {
  const list = document.getElementById('quotesList');
  const empty = document.getElementById('quotesEmpty');
  const quotes = [...state.quotes].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  document.getElementById('quotesCount').textContent = quotes.length;
  empty.classList.toggle('visible', quotes.length === 0);

  list.innerHTML = quotes.map(q => `
    <div class="job-card quote-card" data-id="${q.id}">
      <div class="job-card-top">
        <span class="job-card-title">${escapeHtml(q.title)}</span>
        <span class="job-card-date">נשלחה ${formatDate(q.createdAt)}</span>
      </div>
      ${q.description ? `<p class="job-card-desc">${escapeHtml(q.description)}</p>` : ''}
      <div class="job-card-meta">
        <span class="meta-item"><span class="meta-label">לקוח</span>${escapeHtml(q.contactName)}</span>
        <span class="meta-item"><span class="meta-label">כתובת</span>${escapeHtml(q.location)}</span>
        <span class="job-card-price">${formatCurrency(quoteTotal(q))}</span>
      </div>
      <div class="job-card-actions">
        <a class="btn btn-ghost btn-sm" href="tel:${normalizePhone(q.contactPhone)}">התקשרות ללקוח</a>
        <button class="btn btn-ghost btn-sm" data-action="pdf">PDF</button>
        <button class="btn btn-ghost btn-sm" data-action="share">שיתוף</button>
        <button class="btn btn-ghost btn-sm" data-action="edit">עריכה</button>
        <button class="btn btn-success-ghost btn-sm" data-action="approve">✓ אישור ויצירת עבודה</button>
        <button class="btn btn-danger-ghost btn-sm" data-action="delete">מחיקה</button>
      </div>
    </div>`).join('');
}

document.getElementById('quotesList').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-action]');
  if (!btn) return;
  const card = e.target.closest('.quote-card');
  const id = card.dataset.id;
  const q = state.quotes.find(x => x.id === id);
  if (!q) return;

  if (btn.dataset.action === 'edit') {
    openEditQuote(id);
  } else if (btn.dataset.action === 'delete') {
    askConfirm(`למחוק את הצעת המחיר "${q.title}"? לא ניתן לשחזר לאחר המחיקה.`, { title: 'מחיקת הצעת מחיר', okLabel: 'מחיקה', danger: true }).then(ok => {
      if (!ok) return;
      state.quotes = state.quotes.filter(x => x.id !== id);
      saveState(state);
      renderAll();
    });
  } else if (btn.dataset.action === 'approve') {
    approveQuote(id);
  } else if (btn.dataset.action === 'pdf') {
    downloadQuotePdf(q);
  } else if (btn.dataset.action === 'share') {
    shareQuotePdf(q);
  }
});

document.getElementById('quotePdfBtn').addEventListener('click', () => downloadQuotePdf(buildQuoteFromForm()));
document.getElementById('quoteShareBtn').addEventListener('click', () => shareQuotePdf(buildQuoteFromForm()));

// ---------- Quote document rendering (PDF / share) ----------
function buildQuoteDocHtml(q) {
  const lines = q.lines && q.lines.length ? q.lines : [{ text: 'אין פריטים', qty: 1, price: 0 }];
  const total = quoteTotal(q);
  return `
    <div class="quote-doc">
      <div class="quote-doc-head">
        <img src="assets/logo.png" class="quote-doc-logo">
        <div class="quote-doc-head-text">
          <h1>הצעת מחיר</h1>
          <p>תאריך: ${formatDate(q.createdAt || todayISO())}${q.validUntil ? ' • בתוקף עד ' + formatDate(q.validUntil) : ''}</p>
        </div>
      </div>
      <div class="quote-doc-parties">
        <div><strong>מאת:</strong> צביעה בנועם</div>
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
      <div class="quote-doc-footer">צביעה בנועם • מכניסים צבע, משאירים חיוך</div>
    </div>`;
}

async function renderQuoteToPdfBlob(q) {
  const wrapper = document.createElement('div');
  wrapper.className = 'quote-doc-wrapper';
  wrapper.innerHTML = buildQuoteDocHtml(q);
  document.body.appendChild(wrapper);

  const target = wrapper.querySelector('.quote-doc');
  const canvas = await html2canvas(target, { scale: 2, backgroundColor: '#ffffff' });
  document.body.removeChild(wrapper);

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
      await navigator.share({ files: [file], title: 'הצעת מחיר', text: `הצעת מחיר מצביעה בנועם — ${q.title}` });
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
    <button type="button" class="btn btn-ghost btn-sm" data-dp-prev>‹ קודם</button>
    <span class="calendar-label" data-dp-label></span>
    <button type="button" class="btn btn-ghost btn-sm" data-dp-next>הבא ›</button>
  </div>
  <div class="calendar-weekdays"><span>א</span><span>ב</span><span>ג</span><span>ד</span><span>ה</span><span>ו</span><span>ש</span></div>
  <div class="calendar-grid" data-dp-grid></div>
  <p class="date-picker-hint">נקודה מתחת ליום = כבר יש בו עבודה מתוכננת</p>`;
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
  const popWidth = 280;
  const popHeight = 360;
  let left = r.left;
  if (left + popWidth > window.innerWidth - 10) left = window.innerWidth - popWidth - 10;
  if (left < 10) left = 10;
  let top = r.bottom + 6;
  if (top + popHeight > window.innerHeight) top = Math.max(10, r.top - popHeight - 6);
  datePickerPop.style.left = `${left}px`;
  datePickerPop.style.top = `${top}px`;
}

const datePickerHintEl = datePickerPop.querySelector('.date-picker-hint');
const defaultDatePickerHint = datePickerHintEl.textContent;

function openDatePicker(input, { hint, cursorDate } = {}) {
  dpInput = input;
  dpCursor = input.value ? new Date(input.value + 'T00:00:00') : new Date(cursorDate || new Date());
  dpCursor.setDate(1);
  dpRender();
  positionDatePicker(input);
  datePickerPop.hidden = false;
  datePickerHintEl.textContent = hint || defaultDatePickerHint;
}
function closeDatePicker() {
  datePickerPop.hidden = true;
  dpInput = null;
}

datePickerPop.addEventListener('click', (e) => {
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
    askConfirm(`ב-${formatDate(picked)} כבר קיימת עבודה מתוכננת: ${names}. להזמין עבודה נוספת באותו תאריך?`, { title: 'תאריך תפוס', okLabel: 'הזמנת עבודה נוספת' }).then(ok => {
      if (ok) commitPick();
    });
  } else {
    commitPick();
  }
});
document.querySelectorAll('.date-field').forEach(input => {
  input.addEventListener('click', (e) => {
    e.stopPropagation();
    openDatePicker(input);
  });
  input.addEventListener('focus', () => { openDatePicker(input); setTimeout(() => input.blur(), 0); });
  input.addEventListener('keydown', (e) => e.preventDefault());
  input.addEventListener('paste', (e) => e.preventDefault());
});
document.addEventListener('click', (e) => {
  if (!datePickerPop.hidden && !eventPathHasClass(e, 'date-picker-pop') && !e.target.classList.contains('date-field')) {
    closeDatePicker();
  }
});
document.addEventListener('scroll', (e) => {
  if (!datePickerPop.hidden && !datePickerPop.contains(e.target)) closeDatePicker();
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

  title.textContent = `עבודות ב-${formatDate(calSelectedDate)}`;

  if (jobsOnDay.length === 0) {
    list.innerHTML = `<p class="empty-state visible">אין עבודות מתוכננות ביום זה.</p>`;
    return;
  }
  list.innerHTML = jobsOnDay.map(job => `
    <div class="agenda-item">
      <strong>${job.time ? job.time + ' • ' : ''}${escapeHtml(job.title)}</strong>
      ${escapeHtml(job.location)} — ${escapeHtml(job.contactName)}
    </div>`).join('');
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

// ---------- Render all ----------
function renderAll() {
  renderJobs();
  renderStaff();
  renderQuotes();
  renderExpenses();
  renderStats();
}

renderAll();
