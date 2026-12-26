process.env.SESSION_SECRET ||= 'event-pages-unit-secret';
const { arrange, cleanDesign, cleanPrints, colorsFor, contrast, documentHtml, eventDates, printSvg, seedOf, FONTS, HEROES, LAYOUTS, SECTIONS, TONES } = require('../../js/event-render.js');
const { cleanReading } = require('../../api/_lib/flyer-reader');
const { isIsraeliId, hideBuyerId, revealBuyerId, fingerprint } = require('../../api/_lib/buyer-data');
const { isOver, roundState } = require('../../api/_lib/event-pages');

const page = (over = {}) => ({
  slug: 'night-1', published: true, producerName: 'Producer', logoUrl: null, flyerUrl: '/f', design: {}, artists: [], rounds: [],
  event: { title: 'Night', description: '', date: '2027-09-03', time: '', location: '' }, ...over
});

describe('event page', () => {
  it('lets only known choices and real colors into the page', () => {
    const design = cleanDesign({ font: 'x;}body{', theme: '__proto__', align: 'constructor', palette: { bg: 'red;background:url(x)', accent: '#ABCDEF' }, sections: [{ key: 'lineup', on: false }, { key: 'evil' }, { key: 'lineup' }] });
    expect(design.font).toBe('modern');
    expect(design.theme).toBe('match');
    expect(design.align).toBe('start');
    expect(design.palette.bg).toBe('#1b1230');
    expect(design.palette.accent).toBe('#abcdef');
    expect(design.sections.map(s => s.key)).toEqual(['lineup', 'about', 'tickets', 'extra', 'location', 'rules']);
    expect(design.sections[0].on).toBe(false);
  });

  it('keeps text readable whatever the flyer colors are', () => {
    const palettes = [['#17a3a8', '#ffffff', '#ff8088', '#8ff5ee'], ['#808080', '#808080', '#808080', '#808080'], ['#ffffff', '#ffff00', '#ffffee', '#eeeeee'], ['#ffea00', '#111111', '#ff0000', '#00ff00'], ['#000000', '#000000', '#000033', '#110000']];
    for (const [bg, text, accent, accent2] of palettes) {
      for (const theme of ['match', 'dark', 'light']) {
        for (const tone of Object.keys(TONES)) {
          const c = colorsFor(cleanDesign({ theme, palette: { bg, text, accent, accent2 } }), tone);
          expect(contrast(c.onGo, c.go)).toBeGreaterThanOrEqual(4.5);
          for (const under of [c.bg, c.panel]) {
            for (const color of [c.text, c.soft, c.accent2]) expect(contrast(color, under)).toBeGreaterThanOrEqual(4.5);
            expect(contrast(c.accent, under)).toBeGreaterThanOrEqual(3);
          }
          expect(contrast(c.ui.onAccent, c.ui.accent)).toBeGreaterThanOrEqual(4.5);
          for (const under of [c.ui.surface, c.ui.field]) {
            for (const color of [c.ui.ink, c.ui.quiet, c.ui.error]) expect(contrast(color, under)).toBeGreaterThanOrEqual(4.5);
            expect(contrast(c.ui.accent, under)).toBeGreaterThanOrEqual(3);
          }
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

  it('takes only flat colors and paths as drawings', () => {
    const good = { w: 100, h: 50, layers: [['#17a3a8', 'M0 0l10 0 0 10Z']] };
    expect(Object.keys(cleanPrints({ hero: good, evil: good, piece0: good }))).toEqual(['hero', 'piece0']);
    for (const layer of [['red"/><script>', 'M0 0Z'], ['#17a3a8', 'M0 0Z"/><script>'], ['#17a3a8', { a: 1 }], ['#17a3a8', `M${'1'.repeat(900001)}`], null]) {
      expect(cleanPrints({ hero: { ...good, layers: [layer] } })).toEqual({});
    }
    for (const size of [{ w: null }, { h: 'x' }, { w: '1" onload="x' }]) expect(cleanPrints({ hero: { ...good, ...size } })).toEqual({});
    expect(cleanPrints(null)).toEqual({});
    expect(printSvg(good)).toContain('<path fill="#17a3a8"');
  });

  const art = { hasTitle: false, prints: { hero: 2, main: 1.5, scene: 2, piece0: 1 } };
  const prints = { hero: '/p/hero', main: '/p/main', scene: '/p/scene', piece0: '/p/piece0' };
  const full = over => page({ artists: [{ name: 'A', links: [] }], rounds: [{ id: '1', name: 'R', priceCents: 100, state: 'open' }], event: { ...page().event, description: 'Text', extraText: 'Food, bar', location: 'Haifa', rules: 'Rules' }, prints, ...over });

  it('opens in the chosen way, or in the nearest one that can be drawn', () => {
    const opening = data => /<body class="h-(\w+)/.exec(documentHtml(data))[1];
    for (const hero of Object.keys(HEROES)) expect(opening(full({ design: { hero, art } }))).toBe(hero);
    expect(opening(full({ design: { hero: 'print', art }, prints: { main: '/p/main' } }))).toBe('frame');
    expect(opening(full({ design: { hero: 'split' }, prints: {} }))).toBe('poster');
    expect(opening(full({ design: { hero: 'split' }, prints: {}, flyerUrl: null }))).toBe('type');
  });

  it('draws every layout of every section, with its own background and spacing', () => {
    for (const [key, layouts] of Object.entries(LAYOUTS)) {
      for (const layout of Object.keys(layouts)) {
        const html = documentHtml(full({ design: { art, edge: 'wave', sections: [{ key, layout, tone: 'accent', space: 40 }] } }));
        expect(html).toMatch(new RegExp(`class="part part-${key} l-${layout}[^>]*--space:40px[^>]*><svg class="edge"`));
      }
    }
    // The rules can't be hidden: buyers agree to them.
    expect(cleanDesign({ sections: [{ key: 'rules', on: false }] }).sections[0].on).toBe(true);
  });

  it('arranges many different designs, always the same one for the same event', () => {
    const base = cleanDesign({ art, font: 'groovy', palette: { bg: '#17a3a8' } });
    const all = Array.from({ length: 60 }, (_, i) => arrange(base, seedOf(`Event ${i}`)));
    expect(new Set(all.map(d => JSON.stringify(d))).size).toBeGreaterThan(50);
    expect(new Set(all.map(d => d.hero)).size).toBe(5);
    expect(arrange(base, seedOf('Event 1'))).toEqual(all[1]);
    for (const d of all) expect([d.font, d.palette.bg, d.sections.length]).toEqual(['groovy', '#17a3a8', Object.keys(SECTIONS).length]);
    // Without drawings, only the openings that need none.
    for (let i = 0; i < 20; i++) expect(['type', 'poster']).toContain(arrange(cleanDesign({}), i).hero);
  });

  it('hides a section title from the eye only, and not the section', () => {
    const html = documentHtml(page({ design: { sections: [{ key: 'about', title: false }] }, event: { ...page().event, description: 'Text', extraText: 'Stands' } }));
    expect(html).toContain('<h2 class="heading he unseen"><bdi>על האירוע</bdi></h2>');
    expect(html).toContain('<h2 class="heading he"><bdi>דוכנים');
  });

  it('leaves out hidden elements, and can name the event instead of the producer', () => {
    const data = page({ artists: [{ name: 'A', note: 'Label', startTime: '23:00', links: ['https://instagram.com/a'] }], rounds: [{ id: '1', name: 'R', priceCents: 100, state: 'open' }], event: { ...page().event, tagline: 'Line', location: 'Haifa', rules: 'Rules' } });
    const all = documentHtml(data);
    for (const text of ['class="top"', 'buy-bar', '>Line<', '<dt>מתי', '<dt>איפה', '>Label<', '23:00', 'אינסטגרם', 'class="foot"']) expect(all).toContain(text);
    const hidden = ['brand', 'topBuy', 'buyBar', 'tagline', 'when', 'place', 'notes', 'times', 'links', 'footer', 'rules'];
    const bare = documentHtml({ ...data, design: { hidden } }).split('</head>')[1];
    for (const text of ['class="top"', 'buy-bar', '>Line<', '<dt>', '>Label<', '23:00', 'אינסטגרם', 'class="foot"']) expect(bare).not.toContain(text);
    expect(bare).toContain('class="rules-body"');
    expect(bare).toContain('data-round="1"');
    expect(documentHtml({ ...data, design: { hidden } }, { notice: 'Draft' })).toContain('draft-note');
    expect(all).toContain('<span class="brand-name"><bdi>Producer');
    expect(documentHtml({ ...data, design: { brandName: 'event' } })).toContain('<span class="brand-name"><bdi>Night');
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
    const r = cleanReading({ title: 'SYCHO', date: '2026-02-30', endDate: '2026-09-05', time: '25:00', minAge: 500, slug: 'Sycho Party!', artists: [{ name: 'A', note: 'Label', time: '23:30' }, { name: '' }, null], logoBox: { found: true, x: 0, y: 0, width: 9, height: 1 }, art: { heroBottom: 99, sceneTop: 'x', main: { found: false, x: 0, y: 0, width: 1, height: 1 } }, design: { font: 'groovy', hero: 'frame', edge: '};x', palette: { bg: 'teal' } } });
    expect(r.title).toBe('SYCHO');
    expect(r.date).toBe('');
    expect(r.time).toBe('');
    expect(r.minAge).toBe(null);
    expect(r.slug).toBe('sycho-party');
    expect(r.artists).toEqual([{ name: 'A', note: 'Label', startTime: '23:30' }]);
    expect(r.logoBox).toBe(null);
    expect(r.design.font).toBe('groovy');
    expect([r.design.hero, r.design.edge, r.design.art.heroBottom, r.design.art.sceneTop, r.design.art.main]).toEqual(['frame', 'straight', 1, 1, null]);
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
