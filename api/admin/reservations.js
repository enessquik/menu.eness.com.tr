const L = require('../_lib');

const STATUSES = ['bekliyor', 'onaylandi', 'iptal'];
const ID_RE = /^[0-9a-f-]{36}$/i;
const MAX_LIST = 500;

module.exports = async (req, res) => {
  try {
    if (!L.isAdmin(req)) return L.json(res, 401, { error: 'Yetkisiz' });

    const r = L.redis();

    if (req.method === 'GET') {
      const ids = await r.zrange('reservations', 0, MAX_LIST - 1, { rev: true });
      let items = [];
      if (ids.length) {
        const rows = await r.mget(...ids.map((id) => `res:${id}`));
        items = rows.filter(Boolean);
      }
      return L.json(res, 200, { items, today: L.istanbulNow().date });
    }

    // Değiştiren istekler için ek korumalar
    if (!L.sameOrigin(req) || !L.isJson(req)) {
      return L.json(res, 403, { error: 'İstek reddedildi' });
    }
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const id = String(b.id || '');
    if (!ID_RE.test(id)) return L.json(res, 400, { error: 'Geçersiz kayıt' });

    if (req.method === 'PATCH') {
      const status = String(b.status || '');
      if (!STATUSES.includes(status)) return L.json(res, 400, { error: 'Geçersiz durum' });
      const item = await r.get(`res:${id}`);
      if (!item) return L.json(res, 404, { error: 'Kayıt bulunamadı' });
      item.status = status;
      await r.set(`res:${id}`, item);
      return L.json(res, 200, { ok: true });
    }

    if (req.method === 'DELETE') {
      await r.del(`res:${id}`);
      await r.zrem('reservations', id);
      return L.json(res, 200, { ok: true });
    }

    res.setHeader('Allow', 'GET, PATCH, DELETE');
    return L.json(res, 405, { error: 'Yöntem desteklenmiyor' });
  } catch (e) {
    console.error('admin reservations error', e);
    return L.json(res, 500, { error: 'Bir hata oluştu' });
  }
};
