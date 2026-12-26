// What the app asks the Claude API for, what it costs and how close it is to the limits (admin.html). The numbers come from
// api/_lib/ai-usage.js. Loaded after admin.js, whose fetchJson and escapeHtml it uses.
(function () {
  const panel = document.getElementById('aiUsage');
  const usd = n => `$${n >= 100 ? Math.round(n).toLocaleString('en-US') : n && n < 0.01 ? n.toFixed(4) : n.toFixed(2)}`;
  const count = n => new Intl.NumberFormat('he-IL', { notation: n >= 1e6 ? 'compact' : 'standard', maximumFractionDigits: 1 }).format(n);
  const day = iso => `${Number(iso.slice(8))}.${Number(iso.slice(5, 7))}`;
  const REASONS = { 'spend-limit': 'הגענו לתקרת ההוצאה ב־Anthropic', 'rate-limit': 'יותר מדי בקשות בדקה', timeout: 'לא הייתה תשובה בזמן', failed: 'הבקשה נכשלה' };
  const LIMITS = { requests: 'בקשות', 'input-tokens': 'טוקנים נכנסים', 'output-tokens': 'טוקנים יוצאים' };
  let measure = 'usd', data = null;

  const card = (label, value, sub = '') => `<div class="admin-card"><div class="admin-card-label">${label}</div><div class="admin-card-value"><bdi>${value}</bdi></div>${sub ? `<div class="ai-sub">${sub}</div>` : ''}</div>`;
  const meter = (label, share, text) => `<li><div><span>${label}</span><span><bdi>${text}</bdi></span></div><div class="ai-meter${share >= 0.8 ? ' is-high' : ''}" role="img" aria-label="${Math.round(share * 100)} אחוז"><i style="inline-size:${Math.min(100, Math.max(share * 100, share ? 1 : 0))}%"></i></div></li>`;
  function chart() {
    const top = Math.max(...data.days.map(d => d[measure])), say = d => `${day(d.day)}: ${usd(d.usd)}, ${count(d.requests)} בקשות`;
    return `<div class="ai-chart" dir="ltr"><span class="ai-top">${top ? (measure === 'usd' ? usd(top) : count(top)) : ''}</span><div class="ai-bars" role="img" aria-label="30 הימים האחרונים. הפירוט בטבלה שמתחת.">${data.days.map(d => `<span class="ai-day" data-say="${escapeHtml(say(d))}"><i style="block-size:${top ? Math.max(d[measure] / top * 100, d[measure] ? 2 : 0) : 0}%"></i></span>`).join('')}</div><div class="ai-ends"><span>${day(data.days[0].day)}</span><span>היום</span></div></div>`;
  }
  function draw() {
    const { month, today, all, budgetUsd: budget, limits } = data, over = budget && month.usd >= budget;
    const warnings = [
      !data.configured && 'Claude לא מחובר: חסר ANTHROPIC_API_KEY ב־Vercel. קריאת פליירים, עריכה עם AI ותבניות של Claude כבויות.',
      over ? 'התקציב החודשי נוצל. בקשות ל־Claude עצורות עד תחילת החודש הבא או עד שתגדילו אותו.' : budget && month.usd >= budget * 0.8 && `נוצלו ${Math.round(month.usd / budget * 100)}% מהתקציב החודשי.`,
      data.failures.some(f => f.status === 'spend-limit') && 'Anthropic עצרו בקשות השבוע כי החשבון הגיע לתקרת ההוצאה שלו.',
      data.cappedToday > 0 && `${data.cappedToday} עסקים הגיעו היום למכסה של ${data.dailyCap} שימושים.`
    ].filter(Boolean);
    panel.innerHTML = `${warnings.length ? `<ul class="ai-warnings">${warnings.map(w => `<li>${escapeHtml(w)}</li>`).join('')}</ul>` : ''}
      <div class="admin-cards-grid ai-cards">${card('הוצאה החודש', usd(month.usd), `בקצב הזה ${usd(month.expectedUsd)} עד סוף החודש`)}${card('בקשות החודש', count(month.requests), month.failed ? `${count(month.failed)} נכשלו` : 'אף אחת לא נכשלה')}${card('היום', usd(today.usd), `${count(today.requests)} בקשות`)}${card('מחיר ממוצע לבקשה', month.requests ? usd(month.usd / month.requests) : 'אין נתונים', month.usualSeconds ? `תשובה תוך ${month.usualSeconds} שניות` : '')}${card('סה״כ מאז ההתחלה', usd(all.usd), `${count(all.requests)} בקשות. בחודש שעבר ${usd(data.lastMonthUsd)}`)}</div>
      <div class="ai-head"><h3>30 הימים האחרונים</h3><div class="tpl-view" role="group" aria-label="מה מוצג"><button type="button" data-measure="usd" aria-pressed="${measure === 'usd'}">הוצאה</button><button type="button" data-measure="requests" aria-pressed="${measure === 'requests'}">בקשות</button></div></div>
      ${chart()}<p class="ai-say admin-panel-hint" aria-live="off"></p>
      <div class="ai-columns"><div><h3>על מה, החודש</h3>${data.uses.length ? `<table class="ai-table"><thead><tr><th>שימוש</th><th>בקשות</th><th>עלות</th></tr></thead><tbody>${data.uses.map(u => `<tr><td>${escapeHtml(u.name)}<small dir="ltr">${escapeHtml(u.model)}</small></td><td>${count(u.requests)}</td><td><bdi>${usd(u.usd)}</bdi></td></tr>`).join('')}</tbody></table>` : '<p class="admin-panel-hint">עוד לא היו בקשות החודש.</p>'}</div>
        <div><h3>מי משתמש הכי הרבה</h3>${data.businesses.length ? `<table class="ai-table"><thead><tr><th>עסק</th><th>בקשות</th><th>עלות</th></tr></thead><tbody>${data.businesses.map(b => `<tr><td>${escapeHtml(b.name)}</td><td>${count(b.requests)}</td><td><bdi>${usd(b.usd)}</bdi></td></tr>`).join('')}</tbody></table>` : '<p class="admin-panel-hint">עוד אף עסק החודש.</p>'}</div></div>
      <div class="ai-columns"><div><h3>תקציב חודשי</h3>${budget ? `<ul class="ai-meters">${meter('נוצל', month.usd / budget, `${usd(month.usd)} / ${usd(budget)}`)}</ul>` : '<p class="admin-panel-hint">לא הוגדר. כשמגדירים, בקשות ל־Claude נעצרות כשהוא נגמר, והאפליקציה ממשיכה לעבוד בלעדיו.</p>'}
          <form class="ai-budget" id="aiBudget"><label>דולרים בחודש <input name="usd" type="number" min="1" max="100000" step="1" inputmode="decimal" dir="ltr" value="${budget ?? ''}"></label><button type="submit" class="btn btn-ghost btn-sm">שמירה</button>${budget ? '<button type="button" class="btn btn-ghost btn-sm" data-no-budget>בלי תקציב</button>' : ''}</form><p class="admin-panel-hint" id="aiBudgetSaid" role="status"></p></div>
        <div><h3>מגבלות</h3>${limits ? `<ul class="ai-meters">${Object.entries(limits.limits).map(([kind, l]) => meter(`${LIMITS[kind]} בדקה`, 1 - l.left / l.limit, `${count(l.limit - l.left)} / ${count(l.limit)}`)).join('')}</ul><p class="admin-panel-hint">כמו שהיה בבקשה האחרונה, ${new Date(limits.at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}.</p>` : '<p class="admin-panel-hint">יופיעו אחרי הבקשה הראשונה.</p>'}
          <p class="admin-panel-hint">לכל עסק ${data.dailyCap} שימושים ביום. תקרת ההוצאה החודשית של Anthropic תלויה ברמת החשבון: ${data.tiers.map(t => `<bdi>${t.name} $${t.usd.toLocaleString('en-US')}</bdi>`).join(', ')}. <a href="https://platform.claude.com/spending/spend-limits" target="_blank" rel="noopener">התקרה והיתרה שלכם ב־Anthropic</a></p></div></div>
      ${data.failures.length ? `<details class="tpl-more"><summary>תקלות מהשבוע האחרון</summary><ul class="ai-failures">${data.failures.map(f => `<li>${escapeHtml(REASONS[f.status] || REASONS.failed)}${f.http && f.status === 'failed' ? ` (${Number(f.http)})` : ''}, ${escapeHtml(f.use)}, ${new Date(f.at).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' })}</li>`).join('')}</ul></details>` : ''}
      <details class="tpl-more"><summary>פירוט לפי ימים</summary><table class="ai-table"><thead><tr><th>יום</th><th>בקשות</th><th>עלות</th></tr></thead><tbody>${[...data.days].reverse().filter(d => d.requests).map(d => `<tr><td>${day(d.day)}</td><td>${count(d.requests)}</td><td><bdi>${usd(d.usd)}</bdi></td></tr>`).join('') || '<tr><td colspan="3">אין עדיין</td></tr>'}</tbody></table></details>
      <p class="admin-panel-hint">${data.since ? `נספר מ־${new Date(data.since).toLocaleDateString('he-IL')}, לפי` : 'נספר לפי'} הטוקנים שבכל תשובה והמחירון של Anthropic, לפני מע״מ. החיוב עצמו מופיע אצלם.</p>`;
  }
  async function load() {
    try { data = await fetchJson('/api/admin-ai'); draw(); } catch { panel.innerHTML = '<p class="admin-panel-hint">הנתונים לא נטענו. ייתכן שצריך להריץ את עדכון מסד הנתונים. <button type="button" class="btn btn-ghost btn-sm" data-reload>ניסיון נוסף</button></p>'; }
  }
  async function budget(value) {
    let said = value === null ? 'אין תקציב' : 'התקציב נשמר';
    try { data = await fetchJson('/api/admin-ai', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ usd: value }) }); draw(); } catch (err) { said = /[א-ת]/.test(err.message) ? err.message : 'לא נשמר. נסו שוב.'; }
    document.getElementById('aiBudgetSaid').textContent = said;
  }
  panel.addEventListener('submit', e => { e.preventDefault(); const value = Number(e.target.elements.usd.value); if (value > 0) budget(value); });
  panel.addEventListener('click', e => {
    const d = e.target.closest('button')?.dataset;
    if (!d) return;
    if (d.measure) { measure = d.measure; draw(); panel.querySelector(`[data-measure="${measure}"]`).focus(); } else if ('noBudget' in d) budget(null); else if ('reload' in d) load();
  });
  const tell = e => { const bar = e.target.closest('.ai-day'), line = panel.querySelector('.ai-say'); if (line) line.textContent = bar ? bar.dataset.say : ''; };
  panel.addEventListener('pointerover', tell);
  panel.addEventListener('pointerdown', tell);
  document.getElementById('adminRefreshBtn').addEventListener('click', () => { if (data) load(); });
  new IntersectionObserver((seen, watch) => { if (seen.some(s => s.isIntersecting)) { watch.disconnect(); load(); } }, { rootMargin: '300px' }).observe(document.getElementById('aiSection'));
})();
