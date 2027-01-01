// What a ticket says about its event, for js/event-ticket.js, and what the scanner says about a ticket.
const { query } = require('./db');
const { securityEvent } = require('./telemetry');
const { revealBuyerId, ageOn } = require('./buyer-data');
const { isIsoDate } = require('./validate');
const { cleanDesign, ticketLook, eventDates } = require('../../js/event-render.js');

// Works for an event without a page too, in the plain colors that a new page starts with.
async function ticketEvent(jobId, businessId) {
  const { rows: [job] } = await query(
    `select j.title, j.date, j.time, j.location, p.design - 'print' - 'images' as design, p.details->>'endDate' as "endDate"
     from jobs j left join event_pages p on p.job_id = j.id where j.id = $1 and j.business_id = $2`, [jobId, businessId]);
  if (!job) return null;
  return { title: job.title, when: [eventDates(job), job.time].filter(Boolean).join(', '), where: job.location || '', look: ticketLook(cleanDesign(job.design || {}), job.title) };
}

// The first step at the door: who the ticket belongs to. Nothing is marked until the person at the door approves (action=checkin).
// Any member of the business may do it, for a ticket that's in front of them. Each ID number that's shown is logged.
async function readTicket(req, business, code, dayOf) {
  const { rows: [row] } = typeof code === 'string' && code.length <= 200 ? await query(
    `select t.id, t.checked_in_at as "checkedInAt", c.name as "categoryName", o.id as "orderId", o.buyer_name as "buyerName", o.buyer_age as "buyerAge",
       to_char(o.buyer_birth_date, 'YYYY-MM-DD') as "birthDate", o.buyer_id_encrypted as "idEncrypted", j.title as "eventTitle", j.date, j.status as "jobStatus", p.details->>'endDate' as "endDate"
     from tickets t join ticket_categories c on c.id = t.ticket_category_id join ticket_orders o on o.id = t.order_id
       join jobs j on j.id = o.job_id left join event_pages p on p.job_id = j.id
     where t.code = $1 and c.business_id = $2`, [code, business.id]) : { rows: [] };
  if (!row) {
    securityEvent(req, 'ticket.checkin_rejected', { 'app.reason': 'invalid_code' }, 'WARN');
    return { status: 404, body: { error: 'Invalid ticket code' } };
  }
  const { orderId, idEncrypted, birthDate, buyerAge, jobStatus, ...ticket } = row;
  if (ticket.checkedInAt) {
    securityEvent(req, 'ticket.checkin_rejected', { 'app.reason': 'already_checked_in', 'app.ticket.id': String(ticket.id) }, 'WARN');
    return { status: 409, body: { error: 'Ticket already checked in', ticket } };
  }
  const idNumber = revealBuyerId(idEncrypted);
  if (idNumber) securityEvent(req, 'order.id_viewed', { 'app.order.id': String(orderId) });
  const age = birthDate ? ageOn(birthDate, isIsoDate(ticket.date) ? ticket.date : new Date().toISOString().slice(0, 10)) : buyerAge;
  return { status: 200, body: { ticket: { ...ticket, idNumber, birthDate, age, day: dayOf({ date: ticket.date, endDate: ticket.endDate, status: jobStatus }) } } };
}

module.exports = { ticketEvent, readTicket };
