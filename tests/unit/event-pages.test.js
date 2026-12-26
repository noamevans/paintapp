process.env.SESSION_SECRET ||= 'event-pages-unit-secret';
const { cleanDesign, colorsFor, contrast, documentHtml, eventDates, FONTS } = require('../../js/event-render.js');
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
    expect(design.sections.map(s => s.key)).toEqual(['lineup', 'about', 'tickets', 'extra', 'location']);
    expect(design.sections[0].on).toBe(false);
  });

  it('keeps text readable whatever the flyer colors are', () => {
    const palettes = [['#17a3a8', '#ffffff', '#ff8088', '#8ff5ee'], ['#808080', '#808080', '#808080', '#808080'], ['#ffffff', '#ffff00', '#ffffee', '#eeeeee'], ['#ffea00', '#111111', '#ff0000', '#00ff00'], ['#000000', '#000000', '#000033', '#110000']];
    for (const [bg, text, accent, accent2] of palettes) {
      for (const theme of ['match', 'dark', 'light']) {
        for (const texture of ['none', 'grain']) {
          const c = colorsFor(cleanDesign({ theme, texture, palette: { bg, text, accent, accent2 } }));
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

  it('takes only small PNG masks and exact colors as cut-out artwork', () => {
    const mask = 'data:image/png;base64,iVBORw0KGgo=';
    const box = { x: 0.1, y: 0.1, width: 0.1, height: 0.1 };
    const seam = Array(13).fill('#17a3a8');
    const good = cleanDesign({ art: { scene: mask, sceneTop: 0.6, seam, pieces: [{ ...box, mask }, ...Array(9).fill({ ...box, mask })] } }).art;
    expect([good.scene, good.seam.length, good.pieces.length]).toEqual([mask, 13, 4]);
    for (const evil of ["data:image/png;base64,AA');background:url(//evil.test", 'https://evil.test/x.png', 'data:image/svg+xml;base64,AAAA', { a: 1 }, `data:image/png;base64,${'A'.repeat(400000)}`]) {
      const art = cleanDesign({ art: { scene: evil, seam: [...seam.slice(1), 'red;}'], pieces: [{ ...box, mask: evil }, null, { mask }] } }).art;
      expect([art.scene, art.seam.length, art.pieces.filter(p => p.mask).length]).toEqual(['', 0, 0]);
    }
    const html = documentHtml(page({ artists: [{ name: 'A', links: [] }], design: { template: 'site', art: { scene: mask, sceneTop: 0.6, seam, pieces: [{ ...box, mask }] } } }));
    for (const part of ['class="seam"', 'band-end is-cut', 'piece piece-0']) expect(html).toContain(part);
    expect(documentHtml(page({ design: { template: 'site' } }))).not.toContain('class="seam"');
  });

  it('hides a section title from the eye only, and not the section', () => {
    const html = documentHtml(page({ design: { sections: [{ key: 'about', title: false }] }, event: { ...page().event, description: 'Text', extraText: 'Stands' } }));
    expect(html).toContain('<h2 class="unseen">על האירוע</h2>');
    expect(html).toContain('<h2><bdi>דוכנים');
  });

  it('leaves out hidden elements, and can name the event instead of the producer', () => {
    const data = page({ artists: [{ name: 'A', note: 'Label', startTime: '23:00', links: ['https://instagram.com/a'] }], rounds: [{ id: '1', name: 'R', priceCents: 100, state: 'open' }], event: { ...page().event, tagline: 'Line', location: 'Haifa', rules: 'Rules' } });
    const all = documentHtml(data);
    for (const text of ['class="top"', 'buy-bar', '>Line<', '<dt>מתי', '<dt>איפה', '>Label<', '23:00', 'אינסטגרם', 'class="foot"']) expect(all).toContain(text);
    const hidden = ['brand', 'topBuy', 'buyBar', 'tagline', 'when', 'place', 'notes', 'times', 'links', 'footer', 'rules'];
    const bare = documentHtml({ ...data, design: { hidden } }).split('</head>')[1];
    for (const text of ['class="top"', 'buy-bar', '>Line<', '<dt>', '>Label<', '23:00', 'אינסטגרם', 'class="foot"']) expect(bare).not.toContain(text);
    expect(bare).toContain('class="rules"');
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
    const r = cleanReading({ title: 'SYCHO', date: '2026-02-30', endDate: '2026-09-05', time: '25:00', minAge: 500, slug: 'Sycho Party!', artists: [{ name: 'A', note: 'Label', time: '23:30' }, { name: '' }, null], logoBox: { found: true, x: 0, y: 0, width: 9, height: 1 }, art: { usable: true, heroBottom: 99, footTop: 'x' }, design: { font: 'groovy', palette: { bg: 'teal' } } });
    expect(r.title).toBe('SYCHO');
    expect(r.date).toBe('');
    expect(r.time).toBe('');
    expect(r.minAge).toBe(null);
    expect(r.slug).toBe('sycho-party');
    expect(r.artists).toEqual([{ name: 'A', note: 'Label', startTime: '23:30' }]);
    expect(r.logoBox).toBe(null);
    expect(r.design.font).toBe('groovy');
    expect([r.design.template, r.design.art.heroBottom, r.design.art.footTop]).toEqual(['site', 1, 1]);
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
