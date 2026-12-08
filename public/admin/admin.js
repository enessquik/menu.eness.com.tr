const $ = (id) => document.getElementById(id);
const loginForm = $("login");
const panel = $("panel");
const listEl = $("list");

let items = [];
let today = "";
let range = "all";
let tables = [];     // tanımlı masalar
let logo = "";       // QR logosu (data URL)
let menuUrl = "";    // QR'ın açacağı adres
let menuData = null; // düzenlenen menü
let menuDirty = false;

const STATUS_LABEL = { bekliyor: "Bekliyor", onaylandi: "Onaylandı", iptal: "İptal" };

function show(isLoggedIn) {
  loginForm.hidden = isLoggedIn;
  panel.hidden = !isLoggedIn;
}

async function api(method, body, url) {
  const opts = { method, headers: {} };
  if (body) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const r = await fetch(url || "/api/admin/reservations", opts);
  if (r.status === 401) {
    show(false);
    throw new Error("auth");
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Hata");
  return j;
}

async function load() {
  try {
    const [j, cfg] = await Promise.all([api("GET"), api("GET", null, "/api/admin/settings")]);
    items = j.items;
    today = j.today;
    tables = cfg.tables || [];
    logo = cfg.logo || "";
    menuUrl = cfg.menuUrl || "";
    show(true);
    render();
    renderTablesView(false);
    if (menuData === null) loadMenu().catch(() => {});
  } catch (e) {
    if (e.message !== "auth") alert(e.message);
  }
}

function fmtDate(d) {
  const [y, m, dd] = d.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, dd));
  return dt.toLocaleDateString("tr-TR", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
}

function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text != null) e.textContent = text;
  return e;
}

function render() {
  const q = $("search").value.trim().toLowerCase();
  const qDigits = q.replace(/\D/g, "");
  const st = $("statusFilter").value;

  let rows = items.filter((r) => {
    if (range === "today" && r.date !== today) return false;
    if (range === "upcoming" && r.date < today) return false;
    if (range === "past" && r.date >= today) return false;
    if (st && r.status !== st) return false;
    if (q) {
      const hit = r.name.toLowerCase().includes(q) || String(r.table || "").toLowerCase() === q || (qDigits && r.phone.replace(/\D/g, "").includes(qDigits));
      if (!hit) return false;
    }
    return true;
  });

  // Bugün/yaklaşan: en yakın üstte. Geçmiş: en yeni üstte.
  // Tümü: önce bugünden itibaren gelenler (en yakın üstte), ardından geçmişler (en yeni üstte).
  rows.sort((a, b) => {
    const ka = a.date + a.time;
    const kb = b.date + b.time;
    if (range === "today" || range === "upcoming") return ka.localeCompare(kb);
    if (range === "past") return kb.localeCompare(ka);
    const fa = a.date >= today;
    const fb = b.date >= today;
    if (fa !== fb) return fa ? -1 : 1;
    return fa ? ka.localeCompare(kb) : kb.localeCompare(ka);
  });

  $("count").textContent = rows.length + " rezervasyon" +
    (rows.length ? " · " + rows.filter((r) => r.status !== "iptal").reduce((s, r) => s + r.guests, 0) + " kişi (iptaller hariç)" : "");

  listEl.replaceChildren();
  if (!rows.length) {
    listEl.appendChild(el("div", "empty", "Rezervasyon yok"));
    return;
  }

  let lastDate = "";
  rows.forEach((r) => {
    if (r.date !== lastDate) {
      lastDate = r.date;
      listEl.appendChild(el("div", "day", fmtDate(r.date) + (r.date === today ? " (Bugün)" : "")));
    }
    const card = el("div", "card " + r.status);

    const head = el("div", "head");
    const left = el("div");
    left.appendChild(el("span", "time", r.time));
    left.appendChild(document.createTextNode("  "));
    left.appendChild(el("span", "who", r.name));
    head.appendChild(left);
    const badges = el("span");
    if (r.status === "onaylandi" && r.table) badges.appendChild(el("span", "badge masa", "Masa " + r.table));
    badges.appendChild(document.createTextNode(" "));
    badges.appendChild(el("span", "badge " + r.status, STATUS_LABEL[r.status] || r.status));
    head.appendChild(badges);
    card.appendChild(head);

    const meta = el("div", "meta");
    meta.appendChild(document.createTextNode(r.guests + " kişi · "));
    const tel = el("a", null, r.phone);
    tel.href = "tel:" + r.phone.replace(/[^\d+]/g, "");
    meta.appendChild(tel);
    card.appendChild(meta);

    if (r.note) card.appendChild(el("div", "note", r.note));

    const actions = el("div", "actions");
    const free = freeTables(r);
    if (r.status !== "onaylandi") {
      if (tables.length) {
        const sel = tableSelect(free, "");
        actions.appendChild(sel);
        actions.appendChild(actionBtn("Onayla", "dark small", async () => {
          if (!sel.value) { alert("Önce bir masa seçin."); return; }
          await setStatus(r.id, "onaylandi", sel.value);
        }));
      } else {
        actions.appendChild(actionBtn("Onayla", "dark small", () => setStatus(r.id, "onaylandi")));
      }
    } else if (tables.length) {
      const sel = tableSelect(free, r.table || "");
      actions.appendChild(sel);
      actions.appendChild(actionBtn("Masayı değiştir", "small", async () => {
        if (!sel.value || sel.value === r.table) return;
        await setStatus(r.id, "onaylandi", sel.value);
      }));
    }
    if (r.status !== "iptal") actions.appendChild(actionBtn("İptal", "small", () => setStatus(r.id, "iptal")));
    if (r.status !== "bekliyor") actions.appendChild(actionBtn("Beklemeye al", "small", () => setStatus(r.id, "bekliyor")));
    actions.appendChild(actionBtn("Sil", "small danger", () => remove(r.id, r.name)));
    card.appendChild(actions);

    listEl.appendChild(card);
  });
}

function actionBtn(text, cls, fn) {
  const b = el("button", cls, text);
  b.type = "button";
  b.addEventListener("click", async () => {
    b.disabled = true;
    try { await fn(); } finally { b.disabled = false; }
  });
  return b;
}

// Aynı tarih/saatte başka onaylı rezervasyonların tuttuğu masalar hariç boş masalar
function freeTables(r) {
  const taken = new Set(
    items
      .filter((x) => x.id !== r.id && x.status === "onaylandi" && x.date === r.date && x.time === r.time && x.table)
      .map((x) => x.table)
  );
  return tables.filter((t) => !taken.has(t) || t === r.table);
}

function tableSelect(list, current) {
  const sel = el("select");
  sel.appendChild(new Option(list.length ? "Masa seç" : "Boş masa yok", ""));
  list.forEach((t) => sel.appendChild(new Option("Masa " + t, t)));
  sel.value = current;
  return sel;
}

async function setStatus(id, status, table) {
  try {
    const body = { id, status };
    if (table !== undefined) body.table = table;
    const j = await api("PATCH", body);
    const it = items.find((x) => x.id === id);
    if (it) {
      it.status = status;
      it.table = j.table || "";
    }
    render();
  } catch (e) {
    if (e.message !== "auth") {
      alert(e.message);
      load(); // başka bir işlem masayı almış olabilir, listeyi tazele
    }
  }
}

async function remove(id, name) {
  if (!confirm(name + " adlı rezervasyon kalıcı olarak silinsin mi?")) return;
  try {
    await api("DELETE", { id });
    items = items.filter((x) => x.id !== id);
    render();
  } catch (e) {
    if (e.message !== "auth") alert(e.message);
  }
}

// ---- Sekmeler ----
document.getElementById("views").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  document.querySelectorAll("#views button").forEach((x) => x.classList.toggle("active", x === b));
  $("viewRes").hidden = b.dataset.view !== "res";
  $("viewMenu").hidden = b.dataset.view !== "menu";
  $("viewTables").hidden = b.dataset.view !== "tables";
});

// ---- Menü düzenleme ----
async function loadMenu() {
  const j = await api("GET", null, "/api/admin/menu");
  let m = j.menu;
  if (!Array.isArray(m)) {
    // Panelden hiç kaydedilmemişse varsayılan menüden başla
    const r = await fetch("/menu-default.json");
    m = r.ok ? await r.json() : [];
  }
  menuData = m.map((k) => ({
    kategori: k.kategori,
    urunler: (k.urunler || []).map((u) => ({ ad: u.ad, aciklama: u.aciklama || "", fiyat: String(u.fiyat) }))
  }));
  setMenuDirty(false);
  renderMenuEditor();
}

function setMenuDirty(v) {
  menuDirty = v;
  $("menuState").textContent = v ? "Kaydedilmemiş değişiklikler var" : "";
}

function move(arr, i, d) {
  const k = i + d;
  if (k < 0 || k >= arr.length) return;
  [arr[i], arr[k]] = [arr[k], arr[i]];
}

function menuBtn(text, cls, fn) {
  const b = el("button", cls || "small", text);
  b.type = "button";
  b.addEventListener("click", fn);
  return b;
}

function menuInput(value, ph, max, onInput, extra) {
  const i = el("input", extra || null);
  i.type = "text";
  i.value = value;
  i.placeholder = ph;
  i.maxLength = max;
  i.autocomplete = "off";
  i.addEventListener("input", () => { onInput(i.value); setMenuDirty(true); $("menuMsg").textContent = ""; });
  return i;
}

function renderMenuEditor() {
  const box = $("menuEditor");
  box.replaceChildren();
  if (!menuData || !menuData.length) {
    box.appendChild(el("div", "empty", "Henüz kategori yok. \"+ Kategori ekle\" ile başlayın."));
    return;
  }
  const redraw = () => { setMenuDirty(true); renderMenuEditor(); };

  menuData.forEach((k, ci) => {
    const cat = el("div", "mcat");
    const head = el("div", "chead");
    head.appendChild(menuInput(k.kategori, "Kategori adı", 60, (v) => { k.kategori = v; }));
    head.appendChild(menuBtn("↑", "small", () => { move(menuData, ci, -1); redraw(); }));
    head.appendChild(menuBtn("↓", "small", () => { move(menuData, ci, 1); redraw(); }));
    head.appendChild(menuBtn("Kategoriyi sil", "small danger", () => {
      if (k.urunler.length && !confirm('"' + (k.kategori || "Kategori") + '" ve içindeki ' + k.urunler.length + " ürün silinsin mi?")) return;
      menuData.splice(ci, 1);
      redraw();
    }));
    cat.appendChild(head);

    k.urunler.forEach((u, ui) => {
      const row = el("div", "mitem");
      row.appendChild(menuInput(u.ad, "Ürün adı", 80, (v) => { u.ad = v; }));
      const price = menuInput(u.fiyat, "Fiyat", 12, (v) => { u.fiyat = v; });
      price.inputMode = "decimal";
      row.appendChild(price);
      row.appendChild(menuInput(u.aciklama, "Açıklama (isteğe bağlı)", 200, (v) => { u.aciklama = v; }, "mdesc"));
      const act = el("div", "mact");
      act.appendChild(menuBtn("↑", "small", () => { move(k.urunler, ui, -1); redraw(); }));
      act.appendChild(menuBtn("↓", "small", () => { move(k.urunler, ui, 1); redraw(); }));
      act.appendChild(menuBtn("Sil", "small danger", () => { k.urunler.splice(ui, 1); redraw(); }));
      row.appendChild(act);
      cat.appendChild(row);
    });

    const add = menuBtn("+ Ürün ekle", "small addItem", () => {
      k.urunler.push({ ad: "", aciklama: "", fiyat: "" });
      redraw();
    });
    cat.appendChild(add);
    box.appendChild(cat);
  });
}

$("menuAddCat").addEventListener("click", () => {
  if (menuData === null) return;
  menuData.push({ kategori: "", urunler: [] });
  setMenuDirty(true);
  renderMenuEditor();
  const inputs = document.querySelectorAll("#menuEditor .chead input");
  if (inputs.length) inputs[inputs.length - 1].focus();
});

$("menuSave").addEventListener("click", async () => {
  const msg = $("menuMsg");
  msg.style.color = "#a11";
  msg.textContent = "";
  if (menuData === null) return;

  const out = [];
  for (const k of menuData) {
    const kategori = k.kategori.trim();
    if (!kategori) { msg.textContent = "Adı boş bir kategori var."; return; }
    const urunler = [];
    for (const u of k.urunler) {
      const ad = u.ad.trim();
      if (!ad) { msg.textContent = '"' + kategori + '" kategorisinde adı boş bir ürün var.'; return; }
      const raw = String(u.fiyat).trim().replace(",", ".");
      const fiyat = Number(raw);
      if (raw === "" || !Number.isFinite(fiyat) || fiyat < 0) { msg.textContent = '"' + ad + '" için geçerli bir fiyat girin.'; return; }
      urunler.push({ ad, aciklama: u.aciklama.trim(), fiyat });
    }
    out.push({ kategori, urunler });
  }

  $("menuSave").disabled = true;
  try {
    await api("PUT", { menu: out }, "/api/admin/menu");
    setMenuDirty(false);
    msg.style.color = "#1f5f1f";
    msg.textContent = "Kaydedildi. Müşteri menüsü güncellendi.";
  } catch (e) {
    if (e.message !== "auth") msg.textContent = e.message;
  } finally {
    $("menuSave").disabled = false;
  }
});

window.addEventListener("beforeunload", (e) => {
  if (menuDirty) { e.preventDefault(); e.returnValue = ""; }
});

// ---- Masalar ve QR ----
function parseTables(text) {
  return text.split(/[,\n;]+/).map((x) => x.trim()).filter(Boolean);
}

function updateTotal() {
  const n = parseTables($("tablesInput").value).length;
  $("tablesTotal").textContent = n ? "Toplam: " + n + " masa" : "";
}

function baseMenuUrl() {
  return ($("menuUrl").value.trim() || location.origin + "/");
}

function qrDataUrl(text) {
  const qr = qrcode(0, "M");
  qr.addData(text, "Byte");
  qr.make();
  const svg = qr.createSvgTag({ cellSize: 8, margin: 32, scalable: true }); // beyaz zemin + sessiz bölge
  return "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
}

function renderQr() {
  const box = $("qrSheet");
  box.replaceChildren();
  const list = parseTables($("tablesInput").value);
  $("printAll").disabled = !list.length;
  if (!list.length) {
    box.appendChild(el("div", "empty", "Masa tanımlayınca QR kartları burada görünür"));
    return;
  }
  let base;
  try { base = new URL(baseMenuUrl()); } catch (e) { box.appendChild(el("div", "empty", "Menü adresi geçersiz")); return; }
  list.forEach((t) => {
    const u = new URL(base.toString());
    u.searchParams.set("masa", t);
    const card = el("div", "qrcard");
    if (logo) {
      const l = el("img", "qlogo");
      l.src = logo;
      l.alt = "";
      card.appendChild(l);
    }
    const q = el("img", "qr");
    q.src = qrDataUrl(u.toString());
    q.alt = "Masa " + t + " QR menü";
    card.appendChild(q);
    card.appendChild(el("div", "qlabel", "Masa " + t));
    card.appendChild(el("div", "qhint", "Menü için okutun"));
    box.appendChild(card);
  });
}

function renderTablesView(fillInputs) {
  if (fillInputs !== false || !$("tablesInput").value) {
    $("tablesInput").value = tables.join(", ");
    $("menuUrl").value = menuUrl;
  }
  $("logoPrev").hidden = !logo;
  if (logo) $("logoPrev").src = logo;
  $("logoDel").hidden = !logo;
  updateTotal();
  renderQr();
}

$("tablesInput").addEventListener("input", () => { updateTotal(); renderQr(); });
$("menuUrl").addEventListener("input", renderQr);

$("genTables").addEventListener("click", () => {
  const n = Math.floor(Number($("tableCount").value));
  if (!(n >= 1 && n <= 200)) { $("tablesMsg").textContent = "1 ile 200 arasında bir sayı girin."; return; }
  $("tablesInput").value = Array.from({ length: n }, (_, i) => i + 1).join(", ");
  $("tablesMsg").textContent = "";
  updateTotal();
  renderQr();
});

$("saveTables").addEventListener("click", async () => {
  const msg = $("tablesMsg");
  msg.textContent = "";
  msg.style.color = "";
  $("saveTables").disabled = true;
  try {
    const list = parseTables($("tablesInput").value);
    await api("PUT", { tables: list, menuUrl: $("menuUrl").value.trim() }, "/api/admin/settings");
    tables = list;
    menuUrl = $("menuUrl").value.trim();
    msg.textContent = "Kaydedildi (" + list.length + " masa).";
    render();
  } catch (e) {
    if (e.message !== "auth") { msg.style.color = "#a11"; msg.textContent = e.message; }
  } finally {
    $("saveTables").disabled = false;
  }
});

// Logoyu küçültüp (en fazla 800 px) veri URL'si olarak hazırlar
function fileToLogo(file) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error("Yalnızca PNG, JPEG veya WebP yükleyin."));
    const fr = new FileReader();
    fr.onerror = () => reject(new Error("Dosya okunamadı."));
    fr.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Görsel açılamadı."));
      img.onload = () => {
        const k = Math.min(1, 800 / Math.max(img.width, img.height));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.width * k));
        c.height = Math.max(1, Math.round(img.height * k));
        c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
        let d = c.toDataURL("image/png");
        if (d.length > 400000) {
          // Çok büyükse beyaz zemin üstüne JPEG yap
          const c2 = document.createElement("canvas");
          c2.width = c.width; c2.height = c.height;
          const x = c2.getContext("2d");
          x.fillStyle = "#fff"; x.fillRect(0, 0, c2.width, c2.height);
          x.drawImage(c, 0, 0);
          d = c2.toDataURL("image/jpeg", 0.88);
        }
        if (d.length > 440000) return reject(new Error("Logo çok büyük, daha küçük bir dosya deneyin."));
        resolve(d);
      };
      img.src = fr.result;
    };
    fr.readAsDataURL(file);
  });
}

$("logoFile").addEventListener("change", async () => {
  const f = $("logoFile").files[0];
  const msg = $("logoMsg");
  msg.style.color = "";
  msg.textContent = "";
  if (!f) return;
  try {
    const d = await fileToLogo(f);
    await api("PUT", { logo: d }, "/api/admin/settings");
    logo = d;
    msg.textContent = "Logo kaydedildi.";
    renderTablesView(false);
  } catch (e) {
    if (e.message !== "auth") { msg.style.color = "#a11"; msg.textContent = e.message; }
  } finally {
    $("logoFile").value = "";
  }
});

$("logoDel").addEventListener("click", async () => {
  try {
    await api("PUT", { logo: null }, "/api/admin/settings");
    logo = "";
    $("logoMsg").textContent = "Logo kaldırıldı.";
    renderTablesView(false);
  } catch (e) {
    if (e.message !== "auth") alert(e.message);
  }
});

$("printAll").addEventListener("click", () => window.print());

// Giriş
loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  $("loginErr").textContent = "";
  $("loginBtn").disabled = true;
  try {
    const r = await fetch("/api/admin/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password: $("password").value })
    });
    const j = await r.json().catch(() => ({}));
    if (r.ok) {
      $("password").value = "";
      await load();
    } else {
      $("loginErr").textContent = j.error || "Giriş başarısız";
    }
  } catch (err) {
    $("loginErr").textContent = "Bağlantı hatası";
  } finally {
    $("loginBtn").disabled = false;
  }
});

$("logout").addEventListener("click", async () => {
  try {
    await fetch("/api/admin/logout", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
  } finally {
    items = [];
    show(false);
  }
});

$("refresh").addEventListener("click", load);
$("search").addEventListener("input", render);
$("statusFilter").addEventListener("change", render);
$("rangeChips").addEventListener("click", (e) => {
  const b = e.target.closest("button");
  if (!b) return;
  range = b.dataset.range;
  document.querySelectorAll("#rangeChips button").forEach((x) => x.classList.toggle("active", x === b));
  render();
});

// Her dakika otomatik yenile (panel açıkken)
setInterval(() => {
  const busy = document.activeElement && ["SELECT", "INPUT", "TEXTAREA"].includes(document.activeElement.tagName);
  if (!panel.hidden && !document.hidden && !busy) load();
}, 60000);

load();
