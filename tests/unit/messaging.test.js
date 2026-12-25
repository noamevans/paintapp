const { nextStatus } = require('../../api/_lib/messaging/status');
const { canUseMessages } = require('../../api/_lib/permissions');
const { getAdapter } = require('../../api/_lib/messaging/adapters');

describe('message delivery status', () => {
  it('only moves forward', () => {
    expect(nextStatus('sent', 'delivered')).toBe('delivered');
    expect(nextStatus('sent', 'read')).toBe('read');
    expect(nextStatus('read', 'delivered')).toBe('read');
    expect(nextStatus('delivered', 'sent')).toBe('delivered');
    expect(nextStatus('unconfirmed', 'sent')).toBe('sent');
  });

  it('fails only messages that have not arrived', () => {
    expect(nextStatus('sent', 'failed')).toBe('failed');
    expect(nextStatus('delivered', 'failed')).toBe('delivered');
    expect(nextStatus('failed', 'delivered')).toBe('delivered');
    expect(nextStatus('failed', 'sent')).toBe('failed');
  });

  it('ignores a status it does not know', () => {
    expect(nextStatus('sent', 'queued')).toBe('sent');
    expect(nextStatus('sent', undefined)).toBe('sent');
  });
});

describe('messaging access', () => {
  it('leaves workers and non-members out', () => {
    expect(['owner', 'partner', 'manager'].every(role => canUseMessages({ role }))).toBe(true);
    expect(canUseMessages({ role: 'worker' })).toBe(false);
    expect(canUseMessages(null)).toBe(false);
  });

  it('finds adapters by exact name only', () => {
    expect(getAdapter('test').provider).toBe('test');
    expect(getAdapter('constructor')).toBe(null);
  });
});
