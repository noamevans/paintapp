const { formatDate, formatDay, isIsoDate, NO_DATE } = require('../../js/date-format');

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

describe('isIsoDate (browser copy, used by the legacy import)', () => {
  const server = require('../../api/_lib/validate');
  const cases = ['2026-12-20', '2024-02-29', undefined, null, '', 'null', '2026-02-30', '2025-02-29',
    '2026-13-01', '2026-12-20T10:00', '20-12-2026', 20261220];

  it.each(cases)('agrees with the API for %p', value => {
    expect(isIsoDate(value)).toBe(server.isIsoDate(value));
  });
});

describe('formatDay', () => {
  const now = new Date(2026, 11, 25, 23, 30);

  it('names the days around today', () => {
    expect(formatDay('2026-12-25', now)).toBe('היום');
    expect(formatDay('2026-12-26T10:00', now)).toBe('מחר');
    expect(formatDay('2026-12-24', now)).toBe('אתמול');
  });

  it('shows the weekday and date otherwise, with the year only when it differs', () => {
    expect(formatDay('2026-12-29', now)).toMatch(/29\.12$/);
    expect(formatDay('2027-01-03', now)).toMatch(/3\.1\.2027$/);
  });

  it('survives a missing date', () => {
    expect(formatDay(null, now)).toBe(NO_DATE);
  });
});
