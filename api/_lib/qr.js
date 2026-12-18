const crypto = require('crypto');
const QRCode = require('qrcode');

// Opaque, unguessable ticket code — not sequential/derivable from the ticket id, so a leaked
// order id or row number can never be brute-forced into a valid entry code.
function generateTicketCode() {
  return crypto.randomBytes(16).toString('base64url');
}

function qrDataUrl(code) {
  return QRCode.toDataURL(code, { margin: 1, width: 240 });
}

module.exports = { generateTicketCode, qrDataUrl };
