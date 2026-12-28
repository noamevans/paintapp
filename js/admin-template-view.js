// How a page template is shown in admin.html: as a finished site of a made-up event, whole and live or as a small still picture.
// Shared by the rating (js/admin-templates.js) and the library (js/admin-library.js), which tell each other about changes through `changed`.
const TemplateView = (() => {
  const T = EventTemplates, P = EventPage, EVENTS = Object.keys(T.EVENTS);
  const eventFor = t => EVENTS[parseInt(String(t.id).slice(2, 8), 16) % EVENTS.length] || EVENTS[0]; // always the same one for the same template
  // In the template's own colors on its own event, and on another event in that one's colors, as it'll be with a flyer.
  const html = (t, event = eventFor(t), own = event === eventFor(t)) => P.documentHtml(T.sample(t, event, own), { live: false });
  function fit(stage, view) {
    const frame = stage?.querySelector('iframe');
    if (!frame) return;
    const wide = view === 'phone' ? 390 : 1280, scale = Math.min(1, stage.clientWidth / wide);
    Object.assign(frame.style, { width: `${wide}px`, height: `${stage.clientHeight / scale}px`, transform: `scale(${scale})`, left: `${(stage.clientWidth - wide * scale) / 2}px` });
  }
  const views = view => `<div class="tpl-view" role="group" aria-label="תצוגה"><button type="button" data-view="phone" aria-pressed="${view === 'phone'}">טלפון</button><button type="button" data-view="computer" aria-pressed="${view === 'computer'}">מחשב</button></div>`;
  const send = (path, method, body) => fetchJson(`/api/admin-templates${path}`, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) });
  // Small pictures are real pages without scripts. Only those in view exist, or a long library would be too much for a phone.
  const watch = new IntersectionObserver(seen => { for (const { target, isIntersecting } of seen) { if (!isIntersecting) { target.replaceChildren(); continue; } if (target.firstChild || !target.template) continue; const frame = document.createElement('iframe'); frame.setAttribute('sandbox', 'allow-same-origin'); frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1; frame.srcdoc = html(target.template); frame.style.transform = `scale(${target.clientWidth / 1280})`; target.append(frame); } }, { rootMargin: '200px' });
  const picture = (box, t) => { box.template = t; watch.observe(box); };
  const changed = { tell: from => document.dispatchEvent(new CustomEvent('templates-changed', { detail: from })), hear: (me, fn) => document.addEventListener('templates-changed', e => { if (e.detail !== me) fn(); }) };
  const by = { ai: 'Claude', mix: 'האפליקציה' };
  return { EVENTS, eventFor, html, fit, views, send, picture, changed, by, first: () => (matchMedia('(max-width: 700px)').matches ? 'phone' : 'computer') };
})();
