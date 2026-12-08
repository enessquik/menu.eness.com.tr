const $ = (id) => document.getElementById(id);
const loginForm = $("login");
const panel = $("panel");
const listEl = $("list");

let items = [];
let today = "";
let range = "today";

const STATUS_LABEL = { bekliyor: "Bekliyor", onaylandi: "Onaylandı", iptal: "İptal" };

function show(isLoggedIn) {
  loginForm.hidden = isLoggedIn;
  panel.hidden = !isLoggedIn;
}

async function api(method, body) {
  const opts = { method, headers: {} };
  if (body) {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(body);
  }
  const r = await fetch("/api/admin/reservations", opts);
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
    const j = await api("GET");
    items = j.items;
    today = j.today;
    show(true);
    render();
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
      const hit = r.name.toLowerCase().includes(q) || (qDigits && r.phone.replace(/\D/g, "").includes(qDigits));
      if (!hit) return false;
    }
    return true;
  });

  // Bugün/yaklaşan: en yakın üstte. Geçmiş/tümü: en yeni üstte.
  const asc = range === "today" || range === "upcoming";
  rows.sort((a, b) => {
    const ka = a.date + a.time;
    const kb = b.date + b.time;
    return asc ? ka.localeCompare(kb) : kb.localeCompare(ka);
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
    head.appendChild(el("span", "badge " + r.status, STATUS_LABEL[r.status] || r.status));
    card.appendChild(head);

    const meta = el("div", "meta");
    meta.appendChild(document.createTextNode(r.guests + " kişi · "));
    const tel = el("a", null, r.phone);
    tel.href = "tel:" + r.phone.replace(/[^\d+]/g, "");
    meta.appendChild(tel);
    card.appendChild(meta);

    if (r.note) card.appendChild(el("div", "note", r.note));

    const actions = el("div", "actions");
    if (r.status !== "onaylandi") actions.appendChild(actionBtn("Onayla", "dark small", () => setStatus(r.id, "onaylandi")));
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

async function setStatus(id, status) {
  try {
    await api("PATCH", { id, status });
    const it = items.find((x) => x.id === id);
    if (it) it.status = status;
    render();
  } catch (e) {
    if (e.message !== "auth") alert(e.message);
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
setInterval(() => { if (!panel.hidden && !document.hidden) load(); }, 60000);

load();
