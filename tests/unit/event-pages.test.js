process.env.SESSION_SECRET ||= 'event-pages-unit-secret';
const { ART, openWith, dressSection, pieceHtml, PICTURES, PLANS, planOf, SCENES, layoutsOf, footerOf, arrange, inkFor, sectionColors, blurb, cleanWords, inkOf, kitFromWords, nameLines, starter, wearKit, HEROES, KITS, MOTIFS, TITLES, cleanDesign, colorsFor, contrast, documentHtml, eventDates, follow, fontHref, headerOf, partsIn, restyle, stripColors, worst, BACKGROUNDS, DATE_FORMATS, ELEMENTS, FONTS, LAYOUTS, SECTIONS, TEMPLATES } = require('../../js/event-render.js');
const EventText = require('../../js/event-text.js');
const { onlineFee } = require('../../api/_lib/billing.js');
const T = require('../../js/event-templates.js');
const D = require('../../js/event-drawing.js');
const { costOf } = require('../../api/_lib/ai-usage');
const { cleanReading, KIT_NOTES } = require('../../api/_lib/flyer-reader');
const { assist, cleanAnswer } = require('../../api/_lib/page-assistant');
const { apply, guide } = require('../../js/event-changes.js');
const { isIsraeliId, hideBuyerId, revealBuyerId, fingerprint } = require('../../api/_lib/buyer-data');
const { isOver, roundState } = require('../../api/_lib/event-pages');

const page = (over = {}) => ({
  slug: 'night-1', published: true, producerName: 'Producer', logoUrl: null, flyerUrl: '/f', design: {}, artists: [], rounds: [],
  event: { title: 'Night', description: '', date: '2027-09-03', time: '', location: '' }, ...over
});

describe('event page', () => {
  it('keeps a width that was chosen, inside its limits, and never squeezes anything on a phone', () => {
    const d = cleanDesign({ flyer: {}, spots: { 'lineup.cards': { wide: 55 }, facts: { wide: 5 }, title: { wide: 50 }, tagline: { wide: '40%;}' } }, buttons: { heroBuy: { wide: 9000 } }, sections: [{ key: 'tickets', wide: 60 }, { key: 'about', wide: 'x' }] });
    expect(d.spots).toEqual({ 'lineup.cards': { wide: 55 }, facts: { wide: 20 } });
    expect(d.buttons).toEqual({ heroBuy: { wide: 560 } });
    expect(d.sections.map(s => s.wide).filter(Boolean)).toEqual([60]);
    const html = documentHtml(page({ design: d, artists: [{ name: 'A', links: [] }], rounds: [{ id: 'a', name: 'A', priceCents: 100, feeCents: 5, state: 'open' }], event: { ...page().event, title: 'Night', location: 'Tel Aviv' } }));
    expect(html).toContain('max-width:max(60%,min(100%,340px))');
    expect(html).toContain('max-width:max(55%,min(100%,340px))');
    expect(html).toContain('width:560px');
  });
  it('lets only known choices and real colors into the page', () => {
    const design = cleanDesign({ font: 'x;}body{', theme: '__proto__', align: 'constructor', flyer: { place: 'x', size: 900, side: 'end;}' }, width: '1px;', background: 'toString', palette: { bg: 'red;background:url(x)', accent: '#ABCDEF' }, styles: { title: { font: '__proto__', color: 'red;}', size: 99, bold: 'x' }, constructor: { size: 2 }, 'about.text': { color: '#ABCDEF', bold: true } }, sections: [{ key: 'lineup', on: false }, { key: 'evil' }, { key: 'lineup' }] });
    expect(design.font).toBe('modern');
    expect([design.flyer.place, design.flyer.size, design.flyer.side, design.width, design.background]).toEqual(['side', 100, 'start', 1200, 'solid']);
    expect(design.styles).toEqual({ title: { size: 2 }, 'about.text': { color: '#abcdef', bold: true } });
    expect(design.align).toBe('start');
    expect(design.palette.bg).toBe('#1b1230');
    expect(design.palette.accent).toBe('#abcdef');
    expect(design.sections.map(s => s.key)).toEqual(['lineup', 'about', 'tickets', 'rooms', 'stands', 'extra', 'location', 'rules']);
    // A page from before there were rooms and stands doesn't get them by itself.
    expect(design.sections.filter(s => s.items).map(s => [s.on, s.items])).toEqual([[false, []], [false, []]]);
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
    expect(html.match(/<\/script>/g)).toHaveLength(4);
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
    expect(html).toMatch(/One <span[^>]*>&lt;two&gt;<\/span>\n\n<span[^>]*>thr<\/span>ee four/);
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

  it('says in small print what a ticket costs in all, wherever its price is', () => {
    const rounds = [{ id: '1', name: 'R', priceCents: 18000, feeCents: 900, state: 'open' }, { id: '2', name: 'S', priceCents: 9900, feeCents: 495, state: 'open' }, { id: '3', name: 'F', priceCents: 0, feeCents: 0, state: 'open' }];
    const lines = html => [...html.matchAll(/class="ticket-cost"[^>]*>([^<]*)/g)].map(m => m[1]);
    expect(lines(documentHtml(full({ rounds })))).toEqual(['180 ₪ מחיר כרטיס + 9 ₪ דמי רכישה אונליין', '99 ₪ מחיר כרטיס + 4.95 ₪ דמי רכישה אונליין']);
    // The price itself is the total, on the row and in the bar at the bottom.
    const prices = documentHtml(full({ rounds }));
    expect([...prices.matchAll(/class="ticket-price">([^<]*)/g)].map(m => m[1])).toEqual(['189 ₪', '103.95 ₪', 'חינם']);
    expect(documentHtml(full({ rounds: [rounds[0]] }))).toContain('כרטיס ב־189 ₪');
    // Its words and look can be changed, or it can be taken off.
    const own = documentHtml(full({ rounds, design: { cost: { ticket: '<b>', fee: 7 }, styles: { 'ticket.text': { color: '#ff0000', size: 1.2 } } } }));
    expect(own).toContain('style="font-weight:400;color:#ff0000;--own:1.2;--k:1.2">180 ₪ &lt;b&gt; + 9 ₪ דמי רכישה אונליין</p>');
    expect(lines(documentHtml(full({ rounds, design: { hidden: ['cost'] } })))).toEqual([]);
    const hidden = documentHtml(full({ rounds, design: { hidden: ['prices'] } }));
    expect(lines(hidden)).toEqual([]);
    expect(JSON.parse(/id="event-data"[^>]*>(.*?)<\/script>/.exec(hidden)[1]).rounds.map(r => r.feeCents)).toEqual([900, 495, 0]);
    expect([onlineFee(18000, 0), onlineFee(18000, 300), onlineFee(0, 0), onlineFee(9900, null)]).toEqual([900, 540, 0, 495]);
  });

  it('says when a ticket is sold until, the date and how many are left, as the producer chose', () => {
    const rounds = [{ id: '1', name: 'R', priceCents: 0, state: 'open', salesEnd: '2027-08-01', left: 21 }, { id: '2', name: 'S', priceCents: 0, state: 'open', left: 20 }, { id: '3', name: 'F', priceCents: 0, state: 'open', left: 1 }, { id: '4', name: 'X', priceCents: 0, state: 'soldout', left: 0 }];
    const notes = design => [...documentHtml(full({ rounds, design })).matchAll(/class="ticket-note"[^>]*>([^<]*)/g)].map(m => m[1]);
    // No dates on the tickets unless the producer asks for them.
    expect(notes({})).toEqual([]);
    expect(notes({ tickets: { until: true } })).toEqual(['במכירה עד יום ראשון, 1 באוגוסט 2027']);
    expect(documentHtml(full({ rounds }))).not.toContain('"left"');
    expect(notes({ tickets: { left: 'low' } })).toEqual(['נשארו 20 כרטיסים', 'נשאר כרטיס אחרון']);
    expect(notes({ tickets: { left: 'always' } })).toEqual(['נשארו 21 כרטיסים', 'נשארו 20 כרטיסים', 'נשאר כרטיס אחרון']);
    expect(notes({ tickets: { date: true } })).toHaveLength(4);
    expect(cleanDesign({ tickets: { date: 'yes', left: '<b>' } }).tickets).toEqual({ date: false, until: false, left: 'off' });
  });

  it('breaks the lines of a name where the producer did, for as long as it is the same name', () => {
    const event = { ...full().event, title: 'Night Of Light' }, lines = { title: ' Night  Of\n\nLight ', brand: 'Pro\nducer', evil: 'a\nb' };
    expect(cleanDesign({ lines }).lines).toEqual({ title: 'Night Of\nLight', brand: 'Pro\nducer' });
    const html = documentHtml(full({ event, design: { lines, marks: { brand: restyle([], 'Producer', 0, 3, { color: '#00ff00' }) } } }));
    expect(html).toMatch(/<h1[^>]*>Night Of\nLight<\/h1>/);
    expect(html).toContain('<title>Night Of Light |');
    expect(html).toMatch(/class="brand-name"[^>]*><bdi><span style="color:#00ff00">Pro<\/span>ducer<\/bdi>/); // "Pro ducer" is another name
    expect(documentHtml(full({ design: { lines } }))).not.toContain('Light');
  });

  it('designs the two strips, and keeps whatever was not chosen readable', () => {
    const strips = { ticket: { bg: '#fff000', shape: 'sharp', price: '#0000ff', float: true, text: 'x' }, buyBar: { bg: '#101010', float: true, text: '<Now>', size: 9, clear: true }, evil: { bg: '#000000' } };
    const body = documentHtml(full({ design: { strips } })).split('</head>')[1];
    expect(body).toMatch(/<ul class="tickets" style="--ui-surface:#fff000;--ui-ink:#000000;[^"]*--price:#0000ff;--radius:0px"/);
    expect(body).toMatch(/class="buy-bar ui is-floating" style="--ui-surface:#101010;--ui-ink:#ffffff;[^"]*--s:1.5"[^>]*><span class="buy-bar-text">&lt;Now&gt;/);
    expect(cleanDesign({ strips }).strips).toEqual({ ticket: { bg: '#fff000', shape: 'sharp', price: '#0000ff' }, buyBar: { bg: '#101010', float: true, text: '<Now>', size: 1.5 } });
    for (const bg of ['#808080', '#ff5c8a', '#ffffff', '#000000', null]) {
      for (const clear of [true, false]) {
        const v = stripColors(cleanDesign({ strips: { ticket: { ...(bg ? { bg } : {}), clear } } }), 'ticket');
        for (const color of [v.ink, v.quiet]) expect(worst(color, v.on)).toBeGreaterThanOrEqual(4.5);
        expect(worst(v.accent, v.on)).toBeGreaterThanOrEqual(1.6);
      }
    }
    expect(documentHtml(full()).split('</head>')[1]).toContain('<ul class="tickets">');
  });

  it('has a share button at the top of every page, unless it was hidden', () => {
    for (const design of [{}, null, { hero: 'print', hidden: ['brand', 'menu', 'topBuy'] }]) expect(documentHtml(full({ design }))).toMatch(/<header class="top"[^]*data-share[^]*<\/header>/);
    expect(documentHtml(full({ design: { hidden: ['share'] } }))).not.toContain('data-share');
  });

  it('keeps every line as it was typed, and lays out the items of a list', () => {
    const description = 'A\n\n\nB <b>\n• one\n12. two\n-3 no';
    const text = html => /<div class="written[^>]*>([^]*?)<\/div>/.exec(html)[1];
    const event = { ...full().event, description };
    const html = text(documentHtml(full({ event })));
    expect(html).toBe('A\n\n\nB &lt;b&gt;\n<span class="item"><span class="item-mark">• </span>one</span>\n<span class="item"><span class="item-mark">12. </span>two</span>\n-3 no');
    expect(text(documentHtml(full({ event }), { edit: true }))).toBe(html);
    // Words with a color of their own are found in the whole text, also inside an item.
    const marks = { description: restyle([], description, description.indexOf('one'), description.indexOf('one') + 3, { color: '#ff0000' }) };
    expect(text(documentHtml(full({ event, design: { marks } })))).toMatch(/• <\/span><span style="color:#ff0000">one<\/span><\/span>/);
  });

  it('lays out a paragraph as it was designed, and nothing else gets into the page', () => {
    const blocks = { 'about.text': { align: 'left', line: 9, wide: 5, bg: '#FFFFFF', evil: 'x' }, 'title': { align: 'left' }, 'rules.text': { align: 'x;}', line: '2', wide: null, bg: 'red' } };
    expect(cleanDesign({ blocks }).blocks).toEqual({ 'about.text': { align: 'left', line: 2.6, wide: 30, bg: '#ffffff' } });
    const html = documentHtml(full({ design: { blocks } }));
    const [, color] = /class="written is-boxed" dir="auto" style="[^"]*color:(#\w{6});text-align:left;--item:1;--line:2.6;background:#ffffff"/.exec(html);
    expect(contrast(color, '#ffffff')).toBeGreaterThanOrEqual(4.5);
    expect(html).toContain('<div class="prose" style="width:100%;max-width:max(30%,min(100%,340px)) !important;box-sizing:border-box;margin-inline:auto 0">');
  });

  describe('lists', () => {
    // "|" is the cursor, or the two ends of what's selected.
    const run = (name, marked, ...rest) => {
      const from = marked.indexOf('|'), to = Math.max(from, marked.lastIndexOf('|') - 1), text = marked.replace(/\|/g, '');
      const step = EventText[name](text, from, to, ...rest);
      if (!step) return null;
      const out = EventText.apply(text, step.edits);
      return `${out.slice(0, step.from)}|${step.to > step.from ? `${out.slice(step.from, step.to)}|` : ''}${out.slice(step.to)}`;
    };
    it('enters a new line, the next item, or leaves the list', () => {
      expect(run('enter', 'a|b')).toBe('a\n|b');
      expect(run('enter', run('enter', run('enter', 'a|')))).toBe('a\n\n\n|');
      expect(run('enter', '• a|b')).toBe('• a\n• |b');
      expect(run('enter', '• a\n• |\nb')).toBe('• a\n|\nb');
      expect(run('enter', '1. a|\n2. b\n3. c\nd\n4. e')).toBe('1. a\n2. |\n3. b\n4. c\nd\n4. e');
      expect(run('enter', '|• a')).toBe('\n|• a');
      expect(run('enter', '9) a|\n10) b')).toBe('9) a\n10) |\n11) b');
      expect(run('enter', 'a|bc|d')).toBe('a\n|d');
    });
    it('makes lines a list, changes its kind and takes it off', () => {
      expect(run('list', 'a\nb|', '•')).toBe('a\n• b|');
      expect(run('list', '|', '1')).toBe('1. |');
      expect(run('list', '|a\n\nb\nc|\nd', '1')).toBe('1. |a\n\n2. b\n3. c|\nd');
      expect(run('list', '|1. a\n2. b|', '✓')).toBe('|✓ a\n✓ b|');
      expect(run('list', '|✓ a\n✓ b|', '✓')).toBe('|a\nb|');
      expect(run('list', '1. a\nb|', '1')).toBe('1. a\n2. b|');
      expect(run('back', '• |a')).toBe('|a');
      expect([run('back', '• a|'), run('back', 'a|')]).toEqual([null, null]);
    });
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
    const items = html => [...html.split('<footer')[0].matchAll(/<li><a href="#(\w+)">([^<]*)/g)].map(m => m.slice(1).join(' '));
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
        expect(documentHtml(full({ design: { flyer: {}, sections: [{ key, layout, align: 'center', space: 40, items: [{ name: 'Main', note: 'Techno', text: '<b>' }] }] } }))).toMatch(new RegExp(`class="part part-${key} l-${layout} a-center[^>]*--space:40px`));
      }
    }
    const photos = documentHtml(full({ artists: [{ name: 'Dana', photoDataUrl: '/p"x', links: [] }, { name: 'שירי', links: [] }], design: { flyer: {}, sections: [{ key: 'lineup', layout: 'photos', columns: 4, photo: 'square' }] } }));
    for (const part of ['photo-square" style="--columns:4"', 'src="/p&quot;x"', 'class="no-photo" aria-hidden="true">ש<']) expect(photos).toContain(part);
  });

  const FLYER = { main: '#09a5a9', accent: '#fa686a', second: '#fbb7b9', light: '#fdf8f8', dark: '#041619' };
  it('uses only the flyer\'s own colors in every kit, unchanged, and keeps them readable', () => {
    const palettes = [FLYER, { main: '#f8e7d8', accent: '#e43a3a', second: '#ecc679', light: '#f8e7d8', dark: '#293258' }, { main: '#808080', accent: '#828282', second: '#7f7f7f', light: '#909090', dark: '#707070' }];
    for (const colors of palettes) {
      const own = [...Object.values(colors), '#ffffff', '#000000']; // plain white or black only where none of them can be read
      const grounds = new Set();
      for (const key of Object.keys(KITS)) {
        const design = cleanDesign(wearKit(cleanDesign({ flyer: {}, colors }), key)), c = colorsFor(design);
        grounds.add(c.bg);
        // The one kit with a look of its own stands on a deeper shade of the flyer's strongest color.
        if (!KITS[key].look) for (const color of [c.bg, c.text, c.soft, c.accent, c.go, c.onGo, ...c.tones, ...c.tones.map(tone => inkOf(colors, tone))]) expect(own).toContain(color);
        for (const color of [c.text, c.soft]) expect(worst(color, c.on)).toBeGreaterThanOrEqual(4.5);
        for (const [ink, under] of [[c.onGo, c.go], [c.ui.onAccent, c.ui.accent], ...c.tones.map(tone => [inkOf(colors, tone), tone])]) expect(contrast(ink, under)).toBeGreaterThanOrEqual(4.5);
      }
      expect(grounds.size).toBeGreaterThanOrEqual(3);
    }
    expect(arrange(FLYER, 'dark').bg).toBe('#041619');
    expect(cleanDesign({ colors: { ...FLYER, dark: 'red;}' } }).colors).toBe(null);
  });

  it('can show the flyer itself, whole, in the opening of any kit', () => {
    for (const key of Object.keys(KITS)) {
      const design = cleanDesign({ ...wearKit(starter({ colors: FLYER, flyer: { ratio: 1.4 } }), key), hero: 'flyer', hidden: ['flyer'] }), html = documentHtml(full({ design })).split('</head>')[1];
      expect(html.match(/<div class="hero-flyer">/g)).toHaveLength(1);
      expect(html).toContain('aspect-ratio:0.7143');
      expect(html).not.toContain('<div class="flyer">');
      // Without a flyer there's still an opening.
      expect(documentHtml(full({ design, flyerUrl: null }))).toContain('hero h-flood');
    }
    expect(wearKit(cleanDesign({}), 'graphic').hidden).toContain('flyer');
    const ask = (flyerUrl, path, value) => apply({ flyerUrl, design: {}, event: {} }, [{ path, value }]);
    expect([ask(null, 'kit', 'graphic').done, ask(null, 'design.hero', 'flyer').done, ask('/f', 'design.hero', 'flyer').design.hidden]).toEqual([0, 0, ['flyer']]);
  });

  it('offers the page with the flyer beside it first, and takes its look off again with another kit', () => {
    expect(Object.keys(KITS)[0]).toBe('beside');
    const before = cleanDesign({ ...starter({ colors: FLYER, flyer: { ratio: 1.2 } }, { kit: 'echo' }), styles: { 'rules.text': { size: 1.4 } }, footer: { layout: 'giant', text: 'שלום' } });
    const on = cleanDesign(wearKit(before, 'beside')), html = documentHtml(full({ design: on })).split('</head>')[1], c = colorsFor(on);
    expect(html).toContain('<div class="flyer">');
    expect([on.background, on.stickyTop, on.header.bg, on.strips.ticket.bg, on.flyer.place]).toEqual(['down', true, '#000000', '#000000', 'side']);
    expect(on.hidden).toEqual(expect.arrayContaining(['title', 'heroBuy']));
    expect(on.hidden).not.toContain('flyer');
    for (const under of [c.bg, c.bg2]) expect(contrast(c.text, under)).toBeGreaterThanOrEqual(4.5);
    // Something that the producer changed afterwards is theirs and stays; the rest of the look goes.
    const mine = cleanDesign({ ...on, buttons: { ...on.buttons, order: { bg: '#123456' } } }), off = cleanDesign(wearKit(mine, 'echo'));
    expect(off.buttons).toEqual({ order: { bg: '#123456' } });
    expect({ ...off, buttons: {} }).toEqual({ ...before, buttons: {}, kit: 'echo' });
    // Without a flyer the name is in the opening, and nothing is hidden.
    const plain = cleanDesign(wearKit(cleanDesign({ flyer: {} }), 'beside'));
    expect(plain.hidden).toEqual([]);
    expect(documentHtml(full({ flyerUrl: null, design: plain }))).toContain('hero h-flood');
  });

  it('starts a new page as a finished site, and keeps examples away from buyers', () => {
    const design = starter({ colors: FLYER, flyer: {} }, { kit: 'echo', stands: [{ name: 'Food', note: '', text: '' }] });
    expect(design.sections.map(s => s.key)).toEqual(['about', 'lineup', 'rooms', 'tickets', 'stands', 'extra', 'location', 'rules']);
    expect(design.hidden).toEqual(['flyer']);
    const at = key => design.sections.find(s => s.key === key);
    expect([at('rooms').sample, at('stands').sample, at('stands').items[0].name]).toEqual([true, false, 'Food']);
    const draw = over => documentHtml(full({ design, flyerUrl: '/f', ...over }));
    expect(draw({ published: true })).not.toContain('id="rooms"');
    expect(draw({ published: true })).toContain('id="stands"');
    expect(draw({ published: false })).toContain('id="rooms"');
    expect(draw()).not.toContain('<div class="flyer">');
    expect(blurb('Night', ['חוף']).split('\n\n').length).toBeGreaterThanOrEqual(2);
  });

  it('draws every opening, title style and pattern, with the name written once for screen readers', () => {
    const attack = '<img src=x>';
    for (const hero of Object.keys(HEROES)) for (const titles of Object.keys(TITLES)) {
      const html = documentHtml(full({ flyerUrl: null, design: { flyer: {}, hero, titles, motif: 'grid' }, event: { ...page().event, title: `Night ${attack}`, description: 'Text', date: '2027-09-03', endDate: '2027-10-01' } }));
      expect(html.match(/<h1/g)).toHaveLength(1);
      expect(html.match(/<h2/g)).toHaveLength(html.match(/<section/g).length);
      expect(html).not.toContain(attack);
      if (!['simple', 'flyer'].includes(hero)) expect(html).toContain(`hero h-${hero}`);
    }
    for (const motif of Object.keys(MOTIFS).filter(m => m !== 'none')) expect(documentHtml(full({ design: { motif } }))).toContain(`class="m-${motif}"`);
    expect(cleanDesign({ hero: '__proto__', titles: 'x', motif: 'constructor', kit: 'toString' })).toMatchObject({ hero: 'simple', titles: 'plain', motif: 'none', kit: null });
    // A name keeps the producer's own lines, and otherwise is broken evenly.
    expect(nameLines('SYCHO')).toEqual([{ text: 'SYCHO', at: 0 }]);
    expect(nameLines('לילה לבן בנמל').map(l => l.text)).toEqual(['לילה לבן', 'בנמל']);
    expect(nameLines('A\nlong name').map(l => l.text)).toEqual(['A', 'long name']);
  });

  it('builds a page in every structure, with each section on it once and a place to link to', () => {
    for (const plan of Object.keys(PLANS)) for (const key of ['liquid', 'warehouse', 'tape', 'plain']) {
      const design = cleanDesign({ ...wearKit(starter({ flyer: {} }), key), plan }), html = documentHtml(full({ flyerUrl: null, design })).split('</head>')[1], real = planOf(plan, design.hero);
      expect(html).toContain(`<body class="f-none p-${real} `);
      for (const id of ['about', 'lineup', 'tickets', 'location', 'rules']) {
        expect(html.match(new RegExp(` id="${id}"`, 'g'))).toHaveLength(1);
        expect(html.match(new RegExp(`class="part part-${id} `, 'g'))).toHaveLength(1);
        expect(html).toContain(`href="#${id}"`);
      }
      // Cells with a color of their own keep their text readable on it.
      for (const [, bg, text] of html.matchAll(/class="cell[^"]*has-fill" style="--bg:(#\w{6});--text:(#\w{6})/g)) expect(contrast(bg, text)).toBeGreaterThanOrEqual(4.5);
    }
    // Beside a flyer that's shown whole there's no room for another structure, and not every opening fits half of the window.
    expect([planOf('boxes', 'flood', true), planOf('halves', 'board'), planOf('halves', 'arch'), planOf('sheets', 'board')]).toEqual(['column', 'boxes', 'halves', 'sheets']);
    expect(cleanDesign({ plan: '<b>' }).plan).toBe('column');
  });

  it('repeats names of the line-up in an opening only for the eye, and only when they show', () => {
    const page = (kit, more = {}) => { const design = { ...wearKit(starter({ flyer: {} }), kit), ...more }; return documentHtml(full({ flyerUrl: null, design, artists: ['Dana', 'Koro', 'Luma'].map(name => ({ name, note: 'Live', links: [] })) })).split('</head>')[1]; };
    for (const kit of ['silk', 'rims']) {
      expect(page(kit)).toMatch(/<div class="bill" aria-hidden="true"/);
      expect(page(kit, { hidden: ['flyer', 'names'] })).not.toContain('class="bill"');
      const off = wearKit(starter({ flyer: {} }), kit).sections.map(s => (s.key === 'lineup' ? { ...s, on: false } : s));
      expect(page(kit, { sections: off })).not.toContain('class="bill"');
    }
    // The copy that changes color where the picture crosses the name isn't read twice either.
    expect(page('chrome')).toMatch(/<div class="cut-ink" aria-hidden="true">/);
    // Each artist's drawn sound is their own, and always the same.
    const sounds = [...page('rims').matchAll(/<svg class="sound"[^>]*><path d="([^"]+)"/g)].map(m => m[1]);
    expect(sounds.length).toBeGreaterThan(1);
    expect(new Set(sounds).size).toBe(sounds.length);
    expect(sounds).toEqual([...page('rims').matchAll(/<svg class="sound"[^>]*><path d="([^"]+)"/g)].map(m => m[1]));
  });

  it('counts only what buyers really see', () => {
    const page = (over = {}, change = s => s) => { const design = wearKit(starter({ flyer: {} }, { rooms: [{ name: 'Hall' }, { name: 'Yard' }, { name: '' }] }), 'fiesta'); design.sections = design.sections.map(change); return documentHtml(full({ flyerUrl: null, published: true, design, artists: [1, 2, 3, 4].map(n => ({ name: `A${n}`, links: [] })), ...over })).split('</head>')[1]; };
    const numbers = html => [...(/<p class="counts">(.*?)<\/p>/.exec(html)?.[1] || '').matchAll(/<b[^>]*>(\d+)<\/b> ([^<]+)/g)].map(m => `${m[1]} ${m[2]}`);
    expect(numbers(page())).toEqual(expect.arrayContaining(['4 אמנים', '2 רחבות']));
    expect(page()).toMatch(/<p class="tally"><span class="count"><b[^>]*>4<\/b> אמנים/);
    // A section that's off, an example, and one of something aren't counted.
    expect(numbers(page({}, s => (s.key === 'lineup' ? { ...s, on: false } : s.key === 'rooms' ? { ...s, sample: true } : s))).join()).not.toMatch(/אמנים|רחבות/);
    expect(numbers(page({ artists: [{ name: 'A', links: [] }] })).join()).not.toContain('אמנים');
    const night = numbers(page({ event: { ...full().event, date: '2027-06-17', endDate: '', time: '22:00', endTime: '06:30' } }));
    expect(night).toContain('9 שעות');
    expect(numbers(page({ event: { ...full().event, date: '2027-06-17', endDate: '2027-06-19', time: '22:00', endTime: '06:00' } }))).toContain('3 ימים');
  });

  it('dresses a page in a whole art direction, and takes it off again', () => {
    const offered = Object.entries(KITS).filter(([, kit]) => !kit.old).map(([key]) => key), dress = (key, more = {}) => documentHtml(full({ flyerUrl: null, artists: [{ name: 'Dana', links: [], photoDataUrl: 'data:image/png;base64,AAAA' }], design: wearKit(starter({ flyer: {} }), key), ...more }));
    expect(offered).toEqual(['beside', 'graphic', ...Object.keys(ART)]);
    for (const key of Object.keys(ART)) {
      const html = dress(key), body = html.split('</head>')[1];
      expect(html).toContain('/css/event-art.css');
      expect(body).toContain(`<body class="is-art k-${key} `);
      expect(body).toContain('class="top-nav"');
      expect(body).toMatch(/data-no="01"[^]*data-no="02"/);
      expect(body.match(/<h1/g).length).toBe(1);
      // The producer's own picture goes before the first photo of the line-up, and only where the opening shows one.
      const own = dress(key, { images: { opening: '/e/x/section-opening?"><u>' } }).split('</head>')[1];
      expect(own.includes('section-opening?&quot;&gt;&lt;u&gt;')).toBe(!!PICTURES[key]);
      expect(own).not.toContain('"><u>');
    }
    const worn = cleanDesign(wearKit(starter({ flyer: {} }), 'halo'));
    expect([worn.art, worn.font, worn.hidden.includes('flyer')]).toEqual(['halo', KITS.halo.font, true]);
    expect(cleanDesign(wearKit(worn, 'beside')).art).toBe(null);
    expect(cleanDesign({ ...worn, art: 'x" onload="', hero: 'giant' }).art).toBe(null); // the opening decides it
    // Beside a flyer that's shown whole there's an ordinary page.
    expect(documentHtml(full({ flyerUrl: '/f', design: { ...worn, hidden: [] } }))).not.toMatch(/<body class="is-art|hero h-halo/);
    expect(documentHtml(full({ design: cleanDesign(wearKit(worn, 'graphic')) }))).not.toContain('event-art.css');
  });

  it('puts parts of different directions together: another opening, and another design for one section', () => {
    const base = cleanDesign(wearKit(starter({ flyer: {} }), 'index')), html = design => documentHtml(full({ flyerUrl: null, design })).split('</head>')[1];
    const mixed = { ...openWith(base, 'agency'), sections: base.sections.map(s => (s.key === 'rooms' ? { ...dressSection(s, 'parade'), sample: false } : s.key === 'about' ? dressSection(s, null, 'text') : s)) };
    expect(html(mixed)).toMatch(/<body class="is-art k-agency z-index /);
    expect(mixed.scene).toBe(KITS.agency.scene);
    expect(html(mixed)).toMatch(/part-rooms l-checker is-set s-parade/);
    expect(html(mixed)).toMatch(/part-about l-text"/);
    // An ordinary opening in a direction's frame, and one that keeps the background that the frame shows all the way down.
    expect(html(openWith(base, 'ticket'))).toMatch(/<body class="is-art k-index z-index is-flat /);
    expect(openWith(cleanDesign(wearKit(base, 'duet')), 'halo').scene).toBe('asphalt');
    // Only names of directions come out, wherever they were written.
    const bad = cleanDesign({ ...base, art: '"><i>', sections: base.sections.map(s => ({ ...s, skin: '"><i>' })) });
    expect([bad.art, ...new Set(bad.sections.map(s => s.skin))]).toEqual([null, null]);
    expect(dressSection(base.sections[0], 'constructor', 'toString')).toMatchObject({ skin: null, layout: base.sections[0].layout });
    // A page from before sections could be dressed one by one keeps looking as it did.
    const old = { ...base, sections: base.sections.map(({ skin, ...s }) => s) };
    delete old.art; old.hero = 'halo';
    expect([cleanDesign(old).art, cleanDesign(old).sections.find(s => s.key === 'rooms').skin]).toEqual(['halo', 'halo']);
  });

  it('lets the AI choose another opening and another design for a section, and nothing that is not one', () => {
    const page = { ...full({ flyerUrl: null }), design: cleanDesign(wearKit(starter({ flyer: {} }), 'index')) }, of = (d, key) => d.sections.find(s => s.key === key);
    const { design, done } = apply(page, [['design.hero', 'halo'], ['section.lineup.skin', 'cover'], ['section.rooms.layout', 'stack'], ['section.about.skin', 'constructor'], ['section.tickets.layout', 'x']].map(([path, value]) => ({ path, value })));
    expect(done).toBe(3);
    expect([design.hero, design.scene, design.art]).toEqual(['halo', 'halo', 'index']);
    expect([of(design, 'lineup'), of(design, 'rooms'), of(design, 'about')].map(s => [s.skin, s.layout])).toEqual([['cover', KITS.cover.layouts.lineup], [null, 'stack'], ['index', KITS.index.layouts.about]]);
  });

  it('draws one part of a page by itself, for choosing its design', () => {
    const design = cleanDesign(wearKit(starter({ flyer: {} }), 'agency')), draw = (piece, still) => pieceHtml(full({ flyerUrl: null, published: true, design }), piece, still);
    expect(draw('rooms')).toMatch(/data-edit/);
    expect([...draw('rooms').matchAll(/<section class="part part-(\w+)/g)].map(m => m[1])).toEqual(['rooms']);
    // Beside a flyer the sections are inside the row that it's in, so that row isn't what's hidden.
    expect(pieceHtml(full({ flyerUrl: '/f', design: { ...design, hidden: [] } }), 'rooms')).not.toMatch(/\.beside[^{]*\{ display: none/);
    expect(draw('intro')).toContain('hero h-agency');
    expect(draw('intro')).not.toMatch(/event-scene\.js|event-page\.js|data-section/);
    expect(draw('intro', 'data:image/jpeg;base64,AAAA')).toContain('url("data:image/jpeg;base64,AAAA")');
    expect(draw('intro', 'data:image/jpeg;base64,A")}</style><script>')).not.toContain('</style><script>');
  });

  it('gives each line of the name a block, and each name of a cloud a color it can be read on', () => {
    const design = { ...wearKit(cleanDesign({ flyer: {} }), 'sketchbook'), hero: 'blocks' }, html = documentHtml(full({ flyerUrl: null, design })).split('</head>')[1];
    expect(html).toMatch(/hero h-blocks" style="--rows:\d+;--fill:#\w{6};--ink:#\w{6}"/);
    expect(html).toContain('t-corners');
    const cloud = /<section[^>]*l-cloud[^]*?<\/section>/.exec(html)[0], names = [...cloud.matchAll(/<li[^>]*--fill:(#\w{6});--ink:(#\w{6})/g)];
    expect(names.length).toBeGreaterThan(0);
    for (const [, fill, ink] of names) expect(contrast(ink, fill)).toBeGreaterThanOrEqual(4.5);
  });

  it('draws a scene only in the page\'s own colors, with every section on a solid sheet over it', () => {
    for (const [key, kit] of Object.entries(KITS).filter(([, kit]) => kit.scene)) {
      for (const colors of [FLYER, null]) {
        const design = cleanDesign(wearKit(cleanDesign({ flyer: {}, colors }), key)), c = colorsFor(design);
        const html = documentHtml(full({ flyerUrl: null, design })).split('</head>')[1];
        const used = /data-scene="(\w+)" data-colors="([^"]*)"/.exec(html);
        expect(used[1]).toBe(kit.scene);
        for (const color of used[2].split(',')) expect([c.bg, c.text, ...c.tones]).toContain(color);
        const main = html.split(/<main[^>]*>/)[1].split('</main>')[0];
        // In boxes and stacked sheets each section has a solid ground of its own.
        expect(main).toMatch(['boxes', 'sheets'].includes(kit.plan) ? /^(<span class="anchor" id="\w+"><\/span>)?<div class="cell / : /^<div class="sheet is-first">/);
        expect(main.match(/<section/g).length).toBeGreaterThan(3);
        // With blended tiles the writing can be read on both of their colors.
        for (const [, fill, ink, to] of html.matchAll(/--fill:(#\w{6});--ink:(#\w{6})(?:;--fill-to:(#\w{6}))?/g)) for (const under of [fill, to].filter(Boolean)) expect(contrast(ink, under)).toBeGreaterThanOrEqual(4.5);
      }
    }
    // No scene behind the flyer itself or a simple opening, and only known ones.
    expect(documentHtml(full({ design: { flyer: {}, scene: 'lava', hero: 'flood' } }))).not.toContain('data-scene');
    expect(cleanDesign({ scene: 'x"onload=', edge: '__proto__', blend: 1 })).toMatchObject({ scene: 'none', edge: 'flat', blend: false });
  });

  it('makes the changes that the AI proposes, and nothing outside of what may be changed', () => {
    const start = { flyerUrl: '/f', colors: FLYER, slug: 'x', design: starter({ colors: FLYER, flyer: {} }, { kit: 'echo' }), event: { title: 'Night', description: 'Old', rules: '', date: '2027-01-01' } };
    const run = (...changes) => apply(start, changes.map(([path, value]) => ({ path, value })));
    const all = run(['kit', 'lava'], ['design.titles', 'glow'], ['ground', 'light'], ['show.tagline', 'false'], ['section.about.layout', 'panel'], ['event.description', '2027'], ['event.title', 'Big\nNight'],
      ['section.text1.heading', 'Parking'], ['section.text1.text', 'Next door'], ['order', 'tickets, about'], ['style.title:size', '1.4'], ['tickets.left', 'low'], ['section.rooms.items', '[{"name":"Hall","note":"","text":""}]']);
    expect(all.done).toBe(13);
    expect([all.design.kit, all.design.scene, all.design.titles, all.design.palette.bg, all.design.styles.title.size, all.design.tickets.left]).toEqual(['lava', 'lava', 'glow', FLYER.light, 1.4, 'low']);
    expect(all.design.hidden).toContain('tagline');
    expect(all.event.description).toBe('2027'); // a text stays a text
    expect(all.design.sections.slice(0, 2).map(s => s.key)).toEqual(['tickets', 'about']);
    expect(all.design.sections.find(s => s.key === 'text1')).toMatchObject({ heading: 'Parking', text: 'Next door', on: true });
    // Rooms that the AI wrote wait for the producer's approval.
    expect(all.design.sections.find(s => s.key === 'rooms')).toMatchObject({ sample: true, items: [{ name: 'Hall', note: '', text: '' }] });
    expect(start.design.kit).toBe('echo'); // the page itself is left alone, so the change can be undone
    const none = run(['event.date', '2030-01-01'], ['slug', 'y'], ['published', 'true'], ['rounds.0.priceCents', '1'], ['design.__proto__', '{"x":1}'], ['section.tickets.items', '[]'], ['section.nope.on', 'true'], ['style.nope:color', '#ffffff'], ['palette.bg', 'red;}'], ['event.title', ' '], ['design.colors', '{}'], ['show.constructor', 'true']);
    expect([none.done, none.event]).toEqual([0, start.event]);
    expect({}.x).toBe(undefined);
    expect(run(['design.hero', 'x;}'], ['section.text1.link', 'javascript:alert(1)']).design.hero).toBe('simple');
    expect(documentHtml({ ...full(), flyerUrl: null, design: run(['section.text1.link', 'javascript:alert(1)'], ['section.text1.text', '<img src=x>']).design })).not.toMatch(/javascript:|<img src=x/);
    expect(apply(start, 'x').done).toBe(0);
  });

  it('colors one section, all of its cards or a single card, with texts that can be read there', () => {
    const start = { flyerUrl: null, artists: [{ name: 'Dana' }, { name: '__proto__' }], event: { title: 'Night' }, design: starter({ colors: FLYER, flyer: {} }, { kit: 'echo', rooms: [{ name: 'Hall' }, { name: 'Yard' }] }) };
    const { design, done } = apply(start, [['section.rooms.bg', '#ffffff'], ['section.rooms.tile', '#112233'], ['card.rooms.1', '#ffee00'], ['card.lineup.0', '#00aa55'], ['section.about.bg', '#111111'],
      ['card.rooms.9', '#ffffff'], ['card.about.0', '#ffffff'], ['card.rooms.0', 'red;}'], ['section.about.bg', 'url(x)']].map(([path, value]) => ({ path, value })));
    expect(done).toBe(5);
    expect(design.sections.find(s => s.key === 'rooms').sample).toBe(false); // a color says nothing about whether it's true
    const html = documentHtml(full({ flyerUrl: null, design, artists: [{ name: 'Dana', links: [] }, { name: '__proto__', links: [] }] }));
    const rooms = /<section[^>]*id="rooms" style="([^"]*)"[^]*?<\/section>/.exec(html);
    expect(rooms[1]).toContain('--bg:#ffffff');
    expect([...rooms[0].matchAll(/<li class="tile"[^>]*--fill:(#\w{6});--ink:(#\w{6})/g)].map(m => m[1])).toEqual(['#112233', '#ffee00']);
    expect(html).toMatch(/<li class="tile"[^>]*--fill:#00aa55/);
    for (const bg of ['#ffffff', '#808080', '#09a5a9', '#000000']) {
      const c = sectionColors(design, { bg });
      expect(contrast(c.text, bg)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(c.accent, bg)).toBeGreaterThanOrEqual(3);
      for (const tone of c.tones) expect(tone).not.toBe(bg);
    }
    expect(cleanDesign({ sections: [{ key: 'lineup', bg: 'x', tile: 5, cards: { A: 'red', B: '#FFFFFF' } }] }).sections[0]).toMatchObject({ bg: null, tile: null, cards: { B: '#ffffff' } });
  });

  it('fills a section, a card or a button with a gradient, and places single things on the page', () => {
    const start = { flyerUrl: null, artists: [{ name: 'Dana' }], event: { title: 'Night' }, design: starter({ colors: FLYER, flyer: {} }, { kit: 'echo', rooms: [{ name: 'Hall' }] }) };
    const run = list => apply(start, list.map(([path, value]) => ({ path, value })));
    const { design, done } = run([['section.rooms.bg', '#112233,#334455'], ['section.rooms.turn', 'side'], ['card.rooms.0', '#ffee00,#ff9900'], ['button.heroBuy:bg', '#ffffff,#ffee00'],
      ['place.title:align', 'center'], ['place.heroBuy:align', 'right'], ['place.facts:up', '40'], ['place.rooms.title:align', 'left'], ['style.title:italic', 'true'], ['style.title:spacing', '12'], ['style.about.title:line', '1.4']]);
    expect(done).toBe(11);
    const html = documentHtml(full({ flyerUrl: null, design, event: { ...full().event, date: '2027-01-01' } }));
    expect(html).toMatch(/id="rooms" style="[^"]*--under:linear-gradient\(90deg,#112233,#334455\)/);
    expect(html).toMatch(/<li class="tile"[^>]*--ink:#041619;--paint:linear-gradient\(90deg,#ffee00,#ff9900\)/);
    expect(html).toMatch(/class="buy" href="#tickets" style="background:linear-gradient\(150deg,#ffffff,#ffee00\)/);
    expect(html).toMatch(/<h1 style="[^"]*font-style:italic[^"]*letter-spacing:0.12em[^"]*--pull:center/);
    expect(html).toMatch(/<p class="hero-buy" style="--pull:right/);
    expect(html).toMatch(/<dl class="facts" style="margin-top:40px"/);
    // Writing is picked for both colors of a gradient, whichever way it runs.
    for (const fill of ['#000000,#333333', '#ffffff,#dddddd', '#09a5a9,#fbb7b9']) for (const under of fill.split(',')) expect(contrast(inkFor(FLYER, fill), under)).toBeGreaterThanOrEqual(4.5);
    const none = run([['section.rooms.bg', '#112233,red'], ['card.rooms.0', '#112233,#334455,#000000'], ['place.nope:align', 'left'], ['place.title:color', '#ffffff']]);
    expect(none.done).toBe(0);
    expect(cleanDesign({ spots: { title: { align: 'x;}', up: 9999 }, constructor: { up: 5 } }, buttons: { order: { bg: '#fff,url(x)' } } })).toMatchObject({ spots: { title: { up: 240 } }, buttons: {} });
  });

  it('tells the AI about every kit, and sends it the page without personal details', async () => {
    for (const [key, kit] of Object.entries(KITS)) for (const text of [guide(), ...(['beside', 'graphic'].includes(key) ? [] : [KIT_NOTES])]) if (kit.old) expect(text.split('\n')[0]).not.toContain(`${key} (${kit.label})`); else expect(text).toContain(key);
    const sent = [], real = global.fetch;
    global.fetch = async (url, options) => { sent.push(JSON.parse(options.body)); return { ok: true, json: async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ reply: 'בוצע', changes: [{ path: 'design.scene', value: 'lava' }, { path: '<x>', value: '1' }] }) }] }) }; };
    try {
      const answer = await assist('Make it wild', { design: {}, event: { title: 'Night', contactPhone: '052-1234567' }, artists: ['A'], section: 'about' }, ['Before']);
      expect(answer).toEqual({ reply: 'בוצע', changes: [{ path: 'design.scene', value: 'lava' }] });
    } finally { global.fetch = real; }
    expect(sent[0].messages[0].content[0].text).toContain('Make it wild');
    expect(JSON.stringify(sent)).not.toContain('1234567');
    expect(cleanAnswer({ reply: 5, changes: 'x' })).toEqual({ reply: '', changes: [] });
  });

  it('shows the rules one by one, and gives them to the order form as they were typed', () => {
    const html = documentHtml(full({ design: { flyer: {}, sections: [{ key: 'rules', layout: 'rows' }] }, event: { ...page().event, rules: '1. ID <b>\n2. No glass' } }));
    expect(html).toContain('>ID &lt;b&gt;</li>');
    expect(JSON.parse(/type="application\/json">(.*?)<\/script>/.exec(html)[1]).rules).toBe('1. ID <b>\n2. No glass');
  });

  it('reads keywords as plain words and picks a kit by them', () => {
    expect(cleanWords([' טכנו ', 'טכנו', '', 5, 'x'.repeat(99), ...'abcdefghijk'])).toHaveLength(10);
    expect(cleanDesign({ keywords: 'x' }).keywords).toEqual([]);
    expect([kitFromWords(['טכנו', 'מחסן']), kitFromWords(['ג׳אז', 'יין', 'ארוחה']), kitFromWords(['משהו']), kitFromWords([])]).toEqual(['binary', 'halo', null, null]);
  });

  it('gives a piece of text its own font, color, weight and size, and leaves the rest alone', () => {
    const design = { font: 'modern', styles: { 'about.title': { font: 'book', color: '#ff0000', bold: false, size: 1.5 }, 'about.text': { bold: true } } };
    const html = documentHtml(full({ design }));
    expect(html).toContain(`<h2 style="font-family:&#39;Frank Ruhl Libre&#39;,system-ui,sans-serif;font-weight:400;color:#ff0000;--own:1.5;--k:1.5">על האירוע`);
    expect(html).toContain('dir="auto" style="font-weight:700">Text');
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
    for (const text of ['class="top"', 'buy-bar', 'hero-buy', '<bdi>Line<', '<dt>מתי', '<dt>איפה', '>Label<', '23:00', 'אינסטגרם', 'class="foot ']) expect(all).toContain(text);
    const hidden = ['brand', 'menu', 'share', 'topBuy', 'heroBuy', 'buyBar', 'tagline', 'when', 'place', 'notes', 'times', 'links', 'footer', 'footMenu', 'footInfo', 'footRights', 'rules'];
    const bare = documentHtml({ ...data, design: { hidden } }).split('</head>')[1];
    for (const text of ['class="top"', 'buy-bar', 'hero-buy', '<bdi>Line<', '<dt>', '>Label<', '23:00', 'אינסטגרם', 'class="foot ']) expect(bare).not.toContain(text);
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

describe('the end of the page', () => {
  const data = (design = {}, more = {}) => ({ slug: 'a-b', published: true, producerName: '<b>Night</b>', logoUrl: null, flyerUrl: null, images: {}, design: cleanDesign({ flyer: {}, ...design }), artists: [], rounds: [],
    event: { title: 'A', tagline: '', description: 'x', date: '2027-01-02', time: '', endTime: '', endDate: '', location: 'here', minAge: null, contactPhone: '', extraTitle: '', extraText: '', rules: 'r', over: false }, ...more });
  const foot = design => /<footer[\s\S]*<\/footer>/.exec(documentHtml(data(design)))?.[0] || '';
  it('is on every page, in the color of the header until it gets its own', () => {
    expect(foot()).toContain('© 2027');
    expect(foot()).not.toContain('<b>');
    expect(foot({ header: { bg: '#ffc53d' } })).toContain('--foot:#ffc53d');
    expect(foot({ header: { bg: '#ffc53d' }, footer: { bg: '#102030,#203040' } })).toContain('--foot:linear-gradient(150deg,#102030,#203040)');
    expect(foot({ footer: { on: false } })).toBe('');
  });
  it('can always be read, and lets only links to websites through', () => {
    for (const bg of ['#ffffff', '#000000', '#808080', '#ff6a1f']) { const f = footerOf(cleanDesign({ flyer: {}, footer: { bg } })); expect(contrast(f.color, bg)).toBeGreaterThan(4.49); }
    const html = foot({ footer: { links: [{ name: 'a', url: 'javascript:alert(1)' }, { name: 'IG', url: 'instagram.com/x' }], text: '<i>' } });
    expect(html).not.toContain('javascript:');
    expect(html).toContain('href="https://instagram.com/x"');
    expect(html).toContain('&lt;i&gt;');
  });
});

describe('templates that the app makes', () => {
  it('always makes as many as were asked for, each led by a direction of its own', () => {
    for (let seed = 1; seed < 160; seed++) {
      const others = T.mix(3, { random: random(seed) }), made = T.mix(12, { others, leads: [...T.ART].reverse().slice(0, 12), random: random(seed + 1000) });
      expect([made.length, new Set(made.map(t => t.art)).size]).toEqual([12, 12]);
      expect(T.mix(4, { others: made, random: random(seed) }).length).toBe(4);
    }
  });
  it('learns from two that were compared only what is different between them', () => {
    const [x] = T.mix(1), better = T.cleanTemplate({ ...x, font: 'modern', ground: 'dark' }), worse = T.cleanTemplate({ ...x, font: 'heavy', ground: 'light' }), score = (duels, name) => T.scoreOf(T.learn([], [], duels), name);
    for (const duel of [{ a: better, b: worse, choice: 'a' }, { a: worse, b: better, choice: 'b' }]) {
      expect(score([duel], 'font:modern')).toBeGreaterThan(0);
      expect(score([duel], 'font:heavy')).toBeLessThan(0);
      expect(score([duel], `hero:${x.hero}`)).toBe(0);
      // What was named as the reason counts more than the rest.
      const why = { ...duel, parts: ['fonts'] };
      expect(score([why], 'font:modern')).toBeGreaterThan(score([duel], 'font:modern'));
      expect(score([why], 'ground:dark')).toBeLessThan(score([duel], 'ground:dark'));
    }
    expect(score([{ a: better, b: worse, choice: 'none' }], `hero:${x.hero}`)).toBeLessThan(0);
    expect(score([{ a: better, b: worse, choice: 'both' }], `hero:${x.hero}`)).toBeGreaterThan(0);
  });
  const random = (seed = 5) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  it('are all different from each other and draw a page on every event', () => {
    const made = T.mix(24, { random: random() });
    expect(made.length).toBe(24);
    made.forEach((t, i) => expect(T.isNew(t, made.filter((_, n) => n !== i))).toBe(true));
    for (const t of made) for (const key of Object.keys(T.EVENTS)) expect(documentHtml(T.sample(t, key, false))).toContain('</html>');
  });
  it('lean towards what was rated well', () => {
    const seen = T.mix(60, { random: random() }), ratings = seen.map(template => ({ template, rating: template.ground === 'dark' ? 1 : 5, parts: {} }));
    const dark = list => list.filter(t => t.ground === 'dark').length / list.length;
    expect(dark(T.mix(60, { random: random(9), scores: T.learn(ratings) }))).toBeLessThan(dark(T.mix(60, { random: random(9) })));
  });
  it('a mark on one part decides for that part', () => {
    const [template] = T.mix(1, { random: random() }), scores = T.learn([{ template, rating: 5, parts: { fonts: -1 } }]);
    expect(T.scoreOf(scores, `font:${template.font}`)).toBeLessThan(0);
    expect(T.scoreOf(scores, `hero:${template.hero}`)).toBeGreaterThan(0);
  });
  it('published pages teach only choices, and one business counts once', () => {
    const design = { ...starter({ flyer: {} }, { kit: 'echo' }), hero: 'burst' };
    design.sections = design.sections.map(s => ({ ...s, heading: 'SECRET' }));
    const once = T.learn([], [{ owner: 1, design }]), many = T.learn([], Array.from({ length: 9 }, () => ({ owner: 1, design })));
    expect(JSON.stringify(once)).not.toContain('SECRET');
    expect(T.scoreOf(once, 'hero:burst')).toBeGreaterThan(0);
    expect(T.scoreOf(once, 'hero:echo')).toBeLessThan(0);
    expect(T.scoreOf(many, 'hero:burst')).toBeCloseTo(T.scoreOf(once, 'hero:burst'), 5);
  });
  it('whatever comes in, only known choices come out', () => {
    const t = T.cleanTemplate({ label: 'x'.repeat(99), hero: '<script>', scene: 'nope', colors: { main: 'red' }, fills: { about: 'url(x)', tickets: 'accent' }, layouts: { about: 'toString' }, words: '<b>a</b>' });
    expect(t.label.length).toBe(30);
    expect(JSON.stringify(t)).not.toMatch(/[<>]|url|toString|nope/);
    expect(t.fills).toEqual({ tickets: 'accent' });
  });
  it('drawings are made only of known shapes and numbers within bounds', () => {
    expect(D.clean({ shapes: [] })).toBe(null);
    expect(D.clean({ ground: 'accent', shapes: [{ kind: 'circle', color: 'accent', other: 'accent' }] })).toBe(null); // nothing to see
    const drawing = D.clean({ place: '"><script>', shapes: Array.from({ length: 40 }, () => ({ kind: 'star', size: '1"', x: NaN, count: 1e6, repeat: 'grid', color: '</svg>', move: 'x' })) });
    expect(drawing.shapes.length).toBe(D.MAX);
    expect(drawing.shapes[0]).toMatchObject({ size: 40, x: 0, count: 6, color: 'accent', move: 'still' });
    expect(D.svg(drawing, { accent: '#111111', second: '#222222', text: '#333333', bg: '#444444' })).not.toMatch(/script|NaN|undefined/);
    const next = random(3);
    for (let i = 0; i < 200; i++) { const d = D.invent(next); expect(D.clean(d)).toEqual(d); expect(D.svg(d, { accent: 'a', second: 'b', text: 'c', bg: 'd' })).not.toMatch(/NaN|undefined/); }
  });
  it('new pages follow the order, drawing and card colors of the template', () => {
    const template = T.cleanTemplate({ ...KITS.echo, hero: 'drawn', order: 'tickets', tiles: { rooms: 'accent' }, scene: 'lava' }), data = T.sample(template);
    expect(template.scene).toBe('none');
    expect(data.design.sections[0].key).toBe('tickets');
    expect(data.design.sections.find(s => s.key === 'rooms').tile).toBe(data.design.palette.accent);
    expect(documentHtml(data)).toContain('<div class="drawing" aria-hidden="true"><svg');
    expect(cleanDesign(wearKit(data.design, 'plain')).sections.find(s => s.key === 'rooms').tile).toBe(null);
  });
  it('only templates that were rated highly are chosen for a producer', () => {
    const t = { words: 'beach sea', id: 'a' };
    expect(T.fromWords([t, { ...t, rating: 3 }], ['beach']).hits).toBe(0);
    expect(T.fromWords([t, { ...t, id: 'b', rating: 4 }], ['beach']).template.id).toBe('b');
  });
  it('every live background, line-up and opening that can be chosen is also drawn', () => {
    const file = name => require('fs').readFileSync(require('path').join(__dirname, '../..', name), 'utf8'), scenes = file('js/event-scene.js'), css = file('css/event-looks.css') + file('css/event-plans.css') + file('css/event.css'), editor = file('js/event-editor.js');
    for (const key of Object.keys(SCENES).filter(k => k !== 'none')) expect(new RegExp(`'${key}'[,\\]]|\\n    ${key}: \``).test(scenes)).toBe(true);
    for (const key of Object.keys(HEROES).filter(k => k !== 'simple')) expect((css.includes(`.h-${key}`) || file('css/event-art.css').includes(`.hero.h-${key} {`)) && editor.includes(`${key}: () =>`)).toBe(true);
    for (const section of ['rooms', 'stands', 'tickets']) for (const key of Object.keys(layoutsOf(section))) expect([key, key === 'strips' || css.includes(`.l-${key}`), new RegExp(`\\n    ${section}: \\{[^\\n]*\\b${key}: '`).test(editor)]).toEqual([key, true, true]);
    for (const key of Object.keys(PLANS)) expect([key, key === 'column' || css.includes(`.p-${key}`), new RegExp(`\\n    plan: \\{[^\\n]*\\b${key}: '`).test(editor)]).toEqual([key, true, true]);
    for (const key of Object.keys(layoutsOf('lineup'))) {
      const design = starter({ flyer: {} }, { kit: 'echo' });
      design.sections.find(s => s.key === 'lineup').layout = key;
      const html = documentHtml({ ...T.sample(T.cleanTemplate(KITS.echo)), design });
      expect(html).toContain(`l-${key}`);
      expect(html).toContain('נועה קירש');
    }
  });
  it('makes templates whose bones differ, and takes notes on the structure alone', () => {
    const made = T.mix(18, { random: random(5), others: Object.values(KITS) }), kinds = of => new Set(made.map(of)).size;
    expect(made.length).toBe(18);
    expect([kinds(t => t.art) >= 8, kinds(t => t.hero) >= 9, kinds(t => T.wornBy(t, 'rooms')) >= 7, kinds(t => T.wornBy(t, 'lineup')) >= 7]).toEqual([true, true, true, true]);
    for (const t of made) for (const other of made) if (t !== other) expect(T.bones(t).filter((bone, i) => bone === T.bones(other)[i]).length).toBeLessThan(3);
    for (const t of made) expect([T.fix(t, { plan: -1 }, { random: random(6) }).art === t.art, T.cleanTemplate(t)]).toEqual([false, t]);
    expect(T.learn([{ template: made[0], rating: 5, parts: { plan: -1 } }])[`art:${made[0].art}`].sum).toBeLessThan(0);
  });
  it('a corrected template never keeps what was marked as bad', () => {
    const next = random(17);
    for (const t of T.mix(40, { random: next })) for (const [part, of] of [['titles', x => x.skins], ['sections', x => x.skins], ['fonts', x => x.font], ['footer', x => x.footer], ['opening', x => x.hero]]) expect(of(T.fix(t, { [part]: -1 }, { random: next }))).not.toEqual(of(t));
    // Those that were made before there were directions are corrected as they always were.
    const old = T.cleanTemplate(KITS.echo);
    expect(T.fix(old, { titles: -1, footer: -1 }, { random: next })).toMatchObject({ art: null, hero: 'echo' });
    expect(T.fix(old, { titles: -1 }, { random: next }).titles).not.toBe(old.titles);
  });
  it('templates are put together from the art directions, a few in each', () => {
    const next = random(8), rounds = Array.from({ length: 5 }, () => T.mix(30, { random: next }));
    for (const t of rounds.flat()) {
      const from = T.SECTIONS.map(key => t.skins[key]).filter(Boolean);
      expect([!!t.art, from.length >= 5, new Set(from).size >= 3]).toEqual([true, true, true]);
      for (const key of T.SECTIONS) if (t.skins[key]) expect(t.layouts[key]).toBe(KITS[t.skins[key]].layouts[key] || 'list');
    }
    for (const made of rounds) expect(new Set(made.map(t => t.label)).size).toBe(30);
  });
  it('colors behind sections leave with the template, and the producer\'s own stay', () => {
    const base = starter({ flyer: {} }, { kit: 'echo' }), template = T.cleanTemplate({ ...KITS.echo, fills: { about: 'accent' } });
    base.sections.find(s => s.key === 'rooms').bg = '#123456';
    const worn = cleanDesign(wearKit(base, { ...template, id: `t-${'a'.repeat(36)}` })), bg = (d, key) => d.sections.find(s => s.key === key).bg;
    expect(bg(worn, 'about')).toBe(worn.palette.accent);
    const next = cleanDesign(wearKit(worn, 'plain'));
    expect([bg(next, 'about'), bg(next, 'rooms')]).toEqual([null, '#123456']);
  });
});

describe('what the Claude API costs', () => {
  it('counts every kind of token by the price list', () => {
    expect(costOf('claude-sonnet-5-6', { input_tokens: 1000, output_tokens: 500 })).toBe(7000);
    expect(costOf('claude-opus-5-6-20261001', { input_tokens: 10, cache_read_input_tokens: 1000, cache_creation_input_tokens: 100, output_tokens: 0 })).toBe(740);
    expect(costOf('someone-new', { output_tokens: 1 })).toBe(50);
  });
});
