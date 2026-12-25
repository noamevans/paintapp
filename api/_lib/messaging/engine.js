// The message engine: receives updates from any platform, sends replies, and tracks delivery.
// It knows nothing about any particular platform; that is all in ./adapters.
//
// Two rules hold everywhere:
//  - An update is saved before it is acted on, and handling it twice changes nothing.
//  - A message that may already have reached the customer is never sent again automatically.
//
// The tables are the queue. Work is due when its status says so and next_attempt_at has passed,
// and `for update skip locked` lets several instances share it. It runs right after it's added
// (kick), when someone has the inbox open, and from the 15-minute cron.
const { query, withTransaction } = require('../db');
const { isUuid } = require('../validate');
const { getAdapter } = require('./adapters');
const { nextStatus, PROVIDER_STATUSES, RETRY_DELAYS, MAX_ATTEMPTS } = require('./status');

const SEND_TIMEOUT_MS = 15000;
// A message still "sending" after this long belongs to an instance that died mid-send.
const STUCK_SENDING = '2 minutes';
const RUN_BUDGET_MS = 25000;

// Postgres text can't hold a NUL character, and one in a customer's message must not make it
// undeliverable.
const clean = value => String(value ?? '').replace(/\u0000/g, '');

const safeError = err => String((err && (err.code || err.name)) || 'error').slice(0, 60);

const retryDelay = attempts => RETRY_DELAYS[Math.min(attempts, RETRY_DELAYS.length) - 1];

// Everything that changes an account's customers, conversations or delivery statuses takes this
// lock, so two updates arriving together can't create the same customer twice or miss each other.
function lockAccount(client, accountId) {
  return client.query('select pg_advisory_xact_lock(hashtextextended($1, 0))', [`messaging:${accountId}`]);
}

// --- Receiving --------------------------------------------------------------

// Returns the HTTP status to answer the provider with. Anything thrown becomes a 500, which
// makes the provider try again.
async function receiveWebhook(provider, { rawBody, headers }) {
  const adapter = getAdapter(provider);
  if (!adapter) return 404;
  if (!adapter.verifyWebhook({ rawBody, headers })) return 401;
  const updates = adapter.splitWebhook(rawBody);
  await withTransaction(async client => {
    for (const { key, accountId, raw } of updates) {
      await client.query(
        `insert into webhook_events (provider, account_external_id, event_key, payload)
         values ($1, $2, $3, $4)
         on conflict (provider, account_external_id, event_key) do nothing`,
        [provider, String(accountId), key, JSON.stringify(raw)]
      );
    }
  });
  return 200;
}

// Handles the oldest due update. Returns false when there is none.
async function processNextEvent() {
  let claimed;
  try {
    return await withTransaction(async client => {
      const { rows } = await client.query(
        `select id, provider, account_external_id as "accountExternalId", payload, attempts
         from webhook_events
         where status = 'pending' and next_attempt_at <= now()
         order by seq limit 1 for update skip locked`
      );
      claimed = rows[0];
      if (!claimed) return false;
      const { status, errorCode } = await handleEvent(client, claimed);
      await client.query(
        `update webhook_events set status = $2, error_code = $3, attempts = attempts + 1, processed_at = now()
         where id = $1`,
        [claimed.id, status, errorCode || null]
      );
      return true;
    });
  } catch (err) {
    if (!claimed) throw err;
    // The transaction is gone, so nothing was half done. Record the failure and try again later.
    const attempts = claimed.attempts + 1;
    const failed = attempts >= MAX_ATTEMPTS;
    console.error('messaging: update failed:', safeError(err));
    await query(
      `update webhook_events set attempts = $2, status = $3, error_code = $4,
         next_attempt_at = now() + make_interval(secs => $5)
       where id = $1 and status = 'pending'`,
      [claimed.id, attempts, failed ? 'failed' : 'pending', safeError(err), failed ? 0 : retryDelay(attempts)]
    );
    return true;
  }
}

async function handleEvent(client, row) {
  // The business comes from our own record of the account, never from the update itself.
  const { rows } = await client.query(
    `select a.id, a.business_id as "businessId", a.provider, b.messaging_enabled as "enabled"
     from channel_accounts a join businesses b on b.id = a.business_id
     where a.provider = $1 and a.external_id = $2`,
    [row.provider, row.accountExternalId]
  );
  const account = rows[0];
  if (!account) return { status: 'ignored', errorCode: 'unknown_account' };
  if (!account.enabled) return { status: 'ignored', errorCode: 'messaging_off' };

  const event = getAdapter(row.provider).translate(JSON.parse(row.payload));
  await lockAccount(client, account.id);
  if (event.kind === 'message') await saveIncomingMessage(client, account, event);
  else if (event.kind === 'status') await saveDeliveryStatus(client, account, event);
  else if (event.kind === 'identity_changed') await changeIdentity(client, account, event);
  else return { status: 'ignored', errorCode: 'unsupported' };
  return { status: 'done' };
}

async function findOrCreateCustomer(client, account, sender) {
  for (const { kind, value } of sender.identities) {
    const { rows } = await client.query(
      'select customer_id as id from customer_identities where channel_account_id = $1 and kind = $2 and value = $3',
      [account.id, kind, clean(value)]
    );
    if (rows[0]) return rows[0].id;
  }
  const phone = sender.identities.find(i => i.kind === 'phone');
  const { rows } = await client.query(
    'insert into customers (business_id, name, phone) values ($1, $2, $3) returning id',
    [account.businessId, clean(sender.name).slice(0, 200), phone ? clean(phone.value) : null]
  );
  return rows[0].id;
}

function addIdentity(client, account, customerId, { kind, value }) {
  return client.query(
    `insert into customer_identities (business_id, channel_account_id, customer_id, kind, value)
     values ($1, $2, $3, $4, $5) on conflict (channel_account_id, kind, value) do nothing`,
    [account.businessId, account.id, customerId, kind, clean(value)]
  );
}

async function saveIncomingMessage(client, account, event) {
  if (!event.sender.identities.length) throw new Error('message without a sender');
  const known = await client.query(
    'select 1 from messages where channel_account_id = $1 and provider_message_id = $2',
    [account.id, event.providerMessageId]
  );
  if (known.rowCount) return;

  const customerId = await findOrCreateCustomer(client, account, event.sender);
  // Platforms can start or stop sending an id (a WhatsApp phone number, for example), so every
  // one we see is remembered.
  for (const identity of event.sender.identities) await addIdentity(client, account, customerId, identity);

  const hours = getAdapter(account.provider).capabilities.replyWindowHours;
  // One open conversation per customer and account. The reply window counts from the customer's
  // newest message, so an older one arriving late doesn't shorten it.
  const { rows } = await client.query(
    `insert into conversations (business_id, customer_id, channel_account_id, last_message_at, reply_window_ends_at)
     values ($1, $2, $3, $4::timestamptz, $4::timestamptz + make_interval(hours => $5))
     on conflict (customer_id, channel_account_id) where status = 'open' do update
       set last_message_at = greatest(conversations.last_message_at, excluded.last_message_at),
           reply_window_ends_at = greatest(conversations.reply_window_ends_at, excluded.reply_window_ends_at)
     returning id`,
    [account.businessId, customerId, account.id, event.at, hours]
  );
  await client.query(
    `insert into messages (business_id, conversation_id, channel_account_id, direction, type, body, status,
       provider_message_id, occurred_at)
     values ($1, $2, $3, 'in', $4, $5, 'received', $6, $7)`,
    [account.businessId, rows[0].id, account.id, event.type, clean(event.text), event.providerMessageId, event.at]
  );
}

async function saveDeliveryStatus(client, account, event) {
  if (!PROVIDER_STATUSES.includes(event.status)) throw new Error('unknown delivery status');
  // Kept even when no message matches yet: an update can arrive before our own send returns.
  await client.query(
    `insert into message_status_events (business_id, channel_account_id, provider_message_id, status, error_code, occurred_at)
     values ($1, $2, $3, $4, $5, $6)
     on conflict (channel_account_id, provider_message_id, status) do nothing`,
    [account.businessId, account.id, event.providerMessageId, event.status, event.errorCode || null, event.at]
  );
  // While a send hasn't been confirmed we don't know the provider's id for it, so it can only be
  // recognised by the reference we sent along with it.
  if (isUuid(event.reference)) {
    await client.query(
      `update messages set provider_message_id = $3
       where id = $1 and channel_account_id = $2 and direction = 'out' and status in ('sending', 'unconfirmed')
         and provider_message_id is null`,
      [event.reference, account.id, event.providerMessageId]
    );
  }
  await applyDeliveryStatuses(client, account.id, event.providerMessageId);
}

async function applyDeliveryStatuses(client, accountId, providerMessageId) {
  const { rows } = await client.query(
    `select id, status from messages
     where channel_account_id = $1 and provider_message_id = $2 and direction = 'out' for update`,
    [accountId, providerMessageId]
  );
  const message = rows[0];
  if (!message) return;
  const { rows: events } = await client.query(
    `select status, error_code as "errorCode" from message_status_events
     where channel_account_id = $1 and provider_message_id = $2 order by occurred_at`,
    [accountId, providerMessageId]
  );
  let { status } = message;
  for (const event of events) status = nextStatus(status, event.status);
  if (status === message.status) return;
  const failure = status === 'failed' ? events.find(e => e.status === 'failed') : null;
  await client.query('update messages set status = $2, error_code = $3 where id = $1',
    [message.id, status, failure ? failure.errorCode || 'provider_failed' : null]);
}

async function changeIdentity(client, account, { from, to }) {
  const { rows } = await client.query(
    'select customer_id as id from customer_identities where channel_account_id = $1 and kind = $2 and value = $3',
    [account.id, from.kind, clean(from.value)]
  );
  // The old id stays: updates sent before the change can still arrive.
  if (rows[0]) await addIdentity(client, account, rows[0].id, to);
}

// --- Sending ----------------------------------------------------------------

// Why a reply can't be sent right now, or null when it can.
function replyProblem({ provider, accountStatus, conversationStatus, replyWindowEndsAt }) {
  const adapter = getAdapter(provider);
  if (!adapter || !adapter.send) return 'cannot_reply';
  if (accountStatus !== 'active') return 'account_paused';
  if (conversationStatus !== 'open') return 'conversation_closed';
  if (adapter.capabilities.replyWindowHours && !(replyWindowEndsAt && new Date(replyWindowEndsAt) > new Date())) {
    return 'window_closed';
  }
  return null;
}

// Claims the oldest message that is due. Within a conversation, a message waits for the ones
// before it, so replies reach the customer in the order they were written.
async function claimNextMessage() {
  const { rows } = await query(
    `update messages m set status = 'sending', attempts = m.attempts + 1, locked_at = now()
     where m.id = (
       select q.id from messages q
       join channel_accounts a on a.id = q.channel_account_id and a.status = 'active'
       join businesses b on b.id = q.business_id and b.messaging_enabled
       where q.status = 'queued' and q.next_attempt_at <= now()
         and not exists (
           select 1 from messages earlier
           where earlier.conversation_id = q.conversation_id and earlier.seq < q.seq
             and earlier.status in ('queued', 'sending'))
       order by q.seq limit 1 for update of q skip locked)
     returning m.id, m.conversation_id as "conversationId", m.channel_account_id as "accountId", m.body, m.attempts,
       m.locked_at::text as "claim"`
  );
  return rows[0] || null;
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise(resolve => {
    timer = setTimeout(() => resolve({ outcome: 'unknown', errorCode: 'timeout' }), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

async function sendNextMessage() {
  const message = await claimNextMessage();
  if (!message) return false;

  const { rows } = await query(
    `select a.provider, a.external_id as "externalId", a.status as "accountStatus", c.status as "conversationStatus",
       c.reply_window_ends_at as "replyWindowEndsAt",
       (select json_agg(json_build_object('kind', i.kind, 'value', i.value) order by i.seq desc)
        from customer_identities i
        where i.customer_id = c.customer_id and i.channel_account_id = c.channel_account_id) as "to"
     from conversations c join channel_accounts a on a.id = c.channel_account_id
     where c.id = $1`,
    [message.conversationId]
  );
  const target = rows[0];
  // Checked again here because the window can close while a message waits for a retry.
  const problem = target ? replyProblem(target) : 'conversation_closed';
  let result;
  if (problem) {
    result = { outcome: 'rejected', errorCode: problem };
  } else {
    try {
      result = await withTimeout(getAdapter(target.provider).send({
        reference: message.id,
        attempt: message.attempts,
        to: target.to || [],
        text: message.body,
        account: { id: message.accountId, externalId: target.externalId }
      }), SEND_TIMEOUT_MS);
    } catch (err) {
      // We can't tell how far it got, so treat it as possibly sent.
      console.error('messaging: send failed:', safeError(err));
      result = { outcome: 'unknown', errorCode: safeError(err) };
    }
  }
  await saveSendResult(message, result);
  return true;
}

async function saveSendResult(message, result) {
  await withTransaction(async client => {
    await lockAccount(client, message.accountId);
    // The claim guards against an instance that wakes up after its message was given up on and
    // someone sent it again: its result is about the old send, not the new one.
    const save = (status, { providerMessageId = null, errorCode = null, delay = 0 } = {}) => client.query(
      `update messages set status = $3, provider_message_id = coalesce($4, provider_message_id), error_code = $5,
         next_attempt_at = now() + make_interval(secs => $6)
       where id = $1 and locked_at = $2::timestamptz and status in ('sending', 'unconfirmed')`,
      [message.id, message.claim, status, providerMessageId, errorCode, delay]
    );
    if (result.outcome === 'accepted') {
      await save('sent', { providerMessageId: result.providerMessageId });
      await applyDeliveryStatuses(client, message.accountId, result.providerMessageId);
      return;
    }
    const errorCode = result.errorCode || 'unknown';
    if (result.outcome !== 'rejected') {
      await save('unconfirmed', { errorCode });
      return;
    }
    if (result.accountProblem) {
      await client.query("update channel_accounts set status = 'paused' where id = $1", [message.accountId]);
    }
    if (result.retryable && message.attempts < MAX_ATTEMPTS) {
      await save('queued', { errorCode, delay: retryDelay(message.attempts) });
    } else {
      await save('failed', { errorCode });
    }
  });
}

// An instance that died mid-send leaves its message "sending". It may have gone out, so it's
// marked unconfirmed for a person to decide, not sent again.
function releaseStuckMessages() {
  return query(
    `update messages set status = 'unconfirmed', error_code = 'interrupted'
     where status = 'sending' and locked_at < now() - $1::interval`,
    [STUCK_SENDING]
  );
}

// --- Running ----------------------------------------------------------------

// Works through everything that is due. Returns counts only (they end up in traces).
async function processDue({ budgetMs = RUN_BUDGET_MS } = {}) {
  const deadline = Date.now() + budgetMs;
  const stats = { updates: 0, sends: 0, unconfirmed: 0 };
  stats.unconfirmed = (await releaseStuckMessages()).rowCount;
  while (Date.now() < deadline && await processNextEvent()) stats.updates += 1;
  while (Date.now() < deadline && await sendNextMessage()) stats.sends += 1;
  return stats;
}

// Starts the work without making the caller wait. waitUntil keeps the function alive for it.
function kick() {
  const work = processDue().catch(err => console.error('messaging: run failed:', safeError(err)));
  try {
    require('@vercel/functions').waitUntil(work);
  } catch (e) {
    // Outside Vercel the promise simply runs on.
  }
}

module.exports = { receiveWebhook, processDue, kick, replyProblem };
