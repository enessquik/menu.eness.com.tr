const L = require('../_lib');

module.exports = async (req, res) => {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return L.json(res, 405, { error: 'Yöntem desteklenmiyor' });
  }
  if (!L.sameOrigin(req)) return L.json(res, 403, { error: 'İstek reddedildi' });
  res.setHeader('Set-Cookie', L.clearSessionCookie());
  return L.json(res, 200, { ok: true });
};
