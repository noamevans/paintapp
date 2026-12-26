// Draws an event's public page (/e/<name>) as HTML. The server sends it to visitors and the
// editor (js/event-editor.js) draws the same thing while the producer changes it, so what they
// see there is what buyers get. Nothing here touches the network or the page it runs in.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EventPage = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // Every `title` font has Hebrew letters; `latin` draws English ones where a closer match to flyers
  // exists. They're only for headings: reading text stays plain. `wide` is how wide an average
  // capital and an average Hebrew letter are, for titles that fill their line; hebrewScale evens out
  // fonts whose Hebrew is much smaller than their English.
  const FONTS = {
    modern: { label: 'מודרני', wide: [0.69, 0.54], title: 'Rubik', weight: 800, body: 'Rubik' },
    clean: { label: 'נקי', wide: [0.65, 0.53], title: 'Heebo', weight: 800, body: 'Heebo' },
    heavy: { label: 'כבד', wide: [0.65, 0.49], title: 'Secular One', weight: 400, body: 'Assistant' },
    poster: { label: 'פוסטר צר', wide: [0.48, 0.33], latin: 'Anton', title: 'Karantina', weight: 700, body: 'Assistant', scale: 1.15, hebrewScale: 1.5 },
    groovy: { label: 'פסיכדלי', wide: [0.64, 0.49], latin: 'Bagel Fat One', title: 'Fredoka', weight: 700, body: 'Rubik', scale: 1.1 },
    classic: { label: 'קלאסי', wide: [0.69, 0.48], title: 'Suez One', weight: 400, body: 'Assistant' },
    elegant: { label: 'אלגנטי', wide: [0.68, 0.36], title: 'Bellefair', weight: 400, body: 'Assistant', scale: 1.12 },
    book: { label: 'ספרותי', wide: [0.67, 0.46], title: 'Frank Ruhl Libre', weight: 700, body: 'Assistant' },
    rounded: { label: 'עגול', wide: [0.62, 0.49], title: 'Fredoka', weight: 700, body: 'Fredoka' },
    hand: { label: 'כתב יד', wide: [0.34, 0.29], title: 'Amatic SC', weight: 700, body: 'Assistant', scale: 1.4 },
    glitch: { label: 'גליץ׳', wide: [0.7, 0.55], title: 'Rubik Glitch', weight: 400, body: 'Rubik' },
    paint: { label: 'צבע נוזל', wide: [0.7, 0.55], title: 'Rubik Wet Paint', weight: 400, body: 'Rubik' },
    wide: { label: 'רחב', wide: [0.89, 0.55], latin: 'Unbounded', latinWeight: 800, title: 'Rubik', weight: 900, body: 'Rubik', scale: 0.86 },
    grunge: { label: 'מחוספס', wide: [0.7, 0.55], title: 'Rubik Dirt', weight: 400, body: 'Rubik' },
    bubble: { label: 'בועות', wide: [0.7, 0.55], title: 'Rubik Bubbles', weight: 400, body: 'Rubik' },
    block: { label: 'בלוק', wide: [0.85, 0.85], title: 'Rubik Mono One', weight: 400, body: 'Rubik', scale: 0.78 }
  };
  // How the page opens. print: the flyer's artwork and lettering, redrawn, across the whole page.
  // frame: a giant title over framed artwork. split: text beside framed artwork. type: lettering
  // alone, with the flyer's objects around it. poster: the flyer itself next to the text.
  const HEROES = { print: 'איור מלא', frame: 'כותרת ומסגרת', split: 'חצי חצי', type: 'טיפוגרפי', poster: 'פלייר בצד' };
  // Every section can be laid out in a few ways.
  const LAYOUTS = {
    lineup: { poster: 'פוסטר', tiers: 'לפי גודל', list: 'רשימה', cards: 'כרטיסיות' },
    about: { text: 'פשוט', lead: 'פתיח גדול', split: 'כותרת בצד', box: 'במסגרת' },
    tickets: { list: 'רשימה', cards: 'זה לצד זה', stubs: 'כרטיסים' },
    extra: { text: 'פשוט', words: 'מילים גדולות', split: 'כותרת בצד', box: 'במסגרת' },
    location: { text: 'פשוט', split: 'כותרת בצד', box: 'במסגרת' },
    rules: { small: 'אותיות קטנות', columns: 'שני טורים', fold: 'נפתח בלחיצה' }
  };
  const TONES = { page: 'רקע הדף', alt: 'גוון קרוב', accent: 'צבע ראשי', accent2: 'צבע שני', invert: 'הפוך' };
  // The line where one background meets another, drawn over 1200 by 60.
  const EDGES = { straight: 'ישר', wave: 'גל', slant: 'אלכסון', peaks: 'הרים', zigzag: 'זיגזג', steps: 'מדרגות', drip: 'טפטוף', arcs: 'קשתות' };
  const FRAMES = { card: 'מלבן', arch: 'קשת', circle: 'עיגול', cut: 'פינות חתוכות' };
  const THEMES = { match: 'צבעי הפלייר', dark: 'כהה', light: 'בהיר' };
  const ALIGNS = { start: 'ימין', center: 'מרכז', end: 'שמאל' };
  const SHAPES = { sharp: 'ישרות', soft: 'מעוגלות', round: 'עגולות' };
  const TEXTURES = { none: 'חלק', grain: 'גרעיני', lines: 'פסים' };
  const EFFECTS = { none: 'בלי', glow: 'הילה', shadow: 'צל חד' };
  const BRANDS = { producer: 'שם ההפקה', event: 'שם האירוע' }; // what the top bar says when there's no logo
  // Single things a producer can take off the page. Rules, prices and the minimum age aren't here:
  // buyers have to see those.
  const ELEMENTS = {
    brand: 'לוגו או שם למעלה', topBuy: 'כפתור כרטיסים למעלה', buyBar: 'פס כרטיסים למטה בטלפון', tagline: 'שורת משנה', when: 'תאריך ושעה', place: 'מקום',
    pieces: 'קישוטים מהפלייר', scene: 'נוף בתחתית הדף', notes: 'שורה מתחת לשם האמן', times: 'שעות הופעה', links: 'קישורים של אמנים', footer: 'שם ההפקה בתחתית'
  };
  const SECTIONS = { lineup: 'ליינאפ', about: 'על האירוע', tickets: 'כרטיסים', extra: 'טקסט נוסף (דוכנים וכו׳)', location: 'איך מגיעים', rules: 'תקנון' };
  const PALETTE = { bg: '#1b1230', text: '#ffffff', accent: '#ff5c8a', accent2: '#ffc24b' };

  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const pick = (options, value, fallback) => (typeof value === 'string' && Object.hasOwn(options, value) ? value : fallback);
  const isHex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

  const between = (value, min, max, fallback) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);
  // Which parts of the flyer are redrawn (js/flyer.js), as shares of its size. The opening strip goes
  // from the top down to heroBottom; margin is what a phone may cut from each of its sides; hasTitle
  // says the event's name is written in it. main is the central artwork, without text. The scenery
  // goes from sceneTop to the bottom edge. prints says which drawings exist, with their proportions.
  function cleanArt(input) {
    const a = input && typeof input === 'object' ? input : {};
    const box = b => ({ x: between(b?.x, 0, 1, 0), y: between(b?.y, 0, 1, 0), width: between(b?.width, 0.01, 1, 0), height: between(b?.height, 0.01, 1, 0) });
    const main = box(a.main);
    const prints = {};
    for (const key of PRINTS) if (between(a.prints?.[key], 0.05, 20, 0)) prints[key] = between(a.prints[key], 0.05, 20, 0);
    return {
      ratio: between(a.ratio, 0.3, 4, 1.4), heroBottom: between(a.heroBottom, 0.08, 1, 0.4), margin: between(a.margin, 0, 0.2, 0), hasTitle: a.hasTitle === true,
      sceneTop: between(a.sceneTop, 0.3, 1, 1), main: main.width && main.height ? main : null,
      pieces: (Array.isArray(a.pieces) ? a.pieces : []).slice(0, 4).map(box).filter(p => p.width && p.height), prints
    };
  }

  // The drawings: flat shapes, light to dark, each a color and a path on a grid ten times finer than
  // the picture. Only colors and path letters and numbers come through, because it all becomes SVG.
  const PRINTS = ['hero', 'main', 'scene', 'piece0', 'piece1', 'piece2', 'piece3'];
  function cleanPrints(input) {
    const out = {};
    for (const key of PRINTS) {
      const p = input?.[key];
      if (!p || !Array.isArray(p.layers)) continue;
      const layers = p.layers.slice(0, 12).filter(l => isHex(l?.[0]) && typeof l[1] === 'string' && l[1].length < 900000 && /^[MlZ\d\s-]+$/.test(l[1])).map(l => [l[0], l[1]]);
      const w = Math.round(between(p.w, 8, 4000, 0)), h = Math.round(between(p.h, 8, 4000, 0));
      if (layers.length && w && h) out[key] = { w, h, layers };
    }
    return out;
  }
  const printSvg = p => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${p.w * 10} ${p.h * 10}" width="${p.w}" height="${p.h}">${p.layers.map(([color, d]) => `<path fill="${color}" fill-rule="evenodd" d="${d}"/>`).join('')}</svg>`;

  // Whatever is stored or sent, only known choices and real colors come out: these values end up in CSS.
  function cleanDesign(input) {
    const d = input && typeof input === 'object' ? input : {};
    const palette = {};
    for (const key of Object.keys(PALETTE)) palette[key] = isHex(d.palette?.[key]) ? d.palette[key].toLowerCase() : PALETTE[key];
    const sections = [];
    // The rules can move and change their look, but not be hidden: buyers agree to them.
    const section = (key, s) => ({
      key, on: key === 'rules' || s.on !== false, title: s.title !== false, layout: pick(LAYOUTS[key], s.layout, Object.keys(LAYOUTS[key])[0]),
      tone: pick(TONES, s.tone, 'page'), space: s.space === null || s.space === undefined ? null : Math.round(between(s.space, 0, 240, 96))
    });
    for (const s of Array.isArray(d.sections) ? d.sections : []) {
      if (s && Object.hasOwn(SECTIONS, s.key) && !sections.some(x => x.key === s.key)) sections.push(section(s.key, s));
    }
    for (const key of Object.keys(SECTIONS)) if (!sections.some(x => x.key === key)) sections.push(section(key, {}));
    return {
      hero: pick(HEROES, d.hero, { site: 'print', classic: 'type' }[d.template] || 'poster'),
      heroTone: pick(TONES, d.heroTone, 'page'),
      edge: pick(EDGES, d.edge, 'straight'),
      frame: pick(FRAMES, d.frame, 'card'),
      gap: Math.round(between(d.gap, 24, 200, 104)),
      theme: pick(THEMES, d.theme, 'match'),
      align: pick(ALIGNS, d.align, 'start'),
      font: pick(FONTS, d.font, 'modern'),
      namesFont: pick(FONTS, d.namesFont, pick(FONTS, d.font, 'modern')),
      shape: pick(SHAPES, d.shape, 'soft'),
      texture: pick(TEXTURES, d.texture, 'none'),
      effect: pick(EFFECTS, d.effect, 'none'),
      brandName: pick(BRANDS, d.brandName, 'producer'),
      hidden: Object.keys(ELEMENTS).filter(key => Array.isArray(d.hidden) && d.hidden.includes(key)),
      art: cleanArt(d.art),
      palette,
      sections
    };
  }

  // ---------- Colors ----------
  const rgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
  const hex = parts => '#' + parts.map(v => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0')).join('');
  const mix = (a, b, share) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * share)); };
  function luminance(color) {
    const [r, g, b] = rgb(color).map(v => { const c = v / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }
  function contrast(a, b) {
    const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  }
  // Everything people press or fill in (tickets, the order form, their ticket) looks the same on
  // every event: calm neutral surfaces like a phone's own. Only the button color is the event's.
  const UI = {
    dark: { surface: '#1c1c1e', field: '#2c2c2e', ink: '#ffffff', quiet: '#aeaeb4', line: '#3d3d41' },
    light: { surface: '#ffffff', field: '#f2f2f7', ink: '#1d1d1f', quiet: '#5f5f66', line: '#dcdce1' }
  };
  const inkOn = bg => (contrast('#ffffff', bg) >= contrast('#000000', bg) ? '#ffffff' : '#000000');
  // The same color, pushed towards white or black until it can be read on every background given.
  function readable(color, backgrounds, ratio) {
    const target = inkOn(backgrounds[0]);
    for (let share = 0; share <= 1; share += 0.05) {
      const next = mix(color, target, share);
      if (backgrounds.every(bg => contrast(next, bg) >= ratio)) return next;
    }
    return target;
  }
  // The colors of a part of the page, readable whatever the flyer's are.
  function colorsFor(design, tone = 'page') {
    const p = design.palette;
    let bg = p.bg;
    let text = p.text;
    // A flyer's background is often too middling to read on. It keeps its color but goes darker, or
    // lighter if the flyer's text is dark, until the text stands out.
    const away = luminance(text) > 0.4 ? '#000000' : '#ffffff';
    for (let share = 0; share < 0.8 && contrast(text, bg) < 6.6; share += 0.04) bg = mix(p.bg, away, share);
    if (design.theme === 'dark') { bg = mix('#0b0a10', p.accent, 0.05); text = '#ffffff'; }
    if (design.theme === 'light') { bg = mix('#ffffff', p.accent, 0.05); text = mix('#000000', p.accent, 0.12); }
    const pageDark = luminance(bg) < 0.3;
    let names = p.accent;
    let second = p.accent2;
    if (tone === 'alt') bg = mix(bg, pageDark ? '#ffffff' : '#000000', 0.07);
    if (tone === 'invert') { [bg, text] = [readable(text, [bg], 9), bg]; }
    if (tone === 'accent' || tone === 'accent2') {
      bg = tone === 'accent' ? p.accent : p.accent2;
      // On a strong color the page's own background is the ink, where that can be read.
      const own = design.theme === 'match' ? p.bg : bg;
      text = names = second = contrast(own, bg) >= 6 ? own : inkOn(bg);
    }
    const dark = luminance(bg) < 0.3;
    // Cards step towards the ink, unless a middling background would then be hard to read on.
    const ink = inkOn(bg);
    const step = mix(bg, ink, 0.09);
    const panel = contrast(ink, step) >= 5 ? step : mix(bg, ink === '#ffffff' ? '#000000' : '#ffffff', 0.09);
    const on = [bg, panel];
    text = readable(text, on, 4.6);
    const accent = readable(names, on, 3.4); // big lettering only
    // The button in the opening: the accent, unless it would sink into the background.
    const go = tone !== 'accent' && contrast(p.accent, bg) >= 2 ? p.accent : text;
    const ui = pageDark ? UI.dark : UI.light;
    const action = readable(p.accent, [ui.surface, ui.field], 3);
    return {
      bg, panel, text,
      soft: readable(mix(text, bg, 0.22), on, 4.6),
      line: mix(bg, text, 0.26),
      accent,
      accent2: readable(second, on, 4.6),
      shade: mix(bg, '#000000', dark ? 0.6 : 0.22),
      go, onGo: inkOn(go),
      ui: { ...ui, accent: action, onAccent: inkOn(action), error: readable('#ff453a', [ui.surface, ui.field], 4.6) },
      dark
    };
  }

  // ---------- Words ----------
  const DAYS = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שבת'];
  const MONTHS = ['ינואר', 'פברואר', 'מרץ', 'אפריל', 'מאי', 'יוני', 'יולי', 'אוגוסט', 'ספטמבר', 'אוקטובר', 'נובמבר', 'דצמבר'];
  function longDate(iso) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || '')) return '';
    const date = new Date(`${iso}T12:00:00Z`);
    const day = DAYS[date.getUTCDay()];
    return `${day === 'שבת' ? 'שבת' : `יום ${day}`}, ${date.getUTCDate()} ב${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
  }
  // "יום שישי ושבת, 4 עד 5 בספטמבר 2026" when it goes on past one day.
  function eventDates(e) {
    if (!e.endDate || !(e.endDate > e.date)) return longDate(e.date);
    const [from, to] = [e.date, e.endDate].map(iso => new Date(`${iso}T12:00:00Z`));
    const sameYear = from.getUTCFullYear() === to.getUTCFullYear();
    const sameMonth = sameYear && from.getUTCMonth() === to.getUTCMonth();
    const first = `${from.getUTCDate()}${sameMonth ? '' : ` ב${MONTHS[from.getUTCMonth()]}`}${sameYear ? '' : ` ${from.getUTCFullYear()}`}`;
    return `${first} עד ${to.getUTCDate()} ב${MONTHS[to.getUTCMonth()]} ${to.getUTCFullYear()}`;
  }
  const price = cents => (cents ? `${(cents / 100).toLocaleString('he-IL', { maximumFractionDigits: 2 })} ₪` : 'חינם');
  const hours = e => (e.time ? (e.endTime ? `${e.time} עד ${e.endTime}` : e.time) : '');
  const webLink = url => (/^https?:\/\//i.test(url || '') ? url : null);
  const linkName = url => {
    const host = url.replace(/^https?:\/\/(www\.|m\.)?/i, '').split(/[/?#]/)[0].toLowerCase();
    const known = { 'instagram.com': 'אינסטגרם', 'open.spotify.com': 'ספוטיפיי', 'soundcloud.com': 'סאונדקלאוד', 'youtube.com': 'יוטיוב', 'youtu.be': 'יוטיוב', 'tiktok.com': 'טיקטוק', 'facebook.com': 'פייסבוק' };
    return known[host] || host;
  };

  // ---------- Sections ----------
  // state: 'open' | 'soon' | 'ended' | 'soldout', worked out by the server for each round.
  const ROUND_STATE = { soon: r => (r.salesStart ? `נפתח ב${longDate(r.salesStart)}` : 'ייפתח בקרוב'), ended: () => 'המכירה הסתיימה', soldout: () => 'אזל' };
  function ticketRow(round) {
    const open = round.state === 'open';
    const note = round.state === 'open' && round.salesEnd ? `עד ${longDate(round.salesEnd)}` : '';
    return `<li class="ticket${open ? '' : ' is-closed'}">
      <div class="ticket-info"><h3>${esc(round.name)}</h3>${note ? `<p>${esc(note)}</p>` : ''}</div>
      <div class="ticket-buy"><span class="ticket-price">${price(round.priceCents)}</span>
      ${open
        ? `<button type="button" class="buy" data-round="${esc(round.id)}" aria-label="הזמנת כרטיס: ${esc(round.name)}">הזמנה</button>`
        : `<span class="ticket-state">${esc(ROUND_STATE[round.state](round))}</span>`}</div>
    </li>`;
  }
  // Marks lettering that is in Hebrew, which some fonts draw at another size.
  const he = text => (/[\u0590-\u05FF]/.test(text) ? ' he' : '');
  const paragraphs = text => String(text || '').split(/\n\s*\n/).map(t => t.trim()).filter(Boolean);
  const prose = (text, lead) => paragraphs(text).map((p, i) => `<p class="${lead && i === 0 ? 'lead' : 'about-text'}" dir="auto">${esc(p)}</p>`).join('');
  // Each returns the section's title and what's under it; the layout is a class on the section.
  const SECTION_HTML = {
    tickets: ({ rounds, event }) => ['כרטיסים', event.over
      ? '<p class="quiet">האירוע כבר התקיים.</p>'
      : rounds.length ? `<ul class="tickets">${rounds.map(ticketRow).join('')}</ul>` : '<p class="quiet">הכרטיסים יעלו למכירה בקרוב.</p>'],
    lineup: ({ artists, shows }) => (artists.length ? ['ליינאפ', `<ul class="lineup">${artists.map(a => {
      const links = (shows('links') && a.links || []).map(webLink).filter(Boolean);
      return `<li>${a.photoDataUrl ? `<img src="${esc(a.photoDataUrl)}" alt="">` : ''}<h3 class="name${he(a.name)}"><bdi>${esc(a.name).replace(/\//g, '/<wbr>')}</bdi></h3>${a.note && shows('notes') ? `<p class="artist-note"><bdi>${esc(a.note)}</bdi></p>` : ''}
        ${a.startTime && shows('times') ? `<span class="artist-time">${esc(a.startTime)}</span>` : ''}
        ${links.length ? `<p class="artist-links">${links.map(url => `<a href="${esc(url)}" target="_blank" rel="noopener nofollow">${esc(linkName(url))}</a>`).join('')}</p>` : ''}</li>`;
    }).join('')}</ul>`] : null),
    about: ({ event, layout }) => (event.description || event.minAge ? ['על האירוע', `<div class="prose">${prose(event.description, layout === 'lead')}
      ${event.minAge ? `<p class="quiet">הכניסה מגיל ${esc(event.minAge)} ומעלה, בהצגת תעודה מזהה.</p>` : ''}</div>`] : null),
    extra: ({ event, layout }) => {
      if (!event.extraText) return null;
      // Big words suit a list ("food, bar, coffee"); longer sentences stay ordinary text.
      const words = event.extraText.split(/[,\n]+/).map(w => w.trim().replace(/\.$/, '')).filter(Boolean);
      const asWords = layout === 'words' && words.length > 1 && words.every(w => w.length <= 28);
      return [event.extraTitle || 'דוכנים', asWords ? `<ul class="words">${words.map(w => `<li class="name${he(w)}"><bdi>${esc(w)}</bdi></li>`).join('')}</ul>` : `<div class="prose">${prose(event.extraText)}</div>`];
    },
    location: ({ event }) => (event.location ? ['איך מגיעים', `<div class="prose"><p class="place">${esc(event.location)}</p>
      <p class="place-links"><a href="https://waze.com/ul?q=${encodeURIComponent(event.location)}&amp;navigate=yes" target="_blank" rel="noopener">ניווט ב־Waze</a>
      <a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(event.location)}" target="_blank" rel="noopener">פתיחה ב־Google Maps</a></p></div>`] : null),
    rules: ({ event, layout }) => (event.rules ? ['תקנון האירוע', layout === 'fold'
      ? `<details class="rules-body"><summary>לקריאת התקנון</summary><p dir="auto">${esc(event.rules)}</p></details>` : `<div class="rules-body"><p dir="auto">${esc(event.rules)}</p></div>`] : null)
  };

  const EDGE_PATHS = {
    wave: 'M0 60V34C100 4 200 4 300 30S500 58 600 32S800 4 900 30S1100 58 1200 34V60Z',
    slant: 'M0 60V52L1200 4V60Z',
    peaks: 'M0 60V30L46 8L74 26L104 14L150 44L196 24L226 38L300 2L352 36L382 22L430 48L486 28L520 42L590 12L628 34L656 24L716 50L772 20L806 36L862 6L914 40L946 28L1000 52L1052 24L1084 40L1140 10L1200 38V60Z',
    zigzag: `M0 60${Array.from({ length: 24 }, (_, i) => `L${i * 50 + 25} 22L${i * 50 + 50} 60`).join('')}Z`,
    steps: 'M0 60V40H120V20H260V44H380V28H520V8H660V34H780V50H900V24H1040V40H1200V60Z',
    drip: 'M0 60V26C30 26 30 6 60 6S90 40 120 40S150 14 190 14S225 48 262 48S300 22 336 22S366 2 402 2S438 44 474 44S512 18 552 18S590 38 624 38S660 8 700 8S738 50 776 50S812 24 850 24S884 12 920 12S958 46 996 46S1032 20 1070 20S1104 36 1136 36S1170 16 1200 16V60Z',
    arcs: `M0 60${Array.from({ length: 12 }, (_, i) => `A50 40 0 0 1 ${(i + 1) * 100} 60`).join('')}Z`
  };
  const edgeHtml = edge => (EDGE_PATHS[edge] ? `<svg class="edge" viewBox="0 0 1200 60" preserveAspectRatio="none" aria-hidden="true"><path d="${EDGE_PATHS[edge]}"/></svg>` : '');

  const family = font => [font.latin, font.title].filter(Boolean).map(name => `'${name}'`).join(',');
  const colorVars = c => Object.entries({ bg: c.bg, panel: c.panel, text: c.text, soft: c.soft, line: c.line, accent: c.accent, accent2: c.accent2, shade: c.shade, go: c.go, 'on-go': c.onGo }).map(([k, v]) => `--${k}:${v}`).join(';');
  function cssVars(design) {
    const c = colorsFor(design);
    const font = FONTS[design.font], names = FONTS[design.namesFont];
    const radius = { sharp: ['4px', '4px'], soft: ['20px', '12px'], round: ['28px', '999px'] }[design.shape];
    return `${colorVars(c)};${Object.entries({
      ...Object.fromEntries(Object.entries(c.ui).map(([k, v]) => [`ui-${k === 'onAccent' ? 'on-accent' : k}`, v])),
      radius: radius[0], 'radius-btn': radius[1], space: `${design.gap}px`,
      'title-font': family(font), 'title-weight': font.weight, 'title-scale': font.scale || 1,
      'names-font': family(names), 'names-weight': names.weight, 'names-scale': names.scale || 1, 'date-font': `'${names.title}'`, 'names-scale-he': names.hebrewScale || names.scale || 1, 'title-scale-he': font.hebrewScale || font.scale || 1, 'body-font': `'${font.body}'`
    }).map(([k, v]) => `--${k}:${v}`).join(';')};color-scheme:${c.dark ? 'dark' : 'light'}`;
  }
  function fontHref(design) {
    const wanted = new Map(); // font name -> weights
    const want = (name, ...weights) => wanted.set(name, [...new Set([...(wanted.get(name) || []), ...weights])]);
    for (const font of [FONTS[design.font], FONTS[design.namesFont]]) {
      if (font.latin) want(font.latin, font.latinWeight || 400);
      want(font.title, font.weight);
    }
    want(FONTS[design.font].body, 400, 600, 700);
    const query = [...wanted].map(([name, weights]) => `family=${name.replace(/ /g, '+')}${weights.length === 1 && weights[0] === 400 ? '' : `:wght@${weights.sort((x, y) => x - y).join(';')}`}`);
    return `https://fonts.googleapis.com/css2?${query.join('&')}&display=swap`;
  }

  // data: { slug, published, producerName, logoUrl, flyerUrl, prints: { hero: address, ... }, design,
  // event: { title, tagline, description, date, time, endTime, location, minAge, contactPhone, extraTitle,
  // extraText, rules, over }, rounds, artists }
  function bodyHtml(data) {
    const design = cleanDesign(data.design);
    const e = data.event;
    const art = design.art;
    const drawing = key => (data.prints?.[key] && art.prints[key] ? { url: data.prints[key], shape: art.prints[key] } : null);
    // Without what a layout is made of, the nearest one that can be drawn.
    let hero = design.hero;
    if (hero === 'print' && !drawing('hero')) hero = 'frame';
    if ((hero === 'frame' || hero === 'split') && !drawing('main')) hero = 'poster';
    if (hero === 'poster' && !data.flyerUrl) hero = 'type';
    const open = data.rounds.filter(r => r.state === 'open');
    const cheapest = open.length ? Math.min(...open.map(r => r.priceCents)) : null;
    const showsTickets = design.sections.some(s => s.key === 'tickets' && s.on);
    const canBuy = !e.over && open.length > 0 && showsTickets;
    const shows = key => !design.hidden.includes(key);
    const when = shows('when') ? [eventDates(e), hours(e)].filter(Boolean) : [];
    const place = shows('place') ? e.location : '';
    const name = design.brandName === 'event' ? e.title : data.producerName;
    const brand = data.logoUrl ? `<img class="brand-logo" src="${esc(data.logoUrl)}" alt="${esc(data.producerName)}">` : `<span class="brand-name"><bdi>${esc(name)}</bdi></span>`;
    const pieces = shows('pieces') ? [0, 1, 2, 3].map(i => drawing(`piece${i}`)).filter(Boolean) : [];
    const pieceHtml = (p, i) => `<img class="piece piece-${i}" src="${esc(p.url)}" alt="" aria-hidden="true" style="aspect-ratio:${p.shape}">`;
    const scene = shows('scene') ? drawing('scene') : null;
    const sceneHtml = scene ? `<img class="scene" src="${esc(scene.url)}" alt="" style="aspect-ratio:${scene.shape}">` : '';

    // ----- The opening
    const drawnTitle = hero === 'print' && art.hasTitle;
    // The title is as wide as its place: sized by its longest line.
    const font = FONTS[design.font];
    const words = e.title.trim().split(/\s+/);
    const long = Math.max(4, e.title.trim().length <= 12 ? e.title.trim().length : Math.max(...words.map(w => w.length), Math.ceil(e.title.length / 3)));
    const title = `<h1 class="heading${he(e.title)}${drawnTitle ? ' unseen' : ''}" style="--wide:${(long * font.wide[he(e.title) ? 1 : 0] * (he(e.title) && font.hebrewScale || font.scale || 1)).toFixed(3)}"><bdi>${esc(e.title)}</bdi></h1>`;
    const tagline = e.tagline && shows('tagline') ? `<p class="tagline"><bdi>${esc(e.tagline)}</bdi></p>` : '';
    const facts = when.length || place ? `<dl class="facts">${when.length ? `<div><dt>מתי</dt><dd class="when he">${when.map(esc).join('<br>')}</dd></div>` : ''}${place ? `<div><dt>איפה</dt><dd class="where">${esc(place)}</dd></div>` : ''}</dl>` : '';
    const buy = canBuy ? '<p class="hero-buy"><a class="buy" href="#tickets">לכרטיסים</a></p>' : '';
    const framed = p => `<div class="framed f-${design.frame}"><img src="${esc(p.url)}" alt=""></div>`;
    const heroHtml = {
      print: () => `<div class="hero-art" style="--shape:${drawing('hero').shape};--zoom:${(1 / (1 - 2 * art.margin)).toFixed(3)}"><img src="${esc(drawing('hero').url)}" alt=""></div><div class="wrap hero-bar">${title}<div>${tagline}${facts}</div>${buy}</div>`,
      frame: () => `<div class="wrap">${title}${framed(drawing('main'))}<div class="hero-bar"><div>${tagline}${facts}</div>${buy}</div></div>`,
      split: () => `<div class="wrap hero-two"><div>${title}${tagline}${facts}${buy}</div>${framed(drawing('main'))}</div>`,
      poster: () => `<div class="wrap hero-two"><div>${title}${tagline}${facts}${buy}</div><div class="flyer"><img src="${esc(data.flyerUrl)}" alt="הפלייר של ${esc(e.title)}"></div></div>`,
      type: () => `<div class="wrap">${pieces.map(pieceHtml).join('')}${title}${tagline}${facts}${buy}</div>`
    }[hero]();

    // ----- The sections, each on its own background. A new background starts with the chosen edge.
    let above = design.heroTone;
    const list = design.sections.filter(s => s.on).map(s => ({ ...s, html: SECTION_HTML[s.key]({ ...data, event: e, shows, layout: s.layout }) })).filter(s => s.html);
    const sections = list.map((s, i) => {
      const starts = s.tone !== above, ends = !list[i + 1] || list[i + 1].tone !== s.tone;
      above = s.tone;
      const [heading, html] = s.html;
      const around = s.key === 'lineup' && hero !== 'type' ? pieces.slice(0, 2).map(pieceHtml).join('') : '';
      // A hidden title is still read out by screen readers, which need it to tell the parts apart.
      return `<section class="part part-${s.key} l-${s.layout}${s.key === 'rules' ? ' rules' : ''}${starts ? ' starts' : ''}${ends ? ' ends' : ''}" id="${s.key}" style="${colorVars(colorsFor(design, s.tone))}${s.space === null ? '' : `;--space:${s.space}px`}">${starts ? edgeHtml(design.edge) : ''}<div class="wrap">${around}<h2 class="heading${he(heading)}${s.title ? '' : ' unseen'}"><bdi>${esc(heading)}</bdi></h2>${html}</div></section>`;
    }).join('\n');
    const phone = (e.contactPhone || '').replace(/[^\d+]/g, '');
    const last = colorsFor(design, above);
    return `<body class="h-${hero} ${colorsFor(design).dark ? 'is-dark' : 'is-light'} a-${design.align} x-${design.texture} e-${design.effect}" style="${esc(cssVars(design))}">
<div class="hero" style="${colorVars(colorsFor(design, design.heroTone))}">
${shows('brand') || (canBuy && shows('topBuy')) ? `<header class="top"><div class="brand">${shows('brand') ? brand : ''}</div>${canBuy && shows('topBuy') ? '<a class="top-buy ui" href="#tickets">לכרטיסים</a>' : ''}</header>` : '<div class="no-top"></div>'}
${heroHtml}
</div>
<main>
${sections}
</main>
${shows('footer') || phone || scene ? `<footer class="foot" style="${colorVars(last)}">${shows('footer') || phone ? `<div class="wrap">${shows('footer') ? `<p><bdi>${esc(data.producerName)}</bdi></p>` : ''}${phone ? `<p>שאלות? <a href="tel:${esc(phone)}" dir="ltr">${esc(e.contactPhone)}</a></p>` : ''}</div>` : ''}${sceneHtml}</footer>` : ''}
${canBuy && shows('buyBar') ? `<div class="buy-bar ui"><span>${cheapest === 0 ? 'כניסה חינם' : `${open.length > 1 ? 'כרטיסים מ־' : 'כרטיס ב־'}${price(cheapest)}`}</span><a class="buy" href="#tickets">לכרטיסים</a></div>` : ''}
<div id="overlay-root"></div>
</body>`;
  }

  // ---------- A design for this event and no other ----------
  // Puts together an opening, a layout for every section, backgrounds, an edge and a frame that go
  // well with each other. The same seed always gives the same design. Fonts, colors and texts stay.
  const ARRANGEMENTS = [
    // hero, heroTone, edge, frame, effect, gap, then layout and tone for: lineup, about, tickets, extra, location, rules
    ['print', 'page', 'peaks', 'card', 'shadow', 112, 'poster page', 'lead accent', 'stubs page', 'words alt', 'split alt', 'small page'],
    ['split', 'accent', 'slant', 'arch', 'none', 104, 'list page', 'split page', 'cards alt', 'words accent2', 'text accent2', 'columns page'],
    ['frame', 'page', 'arcs', 'cut', 'none', 96, 'tiers accent', 'lead page', 'list page', 'box alt', 'box alt', 'fold page'],
    ['type', 'accent2', 'drip', 'circle', 'shadow', 104, 'poster page', 'split alt', 'cards page', 'words accent', 'split page', 'small page'],
    ['print', 'page', 'steps', 'card', 'none', 88, 'list accent', 'split page', 'list page', 'words page', 'box alt', 'columns alt'],
    ['split', 'page', 'wave', 'circle', 'none', 112, 'tiers page', 'box page', 'stubs accent', 'words page', 'text page', 'fold page'],
    ['frame', 'invert', 'zigzag', 'arch', 'none', 96, 'cards page', 'lead page', 'cards accent', 'split page', 'split page', 'small alt'],
    ['poster', 'alt', 'slant', 'card', 'none', 104, 'tiers page', 'split accent', 'stubs page', 'words page', 'box page', 'columns page'],
    ['type', 'page', 'peaks', 'arch', 'none', 120, 'list page', 'lead accent2', 'cards page', 'box page', 'split page', 'fold page'],
    ['print', 'page', 'wave', 'arch', 'shadow', 104, 'tiers page', 'split invert', 'list invert', 'words page', 'split page', 'small page'],
    ['frame', 'accent', 'steps', 'card', 'none', 88, 'list page', 'box page', 'stubs page', 'words accent', 'text accent', 'columns page'],
    ['split', 'alt', 'drip', 'cut', 'shadow', 112, 'poster page', 'lead accent', 'cards page', 'words page', 'box page', 'small page']
  ];
  const EDGE_KEYS = ['peaks', 'slant', 'arcs', 'drip', 'steps', 'wave', 'zigzag', 'straight'];
  const seedOf = text => [...String(text)].reduce((n, ch) => (Math.imul(n, 31) + ch.codePointAt(0)) >>> 0, 7);
  function arrange(design, seed) {
    const d = cleanDesign(design);
    const can = ARRANGEMENTS.filter(([hero]) => hero === 'type' || hero === 'poster' || d.art.prints[hero === 'print' ? 'hero' : 'main']);
    const [hero, heroTone, usualEdge, usualFrame, effect, gap, ...parts] = can[seed % can.length];
    // The edge and the frame go with any arrangement, so they vary on their own: two events that share
    // an arrangement still differ.
    const spread = Math.imul((seed ^ (seed >>> 15)) + 1, 2654435761) >>> 0;
    const edge = seed < 64 ? usualEdge : EDGE_KEYS[(spread >>> 8) % 8], frame = seed < 64 ? usualFrame : Object.keys(FRAMES)[(spread >>> 16) % 4];
    const keys = ['lineup', 'about', 'tickets', 'extra', 'location', 'rules'];
    return cleanDesign({
      ...d, hero, heroTone, edge, frame, effect, gap, align: (spread >>> 20) % 5 < 3 ? 'start' : 'center',
      sections: d.sections.map(s => { const [layout, tone] = parts[keys.indexOf(s.key)].split(' '); return { ...s, layout, tone, space: null }; })
    });
  }

  // The whole document. `live` adds the script that sells tickets; the editor leaves it out.
  function documentHtml(data, { live = true, origin = '', notice = '' } = {}) {
    const design = cleanDesign(data.design);
    const e = data.event;
    const summary = [eventDates(e), hours(e), e.location].filter(Boolean).join(', ');
    const payload = { slug: data.slug, title: e.title, producerName: data.producerName, minAge: e.minAge || null, hasRules: !!e.rules, rounds: data.rounds.map(({ id, name, priceCents }) => ({ id, name, priceCents })) };
    return `<!DOCTYPE html>
<html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(e.title)} | ${esc(data.producerName)}</title>
<meta name="description" content="${esc(summary)}"><meta name="theme-color" content="${colorsFor(design).bg}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(e.title)}"><meta property="og:description" content="${esc(summary)}">
${data.shareImageUrl ? `<meta property="og:image" content="${esc(origin + data.shareImageUrl)}"><meta name="twitter:card" content="summary_large_image">` : ''}
${data.published ? '' : '<meta name="robots" content="noindex">'}
${data.logoUrl ? `<link rel="icon" href="${esc(data.logoUrl)}">` : '<link rel="icon" href="/assets/dashboard-favicon-32.png">'}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link id="event-font" rel="stylesheet" href="${esc(fontHref(design))}"><link rel="stylesheet" href="/css/event.css">
${live ? `<script id="event-data" type="application/json">${JSON.stringify(payload).replace(/</g, '\\u003c')}</script><script src="/js/event-page.js" defer></script>` : ''}</head>
${notice ? bodyHtml(data).replace('<div class="hero"', top => `<p class="draft-note">${esc(notice)}</p>\n${top}`) : bodyHtml(data)}</html>`;
  }

  return { cleanDesign, colorsFor, contrast, bodyHtml, documentHtml, fontHref, longDate, eventDates, cleanPrints, printSvg, arrange, seedOf, PRINTS, FONTS, HEROES, LAYOUTS, TONES, EDGES, FRAMES, THEMES, ALIGNS, SHAPES, TEXTURES, EFFECTS, BRANDS, ELEMENTS, SECTIONS, PALETTE };
});
