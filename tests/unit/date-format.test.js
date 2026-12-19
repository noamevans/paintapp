const { formatDate, NO_DATE } = require('../../js/date-format');

describe('formatDate', () => {
  it('formats a YYYY-MM-DD date in Hebrew day/month/year order', () => {
    const out = formatDate('2026-12-19');
    expect(out).toMatch(/19/);
    expect(out).toMatch(/12/);
    expect(out).toMatch(/2026/);
  });

  it('accepts a real leap day', () => {
    expect(formatDate('2024-02-29')).toMatch(/29/);
  });

  it('ignores anything after the day, such as a time', () => {
    expect(formatDate('2026-12-19T10:30')).toBe(formatDate('2026-12-19'));
  });

  // Regression: a job saved without a date (date = null) threw a RangeError in
  // Intl.DateTimeFormat and blanked every dashboard view (2026-12-19).
  it.each([null, undefined, '', 'null', 'not a date', '2026-13-45', '2026-02-31', '2026-04-31', '2025-02-29', 42])(
    'returns the no-date label instead of throwing for %p',
    value => {
      expect(() => formatDate(value)).not.toThrow();
      expect(formatDate(value)).toBe(NO_DATE);
    }
  );
});
