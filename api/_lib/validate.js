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

module.exports = { isImageDataUrl, checkImage, RASTER_IMAGE_TYPES };
