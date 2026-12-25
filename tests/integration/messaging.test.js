const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { Pool } = require('pg');
const { assertDisposableDatabase } = require('../support/test-database');

assertDisposableDatabase();
process.env.SESSION_SECRET ||= 'integration-test-session-secret';
const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
const handler = require('../../api/me');
const { receiveWebhook, processDue } = require('../../api/_lib/messaging/engine');
const { getAdapter } = require('../../api/_lib/messaging/adapters');

const ids = {
  owner: '10000000-0000-4000-8000-0000000000a1',
  otherOwner: '10000000-0000-4000-8000-0000000000a2',
  worker: '10000000-0000-4000-8000-0000000000a3',
  manager: '10000000-0000-4000-8000-0000000000a4',
  business: '20000000-0000-4000-8000-0000000000a1',
  otherBusiness: '20000000-0000-4000-8000-0000000000a2'
};
const account = `test-${ids.business}`;
const adapter = getAdapter('test');

async function invoke(resource, { userId = ids.owner, method = 'GET', body, query = {} } = {}) {
  const token = userId && jwt.sign({ userId }, process.env.SESSION_SECRET);
  const req = { method, body, query: { resource, ...query }, headers: token ? { cookie: `session=${token}` } : {} };
  const res = {
    headers: {},
    statusCode: 200,
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; }
  };
  await handler(req, res);
  return res;
}

// Requests start work in the background, so wait for it to finish rather than assume it has.
async function settle() {
  for (let i = 0; i < 200; i += 1) {
    await processDue();
    const { rows } = await pool.query(
      `select (select count(*) from webhook_events where status = 'pending' and next_attempt_at <= now())
        + (select count(*) from messages m join channel_accounts a on a.id = m.channel_account_id
           where m.status = 'sending' or (m.status = 'queued' and m.next_attempt_at <= now() and a.status = 'active'
             and not exists (select 1 from messages e where e.conversation_id = m.conversation_id and e.seq < m.seq
               and e.status = 'queued'))) as due`
    );
    if (Number(rows[0].due) === 0) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error('messaging work did not settle');
}

const makeDue = () => pool.query("update messages set next_attempt_at = now() where status = 'queued'");

async function deliver(updates, to = account) {
  const code = await receiveWebhook('test', adapter.buildWebhook(to, updates));
  await settle();
  return code;
}

const incoming = (value, text, extra = {}) => ({
  type: 'message', id: `in-${crypto.randomUUID()}`, from: [{ kind: 'phone', value }], name: 'לקוח', text, ...extra
});

async function conversationFor(phone) {
  await deliver([incoming(phone, 'שלום')]);
  const { rows } = await pool.query(
    `select c.id from conversations c join customers cu on cu.id = c.customer_id
     where cu.phone = $1 and c.business_id = $2`,
    [phone, ids.business]
  );
  expect(rows.length).toBe(1);
  return rows[0].id;
}

async function send(conversationId, body, clientId = crypto.randomUUID()) {
  const res = await invoke('messages', { method: 'POST', body: { conversationId, clientId, body } });
  await settle();
  return res;
}

const stored = async id => (await pool.query('select * from messages where id = $1', [id])).rows[0];

async function clean() {
  const businesses = [ids.business, ids.otherBusiness];
  await pool.query("delete from webhook_events where provider = 'test'");
  await pool.query('delete from business_members where business_id = any($1::uuid[])', [businesses]);
  await pool.query('delete from businesses where id = any($1::uuid[])', [businesses]);
  await pool.query('delete from users where id = any($1::uuid[])', [[ids.owner, ids.otherOwner, ids.worker, ids.manager]]);
}

beforeAll(async () => {
  await clean();
  for (const [name, id] of Object.entries(ids).slice(0, 4)) {
    await pool.query('insert into users (id, google_sub, email, name) values ($1, $2, $3, $2)',
      [id, `messaging-${name}`, `${name}@messaging.test`]);
  }
  await pool.query(
    `insert into businesses (id, owner_user_id, name, business_type, messaging_enabled) values
      ($1, $2, 'Messaging', 'service', true), ($3, $4, 'Other messaging', 'service', true)`,
    [ids.business, ids.owner, ids.otherBusiness, ids.otherOwner]
  );
  await pool.query(
    `insert into business_members (business_id, user_id, role) values
      ($1, $2, 'owner'), ($1, $3, 'worker'), ($1, $4, 'manager'), ($5, $6, 'owner')`,
    [ids.business, ids.owner, ids.worker, ids.manager, ids.otherBusiness, ids.otherOwner]
  );
  await pool.query(
    `insert into channel_accounts (business_id, provider, external_id) values ($1, 'test', $2), ($3, 'test', $4)`,
    [ids.business, account, ids.otherBusiness, `test-${ids.otherBusiness}`]
  );
});

afterAll(async () => {
  await clean();
  await pool.end();
});

describe('receiving', () => {
  it('stores nothing from a webhook with a bad signature', async () => {
    const webhook = adapter.buildWebhook(account, [incoming('0500000001', 'זיוף')]);
    webhook.rawBody = Buffer.from(webhook.rawBody.toString().replace('0500000001', '0500000009'));
    expect(await receiveWebhook('test', webhook)).toBe(401);
    expect(await receiveWebhook('nobody', webhook)).toBe(404);
    const { rowCount } = await pool.query("select 1 from webhook_events where payload like '%0500000009%'");
    expect(rowCount).toBe(0);
  });

  it('saves a repeated message once', async () => {
    const update = incoming('0500000002', 'פעם אחת');
    await Promise.all([deliver([update]), deliver([update]), deliver([update, update])]);
    const { rows } = await pool.query('select direction, status, body from messages where provider_message_id = $1', [update.id]);
    expect(rows).toEqual([{ direction: 'in', status: 'received', body: 'פעם אחת' }]);
  });

  it('creates one customer when their first messages arrive together', async () => {
    const updates = Array.from({ length: 6 }, (_, i) => incoming('0500000003', `הודעה ${i}`));
    for (const update of updates) await receiveWebhook('test', adapter.buildWebhook(account, [update]));
    await Promise.all([processDue(), processDue(), processDue(), processDue()]);
    await settle();
    const { rows } = await pool.query(
      `select count(distinct cu.id)::int as customers, count(distinct c.id)::int as conversations, count(m.id)::int as messages
       from customers cu join conversations c on c.customer_id = cu.id join messages m on m.conversation_id = c.id
       where cu.phone = '0500000003'`
    );
    expect(rows[0]).toEqual({ customers: 1, conversations: 1, messages: 6 });
  });

  it('recognises a customer whose phone number disappears or whose id changes', async () => {
    const both = [{ kind: 'user_id', value: 'u-1' }, { kind: 'phone', value: '0500000004' }];
    await deliver([incoming('', 'א', { from: both })]);
    await deliver([incoming('', 'ב', { from: [both[0]] })]);
    await deliver([{ type: 'identity_changed', id: 'change-1', from: both[0], to: { kind: 'user_id', value: 'u-2' } }]);
    await deliver([incoming('', 'ג', { from: [{ kind: 'user_id', value: 'u-2' }] })]);
    const { rows } = await pool.query(
      `select count(*)::int as n from messages m join conversations c on c.id = m.conversation_id
       join customers cu on cu.id = c.customer_id where cu.phone = '0500000004'`
    );
    expect(rows[0].n).toBe(3);
  });

  it('keeps going past an update it cannot handle, and gives up on it after five tries', async () => {
    await deliver([
      { type: 'message', id: 'broken-1', from: [], text: 'אין שולח' },
      { type: 'sticker', id: 'unknown-1' },
      incoming('0500000005', 'אחרי \u0000 התקלה')
    ]);
    const { rows } = await pool.query("select body from messages m join conversations c on c.id = m.conversation_id join customers cu on cu.id = c.customer_id where cu.phone = '0500000005'");
    expect(rows).toEqual([{ body: 'אחרי  התקלה' }]);
    const event = async key => (await pool.query('select status, attempts, error_code from webhook_events where event_key = $1', [key])).rows[0];
    expect(await event('sticker:unknown-1')).toMatchObject({ status: 'ignored', error_code: 'unsupported' });
    expect(await event('message:broken-1')).toMatchObject({ status: 'pending', attempts: 1 });
    for (let i = 0; i < 4; i += 1) {
      await pool.query("update webhook_events set next_attempt_at = now() where event_key = 'message:broken-1'");
      await settle();
    }
    expect(await event('message:broken-1')).toMatchObject({ status: 'failed', attempts: 5 });
  });

  it('ignores an account nobody connected and a business with messaging off', async () => {
    expect(await deliver([incoming('0500000006', 'לאן')], 'test-unknown')).toBe(200);
    await pool.query('update businesses set messaging_enabled = false where id = $1', [ids.business]);
    await deliver([incoming('0500000006', 'כבוי')]);
    await pool.query('update businesses set messaging_enabled = true where id = $1', [ids.business]);
    const { rowCount } = await pool.query("select 1 from customers where phone = '0500000006'");
    expect(rowCount).toBe(0);
  });
});

describe('sending', () => {
  it('sends once however often the request is repeated, and tracks delivery', async () => {
    const conversationId = await conversationFor('0500000010');
    const clientId = crypto.randomUUID();
    const replies = await Promise.all(Array.from({ length: 5 }, () => send(conversationId, 'בדרך אליך', clientId)));
    expect(new Set(replies.map(r => r.body.message.id)).size).toBe(1);
    expect(replies.filter(r => r.statusCode === 201).length).toBe(1);
    const { id } = replies[0].body.message;
    expect(await stored(id)).toMatchObject({ status: 'sent', attempts: 1, author_user_id: ids.owner });

    const status = value => invoke('test-channel', { method: 'POST', body: { action: 'status', messageId: id, status: value } }).then(settle);
    await status('read');
    await status('delivered');
    expect((await stored(id)).status).toBe('read');

    const reused = await send(conversationId, 'טקסט אחר', clientId);
    expect(reused.statusCode).toBe(409);
  });

  it('retries a temporary fault, and stops after five attempts', async () => {
    const conversationId = await conversationFor('0500000011');
    const flaky = (await send(conversationId, 'ניסיון #flaky')).body.message.id;
    expect(await stored(flaky)).toMatchObject({ status: 'queued', attempts: 1, error_code: 'temporary' });
    // Written later, so it waits its turn instead of overtaking.
    const next = (await send(conversationId, 'אחריו')).body.message.id;
    expect((await stored(next)).status).toBe('queued');
    await makeDue();
    await settle();
    expect(await stored(flaky)).toMatchObject({ status: 'sent', attempts: 2, error_code: null });
    expect((await stored(next)).status).toBe('sent');

    const { id } = (await send(conversationId, 'תמיד #temporary')).body.message;
    for (let i = 0; i < 6; i += 1) { await makeDue(); await settle(); }
    expect(await stored(id)).toMatchObject({ status: 'failed', attempts: 5 });
  });

  it('never resends an unconfirmed message by itself', async () => {
    const conversationId = await conversationFor('0500000012');
    const { id } = (await send(conversationId, 'אולי #timeout')).body.message;
    expect(await stored(id)).toMatchObject({ status: 'unconfirmed', attempts: 1 });
    await makeDue();
    await settle();
    expect(await stored(id)).toMatchObject({ status: 'unconfirmed', attempts: 1 });
    // The platform reports on it after all, recognised by our own reference.
    await invoke('test-channel', { method: 'POST', body: { action: 'status', messageId: id, status: 'delivered' } });
    await settle();
    expect(await stored(id)).toMatchObject({ status: 'delivered', error_code: null });
    const again = await invoke('messages', { method: 'PATCH', query: { id }, body: { action: 'resend' } });
    expect(again.statusCode).toBe(409);
  });

  it('leaves a message to a person when the sender died halfway', async () => {
    const conversationId = await conversationFor('0500000013');
    const { id } = (await send(conversationId, 'באמצע')).body.message;
    await pool.query("update messages set status = 'sending', provider_message_id = null, locked_at = now() - interval '3 minutes' where id = $1", [id]);
    await settle();
    expect(await stored(id)).toMatchObject({ status: 'unconfirmed', error_code: 'interrupted' });
    const [a, b] = await Promise.all([1, 2].map(() => invoke('messages', { method: 'PATCH', query: { id }, body: { action: 'resend' } })));
    expect([a.statusCode, b.statusCode].sort()).toEqual([200, 409]);
    await settle();
    expect(await stored(id)).toMatchObject({ status: 'sent', attempts: 1 });
  });

  it('applies a delivery update that arrives before the send returns', async () => {
    const conversationId = await conversationFor('0500000014');
    const original = adapter.send;
    adapter.send = async message => {
      const providerMessageId = `early-${message.reference}`;
      await receiveWebhook('test', adapter.buildWebhook(account, [{ type: 'status', id: providerMessageId, status: 'delivered' }]));
      await processDue();
      return { outcome: 'accepted', providerMessageId };
    };
    try {
      const { id } = (await send(conversationId, 'מהיר')).body.message;
      expect((await stored(id)).status).toBe('delivered');
    } finally {
      adapter.send = original;
    }
  });

  it('refuses a reply after the window closes, also when it closes during a retry', async () => {
    const conversationId = await conversationFor('0500000015');
    const { id } = (await send(conversationId, 'ניסיון #flaky')).body.message;
    await pool.query("update conversations set reply_window_ends_at = now() - interval '1 minute' where id = $1", [conversationId]);
    await makeDue();
    await settle();
    expect(await stored(id)).toMatchObject({ status: 'failed', error_code: 'window_closed' });
    const late = await send(conversationId, 'מאוחר');
    expect(late.statusCode).toBe(409);
    expect(late.body.reason).toBe('window_closed');
    await deliver([incoming('0500000015', 'חזרתי')]);
    expect((await send(conversationId, 'ברוך שובך')).statusCode).toBe(201);
  });

  it('pauses an account that lost access', async () => {
    const conversationId = await conversationFor('0500000016');
    const { id } = (await send(conversationId, 'אין גישה #account')).body.message;
    expect(await stored(id)).toMatchObject({ status: 'failed', error_code: 'account_access' });
    expect((await send(conversationId, 'עוד')).body.reason).toBe('account_paused');
    await pool.query("update channel_accounts set status = 'active' where external_id = $1", [account]);
  });
});

describe('access', () => {
  it('needs a signed-in owner, partner or manager, and messaging switched on', async () => {
    expect((await invoke('conversations', { userId: null })).statusCode).toBe(401);
    expect((await invoke('conversations', { userId: ids.worker })).statusCode).toBe(403);
    expect((await invoke('conversations', { userId: ids.manager })).statusCode).toBe(200);
    const test = { method: 'POST', body: { action: 'message', phone: '0500000020', text: 'היי' } };
    expect((await invoke('test-channel', { ...test, userId: ids.manager })).statusCode).toBe(403);
    expect((await invoke('test-channel', test)).statusCode).toBe(202);
    await pool.query('update businesses set messaging_enabled = false where id = $1', [ids.business]);
    expect((await invoke('conversations')).statusCode).toBe(404);
    await pool.query('update businesses set messaging_enabled = true where id = $1', [ids.business]);
  });

  it("answers 404 for another business's conversations and messages, and leaves them alone", async () => {
    const conversationId = await conversationFor('0500000021');
    const { id } = (await send(conversationId, 'סודי #reject')).body.message;
    const before = await stored(id);
    const userId = ids.otherOwner;
    const list = await invoke('conversations', { userId });
    expect(list.body).toEqual({ conversations: [], hasMore: false, waiting: 0 });
    const attempts = [
      invoke('conversations', { userId, query: { id: conversationId } }),
      invoke('messages', { userId, method: 'POST', body: { conversationId, clientId: crypto.randomUUID(), body: 'פריצה' } }),
      invoke('messages', { userId, method: 'PATCH', query: { id }, body: { action: 'resend' } }),
      invoke('test-channel', { userId, method: 'POST', body: { action: 'status', messageId: id, status: 'read' } }),
      invoke('conversations', { query: { id: 'not-a-uuid' } })
    ];
    for (const res of await Promise.all(attempts)) expect(res.statusCode).toBe(404);
    await settle();
    expect(await stored(id)).toEqual(before);
    const { rows } = await pool.query('select count(*)::int as n from messages where conversation_id = $1', [conversationId]);
    expect(rows[0].n).toBe(2);
  });

  it('refuses, in the database itself, a row that points at another business', async () => {
    const conversationId = await conversationFor('0500000022');
    const { rows } = await pool.query('select id from channel_accounts where business_id = $1', [ids.otherBusiness]);
    const error = await pool.query(
      `insert into messages (business_id, conversation_id, channel_account_id, direction, status) values ($1, $2, $3, 'in', 'received')`,
      [ids.otherBusiness, conversationId, rows[0].id]
    ).catch(err => err);
    expect(error.code).toBe('23503');
  });

  it('lists conversations newest first, and finds them by name or phone', async () => {
    const customers = Array.from({ length: 55 }, (_, i) => incoming(`+972510000${String(i).padStart(3, '0')}`, `הודעה ${i}`, { name: `לקוח ${i}%` }));
    await deliver(customers, `test-${ids.otherBusiness}`);
    const list = query => invoke('conversations', { userId: ids.otherOwner, query });
    const first = (await list({})).body;
    expect([first.conversations.length, first.hasMore, first.waiting]).toEqual([50, true, 55]);
    expect(first.conversations[0]).toMatchObject({ canReply: true, lastMessageDirection: 'in', provider: 'test', assigneeId: null });
    const all = (await list({ limit: '100' })).body;
    expect([new Set(all.conversations.map(c => c.id)).size, all.hasMore]).toEqual([55, false]);
    const names = async q => (await list({ q })).body.conversations.map(c => c.customerName);
    expect(await names('051-0000 007')).toEqual(['לקוח 7%']);
    expect(await names('+972 51-0000007')).toEqual(['לקוח 7%']);
    expect(await names('לקוח 7%')).toEqual(['לקוח 7%']);
    expect(await names('_קוח')).toEqual([]);
    expect((await list({ filter: 'everything' })).statusCode).toBe(400);
  });
});

describe('waiting messages', () => {
  it('counts what the customer wrote since the last reply', async () => {
    const phone = '0500000040';
    const id = await conversationFor(phone);
    const waiting = async filter => (await invoke('conversations', { query: { q: phone, filter } })).body.conversations[0].waitingCount;
    await deliver([incoming(phone, 'שתיים'), incoming(phone, 'שלוש')]);
    expect(await waiting()).toBe(3);
    await send(id, 'עונה');
    expect(await waiting()).toBe(0);
    await deliver([incoming(phone, 'ועוד אחת')]);
    expect(await waiting()).toBe(1);
    await pool.query("update conversations set status = 'closed' where id = $1", [id]);
    expect(await waiting('closed')).toBe(0);
  });
});

describe('working together', () => {
  const open = (id, userId) => invoke('conversations', { userId, query: { id } });
  const change = (id, body, userId) => invoke('conversations', { userId, method: 'PATCH', query: { id }, body });

  it('lets one of two people take a conversation, and tells the other', async () => {
    const id = await conversationFor('0500000030');
    const { version } = (await open(id)).body.conversation;
    const results = await Promise.all([
      change(id, { version, assigneeId: ids.owner }),
      change(id, { version, assigneeId: ids.manager }, ids.manager)
    ]);
    expect(results.map(r => r.statusCode).sort()).toEqual([200, 409]);
    const winner = results.find(r => r.statusCode === 200).body.conversation;
    const loser = results.find(r => r.statusCode === 409).body;
    expect(loser.reason).toBe('changed');
    expect(loser.conversation.assigneeId).toBe(winner.assigneeId);
    const { events, conversation } = (await open(id)).body;
    expect(events.map(e => [e.kind, e.assigneeName])).toEqual([['assigned', conversation.assigneeName]]);

    // A new message doesn't count as a change by someone else.
    await deliver([incoming('0500000030', 'עוד משהו')]);
    const released = await change(id, { version: conversation.version, assigneeId: null });
    expect(released.body.conversation.assigneeId).toBe(null);
  });

  it('assigns only to people who can use messages, and forgets those who left', async () => {
    const id = await conversationFor('0500000031');
    const { version } = (await open(id)).body.conversation;
    for (const assigneeId of [ids.worker, ids.otherOwner, 'nobody', 5]) {
      expect((await change(id, { version, assigneeId })).statusCode).toBe(400);
    }
    expect((await change(id, { version, assigneeId: ids.manager })).statusCode).toBe(200);
    const mine = async userId => (await invoke('conversations', { userId, query: { filter: 'mine' } })).body.conversations.map(c => c.id);
    expect(await mine(ids.manager)).toContain(id);
    await pool.query("update business_members set role = 'worker' where user_id = $1", [ids.manager]);
    const { conversation, team } = (await open(id)).body;
    await pool.query("update business_members set role = 'manager' where user_id = $1", [ids.manager]);
    expect(conversation.assigneeId).toBe(null);
    expect(team.map(member => member.id)).toEqual([ids.owner]);
  });

  it('closes and reopens, and a customer who writes again gets a new conversation', async () => {
    const id = await conversationFor('0500000032');
    const { version } = (await open(id)).body.conversation;
    const closed = await change(id, { version, status: 'closed' });
    expect(closed.body.conversation).toMatchObject({ status: 'closed', canReply: false, replyProblem: 'conversation_closed' });
    const reopened = await change(id, { version: version + 1, status: 'open' });
    expect(reopened.body.conversation.canReply).toBe(true);
    await change(id, { version: version + 2, status: 'closed' });
    await deliver([incoming('0500000032', 'שוב אני')]);
    const again = await change(id, { version: version + 3, status: 'open' });
    expect([again.statusCode, again.body.reason]).toEqual([409, 'already_open']);
    const { customer, events } = (await open(id)).body;
    expect(customer.conversationCount).toBe(2);
    expect(events.map(e => e.kind)).toEqual(['closed', 'reopened', 'closed']);
  });

  it('asks whoever replies second to look first', async () => {
    const id = await conversationFor('0500000033');
    const seenMessageId = (await open(id)).body.messages[0].id;
    const reply = (body, userId) => invoke('messages', {
      userId, method: 'POST', body: { conversationId: id, clientId: crypto.randomUUID(), body, seenMessageId }
    });
    expect((await reply('ראשון')).statusCode).toBe(201);
    // Your own earlier message is no surprise to you.
    expect((await reply('ועוד משהו ממני')).statusCode).toBe(201);
    const second = await reply('שני', ids.manager);
    expect([second.statusCode, second.body.reason]).toEqual([409, 'new_messages']);
    await settle();
  });

  it('keeps notes inside the team', async () => {
    const id = await conversationFor('0500000034');
    const clientId = crypto.randomUUID();
    const note = body => invoke('conversation-notes', { userId: ids.manager, method: 'POST', body: { conversationId: id, clientId, body } });
    await Promise.all([note('לקוח ותיק'), note('לקוח ותיק')]);
    expect((await note('  ')).statusCode).toBe(400);
    await settle();
    const { notes, messages } = (await open(id)).body;
    expect(notes.map(n => [n.body, n.canDelete])).toEqual([['לקוח ותיק', true]]);
    expect(messages.length).toBe(1);

    await pool.query('update conversation_notes set author_user_id = $2 where conversation_id = $1', [id, ids.owner]);
    const remove = userId => invoke('conversation-notes', { userId, method: 'DELETE', query: { id: notes[0].id } });
    expect((await remove(ids.manager)).statusCode).toBe(404);
    expect((await remove(ids.owner)).statusCode).toBe(200);
  });

  it('edits customer details without changing where replies go', async () => {
    const id = await conversationFor('0500000035');
    const { customer } = (await open(id)).body;
    const save = body => invoke('customers', { method: 'PATCH', query: { id: customer.id }, body });
    expect((await save({ name: 'רות', phone: '0599999999', email: '' })).body.customer).toMatchObject({ name: 'רות', phone: '0599999999', email: null });
    expect((await save({ name: 'רות' })).statusCode).toBe(400);
    const { rows } = await pool.query('select value from customer_identities where customer_id = $1', [customer.id]);
    expect(rows).toEqual([{ value: '0500000035' }]);
  });

  it("answers 404 for another business's conversations, notes and customers, and leaves them alone", async () => {
    const id = await conversationFor('0500000036');
    await invoke('conversation-notes', { method: 'POST', body: { conversationId: id, clientId: crypto.randomUUID(), body: 'פנימי' } });
    const before = (await open(id)).body;
    const userId = ids.otherOwner;
    const attempts = await Promise.all([
      change(id, { version: before.conversation.version, assigneeId: userId }, userId),
      change(id, { version: before.conversation.version, status: 'closed' }, userId),
      invoke('conversation-notes', { userId, method: 'POST', body: { conversationId: id, clientId: crypto.randomUUID(), body: 'פריצה' } }),
      invoke('conversation-notes', { userId, method: 'DELETE', query: { id: before.notes[0].id } }),
      invoke('customers', { userId, method: 'PATCH', query: { id: before.customer.id }, body: { name: 'פריצה', phone: '', email: '' } })
    ]);
    expect(attempts.map(res => res.statusCode)).toEqual([404, 404, 404, 404, 404]);
    expect((await open(id)).body).toEqual(before);
    // The message guard can't be used to learn about another business's messages either.
    const foreign = await conversationFor('0500000037');
    const reply = await invoke('messages', {
      method: 'POST', body: { conversationId: foreign, clientId: crypto.randomUUID(), body: 'שלום', seenMessageId: before.messages[0].id }
    });
    expect(reply.statusCode).toBe(201);
    await settle();
  });

  it('tells the dashboard whether to show the inbox', async () => {
    const shown = async userId => (await invoke(undefined, { userId })).body.business.messagingEnabled;
    expect([await shown(ids.owner), await shown(ids.manager), await shown(ids.worker)]).toEqual([true, true, false]);
  });
});
