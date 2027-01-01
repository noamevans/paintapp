// The ticket itself: the event's name, when and where, and the code in the middle. One design for the buyer's page and the team's app.
// `event` comes from ticketEvent() in api/_lib/event-ticket.js, in the colors and the lettering of the event's own page.
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.EventTicket = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const esc = value => String(value ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]);
  const colors = look => `--t-bg:${esc(look.bg)};--t-text:${esc(look.text)};--t-card:${esc(look.card)};--t-ink:${esc(look.ink)}`;
  function ticketHtml(event, ticket, { at = 1, of = 1 } = {}) {
    const { look } = event;
    return `<article class="entry-pass${ticket.checkedIn ? ' is-used' : ''}">
      <header><h3 dir="auto" style="font-family:${esc(look.font)},system-ui,sans-serif;font-weight:${Number(look.weight) || 700};font-size:${Number(look.size) || 40}px">${esc(event.title)}</h3>
        ${[event.when, event.where].filter(Boolean).map(line => `<p>${esc(line)}</p>`).join('')}</header>
      <div class="entry-code"><img src="${esc(ticket.qrDataUrl)}" alt="קוד הכניסה">${ticket.checkedIn ? '<span>נסרק בכניסה</span>' : ''}</div>
      <footer><strong dir="auto">${esc(ticket.buyerName || 'כרטיס כניסה')}</strong><p>${esc([ticket.categoryName, of > 1 ? `כרטיס ${at} מתוך ${of}` : ''].filter(Boolean).join(', '))}</p></footer>
    </article>`;
  }
  const ticketsHtml = (event, tickets) => `<div class="tickets-shown" style="${colors(event.look)}">${tickets.map((ticket, i) => ticketHtml(event, ticket, { at: i + 1, of: tickets.length })).join('')}</div>`;
  return { ticketsHtml, colors };
});
