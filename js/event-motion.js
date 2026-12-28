// Movement on an event's public page, the same on every one: names rise into place, sections come in as they're reached, and texts
// light up with the scroll. Also measures the lines that must fill the page's width. Runs before the page is drawn, so that what is
// about to come in isn't seen first. Without it, or for people who asked for less movement, everything is simply there.
(function () {
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const moves = !calm && !('edit' in root.dataset);
  if (moves) root.classList.add('moves');

  // The size a line needs to fill its column follows from how wide it is at the size it has now (.fit in css/event.css).
  function fit() {
    for (const el of document.querySelectorAll('.fit')) {
      const inner = el.querySelector('.rise') || el, size = parseFloat(getComputedStyle(el).fontSize);
      const range = document.createRange();
      range.selectNodeContents(inner);
      const box = range.getBoundingClientRect(), wide = getComputedStyle(el).writingMode === 'horizontal-tb' ? box.width : box.height;
      if (wide > 0 && size > 0) el.style.setProperty('--w', (wide / size).toFixed(3));
    }
    // In an art direction all lines of the name are of one size, which the longest of them decides.
    const hero = document.querySelector('.is-art .hero'), lines = hero ? [...hero.querySelectorAll('h1 .fit')].map(el => { const word = el.querySelector('.rise') || el, was = el.style.cssText; el.style.cssText += ';width:max-content;text-align-last:auto;letter-spacing:inherit'; word.style.whiteSpace = 'pre'; const wide = word.getBoundingClientRect().width / parseFloat(getComputedStyle(el).fontSize); el.style.cssText = was; word.style.whiteSpace = ''; return wide; }) : [];
    if (lines.length && Math.max(...lines) > 0) { hero.style.setProperty('--longest', (Math.max(...lines) * 1.01).toFixed(3)); hero.style.setProperty('--total', (lines.reduce((sum, w) => sum + w, 0) + 0.25 * (lines.length - 1)).toFixed(3)); }
  }

  // Words of a text that light up one after the other while it crosses the screen.
  const lit = [];
  function split(el) {
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), nodes = [], words = [];
    while (walk.nextNode()) nodes.push(walk.currentNode);
    for (const node of nodes) {
      const out = document.createDocumentFragment();
      for (const piece of node.data.split(/(\s+)/)) {
        if (!piece.trim()) { out.append(piece); continue; }
        const word = document.createElement('span');
        word.className = 'word';
        word.textContent = piece;
        words.push(word);
        out.append(word);
      }
      node.replaceWith(out);
    }
    lit.push({ el, words });
  }
  let waiting = false;
  function scrolled() {
    waiting = false;
    const high = innerHeight;
    for (const { el, words } of lit) {
      const box = el.getBoundingClientRect(), share = (high * 0.85 - box.top) / (box.height + high * 0.3), until = share * words.length;
      words.forEach((word, i) => word.classList.toggle('is-lit', i < until));
    }
  }

  // Sheets that cover each other: one that's taller than the window is read to its end first, and only then stays for the next one.
  function measure() {
    if ('edit' in root.dataset) return;
    const watch = new ResizeObserver(seen => { for (const { target } of seen) target.style.setProperty('--tall', `${target.offsetHeight}px`); });
    document.querySelectorAll('.p-sheets .cell').forEach(cell => watch.observe(cell));
    root.classList.add('stacks');
  }

  // The days, hours, minutes and seconds that are left, by the clock in Israel, where the event is. The editor puts new elements in their
  // place, so it's looked for each time.
  function countdown() {
    const row = document.querySelector('.left[data-until]');
    if (!row) return;
    const wall = Date.parse(`${row.dataset.until}Z`), at = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Jerusalem', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(wall).map(p => [p.type, +p.value]));
    const left = Math.floor((wall - (Date.UTC(at.year, at.month - 1, at.day, at.hour, at.minute) - wall) - Date.now()) / 1000);
    row.hidden = !(left > 0);
    if (row.hidden) return;
    for (const [key, n] of Object.entries({ days: Math.floor(left / 86400), hours: Math.floor(left / 3600) % 24, minutes: Math.floor(left / 60) % 60, seconds: left % 60 })) row.querySelector(`[data-left="${key}"]`).textContent = String(n).padStart(2, '0');
  }

  function start() {
    fit();
    measure();
    countdown();
    setInterval(countdown, 1000);
    document.fonts?.ready.then(fit);
    document.fonts?.addEventListener?.('loadingdone', fit);
    if (!moves) return;
    document.querySelectorAll('.l-light .written').forEach(split);
    const watch = new IntersectionObserver(entries => {
      for (const { target, isIntersecting } of entries) if (isIntersecting) { target.classList.add('is-in'); watch.unobserve(target); }
    }, { rootMargin: '0px 0px -12% 0px' });
    // Each thing comes in on its own, a moment after the one before it in the same row.
    for (const list of document.querySelectorAll('.part ul:not(.words, .run ul)')) [...list.children].forEach((item, i) => item.style.setProperty('--turn', i % 4));
    document.querySelectorAll('.part, .cell, .strips, .part li').forEach(el => watch.observe(el));
    // A row that's pulled aside is there with all of its cards, or each would appear only once it was pulled in.
    document.querySelectorAll('.l-reel ul').forEach(row => new IntersectionObserver((seen, me) => { if (seen.some(s => s.isIntersecting)) { [...row.children].forEach(li => li.classList.add('is-in')); me.disconnect(); } }).observe(row));
    addEventListener('scroll', () => { if (!waiting) { waiting = true; requestAnimationFrame(scrolled); } }, { passive: true });
    scrolled();
    requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('is-ready')));
    setTimeout(() => root.classList.add('is-done'), 2200);
    // Whatever was passed is there, also when the phone skipped over it: a jump by a link, or coming back to the middle of the page.
    const sweep = () => document.querySelectorAll('.part:not(.is-in), .cell:not(.is-in), .strips:not(.is-in), .part li:not(.is-in)').forEach(el => { if (el.getBoundingClientRect().top < innerHeight * 0.9) el.classList.add('is-in'); });
    addEventListener('pageshow', sweep);
    addEventListener('scrollend', sweep);
    addEventListener('hashchange', () => setTimeout(sweep, 700));
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start); else start();
  window.EventMotion = { fit };
})();
