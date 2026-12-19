// Date helpers shared by the dashboard. Loaded as a plain <script> before
// js/dashboard.js; also require()-able so unit tests can cover it.
(function (root) {
  var NO_DATE = 'ללא תאריך';
  var dateFmt = new Intl.DateTimeFormat('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' });

  // The local Date for a 'YYYY-MM-DD' prefix, or null when there is none or the day doesn't
  // exist: Date() rolls impossible days over ('2026-02-31' becomes 3 March), so a date only
  // counts if it reads back as the same year, month and day.
  function parseIsoDate(value) {
    var match = typeof value === 'string' && /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
    if (!match) return null;
    var year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
    var date = new Date(year, month - 1, day);
    var same = date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
    return same ? date : null;
  }

  // True for exactly 'YYYY-MM-DD' naming a real day: what POST/PUT /api/jobs accept
  // (the server's isIsoDate() in api/_lib/validate.js applies the same rule).
  function isIsoDate(value) {
    return typeof value === 'string' && value.length === 10 && parseIsoDate(value) !== null;
  }

  // Formats a 'YYYY-MM-DD' date (anything after the day, such as a time, is ignored).
  // A missing or invalid date shows as "no date" instead of throwing: Intl throws a
  // RangeError on an invalid Date, and one bad row used to blank the whole dashboard.
  function formatDate(iso) {
    var date = parseIsoDate(iso);
    return date ? dateFmt.format(date) : NO_DATE;
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { formatDate: formatDate, isIsoDate: isIsoDate, NO_DATE: NO_DATE };
  } else {
    root.formatDate = formatDate;
    root.isIsoDate = isIsoDate;
  }
})(this);
