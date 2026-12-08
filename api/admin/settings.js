const L = require('../_lib');

const LOGO_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+=*$/;
const MAX_LOGO_CHARS = 450000; // ~330 KB

module.exports = async (req, res) => {
  try {
    if (!L.isAdmin(req)) return L.json(res, 401, { error: 'Yetkisiz' });
    const r = L.redis();

    if (req.method === 'GET') {
      const [tables, logo, menuUrl] = await Promise.all([
        L.getTables(), r.get('cfg:logo'), r.get('cfg:menuurl')
      ]);
      return L.json(res, 200, { tables, logo: logo || '', menuUrl: menuUrl || '' });
    }

    if (req.method !== 'PUT') {
      res.setHeader('Allow', 'GET, PUT');
      return L.json(res, 405, { error: 'Yöntem desteklenmiyor' });
    }
    if (!L.sameOrigin(req) || !L.isJson(req)) {
      return L.json(res, 403, { error: 'İstek reddedildi' });
    }
    const b = req.body && typeof req.body === 'object' ? req.body : {};

    // Masa listesi
    if (b.tables !== undefined) {
      if (!Array.isArray(b.tables) || b.tables.length > L.MAX_TABLES) {
        return L.json(res, 400, { error: `En fazla ${L.MAX_TABLES} masa tanımlanabilir.` });
      }
      const seen = new Set();
      const tables = [];
      for (const raw of b.tables) {
        const t = String(raw == null ? '' : raw).trim();
        if (!L.TABLE_RE.test(t)) {
          return L.json(res, 400, { error: `Geçersiz masa numarası: "${t.slice(0, 20)}" (en fazla 12 karakter; harf, rakam, boşluk, - ve _ kullanılabilir)` });
        }
        const k = t.toLocaleLowerCase('tr');
        if (seen.has(k)) return L.json(res, 400, { error: `Aynı masa numarası iki kez yazılmış: ${t}` });
        seen.add(k);
        tables.push(t);
      }
      await r.set('cfg:tables', tables);
    }

    // QR üzerinde kullanılacak logo
    if (b.logo !== undefined) {
      if (b.logo === null || b.logo === '') {
        await r.del('cfg:logo');
      } else {
        const logo = String(b.logo);
        if (logo.length > MAX_LOGO_CHARS || !LOGO_RE.test(logo)) {
          return L.json(res, 400, { error: 'Logo geçersiz veya çok büyük (PNG, JPEG veya WebP).' });
        }
        await r.set('cfg:logo', logo);
      }
    }

    // QR'ın açacağı menü adresi
    if (b.menuUrl !== undefined) {
      const raw = String(b.menuUrl || '').trim();
      if (!raw) {
        await r.del('cfg:menuurl');
      } else {
        let u;
        try { u = new URL(raw); } catch (e) { u = null; }
        if (!u || !/^https?:$/.test(u.protocol) || raw.length > 200) {
          return L.json(res, 400, { error: 'Geçerli bir menü adresi girin (https://...).' });
        }
        await r.set('cfg:menuurl', u.toString());
      }
    }

    return L.json(res, 200, { ok: true });
  } catch (e) {
    console.error('admin settings error', e);
    return L.json(res, 500, { error: 'Bir hata oluştu' });
  }
};
