const L = require('../_lib');

const MAX_CATEGORIES = 40;
const MAX_ITEMS = 100;
const MAX_PRICE = 1000000;

function clean(s, max) {
  return String(s == null ? '' : s)
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

module.exports = async (req, res) => {
  try {
    if (!L.isAdmin(req)) return L.json(res, 401, { error: 'Yetkisiz' });
    const r = L.redis();

    if (req.method === 'GET') {
      const m = await r.get('cfg:menu');
      return L.json(res, 200, { menu: Array.isArray(m) ? m : null });
    }

    if (req.method !== 'PUT') {
      res.setHeader('Allow', 'GET, PUT');
      return L.json(res, 405, { error: 'Yöntem desteklenmiyor' });
    }
    if (!L.sameOrigin(req) || !L.isJson(req)) {
      return L.json(res, 403, { error: 'İstek reddedildi' });
    }

    const b = req.body && typeof req.body === 'object' ? req.body : {};
    if (!Array.isArray(b.menu) || b.menu.length < 1 || b.menu.length > MAX_CATEGORIES) {
      return L.json(res, 400, { error: `Menüde 1 ile ${MAX_CATEGORIES} arasında kategori olmalı.` });
    }

    const menu = [];
    for (const k of b.menu) {
      const kategori = clean(k && k.kategori, 60);
      if (!kategori) return L.json(res, 400, { error: 'Kategori adı boş olamaz.' });
      const list = Array.isArray(k.urunler) ? k.urunler : [];
      if (list.length > MAX_ITEMS) {
        return L.json(res, 400, { error: `"${kategori}" kategorisinde en fazla ${MAX_ITEMS} ürün olabilir.` });
      }
      const urunler = [];
      for (const u of list) {
        const ad = clean(u && u.ad, 80);
        if (!ad) return L.json(res, 400, { error: `"${kategori}" kategorisinde adı boş bir ürün var.` });
        const fiyat = Math.round(Number(u.fiyat) * 100) / 100;
        if (!Number.isFinite(fiyat) || fiyat < 0 || fiyat > MAX_PRICE) {
          return L.json(res, 400, { error: `"${ad}" için geçerli bir fiyat girin.` });
        }
        urunler.push({ ad, aciklama: clean(u.aciklama, 200), fiyat });
      }
      menu.push({ kategori, urunler });
    }

    await r.set('cfg:menu', menu);
    return L.json(res, 200, { ok: true });
  } catch (e) {
    console.error('admin menu error', e);
    return L.json(res, 500, { error: 'Bir hata oluştu' });
  }
};
