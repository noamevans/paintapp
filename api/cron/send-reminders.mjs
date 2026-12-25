import { handleSchedule } from '@vercel/schedules';
import { query } from '../_lib/db.js';
import { traceJob } from '../_lib/telemetry.js';
import { runPrivacyAudit } from '../_lib/privacy-audit.js';
import { reportVercelUsage } from '../_lib/vercel-usage.js';
import { forgetOldBuyerIds } from '../_lib/buyer-data.js';
import { processDue } from '../_lib/messaging/engine.js';
import { setVapidDetails, sendNotification } from 'web-push';

setVapidDetails(process.env.VAPID_SUBJECT, process.env.VAPID_PUBLIC_KEY, process.env.VAPID_PRIVATE_KEY);

function nowIsraelString() {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(new Date());
  return parts.replace(' ', 'T');
}

// Calendar-day-only arithmetic in Israel's timezone, used for the "N days before due date"
// task/job reminders (which only ever store a plain YYYY-MM-DD date, no time).
function israelDateStringOffset(days) {
  const d = new Date(Date.now() + days * 86400000);
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Jerusalem',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(d);
}

const subscriptionsByBusiness = new Map();
async function getSubscriptionsForBusiness(businessId) {
  if (!subscriptionsByBusiness.has(businessId)) {
    const { rows } = await query(
      `select ps.* from push_subscriptions ps
       join business_members bm on bm.user_id = ps.user_id
       where bm.business_id = $1`,
      [businessId]
    );
    subscriptionsByBusiness.set(businessId, rows);
  }
  return subscriptionsByBusiness.get(businessId);
}

async function sendPushToBusiness(businessId, payload, stats) {
  const subs = await getSubscriptionsForBusiness(businessId);
  for (const sub of subs) {
    try {
      await sendNotification(
        { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
        payload
      );
      stats.pushesSent += 1;
    } catch (err) {
      stats.pushesFailed += 1;
      console.error(JSON.stringify({
        pushError: true,
        subscriptionId: sub.id,
        statusCode: err.statusCode,
        body: err.body,
        message: err.message
      }));
      const isVapidMismatch = err.statusCode === 400 && /VapidPkHashMismatch/.test(err.body || '');
      if (err.statusCode === 404 || err.statusCode === 410 || isVapidMismatch) {
        await query('delete from push_subscriptions where id = $1', [sub.id]);
        stats.subscriptionsPruned += 1;
      }
    }
  }
}

export const POST = handleSchedule(() => traceJob('send-reminders', async () => {
  const nowStr = nowIsraelString();
  const in5Days = israelDateStringOffset(5);
  const in1Day = israelDateStringOffset(1);

  const stats = {
    remindersProcessed: 0,
    tasksNotified: 0,
    jobsNotified: 0,
    pushesSent: 0,
    pushesFailed: 0,
    subscriptionsPruned: 0
  };

  // --- Manual reminders (exact date/time) ---
  const { rows: dueReminders } = await query(
    'select id, text, business_id as "businessId" from reminders where notified = false and datetime <= $1',
    [nowStr]
  );
  for (const reminder of dueReminders) {
    const payload = JSON.stringify({
      title: 'מאנג׳ר — תזכורת',
      body: reminder.text,
      tag: 'reminder-' + reminder.id,
      url: '/dashboard.html'
    });
    await sendPushToBusiness(reminder.businessId, payload, stats);
    await query('update reminders set notified = true, notified_at = now() where id = $1', [reminder.id]);
  }
  stats.remindersProcessed = dueReminders.length;

  // --- Tasks: due-soon reminders at 5 days and 1 day before the due date ---
  const { rows: tasks5d } = await query(
    `select id, text, business_id as "businessId" from tasks
     where done = false and notified_5d = false and due_date is not null and due_date <= $1`,
    [in5Days]
  );
  for (const task of tasks5d) {
    const payload = JSON.stringify({
      title: 'מאנג׳ר — משימה מתקרבת',
      body: `${task.text} — בעוד 5 ימים או פחות`,
      tag: 'task-5d-' + task.id,
      url: '/dashboard.html'
    });
    await sendPushToBusiness(task.businessId, payload, stats);
    await query('update tasks set notified_5d = true where id = $1', [task.id]);
    stats.tasksNotified += 1;
  }

  const { rows: tasks1d } = await query(
    `select id, text, business_id as "businessId" from tasks
     where done = false and notified_1d = false and due_date is not null and due_date <= $1`,
    [in1Day]
  );
  for (const task of tasks1d) {
    const payload = JSON.stringify({
      title: 'מאנג׳ר — משימה דחופה',
      body: `${task.text} — מחר או היום`,
      tag: 'task-1d-' + task.id,
      url: '/dashboard.html'
    });
    await sendPushToBusiness(task.businessId, payload, stats);
    await query('update tasks set notified_1d = true where id = $1', [task.id]);
    stats.tasksNotified += 1;
  }

  // --- Jobs: starting-soon reminders at 5 days and 1 day before the job date ---
  const { rows: jobs5d } = await query(
    `select id, title, business_id as "businessId" from jobs
     where status <> 'completed' and notified_5d = false and date is not null and date <= $1`,
    [in5Days]
  );
  for (const job of jobs5d) {
    const payload = JSON.stringify({
      title: 'מאנג׳ר — פרויקט מתקרב',
      body: `${job.title} — בעוד 5 ימים או פחות`,
      tag: 'job-5d-' + job.id,
      url: '/dashboard.html'
    });
    await sendPushToBusiness(job.businessId, payload, stats);
    await query('update jobs set notified_5d = true where id = $1', [job.id]);
    stats.jobsNotified += 1;
  }

  const { rows: jobs1d } = await query(
    `select id, title, business_id as "businessId" from jobs
     where status <> 'completed' and notified_1d = false and date is not null and date <= $1`,
    [in1Day]
  );
  for (const job of jobs1d) {
    const payload = JSON.stringify({
      title: 'מאנג׳ר — פרויקט מחר',
      body: `${job.title} — מתחיל מחר או היום`,
      tag: 'job-1d-' + job.id,
      url: '/dashboard.html'
    });
    await sendPushToBusiness(job.businessId, payload, stats);
    await query('update jobs set notified_1d = true where id = $1', [job.id]);
    stats.jobsNotified += 1;
  }

  // This job runs every 15 minutes; the privacy audit only needs to run once a day, so it's
  // gated to the 03:00-03:14 Israel-time run instead of getting its own cron function
  // (Vercel Hobby's 12-function limit — see AGENTS.md).
  if (nowStr.slice(11, 13) === '03') {
    stats.privacyAudit = await runPrivacyAudit();
    stats.buyerIdsRemoved = await forgetOldBuyerIds();
  }

  // Real Vercel usage and spend for Grafana, once an hour (the first run of each hour).
  // Billing data only changes daily, and a failure here must not fail the reminders.
  if (new Date().getUTCMinutes() < 15) {
    try {
      stats.vercelUsage = await reportVercelUsage();
    } catch (err) {
      console.error('vercel usage report failed:', err.name);
      stats.vercelUsage = { failed: 1 };
    }
  }

  // Customer messages left over from a crash or waiting for a retry. A failure here (including
  // tables that don't exist until scripts/migrate.js has run) must not fail the reminders.
  try {
    stats.messaging = await processDue();
  } catch (err) {
    if (err.code !== '42P01' && err.code !== '42703') console.error('messaging run failed:', err.code || err.name);
    stats.messaging = { failed: 1 };
  }

  console.log(JSON.stringify(stats));
  return stats;
}));
