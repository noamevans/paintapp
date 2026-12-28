// What Claude saw in the pictures of new templates (api/_lib/template-camera.js): the ones it rejected, and the reference pictures that it
// compares with. Drawn under the grading by js/admin-templates.js.
const TemplateLooks = (() => {
  const T = EventTemplates, P = EventPage, V = TemplateView, box = document.getElementById('looksPanel');
  let data = null, said = '', busy = false, again = () => {};
  const list = found => found.map(f => `<li><b>${T.PARTS[f.part] || ''}</b> ${escapeHtml(f.what)}</li>`).join('');
  // Beside the template that's being rated.
  const note = t => { const { seen: look } = t; return !look ? '' : `<details class="look-note"><summary>Claude: <b dir="ltr">${look.score}/10</b>${look.asked ? ', נפסלה והוחזרה' : look.fixed ? ', אחרי תיקון' : ''}</summary>${look.fixed ? `<p>מה תוקן:</p><ul>${list(look.fixed)}</ul>` : ''}${look.found.length ? `<ul>${list(look.found)}</ul>` : ''}</details>`; };
  // How many are being looked at, and when it'll happen.
  function status({ checking, camera, ai }) {
    if (!checking) return '';
    return `<p class="look-status" role="status">${checking === 1 ? 'תבנית אחת' : `${checking} תבניות`} בבדיקה של Claude לפני שהן מגיעות אליכם. ${camera.start ? 'זה לוקח כמה דקות.' : 'הבדיקה רצה כל שלוש שעות.'}${camera.start && ai ? ' <button type="button" class="btn btn-ghost btn-sm" data-look-now>לבדוק עכשיו</button>' : ''}</p>`;
  }
  const styleName = key => (key ? P.ART[key] : 'לכל הסגנונות');
  function draw() {
    const open = [...box.querySelectorAll('details')].map(d => d.open), { rejected, references, camera, ai } = data;
    box.innerHTML = `<details class="tpl-more"${open[0] ? ' open' : ''}><summary>מה Claude פסל (${rejected.length})</summary><p class="admin-panel-hint">${!ai ? 'הבדיקה תתחיל כש־Claude יחובר.' : camera.at ? 'Claude מסתכל על תמונות של כל תבנית חדשה, מתקן מה שאפשר ופוסל את השאר. פסילה שלו לא נחשבת לדעה שלכם.' : 'הבדיקה עוד לא רצה אף פעם. היא מתחילה אחרי שהשינוי עולה לאוויר.'}</p>
        <ul class="look-list">${rejected.map(t => `<li data-id="${t.id}"><div class="lib-shot"></div><div><strong>${escapeHtml(t.label)}</strong> <b dir="ltr">${t.seen.score}/10</b><ul>${list(t.seen.found)}</ul><button type="button" class="btn btn-ghost btn-sm" data-show="${t.id}">לדרג בכל זאת</button></div></li>`).join('')}</ul></details>
      <details class="tpl-more"${open[1] ? ' open' : ''}><summary>תמונות השראה (${references.length})</summary><p class="admin-panel-hint">Claude משווה כל תבנית חדשה לשתיים מהן. תמונה ששייכת לסגנון תושווה לתבניות מהסגנון הזה. רק אתם ו־Claude רואים אותן.</p>
        <form class="look-add"><label>לאיזה סגנון?<select name="style"><option value="">לכל הסגנונות</option>${Object.entries(P.ART).map(([key, label]) => `<option value="${key}">${label}</option>`).join('')}</select></label>
          <label class="btn btn-primary btn-sm">הוספת תמונות<input type="file" accept="image/*" multiple class="sr-only"${busy ? ' disabled' : ''}></label><span class="admin-panel-hint" role="status">${escapeHtml(said)}</span></form>
        <ul class="look-pictures">${references.map(r => `<li><img src="${escapeHtml(r.thumb)}" alt="" loading="lazy"><span>${escapeHtml(styleName(r.style))}</span><button type="button" class="btn btn-ghost btn-sm" data-forget="${r.id}" aria-label="הסרת התמונה: ${escapeHtml(styleName(r.style))}">הסרה</button></li>`).join('')}</ul></details>`;
    box.querySelectorAll('.look-list > li').forEach((li, i) => V.picture(li.querySelector('.lib-shot'), rejected[i]));
  }
  // Pictures are made small here, before they're sent.
  async function small(file, long, limit) {
    const image = await createImageBitmap(file, { imageOrientation: 'from-image' }), canvas = document.createElement('canvas'), pen = canvas.getContext('2d');
    for (let side = long, quality = 0.82; ; side *= 0.8, quality = 0.7) {
      const scale = Math.min(1, side / Math.max(image.width, image.height));
      canvas.width = Math.max(1, Math.round(image.width * scale)); canvas.height = Math.max(1, Math.round(image.height * scale));
      pen.fillStyle = '#fff'; pen.fillRect(0, 0, canvas.width, canvas.height); pen.drawImage(image, 0, 0, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/jpeg', quality);
      if (url.length < limit || side < 80) return url;
    }
  }
  box.addEventListener('change', async e => {
    if (e.target.type !== 'file') return;
    const files = [...e.target.files], style = box.querySelector('[name="style"]').value;
    let added = 0;
    busy = true;
    for (const file of files) {
      said = `מוסיפים ${added + 1} מתוך ${files.length}`; box.querySelector('.look-add [role="status"]').textContent = said;
      try { data.references.unshift((await V.send('', 'POST', { reference: { image: await small(file, 1400, 650 * 1024), thumb: await small(file, 260, 38 * 1024), style } })).reference); added++; } catch { said = ''; break; }
    }
    busy = false;
    said = added === files.length ? (added === 1 ? 'התמונה נוספה.' : `${added} תמונות נוספו.`) : added ? `נוספו רק ${added} מתוך ${files.length}. אפשר לשמור עד 30 תמונות.` : 'התמונה לא נוספה. אפשר לשמור עד 30 תמונות.';
    draw();
  });
  box.addEventListener('click', async e => {
    const d = e.target.closest('button')?.dataset;
    if (!d) return;
    if (d.forget) {
      try { await V.send('', 'POST', { forget: d.forget }); data.references = data.references.filter(r => r.id !== d.forget); said = 'התמונה הוסרה.'; } catch { said = 'ההסרה לא הצליחה. נסו שוב.'; }
      draw();
    } else if (d.show) { try { await V.send(`/${d.show.slice(2)}`, 'PATCH', { show: true }); await again(d.show); } catch { e.target.textContent = 'לא הצליח. ניסיון נוסף'; } }
  });
  return { note, status, show(fresh, reload) { data = fresh; again = reload; draw(); } };
})();
