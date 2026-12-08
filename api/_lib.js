const crypto = require('crypto');
const { Redis } = require('@upstash/redis');

// ====== RESERVASYON AYARLARI ======
const CONFIG = {
  open: '12:00',       // ilk rezervasyon saati
  last: '22:00',       // son rezervasyon saati
  stepMinutes: 30,     // saat aralığı
  maxGuests: 20,       // en fazla kişi sayısı
  maxDaysAhead: 60,    // en fazla kaç gün sonrasına rezervasyon
  minLeadMinutes: 30,  // bugün için en az kaç dakika sonrası
  timezone: 'Europe/Istanbul'
};
// ==================================

const SESSION_TTL_SEC = 12 * 60 * 60; // admin oturumu: 12 saat

let _redis;
function redis() {
  if (_redis) return _redis;
  const url = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || process.env.KV_REST_API_TOKEN;
  if (!url || !token) throw new Error('Redis ortam değişkenleri eksik');
  _redis = new Redis({ url, token });
  return _redis;
}

function json(res, status, body) {
  res.status(status).setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.send(JSON.stringify(body));
}

function clientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return req.headers['x-real-ip'] || 'unknown';
}

// Sadece kendi sitemizden gelen istekleri kabul et (CSRF koruması)
function sameOrigin(req) {
  const origin = req.headers.origin;
  if (!origin) return false;
  try {
    return new URL(origin).host === req.headers.host;
  } catch (e) {
    return false;
  }
}

function isJson(req) {
  return String(req.headers['content-type'] || '').toLowerCase().startsWith('application/json');
}

async function rateLimit(key, limit, windowSec) {
  const r = redis();
  const n = await r.incr(key);
  if (n === 1) await r.expire(key, windowSec);
  return n <= limit;
}

// ---- Admin oturumu (imzalı, HttpOnly çerez) ----
function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) throw new Error('SESSION_SECRET en az 32 karakter olmalı');
  return s;
}

function sign(value) {
  return crypto.createHmac('sha256', secret()).update(value).digest('hex');
}

function safeEqual(a, b) {
  const ha = crypto.createHash('sha256').update(String(a)).digest();
  const hb = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(ha, hb);
}

function createSessionCookie() {
  const exp = Math.floor(Date.now() / 1000) + SESSION_TTL_SEC;
  const nonce = crypto.randomBytes(8).toString('hex');
  const payload = `${exp}.${nonce}`;
  const token = `${payload}.${sign(payload)}`;
  return `session=${token}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${SESSION_TTL_SEC}`;
}

function clearSessionCookie() {
  return 'session=; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=0';
}

function isAdmin(req) {
  const cookie = String(req.headers.cookie || '');
  const m = cookie.match(/(?:^|;\s*)session=([^;]+)/);
  if (!m) return false;
  const parts = m[1].split('.');
  if (parts.length !== 3) return false;
  const [exp, nonce, sig] = parts;
  const payload = `${exp}.${nonce}`;
  if (!safeEqual(sig, sign(payload))) return false;
  return Number(exp) > Math.floor(Date.now() / 1000);
}

// ---- Tarih / saat yardımcıları (İstanbul saati) ----
function istanbulNow() {
  const d = new Date();
  const date = d.toLocaleDateString('sv-SE', { timeZone: CONFIG.timezone }); // YYYY-MM-DD
  const time = d.toLocaleTimeString('sv-SE', { timeZone: CONFIG.timezone, hour: '2-digit', minute: '2-digit' });
  return { date, time };
}

function addDays(dateStr, n) {
  const d = new Date(dateStr + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function toMinutes(t) {
  const [h, m] = t.split(':').map(Number);
  return h * 60 + m;
}

function timeSlots() {
  const slots = [];
  for (let m = toMinutes(CONFIG.open); m <= toMinutes(CONFIG.last); m += CONFIG.stepMinutes) {
    slots.push(String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(m % 60).padStart(2, '0'));
  }
  return slots;
}

// ---- Masalar ve doluluk ----
// Masa etiketi: harf/rakam, boşluk, tire, alt çizgi (en fazla 12 karakter)
const TABLE_RE = /^[\p{L}\p{N}][\p{L}\p{N} _-]{0,11}$/u;
const MAX_TABLES = 200;
const OCC_TTL_SEC = 120 * 24 * 60 * 60;

async function getTables() {
  const t = await redis().get('cfg:tables');
  return Array.isArray(t) ? t : [];
}

// Onaylı rezervasyonların tuttuğu masalar: occ:<tarih>:<saat> adlı Redis kümesi
function occKey(date, time) {
  return `occ:${date}:${time}`;
}

// Tüm masalar doluysa o tarih-saat kapalıdır (masa tanımlı değilse hiç kapanmaz)
function slotFull(tables, occupied) {
  if (!tables.length) return false;
  const set = new Set(occupied || []);
  return tables.every((t) => set.has(t));
}

async function fullSlots(date) {
  const tables = await getTables();
  if (!tables.length) return [];
  const slots = timeSlots();
  const p = redis().pipeline();
  slots.forEach((s) => p.smembers(occKey(date, s)));
  const rows = await p.exec();
  return slots.filter((s, i) => slotFull(tables, rows[i]));
}

module.exports = {
  TABLE_RE, MAX_TABLES, OCC_TTL_SEC, getTables, occKey, slotFull, fullSlots,
  CONFIG, redis, json, clientIp, sameOrigin, isJson, rateLimit,
  safeEqual, createSessionCookie, clearSessionCookie, isAdmin,
  istanbulNow, addDays, toMinutes, timeSlots
};
