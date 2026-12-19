// Daily privacy/security audit over this app's own data, run once a day from inside
// api/cron/send-reminders.mjs (adding a new api/cron/*.mjs file would exceed Vercel Hobby's
// 12-function limit — see AGENTS.md). This is about *application data* (stored PII, stale
// invites), which is a different concern from the request/error telemetry already sent to
// Grafana (Health/Performance/Security dashboards) via api/_lib/telemetry.js.
const { query } = require('./db');

const STALE_PHOTO_DAYS = 90;
// Invites expire after 7 days (api/invites.js), so a link that is still usable after that
// means expiry isn't working (or someone extended it by hand).
const STALE_INVITE_DAYS = 7;

// Re-detecting the same condition touches the existing row (and reopens it if it had been
// marked resolved) instead of creating duplicates, since (category, title) is unique.
async function upsertFinding(category, severity, title, detail) {
  await query(
    `insert into admin_audit_findings (category, severity, title, detail)
     values ($1, $2, $3, $4)
     on conflict (category, title) do update
       set severity = excluded.severity, detail = excluded.detail, last_detected_at = now(), resolved_at = null`,
    [category, severity, title, detail]
  );
}

// Anything in this category not re-detected this run gets auto-resolved — the condition
// cleared on its own (e.g. old photos got purged, an invite got used or revoked).
async function resolveStale(category, activeTitles) {
  await query(
    `update admin_audit_findings
     set resolved_at = now()
     where category = $1 and resolved_at is null and title <> all($2::text[])`,
    [category, activeTitles]
  );
}

async function runPrivacyAudit() {
  const activeTitles = [];
  const stats = { photoFindings: 0, inviteFindings: 0 };

  const { rows: photoRows } = await query(
    `select count(*)::int as cnt
     from ticket_orders o
     join jobs j on j.id = o.job_id
     where o.buyer_photo_data_url is not null
       and j.date is not null
       and j.date ~ '^\\d{4}-\\d{2}-\\d{2}$'
       and j.date::date < current_date - $1::int`,
    [STALE_PHOTO_DAYS]
  );
  if (photoRows[0].cnt > 0) {
    const title = 'Old buyer ID photos still stored';
    activeTitles.push(title);
    await upsertFinding('privacy', 'warning', title,
      `${photoRows[0].cnt} ticket order(s) still have a buyer photo stored for events that ended more than ${STALE_PHOTO_DAYS} days ago. Consider purging buyer_photo_data_url once the event has passed.`);
    stats.photoFindings = photoRows[0].cnt;
  }

  const { rows: inviteRows } = await query(
    `select count(*)::int as cnt
     from business_invites
     where used_at is null and revoked_at is null and expires_at > now()
       and created_at < now() - $1 * interval '1 day'`,
    [STALE_INVITE_DAYS]
  );
  if (inviteRows[0].cnt > 0) {
    const title = 'Invite links still usable past their expiry';
    activeTitles.push(title);
    await upsertFinding('privacy', 'warning', title,
      `${inviteRows[0].cnt} business invite link(s) are older than ${STALE_INVITE_DAYS} days and can still be redeemed. Invites should expire after ${STALE_INVITE_DAYS} days; each of these is a standing way to join a business, so cancel them and check why they didn't expire.`);
    stats.inviteFindings = inviteRows[0].cnt;
  }

  await resolveStale('privacy', activeTitles);
  return stats;
}

module.exports = { runPrivacyAudit };
