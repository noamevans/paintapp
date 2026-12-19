// Date formatting shared by the dashboard. Loaded as a plain <script> before
// js/dashboard.js; also require()-able so unit tests can cover it.
(function (root) {
  var NO_DATE = 'ללא תאריך';
  var dateFmt = new Intl.DateTimeFormat('he-IL', { day: '2-digit', month: '2-digit', year: 'numeric' });

  // Formats a 'YYYY-MM-DD' date (anything after the day, such as a time, is ignored).
  // A missing or invalid date shows as "no date" instead of throwing: Intl throws a
  // RangeError on an invalid Date, and one bad row used to blank the whole dashboard.
  function formatDate(iso) {
    var match = typeof iso === 'string' && /^(\d{4}-\d{2}-\d{2})/.exec(iso);
    if (!match) return NO_DATE;
    // Date() rolls impossible days over ('2026-02-31' becomes 3 March), so a date only
    // counts if it reads back as the same year, month and day.
    var parts = match[1].split('-').map(Number);
    var date = new Date(parts[0], parts[1] - 1, parts[2]);
    var same = date.getFullYear() === parts[0] && date.getMonth() === parts[1] - 1 && date.getDate() === parts[2];
    return same ? dateFmt.format(date) : NO_DATE;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = { formatDate: formatDate, NO_DATE: NO_DATE };
  else root.formatDate = formatDate;
})(this);
