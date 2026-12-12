// دوال مساعدة صغيرة يستخدمها الخادم كله

function pad(n) {
  return n < 10 ? '0' + n : String(n);
}

// الوقت المحلي بصيغة 2026-12-12 23:30:00
function now() {
  const d = new Date();
  const date = d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  const time = pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
  return date + ' ' + time;
}

function today() {
  return now().slice(0, 10);
}

// تاريخ بعد عدد أيام من تاريخ نصي
function addDays(dateText, days) {
  const parts = dateText.split('-');
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  d.setDate(d.getDate() + days);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function daysBetween(fromDate, toDate) {
  const a = new Date(fromDate + 'T00:00:00');
  const b = new Date(toDate + 'T00:00:00');
  return Math.round((b - a) / 86400000);
}

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

function toNumber(value, fallback) {
  const n = Number(value);
  if (isFinite(n)) return n;
  return fallback;
}

function toInt(value, fallback) {
  const n = parseInt(value, 10);
  if (isFinite(n)) return n;
  return fallback;
}

function text(value) {
  if (value === undefined || value === null) return '';
  return String(value).trim();
}

// خطأ بسيط يحمل رمز الحالة والرسالة العربية
class AppError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status || 400;
  }
}

function fail(message, status) {
  throw new AppError(message, status);
}

// يتحقق أن الحقل موجود وليس فارغًا
function required(value, fieldName) {
  const v = text(value);
  if (v === '') fail('الحقل مطلوب: ' + fieldName, 400);
  return v;
}

// رقم فاتورة تسلسلي: PREFIX-000123
function nextNumber(db, table, column, prefix) {
  const row = db.prepare('SELECT COUNT(*) AS c FROM ' + table).get();
  let n = Number(row.c) + 1;
  let candidate = prefix + '-' + String(n).padStart(6, '0');
  let guard = 0;
  while (guard < 5000) {
    const found = db.prepare('SELECT 1 FROM ' + table + ' WHERE ' + column + ' = ?').get(candidate);
    if (!found) return candidate;
    n = n + 1;
    candidate = prefix + '-' + String(n).padStart(6, '0');
    guard = guard + 1;
  }
  return prefix + '-' + Date.now();
}

// رقم تحقق EAN-13
function ean13CheckDigit(code12) {
  let sum = 0;
  for (let i = 0; i < 12; i++) {
    const digit = Number(code12[i]);
    if (i % 2 === 0) {
      sum = sum + digit;
    } else {
      sum = sum + digit * 3;
    }
  }
  const rest = sum % 10;
  return rest === 0 ? 0 : 10 - rest;
}

// باركود داخلي يبدأ بـ 200 ثم 11 رقمًا من رقم الصنف
function makeBarcode(productId) {
  const body = '200' + String(productId).padStart(9, '0');
  return body + String(ean13CheckDigit(body));
}

module.exports = {
  now,
  today,
  addDays,
  daysBetween,
  round2,
  toNumber,
  toInt,
  text,
  AppError,
  fail,
  required,
  nextNumber,
  ean13CheckDigit,
  makeBarcode
};
