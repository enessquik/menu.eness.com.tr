const crypto = require('crypto');
const L = require('./_lib');

function clean(s, max) {
  return String(s == null ? '' : s)
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

module.exports = async (req, res) => {
  try {
    // Form ayarları (saat seçenekleri vb.)
    if (req.method === 'GET') {
      const now = L.istanbulNow();
      const q = req.query && req.query.date ? String(req.query.date) : now.date;
      const okDate = /^\d{4}-\d{2}-\d{2}$/.test(q) && q >= now.date && q <= L.addDays(now.date, L.CONFIG.maxDaysAhead);
      return L.json(res, 200, {
        slots: L.timeSlots(),
        full: okDate ? await L.fullSlots(q) : [],
        maxGuests: L.CONFIG.maxGuests,
        minDate: now.date,
        maxDate: L.addDays(now.date, L.CONFIG.maxDaysAhead)
      });
    }

    if (req.method !== 'POST') {
      res.setHeader('Allow', 'GET, POST');
      return L.json(res, 405, { error: 'Yöntem desteklenmiyor' });
    }
    if (!L.sameOrigin(req) || !L.isJson(req)) {
      return L.json(res, 403, { error: 'İstek reddedildi' });
    }

    const b = req.body && typeof req.body === 'object' ? req.body : {};

    // Bot tuzağı: gizli alan doluysa sessizce başarılı gibi davran
    if (b.website) return L.json(res, 200, { ok: true });

    const ip = L.clientIp(req);
    if (!(await L.rateLimit(`rl:res:ip:${ip}`, 5, 60 * 60))) {
      return L.json(res, 429, { error: 'Çok fazla deneme. Lütfen daha sonra tekrar deneyin.' });
    }

    const name = clean(b.name, 60);
    const phone = String(b.phone || '').replace(/[\s()\-]/g, '');
    const date = String(b.date || '');
    const time = String(b.time || '');
    const guests = Number(b.guests);
    const note = clean(b.note, 300);

    if (name.length < 2) return L.json(res, 400, { error: 'Lütfen adınızı girin.' });
    if (!/^\+?\d{10,13}$/.test(phone)) return L.json(res, 400, { error: 'Geçerli bir telefon numarası girin.' });
    if (!Number.isInteger(guests) || guests < 1 || guests > L.CONFIG.maxGuests) {
      return L.json(res, 400, { error: `Kişi sayısı 1 ile ${L.CONFIG.maxGuests} arasında olmalı.` });
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(Date.parse(date + 'T00:00:00Z'))) {
      return L.json(res, 400, { error: 'Geçerli bir tarih seçin.' });
    }
    if (!L.timeSlots().includes(time)) {
      return L.json(res, 400, { error: 'Geçerli bir saat seçin.' });
    }

    const now = L.istanbulNow();
    if (date < now.date || date > L.addDays(now.date, L.CONFIG.maxDaysAhead)) {
      return L.json(res, 400, { error: 'Bu tarih için rezervasyon alınamıyor.' });
    }
    if (date === now.date && L.toMinutes(time) < L.toMinutes(now.time) + L.CONFIG.minLeadMinutes) {
      return L.json(res, 400, { error: 'Bu saat için rezervasyon alınamıyor. Lütfen bizi arayın.' });
    }

    // Onaylı rezervasyonlarla tüm masalar dolduysa bu tarih/saat kapalı
    const r = L.redis();
    const tables = await L.getTables();
    if (tables.length && L.slotFull(tables, await r.smembers(L.occKey(date, time)))) {
      return L.json(res, 409, { error: 'Seçtiğiniz tarih ve saat dolu. Lütfen başka bir saat seçin.' });
    }

    // Aynı telefondan günlük en fazla 3 rezervasyon
    if (!(await L.rateLimit(`rl:res:phone:${phone}`, 3, 24 * 60 * 60))) {
      return L.json(res, 429, { error: 'Bu telefon numarası ile çok fazla rezervasyon yapıldı.' });
    }

    const id = crypto.randomUUID();
    const reservation = {
      id, name, phone, date, time, guests, note,
      status: 'bekliyor',
      table: '',
      createdAt: new Date().toISOString()
    };

    const score = Date.parse(`${date}T${time}:00Z`);
    await r.set(`res:${id}`, reservation);
    await r.zadd('reservations', { score, member: id });

    return L.json(res, 200, { ok: true });
  } catch (e) {
    console.error('reservation error', e);
    return L.json(res, 500, { error: 'Bir hata oluştu. Lütfen daha sonra tekrar deneyin.' });
  }
};
