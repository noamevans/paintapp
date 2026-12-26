// Draws an event's public page (/e/<name>) as HTML. The server sends it to visitors and the
// editor (js/event-editor.js) draws the same thing while the producer changes it, so what they
// see there is what buyers get. Nothing here touches the network or the page it runs in.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EventPage = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  // Every `title` font has Hebrew letters; `latin` draws English ones where a closer match to flyers
  // exists. weights: regular and bold (one where the font has only one, and bold is then drawn by the
  // browser). `wide` is how wide an average capital and an average Hebrew letter are, for titles that
  // must fit their line. scale and hebrewScale even out fonts that look small or large.
  const FONTS = {
    modern: { label: 'מודרני', wide: [0.69, 0.54], title: 'Rubik', weights: [400, 800], body: 'Rubik' },
    clean: { label: 'נקי', wide: [0.65, 0.53], title: 'Heebo', weights: [400, 800], body: 'Heebo' },
    simple: { label: 'פשוט', wide: [0.62, 0.48], title: 'Assistant', weights: [400, 800], body: 'Assistant' },
    heavy: { label: 'כבד', wide: [0.65, 0.49], title: 'Secular One', weights: [400], body: 'Assistant' },
    poster: { label: 'פוסטר צר', wide: [0.48, 0.33], latin: 'Anton', title: 'Karantina', weights: [400, 700], body: 'Assistant', scale: 1.15, hebrewScale: 1.5 },
    groovy: { label: 'פסיכדלי', wide: [0.64, 0.49], latin: 'Bagel Fat One', title: 'Fredoka', weights: [400, 700], body: 'Rubik', scale: 1.1 },
    classic: { label: 'קלאסי', wide: [0.69, 0.48], title: 'Suez One', weights: [400], body: 'Assistant' },
    elegant: { label: 'אלגנטי', wide: [0.68, 0.36], title: 'Bellefair', weights: [400], body: 'Assistant', scale: 1.12 },
    book: { label: 'ספרותי', wide: [0.67, 0.46], title: 'Frank Ruhl Libre', weights: [400, 700], body: 'Assistant' },
    rounded: { label: 'עגול', wide: [0.62, 0.49], title: 'Fredoka', weights: [400, 700], body: 'Fredoka' },
    hand: { label: 'כתב יד', wide: [0.34, 0.29], title: 'Amatic SC', weights: [400, 700], body: 'Assistant', scale: 1.4 },
    wide: { label: 'רחב', wide: [0.89, 0.55], latin: 'Unbounded', latinWeights: [400, 800], title: 'Rubik', weights: [400, 900], body: 'Rubik', scale: 0.86 },
    block: { label: 'בלוק', wide: [0.85, 0.85], title: 'Rubik Mono One', weights: [400], body: 'Rubik', scale: 0.78 },
    glitch: { label: 'גליץ׳', wide: [0.7, 0.55], title: 'Rubik Glitch', weights: [400], body: 'Rubik' },
    paint: { label: 'צבע נוזל', wide: [0.7, 0.55], title: 'Rubik Wet Paint', weights: [400], body: 'Rubik' },
    grunge: { label: 'מחוספס', wide: [0.7, 0.55], title: 'Rubik Dirt', weights: [400], body: 'Rubik' },
    bubble: { label: 'בועות', wide: [0.7, 0.55], title: 'Rubik Bubbles', weights: [400], body: 'Rubik' }
  };
  // The templates are ways to show the flyer. It's always shown whole: never cropped, cut or redrawn.
  // place: beside the text, above it, or under the event's name. size: its share of the page's width.
  // side: start is the right. sticky: it stays in view while everything else scrolls beside it.
  const PLACES = { side: 'לצד התוכן', top: 'למעלה', below: 'מתחת לשם האירוע' };
  const SIDES = { start: 'ימין', end: 'שמאל' };
  const TEMPLATES = {
    stickyRight: { label: 'פלייר נשאר מימין', width: 1200, align: 'start', flyer: { place: 'side', side: 'start', size: 42, sticky: true } },
    stickyLeft: { label: 'פלייר נשאר משמאל', width: 1200, align: 'start', flyer: { place: 'side', side: 'end', size: 42, sticky: true } },
    side: { label: 'פלייר ליד הכותרת', width: 1120, align: 'start', flyer: { place: 'side', side: 'end', size: 44, sticky: false } },
    top: { label: 'פלייר למעלה', width: 1000, align: 'center', flyer: { place: 'top', side: 'start', size: 52, sticky: false } },
    below: { label: 'כותרת ואז פלייר', width: 1000, align: 'center', flyer: { place: 'below', side: 'start', size: 60, sticky: false } },
    column: { label: 'טור אחד', width: 600, align: 'center', flyer: { place: 'top', side: 'start', size: 100, sticky: false } }
  };
  // Every section can be laid out in a few ways.
  const LAYOUTS = {
    lineup: { photos: 'תמונות בעמודות', poster: 'שמות ברצף', tiers: 'ראשי בגדול', list: 'רשימה' },
    about: { text: 'רגיל', split: 'כותרת בצד' },
    tickets: { list: 'רשימה', cards: 'זה לצד זה' },
    extra: { text: 'רגיל', split: 'כותרת בצד', words: 'מילים גדולות' },
    location: { text: 'רגיל', split: 'כותרת בצד' },
    rules: { small: 'אותיות קטנות', fold: 'נפתח בלחיצה' },
    added: { text: 'רגיל', beside: 'תמונה בצד', split: 'כותרת בצד', words: 'מילים גדולות' }
  };
  const BACKGROUNDS = { solid: 'צבע אחד', down: 'למטה', diagonal: 'באלכסון', center: 'מהמרכז' };
  const ALIGNS = { start: 'ימין', center: 'מרכז', end: 'שמאל' };
  const SHAPES = { sharp: 'ישרות', soft: 'מעוגלות', round: 'עגולות' };
  const PHOTOS = { round: 'עיגול', square: 'ריבוע' };
  const BRANDS = { producer: 'שם ההפקה', event: 'שם האירוע' }; // what the top bar says when there's no logo
  // Single things a producer can take off the page; whole sections are turned off in `sections`. Price,
  // minimum age and rules are always in the order form, so buyers see them there whatever is hidden here.
  const ELEMENTS = {
    flyer: 'הפלייר', brand: 'לוגו או שם למעלה', menu: 'תפריט חלקים למעלה', topBuy: 'כפתור כרטיסים למעלה', heroBuy: 'כפתור כרטיסים ליד הכותרת', buyBar: 'פס כרטיסים למטה בטלפון', title: 'שם האירוע', tagline: 'שורת משנה',
    when: 'תאריך ושעה', place: 'מקום', photos: 'תמונות של אמנים', names: 'שמות של אמנים', notes: 'שורה מתחת לשם האמן', times: 'שעות הופעה', links: 'קישורים של אמנים', prices: 'מחירי כרטיסים', minAge: 'גיל מינימלי', maps: 'קישורי ניווט',
    phone: 'טלפון לשאלות', footer: 'שם ההפקה בתחתית'
  };
  const SECTIONS = { lineup: 'ליינאפ', about: 'על האירוע', tickets: 'כרטיסים', extra: 'טקסט נוסף', location: 'איך מגיעים', rules: 'תקנון' };
  const HEADINGS = { lineup: 'ליינאפ', about: 'על האירוע', tickets: 'כרטיסים', extra: 'דוכנים', location: 'איך מגיעים', rules: 'תקנון האירוע' };
  // Sections that producers add themselves: a title, text, a picture and a link, all optional.
  const ADDED = ['text1', 'text2', 'text3', 'text4', 'text5', 'text6', 'text7', 'text8'];
  const layoutsOf = key => LAYOUTS[ADDED.includes(key) ? 'added' : key];
  // bg and bg2 are the page's one background: a color, or a gradient between the two.
  const PALETTE = { bg: '#1b1230', bg2: '#3a1a4d', text: '#ffffff', accent: '#ff5c8a' };
  // Lettering that can have its own font, color, weight and size, and the kind it starts from.
  const STYLES = {
    title: 'title', tagline: 'body', when: 'names', place: 'body',
    ...Object.fromEntries([...Object.keys(SECTIONS), ...ADDED].map(key => [`${key}.title`, 'title'])),
    ...Object.fromEntries(ADDED.map(key => [`${key}.text`, 'body'])),
    'lineup.text': 'names', 'about.text': 'body', 'extra.text': 'body', 'location.text': 'body', 'rules.text': 'body'
  };
  // Titles and names start bold and text doesn't.
  const startsBold = target => STYLES[target] !== 'body' || target === 'tagline';

  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const pick = (options, value, fallback) => (typeof value === 'string' && Object.hasOwn(options, value) ? value : fallback);
  const isHex = value => typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
  const between = (value, min, max, fallback) => (Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback);

  function cleanStyles(input) {
    const out = {};
    for (const target of Object.keys(STYLES)) {
      const s = input && Object.hasOwn(input, target) ? input[target] : null;
      if (!s || typeof s !== 'object') continue;
      const style = {};
      if (pick(FONTS, s.font)) style.font = s.font;
      if (isHex(s.color)) style.color = s.color.toLowerCase();
      if (typeof s.bold === 'boolean') style.bold = s.bold;
      if (Number.isFinite(s.size) && s.size !== 1) style.size = Math.round(between(s.size, 0.5, 2, 1) * 100) / 100;
      if (Object.keys(style).length) out[target] = style;
    }
    return out;
  }

  // Whatever is stored or sent, only known choices and real colors come out: these values end up in CSS.
  function cleanDesign(input) {
    const d = input && typeof input === 'object' ? input : {};
    const palette = {};
    for (const key of Object.keys(PALETTE)) palette[key] = isHex(d.palette?.[key]) ? d.palette[key].toLowerCase() : PALETTE[key];
    // Designs from before the flyer was always shown whole keep their colors, fonts and sections.
    if (!d.flyer && isHex(d.palette?.bg)) { palette.bg = readableUnder(palette.bg, palette.text); palette.bg2 = palette.bg; }
    const textOf = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '');
    const sections = [];
    const section = (key, s) => ({
      key, on: s.on !== false, title: s.title !== false, heading: typeof s.heading === 'string' ? s.heading.trim().slice(0, 80) : '',
      layout: pick(layoutsOf(key), s.layout, Object.keys(layoutsOf(key))[0]), align: pick(ALIGNS, s.align, null),
      space: Number.isFinite(s.space) && d.flyer ? Math.round(between(s.space, 0, 240)) : null,
      ...(key === 'lineup' ? { columns: Math.round(between(s.columns, 2, 6, 3)), photo: pick(PHOTOS, s.photo, 'round') } : {}),
      ...(ADDED.includes(key) ? { text: textOf(s.text, 4000), link: textOf(s.link, 500), linkText: textOf(s.linkText, 60) } : {})
    });
    for (const s of Array.isArray(d.sections) ? d.sections : []) {
      if (s && typeof s.key === 'string' && (Object.hasOwn(SECTIONS, s.key) || ADDED.includes(s.key)) && !sections.some(x => x.key === s.key)) sections.push(section(s.key, s));
    }
    for (const key of Object.keys(SECTIONS)) if (!sections.some(x => x.key === key)) sections.push(section(key, {}));
    const f = d.flyer && typeof d.flyer === 'object' ? d.flyer : {}, first = TEMPLATES.stickyRight;
    return {
      flyer: {
        place: pick(PLACES, f.place, first.flyer.place), side: pick(SIDES, f.side, first.flyer.side), size: Math.round(between(f.size, 20, 100, first.flyer.size)),
        sticky: typeof f.sticky === 'boolean' ? f.sticky : first.flyer.sticky, ratio: between(f.ratio ?? d.art?.ratio, 0.3, 4, 0)
      },
      stickyTop: d.stickyTop === true, // the header stays in view while the page scrolls
      width: Math.round(between(d.width, 520, 1320, first.width)),
      gap: Math.round(between(d.flyer ? d.gap : NaN, 16, 200, 80)),
      background: pick(BACKGROUNDS, d.background, 'solid'),
      align: pick(ALIGNS, d.align, 'start'),
      font: pick(FONTS, d.font, 'modern'),
      namesFont: pick(FONTS, d.namesFont, pick(FONTS, d.font, 'modern')),
      shape: pick(SHAPES, d.shape, 'soft'),
      brandName: pick(BRANDS, d.brandName, 'producer'),
      hidden: Object.keys(ELEMENTS).filter(key => Array.isArray(d.hidden) && d.hidden.includes(key)),
      palette, styles: cleanStyles(d.styles), sections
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
  // A flyer's background is often too middling to read on. It keeps its color but goes darker, or
  // lighter under dark text, until the text stands out.
  function readableUnder(bg, text, ratio = 6.6) {
    const away = luminance(text) > 0.4 ? '#000000' : '#ffffff';
    let next = bg;
    for (let share = 0; share < 0.8 && contrast(text, next) < ratio; share += 0.04) next = mix(bg, away, share);
    return next;
  }
  // Everything people press or fill in (tickets, the order form, their ticket) looks the same on
  // every event: calm neutral surfaces like a phone's own. Only the button color is the event's.
  const UI = {
    dark: { surface: '#1c1c1e', field: '#2c2c2e', ink: '#ffffff', quiet: '#aeaeb4', line: '#3d3d41' },
    light: { surface: '#ffffff', field: '#f2f2f7', ink: '#1d1d1f', quiet: '#5f5f66', line: '#dcdce1' }
  };
  const worst = (color, on) => Math.min(...on.map(bg => contrast(color, bg)));
  const inkOn = (...on) => (worst('#ffffff', on) >= worst('#000000', on) ? '#ffffff' : '#000000');
  // The same color, pushed towards white or black until it can be read on every background given.
  function readable(color, on, ratio) {
    const target = inkOn(...on);
    for (let share = 0; share <= 1; share += 0.05) {
      const next = mix(color, target, share);
      if (worst(next, on) >= ratio) return next;
    }
    return target;
  }
  // The background is exactly what was chosen. Text and accent move, if they must, to stay readable on it.
  function colorsFor(design) {
    const p = design.palette;
    const on = design.background === 'solid' ? [p.bg] : [p.bg, p.bg2, mix(p.bg, p.bg2, 0.5)];
    const dark = inkOn(...on) === '#ffffff';
    const text = readable(p.text, on, 4.6);
    const go = worst(p.accent, on) >= 1.8 ? p.accent : text; // the button in the opening mustn't sink into the page
    const ui = dark ? UI.dark : UI.light;
    const action = readable(p.accent, [ui.surface, ui.field], 3);
    return {
      on, dark, bg: p.bg, bg2: design.background === 'solid' ? p.bg : p.bg2, text,
      soft: readable(mix(text, p.bg, 0.22), on, 4.6),
      accent: readable(p.accent, on, 3.4), // big lettering only
      go, onGo: inkOn(go),
      ui: { ...ui, accent: action, onAccent: inkOn(action), error: readable('#ff453a', [ui.surface, ui.field], 4.6) }
    };
  }
  const BACKGROUND_CSS = {
    solid: c => c.bg, down: c => `linear-gradient(180deg,${c.bg},${c.bg2})`, diagonal: c => `linear-gradient(150deg,${c.bg},${c.bg2})`,
    center: c => `radial-gradient(120vmax 90vmax at 50% 0,${c.bg2},${c.bg})`
  };
  const backgroundCss = design => BACKGROUND_CSS[design.background](colorsFor(design));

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
  // What was typed as an address: 'instagram.com/x' is enough, and anything but a website is dropped.
  const typedLink = value => webLink(value) || (/^[\w-]+(\.[\w-]+)+([/?#]|$)/.test(value) ? `https://${value}` : null);
  const linkName = url => {
    const host = url.replace(/^https?:\/\/(www\.|m\.)?/i, '').split(/[/?#]/)[0].toLowerCase();
    const known = { 'instagram.com': 'אינסטגרם', 'open.spotify.com': 'ספוטיפיי', 'soundcloud.com': 'סאונדקלאוד', 'youtube.com': 'יוטיוב', 'youtu.be': 'יוטיוב', 'tiktok.com': 'טיקטוק', 'facebook.com': 'פייסבוק' };
    return known[host] || host;
  };

  // ---------- Lettering ----------
  const isHebrew = text => /[\u0590-\u05FF]/.test(text);
  const family = font => [font.latin, font.title].filter(Boolean).map(name => `'${name}'`).join(',');
  // How a piece of lettering looks, as a style attribute's value: its own choices over the design's.
  function look(design, target, text = '', kind = STYLES[target]) {
    const own = design.styles[target] || {};
    const bold = own.bold ?? (startsBold(target) || kind === 'names');
    const key = own.font || (kind === 'title' ? design.font : kind === 'names' ? design.namesFont : '');
    const css = [];
    let k = own.size || 1;
    if (key) {
      const f = FONTS[key];
      css.push(`font-family:${family(f)},system-ui,sans-serif`, `font-weight:${f.weights[bold ? f.weights.length - 1 : 0]}`);
      // A font with one weight starts as it is; bold chosen by hand is drawn by the browser.
      if (own.bold && f.weights.length === 1) css.push('font-weight:800', 'font-synthesis:weight');
      k *= (isHebrew(text) && f.hebrewScale) || f.scale || 1;
    } else css.push(`font-weight:${bold ? 700 : 400}`);
    if (own.color) css.push(`color:${own.color}`);
    if (k !== 1) css.push(`--k:${Math.round(k * 1000) / 1000}`);
    return css.join(';');
  }
  function fontHref(design) {
    const wanted = new Map(); // font name -> weights
    const want = (name, weights) => wanted.set(name, [...new Set([...(wanted.get(name) || []), ...weights])]);
    for (const key of new Set([design.font, design.namesFont, ...Object.values(design.styles).map(s => s.font).filter(Boolean)])) {
      const font = FONTS[key];
      if (font.latin) want(font.latin, font.latinWeights || [400]);
      want(font.title, font.weights);
    }
    want(FONTS[design.font].body, [400, 700]);
    const query = [...wanted].map(([name, weights]) => `family=${name.replace(/ /g, '+')}${weights.length === 1 && weights[0] === 400 ? '' : `:wght@${weights.sort((x, y) => x - y).join(';')}`}`);
    return `https://fonts.googleapis.com/css2?${query.join('&')}&display=swap`;
  }

  // ---------- Sections ----------
  // state: 'open' | 'soon' | 'ended' | 'soldout', worked out by the server for each round.
  const ROUND_STATE = { soon: r => (r.salesStart ? `נפתח ב${longDate(r.salesStart)}` : 'ייפתח בקרוב'), ended: () => 'המכירה הסתיימה', soldout: () => 'אזל' };
  function ticketRow(round, prices) {
    const open = round.state === 'open';
    const note = open && round.salesEnd ? `עד ${longDate(round.salesEnd)}` : '';
    return `<li class="ticket${open ? '' : ' is-closed'}">
      <div class="ticket-info"><h3>${esc(round.name)}</h3>${note ? `<p>${esc(note)}</p>` : ''}</div>
      <div class="ticket-buy">${prices ? `<span class="ticket-price">${price(round.priceCents)}</span>` : ''}
      ${open
        ? `<button type="button" class="buy" data-round="${esc(round.id)}" aria-label="הזמנת כרטיס: ${esc(round.name)}">הזמנה</button>`
        : `<span class="ticket-state">${esc(ROUND_STATE[round.state](round))}</span>`}</div>
    </li>`;
  }
  const paragraphs = text => String(text || '').split(/\n\s*\n/).map(t => t.trim()).filter(Boolean);
  // What to write where nothing is written yet. Only the editor shows these.
  const EMPTY = {
    lineup: 'עוד אין אמנים. לחצו כאן כדי להוסיף.', about: 'כתבו כאן פסקה או שתיים על האירוע.', extra: 'כתבו כאן על דוכנים, אוכל, חניה או כל דבר אחר.',
    location: 'עוד אין כתובת. מוסיפים אותה בעמוד האירוע באפליקציה.', rules: 'כתבו כאן את התקנון.', added: 'כתבו כאן, או הוסיפו תמונה או קישור בלוח שבצד.'
  };

  // data: { slug, published, producerName, logoUrl, flyerUrl, design, event: { title, tagline, description,
  // date, time, endTime, location, minAge, contactPhone, extraTitle, extraText, rules, over }, rounds, artists,
  // images: { text1: address } for added sections }
  // edit: marks for the editor, so that a click finds what it landed on. Buyers never get them.
  function bodyHtml(data, { edit = false } = {}) {
    const design = cleanDesign(data.design);
    const e = data.event;
    const shows = key => !design.hidden.includes(key);
    const mark = (name, value) => (edit ? ` data-${name}="${value}"` : '');
    // Lettering in its chosen look; field says which text it is, for writing straight on the page.
    const letters = (target, text, field = '') => ` style="${esc(look(design, target, text))}"${mark('style', target)}${field ? mark('text', field) : ''}`;
    const prose = (target, text, field) => (edit ? `<div class="written" dir="auto"${letters(target, text, field)}>${esc(text)}</div>`
      : paragraphs(text).map(p => `<p dir="auto"${letters(target, p)}>${esc(p)}</p>`).join(''));

    const open = data.rounds.filter(r => r.state === 'open');
    const cheapest = open.length ? Math.min(...open.map(r => r.priceCents)) : null;
    const canBuy = !e.over && open.length > 0 && design.sections.some(s => s.key === 'tickets' && s.on);

    // Each returns what's under the section's title, or nothing when there's nothing to show.
    const CONTENT = {
      tickets: () => (e.over ? '<p class="quiet">האירוע כבר התקיים.</p>'
        : data.rounds.length ? `<ul class="tickets">${data.rounds.map(r => ticketRow(r, shows('prices'))).join('')}</ul>` : '<p class="quiet">הכרטיסים יעלו למכירה בקרוב.</p>'),
      lineup: s => (data.artists.length ? `<ul class="lineup photo-${s.photo}" style="--columns:${s.columns}">${data.artists.map((a, i) => {
        const links = (shows('links') && a.links || []).map(webLink).filter(Boolean);
        const photo = !shows('photos') ? '' : a.photoDataUrl ? `<img src="${esc(a.photoDataUrl)}" alt="">` : s.layout === 'photos' ? `<span class="no-photo" aria-hidden="true">${esc([...a.name.trim()][0] || '')}</span>` : '';
        return `<li${mark('artist', i)}>${s.layout === 'photos' || s.layout === 'list' ? photo : ''}<h3 class="name${shows('names') ? '' : ' unseen'}"${letters('lineup.text', a.name)}><bdi>${esc(a.name).replace(/\//g, '/<wbr>')}</bdi></h3>${a.note && shows('notes') ? `<p class="artist-note"><bdi>${esc(a.note)}</bdi></p>` : ''}
        ${a.startTime && shows('times') ? `<span class="artist-time">${esc(a.startTime)}</span>` : ''}
        ${links.length ? `<p class="artist-links">${links.map(url => `<a href="${esc(url)}" target="_blank" rel="noopener nofollow">${esc(linkName(url))}</a>`).join('')}</p>` : ''}</li>`;
      }).join('')}</ul>` : ''),
      about: () => (e.description || (e.minAge && shows('minAge')) ? `<div class="prose">${e.description || edit ? prose('about.text', e.description, 'description') : ''}
        ${e.minAge && shows('minAge') ? `<p class="quiet">הכניסה מגיל ${esc(e.minAge)} ומעלה, בהצגת תעודה מזהה.</p>` : ''}</div>` : ''),
      extra: s => {
        if (!e.extraText) return '';
        // Big words suit a list ("food, bar, coffee"); longer sentences stay ordinary text.
        const words = e.extraText.split(/[,\n]+/).map(w => w.trim().replace(/\.$/, '')).filter(Boolean);
        return s.layout === 'words' && words.length > 1 && words.every(w => w.length <= 28)
          ? `<ul class="words">${words.map(w => `<li style="${esc(look(design, 'extra.text', w, 'names'))}"${mark('style', 'extra.text')}><bdi>${esc(w)}</bdi></li>`).join('')}</ul>` : `<div class="prose">${prose('extra.text', e.extraText, 'extraText')}</div>`;
      },
      location: () => (e.location ? `<div class="prose"><p${letters('location.text', e.location)}>${esc(e.location)}</p>
        ${shows('maps') ? `<p class="place-links"><a href="https://waze.com/ul?q=${encodeURIComponent(e.location)}&amp;navigate=yes" target="_blank" rel="noopener">ניווט ב־Waze</a>
        <a href="https://www.google.com/maps/search/?api=1&amp;query=${encodeURIComponent(e.location)}" target="_blank" rel="noopener">פתיחה ב־Google Maps</a></p>` : ''}</div>` : ''),
      rules: s => {
        if (!e.rules) return '';
        const text = `<p dir="auto"${letters('rules.text', e.rules, 'rules')}>${esc(e.rules)}</p>`;
        return s.layout === 'fold' ? `<details class="rules-body"${edit ? ' open' : ''}><summary>לקריאת התקנון</summary>${text}</details>` : `<div class="rules-body">${text}</div>`;
      }
    };
    const added = s => {
      const image = data.images?.[s.key], link = typedLink(s.link), words = s.text.split(/[,\n]+/).map(w => w.trim()).filter(Boolean);
      const picture = image ? `<img class="added-image" src="${esc(image)}" alt="">` : '';
      const text = s.layout === 'words' && words.length > 1 && words.every(w => w.length <= 28)
        ? `<ul class="words">${words.map(w => `<li style="${esc(look(design, `${s.key}.text`, w, 'names'))}"${mark('style', `${s.key}.text`)}><bdi>${esc(w)}</bdi></li>`).join('')}</ul>`
        : s.text || (edit && !image && !link) ? `<div class="prose">${s.text ? prose(`${s.key}.text`, s.text, `part:${s.key}`) : ''}</div>` : '';
      const button = link ? `<p class="added-link"><a class="buy" href="${esc(link)}" target="_blank" rel="noopener nofollow">${esc(s.linkText || linkName(link))}</a></p>` : '';
      return s.text || picture || button ? `<div class="added">${picture}<div class="added-text">${text}${button}</div></div>` : '';
    };
    const WRITTEN = { about: 'description', extra: 'extraText', rules: 'rules', ...Object.fromEntries(ADDED.map(key => [key, `part:${key}`])) };
    const menu = []; // the sections that are really on the page, for the header's menu
    const sections = design.sections.filter(s => s.on).map(s => {
      const own = ADDED.includes(s.key);
      let html = own ? added(s) : CONTENT[s.key](s);
      const empty = !html;
      if (empty && !edit && !(own && s.heading)) return '';
      if (empty && edit) html = WRITTEN[s.key] ? `<div class="prose"><div class="written" dir="auto" data-hint="${EMPTY[own ? 'added' : s.key]}"${letters(`${s.key}.text`, '', WRITTEN[s.key])}></div></div>` : `<p class="quiet">${EMPTY[s.key]}</p>`;
      const heading = (s.key === 'extra' && e.extraTitle) || s.heading || HEADINGS[s.key] || '';
      if (heading) menu.push(`<li><a href="#${s.key}">${esc(heading)}</a></li>`);
      // A hidden title is still read out by screen readers, which need it to tell the parts apart.
      return `<section class="part part-${own ? 'added' : s.key} l-${s.layout}${s.align ? ` a-${s.align}` : ''}${s.key === 'rules' ? ' rules' : ''}${empty ? ' is-empty' : ''}" id="${s.key}"${s.space === null ? '' : ` style="--space:${s.space}px"`}${mark('section', s.key)}>${heading || (edit && s.title) ? `<h2${s.title ? '' : ' class="unseen"'}${edit ? ' data-hint="כותרת"' : ''}${letters(`${s.key}.title`, heading, s.key === 'extra' ? 'extraTitle' : `heading:${s.key}`)}>${esc(heading)}</h2>` : ''}${html}</section>`;
    }).join('\n');

    // ----- The opening
    const when = shows('when') ? [eventDates(e), hours(e)].filter(Boolean) : [];
    const place = shows('place') ? e.location : '';
    const brandText = design.brandName === 'event' ? e.title : data.producerName;
    const brand = data.logoUrl ? `<img class="brand-logo" src="${esc(data.logoUrl)}" alt="${esc(data.producerName)}">` : `<span class="brand-name"><bdi>${esc(brandText)}</bdi></span>`;
    // The longest line the title can't break decides how large it may be.
    const f = FONTS[design.styles.title?.font || design.font];
    const words = e.title.trim().split(/\s+/);
    const long = Math.max(3, ...words.map(w => w.length), words.length > 1 ? Math.ceil(e.title.trim().length / 2.6) : 0);
    const wide = (long * f.wide[isHebrew(e.title) ? 1 : 0] * ((isHebrew(e.title) && f.hebrewScale) || f.scale || 1)).toFixed(2);
    const title = `<h1${shows('title') ? '' : ' class="unseen"'}${letters('title', e.title, 'title').replace('style="', `style="--wide:${wide};`)}>${esc(e.title)}</h1>`;
    const intro = `<div class="intro"${mark('section', 'intro')}>${title}
      ${(e.tagline || edit) && shows('tagline') ? `<p class="tagline"${edit ? ' data-hint="שורת משנה"' : ''}${letters('tagline', e.tagline, 'tagline')}>${e.tagline ? `<bdi>${esc(e.tagline)}</bdi>` : ''}</p>` : ''}
      ${when.length || place ? `<dl class="facts">${when.length ? `<div><dt>מתי</dt><dd class="when"${letters('when', when[0])}>${when.map(esc).join('<br>')}</dd></div>` : ''}${place ? `<div><dt>איפה</dt><dd class="where"${letters('place', place)}>${esc(place)}</dd></div>` : ''}</dl>` : ''}
      ${canBuy && shows('heroBuy') ? '<p class="hero-buy"><a class="buy" href="#tickets">לכרטיסים</a></p>' : ''}</div>`;
    const { place: at, side, size, sticky, ratio } = design.flyer;
    const hasFlyer = data.flyerUrl && shows('flyer');
    const flyer = hasFlyer ? `<div class="flyer"${mark('section', 'flyer')}><img src="${esc(data.flyerUrl)}" alt="הפלייר של ${esc(e.title)}"${ratio ? ` style="aspect-ratio:${(1 / ratio).toFixed(4)}"` : ''}></div>` : '';
    const main = `<main>${sections}</main>`;
    const page = !flyer ? `<div class="content">${intro}${main}</div>`
      : at === 'top' ? `<div class="content">${flyer}${intro}${main}</div>`
      : at === 'below' ? `<div class="content">${intro}${flyer}${main}</div>`
      : sticky ? `<div class="beside">${flyer}<div class="content">${intro}${main}</div></div>`
      : `<div class="beside">${flyer}<div class="content">${intro}</div></div><div class="content">${main}</div>`;

    // Opens without a script; js/event-page.js closes it again after a choice.
    const menuHtml = shows('menu') && menu.length > 1 ? `<details class="menu"><summary aria-label="תפריט" title="תפריט"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg></summary><nav class="ui" aria-label="חלקי הדף"><ul>${menu.join('')}</ul></nav></details>` : '';
    const brandHtml = shows('brand') ? brand : '';
    const topBuy = canBuy && shows('topBuy') ? '<a class="top-buy ui" href="#tickets">לכרטיסים</a>' : '';
    const top = menuHtml || brandHtml || topBuy;
    const c = colorsFor(design);
    const radius = { sharp: ['0px', '3px'], soft: ['16px', '12px'], round: ['28px', '999px'] }[design.shape];
    const vars = Object.entries({
      bg: c.bg, text: c.text, soft: c.soft, accent: c.accent, go: c.go, 'on-go': c.onGo,
      ...Object.fromEntries(Object.entries(c.ui).map(([k, v]) => [`ui-${k === 'onAccent' ? 'on-accent' : k}`, v])),
      'top-bg': design.background === 'center' ? c.bg2 : c.bg, radius: radius[0], 'radius-btn': radius[1], space: `${design.gap}px`, width: `${design.width}px`, flyer: `${size}%`, 'body-font': `'${FONTS[design.font].body}'`
    }).map(([k, v]) => `--${k}:${v}`).join(';');
    const phone = shows('phone') ? (e.contactPhone || '').replace(/[^\d+]/g, '') : '';
    return `<body class="${hasFlyer ? `f-${at} on-${side}${at === 'side' && sticky ? ' is-sticky' : ''}` : 'f-none'} a-${design.align} ${c.dark ? 'is-dark' : 'is-light'}${top && design.stickyTop ? ' has-sticky-top' : ''}" style="${esc(`${vars};background:${backgroundCss(design)};color-scheme:${c.dark ? 'dark' : 'light'}`)}">
${top ? `<header class="top"${mark('section', 'brand')}>${menuHtml}<div class="brand">${brandHtml}</div>${topBuy}</header>` : '<div class="no-top"></div>'}
<div class="page">
${page}
</div>
${shows('footer') || phone ? `<footer class="foot">${shows('footer') ? `<p><bdi>${esc(data.producerName)}</bdi></p>` : ''}${phone ? `<p>שאלות? <a href="tel:${esc(phone)}" dir="ltr">${esc(e.contactPhone)}</a></p>` : ''}</footer>` : ''}
${canBuy && shows('buyBar') ? `<div class="buy-bar ui"><span>${!shows('prices') ? '' : cheapest === 0 ? 'כניסה חינם' : `${open.length > 1 ? 'כרטיסים מ־' : 'כרטיס ב־'}${price(cheapest)}`}</span><a class="buy" href="#tickets">לכרטיסים</a></div>` : ''}
<div id="overlay-root"></div>
</body>`;
  }

  // The whole document. `live` adds the script that sells tickets; the editor leaves it out.
  function documentHtml(data, { live = true, edit = false, origin = '', notice = '' } = {}) {
    const design = cleanDesign(data.design);
    const e = data.event;
    const summary = [eventDates(e), hours(e), e.location].filter(Boolean).join(', ');
    const payload = { slug: data.slug, title: e.title, producerName: data.producerName, minAge: e.minAge || null, hasRules: !!e.rules,
      // The order form shows the rules from the page itself, unless they aren't on it.
      rules: e.rules && !design.sections.some(s => s.key === 'rules' && s.on) ? e.rules : undefined, rounds: data.rounds.map(({ id, name, priceCents }) => ({ id, name, priceCents })) };
    return `<!DOCTYPE html>
<html lang="he" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(e.title)} | ${esc(data.producerName)}</title>
<meta name="description" content="${esc(summary)}"><meta name="theme-color" content="${colorsFor(design).bg}">
<meta property="og:type" content="website"><meta property="og:title" content="${esc(e.title)}"><meta property="og:description" content="${esc(summary)}">
${data.shareImageUrl ? `<meta property="og:image" content="${esc(origin + data.shareImageUrl)}"><meta name="twitter:card" content="summary_large_image">` : ''}
${data.published ? '' : '<meta name="robots" content="noindex">'}
${data.logoUrl ? `<link rel="icon" href="${esc(data.logoUrl)}">` : '<link rel="icon" href="/assets/dashboard-favicon-32.png">'}
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link id="event-font" rel="stylesheet" href="${esc(fontHref(design))}"><link rel="stylesheet" href="/css/event.css">${edit ? '<link rel="stylesheet" href="/css/event-canvas.css">' : ''}
${live ? `<script id="event-data" type="application/json">${JSON.stringify(payload).replace(/</g, '\\u003c')}</script><script src="/js/event-page.js" defer></script>` : ''}</head>
${notice ? bodyHtml(data).replace(/<(header|div) class="(no-)?top"/, top => `<p class="draft-note">${esc(notice)}</p>\n${top}`) : bodyHtml(data, { edit })}</html>`;
  }

  return { cleanDesign, colorsFor, contrast, worst, readableUnder, backgroundCss, bodyHtml, documentHtml, fontHref, longDate, eventDates, startsBold, FONTS, PLACES, SIDES, TEMPLATES, LAYOUTS, BACKGROUNDS, ALIGNS, SHAPES, PHOTOS, BRANDS, ELEMENTS, SECTIONS, ADDED, layoutsOf, HEADINGS, PALETTE, STYLES };
});
