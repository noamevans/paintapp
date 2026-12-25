// One adapter per platform. The engine and the API only use what's described here, so adding a
// platform means adding a file to this folder and a line to ADAPTERS.
//
// {
//   provider: 'whatsapp',
//   capabilities: { replyWindowHours: 24 | null, maxTextLength: 4096 },
//
//   // True only if the request really came from the provider. rawBody is the untouched Buffer.
//   verifyWebhook({ rawBody, headers }) -> boolean
//   // Splits one webhook into separate updates without interpreting them. `key` identifies an
//   // update, so the same one arriving twice is stored once.
//   splitWebhook(rawBody) -> [{ key, accountId, raw }]
//   // Turns one update into the engine's own format:
//   //   { kind: 'message', providerMessageId, sender: { name, identities: [{ kind, value }] },
//   //     type: 'text' | 'unsupported', text, at }
//   //   { kind: 'status', providerMessageId, reference, status, errorCode, at }
//   //   { kind: 'identity_changed', from: { kind, value }, to: { kind, value } }
//   //   { kind: 'unsupported' }
//   // `reference` is our own message id, for providers that echo it back.
//   translate(raw) -> event
//
//   // Left out by platforms that can't reply (Google Ads leads).
//   // Every message carries `reference`, our own id for it, and `attempt`, starting at 1.
//   send({ reference, attempt, to: [{ kind, value }], text, account }) ->
//     { outcome: 'accepted', providerMessageId }
//     { outcome: 'rejected', errorCode, retryable, accountProblem } // definitely not sent
//     { outcome: 'unknown', errorCode }                            // may have been sent
// }
const ADAPTERS = {
  test: require('./test')
};

function getAdapter(provider) {
  return Object.prototype.hasOwnProperty.call(ADAPTERS, provider) ? ADAPTERS[provider] : null;
}

module.exports = { getAdapter };
