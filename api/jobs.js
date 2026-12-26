const { query, withTransaction } = require('./_lib/db');
const { getUserIdFromRequest, getActiveBusinessIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');
const { hasFullAccess, canEditBusiness } = require('./_lib/permissions');
const { withTracing, setRequestIdentity } = require('./_lib/telemetry');
const { checkImage, parseAttachment, isUuid, isIsoDate } = require('./_lib/validate');

const JOB_SELECT = `id, title, description, location, contact_name as "contactName",
  contact_phone as "contactPhone", date, time, price::float8 as price, status, staff_ids as "staffIds",
  cover_image_data_url as "coverImageDataUrl",
  (select p.slug from event_pages p where p.job_id = jobs.id) as "pageSlug"`;

const MAX_COVER_IMAGE_BYTES = 2 * 1024 * 1024;

function maskPrice(rowOrRows, business) {
  if (hasFullAccess(business)) return rowOrRows;
  if (Array.isArray(rowOrRows)) return rowOrRows.map(r => ({ ...r, price: null }));
  return rowOrRows ? { ...rowOrRows, price: null } : rowOrRows;
}

async function handleCollection(req, res, business) {
  if (req.method === 'GET') {
    const { rows } = await query(
      `select ${JOB_SELECT} from jobs where business_id = $1 order by created_at asc`,
      [business.id]
    );
    res.status(200).json({ jobs: maskPrice(rows, business) });
    return;
  }

  if (req.method === 'POST') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to create projects' });
      return;
    }
    const { title, description, location, contactName, contactPhone, date, time, price, staffIds, coverImageDataUrl } = req.body || {};
    if (!title || !title.trim()) {
      res.status(400).json({ error: 'Title is required' });
      return;
    }
    // A job without a valid date can't be scheduled, reminded about or shown in the calendar.
    if (!isIsoDate(date)) {
      res.status(400).json({ error: 'A valid date is required' });
      return;
    }
    const coverError = checkImage(coverImageDataUrl, MAX_COVER_IMAGE_BYTES, 'Cover image');
    if (coverError) {
      res.status(400).json({ error: coverError });
      return;
    }
    const { rows } = await query(
      `insert into jobs (business_id, title, description, location, contact_name, contact_phone, date, time, price, staff_ids, cover_image_data_url)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
       returning ${JOB_SELECT}`,
      [
        business.id,
        title.trim(),
        (description || '').trim(),
        (location || '').trim(),
        (contactName || '').trim(),
        (contactPhone || '').trim(),
        date,
        time || '',
        hasFullAccess(business) ? (Number(price) || 0) : 0,
        JSON.stringify(staffIds || []),
        coverImageDataUrl || null
      ]
    );
    res.status(200).json({ job: maskPrice(rows[0], business) });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

async function handleItem(req, res, business, id) {
  if (req.method === 'DELETE') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to delete projects' });
      return;
    }
    // Event-production jobs carry ticketing rows (categories/orders/tickets/guests/coupons)
    // that reference this job without ON DELETE CASCADE, so a plain delete would fail with a
    // foreign key violation for any event that has ever sold or issued a ticket. Clear those
    // out first, in dependency order, inside a transaction so a failure can't half-delete.
    const rowCount = await withTransaction(async (client) => {
      // tickets has no business_id column of its own; scope it via its parent rows instead.
      await client.query(
        `delete from tickets where ticket_category_id in (select id from ticket_categories where job_id = $1 and business_id = $2)
           or order_id in (select id from ticket_orders where job_id = $1 and business_id = $2)`,
        [id, business.id]
      );
      await client.query('delete from ticket_orders where job_id = $1 and business_id = $2', [id, business.id]);
      await client.query('delete from ticket_categories where job_id = $1 and business_id = $2', [id, business.id]);
      await client.query('delete from ticket_guests where job_id = $1 and business_id = $2', [id, business.id]);
      await client.query('delete from coupons where job_id = $1 and business_id = $2', [id, business.id]);
      await client.query('delete from event_artists where job_id = $1 and business_id = $2', [id, business.id]);
      const { rowCount: deleted } = await client.query('delete from jobs where id = $1 and business_id = $2', [id, business.id]);
      if (deleted > 0) await client.query('delete from reminders where job_id = $1 and business_id = $2', [id, business.id]);
      return deleted;
    });
    if (rowCount === 0) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.status(200).json({ ok: true });
    return;
  }

  if (req.method === 'PUT') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to edit projects' });
      return;
    }
    const { title, description, location, contactName, contactPhone, date, time, price, staffIds, coverImageDataUrl } = req.body || {};
    if (!title || !title.trim()) {
      res.status(400).json({ error: 'Title is required' });
      return;
    }
    // A job without a valid date can't be scheduled, reminded about or shown in the calendar.
    if (!isIsoDate(date)) {
      res.status(400).json({ error: 'A valid date is required' });
      return;
    }
    const coverError = checkImage(coverImageDataUrl, MAX_COVER_IMAGE_BYTES, 'Cover image');
    if (coverError) {
      res.status(400).json({ error: coverError });
      return;
    }
    const { rows } = await query(
      `update jobs set title = $3, description = $4, location = $5, contact_name = $6, contact_phone = $7,
         date = $8, time = $9, price = case when $12 then $10 else price end, staff_ids = $11,
         cover_image_data_url = coalesce($13, cover_image_data_url),
         notified_5d = false, notified_1d = false
       where id = $1 and business_id = $2
       returning ${JOB_SELECT}`,
      [
        id,
        business.id,
        title.trim(),
        (description || '').trim(),
        (location || '').trim(),
        (contactName || '').trim(),
        (contactPhone || '').trim(),
        date,
        time || '',
        Number(price) || 0,
        JSON.stringify(staffIds || []),
        hasFullAccess(business),
        coverImageDataUrl || null
      ]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.status(200).json({ job: maskPrice(rows[0], business) });
    return;
  }

  if (req.method === 'PATCH') {
    if (!canEditBusiness(business)) {
      res.status(403).json({ error: 'Not allowed to edit projects' });
      return;
    }
    const { status, staffIds } = req.body || {};
    const sets = [];
    const params = [id, business.id];
    if (status !== undefined) {
      params.push(status);
      sets.push(`status = $${params.length}`);
    }
    if (staffIds !== undefined) {
      params.push(JSON.stringify(staffIds));
      sets.push(`staff_ids = $${params.length}`);
    }
    if (sets.length === 0) {
      res.status(400).json({ error: 'Nothing to update' });
      return;
    }
    const { rows } = await query(
      `update jobs set ${sets.join(', ')} where id = $1 and business_id = $2 returning ${JOB_SELECT}`,
      params
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.status(200).json({ job: maskPrice(rows[0], business) });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

// Project updates (/api/job-updates): a dated log of comments and files on each project. Every
// member can read and add, since the people on site are the ones reporting progress. An entry
// can be deleted by its author or by anyone who can edit projects.
const MAX_UPDATE_BODY = 4000;
const MAX_UPDATE_FILE_LENGTH = 4 * 1024 * 1024 + 200; // 3MB file as base64; Vercel's body limit is 4.5MB
const MAX_UPDATE_THUMB_LENGTH = 60 * 1024;
const UPDATE_SELECT = `u.id, u.job_id as "jobId", u.body, u.file_name as "fileName", u.file_type as "fileType",
  u.file_size as "fileSize", u.created_at as "createdAt", u.has_prices as "hasPrices", users.name as "authorName"`;

async function handleUpdateCollection(req, res, business, userId) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }
  const jobId = req.method === 'GET' ? req.query.jobId : (req.body || {}).jobId;
  if (!isUuid(jobId)) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  const { rowCount } = await query('select 1 from jobs where id = $1 and business_id = $2', [jobId, business.id]);
  if (rowCount === 0) {
    res.status(404).json({ error: 'Not found' });
    return;
  }

  if (req.method === 'GET') {
    // Without the files themselves, which are fetched one at a time when opened. Photos come
    // with a small copy for the gallery.
    const { rows } = await query(
      `select ${UPDATE_SELECT}, u.thumb_data_url as "thumbDataUrl", ($3 or u.author_user_id = $4) is true as "canDelete"
       from job_updates u left join users on users.id = u.author_user_id
       where u.job_id = $1 and u.business_id = $2 order by u.created_at desc, u.id`,
      [jobId, business.id, canEditBusiness(business), userId]
    );
    if (!hasFullAccess(business)) {
      // They see the comment, but not that there's a file with prices behind it.
      for (const row of rows.filter(r => r.hasPrices)) {
        Object.assign(row, { fileName: null, fileType: null, fileSize: null, thumbDataUrl: null, hasPrices: false });
      }
    }
    res.status(200).json({ updates: rows });
    return;
  }

  const { body, fileName, fileDataUrl, thumbDataUrl, hasPrices } = req.body;
  const text = typeof body === 'string' ? body.replace(/\u0000/g, '').trim() : ''; // Postgres text can't hold NUL
  if (!text && !fileDataUrl) {
    res.status(400).json({ error: 'A comment or a file is required' });
    return;
  }
  if (text.length > MAX_UPDATE_BODY) {
    res.status(400).json({ error: 'Comment is too long' });
    return;
  }
  let file = null;
  if (fileDataUrl) {
    file = parseAttachment(fileDataUrl, MAX_UPDATE_FILE_LENGTH);
    if (file.error) {
      res.status(400).json({ error: file.error });
      return;
    }
    // Control characters and path separators have no place in a download name.
    file.name = (typeof fileName === 'string' ? fileName : '').replace(/[\u0000-\u001f\u007f/\\]/g, '').trim().slice(-200) || 'file';
    if (file.type.startsWith('image/')) {
      const thumbError = checkImage(thumbDataUrl, MAX_UPDATE_THUMB_LENGTH, 'Thumbnail');
      if (thumbError) {
        res.status(400).json({ error: thumbError });
        return;
      }
      file.thumb = thumbDataUrl || null;
    }
  }
  const { rows } = await query(
    `insert into job_updates (business_id, job_id, author_user_id, body, file_name, file_type, file_size, file_data_url, thumb_data_url, has_prices)
     values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) returning id, created_at as "createdAt"`,
    [business.id, jobId, userId, text, file && file.name, file && file.type, file && file.size, file && fileDataUrl, file && file.thumb, Boolean(file) && hasPrices === true]
  );
  res.status(200).json({ update: rows[0] });
}

async function handleUpdateItem(req, res, business, userId, id) {
  if (req.method === 'GET') {
    const { rows } = await query(
      `select ${UPDATE_SELECT}, u.file_data_url as "fileDataUrl"
       from job_updates u left join users on users.id = u.author_user_id
       where u.id = $1 and u.business_id = $2`,
      [id, business.id]
    );
    if (rows.length === 0 || (rows[0].hasPrices && !hasFullAccess(business))) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    res.setHeader('Cache-Control', 'private, no-store');
    res.status(200).json({ update: rows[0] });
    return;
  }

  if (req.method === 'DELETE') {
    const { rows } = await query(
      'select author_user_id as "authorUserId" from job_updates where id = $1 and business_id = $2',
      [id, business.id]
    );
    if (rows.length === 0) {
      res.status(404).json({ error: 'Not found' });
      return;
    }
    if (!canEditBusiness(business) && rows[0].authorUserId !== userId) {
      res.status(403).json({ error: 'Not allowed to delete this update' });
      return;
    }
    await query('delete from job_updates where id = $1 and business_id = $2', [id, business.id]);
    res.status(200).json({ ok: true });
    return;
  }

  res.status(405).json({ error: 'Method not allowed' });
}

module.exports = withTracing('jobs', async (req, res) => {
  const userId = getUserIdFromRequest(req);
  if (!userId) {
    res.status(401).json({ error: 'Not signed in' });
    return;
  }
  // Checked before any SQL: a non-uuid id (even an empty one) can't match a row, and Postgres
  // would reject it with a 500.
  const { id } = req.query;
  if (id !== undefined && !isUuid(id)) {
    res.status(404).json({ error: 'Not found' });
    return;
  }
  const business = await getBusinessForUser(userId, getActiveBusinessIdFromRequest(req));
  setRequestIdentity(req, { userId, business });
  if (!business) {
    res.status(404).json({ error: 'No business found for this user' });
    return;
  }

  if (req.query.resource === 'updates') {
    if (id) return handleUpdateItem(req, res, business, userId, id);
    return handleUpdateCollection(req, res, business, userId);
  }

  if (id) return handleItem(req, res, business, id);
  return handleCollection(req, res, business);
});
