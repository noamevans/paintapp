// Employee-facing messaging API, served by api/me.js (Vercel Hobby's 12-function limit):
//   GET    /api/conversations          newest first; ?filter=open|mine|unassigned|closed&q=&limit=
//   GET    /api/conversations/:id      one conversation: messages, notes, history, customer, team
//   PATCH  /api/conversations/:id      { version, assigneeId } or { version, status }
//   POST   /api/messages               { conversationId, clientId, body, seenMessageId }
//   PATCH  /api/messages/:id           { action: 'resend' }, for a failed or unconfirmed message
//   POST   /api/conversation-notes     { conversationId, clientId, body }
//   DELETE /api/conversation-notes/:id your own note, or any as owner/partner
//   PATCH  /api/customers/:id          { name, phone, email }
//   POST   /api/test-channel           pretends to be a customer or the platform (owner/partner)
//
// All of it answers 404 unless businesses.messaging_enabled is on for the business.
const crypto = require('crypto');
const { query, withTransaction } = require('../db');
const { getUserIdFromRequest, getActiveBusinessIdFromRequest } = require('../session');
const { getBusinessForUser } = require('../business');
const { canUseMessages, isAdmin } = require('../permissions');
const { setRequestIdentity } = require('../telemetry');
const { isUuid } = require('../validate');
const { getAdapter } = require('./adapters');
const { PROVIDER_STATUSES } = require('./status');
const { receiveWebhook, kick, replyProblem } = require('./engine');

const PAGE_SIZE = 50;
const MAX_PAGE = 500;
const MESSAGE_PAGE = 200;
const MAX_NOTE = 4000;

// The roles canUseMessages() lets in, for queries that list who can be assigned.
const TEAM_ROLES = ['owner', 'partner', 'manager'].filter(role => canUseMessages({ role }));

const FILTERS = {
  open: "c.status = 'open'",
  mine: "c.status = 'open' and c.assignee_user_id = $2",
  unassigned: "c.status = 'open' and assignee.id is null",
  closed: "c.status = 'closed'"
};

const CONVERSATION_SELECT = `c.id, c.status, c.last_message_at as "lastMessageAt",
  c.version, assignee.id as "assigneeId", assignee.name as "assigneeName",
  c.reply_window_ends_at as "replyWindowEndsAt", c.customer_id as "customerId", cu.name as "customerName",
  cu.phone as "customerPhone", a.provider, a.display_name as "accountName", a.status as "accountStatus"`;
// Someone who left the business, or became a worker, no longer counts as the assignee.
const CONVERSATION_FROM = `conversations c
  join customers cu on cu.id = c.customer_id
  join channel_accounts a on a.id = c.channel_account_id
  left join lateral (
    select u.id, coalesce(u.name, u.email) as name from users u
    join business_members bm on bm.user_id = u.id and bm.business_id = c.business_id
      and bm.role in (${TEAM_ROLES.map(role => `'${role}'`).join(', ')})
    where u.id = c.assignee_user_id
  ) assignee on true`;
const MESSAGE_SELECT = `m.id, m.client_id as "clientId", m.direction, m.type, m.body, m.status,
  m.error_code as "errorCode", m.author_user_id as "authorUserId", m.occurred_at as "at"`;

function withReplyState({ accountStatus, ...conversation }) {
  const problem = replyProblem({ ...conversation, accountStatus, conversationStatus: conversation.status });
  return { ...conversation, canReply: !problem, replyProblem: problem };
}

const cleanText = value => (typeof value === 'string' ? value.replace(/\u0000/g, '').trim() : '');

function notAllowed(res, methods) {
  res.setHeader('Allow', methods);
  res.status(405).json({ error: 'Method not allowed' });
}

async function findConversation(businessId, id) {
  const { rows } = await query(
    `select ${CONVERSATION_SELECT} from ${CONVERSATION_FROM} where c.id = $1 and c.business_id = $2`,
    [id, businessId]
  );
  return rows[0] || null;
}

// What a search matches: part of a name, or part of a phone however it was typed (05x, +972 5x,
// with or without dashes).
function searchTerms(q) {
  const text = String(q || '').trim().slice(0, 100);
  const like = `%${text.replace(/[\\%_]/g, '\\$&')}%`;
  const digits = /^[\d\s+().-]+$/.test(text) ? text.replace(/\D/g, '').replace(/^(00)?972/, '').replace(/^0/, '') : '';
  return { text, like, digits: digits ? `%${digits}%` : null };
}

async function handleConversations(req, res, business, userId) {
  if (req.method !== 'GET') return notAllowed(res, 'GET');
  // An open inbox keeps retries moving between cron runs.
  kick();
  const filter = req.query.filter === undefined ? 'open' : req.query.filter;
  if (!Object.prototype.hasOwnProperty.call(FILTERS, filter)) {
    res.status(400).json({ error: 'Unknown filter' });
    return undefined;
  }
  const limit = Math.min(Math.max(parseInt(req.query.limit, 10) || PAGE_SIZE, 1), MAX_PAGE);
  const search = searchTerms(req.query.q);
  const [{ rows }, { rows: totals }] = await Promise.all([
    query(
      `select ${CONVERSATION_SELECT}, last.body as "lastMessage", last.type as "lastMessageType",
         last.direction as "lastMessageDirection",
         case when c.status = 'open' then (
           select count(*)::int from messages unanswered
           where unanswered.conversation_id = c.id and unanswered.direction = 'in' and not exists (
             select 1 from messages reply where reply.conversation_id = c.id and reply.direction = 'out'
               and (reply.occurred_at, reply.seq) > (unanswered.occurred_at, unanswered.seq))
         ) else 0 end as "waitingCount"
       from ${CONVERSATION_FROM}
       left join lateral (
         select body, type, direction from messages where conversation_id = c.id order by occurred_at desc, seq desc limit 1
       ) last on true
       where c.business_id = $1 and ${FILTERS[filter]} and $2::uuid is not null
         and ($3 = '' or cu.name ilike $4
           or ($5::text is not null and regexp_replace(coalesce(cu.phone, ''), '[^0-9]', '', 'g') like $5))
       order by c.last_message_at desc, c.id desc limit $6`,
      [business.id, userId, search.text, search.like, search.digits, limit + 1]
    ),
    // Open conversations where the customer had the last word.
    query(
      `select count(*)::int as waiting from conversations c
       where c.business_id = $1 and c.status = 'open' and 'in' = (
         select direction from messages where conversation_id = c.id order by occurred_at desc, seq desc limit 1)`,
      [business.id]
    )
  ]);
  res.status(200).json({
    conversations: rows.slice(0, limit).map(withReplyState),
    hasMore: rows.length > limit && limit < MAX_PAGE,
    waiting: totals[0].waiting
  });
  return undefined;
}

function listTeam(businessId) {
  return query(
    `select u.id, coalesce(u.name, u.email) as name from business_members bm join users u on u.id = bm.user_id
     where bm.business_id = $1 and bm.role = any($2::text[]) order by name`,
    [businessId, TEAM_ROLES]
  );
}

async function handleConversation(req, res, business, userId, id) {
  if (req.method === 'PATCH') return handleConversationUpdate(req, res, business, userId, id);
  if (req.method !== 'GET') return notAllowed(res, 'GET, PATCH');
  const conversation = await findConversation(business.id, id);
  if (!conversation) {
    res.status(404).json({ error: 'Not found' });
    return undefined;
  }
  const [messages, notes, events, customer, team] = await Promise.all([
    query(
      `select ${MESSAGE_SELECT}, coalesce(u.name, u.email) as "authorName"
       from messages m left join users u on u.id = m.author_user_id
       where m.conversation_id = $1 and m.business_id = $2
       order by m.occurred_at desc, m.seq desc limit $3`,
      [id, business.id, MESSAGE_PAGE]
    ),
    query(
      `select n.id, n.body, n.created_at as "at", coalesce(u.name, u.email) as "authorName",
         ($3 or n.author_user_id = $4) as "canDelete"
       from conversation_notes n left join users u on u.id = n.author_user_id
       where n.conversation_id = $1 and n.business_id = $2 order by n.created_at`,
      [id, business.id, isAdmin(business), userId]
    ),
    query(
      `select e.id, e.kind, e.created_at as "at", coalesce(actor.name, actor.email) as "actorName",
         coalesce(assignee.name, assignee.email) as "assigneeName"
       from conversation_events e left join users actor on actor.id = e.actor_user_id
       left join users assignee on assignee.id = e.assignee_user_id
       where e.conversation_id = $1 and e.business_id = $2 order by e.created_at`,
      [id, business.id]
    ),
    query(
      `select cu.id, cu.name, cu.phone, cu.email, cu.created_at as "createdAt",
         (select count(*)::int from conversations c where c.customer_id = cu.id) as "conversationCount"
       from customers cu where cu.id = $1 and cu.business_id = $2`,
      [conversation.customerId, business.id]
    ),
    listTeam(business.id)
  ]);
  res.status(200).json({
    conversation: withReplyState(conversation),
    messages: messages.rows.reverse(),
    notes: notes.rows,
    events: events.rows,
    customer: customer.rows[0],
    team: team.rows
  });
  return undefined;
}

// Assigning, releasing, closing and reopening. `version` is the one the person was looking at:
// if someone else changed the conversation since, they get its current state and decide again.
async function handleConversationUpdate(req, res, business, userId, id) {
  const { version, assigneeId, status } = req.body || {};
  const assigning = assigneeId !== undefined;
  if (!Number.isInteger(version) || assigning === (status !== undefined)) {
    res.status(400).json({ error: 'version and one change are required' });
    return undefined;
  }
  if (!assigning && !['open', 'closed'].includes(status)) {
    res.status(400).json({ error: 'Unknown status' });
    return undefined;
  }
  if (assigning && assigneeId !== null) {
    const { rows: team } = await listTeam(business.id);
    if (!team.some(member => member.id === assigneeId)) {
      res.status(400).json({ error: 'Cannot assign to this person' });
      return undefined;
    }
  }
  let updated;
  try {
    updated = await withTransaction(async client => {
      const { rowCount } = await client.query(
        `update conversations set version = version + 1,
           assignee_user_id = case when $4 then $5::uuid else assignee_user_id end,
           status = coalesce($6, status)
         where id = $1 and business_id = $2 and version = $3`,
        [id, business.id, version, assigning, assigning ? assigneeId : null, assigning ? null : status]
      );
      if (!rowCount) return false;
      await client.query(
        `insert into conversation_events (business_id, conversation_id, actor_user_id, kind, assignee_user_id)
         values ($1, $2, $3, $4, $5)`,
        [business.id, id, userId, assigning ? 'assigned' : status === 'closed' ? 'closed' : 'reopened', assigning ? assigneeId : null]
      );
      return true;
    });
  } catch (err) {
    // The customer already has a newer open conversation on this account.
    if (err.code !== '23505') throw err;
    res.status(409).json({ error: 'The customer already has an open conversation', reason: 'already_open' });
    return undefined;
  }
  const conversation = await findConversation(business.id, id);
  if (!conversation) {
    res.status(404).json({ error: 'Not found' });
    return undefined;
  }
  if (!updated) {
    res.status(409).json({ error: 'The conversation has changed', reason: 'changed', conversation: withReplyState(conversation) });
    return undefined;
  }
  res.status(200).json({ conversation: withReplyState(conversation) });
  return undefined;
}

async function handleNotes(req, res, business, userId, id) {
  if (id) {
    if (req.method !== 'DELETE') return notAllowed(res, 'DELETE');
    const { rowCount } = await query(
      'delete from conversation_notes where id = $1 and business_id = $2 and ($3 or author_user_id = $4)',
      [id, business.id, isAdmin(business), userId]
    );
    if (rowCount) res.status(200).json({ ok: true });
    else res.status(404).json({ error: 'Not found' });
    return undefined;
  }
  if (req.method !== 'POST') return notAllowed(res, 'POST');
  const { conversationId, clientId, body } = req.body || {};
  if (!isUuid(clientId)) {
    res.status(400).json({ error: 'clientId is required' });
    return undefined;
  }
  if (!isUuid(conversationId) || !await findConversation(business.id, conversationId)) {
    res.status(404).json({ error: 'Not found' });
    return undefined;
  }
  const text = cleanText(body);
  if (!text || text.length > MAX_NOTE) {
    res.status(400).json({ error: text ? 'Note is too long' : 'Note is empty' });
    return undefined;
  }
  await query(
    `insert into conversation_notes (business_id, conversation_id, author_user_id, client_id, body)
     values ($1, $2, $3, $4, $5) on conflict (business_id, client_id) do nothing`,
    [business.id, conversationId, userId, clientId, text]
  );
  res.status(201).json({ ok: true });
  return undefined;
}

async function handleCustomer(req, res, business, id) {
  if (req.method !== 'PATCH') return notAllowed(res, 'PATCH');
  const { name, phone, email } = req.body || {};
  if ([name, phone, email].some(value => typeof value !== 'string' || value.length > 200)) {
    res.status(400).json({ error: 'name, phone and email are required' });
    return undefined;
  }
  // These are details for people to read. Replies go to the ids in customer_identities, so
  // editing a phone number here can't send a chat to someone else.
  const { rows } = await query(
    `update customers set name = $3, phone = nullif($4, ''), email = nullif($5, '')
     where id = $1 and business_id = $2 returning id, name, phone, email`,
    [id, business.id, cleanText(name), cleanText(phone), cleanText(email)]
  );
  if (rows[0]) res.status(200).json({ customer: rows[0] });
  else res.status(404).json({ error: 'Not found' });
  return undefined;
}

async function handleSend(req, res, business, userId) {
  if (req.method !== 'POST') return notAllowed(res, 'POST');
  const { conversationId, clientId, body, seenMessageId } = req.body || {};
  if (!isUuid(clientId)) {
    res.status(400).json({ error: 'clientId is required' });
    return undefined;
  }
  const conversation = isUuid(conversationId) ? await findConversation(business.id, conversationId) : null;
  if (!conversation) {
    res.status(404).json({ error: 'Not found' });
    return undefined;
  }
  const text = cleanText(body);
  if (!text) {
    res.status(400).json({ error: 'Message is empty' });
    return undefined;
  }

  // The same clientId is the same message: a double tap or a retried request must not send twice.
  const existing = async () => {
    const { rows } = await query(
      `select ${MESSAGE_SELECT}, m.conversation_id as "conversationId" from messages m
       where m.business_id = $1 and m.client_id = $2`,
      [business.id, clientId]
    );
    if (!rows[0]) return false;
    const { conversationId: sentTo, ...message } = rows[0];
    if (sentTo !== conversation.id || message.body !== text) {
      res.status(409).json({ error: 'clientId was already used for another message' });
    } else {
      res.status(200).json({ message });
    }
    return true;
  };
  if (await existing()) return undefined;

  const { replyProblem: problem } = withReplyState(conversation);
  if (problem) {
    res.status(409).json({ error: 'Cannot reply in this conversation', reason: problem });
    return undefined;
  }
  if (text.length > getAdapter(conversation.provider).capabilities.maxTextLength) {
    res.status(400).json({ error: 'Message is too long' });
    return undefined;
  }
  // Two people answering the same customer: whoever sends second is asked to look first at what
  // arrived since the last message they saw.
  if (isUuid(seenMessageId)) {
    const { rowCount } = await query(
      `select 1 from messages m join messages seen on seen.id = $3 and seen.conversation_id = m.conversation_id
       where m.conversation_id = $1 and m.business_id = $2 and m.seq > seen.seq
         and m.author_user_id is distinct from $4 limit 1`,
      [conversation.id, business.id, seenMessageId, userId]
    );
    if (rowCount) {
      res.status(409).json({ error: 'There are newer messages', reason: 'new_messages' });
      return undefined;
    }
  }
  const { rows } = await query(
    `with m as (
       insert into messages (business_id, conversation_id, channel_account_id, direction, author_user_id, client_id,
         type, body, status)
       select business_id, id, channel_account_id, 'out', $3, $4, 'text', $5, 'queued'
       from conversations where id = $1 and business_id = $2
       on conflict (business_id, client_id) do nothing
       returning *
     ), touched as (
       update conversations c set last_message_at = greatest(c.last_message_at, m.occurred_at)
       from m where c.id = m.conversation_id
     )
     select ${MESSAGE_SELECT} from m`,
    [conversation.id, business.id, userId, clientId, text]
  );
  // Nothing inserted: the same request got there first.
  if (!rows[0] && await existing()) return undefined;
  kick();
  res.status(201).json({ message: rows[0] });
  return undefined;
}

async function handleMessage(req, res, business, id) {
  if (req.method !== 'PATCH') return notAllowed(res, 'PATCH');
  if (!req.body || req.body.action !== 'resend') {
    res.status(400).json({ error: 'Unknown action' });
    return undefined;
  }
  const { rows: found } = await query(
    `select conversation_id as "conversationId" from messages
     where id = $1 and business_id = $2 and direction = 'out'`,
    [id, business.id]
  );
  if (!found[0]) {
    res.status(404).json({ error: 'Not found' });
    return undefined;
  }
  const { replyProblem: problem } = withReplyState(await findConversation(business.id, found[0].conversationId));
  if (problem) {
    res.status(409).json({ error: 'Cannot reply in this conversation', reason: problem });
    return undefined;
  }
  // The status check makes two people pressing "resend" together send it once.
  const { rows } = await query(
    `update messages m set status = 'queued', attempts = 0, next_attempt_at = now(), error_code = null,
       provider_message_id = null
     where m.id = $1 and m.business_id = $2 and m.status in ('failed', 'unconfirmed')
     returning ${MESSAGE_SELECT}`,
    [id, business.id]
  );
  if (!rows[0]) {
    res.status(409).json({ error: 'Only a failed or unconfirmed message can be sent again' });
    return undefined;
  }
  kick();
  res.status(200).json({ message: rows[0] });
  return undefined;
}

// Goes through the same signed-webhook path a real platform uses.
async function handleTestChannel(req, res, business) {
  if (req.method !== 'POST') return notAllowed(res, 'POST');
  if (!isAdmin(business)) {
    res.status(403).json({ error: 'Not allowed to use the test channel' });
    return undefined;
  }
  const { action, name, phone, text, messageId, status } = req.body || {};
  const account = `test-${business.id}`;
  let update;
  if (action === 'message') {
    if (typeof text !== 'string' || !text.trim() || text.length > 4096
      || typeof phone !== 'string' || !/^\+?\d{5,15}$/.test(phone)) {
      res.status(400).json({ error: 'text and phone are required' });
      return undefined;
    }
    await query(
      `insert into channel_accounts (business_id, provider, external_id, display_name)
       values ($1, 'test', $2, 'ערוץ בדיקה')
       on conflict (provider, external_id) do update set status = 'active'`,
      [business.id, account]
    );
    update = {
      type: 'message',
      id: `in-${crypto.randomUUID()}`,
      from: [{ kind: 'phone', value: phone }],
      name: typeof name === 'string' ? name : '',
      text
    };
  } else if (action === 'status') {
    const { rows } = isUuid(messageId) ? await query(
      `select m.provider_message_id as "providerMessageId" from messages m
       join channel_accounts a on a.id = m.channel_account_id
       where m.id = $1 and m.business_id = $2 and m.direction = 'out' and a.provider = 'test'`,
      [messageId, business.id]
    ) : { rows: [] };
    if (!rows[0]) {
      res.status(404).json({ error: 'Not found' });
      return undefined;
    }
    if (!PROVIDER_STATUSES.includes(status)) {
      res.status(400).json({ error: 'Unknown status' });
      return undefined;
    }
    update = { type: 'status', id: rows[0].providerMessageId || `late-${messageId}`, reference: messageId, status };
  } else {
    res.status(400).json({ error: 'Unknown action' });
    return undefined;
  }
  const code = await receiveWebhook('test', getAdapter('test').buildWebhook(account, [update]));
  kick();
  res.status(code === 200 ? 202 : 500).json({ ok: code === 200 });
  return undefined;
}

async function messagingEnabled(businessId) {
  try {
    const { rows } = await query('select messaging_enabled as "enabled" from businesses where id = $1', [businessId]);
    return Boolean(rows[0] && rows[0].enabled);
  } catch (err) {
    // The column doesn't exist until scripts/migrate.js has run: messaging is simply off.
    if (err.code === '42703') return false;
    throw err;
  }
}

const RESOURCES = ['conversations', 'messages', 'conversation-notes', 'customers', 'test-channel'];

async function handleMessaging(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    res.status(401).json({ error: 'Not authenticated' });
    return undefined;
  }
  const business = await getBusinessForUser(userId, getActiveBusinessIdFromRequest(req));
  setRequestIdentity(req, { userId, business });
  if (!business || !await messagingEnabled(business.id)) {
    res.status(404).json({ error: 'Not found' });
    return undefined;
  }
  if (!canUseMessages(business)) {
    res.status(403).json({ error: 'Not allowed to use messages' });
    return undefined;
  }
  const { resource, id } = req.query;
  if (id !== undefined && !isUuid(id)) {
    res.status(404).json({ error: 'Not found' });
    return undefined;
  }
  if (resource === 'test-channel') return handleTestChannel(req, res, business);
  if (resource === 'conversations') {
    return id ? handleConversation(req, res, business, userId, id) : handleConversations(req, res, business, userId);
  }
  if (resource === 'conversation-notes') return handleNotes(req, res, business, userId, id);
  if (resource === 'customers') {
    if (id) return handleCustomer(req, res, business, id);
    res.status(404).json({ error: 'Not found' });
    return undefined;
  }
  return id ? handleMessage(req, res, business, id) : handleSend(req, res, business, userId);
}

module.exports = { handleMessaging, messagingEnabled, RESOURCES };
