// Images are stored as base64 data URLs and end up in <img src="..."> in the dashboard, so
// anything that isn't strictly `data:image/<raster type>;base64,<base64>` is rejected: the
// base64 alphabet can't contain quotes, spaces or angle brackets, so a stored value can't
// break out of an HTML attribute.
// Raster types only. SVG is a document that can carry script, and the logo is also served
// from our own origin (/api/business?view=logo), where an SVG would run as a page.
const RASTER_IMAGE_TYPES = ['png', 'jpeg', 'webp', 'gif', 'avif', 'heic', 'heif', 'bmp'];
const IMAGE_DATA_URL = new RegExp(`^data:image/(${RASTER_IMAGE_TYPES.join('|')});base64,[A-Za-z0-9+/]+={0,2}$`, 'i');

function isImageDataUrl(value) {
  return typeof value === 'string' && IMAGE_DATA_URL.test(value);
}

// Returns an error message for an optional image field, or null when it's absent or valid.
// `maxBytes` counts the data URL string itself.
function checkImage(value, maxBytes, label = 'Image') {
  if (value === undefined || value === null || value === '') return null;
  if (typeof value !== 'string') return `${label} is not a valid image`;
  if (value.length > maxBytes) return `${label} is too large`;
  if (!isImageDataUrl(value)) return `${label} is not a valid image`;
  return null;
}

// Every primary key is a Postgres uuid. Passing anything else to `where id = $1` makes
// Postgres throw 22P02 (invalid_text_representation), which used to surface as a 500,
// e.g. legacy localStorage ids like 'mxqgk2dkao9e6'. Handlers check ids with this first and
// answer 404, since no row can have that id. Only the canonical hyphenated form is accepted:
// that's what the database returns, so it's the only form a real client ever sends.
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value) {
  return typeof value === 'string' && UUID.test(value);
}

// A real calendar date in 'YYYY-MM-DD' form (rejects '2026-02-30' and the like).
function isIsoDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

module.exports = { isImageDataUrl, checkImage, isUuid, isIsoDate, RASTER_IMAGE_TYPES };
