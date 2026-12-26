// Draws an event's public page (/e/<name>) as HTML. The server sends it to visitors and the
// editor (js/event-editor.js) draws the same thing while the producer changes it, so what they
// see there is what buyers get. Nothing here touches the network or the page it runs in.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EventPage = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // Every `title` font has Hebrew letters; `latin` draws English ones where a closer match to flyers
  // exists. They're only for headings: reading text stays plain.
  const FONTS = {
    modern: { label: 'מודרני', title: 'Rubik', weight: 800, body: 'Rubik' },
    clean: { label: 'נקי', title: 'Heebo', weight: 800, body: 'Heebo' },
    heavy: { label: 'כבד', title: 'Secular One', weight: 400, body: 'Assistant' },
    poster: { label: 'פוסטר צר', latin: 'Anton', title: 'Karantina', weight: 700, body: 'Assistant', scale: 1.15, dateScale: 1.5 },
    groovy: { label: 'פסיכדלי', latin: 'Bagel Fat One', title: 'Fredoka', weight: 700, body: 'Rubik', scale: 1.1 },
    classic: { label: 'קלאסי', title: 'Suez One', weight: 400, body: 'Assistant' },
    elegant: { label: 'אלגנטי', title: 'Bellefair', weight: 400, body: 'Assistant', scale: 1.12 },
    book: { label: 'ספרותי', title: 'Frank Ruhl Libre', weight: 700, body: 'Assistant' },
    rounded: { label: 'עגול', title: 'Fredoka', weight: 700, body: 'Fredoka' },
    hand: { label: 'כתב יד', title: 'Amatic SC', weight: 700, body: 'Assistant', scale: 1.4 },
    glitch: { label: 'גליץ׳', title: 'Rubik Glitch', weight: 400, body: 'Rubik' },
    paint: { label: 'צבע נוזל', title: 'Rubik Wet Paint', weight: 400, body: 'Rubik' }
  };
  // site: the flyer's own artwork opens and closes the page. poster: the whole flyer next to the text.
  const TEMPLATES = { site: 'אתר מהפלייר', poster: 'פלייר בצד', classic: 'בלי פלייר' };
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
    pieces: 'קישוטים מהפלייר', notes: 'שורה מתחת לשם האמן', times: 'שעות הופעה', links: 'קישורים של אמנים', footer: 'שם ההפקה בתחתית'
  };
  const SECTIONS = { lineup: 'ליינאפ', about: 'על האירוע', tickets: 'כרטיסים', extra: 'טקסט נוסף (דוכנים וכו׳)', location: 'איך מגיעים' };
  const PALETTE = { bg: '#1b1230', text: '#ffffff', accent: '#ff5c8a', accent2: '#ffc24b' };

  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const pick = (options, value, fallback) => (typeof value === 'string' && Object.hasOwn(options, value) ? value : fallback);
  const isHex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);

  // Which parts of the flyer the 'site' template uses, as shares of its height: from the top down to
  // heroBottom, and from footTop to the end (1 = none). ratio is the flyer's height over its width;
  // margin is how much can be cut from each side of the opening on a phone; hasTitle says that the
  // event's name is already written in it. Measured and cut out in the browser (js/flyer.js): seam is
  // the colors along the opening's last row; scene is a mask for the scenery from sceneTop down, and
  // each piece is a box with a mask. Masks are small PNGs laid over the stored flyer.
  const isMask = (value, max) => typeof value === 'string' && value.length <= max && /^data:image\/png;base64,[A-Za-z0-9+/]+=*$/.test(value);
  function cleanArt(input) {
    const a = input && typeof input === 'object' ? input : {};
    const between = (value, min, max, fallback) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);
    const pieces = (Array.isArray(a.pieces) ? a.pieces : []).slice(0, 4).map(p => ({
      x: between(p?.x, 0, 1, 0), y: between(p?.y, 0, 1, 0), width: between(p?.width, 0.01, 1, 0), height: between(p?.height, 0.01, 1, 0), mask: isMask(p?.mask, 60000) ? p.mask : ''
    })).filter(p => p.width && p.height);
    return { ratio: between(a.ratio, 0.3, 4, 1.4), heroBottom: between(a.heroBottom, 0.08, 1, 0.4), footTop: between(a.footTop, 0.3, 1, 1), margin: between(a.margin, 0, 0.2, 0), hasTitle: a.hasTitle === true,
      sceneTop: between(a.sceneTop, 0.3, 1, 1), scene: isMask(a.scene, 300000) ? a.scene : '', seam: Array.isArray(a.seam) && a.seam.length === 13 && a.seam.every(isHex) ? a.seam : [], pieces };
  }

  // Whatever is stored or sent, only known choices and real colors come out: these values end up in CSS.
  function cleanDesign(input) {
    const d = input && typeof input === 'object' ? input : {};
    const palette = {};
    for (const key of Object.keys(PALETTE)) palette[key] = isHex(d.palette?.[key]) ? d.palette[key].toLowerCase() : PALETTE[key];
    const sections = [];
    for (const s of Array.isArray(d.sections) ? d.sections : []) {
      if (s && Object.hasOwn(SECTIONS, s.key) && !sections.some(x => x.key === s.key)) sections.push({ key: s.key, on: s.on !== false, title: s.title !== false });
    }
    for (const key of Object.keys(SECTIONS)) if (!sections.some(x => x.key === key)) sections.push({ key, on: true, title: true });
    return {
      template: pick(TEMPLATES, d.template, 'poster'),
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
  function colorsFor(design) {
    const p = design.palette;
    let bg = p.bg;
    let text = p.text;
    // A flyer's background is often too middling to read on. It keeps its color but goes darker, or
    // lighter if the flyer's text is dark, until the text stands out.
    const away = luminance(text) > 0.4 ? '#000000' : '#ffffff';
    for (let share = 0; share < 0.8 && contrast(text, bg) < 6.6; share += 0.04) bg = mix(p.bg, away, share);
    if (design.theme === 'dark') { bg = mix('#0b0a10', p.accent, 0.05); text = '#ffffff'; }
    if (design.theme === 'light') { bg = mix('#ffffff', p.accent, 0.05); text = mix('#000000', p.accent, 0.12); }
    const dark = luminance(bg) < 0.3;
    const panel = mix(bg, inkOn(bg), 0.09);
    const on = [bg, panel];
    text = readable(text, on, 4.6);
    const accent = readable(p.accent, [bg, panel], 3.4); // buttons and big names only
    const ui = dark ? UI.dark : UI.light;
    const action = readable(p.accent, [ui.surface, ui.field], 3);
    return {
      bg, panel, text,
      soft: readable(mix(text, bg, 0.25), on, 4.6),
      line: mix(bg, text, 0.24),
      accent,
      accent2: readable(p.accent2, on, 4.6),
      shade: mix(bg, '#000000', 0.6),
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
  const SECTION_HTML = {
    tickets: ({ rounds, event }) => `<h2>כרטיסים</h2>${event.over
      ? '<p class="quiet">האירוע כבר התקיים.</p>'
      : rounds.length ? `<ul class="tickets ui">${rounds.map(ticketRow).join('')}</ul>` : '<p class="quiet">הכרטיסים יעלו למכירה בקרוב.</p>'}`,
    lineup: ({ artists, shows }) => (artists.length ? `<h2>ליינאפ</h2><ul class="lineup">${artists.map(a => {
      const links = (shows('links') && a.links || []).map(webLink).filter(Boolean);
      return `<li>${a.photoDataUrl ? `<img src="${esc(a.photoDataUrl)}" alt="">` : ''}<div><h3><bdi>${esc(a.name)}</bdi></h3>${a.note && shows('notes') ? `<p class="artist-note"><bdi>${esc(a.note)}</bdi></p>` : ''}
        ${a.startTime && shows('times') ? `<span class="artist-time">${esc(a.startTime)}</span>` : ''}
        ${links.map(url => `<a href="${esc(url)}" target="_blank" rel="noopener nofollow">${esc(linkName(url))}</a>`).join('')}</div></li>`;
    }).join('')}</ul>` : ''),
    about: ({ event }) => (event.description || event.minAge ? `<h2>על האירוע</h2>
      ${event.description ? `<p class="about-text" dir="auto">${esc(event.description)}</p>` : ''}
      ${event.minAge ? `<p class="quiet">הכניסה מגיל ${esc(event.minAge)} ומעלה, בהצגת תעודה מזהה.</p>` : ''}` : ''),
    extra: ({ event }) => (event.extraText ? `<h2><bdi>${esc(event.extraTitle || 'דוכנים')}</bdi></h2><p class="about-text" dir="auto">${esc(event.extraText)}</p>` : ''),
    location: ({ event }) => (event.location ? `<h2>איך מגיעים</h2><p class="place">${esc(event.location)}</p>
      <p class="place-links"><a href="https://waze.com/ul?q=${encodeURIComponent(event.location)}&amp;navigate=yes" target="_blank" rel="noopener">ניווט ב־Waze</a>
      <a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(event.location)}" target="_blank" rel="noopener">פתיחה ב־Google Maps</a></p>` : '')
  };

  const family = font => [font.latin, font.title].filter(Boolean).map(name => `'${name}'`).join(',');
  function cssVars(design) {
    const c = colorsFor(design);
    const font = FONTS[design.font], names = FONTS[design.namesFont];
    const radius = { sharp: ['4px', '4px'], soft: ['20px', '12px'], round: ['28px', '999px'] }[design.shape];
    return Object.entries({
      bg: c.bg, panel: c.panel, text: c.text, soft: c.soft, line: c.line, accent: c.accent, accent2: c.accent2, shade: c.shade,
      ...Object.fromEntries(Object.entries(c.ui).map(([k, v]) => [`ui-${k === 'onAccent' ? 'on-accent' : k}`, v])),
      radius: radius[0], 'radius-btn': radius[1],
      'title-font': family(font), 'title-weight': font.weight, 'title-scale': font.scale || 1,
      'names-font': family(names), 'names-weight': names.weight, 'names-scale': names.scale || 1, 'date-font': `'${names.title}'`, 'date-scale': names.dateScale || names.scale || 1, 'body-font': `'${font.body}'`
    }).map(([k, v]) => `--${k}:${v}`).join(';') + `;color-scheme:${c.dark ? 'dark' : 'light'}`;
  }
  function fontHref(design) {
    const wanted = new Map(); // font name -> weights
    const want = (name, ...weights) => wanted.set(name, [...new Set([...(wanted.get(name) || []), ...weights])]);
    for (const font of [FONTS[design.font], FONTS[design.namesFont]]) {
      if (font.latin) want(font.latin, 400);
      want(font.title, font.weight);
    }
    want(FONTS[design.font].body, 400, 600, 700);
    const query = [...wanted].map(([name, weights]) => `family=${name.replace(/ /g, '+')}${weights.length === 1 && weights[0] === 400 ? '' : `:wght@${weights.sort((x, y) => x - y).join(';')}`}`);
    return `https://fonts.googleapis.com/css2?${query.join('&')}&display=swap`;
  }

  // A strip of the flyer, as wide as the page.
  const band = (url, art, from, to, name) => `<div class="band ${name}" aria-hidden="true" style="--shape:${(1 / (art.ratio * (to - from))).toFixed(4)};--up:${(-100 * from / (to - from)).toFixed(3)}%;--zoom:${(1 / (1 - 2 * art.margin)).toFixed(3)}"><img src="${esc(url)}" alt=""></div>`;

  // Below the opening its own colors run on, down into the page's.
  const seamHtml = art => (art.seam.length ? `<div class="seam" aria-hidden="true" style="--seam:linear-gradient(90deg,${art.seam.join(',')})"></div>` : '');
  function sceneHtml(url, art) {
    if (art.scene) return band(url, art, art.sceneTop, 1, 'band-end is-cut').replace('--shape', `--cut:url('${art.scene}');--shape`);
    return art.footTop < 0.95 ? band(url, art, art.footTop, 1, 'band-end') : '';
  }
  const pieceHtml = (url, art, p, i) => `<div class="piece piece-${i}" aria-hidden="true" style="--cut:url('${p.mask}');aspect-ratio:${(p.width / (p.height * art.ratio)).toFixed(4)}"><img src="${esc(url)}" alt="" style="width:${(100 / p.width).toFixed(2)}%;left:${(-100 * p.x / p.width).toFixed(2)}%;top:${(-100 * p.y / p.height).toFixed(2)}%"></div>`;

  // data: { slug, published, producerName, logoUrl, flyerUrl, design, event: { title, tagline, description,
  // date, time, endTime, location, minAge, contactPhone, over }, rounds, artists }
  function bodyHtml(data) {
    const design = cleanDesign(data.design);
    const e = data.event;
    const template = data.flyerUrl ? design.template : 'classic';
    const art = design.art;
    const drawnTitle = template === 'site' && art.hasTitle;
    const open = data.rounds.filter(r => r.state === 'open');
    const cheapest = open.length ? Math.min(...open.map(r => r.priceCents)) : null;
    const showsTickets = design.sections.some(s => s.key === 'tickets' && s.on);
    const canBuy = !e.over && open.length > 0 && showsTickets;
    const shows = key => !design.hidden.includes(key);
    const when = shows('when') ? [eventDates(e), hours(e)].filter(Boolean) : [];
    const place = shows('place') ? e.location : '';
    const name = design.brandName === 'event' ? e.title : data.producerName;
    const brand = data.logoUrl ? `<img class="brand-logo" src="${esc(data.logoUrl)}" alt="${esc(data.producerName)}">` : `<span class="brand-name"><bdi>${esc(name)}</bdi></span>`;
    const sections = design.sections.filter(s => s.on).map(s => {
      // A hidden title is still read out by screen readers, which need it to tell the parts apart.
      const html = SECTION_HTML[s.key]({ ...data, event: e, shows }).replace('<h2>', s.title ? '<h2>' : '<h2 class="unseen">');
      const pieces = template === 'site' && shows('pieces') ? art.pieces.filter(p => p.mask).map((p, i) => (['lineup', 'about'][i >> 1] === s.key ? pieceHtml(data.flyerUrl, art, p, i % 2) : '')).join('') : '';
      return html ? `<section class="part part-${s.key}" id="${s.key}">${pieces}${html}</section>` : '';
    }).join('');
    const phone = (e.contactPhone || '').replace(/[^\d+]/g, '');
    return `<body class="t-${template} ${colorsFor(design).dark ? 'is-dark' : 'is-light'} a-${design.align} x-${design.texture} e-${design.effect}" style="${esc(cssVars(design))}">
<div class="texture" aria-hidden="true"></div>
${shows('brand') || (canBuy && shows('topBuy')) ? `<header class="top"><div class="brand">${shows('brand') ? brand : ''}</div>${canBuy && shows('topBuy') ? '<a class="top-buy ui" href="#tickets">לכרטיסים</a>' : ''}</header>` : '<div class="no-top"></div>'}
${template === 'site' ? band(data.flyerUrl, art, 0, art.heroBottom, 'band-top') + seamHtml(art) : ''}
<main class="layout">
${template === 'poster' ? `<div class="art"><img src="${esc(data.flyerUrl)}" alt="הפלייר של ${esc(e.title)}"></div>` : ''}
<div class="content">
<div class="hero"><h1${drawnTitle ? ' class="unseen"' : ''}><bdi>${esc(e.title)}</bdi></h1>${e.tagline && shows('tagline') ? `<p class="tagline"><bdi>${esc(e.tagline)}</bdi></p>` : ''}
${when.length || place ? '<dl class="facts">' : '<dl class="facts" hidden>'}${when.length ? `<div><dt>מתי</dt><dd class="when">${when.map(esc).join('<br>')}</dd></div>` : ''}${place ? `<div><dt>איפה</dt><dd class="where">${esc(place)}</dd></div>` : ''}</dl>${canBuy ? '<p class="hero-buy"><a class="buy" href="#tickets">לכרטיסים</a></p>' : ''}</div>
${sections}
${e.rules ? `<section class="rules" id="rules"><h2>תקנון האירוע</h2><p dir="auto">${esc(e.rules)}</p></section>` : ''}
${shows('footer') || phone ? `<footer class="foot">${shows('footer') ? `<p><bdi>${esc(data.producerName)}</bdi></p>` : ''}${phone ? `<p>שאלות? <a href="tel:${esc(phone)}" dir="ltr">${esc(e.contactPhone)}</a></p>` : ''}</footer>` : ''}
</div></main>
${template === 'site' ? sceneHtml(data.flyerUrl, art) : ''}
${canBuy && shows('buyBar') ? `<div class="buy-bar ui"><span>${cheapest === 0 ? 'כניסה חינם' : `${open.length > 1 ? 'כרטיסים מ־' : 'כרטיס ב־'}${price(cheapest)}`}</span><a class="buy" href="#tickets">לכרטיסים</a></div>` : ''}
<div id="overlay-root"></div>
</body>`;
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
${notice ? bodyHtml(data).replace(/<header class="top">|<div class="no-top">/, top => `<p class="draft-note">${esc(notice)}</p>\n${top}`) : bodyHtml(data)}</html>`;
  }

  return { cleanDesign, colorsFor, contrast, bodyHtml, documentHtml, fontHref, longDate, eventDates, FONTS, TEMPLATES, THEMES, ALIGNS, SHAPES, TEXTURES, EFFECTS, BRANDS, ELEMENTS, SECTIONS, PALETTE };
});
