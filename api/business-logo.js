const { getUserIdFromRequest } = require('./_lib/session');
const { getBusinessForUser } = require('./_lib/business');

module.exports = async (req, res) => {
  const userId = getUserIdFromRequest(req);
  const business = userId ? await getBusinessForUser(userId) : null;
  if (!business || !business.logo_data_url) {
    res.status(404).end();
    return;
  }

  const match = /^data:([^;]+);base64,(.+)$/.exec(business.logo_data_url);
  if (!match) {
    res.status(404).end();
    return;
  }
  const [, mimeType, base64] = match;
  res.setHeader('Content-Type', mimeType);
  res.setHeader('Cache-Control', 'private, max-age=300');
  res.status(200).send(Buffer.from(base64, 'base64'));
};
