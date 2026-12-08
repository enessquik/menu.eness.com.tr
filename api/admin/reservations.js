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
      const item = await r.get(`res:${id}`);
      if (!item) return L.json(res, 404, { error: 'Kayıt bulunamadı' });

      const status = b.status === undefined ? item.status : String(b.status);
      if (!STATUSES.includes(status)) return L.json(res, 400, { error: 'Geçersiz durum' });

      const tables = await L.getTables();
      let table = b.table === undefined ? String(item.table || '') : String(b.table).trim();
      if (status !== 'onaylandi' || !tables.length) {
        table = '';
      } else if (!tables.includes(table)) {
        return L.json(res, 400, { error: 'Onaylamak için bir masa seçin.' });
      }

      const oldTable = item.status === 'onaylandi' && item.table ? String(item.table) : '';
      const key = L.occKey(item.date, item.time);

      // Yeni masayı tut (atomik: aynı anda iki kişi aynı masayı alamaz)
      if (table && table !== oldTable) {
        const added = await r.sadd(key, table);
        if (!added) {
          return L.json(res, 409, { error: `Masa ${table} bu tarih ve saatte başka bir rezervasyona ayrılmış.` });
        }
        await r.expire(key, L.OCC_TTL_SEC);
      }
      // Eski masayı bırak
      if (oldTable && oldTable !== table) await r.srem(key, oldTable);

      item.status = status;
      item.table = table;
      await r.set(`res:${id}`, item);
      return L.json(res, 200, { ok: true, table });
    }

    if (req.method === 'DELETE') {
      const item = await r.get(`res:${id}`);
      if (item && item.status === 'onaylandi' && item.table) {
        await r.srem(L.occKey(item.date, item.time), String(item.table));
      }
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
