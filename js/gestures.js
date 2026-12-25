// Swipes and the phone's own back gesture. Loaded last: it only presses what's already on the
// screen (menu buttons, back arrows, closeModals()), so a swipe and a tap always do the same.
//
// Right-to-left: the next tab is on the left, so a finger moving right brings it in, and a
// finger moving left goes to the previous one. A chat, a project or a form closes either way,
// and a form also by pulling it down.
(function () {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');
  const nav = document.getElementById('bottomNav');
  const quickAdd = document.getElementById('quickAddMenu');
  const isPhoneMenu = () => getComputedStyle(nav).flexDirection === 'row';
  const tabs = () => [...nav.querySelectorAll('.bottom-nav-btn')].filter(btn => btn.offsetWidth > 0);

  // ---------- What's open on top, and how it closes ----------
  // Only a full-screen chat has its back arrow showing; on wide screens the list is beside it.
  const chatBack = () => {
    const back = document.getElementById('chatBackBtn');
    return activePage === 'messages' && back.offsetWidth > 0 ? back : null;
  };

  // A form someone typed in doesn't disappear from one stray swipe.
  overlay.addEventListener('input', markTyped);
  overlay.addEventListener('change', markTyped);
  function markTyped(e) {
    if (e.target.form) overlay.dataset.typed = '';
  }
  function leaveForm() {
    if (galleryPhotoId && modals.jobFiles.classList.contains('open')) { showGalleryPhoto(null); return; }
    if (!('typed' in overlay.dataset)) { closeModals(); return; }
    askConfirm('מה שמילאתם לא יישמר.', { title: 'לצאת בלי לשמור?', okLabel: 'יציאה', danger: true })
      .then(ok => { if (ok) closeModals(); });
  }

  function topLayer() {
    if (confirmOverlay.classList.contains('open')) return { el: confirmOverlay.querySelector('.modal'), close: () => closeConfirm(false) };
    if (overlay.classList.contains('open')) return { el: overlay.querySelector('.modal.open'), close: leaveForm, asks: 'typed' in overlay.dataset || !!galleryPhotoId };
    if (!quickAdd.hidden) return { el: quickAdd.querySelector('.quick-add-panel'), close: () => document.getElementById('quickAddCloseBtn').click() };
    return null;
  }
  function openScreen() {
    if (chatBack()) return { el: document.querySelector('.inbox-chat'), close: () => chatBack().click() };
    const page = document.querySelector('.page.active');
    if (activePage === 'project') return { el: page, close: () => showPage('jobs') };
    if (activePage === 'staff') return { el: page, close: () => showPage('home') };
    return null;
  }

  // The phone's back gesture or button closes what's open instead of leaving the app. One spare
  // history entry is enough: it's added when something opens and added again if more is open.
  function keepBackInside() {
    if (!history.state?.layer) history.pushState({ layer: true }, '');
  }
  document.addEventListener('layer:open', keepBackInside);
  window.addEventListener('popstate', () => {
    const open = topLayer() || openScreen();
    if (!open) return;
    open.close();
    if (topLayer() || openScreen()) keepBackInside();
  });

  // ---------- Following a finger ----------
  const slide = (el, x, y) => { el.style.transform = `translate(${x}px, ${y}px)`; };
  function moveTo(el, x, y, opacity, done) {
    const from = { transform: el.style.transform || 'none', opacity: 1 };
    el.style.transform = '';
    if (calm.matches) { done?.(); return; }
    const anim = el.animate([from, { transform: `translate(${x}px, ${y}px)`, opacity }], { duration: 190, easing: 'cubic-bezier(0.3, 0.7, 0.4, 1)', fill: done ? 'forwards' : 'none' });
    if (done) anim.onfinish = () => { done(); anim.cancel(); };
  }
  function comeIn(el, x) {
    if (!el || calm.matches) return;
    el.classList.remove('entering'); // it comes from the side instead
    el.animate([{ transform: `translateX(${x}px)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 320, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' });
  }

  // Something that scrolls sideways, or up from where it is now, needs the finger for itself.
  function scrollsInside(target, root, axis) {
    for (let el = target; el && el !== root.parentElement; el = el.parentElement) {
      if (axis === 'y' ? el.scrollTop > 0 : el.scrollWidth > el.clientWidth + 1 && /auto|scroll/.test(getComputedStyle(el).overflowX)) return true;
    }
    return false;
  }

  let touch = null; // the swipe in progress
  function begin(e) {
    if (touch) cancel(); // a second finger: a pinch, not a swipe
    if (e.touches.length !== 1 || (window.visualViewport?.scale || 1) > 1.01) return;
    const target = e.target;
    if (!(target instanceof Element) || nav.hidden) return; // signed out: nowhere to go
    // Moving the cursor in a field being typed in, and rows with a slide of their own.
    if (target === document.activeElement && target.matches('input, textarea, select')) return;
    if (target.closest('.ticket-swipe-pending, .date-picker-pop, .dash-header')) return;

    const { clientX: x, clientY: y } = e.touches[0];
    const base = { x, y, dx: 0, dy: 0, time: e.timeStamp, target };
    const layer = topLayer();
    if (layer) {
      if (layer.el.contains(target)) touch = { ...base, kind: 'layer', ...layer };
    } else if (nav.contains(target)) {
      if (isPhoneMenu()) touch = { ...base, kind: 'menu' };
    } else if (target.closest('.dash-main')) {
      const screen = openScreen();
      if (screen) touch = { ...base, kind: 'screen', ...screen };
      else if (isPhoneMenu()) touch = { ...base, kind: 'tabs', el: document.querySelector('.page.active') };
    }
  }

  // The first few pixels decide whether this is a swipe or ordinary scrolling.
  function decide() {
    const { dx, dy, kind, el, target } = touch;
    const across = Math.abs(dx), along = Math.abs(dy);
    if (Math.max(across, along) < 9) return null;
    if (across > along * 1.3) {
      if (kind === 'menu') return 'x';
      const taken = scrollsInside(target, el, 'x') || (kind === 'layer' && target.closest('#galleryStage'));
      return taken ? 'none' : 'x';
    }
    const fromTop = kind === 'layer' && (target.closest('.modal-head') || !scrollsInside(target, el, 'y'));
    return fromTop && dy > along * 0.99 ? 'y' : 'none';
  }

  function move(e) {
    if (!touch) return;
    const { clientX, clientY } = e.touches[0];
    touch.dx = clientX - touch.x;
    touch.dy = clientY - touch.y;
    if (!touch.axis) {
      const axis = decide();
      if (!axis) return;
      if (axis === 'none') { touch = null; return; }
      touch.axis = axis;
    }
    if (e.cancelable) e.preventDefault(); // no scrolling, and no click when the finger lifts
    follow(clientX);
  }

  function follow(fingerX) {
    const { kind, dx, dy, el, axis } = touch;
    if (kind === 'menu') {
      const buttons = tabs();
      touch.pick = buttons.reduce((best, btn) => distance(btn, fingerX) < distance(best, fingerX) ? btn : best);
      navGlide.follow(fingerX, touch.pick);
      return;
    }
    if (axis === 'y') { slide(el, 0, Math.max(0, dy)); return; }
    if (kind !== 'tabs') { slide(el, dx, 0); return; }
    const buttons = tabs();
    const now = buttons.findIndex(btn => btn.classList.contains('active'));
    touch.pick = now < 0 ? undefined : buttons[now + (dx > 0 ? 1 : -1)];
    slide(el, touch.pick ? dx : dx * 0.2, 0); // past the last tab it only gives a little
    if (touch.pick) navGlide.between(buttons[now], touch.pick, Math.min(1, Math.abs(dx) / (innerWidth * 0.56)));
    else navGlide.settle();
  }
  function distance(btn, x) {
    const { left, width } = btn.getBoundingClientRect();
    return Math.abs(left + width / 2 - x);
  }

  function end(e) {
    const swipe = touch;
    touch = null;
    if (!swipe?.axis) return;
    const { kind, axis, dx, dy, el, pick } = swipe;
    if (kind === 'menu') {
      if (pick && !pick.classList.contains('active')) pick.click();
      navGlide.settle();
      return;
    }
    const went = axis === 'x' ? Math.abs(dx) : dy;
    const speed = went / Math.max(1, e.timeStamp - swipe.time);
    const enough = went > (axis === 'x' ? innerWidth * 0.28 : 130) || (went > 36 && speed > 0.45);
    if (!enough || (kind === 'tabs' && !pick)) { back(swipe); return; }
    if (swipe.asks) { back(swipe); swipe.close(); return; } // it may stay open, so it doesn't fly off first
    const side = Math.sign(dx);
    const away = axis === 'x' ? [side * innerWidth, 0] : [0, el.offsetHeight];
    moveTo(el, ...away, axis === 'x' ? 0 : 1, () => {
      if (kind === 'tabs') { pick.click(); navGlide.settle(); } else swipe.close();
      if (kind !== 'layer') comeIn(kind === 'screen' && el.matches('.inbox-chat') ? document.querySelector('.inbox-side') : document.querySelector('.page.active'), -side * 70);
    });
  }
  function back({ el }) {
    moveTo(el, 0, 0, 1);
    navGlide.settle();
  }
  function cancel() {
    const swipe = touch;
    touch = null;
    if (!swipe?.axis) return;
    if (swipe.kind === 'menu') navGlide.settle(); else back(swipe);
  }

  // A touch belongs to the element it began on. When a list is redrawn under the finger that
  // element is gone from the page, and the rest of the swipe is only heard on the element itself.
  function heardOnlyHere(target) {
    const gone = handler => e => { if (!target.isConnected) handler(e); };
    const listeners = { touchmove: gone(move), touchend: gone(end), touchcancel: gone(cancel) };
    const stop = () => { for (const type in listeners) target.removeEventListener(type, listeners[type]); };
    for (const type in listeners) target.addEventListener(type, listeners[type], { passive: type !== 'touchmove' });
    for (const type of ['touchend', 'touchcancel']) target.addEventListener(type, stop, { once: true });
  }
  document.addEventListener('touchstart', e => {
    begin(e);
    if (touch) heardOnlyHere(e.target);
  }, { passive: true });
  document.addEventListener('touchmove', move, { passive: false });
  document.addEventListener('touchend', end, { passive: true });
  document.addEventListener('touchcancel', cancel, { passive: true });
})();
