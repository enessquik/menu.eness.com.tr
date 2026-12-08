const L = require('./_lib');

// Müşteri menüsü: yönetim panelinde kaydedilmiş menü (yoksa null -> varsayılan dosya kullanılır)
module.exports = async (req, res) => {
  try {
    if (req.method !== 'GET') {
      res.setHeader('Allow', 'GET');
      return L.json(res, 405, { error: 'Yöntem desteklenmiyor' });
    }
    const m = await L.redis().get('cfg:menu');
    return L.json(res, 200, { menu: Array.isArray(m) ? m : null });
  } catch (e) {
    console.error('menu error', e);
    return L.json(res, 200, { menu: null }); // hata olursa varsayılan menü gösterilsin
  }
};
