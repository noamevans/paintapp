// Ordering a ticket on an event's public page, and showing it once the producer approves.
// An order's private key lives in the link's fragment (#ticket=...), which browsers never send
// to a server or to monitoring, and in this browser, so the buyer finds the ticket again here.
(function () {
  const page = JSON.parse(document.getElementById('event-data').textContent);
  const root = document.getElementById('overlay-root');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const price = cents => (cents ? `${(cents / 100).toLocaleString('he-IL', { maximumFractionDigits: 2 })} ₪` : 'חינם');
  const storeKey = `tickets:${page.slug}`;
  const saved = () => { try { return JSON.parse(localStorage.getItem(storeKey)) || []; } catch { return []; } };
  const save = list => { try { localStorage.setItem(storeKey, JSON.stringify(list)); } catch { /* private window: the link still works */ } };
  // The link that this person came through (?via=), so the producer knows where buyers come from. The last one counts, for a month, also when
  // they come back without it. Each browser is counted once for each link.
  const viaKey = `via:${page.slug}`, remember = value => { try { localStorage.setItem(viaKey, JSON.stringify(value)); } catch { /* private window: it still counts for this visit */ } };
  let came = (() => { try { return JSON.parse(localStorage.getItem(viaKey)) || {}; } catch { return {}; } })();
  if (Date.now() - (came.at || 0) > 30 * 864e5) came = { seen: came.seen };
  const via = /^[a-z2-9]{7}$/.exec(new URLSearchParams(location.search).get('via') || '')?.[0];
  if (via) {
    const seen = Array.isArray(came.seen) ? came.seen : [];
    if (!seen.includes(via)) fetch('/api/event-visits', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ slug: page.slug, via }), keepalive: true }).catch(() => {});
    came = { code: via, at: Date.now(), seen: [...new Set([...seen, via])].slice(-30) };
    remember(came);
  }
  const ticketUrl = key => `${location.origin}${location.pathname}#ticket=${key}`;

  function openSheet(title, html) {
    root.innerHTML = `<dialog aria-labelledby="sheet-title"><div class="sheet-head"><h2 id="sheet-title" tabindex="-1" autofocus>${esc(title)}</h2><button type="button" class="close">סגירה</button></div>${html}</dialog>`;
    const dialog = root.firstElementChild;
    dialog.querySelector('.close').addEventListener('click', () => dialog.close());
    dialog.addEventListener('close', () => {
      if (location.hash.startsWith('#ticket=')) history.replaceState(null, '', location.pathname + location.search);
      dialog.remove();
      showMine();
    });
    dialog.showModal();
    return dialog;
  }

  function validIsraeliId(value) {
    const digits = value.padStart(9, '0');
    if (!/^\d{9}$/.test(digits) || digits === '000000000') return false;
    return [...digits].reduce((sum, d, i) => { const n = d * (i % 2 + 1); return sum + (n > 9 ? n - 9 : n); }, 0) % 10 === 0;
  }

  // What an order's price is made of, in the same words as on the tickets (costLine in event-render.js).
  const cost = (ticket, fee) => (fee ? esc(`${price(ticket)} ${page.cost.ticket} + ${price(fee)} ${page.cost.fee}`) : '');

  // The phone's own share sheet, or the link copied where there isn't one. Never the part after #, which may
  // be the key to someone's ticket.
  document.querySelector('[data-share]')?.addEventListener('click', async event => {
    const button = event.currentTarget, url = location.origin + location.pathname;
    const say = text => {
      button.parentElement.querySelector('.share-done')?.remove();
      button.insertAdjacentHTML('afterend', `<span class="share-done ui" role="status">${text}</span>`);
      setTimeout(() => button.parentElement.querySelector('.share-done')?.remove(), 2500);
    };
    try {
      if (navigator.share) await navigator.share({ title: page.title, url });
      else { await navigator.clipboard.writeText(url); say('הקישור הועתק'); }
    } catch (err) {
      if (err.name !== 'AbortError') prompt('העתיקו את הקישור:', url);
    }
  });

  // The menu closes after a choice, on a press anywhere else, and with Escape.
  const menu = document.querySelector('.menu');
  document.addEventListener('click', event => { if (menu?.open && (event.target.closest('.menu a') || !menu.contains(event.target))) menu.open = false; });
  menu?.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !menu.open) return;
    menu.open = false;
    menu.querySelector('summary').focus();
  });

  document.addEventListener('click', event => {
    const button = event.target.closest('[data-round]');
    if (button) openOrder(page.rounds.find(r => r.id === button.dataset.round));
    const mine = event.target.closest('[data-ticket]');
    if (mine) location.hash = `ticket=${mine.dataset.ticket}`;
  });

  function openOrder(round) {
    const dialog = openSheet('הזמנת כרטיס', `
      <form class="order-form" novalidate>
        <p><strong>${esc(round.name)}, ${round.feeCents ? `סך הכול ${price(round.priceCents + round.feeCents)}` : price(round.priceCents)}</strong></p>
        ${round.feeCents ? `<p class="small">${cost(round.priceCents, round.feeCents)}</p>` : ''}
        <p class="small">כל הזמנה היא לאדם אחד. ${page.minAge ? `הכניסה מגיל ${esc(page.minAge)} ומעלה.` : ''}</p>
        <label>שם מלא <input name="buyerName" autocomplete="name" required></label>
        <div class="pair">
          <label>טלפון <input name="buyerPhone" type="tel" inputmode="tel" autocomplete="tel" dir="ltr" required></label>
          <label>תאריך לידה <input name="buyerBirthDate" type="date" autocomplete="bday" min="1900-01-01" max="${new Date().toISOString().slice(0, 10)}" required></label>
        </div>
        <label>אימייל <input name="buyerEmail" type="email" autocomplete="email" dir="ltr" required></label>
        <label>אינסטגרם <input name="buyerInstagram" autocapitalize="none" autocomplete="off" dir="ltr" placeholder="@" required></label>
        <fieldset><legend>מגדר</legend><div class="choices">
          <label><input type="radio" name="buyerGender" value="female"><span>אישה</span></label>
          <label><input type="radio" name="buyerGender" value="male"><span>גבר</span></label></div></fieldset>
        <div><label><span data-id-label>מספר תעודת זהות</span> <input name="idNumber" inputmode="numeric" autocomplete="off" dir="ltr" required></label>
          <label class="check"><input type="checkbox" name="passport"> אין לי תעודת זהות ישראלית, אזין מספר דרכון</label></div>
        <label>קוד הנחה (לא חובה) <input name="couponCode" autocapitalize="characters" autocomplete="off" dir="ltr"></label>
        <label class="trap" aria-hidden="true">אתר <input name="website" tabindex="-1" autocomplete="off"></label>
        <p class="small">הפרטים מועברים אל ${esc(page.producerName)} לצורך אישור ההזמנה והכניסה לאירוע. מספר הזהות נשמר מוצפן, והוא ותאריך הלידה נמחקים 30 יום אחרי האירוע.</p>
        ${page.hasRules ? '<label class="check"><input type="checkbox" name="rules"> <span>קראתי את <a href="#rules" data-rules>תקנון האירוע</a> ואני מסכים לו</span></label>' : ''}
        ${round.priceCents ? `<p class="small">לא תחויבו עכשיו. אחרי שההזמנה תאושר, ${esc(page.producerName)} יסדירו איתכם את התשלום.</p>` : ''}
        <p class="form-error" role="alert" hidden></p>
        <button class="buy" type="submit">שליחת ההזמנה</button>
      </form>`);
    const form = dialog.querySelector('form');
    form.passport.addEventListener('change', () => {
      form.querySelector('[data-id-label]').textContent = form.passport.checked ? 'מספר דרכון' : 'מספר תעודת זהות';
      form.idNumber.inputMode = form.passport.checked ? 'text' : 'numeric';
    });
    // The rules open right here, so nothing already typed is lost.
    form.querySelector('[data-rules]')?.addEventListener('click', event => {
      event.preventDefault();
      if (form.querySelector('.rules-text')) { form.querySelector('.rules-text').remove(); return; }
      const text = document.createElement('p');
      text.className = 'small rules-text';
      text.textContent = page.rules || document.querySelector('.rules p').textContent;
      form.elements.rules.closest('label').after(text);
    });
    const errorBox = form.querySelector('.form-error');
    const fail = (message, field) => {
      errorBox.textContent = message;
      errorBox.hidden = false;
      if (field) { field.setAttribute('aria-invalid', 'true'); field.focus(); }
    };
    form.addEventListener('input', event => event.target.removeAttribute('aria-invalid'));
    form.addEventListener('submit', async event => {
      event.preventDefault();
      errorBox.hidden = true;
      const text = name => form.elements[name].value.trim();
      const missing = [['buyerName', 'שם מלא'], ['buyerPhone', 'טלפון'], ['buyerBirthDate', 'תאריך לידה'], ['buyerEmail', 'אימייל'], ['buyerInstagram', 'אינסטגרם']].find(([name]) => !text(name));
      if (missing) return fail(`חסר: ${missing[1]}.`, form.elements[missing[0]]);
      if (text('buyerPhone').replace(/\D/g, '').length < 9) return fail('מספר הטלפון לא מלא.', form.buyerPhone);
      if (!form.buyerBirthDate.checkValidity()) return fail('תאריך הלידה לא תקין.', form.buyerBirthDate); // the age itself is checked by the server
      if (!form.buyerEmail.checkValidity()) return fail('כתובת האימייל לא תקינה.', form.buyerEmail);
      if (!form.elements.buyerGender.value) return fail('יש לבחור מגדר.', form.querySelector('[name="buyerGender"]'));
      if (!text('idNumber')) return fail(form.passport.checked ? 'חסר מספר דרכון.' : 'חסר מספר תעודת זהות.', form.idNumber);
      if (!form.passport.checked && !validIsraeliId(text('idNumber'))) return fail('מספר תעודת הזהות לא תקין. בדקו שהקלדתם את כל 9 הספרות.', form.idNumber);
      if (form.elements.rules && !form.elements.rules.checked) return fail('כדי להזמין צריך לאשר את תקנון האירוע.', form.elements.rules);
      const submit = form.querySelector('[type="submit"]');
      submit.disabled = true;
      submit.textContent = 'שולחים';
      try {
        const res = await fetch('/api/event-orders', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            slug: page.slug, ticketCategoryId: round.id, passport: form.passport.checked, rulesAccepted: !!form.elements.rules?.checked, buyerGender: form.elements.buyerGender.value,
            ...Object.fromEntries(['buyerName', 'buyerPhone', 'buyerBirthDate', 'buyerEmail', 'buyerInstagram', 'idNumber', 'couponCode', 'website'].map(name => [name, text(name)])),
            via: came.code
          })
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return fail(/[\u0590-\u05FF]/.test(data.error || '') ? data.error : 'ההזמנה לא נשלחה. בדקו את החיבור ונסו שוב.');
        save([...saved(), { key: data.key, name: text('buyerName'), round: round.name }]);
        location.hash = `ticket=${data.key}`;
      } catch {
        fail('ההזמנה לא נשלחה. בדקו את החיבור ונסו שוב.');
      } finally {
        submit.disabled = false;
        submit.textContent = 'שליחת ההזמנה';
      }
    });
  }

  const STATES = {
    pending: ['ההזמנה התקבלה', 'ההזמנה מחכה לאישור. כשתאושר, הכרטיס יופיע כאן, בקישור הזה. שמרו אותו.'],
    confirmed: ['הכרטיס שלך', 'מראים את הקוד בכניסה.'],
    denied: ['ההזמנה לא אושרה', 'המפיק לא אישר את ההזמנה הזו.'],
    cancelled: ['ההזמנה בוטלה', 'הכרטיס כבר לא תקף.'],
    refunded: ['ההזמנה בוטלה והוחזר התשלום', 'הכרטיס כבר לא תקף.']
  };
  async function openTicket(key) {
    let data;
    try {
      const res = await fetch('/api/event-orders', { headers: { 'X-Ticket-Key': key } });
      if (res.status === 404) { openSheet('הכרטיס לא נמצא', '<p>בדקו שהקישור הועתק במלואו.</p>'); return; }
      if (!res.ok) throw new Error('failed');
      data = (await res.json()).order;
    } catch {
      openSheet('הכרטיס לא נטען', '<p>בדקו את החיבור לאינטרנט ופתחו את הקישור שוב.</p>');
      return;
    }
    const [title, text] = STATES[data.status] || STATES.pending, ready = data.tickets.length && data.event;
    if (ready && !document.querySelector('link[href="/css/ticket.css"]')) document.head.insertAdjacentHTML('beforeend', '<link rel="stylesheet" href="/css/ticket.css">');
    const dialog = openSheet(title, ready ? `<div class="pass">${EventTicket.ticketsHtml(data.event, data.tickets.map(t => ({ ...t, buyerName: data.buyerName, categoryName: data.categoryName })))}<p>${text}</p><button type="button" class="buy" data-keep>שמירת הקישור לכרטיס</button></div>` : `<div class="pass">
      <strong>${esc(data.buyerName)}</strong><p>${esc(page.title)}, ${esc(data.categoryName)}, ${price(data.grossAmountCents + data.feeCents)}</p>${data.feeCents ? `<p class="small">${cost(data.grossAmountCents, data.feeCents)}</p>` : ''}
      <p>${text}</p>
      ${data.status === 'pending' ? '<button type="button" class="buy" data-keep>שמירת הקישור לכרטיס</button>' : ''}</div>`);
    if (ready) { dialog.classList.add('is-ticket'); dialog.style.cssText = EventTicket.colors(data.event.look); }
    dialog.querySelector('[data-keep]')?.addEventListener('click', async event => {
      const url = ticketUrl(key);
      const button = event.currentTarget;
      try {
        if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: `הכרטיס שלי: ${page.title}`, url });
        else { await navigator.clipboard.writeText(url); button.textContent = 'הקישור הועתק'; }
      } catch (err) {
        if (err.name !== 'AbortError') prompt('העתיקו את הקישור:', url);
      }
    });
  }

  // Tickets ordered from this browser, right on the page.
  function showMine() {
    document.querySelectorAll('.my-ticket').forEach(el => el.remove());
    document.querySelector('.intro').insertAdjacentHTML('beforeend', saved().map(t =>
      `<div class="my-ticket ui"><span>${esc(t.name)}, ${esc(t.round)}</span><button type="button" class="buy" data-ticket="${esc(t.key)}">להזמנה שלי</button></div>`).join(''));
  }

  function followHash() {
    const key = /^#ticket=([\w-]{20,64})$/.exec(location.hash)?.[1];
    if (key) openTicket(key);
  }
  window.addEventListener('hashchange', followHash);
  showMine();
  followHash();
})();
