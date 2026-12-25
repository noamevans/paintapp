// The app's movement, in one place. Loaded before js/dashboard.js, which calls countTo() and
// paintBurst(). Everything here is decoration: with "reduce motion" on, values simply change.
(function (root) {
  const calm = window.matchMedia('(prefers-reduced-motion: reduce)');

  // Rolls a number from what it shows now to a new value. `format` turns the number into text.
  const running = new WeakMap();
  function countTo(el, value, format = String) {
    const from = running.get(el)?.value ?? 0;
    cancelAnimationFrame(running.get(el)?.frame);
    const state = { value, frame: 0 };
    running.set(el, state);
    if (from === value || calm.matches || !el.offsetParent) { el.textContent = format(value); return; }
    const start = performance.now();
    const step = now => {
      const t = Math.min(1, Math.max(0, (now - start) / 550));
      el.textContent = format(t === 1 ? value : Math.round(from + (value - from) * (1 - (1 - t) ** 4)));
      if (t < 1) state.frame = requestAnimationFrame(step);
    };
    state.frame = requestAnimationFrame(step);
  }

  // Drops of paint, for the moments worth it: a task ticked off, a project finished, a quote approved.
  function paintBurst(x = innerWidth / 2, y = innerHeight / 2, amount = 16) {
    if (calm.matches || !document.body.animate) return;
    const colors = ['#5b4dff', '#ff8f1f', '#e545c8', '#22c7e8', '#20c98a'];
    for (let i = 0; i < amount; i++) {
      const drop = document.createElement('i');
      const size = 6 + Math.random() * 10;
      drop.className = 'paint-drop';
      drop.style.cssText = `left:${x - size / 2}px;top:${y - size / 2}px;width:${size}px;height:${size}px;background:${colors[i % colors.length]}`;
      document.body.append(drop);
      const angle = (i / amount) * Math.PI * 2 + Math.random() * 0.5;
      const reach = 45 + Math.random() * 70;
      const dx = Math.cos(angle) * reach, dy = Math.sin(angle) * reach;
      drop.animate([
        { transform: 'translate(0, 0) scale(0.3)', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(1)`, opacity: 1, offset: 0.45, easing: 'ease-in' },
        { transform: `translate(${dx * 1.15}px, ${dy + 70}px) scale(0.2)`, opacity: 0 }
      ], { duration: 750 + Math.random() * 250, easing: 'cubic-bezier(0.1, 0.8, 0.3, 1)' }).onfinish = () => drop.remove();
    }
  }

  // One highlight that glides to whichever button is chosen, in the menu and in every switch.
  function glide(container, chosen) {
    const thumb = document.createElement('span');
    thumb.className = 'glide';
    thumb.setAttribute('aria-hidden', 'true');
    container.prepend(thumb);
    let placed = false;
    const place = () => {
      if (container.classList.contains('is-dragging')) return; // a finger is moving it (js/gestures.js)
      const target = container.querySelector(chosen);
      const visible = target && target.offsetWidth > 0;
      thumb.style.opacity = visible ? 1 : 0;
      if (!visible) { placed = false; return; }
      // The first time it just appears where it belongs, instead of flying in from the corner.
      if (!placed) { thumb.style.transition = 'none'; }
      thumb.style.width = `${target.offsetWidth}px`;
      thumb.style.height = `${target.offsetHeight}px`;
      thumb.style.transform = `translate(${target.offsetLeft}px, ${target.offsetTop}px)`;
      if (!placed) { thumb.getBoundingClientRect(); thumb.style.transition = ''; placed = true; }
    };
    const sizes = new ResizeObserver(place);
    sizes.observe(container);
    for (const button of container.querySelectorAll('button')) {
      sizes.observe(button);
      new MutationObserver(place).observe(button, { attributes: true, attributeFilter: ['class', 'aria-pressed', 'hidden'] });
    }
    return place;
  }
  // The menu's highlight while a finger moves it: along the bar, or part of the way to the next tab.
  // The places are measured once, when a swipe starts: measuring on every move is what stutters.
  let places = new Map();
  const navGlide = {
    measure() {
      places = new Map([...nav.querySelectorAll('.bottom-nav-btn')].map(btn => [btn, { left: btn.offsetLeft, top: btn.offsetTop, width: btn.offsetWidth }]));
      places.bar = nav.getBoundingClientRect().left + nav.clientLeft;
      const lefts = [...places.values()].filter(place => place.width).map(place => place.left);
      places.first = Math.min(...lefts);
      places.last = Math.max(...lefts);
      nav.classList.add('is-dragging');
    },
    put(left, under) {
      if (places.under !== under) {
        places.under?.classList.remove('is-under');
        under.classList.add('is-under');
        places.under = under;
      }
      nav.querySelector('.glide').style.transform = `translate3d(${left}px, ${places.get(under).top}px, 0)`;
    },
    follow(fingerX, under) {
      this.put(Math.min(places.last, Math.max(places.first, fingerX - places.bar - places.get(under).width / 2)), under);
    },
    between(from, to, t) {
      const a = places.get(from).left, b = places.get(to).left;
      this.put(a + (b - a) * t, t > 0.5 ? to : from);
    },
    land(on) { // lets go of the highlight; it glides the rest of the way together with the page
      nav.classList.add('is-landing');
      this.put(places.get(on).left, on);
    },
    settle() {
      if (!nav.classList.contains('is-dragging')) return;
      nav.classList.remove('is-dragging', 'is-landing');
      nav.querySelectorAll('.is-under').forEach(btn => btn.classList.remove('is-under'));
      places.under = null;
      placeNav();
    }
  };
  document.querySelectorAll('.segmented').forEach(el => glide(el, '[aria-pressed="true"]'));
  const nav = document.getElementById('bottomNav');
  const placeNav = nav ? glide(nav, '.bottom-nav-btn.active') : null; // the admin page has no menu

  // A soft light under the pointer (or the finger) on the surfaces that respond to it.
  document.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') lightUp(e); }, { passive: true });
  document.addEventListener('pointerdown', lightUp, { passive: true });
  function lightUp(e) {
    const surface = e.target.closest?.('.job-card, .today');
    if (!surface) return;
    const box = surface.getBoundingClientRect();
    surface.style.setProperty('--light-x', `${e.clientX - box.left}px`);
    surface.style.setProperty('--light-y', `${e.clientY - box.top}px`);
  }

  // The page that opens gets .entering for a moment, so its content arrives in order. Lists
  // that re-render later (after an edit, say) don't replay it.
  let entering;
  function enterPage(page) {
    if (!page || calm.matches) return;
    clearTimeout(entering);
    document.querySelectorAll('.page.entering').forEach(el => el.classList.remove('entering'));
    page.classList.add('entering');
    entering = setTimeout(() => page.classList.remove('entering'), 700);
  }

  Object.assign(root, { countTo, paintBurst, enterPage, navGlide });
})(window);
