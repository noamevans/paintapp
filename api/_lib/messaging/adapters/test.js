// A pretend platform that behaves like a real one, so the engine can be proven (and the inbox
// tried out) without a Meta or Google account. Nothing it "sends" leaves the app.
//
// Words in an outgoing message make it misbehave on purpose:
//   #flaky fails once, then works      #temporary always fails, and is retried
//   #reject is refused for good        #timeout never answers clearly
//   #account the account lost access
const crypto = require('crypto');

// Only this process can sign test webhooks. There is no public route that accepts them.
const SECRET = crypto.randomBytes(32);

function sign(rawBody) {
  return crypto.createHmac('sha256', SECRET).update(rawBody).digest('hex');
}

function verifyWebhook({ rawBody, headers }) {
  const given = Buffer.from(String((headers && headers['x-test-signature']) || ''));
  const expected = Buffer.from(sign(rawBody));
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

function splitWebhook(rawBody) {
  const { account, updates } = JSON.parse(rawBody.toString('utf8'));
  return updates.map(raw => ({
    // The status is part of the key: every status of a message carries the same id.
    key: [raw.type, raw.id, raw.status].filter(Boolean).join(':'),
    accountId: account,
    raw
  }));
}

function translate(raw) {
  const at = raw.at ? new Date(raw.at) : new Date();
  if (raw.type === 'message') {
    return {
      kind: 'message',
      providerMessageId: raw.id,
      sender: { name: raw.name || '', identities: raw.from },
      type: typeof raw.text === 'string' ? 'text' : 'unsupported',
      text: raw.text || '',
      at
    };
  }
  if (raw.type === 'status') {
    return { kind: 'status', providerMessageId: raw.id, reference: raw.reference, status: raw.status, errorCode: raw.error, at };
  }
  if (raw.type === 'identity_changed') return { kind: 'identity_changed', from: raw.from, to: raw.to };
  return { kind: 'unsupported' };
}

async function send({ reference, attempt, text }) {
  if (text.includes('#account')) return { outcome: 'rejected', errorCode: 'account_access', accountProblem: true };
  if (text.includes('#reject')) return { outcome: 'rejected', errorCode: 'rejected' };
  if (text.includes('#temporary') || (text.includes('#flaky') && attempt === 1)) {
    return { outcome: 'rejected', errorCode: 'temporary', retryable: true };
  }
  if (text.includes('#timeout')) return { outcome: 'unknown', errorCode: 'timeout' };
  return { outcome: 'accepted', providerMessageId: `test-${reference}-${crypto.randomUUID()}` };
}

// Builds a signed webhook, as the platform itself would send it.
function buildWebhook(account, updates) {
  const rawBody = Buffer.from(JSON.stringify({ account, updates }));
  return { rawBody, headers: { 'x-test-signature': sign(rawBody) } };
}

module.exports = {
  provider: 'test',
  capabilities: { replyWindowHours: 24, maxTextLength: 4096 },
  verifyWebhook,
  splitWebhook,
  translate,
  send,
  buildWebhook
};
