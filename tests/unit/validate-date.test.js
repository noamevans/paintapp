const { isIsoDate } = require('../../api/_lib/validate');

describe('isIsoDate', () => {
  it.each(['2026-12-20', '2024-02-29', '2000-01-01'])('accepts %s', value => {
    expect(isIsoDate(value)).toBe(true);
  });

  it.each([undefined, null, '', 'null', '20-12-2026', '2026-12-20T10:00', '2026-02-30', '2025-02-29', '2026-13-01', 20261220])(
    'rejects %p',
    value => {
      expect(isIsoDate(value)).toBe(false);
    }
  );
});
