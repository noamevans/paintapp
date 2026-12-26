// Lists and lines in the texts of an event's page. A text is plain: a list is lines that start with a mark ("• ", "1. "),
// so it reads the same in the app, in the order form and on the page. Nothing here touches the page: each function
// gets a text and a selection, and answers with the edits to make and where the selection goes.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(require('./event-render.js'));
  else root.EventText = factory(root.EventPage);
})(typeof self !== 'undefined' ? self : this, function (P) {
  const isNumber = mark => /^\d/.test(mark);
  function linesOf(text) {
    let at = 0;
    return text.split('\n').map(line => {
      const mark = P.LISTED.exec(line)?.[0] || '', out = { at, end: at + line.length, line, mark };
      at = out.end + 1;
      return out;
    });
  }
  // edits: [{ at, cut, put }] in order, each place counted in the text as it was.
  const apply = (text, edits) => [...edits].reverse().reduce((t, e) => t.slice(0, e.at) + e.put + t.slice(e.at + e.cut), text);
  // Where a place in the text ends up. A place inside something that was replaced goes to its end.
  const moved = (at, edits) => edits.reduce((to, e) => (e.at + e.cut <= at ? to + e.put.length - e.cut : e.at < at ? to + e.at + e.put.length - at : to), at);
  const done = (edits, from, to) => ({ edits, from: moved(from, edits), to: moved(to, edits) });

  // Counts a numbered list again from the line `first`, for as long as it goes on.
  function count(lines, first, number) {
    const edits = [];
    for (let i = first; i < lines.length && isNumber(lines[i].mark); i++, number++) {
      const digits = /^\d+/.exec(lines[i].mark)[0];
      if (digits !== String(number)) edits.push({ at: lines[i].at, cut: digits.length, put: String(number) });
    }
    return edits;
  }

  // Enter: a new line, and in a list the next item. On an empty item it ends the list instead.
  function enter(text, from, to) {
    const lines = linesOf(text), i = lines.findIndex(l => from <= l.end), { at, line, mark } = lines[i];
    if (mark && from === to && from >= at + mark.length && !line.slice(mark.length).trim()) return done([{ at, cut: line.length, put: '' }], from, from);
    if (!mark || from < at + mark.length) return done([{ at: from, cut: to - from, put: '\n' }], to, to);
    const next = isNumber(mark) ? Number.parseInt(mark, 10) + 1 : 0;
    const last = lines.findIndex(l => to <= l.end); // what was selected may have reached into later lines
    const edits = [{ at: from, cut: to - from, put: `\n${next ? mark.replace(/^\d+/, next) : mark}` }];
    const caret = done(edits, to, to);
    return { ...caret, edits: [...edits, ...(next ? count(lines, last + 1, next + 1) : [])] };
  }

  // Backspace right after an item's mark takes the whole mark away.
  function back(text, from, to) {
    const line = linesOf(text).find(l => from <= l.end);
    return from === to && line.mark && from === line.at + line.mark.length ? done([{ at: line.at, cut: line.mark.length, put: '' }], from, from) : null;
  }

  // Makes the lines that were selected a list with this mark ('•', '✓', '–' or '1'), or ordinary lines again if they already are.
  function list(text, from, to, kind) {
    const all = linesOf(text), touched = all.filter(l => l.end >= from && l.at <= to && (to === from || l.at < to || l.at === from));
    const lines = touched.length > 1 ? touched.filter(l => l.line.trim()) : touched;
    const has = l => (kind === '1' ? isNumber(l.mark) : l.mark.startsWith(kind));
    const off = lines.length > 0 && lines.every(has);
    let number = 0;
    if (kind === '1' && lines.length) {
      const before = all[all.indexOf(lines[0]) - 1];
      if (before && isNumber(before.mark)) number = Number.parseInt(before.mark, 10);
    }
    const edits = lines.map(l => ({ at: l.at, cut: l.mark.length, put: off ? '' : kind === '1' ? `${number += 1}. ` : `${kind} ` }));
    return done(edits, from, to);
  }
  // Which list the selection is in, for showing it on the buttons.
  function kindAt(text, from) {
    const mark = linesOf(text).find(l => from <= l.end)?.mark || '';
    return isNumber(mark) ? '1' : mark[0] || '';
  }
  return { linesOf, apply, enter, back, list, kindAt };
});
