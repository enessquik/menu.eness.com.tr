# QR Menü + Rezervasyon + Admin Paneli

- `/` → menü, rezervasyon formu, konum (OpenStreetMap)
- `/admin` → rezervasyonları inceleme paneli (şifreli)

## Kurulum (Vercel)

1. Bu klasörü bir GitHub deposuna yükleyin ve Vercel'de **Add New → Project** ile içe aktarın.
   Framework: **Other**. Build komutu gerekmez.
2. Vercel projesinde **Storage → Marketplace → Upstash Redis** ekleyin (ücretsiz plan yeterli).
   Proje ile bağlayınca `KV_REST_API_URL` ve `KV_REST_API_TOKEN` otomatik eklenir.
3. **Settings → Environment Variables** bölümüne şunları ekleyin:
   - `ADMIN_PASSWORD` → en az 10 karakter, güçlü bir şifre
   - `SESSION_SECRET` → rastgele 32+ karakter (`openssl rand -hex 32`)
4. **Deploy** edin (değişkenleri ekledikten sonra yeniden deploy gerekir).
5. `public/logo.png` olarak 800x200 logonuzu ekleyin.

## Doldurmanız gerekenler

- `public/app.js` en üstteki `BILGI`: **adres**, **telefon**, **çalışma saatleri**
  (boş bırakılanlar sayfada gösterilmez). Harita konumu Google Maps bağlantınızdaki
  koordinatlardan alındı (40.760711, 29.9299).
- `public/app.js` içindeki `menu`: kendi ürün ve fiyatlarınız.
- `api/_lib.js` içindeki `CONFIG`: rezervasyon saatleri, en fazla kişi sayısı, kaç gün ilerisine rezervasyon.

## Güvenlik özeti

- Şifre kodda yok, ortam değişkeninde; karşılaştırma sabit zamanlı.
- Girişte deneme sınırı (IP başına 15 dk'da 5 deneme).
- Oturum: imzalı (HMAC), `HttpOnly` + `Secure` + `SameSite=Strict` çerez, 12 saat.
- Admin API'si her istekte oturumu doğrular; değiştiren istekler aynı-origin + JSON ister (CSRF).
- Rezervasyon formu: sunucuda doğrulama, IP başına saatte 5 / telefon başına günde 3 istek sınırı, gizli bot tuzağı alanı.
- Güvenlik başlıkları (CSP, HSTS, X-Frame-Options vb.) `vercel.json` içinde; admin sayfası arama motorlarına kapalı.
- Panel kullanıcı metnini `textContent` ile yazar (XSS'e karşı).

## Notlar

- Rezervasyonlar Redis'te saklanır; panelden onaylama / iptal / silme yapılır.
- Bu sürüm müşteriye otomatik SMS/e-posta göndermez; panelde telefon numarasına dokunarak arayabilirsiniz.
