process.env.SESSION_SECRET ||= 'event-pages-unit-secret';
const { cleanDesign, colorsFor, contrast, documentHtml, eventDates, follow, fontHref, headerOf, partsIn, restyle, worst, BACKGROUNDS, DATE_FORMATS, ELEMENTS, FONTS, LAYOUTS, SECTIONS, TEMPLATES } = require('../../js/event-render.js');
const { cleanReading } = require('../../api/_lib/flyer-reader');
const { isIsraeliId, hideBuyerId, revealBuyerId, fingerprint } = require('../../api/_lib/buyer-data');
const { isOver, roundState } = require('../../api/_lib/event-pages');

const page = (over = {}) => ({
  slug: 'night-1', published: true, producerName: 'Producer', logoUrl: null, flyerUrl: '/f', design: {}, artists: [], rounds: [],
  event: { title: 'Night', description: '', date: '2027-09-03', time: '', location: '' }, ...over
});

describe('event page', () => {
  it('lets only known choices and real colors into the page', () => {
    const design = cleanDesign({ font: 'x;}body{', theme: '__proto__', align: 'constructor', flyer: { place: 'x', size: 900, side: 'end;}' }, width: '1px;', background: 'toString', palette: { bg: 'red;background:url(x)', accent: '#ABCDEF' }, styles: { title: { font: '__proto__', color: 'red;}', size: 99, bold: 'x' }, constructor: { size: 2 }, 'about.text': { color: '#ABCDEF', bold: true } }, sections: [{ key: 'lineup', on: false }, { key: 'evil' }, { key: 'lineup' }] });
    expect(design.font).toBe('modern');
    expect([design.flyer.place, design.flyer.size, design.flyer.side, design.width, design.background]).toEqual(['side', 100, 'start', 1200, 'solid']);
    expect(design.styles).toEqual({ title: { size: 2 }, 'about.text': { color: '#abcdef', bold: true } });
    expect(design.align).toBe('start');
    expect(design.palette.bg).toBe('#1b1230');
    expect(design.palette.accent).toBe('#abcdef');
    expect(design.sections.map(s => s.key)).toEqual(['lineup', 'about', 'tickets', 'extra', 'location', 'rules']);
    expect(design.sections[0].on).toBe(false);
  });

  it('keeps text readable whatever the flyer colors are', () => {
    const palettes = [['#17a3a8', '#ffffff', '#ff8088', '#8ff5ee'], ['#808080', '#808080', '#808080', '#808080'], ['#ffffff', '#ffff00', '#ffffee', '#eeeeee'], ['#ffea00', '#111111', '#ff0000', '#00ff00'], ['#000000', '#000000', '#000033', '#110000']];
    for (const [bg, text, accent, bg2] of palettes) {
      for (const background of Object.keys(BACKGROUNDS)) {
        const c = colorsFor(cleanDesign({ flyer: {}, background, palette: { bg, bg2: background === 'solid' ? bg2 : bg, text, accent } }));
        expect(c.bg).toBe(bg); // exactly the background that was chosen
        for (const color of [c.text, c.soft]) expect(worst(color, c.on)).toBeGreaterThanOrEqual(4.5);
        expect(worst(c.accent, c.on)).toBeGreaterThanOrEqual(3);
        for (const [ink, under] of [[c.onGo, c.go], [c.ui.onAccent, c.ui.accent]]) expect(contrast(ink, under)).toBeGreaterThanOrEqual(4.5);
        for (const under of [c.ui.surface, c.ui.field]) {
          for (const color of [c.ui.ink, c.ui.quiet, c.ui.error]) expect(contrast(color, under)).toBeGreaterThanOrEqual(4.5);
          expect(contrast(c.ui.accent, under)).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it('escapes what people typed, in the page and in its data', () => {
    const attack = '</script><img src=x onerror=alert(1)>"\'';
    const html = documentHtml(page({
      producerName: attack, artists: [{ name: attack, note: attack, links: ['javascript:alert(1)', 'https://instagram.com/x'] }],
      event: { title: attack, description: attack, tagline: attack, date: '2027-09-03', location: attack, rules: attack, extraText: attack, extraTitle: attack, contactPhone: attack }
    }));
    expect(html).not.toContain('<img src=x');
    expect(html).not.toContain('javascript:');
    expect(html.match(/<\/script>/g)).toHaveLength(2);
  });

  const full = over => page({ artists: [{ name: 'A', links: [] }], rounds: [{ id: '1', name: 'R', priceCents: 100, state: 'open' }], event: { ...page().event, description: 'Text', extraText: 'Food, bar', location: 'Haifa', rules: 'Rules' }, ...over });

  it('shows the whole flyer in every template, whenever there is one', () => {
    for (const template of Object.values(TEMPLATES)) {
      const html = documentHtml(full({ design: template }));
      expect(html.match(/<div class="flyer">/g)).toHaveLength(1);
      expect(html).toContain(`f-${template.flyer.place} on-${template.flyer.side}${template.flyer.sticky ? ' is-sticky' : ''} `);
      expect(documentHtml(full({ design: template, flyerUrl: null }))).toContain('<body class="f-none');
    }
    // A design from before the templates keeps its colors, and its page shows the flyer like any other.
    const old = cleanDesign({ hero: 'print', palette: { bg: '#17a3a8', text: '#ffffff', accent: '#ff8088' }, sections: [{ key: 'lineup', layout: 'cards', tone: 'accent', space: 40, title: false }] });
    expect([old.flyer.place, old.flyer.sticky, old.sections[0].layout, old.sections[0].title, old.sections[0].space]).toEqual(['side', true, 'photos', false, null]);
    expect(contrast(old.palette.text, old.palette.bg)).toBeGreaterThan(6);
  });

  it('draws sections that the producer added, and only what is in them', () => {
    const draw = (section, over = {}) => documentHtml(full({ design: { sections: [{ key: 'text1', ...section }] }, ...over })).split('</head>')[1];
    const html = draw({ heading: '<Parking>', text: 'By <the> gate', link: 'instagram.com/x"y', linkText: 'Photos', layout: 'beside' }, { images: { text1: '/i"1', text2: '/no' } });
    for (const part of ['class="part part-added l-beside', '>&lt;Parking&gt;</h2>', 'By &lt;the&gt; gate', 'src="/i&quot;1"', 'href="https://instagram.com/x&quot;y"', '>Photos</a>', '<a href="#text1">']) expect(html).toContain(part);
    expect(html).not.toContain('/no');
    for (const link of ['javascript:alert(1)', 'data:text/html,x', '//evil', 'word']) expect(draw({ text: 'T', link })).not.toContain('added-link');
    expect(draw({ text: '' })).not.toContain('part-added');
    expect(cleanDesign({ sections: [{ key: 'text9' }, { key: 'text1', text: 5 }] }).sections.filter(s => s.text !== undefined).map(s => [s.key, s.text])).toEqual([['text1', '']]);
  });

  it('lets everything be hidden, and still shows buyers the price, age and rules when they order', () => {
    const design = { hidden: Object.keys(ELEMENTS), sections: Object.keys(SECTIONS).map(key => ({ key, on: false })) };
    const html = documentHtml(full({ design, event: { ...full().event, minAge: 18, contactPhone: '03-1234567' } }));
    const [head, body] = html.split('</head>');
    for (const part of ['<img', '<section', 'class="top"', 'class="foot"', 'buy-bar', 'tel:', '<dt>']) expect(body).not.toContain(part);
    expect(body).toContain('<h1 class="unseen"');
    const payload = JSON.parse(/id="event-data"[^>]*>(.*?)<\/script>/.exec(head)[1]);
    expect([payload.hasRules, payload.rules, payload.minAge, payload.rounds[0].priceCents]).toEqual([true, 'Rules', 18, 100]);
    expect(documentHtml(full())).not.toContain('"rules":');
    const prices = documentHtml(full({ design: { hidden: ['prices', 'photos', 'names', 'maps'] } })).split('</head>')[1];
    for (const part of ['₪', 'no-photo', 'waze.com']) expect(prices).not.toContain(part);
    expect(prices).toContain('data-round="1"');
  });

  it('colors only the marked words, wherever their text is shown, and escapes them', () => {
    const text = 'One <two>\n\nthree four';
    const marks = { title: restyle([], 'A <b> C', 2, 5, { color: '#ff0000' }), description: restyle([], text, 4, 14, { bold: true }), 'name:DJ/X': restyle([], 'DJ/X', 0, 2, { color: '#00ff00', size: 1.5 }) };
    const html = documentHtml(full({ design: { marks }, artists: [{ name: 'DJ/X', links: [] }], event: { ...full().event, title: 'A <b> C', description: text } }));
    expect(html).toContain('>A <span style="color:#ff0000">&lt;b&gt;</span> C</h1>');
    expect(html).toMatch(/One <span[^>]*>&lt;two&gt;<\/span><\/p><p[^>]*><span[^>]*>thr<\/span>ee four/);
    expect(html).toContain('<span style="font-size:1.500em;color:#00ff00">DJ</span>/<wbr>X');
    const bad = cleanDesign({ marks: { title: [{ from: 0, to: 2, head: 'A', color: 'red;}' }, { from: 5, to: 4, head: 'A', bold: true }], 'heading:a"b': [{ from: 0, to: 1, head: 'x', bold: true }], constructor: [], place: 'x' } });
    expect(bad.marks).toEqual({});
  });

  it('keeps marked words marked while the text around them changes, and drops them when they are gone', () => {
    const marks = restyle([], 'one two three', 4, 7, { color: '#ff0000' });
    const words = (parts, text) => partsIn(parts, text).map(m => text.slice(m.from, m.to));
    expect(words(follow(marks, 'one two three', 'zero one two three'), 'zero one two three')).toEqual(['two']);
    expect(words(follow(marks, 'one two three', 'one twos three'), 'one twos three')).toEqual(['twos']);
    expect(follow(marks, 'one two three', 'one three')).toEqual([]);
    expect(words(marks, 'and one two three')).toEqual(['two']); // changed in the app, not in the editor
    expect(words(marks, 'something else')).toEqual([]);
    // Part of a part, then back to plain.
    const both = restyle(marks, 'one two three', 5, 13, { bold: true });
    expect(both.map(m => [m.from, m.to, m.color, m.bold])).toEqual([[4, 5, '#ff0000', undefined], [5, 7, '#ff0000', true], [7, 13, undefined, true]]);
    expect(restyle(both, 'one two three', 0, 13, null)).toEqual([]);
  });

  it('draws letters with a sharp side, in the chosen color or a darker one', () => {
    const shadow = styles => /<h1 style="[^"]*text-shadow:([^;"]*)/.exec(documentHtml(full({ design: { styles } })))?.[1];
    expect(shadow({ title: { depth: 2, shade: '#123456' } })).toBe('0.012em 0.012em 0 #123456,0.024em 0.024em 0 #123456');
    expect(shadow({ title: { depth: 1, color: '#ffffff' } })).toBe('0.012em 0.012em 0 #737373');
    expect(shadow({ title: { depth: 0 } })).toBeUndefined();
    expect(cleanDesign({ styles: { title: { depth: 99, shade: 'x' } } }).styles.title).toEqual({ depth: 10 });
  });

  it('designs the header and each button on its own', () => {
    const design = { stickyTop: true, header: { bg: '#112233', color: '#ffee00', height: 999, logo: 40, place: 'center', line: true }, styles: { brand: { font: 'book' } },
      buttons: { heroBuy: { text: '<Go>', bg: '#ffffff', shape: 'round', size: 1.4 }, order: { fill: 'outline', bg: '#ff0000' }, evil: { bg: '#000000' }, buyBar: { bg: 'red;}', text: ' ' } } };
    const html = documentHtml(full({ design })), body = html.split('</head>')[1];
    for (const part of ['class="top is-filled is-lined is-centered"', '--top-bg:#112233;--top-ink:#ffee00;--head-h:160px;--logo:40px', 'class="brand-name" style="font-family:&#39;Frank Ruhl Libre',
      'style="background:#ffffff;border-color:transparent;color:#000000;border-radius:999px;--b:1.4">&lt;Go&gt;</a>', 'style="background:transparent;border:2px solid #ff0000;color:#ff0000">הזמנה</button>']) expect(body).toContain(part);
    expect(Object.keys(cleanDesign(design).buttons)).toEqual(['heroBuy', 'order']);
    // Without a color of its own, the text on the header is readable on its background.
    const { on, color } = headerOf(cleanDesign({ header: { bg: '#ffffff' }, palette: { bg: '#000000', text: '#ffffff' } }));
    expect(worst(color, on)).toBeGreaterThanOrEqual(4.5);
  });

  it('writes the date in every format', () => {
    const plain = (e, format) => eventDates(e, format).replace(/[\u2066\u2069]/g, '');
    const one = DATE_FORMATS.map(f => plain({ date: '2026-09-04' }, f)), two = DATE_FORMATS.map(f => plain({ date: '2026-09-04', endDate: '2026-09-05' }, f));
    expect(one).toEqual(['יום שישי, 4 בספטמבר 2026', 'יום שישי, 4 בספטמבר', 'שישי 4.9', '4.9.2026', 'Friday, September 4, 2026', 'FRI 04.09.26']);
    expect(two).toEqual(['4 עד 5 בספטמבר 2026', '4 עד 5 בספטמבר', 'שישי עד שבת 4-5.9', '4-5.9.2026', 'September 4-5, 2026', 'FRI-SAT 04-05.09.26']);
    expect(plain({ date: '2026-12-31', endDate: '2027-01-01' }, 'day')).toBe('חמישי עד שישי 31.12-1.1');
    for (const f of DATE_FORMATS) expect(eventDates({ date: '' }, f)).toBe('');
    expect(documentHtml(full({ design: { dateFormat: 'englishShort', hidden: ['hours'] } }))).toMatch(/class="line">\u2066[A-Z]{3} /);
  });

  it('lists in the menu only what is on the page, and keeps the header in view only when asked', () => {
    const items = html => [...html.matchAll(/<li><a href="#(\w+)">([^<]*)/g)].map(m => m.slice(1).join(' '));
    const design = { stickyTop: true, sections: [{ key: 'about', title: false, heading: '<b>' }, { key: 'extra', on: false }] };
    const html = documentHtml(full({ design, event: { ...full().event, location: '' } }));
    expect(items(html)).toEqual(['about &lt;b&gt;', 'lineup ליינאפ', 'tickets כרטיסים', 'rules תקנון האירוע']);
    expect(html).toContain('has-sticky-top');
    const plain = documentHtml(full({ design: { hidden: ['menu'] } })).split('</head>')[1];
    expect(plain).not.toContain('class="menu"');
    expect(plain).not.toContain('has-sticky-top');
  });

  it('draws every layout of every section, with its own spacing and alignment', () => {
    for (const [key, layouts] of Object.entries(LAYOUTS).filter(([key]) => key !== 'added')) {
      for (const layout of Object.keys(layouts)) {
        expect(documentHtml(full({ design: { flyer: {}, sections: [{ key, layout, align: 'center', space: 40 }] } }))).toMatch(new RegExp(`class="part part-${key} l-${layout} a-center[^>]*--space:40px`));
      }
    }
    const photos = documentHtml(full({ artists: [{ name: 'Dana', photoDataUrl: '/p"x', links: [] }, { name: 'שירי', links: [] }], design: { flyer: {}, sections: [{ key: 'lineup', layout: 'photos', columns: 4, photo: 'square' }] } }));
    for (const part of ['photo-square" style="--columns:4"', 'src="/p&quot;x"', 'class="no-photo" aria-hidden="true">ש<']) expect(photos).toContain(part);
  });

  it('gives a piece of text its own font, color, weight and size, and leaves the rest alone', () => {
    const design = { font: 'modern', styles: { 'about.title': { font: 'book', color: '#ff0000', bold: false, size: 1.5 }, 'about.text': { bold: true } } };
    const html = documentHtml(full({ design }));
    expect(html).toContain(`<h2 style="font-family:&#39;Frank Ruhl Libre&#39;,system-ui,sans-serif;font-weight:400;color:#ff0000;--k:1.5">על האירוע`);
    expect(html).toContain('<p dir="auto" style="font-weight:700">Text');
    expect(html).toContain('<h2 style="font-family:&#39;Rubik&#39;,system-ui,sans-serif;font-weight:800">ליינאפ');
    expect(fontHref(cleanDesign(design))).toContain('Frank+Ruhl+Libre:wght@400;700');
    expect(html).not.toContain('data-style');
    expect(documentHtml(full({ design }), { live: false, edit: true })).toContain('data-style="about.title" data-text="heading:about"');
  });

  it('hides a section title from the eye only, and not the section', () => {
    const html = documentHtml(page({ design: { sections: [{ key: 'about', title: false }] }, event: { ...page().event, description: 'Text', extraText: 'Stands' } }));
    expect(html).toMatch(/<h2 class="unseen"[^>]*>על האירוע<\/h2>/);
    expect(html).toMatch(/<h2 style=[^>]*>דוכנים/);
  });

  it('leaves out hidden elements, and can name the event instead of the producer', () => {
    const data = page({ artists: [{ name: 'A', note: 'Label', startTime: '23:00', links: ['https://instagram.com/a'] }], rounds: [{ id: '1', name: 'R', priceCents: 100, state: 'open' }], event: { ...page().event, tagline: 'Line', location: 'Haifa', rules: 'Rules' } });
    const all = documentHtml(data);
    for (const text of ['class="top"', 'buy-bar', 'hero-buy', '<bdi>Line<', '<dt>מתי', '<dt>איפה', '>Label<', '23:00', 'אינסטגרם', 'class="foot"']) expect(all).toContain(text);
    const hidden = ['brand', 'menu', 'topBuy', 'heroBuy', 'buyBar', 'tagline', 'when', 'place', 'notes', 'times', 'links', 'footer', 'rules'];
    const bare = documentHtml({ ...data, design: { hidden } }).split('</head>')[1];
    for (const text of ['class="top"', 'buy-bar', 'hero-buy', '<bdi>Line<', '<dt>', '>Label<', '23:00', 'אינסטגרם', 'class="foot"']) expect(bare).not.toContain(text);
    expect(bare).toContain('class="rules-body"');
    expect(bare).toContain('data-round="1"');
    expect(documentHtml({ ...data, design: { hidden } }, { notice: 'Draft' })).toContain('draft-note');
    expect(all).toContain('<span class="brand-name" style="font-weight:700"><bdi>Producer');
    expect(documentHtml({ ...data, design: { brandName: 'event' } })).toContain('<span class="brand-name" style="font-weight:700"><bdi>Night');
  });

  it('writes the dates of an event that goes on over a few days', () => {
    expect(eventDates({ date: '2026-09-04', endDate: '2026-09-05' })).toBe('4 עד 5 בספטמבר 2026');
    expect(eventDates({ date: '2026-12-31', endDate: '2027-01-01' })).toBe('31 בדצמבר 2026 עד 1 בינואר 2027');
    expect(eventDates({ date: '2026-09-05', endDate: '' })).toBe('שבת, 5 בספטמבר 2026');
  });

  it('closes sales at 6 in the morning after the last day', () => {
    const job = { date: '2026-09-04', status: 'upcoming' };
    expect(isOver(job, { day: '2026-09-05', time: '05:59' })).toBe(false);
    expect(isOver(job, { day: '2026-09-05', time: '06:00' })).toBe(true);
    expect(isOver({ ...job, endDate: '2026-09-05' }, { day: '2026-09-05', time: '23:00' })).toBe(false);
    const round = { quantity: 2, soldCount: 1, salesStart: null, salesEnd: null };
    const now = { day: '2026-08-01', time: '12:00' };
    expect(roundState(round, false, now)).toBe('open');
    expect(roundState({ ...round, soldCount: 2 }, false, now)).toBe('soldout');
    expect(roundState({ ...round, salesStart: '2026-08-02' }, false, now)).toBe('soon');
    expect(roundState({ ...round, salesEnd: '2026-07-31' }, false, now)).toBe('ended');
    expect(roundState(round, true, now)).toBe('ended');
  });

  it('takes from a flyer reading only values of the expected kind', () => {
    const r = cleanReading({ title: 'SYCHO', date: '2026-02-30', endDate: '2026-09-05', time: '25:00', minAge: 500, slug: 'Sycho Party!', artists: [{ name: 'A', note: 'Label', time: '23:30' }, { name: '' }, null], logoBox: { found: true, x: 0, y: 0, width: 9, height: 1 }, design: { font: 'groovy', namesFont: '};x', palette: { bg: 'teal' } } });
    expect(r.title).toBe('SYCHO');
    expect(r.date).toBe('');
    expect(r.time).toBe('');
    expect(r.minAge).toBe(null);
    expect(r.slug).toBe('sycho-party');
    expect(r.artists).toEqual([{ name: 'A', note: 'Label', startTime: '23:30' }]);
    expect(r.logoBox).toBe(null);
    expect(r.design.font).toBe('groovy');
    expect([r.design.namesFont, r.design.flyer.place, r.design.flyer.sticky]).toEqual(['groovy', 'side', true]);
    expect(cleanReading(null).artists).toEqual([]);
    expect(Object.keys(FONTS)).toContain('poster');
  });

  it('checks, encrypts and fingerprints ID numbers', () => {
    expect(isIsraeliId('123456782')).toBe(true);
    expect(isIsraeliId('123456789')).toBe(false);
    expect(isIsraeliId('000000000')).toBe(false);
    const stored = hideBuyerId('123456782');
    expect(stored).not.toContain('123456782');
    expect(hideBuyerId('123456782')).not.toBe(stored);
    expect(revealBuyerId(stored)).toBe('123456782');
    expect(revealBuyerId('AAAA')).toBe(null);
    expect(fingerprint('a', '1')).toBe(fingerprint('a', '1'));
    expect(fingerprint('a', '1')).not.toBe(fingerprint('b', '1'));
  });
});
