// ====== İŞLETME BİLGİLERİ – BURAYI DOLDURUN ======
const BILGI = {
  ad: "KÖZZdeyiz Ocakbaşı İzmit",
  adres: "Sabancı Kültür Merkezi Yanı, Ömerağa, Oramiral Salim Dervişoğlu Cd. No:6, 41200 İzmit/Kocaeli",     // örn: "Yahya Kaptan Mah. ... Sok. No:1, İzmit / Kocaeli"
  telefon: "(0262) 322 79 70",   // örn: "0262 000 00 00" (boşsa gösterilmez)
  saatler: "Her gün 12:00 - 00:00",   // örn: "Her gün 12:00 – 23:00" (boşsa gösterilmez)
  lat: 40.760711,
  lon: 29.9299
};

// Menü içeriği yönetim panelinden (Menü sekmesi) düzenlenir.
// Panelden hiç kaydedilmediyse public/menu-default.json gösterilir.
const paraBirimi = "₺";
// ========================================

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

// ---- Menü ----
const menuBox = document.getElementById("menu");
const tabs = document.getElementById("tabs");
let sections = [];
let links = [];

function fmtPrice(n) {
  return Number(n).toLocaleString("tr-TR", { maximumFractionDigits: 2 }) + " " + paraBirimi;
}

function renderMenu(data) {
  menuBox.replaceChildren();
  data.forEach((k, i) => {
    if (!k.urunler || !k.urunler.length) return; // ürünü olmayan kategori gösterilmez
    const s = el("section");
    s.id = "k" + i;
    s.dataset.title = k.kategori;
    s.appendChild(el("h2", null, k.kategori));
    k.urunler.forEach((u) => {
      const d = el("div", "item");
      const sol = el("div");
      sol.appendChild(el("div", "name", u.ad));
      if (u.aciklama) sol.appendChild(el("div", "desc", u.aciklama));
      d.appendChild(sol);
      d.appendChild(el("div", "price", fmtPrice(u.fiyat)));
      s.appendChild(d);
    });
    menuBox.appendChild(s);
  });
  buildTabs();
}

function loadJson(url) {
  return fetch(url).then((r) => (r.ok ? r.json() : null)).catch(() => null);
}

menuBox.appendChild(el("p", null, "Menü yükleniyor…"));
(async () => {
  const saved = await loadJson("/api/menu");
  let data = saved && saved.menu;
  if (!Array.isArray(data) || !data.length) data = await loadJson("/menu-default.json");
  renderMenu(Array.isArray(data) ? data : []);
})();

// ---- Hızlı butonlar ----
const quick = document.getElementById("quick");
if (BILGI.telefon) {
  const a = el("a", null, "Ara");
  a.href = "tel:" + BILGI.telefon.replace(/[^\d+]/g, "");
  quick.appendChild(a);
}
const rez = el("a", "primary", "Rezervasyon");
rez.href = "#rezervasyon";
quick.appendChild(rez);
const yol = el("a", null, "Yol Tarifi");
yol.href = "https://www.google.com/maps/dir/?api=1&destination=" + BILGI.lat + "," + BILGI.lon;
yol.target = "_blank";
yol.rel = "noopener noreferrer";
quick.appendChild(yol);

// ---- Konum / iletişim ----
const info = document.getElementById("info");
function infoLine(label, value, href) {
  const p = el("p");
  p.appendChild(el("strong", null, label + ": "));
  if (href) {
    const a = el("a", null, value);
    a.href = href;
    p.appendChild(a);
  } else {
    p.appendChild(document.createTextNode(value));
  }
  info.appendChild(p);
}
infoLine("İşletme", BILGI.ad);
if (BILGI.adres) infoLine("Adres", BILGI.adres);
if (BILGI.telefon) infoLine("Telefon", BILGI.telefon, "tel:" + BILGI.telefon.replace(/[^\d+]/g, ""));
if (BILGI.saatler) infoLine("Çalışma saatleri", BILGI.saatler);

// OpenStreetMap haritası
const d = 0.004;
const bbox = [BILGI.lon - d * 1.6, BILGI.lat - d, BILGI.lon + d * 1.6, BILGI.lat + d].join(",");
document.getElementById("map").src =
  "https://www.openstreetmap.org/export/embed.html?bbox=" + encodeURIComponent(bbox) +
  "&layer=mapnik&marker=" + BILGI.lat + "%2C" + BILGI.lon;
document.getElementById("mapLink").href =
  "https://www.openstreetmap.org/?mlat=" + BILGI.lat + "&mlon=" + BILGI.lon + "#map=17/" + BILGI.lat + "/" + BILGI.lon;

// ---- Sekmeler ----
function buildTabs() {
  tabs.replaceChildren();
  sections = [...document.querySelectorAll("main section[data-title]")];
  sections.forEach((s) => {
    const a = el("a", null, s.dataset.title);
    a.href = "#" + s.id;
    a.dataset.target = s.id;
    tabs.appendChild(a);
  });
  links = [...tabs.querySelectorAll("a")];
  setActive();
}
function setActive() {
  if (!sections.length) return;
  let current = sections[0];
  sections.forEach((s) => {
    if (s.getBoundingClientRect().top <= 90) current = s;
  });
  if (window.innerHeight + window.scrollY >= document.body.scrollHeight - 4) {
    current = sections[sections.length - 1];
  }
  links.forEach((l) => {
    const on = l.dataset.target === current.id;
    l.classList.toggle("active", on);
    if (on) {
      const x = l.offsetLeft - tabs.clientWidth / 2 + l.clientWidth / 2;
      tabs.scrollTo({ left: x });
    }
  });
}
window.addEventListener("scroll", setActive, { passive: true });

// ---- Rezervasyon formu ----
const form = document.getElementById("resForm");
const msg = document.getElementById("msg");
const btn = document.getElementById("submitBtn");
const dateEl = document.getElementById("date");
const timeEl = document.getElementById("time");
const guestsEl = document.getElementById("guests");

function showMsg(type, text) {
  msg.className = "msg " + type;
  msg.textContent = text;
}

function loadConfig(date) {
  return fetch("/api/reservation" + (date ? "?date=" + encodeURIComponent(date) : "")).then((r) => r.json());
}

// Saat listesini doldurur; tüm masaları dolu olan saatler seçilemez
function fillTimes(c) {
  const prev = timeEl.value;
  const full = c.full || [];
  timeEl.replaceChildren(new Option("Saat seçin", ""));
  c.slots.forEach((t) => {
    const o = new Option(full.includes(t) ? t + " (dolu)" : t, t);
    o.disabled = full.includes(t);
    timeEl.appendChild(o);
  });
  if (prev && c.slots.includes(prev) && !full.includes(prev)) timeEl.value = prev;
}

function refreshSlots() {
  if (!dateEl.value) return Promise.resolve();
  return loadConfig(dateEl.value).then(fillTimes).catch(() => {});
}

loadConfig()
  .then((c) => {
    dateEl.min = c.minDate;
    dateEl.max = c.maxDate;
    dateEl.value = c.minDate;
    fillTimes(c);
    for (let i = 1; i <= c.maxGuests; i++) {
      guestsEl.appendChild(new Option(i + " kişi", String(i)));
    }
    guestsEl.value = "2";
  })
  .catch(() => showMsg("err", "Rezervasyon formu şu an yüklenemedi."));

dateEl.addEventListener("change", refreshSlots);

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  msg.className = "msg";
  const data = {
    name: form.name.value,
    phone: form.phone.value,
    date: form.date.value,
    time: form.time.value,
    guests: Number(form.guests.value),
    note: form.note.value,
    website: form.website.value
  };
  if (!data.name.trim() || !data.phone.trim() || !data.date || !data.time) {
    showMsg("err", "Lütfen tüm zorunlu alanları doldurun.");
    return;
  }
  btn.disabled = true;
  try {
    const r = await fetch("/api/reservation", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(data)
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok && j.ok) {
      showMsg("ok", "Rezervasyon talebiniz alındı. Teşekkürler!");
      form.reset();
      dateEl.value = dateEl.min;
      guestsEl.value = "2";
      refreshSlots();
    } else {
      showMsg("err", j.error || "Bir hata oluştu. Lütfen tekrar deneyin.");
      if (r.status === 409) refreshSlots();
    }
  } catch (err) {
    showMsg("err", "Bağlantı hatası. Lütfen tekrar deneyin.");
  } finally {
    btn.disabled = false;
  }
});
