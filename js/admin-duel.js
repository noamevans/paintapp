// "Which is better?": two templates side by side in the grading (js/admin-templates.js), which is quicker and clearer than stars.
// Nothing is rated by it. What's different between the two is learned from, and one that keeps winning or losing is offered a decision.
const TemplateDuel = (() => {
  const T = EventTemplates, V = TemplateView, OFTEN = 3;
  const key = (a, b) => [a, b].sort().join(' ');
  function records(data) {
    const of = {}, met = new Set(), record = id => (of[id] ||= { won: 0, lost: 0, times: 0 });
    for (const { a, b, choice } of data.duels) {
      met.add(key(a, b));
      record(a).times++; record(b).times++;
      if (choice === 'a' || choice === 'b') { record(choice === 'a' ? a : b).won++; record(choice === 'a' ? b : a).lost++; }
    }
    return { of: id => of[id] || { won: 0, lost: 0, times: 0 }, met: (a, b) => met.has(key(a, b)) };
  }
  // Those that wait, and when only one does, also those that were rated well: there's always something good to compare with.
  const inPlay = data => (data.waiting.length > 1 ? data.waiting : [...data.waiting, ...data.rated.filter(t => t.rating >= 3).slice(0, 12)]);
  // The one that was compared the least, against one that did about as well and that it hasn't met.
  function next(data, skipped = new Set()) {
    const { of, met } = records(data), all = inPlay(data).map(t => ({ t, ...of(t.id), chance: Math.random() })).sort((a, b) => a.times - b.times || a.chance - b.chance);
    for (const a of all) {
      const others = all.filter(b => b !== a && !met(a.t.id, b.t.id) && !skipped.has(key(a.t.id, b.t.id)) && (!a.t.rating || !b.t.rating));
      if (others.length) return [a.t, others.sort((x, y) => Math.abs(x.won - x.lost - a.won + a.lost) - Math.abs(y.won - y.lost - a.won + a.lost) || x.times - y.times || x.chance - y.chance)[0].t];
    }
    return null;
  }
  // After a choice: a template that won or lost often enough for a decision about it.
  function decided(data, pair, asked) {
    const { of } = records(data);
    for (const t of pair) {
      const { won, lost } = of(t.id);
      if (t.rating || asked.has(t.id)) continue;
      if (won - lost >= OFTEN) return { t, good: true, times: won };
      if (lost - won >= OFTEN) return { t, good: false, times: lost };
    }
    return null;
  }
  const side = (t, where) => `<div class="duel-side"><div class="tpl-stage" data-duel="${where}"><iframe title="התבנית: ${escapeHtml(t.label)}"></iframe></div>
    <button type="button" class="btn btn-primary" data-better="${where}">זאת עדיפה<span class="sr-only">: ${escapeHtml(t.label)}</span></button><small>${escapeHtml(t.label)}</small></div>`;
  function html({ pair, view, reasons, decision, busy }) {
    if (decision) return `<div class="duel-decision" role="group" aria-labelledby="duelDecision"><p id="duelDecision"><strong>${escapeHtml(decision.t.label)}</strong> ${decision.good ? `נבחרה ${decision.times} פעמים. להציג אותה למפיקים?` : `הפסידה ${decision.times} פעמים. להסיר אותה?`}</p><div class="tpl-stage is-decision"><iframe title="התבנית: ${escapeHtml(decision.t.label)}"></iframe></div>
      <div class="tpl-send"><button type="button" class="btn btn-primary" data-decide="yes"${busy ? ' disabled' : ''}>${decision.good ? 'כן, 5 כוכבים' : 'כן, להסיר'}</button><button type="button" class="btn btn-ghost" data-decide="no">עוד לא</button></div></div>`;
    if (!pair) return '<div class="tpl-empty"><p>אין כרגע עוד זוגות להשוות. הכינו עוד תבניות, או דרגו בכוכבים.</p></div>';
    return `<div class="tpl-bar"><strong class="duel-ask">איזו תבנית טובה יותר?</strong>${V.views(view)}</div>
      <div class="duel is-${view}">${side(pair[0], 'a')}${side(pair[1], 'b')}</div>
      <div class="tpl-form"><div class="tpl-parts" role="group" aria-label="מה הכריע? לא חובה"><span class="admin-panel-hint">מה הכריע? (לא חובה, לפני הבחירה)</span>${Object.entries(T.PARTS).map(([key, label]) => `<button type="button" data-reason="${key}" aria-pressed="${reasons.has(key)}">${label}</button>`).join('')}</div>
        <div class="tpl-send"><button type="button" class="btn btn-ghost" data-better="both">שתיהן טובות</button><button type="button" class="btn btn-ghost" data-better="none">שתיהן לא</button><button type="button" class="btn btn-ghost" data-better="skip">דילוג</button></div></div>`;
  }
  // The same event in both, each in its own colors, so that only the design is compared.
  function paint(panel, { pair, view, decision }) {
    const stages = [...panel.querySelectorAll('.duel .tpl-stage, .is-decision')], shown = decision ? [decision.t] : pair || [];
    stages.forEach((stage, i) => { stage.querySelector('iframe').srcdoc = V.html(shown[i], V.eventFor(shown[0]), true); V.fit(stage, view); });
  }
  const fit = (panel, view) => panel.querySelectorAll('.duel .tpl-stage, .is-decision').forEach(stage => V.fit(stage, view));
  return { next, decided, html, paint, fit, key, can: data => inPlay(data).length > 1 };
})();
