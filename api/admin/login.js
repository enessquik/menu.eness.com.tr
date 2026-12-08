const L = require('../_lib');

module.exports = async (req, res) => {
  try {
    if (req.method !== 'POST') {
      res.setHeader('Allow', 'POST');
      return L.json(res, 405, { error: 'Yöntem desteklenmiyor' });
    }
    if (!L.sameOrigin(req) || !L.isJson(req)) {
      return L.json(res, 403, { error: 'İstek reddedildi' });
    }

    const adminPassword = process.env.ADMIN_PASSWORD;
    if (!adminPassword || adminPassword.length < 10) {
      console.error('ADMIN_PASSWORD tanımlı değil veya çok kısa');
      return L.json(res, 500, { error: 'Sunucu yapılandırması eksik' });
    }

    const ip = L.clientIp(req);
    // IP başına 15 dakikada 5 deneme, genelde saatte 40 deneme
    const okIp = await L.rateLimit(`rl:login:ip:${ip}`, 5, 15 * 60);
    const okAll = await L.rateLimit('rl:login:all', 40, 60 * 60);
    if (!okIp || !okAll) {
      return L.json(res, 429, { error: 'Çok fazla deneme. Lütfen daha sonra tekrar deneyin.' });
    }

    const password = String((req.body && req.body.password) || '').slice(0, 200);
    if (!L.safeEqual(password, adminPassword)) {
      return L.json(res, 401, { error: 'Şifre hatalı' });
    }

    res.setHeader('Set-Cookie', L.createSessionCookie());
    return L.json(res, 200, { ok: true });
  } catch (e) {
    console.error('login error', e);
    return L.json(res, 500, { error: 'Bir hata oluştu' });
  }
};
