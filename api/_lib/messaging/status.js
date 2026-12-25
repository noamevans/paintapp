// Where a delivery status may move next. Providers deliver updates late, twice and out of
// order, so a status only ever moves forward: a late "delivered" never replaces "read".
const RANK = { queued: 0, sending: 1, unconfirmed: 1, failed: 2, sent: 2, delivered: 3, read: 4 };
const PROVIDER_STATUSES = ['sent', 'delivered', 'read', 'failed'];

function nextStatus(current, incoming) {
  if (!PROVIDER_STATUSES.includes(incoming)) return current;
  // A message can fail after the provider accepted it, but not after it reached the customer.
  if (incoming === 'failed') return RANK[current] <= RANK.sent ? 'failed' : current;
  return RANK[incoming] > RANK[current] ? incoming : current;
}

// Seconds to wait after each failed attempt. When they run out, the work is marked failed.
const RETRY_DELAYS = [5, 30, 120, 600];
const MAX_ATTEMPTS = RETRY_DELAYS.length + 1;

module.exports = { nextStatus, PROVIDER_STATUSES, RETRY_DELAYS, MAX_ATTEMPTS };
