// Buyers' ID numbers: checked, encrypted before they're stored, and forgotten 30 days after the
// event, with their birth dates. The keys come from SESSION_SECRET, so there's nothing more to configure; if that secret is
// ever replaced, ID numbers stored before can't be read again (tickets keep working).
const crypto = require('crypto');
const { query } = require('./db');
const { isIsoDate } = require('./validate');

const KEEP_ID_DAYS = 30;
const keyFor = purpose => Buffer.from(crypto.hkdfSync('sha256', process.env.SESSION_SECRET, 'paintapp', purpose, 32));

// The check digit of an Israeli ID number: catches a mistyped digit.
function isIsraeliId(value) {
  if (!/^\d{5,9}$/.test(value) || Number(value) === 0) return false;
  const sum = [...value.padStart(9, '0')].reduce((total, digit, i) => {
    const n = digit * (i % 2 + 1);
    return total + (n > 9 ? n - 9 : n);
  }, 0);
  return sum % 10 === 0;
}

function hideBuyerId(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', keyFor('buyer-id'), iv);
  const data = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), data]).toString('base64');
}

function revealBuyerId(stored) {
  if (!stored) return null;
  try {
    const raw = Buffer.from(stored, 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', keyFor('buyer-id'), raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
  } catch {
    return null; // Stored with an earlier secret.
  }
}

// The same input always gives the same text, but the text doesn't give the input away.
const fingerprint = (kind, value) => crypto.createHmac('sha256', keyFor(kind)).update(value).digest('base64url');

// The key is after the #, which browsers keep to themselves.
const ticketLinkFor = (slug, accessKey) => (slug && accessKey ? `/e/${slug}#ticket=${accessKey}` : null);

// A birth date as YYYY-MM-DD, or null when it isn't a real one of someone alive.
function birthDate(value) {
  if (!isIsoDate(value) || value < '1900-01-01' || value > new Date().toISOString().slice(0, 10)) return null;
  return value;
}
// How old somebody is on a day, both as YYYY-MM-DD.
const ageOn = (born, day) => Number(day.slice(0, 4)) - Number(born.slice(0, 4)) - (day.slice(5) < born.slice(5) ? 1 : 0);

async function forgetOldBuyerIds() {
  const { rowCount } = await query(
    `update ticket_orders o set buyer_id_encrypted = null, buyer_id_fingerprint = null, source_fingerprint = null, buyer_birth_date = null
     from jobs j
     where j.id = o.job_id and (o.buyer_id_encrypted is not null or o.source_fingerprint is not null or o.buyer_birth_date is not null)
       and coalesce(nullif(j.date, ''), to_char(o.created_at, 'YYYY-MM-DD')) < to_char(current_date - $1::int, 'YYYY-MM-DD')`,
    [KEEP_ID_DAYS]
  );
  return rowCount;
}

module.exports = { isIsraeliId, hideBuyerId, revealBuyerId, fingerprint, ticketLinkFor, forgetOldBuyerIds, birthDate, ageOn };
