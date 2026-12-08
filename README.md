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

## Menüyü panelden düzenleme

`/admin` → **Menü** sekmesi: kategori ve ürün ekleyin/silin, ad, açıklama ve fiyatları değiştirin, ok düğmeleriyle sırayı ayarlayın; **Kaydet**'e basınca müşteri menüsü hemen güncellenir. Menü Redis'te saklanır. Panelden hiç kaydedilmediyse `public/menu-default.json` içindeki başlangıç menüsü gösterilir (panel de bu menüden başlar). Ürünü olmayan kategori müşteri menüsünde görünmez.

Yönetim paneli açıldığında **Tümü** filtresi seçilir: önce bugünden itibaren gelen rezervasyonlar (en yakın üstte), ardından geçmişler listelenir.

## Masalar, rezervasyon doluluğu ve QR kodlar

`/admin` → **Masalar ve QR** sekmesi:

- **Masalar:** Masa numaralarını yazın (`1, 2, 3, A1, Bahçe 1`) ya da toplam sayıyı girip "oluştur"a basın. **Kaydet** ile saklanır.
- **Onaylama:** Masa tanımlıysa bir rezervasyonu onaylarken masa seçmek zorunludur; kartta "Masa 5" görünür, onaylı rezervasyonun masası sonradan değiştirilebilir. İptal, beklemeye alma veya silme masayı serbest bırakır.
- **Doluluk kuralı:** Aynı tarih ve saatte bir masa yalnızca bir onaylı rezervasyona verilebilir. O tarih/saatte **tüm masalar** onaylı rezervasyonlarla dolunca saat, müşteri formunda "dolu" görünür ve sunucu da yeni talebi reddeder (409). Masa tanımlanmamışsa eski davranış sürer (hiçbir saat kapanmaz).
- **QR logosu:** PNG/JPEG/WebP yükleyin (otomatik küçültülür, Redis'te saklanır). QR kartlarında logo üstte, QR altta, beyaz zeminlidir.
- **QR çıktısı:** "Tüm masaları yazdır" A4'e 8 kart yerleştirir (tarayıcı yazdırma penceresinden PDF de alınabilir). QR'lar `menü adresi/?masa=<numara>` açar; adresi aynı sekmeden değiştirebilirsiniz (boşsa mevcut site adresi).
- `public/admin/qrcode.js`, MIT lisanslı `qrcode-generator` kütüphanesidir (CSP gereği dışarıdan yüklenmez).

## Güvenlik özeti

- Şifre kodda yok, ortam değişkeninde; karşılaştırma sabit zamanlı.
- Girişte deneme sınırı (IP başına 15 dk'da 5 deneme).
- Oturum: imzalı (HMAC), `HttpOnly` + `Secure` + `SameSite=Strict` çerez, 12 saat.
- Admin API'si her istekte oturumu doğrular; değiştiren istekler aynı-origin + JSON ister (CSRF).
- Rezervasyon formu: sunucuda doğrulama, IP başına saatte 5 / telefon başına günde 3 istek sınırı, gizli bot tuzağı alanı.
- Güvenlik başlıkları (CSP, HSTS, X-Frame-Options vb.) `vercel.json` içinde; admin sayfası arama motorlarına kapalı.
- Panel kullanıcı metnini `textContent` ile yazar (XSS'e karşı).

## Notlar

- Rezervasyonlar, masa listesi ve logo Redis'te saklanır; panelden onaylama / iptal / silme yapılır.
- Bu sürüm müşteriye otomatik SMS/e-posta göndermez; panelde telefon numarasına dokunarak arayabilirsiniz.
