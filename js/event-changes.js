// Changes to an event's page that the AI proposes when the producer asks for something in words. Each change is a name and a value, the
// same names as the editor's own controls (js/event-editor.js). Only what's listed here can be changed, never prices, dates, the address or
// whether the page is published. Runs in the editor, which draws the result at once and can undo it. No DOM, no network.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./event-render.js'));
  else root.EventChanges = factory(root.EventPage);
})(typeof self !== 'undefined' ? self : this, function (P) {
  const TEXTS = { title: 120, tagline: 160, description: 4000, extraTitle: 80, extraText: 4000, rules: 12000 };
  const PLAIN = ['plan', 'hero', 'titles', 'motif', 'scene', 'edge', 'blend', 'font', 'namesFont', 'shape', 'align', 'background', 'gap', 'width', 'dateFormat', 'brandName', 'stickyTop'];
  const STYLE = ['font', 'color', 'bold', 'size', 'depth', 'shade', 'stroke', 'strokeColor', 'italic', 'underline', 'spacing', 'line'], BLOCK = ['align', 'line', 'wide', 'bg'];
  const BUTTON = ['text', 'bg', 'color', 'fill', 'shape', 'size', 'font', 'bold', 'wide'], STRIP = ['bg', 'color', 'price', 'line', 'text', 'shape', 'float', 'clear', 'plain', 'size', 'font', 'bold'];
  const SECTION = ['on', 'title', 'heading', 'layout', 'align', 'space', 'columns', 'photo', 'bg', 'tile', 'turn', 'skin', 'wide'], OWN = ['text', 'link', 'linkText'];
  const FILL = /^#[0-9a-f]{6}(,#[0-9a-f]{6})?$/i; // a color, or two that run into each other
  const has = (list, key) => (Array.isArray(list) ? list.includes(key) : Object.hasOwn(list, key));

  // Values come as text: "true", "1.4", "null", or plain words.
  function read(value) {
    if (typeof value !== 'string') return value;
    try { return JSON.parse(value); } catch { return value; }
  }
  const words = value => { const v = read(value); return typeof v === 'string' ? v : String(value ?? ''); };

  // Gives back the page's design and texts after the changes, and how many of them were possible.
  function apply(page, changes) {
    let design = JSON.parse(JSON.stringify(P.cleanDesign(page.design))), done = 0;
    const event = { ...page.event };
    const change = (path, raw) => {
      const dot = path.indexOf('.'), kind = dot < 0 ? path : path.slice(0, dot), rest = dot < 0 ? '' : path.slice(dot + 1);
      const value = read(raw), colon = rest.lastIndexOf(':'), target = rest.slice(0, colon), key = rest.slice(colon + 1);
      const put = (holder, allowed) => {
        if (colon < 1 || !allowed.includes(key)) return false;
        const own = { ...holder[target] };
        if (value === null || value === '') delete own[key]; else own[key] = value;
        holder[target] = own;
        return true;
      };
      if (kind === 'kit') { if (!has(P.KITS, value) || (P.KITS[value].hero === 'flyer' && !page.flyerUrl)) return false; const own = !!page.flyerUrl; design = P.wearKit(design, value, { fonts: !own, palette: !own, colors: page.flyerUrl ? page.colors || design.colors : null }); return true; }
      if (kind === 'ground') {
        const colors = design.colors || (page.flyerUrl && page.colors);
        if (!colors || !has(colors, value)) return false;
        Object.assign(design, { colors, background: 'solid', palette: P.arrange(colors, value) });
        return true;
      }
      if (kind === 'design') { if (!has(PLAIN, rest) || (rest === 'hero' && value === 'flyer' && !page.flyerUrl)) return false; if (rest === 'hero' && has(P.HEROES, value)) design = P.openWith(design, value); else design[rest] = value; if (rest === 'titles') design.allTitles = true; if (value === 'flyer' || (rest === 'hero' && has(P.ART, value))) design.hidden = [...new Set([...design.hidden, 'flyer'])]; if (rest === 'scene' && value !== 'none' && design.hero === 'simple') design.hero = 'flood'; return true; }
      if (kind === 'palette') { if (!has(P.PALETTE, rest) || !/^#[0-9a-f]{6}$/i.test(value)) return false; design.palette[rest] = value; return true; }
      if (kind === 'show') { if (!has(P.ELEMENTS, rest) || typeof value !== 'boolean') return false; design.hidden = design.hidden.filter(k => k !== rest).concat(value ? [] : [rest]); return true; }
      if (kind === 'style') return has(P.STYLES, target) && put(design.styles, STYLE);
      if (kind === 'block') return P.BLOCKS.includes(target) && put(design.blocks, BLOCK);
      if (kind === 'place') return P.SPOTS.includes(target) && put(design.spots, ['align', 'up', 'down', 'wide']);
      if (kind === 'button') return has(P.BUTTONS, target) && put(design.buttons, BUTTON);
      if (kind === 'strip') return has(P.STRIPS, target) && put(design.strips, STRIP);
      if (kind === 'tickets') { if (!['date', 'until', 'left'].includes(rest)) return false; design.tickets[rest] = value; return true; }
      if (kind === 'cost') { if (!has(P.COST, rest)) return false; design.cost[rest] = words(raw); return true; }
      if (kind === 'footer') {
        if (!['on', 'layout', 'bg', 'turn', 'color', 'line', 'space', 'text', 'links'].includes(rest)) return false;
        if (rest === 'links' && !Array.isArray(value)) return false;
        design.footer[rest] = rest === 'text' ? words(raw) : value === '' ? null : value;
        return true;
      }
      if (kind === 'flyer') { if (!['place', 'side', 'size', 'sticky'].includes(rest)) return false; design.flyer[rest] = value; return true; }
      if (kind === 'event') {
        if (!has(TEXTS, rest)) return false;
        const text = words(raw).trim().slice(0, TEXTS[rest]);
        if (rest === 'title') {
          if (!P.flat(text)) return false; // an event always has a name
          event.title = P.flat(text);
          design.lines = { ...design.lines, title: text };
        } else event[rest] = text;
        return true;
      }
      if (kind === 'card') {
        // One card: card.rooms.0, card.stands.2, card.lineup.4, counted from 0. An empty value gives it back the section's color.
        const [name, at] = rest.split('.'), s = design.sections.find(x => x.key === name), color = value === '' ? null : value;
        if (!s || !/^\d+$/.test(at || '') || (color !== null && !FILL.test(color))) return false;
        if (P.ITEMS.includes(name) && s.items[at]) { s.items[at] = { ...s.items[at], color }; return true; }
        const artist = name === 'lineup' && page.artists?.[at]?.name;
        if (!artist) return false;
        s.cards = Object.fromEntries([...Object.entries(s.cards || {}).filter(([n]) => n !== artist), [artist, color]]);
        if (s.layout !== 'cards') s.layout = 'cards'; // the only design in which each artist has a card
        return true;
      }
      if (kind === 'order') {
        const order = (Array.isArray(value) ? value : words(raw).split(',')).map(k => String(k).trim()), at = s => { const i = order.indexOf(s.key); return i < 0 ? 99 : i; };
        design.sections = design.sections.map((s, i) => [s, i]).sort((a, b) => at(a[0]) - at(b[0]) || a[1] - b[1]).map(([s]) => s);
        return true;
      }
      if (kind === 'section') {
        const split = rest.indexOf('.'), name = rest.slice(0, split), field = rest.slice(split + 1);
        const own = P.ADDED.includes(name);
        let s = design.sections.find(x => x.key === name);
        if (!has(SECTION, field) && !(own && OWN.includes(field)) && !(P.ITEMS.includes(name) && field === 'items')) return false;
        if (!s) {
          if (!own) return false;
          // A section of the producer's own is made by the first thing that's written in it, above the rules.
          s = { key: name, on: true, title: true };
          const rules = design.sections.findIndex(x => x.key === 'rules');
          design.sections.splice(rules < 0 ? design.sections.length : rules, 0, s);
        }
        if (field === 'items') {
          const items = Array.isArray(value) ? value : [];
          if (!items.length) return false;
          // What the AI wrote may not be true of the event, so buyers see it only after the producer approved it.
          Object.assign(s, { items, sample: true, on: true });
          return true;
        }
        if (field === 'on' && value === true && P.ITEMS.includes(name) && !s.items?.length) Object.assign(s, { items: P.SAMPLES[name], sample: true });
        if ((field === 'bg' || field === 'tile') && value !== null && value !== '' && !FILL.test(value)) return false;
        if (field === 'skin' || field === 'layout') {
          const skin = field === 'skin' ? value || null : s.skin;
          if (field === 'skin' ? skin !== null && !has(P.ART, skin) : !has(P.layoutsOf(name), value)) return false;
          // A direction's design comes with its own layout, and another layout is a plain one.
          Object.assign(s, field === 'skin' ? P.dressSection(s, skin) : P.dressSection(s, skin && P.KITS[skin].layouts[name] === value ? skin : null, value));
          return true;
        }
        s[field] = ['heading', 'text', 'link', 'linkText'].includes(field) ? words(raw) : value;
        return true;
      }
      return false;
    };
    for (const c of Array.isArray(changes) ? changes.slice(0, 60) : []) if (c && typeof c.path === 'string' && change(c.path, c.value)) done++;
    return { design: P.cleanDesign(design), event, done };
  }

  // What can be changed and to what, written for the AI. Built from the page's own lists, so that it never falls behind them.
  const names = options => Object.entries(options).map(([key, value]) => `${key} (${typeof value === 'string' ? value : value.label})`).join(', ');
  const guide = () => `kit: a whole look at once, replacing the opening, titles, background and all section layouts: ${names(Object.fromEntries(Object.entries(P.KITS).filter(([, kit]) => !kit.old)))}
ground: which of the flyer's own colors is behind the page: main, accent, second, light, dark. Only when the page has flyer colors.
design.hero: the opening: ${names(P.HEROES)}. flyer is the flyer's own picture inside the opening, only when hasFlyer. design.titles: section titles: ${names(P.TITLES)}
design.plan: how the whole page is built: ${names(P.PLANS)}. halves pins the opening on a computer while the rest runs beside it. Not when the flyer stands beside the page
design.scene: a living background behind the opening and between sections: ${names(P.SCENES)}. design.edge: ${names(P.EDGES)}. design.blend: true or false, gradients in tiles
design.motif: a quiet pattern when there's no scene: ${names(P.MOTIFS)}
design.font (titles), design.namesFont (artists, date, tiles): ${names(P.FONTS)}
design.shape (corners): ${names(P.SHAPES)}. design.align: ${names(P.ALIGNS)}. design.gap: space between sections, 16 to 200. design.width: 520 to 1320. design.stickyTop: true or false. design.dateFormat: ${P.DATE_FORMATS.join(', ')}. design.brandName: ${names(P.BRANDS)}
palette.bg, palette.text, palette.accent, palette.second: #rrggbb. design.background: ${names(P.BACKGROUNDS)}, with palette.bg2 as the second color
show.<element>: true or false: ${names(P.ELEMENTS)}
section.<key>.on, .title (whether the title shows), .heading (the title's words), .layout, .align, .space (0 to 240), .wide (30 to 100, the width of the whole section in percents). Keys and layouts: ${Object.keys(P.SECTIONS).map(key => `${key}: ${names(P.layoutsOf(key))}`).join('; ')}. section.lineup.columns: 2 to 6
section.<key>.skin: a finished design for that one section, taken from one of the kits with everything in it, its title and its layout: ${names(P.ART)}. An empty value makes it plain again, and so does setting .layout. For "another design for the line-up" this is usually the best answer
section.rooms.items, section.stands.items: a JSON list of {"name","note","text"}, replacing all of them
A fill is one color (#rrggbb), or a gradient: two with a comma (#rrggbb,#rrggbb). section.<key>.turn: which way gradients in that section run: ${names(P.TURNS)}
section.<key>.bg: a fill behind that whole section. section.<key>.tile: one fill for all the cards, strips or panel in that section. Texts on both adapt by themselves
card.<section>.<number>: the fill of one card in rooms, stands or lineup, counted from 0 in the order of its items or of the artists. For lineup it also turns on the cards layout
The row of a ticket is strip.ticket, and a color behind a paragraph is block.<text>:bg
order: section keys in their new order, separated by commas
A new section: use a free key out of ${P.ADDED.join(', ')} and set section.<key>.heading, .text, .link, .linkText, .layout (${names(P.LAYOUTS.added)})
event.title, event.tagline, event.description (the text of "about"), event.extraTitle, event.extraText, event.rules. \\n starts a new line; lines that start with "• " are a list
style.<text>:font, :color, :bold, :size (0.5 to 2; it's also how a title is made wider or narrower), :depth (3D, 0 to 10), :shade (its color), :stroke (a line around the letters, 0 to 10), :strokeColor, :italic, :underline (true or false), :spacing (between letters, -5 to 40), :line (line height, 0.7 to 2.6). Texts: ${Object.keys(P.STYLES).filter(key => !/^text\d/.test(key)).join(', ')}, and text1.title, text1.text and so on
block.<text>:align (right, center, left, justify), :line (1 to 2.6), :wide (30 to 100), :bg. Texts: about.text, extra.text, rules.text, text1.text and so on
place.<thing>:align (right, center, left), :up, :down (more room above or below it in pixels, -60 to 240), :wide (20 to 100, its width in percents, only for ${P.WIDENED.join(', ')}): the place of one thing by itself. Things: ${P.SPOTS.filter(key => !/^text\d/.test(key)).join(', ')}, and text1.title, text1.link and so on. facts is the date and address together, heroBuy the opening's button, <section>.cards what's written in its cards. A paragraph is moved with block, and everything in a section with section.<key>.align
button.<id>:text, :bg (a fill), :color, :fill (outline), :shape, :size (0.7 to 1.6), :wide (100 to 560 pixels). Ids: ${Object.keys(P.BUTTONS).filter(key => !/^text\d/.test(key)).join(', ')}
strip.buyBar:bg, :color, :price, :text, :float; strip.ticket:bg, :color, :price, :line, :clear, :plain
footer.on (true or false), footer.layout: ${names(P.FOOTERS)}, footer.bg (a fill; empty is the header's color), footer.color, footer.line, footer.space (12 to 160), footer.text (a sentence of the producer's own), footer.links: a JSON list of {"name","url"}, only addresses that the producer gave
tickets.date, tickets.until (true or false: the event's date, and until when a ticket is sold), tickets.left: ${names(P.LEFT)}. cost.ticket, cost.fee: the words beside the parts of the price
show.flyer true puts the flyer beside the whole page in place of a large opening; then flyer.place: ${names(P.PLACES)}. flyer.side: ${names(P.SIDES)}. flyer.size: 20 to 100. flyer.sticky: true or false
An empty value takes a style, block, button or strip choice off.`;
  return { apply, guide };
});
