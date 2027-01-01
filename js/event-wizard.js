// Creating an event in two steps: the producer gives a name, a logo, a flyer and ticket rounds;
// the flyer is read, and what was found comes back filled in to check. Saving makes the event and
// its public page together. Also here: the box about the site on the event's own page. Loaded after dashboard.js.
(function () {
  const $ = id => document.getElementById(id);
  const form = $('eventWizardForm');
  const reviewForm = $('eventReviewForm');
  let lastRules = '', templates = []; // templates: the library's (js/event-templates.js)
  let flyer = null, logo = null, reading = null, run = 0;

  const flyerZone = setupImageDropzone({ inputId: 'wizardFlyerInput', placeholderId: 'wizardFlyerPlaceholder', previewId: 'wizardFlyerPreview', imgId: 'wizardFlyerImg', removeBtnId: 'wizardFlyerRemove' });
  const logoZone = setupImageDropzone({ inputId: 'wizardLogoInput', placeholderId: 'wizardLogoPlaceholder', previewId: 'wizardLogoPreview', imgId: 'wizardLogoImg', removeBtnId: 'wizardLogoRemove' });
  $('wizardFlyerRemove').addEventListener('click', () => { flyer = null; $('wizardFlyerUse').hidden = true; });
  $('wizardLogoRemove').addEventListener('click', () => setLogo(null));

  function setLogo(value) {
    logo = value;
    $('wizardBrandField').hidden = !!logo;
  }

  async function chosen(input, use) {
    const file = input.files[0];
    if (!file) return;
    try { await use(file); } catch { input.value = ''; alert('לא ניתן היה לפתוח את התמונה. נסו קובץ JPG או PNG.'); }
  }
  $('wizardFlyerInput').addEventListener('change', e => chosen(e.target, async file => { flyer = await Flyer.prepare(file); flyerZone.showPreview(flyer.cover); $('wizardFlyerUse').hidden = false; }));
  $('wizardLogoInput').addEventListener('change', e => chosen(e.target, async file => { setLogo(await Flyer.logo(file)); logoZone.showPreview(logo); }));

  // ---------- Keywords: typed with commas, or added from the suggestions ----------
  const SUGGESTED = ['טכנו', 'טראנס', 'האוס', 'היפ הופ', 'ג׳אז', 'פסטיבל', 'מסיבה', 'טבע', 'חוף', 'יוקרתי', 'אינטימי', 'פרוע', 'צבעוני', 'מינימליסטי', 'אומנות', 'קולינרי', 'משפחתי', 'צעיר'];
  const wordsIn = () => EventPage.cleanWords(form.keywords.value.split(/[,\n]/));
  function showWords() {
    const words = wordsIn();
    $('wizardWordsCount').textContent = words.length ? `${words.length} מתוך 10` : '';
    $('wizardWordChips').innerHTML = SUGGESTED.map(word => `<button type="button" class="word-chip" aria-pressed="${words.includes(word)}"${words.length >= 10 && !words.includes(word) ? ' disabled' : ''}>${word}</button>`).join('');
  }
  form.keywords.addEventListener('input', showWords);
  $('wizardWordChips').addEventListener('click', e => {
    const word = e.target.closest('button')?.textContent, words = wordsIn();
    if (!word) return;
    form.keywords.value = (words.includes(word) ? words.filter(w => w !== word) : [...words, word]).join(', ');
    showWords();
    [...$('wizardWordChips').children].find(b => b.textContent === word)?.focus();
  });

  const rounds = setupRoundLines($('wizardRounds'), $('wizardAddRound'));

  window.openEventWizard = function () {
    run++;
    form.reset();
    reviewForm.reset();
    flyer = reading = null;
    flyerZone.reset();
    $('wizardFlyerUse').hidden = true;
    showWords();
    logoZone.reset();
    form.producerName.value = currentBusiness?.name || '';
    setLogo(currentBusiness?.logo_data_url || null);
    if (logo) logoZone.showPreview(logo);
    rounds.clear();
    $('wizardRoundsSection').hidden = !perms.fullAccess;
    if (perms.fullAccess) rounds.add();
    setBusy(false);
    // Most producers use the same rules every time.
    lastRules = fetch('/api/event-pages').then(res => (res.ok ? res.json() : {})).then(data => { templates = data.templates || []; return data.rules || ''; }).catch(() => '');
    openModal('eventWizard');
  };

  function setBusy(on) {
    $('wizardNext').disabled = on;
    $('wizardNext').textContent = on ? (flyer ? 'קוראים את הפלייר' : 'מכינים את האתר') : 'המשך';
    $('wizardReading').hidden = !on;
  }

  form.addEventListener('submit', async e => {
    e.preventDefault();
    const mine = ++run;
    let note = 'הכנו אתר מוכן עם טקסטים לדוגמה. שנו כאן מה שצריך, ואת העיצוב בוחרים אחר כך בעורך.';
    reading = null;
    const words = wordsIn();
    if (flyer || words.length) {
      setBusy(true);
      const answer = await Flyer.read(flyer, words);
      setBusy(false);
      if (mine !== run || !modals.eventWizard.classList.contains('open')) return; // closed meanwhile
      reading = answer.reading;
      if (flyer) note = reading ? 'מילאנו את מה שמצאנו בפלייר. בדקו במיוחד את התאריך והשעה.' : Flyer.WHY[answer.reason] || Flyer.WHY.failed;
      else if (reading) note = 'כתבנו טקסטים ובחרנו עיצוב לפי מילות המפתח. מלאו את פרטי האירוע.';
    }
    const r = reading || {};
    $('reviewNote').textContent = note;
    reviewForm.reset();
    for (const name of ['title', 'date', 'endDate', 'time', 'endTime', 'location', 'tagline', 'description', 'minAge']) reviewForm.elements[name].value = r[name] || '';
    $('reviewArtists').innerHTML = '';
    // A finished page from the start: texts that fit any event until the producer writes better ones.
    if ((r.description || '').length < 60) reviewForm.elements.description.value = [r.description, EventPage.blurb(r.title, words)].filter(Boolean).join('\n\n');
    reviewForm.elements.rules.value = (await lastRules) || EventPage.RULES;
    (r.artists || []).forEach(addArtist);
    await offerLogo(r.logoBox);
    openModal('eventReview');
  });

  // A logo found on the flyer is offered only when there isn't one already.
  async function offerLogo(box) {
    let found = null;
    if (!logo && box && flyer) found = await Flyer.logo(flyer.flyer, box).catch(() => null);
    $('reviewLogo').hidden = !found;
    if (found) $('reviewLogoImg').src = found;
    $('reviewLogoUse').checked = !!found;
  }

  function addArtist(artist = {}) {
    $('reviewArtists').insertAdjacentHTML('beforeend', `<div class="review-artist">
      <input type="text" data-name dir="auto" aria-label="שם האמן" placeholder="שם האמן" value="${escapeHtml(artist.name || '')}">
      <input type="time" data-time aria-label="שעת הופעה" value="${escapeHtml(artist.startTime || '')}">
      <button type="button" class="quote-line-remove" aria-label="הסרת אמן" title="הסרת אמן">✕</button>
      <input type="text" data-note dir="auto" aria-label="שורה מתחת לשם" placeholder="שורה מתחת לשם (לא חובה)" value="${escapeHtml(artist.note || '')}"></div>`);
  }
  $('reviewAddArtist').addEventListener('click', () => { addArtist(); $('reviewArtists').lastElementChild.querySelector('[data-name]').focus(); });
  $('reviewArtists').addEventListener('click', e => e.target.closest('.quote-line-remove')?.parentElement.remove());
  $('reviewBack').addEventListener('click', () => openModal('eventWizard'));

  reviewForm.addEventListener('submit', async e => {
    e.preventDefault();
    const value = name => reviewForm.elements[name].value.trim();
    if (!value('date')) { alert('יש לבחור תאריך.'); return; }
    if (value('endDate') && value('endDate') < value('date')) { alert('היום האחרון מוקדם מיום ההתחלה.'); return; }
    if ((value('endDate') || value('date')) < todayISO() && !await askConfirm('התאריך כבר עבר, ולכן אי אפשר יהיה להזמין כרטיסים בדף.', { title: 'ליצור את האירוע?', okLabel: 'יצירה' })) return;
    const button = $('reviewSave');
    button.disabled = true;
    try {
      // In the flyer's style, or with the flyer itself on the page. Without a reading, the page still wears its colors.
      const design = Flyer.design(flyer, reading, { use: form.flyerUse.value, words: wordsIn(), templates });
      const res = await fetch('/api/event-pages', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: value('title'), date: value('date'), time: value('time'), location: value('location'), description: value('description'),
          producerName: form.producerName.value.trim(), slug: reading?.slug,
          logoDataUrl: logo || (!$('reviewLogo').hidden && $('reviewLogoUse').checked ? $('reviewLogoImg').src : null),
          flyerDataUrl: flyer?.flyer || null, coverDataUrl: flyer?.cover || null,
          rounds: rounds.read(), design: { ...design, brandName: form.brandName.value },
          artists: [...$('reviewArtists').children].map(row => ({ name: row.querySelector('[data-name]').value.trim(), note: row.querySelector('[data-note]').value.trim(), startTime: row.querySelector('[data-time]').value })),
          details: { tagline: value('tagline'), endDate: value('endDate'), endTime: value('endTime'), minAge: value('minAge'), extraText: value('extraText'), extraTitle: value('extraTitle'), rules: value('rules') }
        })
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { alert(errorText(data, res.status === 413 ? 'התמונות גדולות מדי. בחרו פלייר או לוגו קטנים יותר.' : 'האירוע לא נוצר. בדקו את החיבור ונסו שוב.')); return; }
      await fetchJobs();
      await fetchAllJobRounds();
      closeModals();
      renderAll();
      showPage('jobs');
      openProjectPage(data.jobId);
    } catch {
      alert('האירוע לא נוצר. בדקו את החיבור ונסו שוב.');
    } finally {
      button.disabled = false;
    }
  });

  // ---------- The box about the site, on the event's own page ----------
  const box = $('eventPageBox');
  let shown = null; // { jobId, page }
  const pageUrl = page => `${location.origin}/e/${page.slug}`;

  document.addEventListener('event-detail:open', async e => {
    const { jobId } = e.detail;
    shown = { jobId, page: null };
    box.hidden = !perms.canEdit && !perms.fullAccess;
    if (box.hidden) { document.dispatchEvent(new CustomEvent('my-link:show', { detail: { jobId, box } })); return; } // js/event-links.js
    box.innerHTML = '<h4>דף המכירה</h4><p class="empty-hint">טוענים את הדף</p>';
    const res = await fetch(`/api/event-pages?jobId=${jobId}`).catch(() => null);
    if (shown.jobId !== jobId) return;
    if (!res?.ok) { box.innerHTML = '<h4>דף המכירה</h4><p class="empty-hint">הדף לא נטען. צאו מהאירוע ופתחו אותו שוב.</p>'; return; }
    shown.page = (await res.json()).page;
    render();
  });

  function render() {
    const page = shown.page;
    if (!page) {
      box.innerHTML = `<h4>דף המכירה</h4><p class="empty-hint">לאירוע הזה עוד אין דף שבו קונים כרטיסים.</p>
        ${perms.canEdit ? '<button type="button" class="btn btn-primary btn-full" data-page-action="create">יצירת דף מכירה</button>' : ''}`;
      return;
    }
    const url = pageUrl(page);
    box.innerHTML = `<div class="event-page-head"><h4>דף המכירה</h4><span class="job-status-tag${page.published ? ' is-done' : ''}">${page.published ? 'באוויר' : 'טיוטה'}</span></div>
      <a class="event-page-link" href="${escapeHtml(url)}" target="_blank" rel="noopener" dir="ltr">${escapeHtml(url.replace(/^https?:\/\//, ''))}</a>
      ${page.published ? '' : '<p class="empty-hint">פתחו את הקישור ובדקו את הדף. אחרים יראו אותו רק אחרי הפרסום.</p>'}
      <div class="card-actions event-page-actions">
        ${cardAction('linkOut', 'צפייה', { href: url, external: true })}
        ${perms.canEdit ? cardAction('edit', 'עיצוב', { href: `/event-editor.html?event=${shown.jobId}` }) : ''}
        ${page.published ? `<button type="button" class="card-action" data-page-action="share">${ICONS.share}<span>שיתוף</span></button>
        <button type="button" class="card-action" data-page-action="copy">${ICONS.link}<span>העתקה</span></button>` : ''}
      </div>
      <button type="button" class="event-links-open" data-page-action="links">${ICONS.link}<span><strong>קישורים למעקב</strong><small>לאנשי צוות ולפרסום, עם כניסות והזמנות מכל קישור</small></span></button>
      ${!perms.canEdit ? '' : page.published
        ? '<button type="button" class="link-btn" data-page-action="unpublish">הורדת הדף מהאוויר</button>'
        : '<button type="button" class="btn btn-primary btn-full" data-page-action="publish">פרסום הדף</button>'}`;
  }

  async function save(body) {
    const { jobId } = shown;
    const res = await fetch(`/api/event-pages?jobId=${jobId}`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }).catch(() => null);
    const data = await res?.json().catch(() => ({}));
    if (!res?.ok) { alert(errorText(data, 'השינוי לא נשמר. נסו שוב.')); return; }
    if (shown.jobId !== jobId) return;
    shown.page = data.page;
    render();
    // The event's card links to the page from the moment there is one.
    const job = state.jobs.find(j => j.id === jobId);
    if (job && job.pageSlug !== data.page.slug) { job.pageSlug = data.page.slug; renderAll(); }
  }

  box.addEventListener('click', async e => {
    const button = e.target.closest('[data-page-action]');
    if (!button) return;
    const action = button.dataset.pageAction;
    if (action === 'links') { document.dispatchEvent(new CustomEvent('event-links:open', { detail: { jobId: shown.jobId } })); return; } // js/event-links.js
    if (action === 'share' || action === 'copy') {
      const url = pageUrl(shown.page);
      if (action === 'share' && navigator.share) { navigator.share({ title: shown.page.event.title, url }).catch(() => {}); return; }
      try { await navigator.clipboard.writeText(url); button.querySelector('span').textContent = 'הועתק'; } catch { prompt('העתיקו את הקישור:', url); }
      return;
    }
    const examples = shown.page.design.sections.filter(s => s.on && s.sample).map(s => EventPage.SECTIONS[s.key]);
    if (action === 'publish' && examples.length &&
      !await askConfirm(`בחלקים האלה עוד יש דוגמאות שלנו: ${examples.join(', ')}. הקונים לא יראו אותם עד שתשנו או תאשרו אותם בעיצוב הדף.`, { title: 'פרסום הדף', okLabel: 'פרסום' })) return;
    if (action === 'publish' && !shown.page.rounds.length &&
      !await askConfirm('עוד אין סבבי כרטיסים, ולכן אי אפשר יהיה להזמין. לפרסם בכל זאת?', { title: 'פרסום הדף', okLabel: 'פרסום' })) return;
    if (action === 'unpublish' && !await askConfirm('מי שיפתח את הקישור לא יראה את הדף ולא יוכל להזמין. כרטיסים שכבר אושרו נשארים תקפים.', { title: 'הורדת הדף מהאוויר', okLabel: 'הורדה', danger: true })) return;
    button.disabled = true;
    await save(action === 'create' ? {} : { published: action === 'publish' });
    if (button.isConnected) button.disabled = false;
  });

  // ---------- One order, with everything the buyer filled in ----------
  document.addEventListener('order:open', async e => {
    const body = $('orderDetailBody');
    body.innerHTML = '<p class="empty-hint">טוענים את ההזמנה</p>';
    openModal('orderDetail');
    const res = await fetch(`/api/ticket-orders/${e.detail.id}`).catch(() => null);
    if (!res?.ok) { body.innerHTML = '<p class="empty-hint">ההזמנה לא נטענה. נסו שוב.</p>'; return; }
    const { order: o } = await res.json();
    const rows = [
      ['כרטיס', `${o.categoryName || ''}, ${formatCurrency(o.grossAmountCents / 100)}`],
      ...(o.platformFeeCents ? [['לתשלום', `${formatExact((o.grossAmountCents + o.platformFeeCents) / 100)}, כולל ${formatExact(o.platformFeeCents / 100)} דמי רכישה אונליין`]] : []), ['טלפון', o.buyerPhone], ['אימייל', o.buyerEmail],
      ['אינסטגרם', o.buyerInstagram], ['תאריך לידה', o.buyerBirthDate ? o.buyerBirthDate.split('-').reverse().map(Number).join('.') : ''], ['גיל', o.buyerAge], ['מגדר', GENDER_LABELS[o.buyerGender]],
      [/^P/.test(o.buyerIdNumber || '') ? 'מספר דרכון' : 'תעודת זהות', (o.buyerIdNumber || '').replace(/^P/, '')], ['קוד הנחה', o.couponCode], ['הגיע דרך', o.cameFrom]
    ].filter(([, value]) => value);
    const link = o.ticketPath ? location.origin + o.ticketPath : null;
    body.innerHTML = `<h4 class="order-detail-name">${escapeHtml(o.buyerName || 'ללא שם')}</h4>
      <dl class="order-detail">${rows.map(([name, value]) => `<div><dt>${name}</dt><dd><bdi>${escapeHtml(value)}</bdi></dd></div>`).join('')}</dl>
      ${link && o.buyerPhone && ['pending', 'confirmed'].includes(o.status) ? `<a class="btn btn-primary btn-full" target="_blank" rel="noopener" href="https://wa.me/${toWhatsappPhone(o.buyerPhone)}?text=${encodeURIComponent(o.status === 'confirmed' ? `הכרטיס שלך אושר: ${link}` : `מצב ההזמנה שלך: ${link}`)}">${o.status === 'confirmed' ? 'שליחת הכרטיס בוואטסאפ' : 'שליחת הקישור להזמנה בוואטסאפ'}</a>` : ''}`;
  });
})();
