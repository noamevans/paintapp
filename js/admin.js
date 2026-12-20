// ===================================================
// לוח ניהול־על — platform-wide admin dashboard
// ===================================================
const ADMIN_THEME_KEY = 'paintapp-admin-theme';
function applyAdminTheme() {
  const theme = localStorage.getItem(ADMIN_THEME_KEY) || 'dark';
  document.documentElement.dataset.theme = theme;
  const button = document.getElementById('adminThemeToggle');
  button.dataset.theme = theme;
  button.setAttribute('aria-pressed', String(theme === 'dark'));
  button.innerHTML = theme === 'dark' ? '☾ <span>כהה</span>' : '☀ <span>בהירה</span>';
}
applyAdminTheme();
document.getElementById('adminThemeToggle').addEventListener('click', () => {
  localStorage.setItem(ADMIN_THEME_KEY, document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
  applyAdminTheme();
});

function escapeHtml(str) {
  return String(str == null ? '' : str).replace(/[&<>"']/g, c => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[c]));
}

function fmtNumber(n) {
  return new Intl.NumberFormat('he-IL').format(Number(n) || 0);
}

function fmtCurrency(n) {
  return new Intl.NumberFormat('he-IL', { style: 'currency', currency: 'ILS', maximumFractionDigits: 0 }).format(Number(n) || 0);
}

const SEVERITY_LABELS = { info: 'מידע', warning: 'אזהרה', critical: 'קריטי' };
const STATUS_LABELS = { idea: 'רעיון', planned: 'מתוכנן', in_progress: 'בעבודה', done: 'בוצע' };
const STATUS_ORDER = ['idea', 'planned', 'in_progress', 'done'];
const BUSINESS_TYPE_LABELS = { service: 'שירות', event_production: 'הפקת אירועים' };
const BILLING_MODEL_LABELS = { subscription: 'מנוי', commission: 'עמלה' };

function renderGrafanaLive(data) {
  const names = { website: 'האתר', api: 'API ובסיס נתונים', postgres: 'Postgres' };
  const cards = Object.entries(names).map(([key, label]) => {
    const value = data.statuses[key];
    const healthy = value !== null && value >= (key === 'postgres' ? 1 : 99);
    return `<article class="admin-live-card ${healthy ? 'is-healthy' : 'is-unhealthy'}"><span>${label}</span><strong>${value === null ? 'אין נתונים' : key === 'postgres' ? (healthy ? 'תקין' : 'לא זמין') : `${fmtNumber(value)}%`}</strong><i>${healthy ? '●' : '●'}</i></article>`;
  }).join('');
  document.getElementById('grafanaLiveCards').innerHTML = cards;
  const perf = data.performance24h || {};
  const duration = value => value == null ? 'אין נתונים' : `${(value / 1000).toFixed(2)} שנ׳`;
  const spend = data.spend || {};
  const spendParts = [spend.vercelUsd, spend.grafanaUsd].filter(Number.isFinite);
  const spendTotal = spendParts.length ? spendParts.reduce((sum, value) => sum + value, 0) : null;
  const metricCards = [
    ['זמן טעינה ממוצע', duration(perf.avgLoadMs), 'LCP ממוצע ב־24 שעות (טעינת התוכן העיקרי)'],
    ['זמן תגובה ממוצע', perf.avgResponseMs == null ? 'אין נתונים' : `${Math.round(perf.avgResponseMs)} מ״ש`, 'קריאות API מהדפדפן ב־24 שעות']
  ];
  if (spendTotal != null) metricCards.push(['הוצאות מדווחות החודש', `$${spendTotal.toFixed(2)}`, 'Vercel חיוב בפועל + Grafana חריגה; Supabase Free לא מחויבת לפי שימוש']);
  if (Number.isFinite(spend.vercelUsd)) metricCards.push(['Vercel', `$${spend.vercelUsd.toFixed(2)}`, 'חיוב החודש אחרי הקרדיט']);
  if (Number.isFinite(spend.grafanaUsd)) metricCards.push(['Grafana', `$${spend.grafanaUsd.toFixed(2)}`, 'חריגה מחויבת החודש']);
  document.getElementById('grafanaPerformanceCards').innerHTML = metricCards
    .map(([label, value, detail]) => `<article class="admin-live-card admin-performance-card"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(detail)}</small></article>`).join('');
  const points = data.uptime24h || [];
  const chart = document.getElementById('grafanaUptimeChart');
  if (!points.length) { chart.textContent = 'אין עדיין נתוני זמינות לטווח הזה.'; }
  else {
    const width = 900, height = 170, pad = 12;
    const coordinates = points.map((point, index) => `${pad + (index / Math.max(1, points.length - 1)) * (width - pad * 2)},${height - pad - (Math.max(0, Math.min(100, point[1])) / 100) * (height - pad * 2)}`);
    chart.innerHTML = `<svg viewBox="0 0 ${width} ${height}" role="img" aria-label="זמינות האתר באחוזים"><line x1="${pad}" y1="${height-pad}" x2="${width-pad}" y2="${height-pad}"/><polyline points="${coordinates.join(' ')}"/></svg><div class="admin-chart-scale"><span>0%</span><span>100%</span></div>`;
  }
  const checkedAt = new Date(data.checkedAt);
  document.getElementById('grafanaLiveUpdated').textContent = `עודכן ${checkedAt.toLocaleTimeString('he-IL')}`;
}

async function loadGrafanaLive() {
  const updated = document.getElementById('grafanaLiveUpdated');
  updated.textContent = 'טוען נתונים…';
  try {
    renderGrafanaLive(await fetchJson('/api/admin-grafana'));
  } catch (error) {
    updated.textContent = error.message === 'Grafana read token is not configured'
      ? 'נדרש להגדיר ב־Vercel מפתח Grafana לקריאה בלבד כדי להציג נתונים חיים.'
      : 'נתוני Grafana לא זמינים כרגע.';
    document.getElementById('grafanaLiveCards').innerHTML = '';
    document.getElementById('grafanaUptimeChart').textContent = '';
  }
}

async function fetchJson(url, options) {
  const res = await fetch(url, options);
  if (!res.ok) {
    let error = 'שגיאה';
    try { error = (await res.json()).error || error; } catch (e) { /* ignore */ }
    throw new Error(error);
  }
  return res.json();
}

function renderOverview(data) {
  const cards = [
    { label: 'סה״כ משתמשים', value: fmtNumber(data.users.total), sub: `${fmtNumber(data.users.last7d)} חדשים ב-7 ימים` },
    { label: 'פעילים כרגע', value: fmtNumber(data.activeNow), sub: '5 דקות אחרונות' },
    { label: 'סה״כ עסקים', value: fmtNumber(data.businesses.total) },
    { label: 'מנויים (subscription)', value: fmtNumber(data.businesses.subscriptions) },
    { label: 'מכירות ממנויים', value: fmtCurrency(data.businesses.subscriptionSales) },
    { label: 'אירועים עם כרטיסים', value: fmtNumber(data.events.total) },
    { label: 'כרטיסים שנמכרו', value: fmtNumber(data.tickets.sold) },
    { label: 'מחיר ממוצע לכרטיס', value: fmtCurrency(data.tickets.avgPrice) },
    { label: 'רווח מכרטיסים (5%)', value: fmtCurrency(data.tickets.profit) }
  ];
  document.getElementById('overviewCards').innerHTML = cards.map(c => `
    <div class="admin-card">
      <div class="admin-card-label">${escapeHtml(c.label)}</div>
      <div class="admin-card-value">${c.value}</div>
      ${c.sub ? `<div class="admin-card-sub">${escapeHtml(c.sub)}</div>` : ''}
    </div>
  `).join('');
}

function renderAccounts(accounts) {
  window.adminAccounts = accounts || [];
  filterAccounts();
}

function filterAccounts() {
  const accounts = window.adminAccounts || [];
  const el = document.getElementById('accountsList');
  const search = (document.getElementById('accountsSearch')?.value || '').trim().toLocaleLowerCase();
  const type = document.getElementById('accountsTypeFilter')?.value || 'all';
  const filtered = accounts.filter(a => (type === 'all' || a.businessType === type)
    && (!search || [a.name, a.ownerName, a.ownerEmail].some(value => String(value || '').toLocaleLowerCase().includes(search))));
  document.getElementById('accountsCount').textContent = `${filtered.length} מתוך ${accounts.length} עסקים`;
  if (filtered.length === 0) {
    el.innerHTML = accounts.length ? '<div class="admin-findings-empty">לא נמצאו עסקים לפי החיפוש והסינון.</div>' : '<div class="admin-findings-empty">אין עדיין עסקים</div>';
    return;
  }
  el.innerHTML = filtered.map(a => {
    const pic = a.logoDataUrl || a.ownerPicture;
    const avatar = pic
      ? `<img class="admin-account-avatar" src="${escapeHtml(pic)}" alt="">`
      : `<div class="admin-account-avatar admin-account-avatar-fallback">${escapeHtml((a.name || '?').trim()[0] || '?')}</div>`;
    return `
      <div class="admin-account-row">
        ${avatar}
        <div class="admin-account-main">
          <div class="admin-account-name">${escapeHtml(a.name)}</div>
          <div class="admin-account-owner">${escapeHtml(a.ownerName || '')} · ${escapeHtml(a.ownerEmail || '')}</div>
        </div>
        <span class="admin-account-tag">${escapeHtml(BUSINESS_TYPE_LABELS[a.businessType] || a.businessType)}</span>
        <span class="admin-account-tag admin-account-tag-billing">${escapeHtml(BILLING_MODEL_LABELS[a.billingModel] || a.billingModel)}</span>
        <div class="admin-account-stat">
          <span class="admin-account-stat-value">${fmtCurrency(a.sales)}</span>
          <span class="admin-account-stat-label">מכירות</span>
        </div>
        <div class="admin-account-stat">
          <span class="admin-account-stat-value">${fmtCurrency(a.profit)}</span>
          <span class="admin-account-stat-label">רווח</span>
        </div>
      </div>
    `;
  }).join('');
}

function renderFindings(containerId, findings) {
  const el = document.getElementById(containerId);
  const open = (findings || []).filter(f => !f.resolvedAt);
  if (open.length === 0) {
    el.innerHTML = '<li class="admin-findings-empty">אין ממצאים פתוחים כרגע</li>';
    return;
  }
  el.innerHTML = open.map(f => `
    <li class="admin-finding" data-id="${f.id}">
      <div class="admin-finding-body">
        <span class="admin-finding-title">${escapeHtml(f.title)}</span>
        <span class="admin-severity admin-severity-${f.severity}">${escapeHtml(SEVERITY_LABELS[f.severity] || f.severity)}</span>
        <div class="admin-finding-detail">${escapeHtml(f.detail || '')}</div>
      </div>
      <button type="button" class="btn btn-ghost admin-resolve-btn" data-id="${f.id}">סימון כטופל</button>
    </li>
  `).join('');
  el.querySelectorAll('.admin-resolve-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true;
      try {
        await fetchJson(`/api/admin-findings/${btn.dataset.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ resolved: true })
        });
        await loadFindings();
      } catch (e) { alert(e.message); btn.disabled = false; }
    });
  });
}

function renderIdeaBoard(ideas) {
  const board = document.getElementById('ideaBoard');
  board.innerHTML = STATUS_ORDER.map(status => {
    const items = (ideas || []).filter(i => i.status === status);
    return `
      <div class="admin-board-col">
        <div class="admin-board-col-title">${STATUS_LABELS[status]} (${items.length})</div>
        ${items.map(i => `
          <div class="admin-idea-card admin-priority-${i.priority}" data-id="${i.id}">
            <div class="admin-idea-title">${escapeHtml(i.title)}</div>
            ${i.description ? `<div class="admin-idea-desc">${escapeHtml(i.description)}</div>` : ''}
            <div class="admin-idea-actions">
              <select class="admin-idea-status-select" data-id="${i.id}">
                ${STATUS_ORDER.map(s => `<option value="${s}" ${s === i.status ? 'selected' : ''}>${STATUS_LABELS[s]}</option>`).join('')}
              </select>
              <button type="button" class="admin-idea-delete" data-id="${i.id}">מחיקה</button>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }).join('');

  board.querySelectorAll('.admin-idea-status-select').forEach(sel => {
    sel.addEventListener('change', async () => {
      try {
        await fetchJson(`/api/admin-product/${sel.dataset.id}`, {
          method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: sel.value })
        });
        await loadProduct();
      } catch (e) { alert(e.message); }
    });
  });
  board.querySelectorAll('.admin-idea-delete').forEach(btn => {
    btn.addEventListener('click', async () => {
      if (!confirm('למחוק את הרעיון?')) return;
      try {
        await fetchJson(`/api/admin-product/${btn.dataset.id}`, { method: 'DELETE' });
        await loadProduct();
      } catch (e) { alert(e.message); }
    });
  });
}

async function loadOverview() {
  const data = await fetchJson('/api/admin-overview');
  renderOverview(data);
}

async function loadAccounts() {
  const data = await fetchJson('/api/admin-accounts');
  renderAccounts(data.accounts);
}

async function loadFindings() {
  const data = await fetchJson('/api/admin-findings?category=privacy');
  renderFindings('privacyFindings', data.findings);
}

async function loadProduct() {
  const data = await fetchJson('/api/admin-product');
  renderIdeaBoard(data.ideas);
}

async function loadAll() {
  await Promise.all([loadOverview(), loadAccounts(), loadFindings(), loadProduct()]);
  document.getElementById('adminUpdatedAt').textContent = `עודכן לאחרונה: ${new Date().toLocaleTimeString('he-IL')}`;
}

document.getElementById('ideaForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const title = document.getElementById('ideaTitle').value.trim();
  if (!title) return;
  const description = document.getElementById('ideaDescription').value.trim();
  const priority = document.getElementById('ideaPriority').value;
  try {
    await fetchJson('/api/admin-product', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, description, priority })
    });
    document.getElementById('ideaForm').reset();
    document.getElementById('ideaPriority').value = 'medium';
    await loadProduct();
  } catch (e2) { alert(e2.message); }
});

document.getElementById('adminRefreshBtn').addEventListener('click', loadAll);
document.getElementById('grafanaLiveRefresh').addEventListener('click', loadGrafanaLive);
document.getElementById('accountsSearch').addEventListener('input', filterAccounts);
document.getElementById('accountsTypeFilter').addEventListener('change', filterAccounts);

async function fetchMe() {
  const res = await fetch('/api/me');
  return res.json();
}

async function bootstrapApp() {
  const signedOut = document.getElementById('adminSignedOut');
  const denied = document.getElementById('adminDenied');
  const content = document.getElementById('adminContent');

  const me = await fetchMe();
  if (window.renderAuth) window.renderAuth(me.user);

  if (!me.user) {
    signedOut.hidden = false;
    denied.hidden = true;
    content.hidden = true;
    return;
  }

  if (!me.user.isSuperAdmin) {
    signedOut.hidden = true;
    denied.hidden = false;
    content.hidden = true;
    return;
  }

  signedOut.hidden = true;
  denied.hidden = true;
  content.hidden = false;
  await loadAll();
  await loadGrafanaLive();
}
window.bootstrapApp = bootstrapApp;

bootstrapApp();
