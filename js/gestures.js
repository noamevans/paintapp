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
  const pageOf = name => document.querySelector(`.page[data-page="${name}"]`);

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
    if (activePage === 'project') return { el: page, to: pageOf('jobs'), close: () => showPage('jobs') };
    if (activePage === 'staff') return { el: page, to: pageOf('home'), close: () => showPage('home') };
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
  // While a finger moves, only transforms change: no measuring and no repainting, so it stays
  // smooth on a phone. What has to be measured is measured once, when the swipe starts.
  const slide = (el, x, y) => { el.style.transform = `translate3d(${x}px, ${y}px, 0)`; };
  const setMoving = on => document.body.classList.toggle('is-swiping', on); // pauses the costly effects

  // The page that comes next, put beside this one and moving with it.
  function placeBeside(page, side) {
    if (touch.beside === page && touch.side === side) return;
    putAway(touch.beside);
    touch.beside = page;
    touch.side = side;
    if (!page) return;
    page.classList.add('is-beside');
    page.style.top = `${touch.top}px`;
  }
  function putAway(page) {
    if (!page) return;
    page.classList.remove('is-beside');
    page.style.top = page.style.transform = '';
  }

  // Lets go: everything glides to where it belongs, at about the speed the finger had.
  function glideTo(swipe, x, y, done) {
    const { el, beside, side, dx, dy, axis, speed = 0 } = swipe;
    const width = innerWidth;
    const left = axis === 'x' ? Math.abs(x - dx) : Math.abs(y - dy);
    const duration = calm.matches ? 0 : Math.max(120, Math.min(260, left / Math.max(1.2, speed)));
    const easing = 'cubic-bezier(0.25, 0.8, 0.35, 1)';
    const run = (node, from, to) => node.animate([{ transform: from }, { transform: to }], { duration, easing, fill: 'forwards' });
    const at = (a, b) => `translate3d(${a}px, ${b}px, 0)`;
    const moves = [run(el, el.style.transform || 'none', at(x, y))];
    if (beside) moves.push(run(beside, beside.style.transform, at(x - side * width, 0)));
    settling = () => {
      settling = null;
      done?.();
      moves.forEach(move => move.cancel());
      el.style.transform = '';
      putAway(beside);
      setMoving(false);
      navGlide.settle();
    };
    const finish = settling;
    moves[0].onfinish = () => { if (settling === finish) finish(); };
  }
  let settling = null; // finishes the last swipe at once, if the next one starts before it's done
  function comeIn(el, x) {
    if (!el || calm.matches) return;
    el.animate([{ transform: `translate3d(${x}px, 0, 0)`, opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 220, easing: 'cubic-bezier(0.2, 0.9, 0.3, 1)' });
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
    settling?.();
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
    } else { // anywhere else, also the empty space under a short list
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
      startMoving();
    }
    if (e.cancelable) e.preventDefault(); // no scrolling, and no click when the finger lifts
    follow(clientX);
  }

  function startMoving() {
    setMoving(true);
    const { kind, el } = touch;
    if (kind === 'tabs' || kind === 'menu') {
      navGlide.measure();
      touch.tabs = tabs();
      touch.now = touch.tabs.findIndex(btn => btn.classList.contains('active'));
      if (kind === 'menu') touch.centers = touch.tabs.map(btn => { const box = btn.getBoundingClientRect(); return box.left + box.width / 2; });
    }
    // Pages open at their top, so the next one waits level with the top of the screen.
    if (kind === 'tabs' || touch.to) touch.top = el.offsetTop + window.scrollY;
  }

  let frame = 0;
  function follow(fingerX) {
    if (frame) cancelAnimationFrame(frame);
    const swipe = touch;
    frame = requestAnimationFrame(() => { frame = 0; if (touch === swipe) draw(fingerX); });
  }
  function draw(fingerX) {
    const { kind, dx, dy, el, axis } = touch;
    if (kind === 'menu') {
      const nearest = touch.centers.reduce((best, x, i) => Math.abs(x - fingerX) < Math.abs(touch.centers[best] - fingerX) ? i : best, 0);
      touch.pick = touch.tabs[nearest];
      navGlide.follow(fingerX, touch.pick);
      return;
    }
    if (axis === 'y') { slide(el, 0, Math.max(0, dy)); return; }
    const side = dx > 0 ? 1 : -1;
    if (kind === 'tabs') {
      touch.pick = touch.now < 0 ? undefined : touch.tabs[touch.now + side];
      placeBeside(touch.pick && pageOf(touch.pick.dataset.page), side);
      if (touch.pick) navGlide.between(touch.tabs[touch.now], touch.pick, Math.min(1, Math.abs(dx) / innerWidth));
      else { slide(el, dx * 0.2, 0); navGlide.between(touch.tabs[touch.now], touch.tabs[touch.now], 0); return; } // past the last tab it only gives a little
    } else if (touch.to) placeBeside(touch.to, side);
    slide(el, dx, 0);
    if (touch.beside) slide(touch.beside, dx - side * innerWidth, 0);
  }

  function end(e) {
    const swipe = touch;
    if (swipe?.axis && frame) { cancelAnimationFrame(frame); frame = 0; draw(swipe.x + swipe.dx); } // the last bit of the way
    touch = null;
    if (!swipe?.axis) return;
    const { kind, axis, dx, dy, el, pick } = swipe;
    if (kind === 'menu') {
      setMoving(false);
      navGlide.settle();
      if (pick && !pick.classList.contains('active')) pick.click();
      return;
    }
    const went = axis === 'x' ? Math.abs(dx) : dy;
    swipe.speed = went / Math.max(1, e.timeStamp - swipe.time);
    const enough = went > (axis === 'x' ? innerWidth * 0.28 : 130) || (went > 36 && swipe.speed > 0.45);
    if (!enough || (kind === 'tabs' && !pick)) { back(swipe); return; }
    if (swipe.asks) { back(swipe); swipe.close(); return; } // it may stay open, so it doesn't fly off first
    const side = Math.sign(dx);
    if (kind === 'tabs') navGlide.land(pick);
    glideTo(swipe, axis === 'x' ? side * innerWidth : 0, axis === 'y' ? el.offsetHeight : 0, () => {
      if (kind === 'tabs') pick.click(); else swipe.close();
      document.querySelector('.page.active')?.classList.remove('entering'); // it's already here
      if (kind === 'screen' && !swipe.to) comeIn(document.querySelector('.inbox-side'), -side * 60);
    });
  }
  function back(swipe) {
    if (swipe.tabs?.[swipe.now]) navGlide.land(swipe.tabs[swipe.now]);
    glideTo(swipe, 0, 0);
  }
  function cancel() {
    const swipe = touch;
    touch = null;
    if (!swipe?.axis) return;
    if (swipe.kind === 'menu') { setMoving(false); navGlide.settle(); } else back(swipe);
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
