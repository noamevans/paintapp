import { handleSchedule } from '@vercel/schedules';
import { query } from '../_lib/db.js';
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

export const POST = handleSchedule(async () => {
  const nowStr = nowIsraelString();
  const { rows: dueReminders } = await query(
    'select id, text, business_id as "businessId" from reminders where notified = false and datetime <= $1',
    [nowStr]
  );

  let pushesSent = 0;
  let pushesFailed = 0;
  let subscriptionsPruned = 0;

  const subscriptionsByBusiness = new Map();
  for (const reminder of dueReminders) {
    if (!subscriptionsByBusiness.has(reminder.businessId)) {
      const { rows } = await query(
        `select ps.* from push_subscriptions ps
         join business_members bm on bm.user_id = ps.user_id
         where bm.business_id = $1`,
        [reminder.businessId]
      );
      subscriptionsByBusiness.set(reminder.businessId, rows);
    }
  }

  for (const reminder of dueReminders) {
    const subs = subscriptionsByBusiness.get(reminder.businessId) || [];
    const payload = JSON.stringify({
      title: 'מאנג׳ר — תזכורת',
      body: reminder.text,
      tag: 'reminder-' + reminder.id,
      url: '/dashboard.html'
    });

    for (const sub of subs) {
      try {
        await sendNotification(
          { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
          payload
        );
        pushesSent += 1;
      } catch (err) {
        pushesFailed += 1;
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
          subscriptionsPruned += 1;
        }
      }
    }

    await query('update reminders set notified = true, notified_at = now() where id = $1', [reminder.id]);
  }

  console.log(JSON.stringify({
    remindersProcessed: dueReminders.length,
    pushesSent,
    pushesFailed,
    subscriptionsPruned
  }));
});
