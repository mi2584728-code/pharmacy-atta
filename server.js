// نقطة تشغيل نظام صيدلية عطا
process.env.TZ = process.env.TZ || 'Africa/Cairo';

const express = require('express');
const path = require('path');
const { openDatabase, isEmpty, DB_PATH } = require('./src/db');
const { seedDatabase } = require('./src/seed');
const { now, AppError } = require('./src/util');

const app = express();
app.set('etag', false);
app.disable('x-powered-by');
const db = openDatabase();

global.bootTime = now();

// لو الاستضافة مسحت القرص، القاعدة ترجع فاضية فنزرعها من جديد
if (isEmpty(db)) {
  const summary = seedDatabase(db);
  console.log('تم بذر البيانات التجريبية:', JSON.stringify(summary));
}

app.use(express.json({ limit: '1mb' }));

app.use('/api', function (req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  next();
});

app.use(function (req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'geolocation=(), microphone=(), camera=()');
  next();
});

app.use(function (req, res, next) {
  const startedAt = Date.now();
  res.on('finish', function () {
    if (req.originalUrl.indexOf('/api/') === 0) {
      console.log(req.method + ' ' + req.originalUrl + ' ' + res.statusCode + ' ' + (Date.now() - startedAt) + 'ms');
    }
  });
  next();
});

app.get('/api/health', function (req, res) {
  const check = db.prepare('SELECT 1 AS ok').get();
  res.json({
    status: 'ok',
    database: check.ok === 1 ? 'connected' : 'error',
    boot_time: global.bootTime,
    server_time: now()
  });
});

app.use(require('./src/routes/auth')(db));
app.use(require('./src/routes/products')(db));
app.use(require('./src/routes/inventory')(db));
app.use(require('./src/routes/suppliers')(db));
app.use(require('./src/routes/purchases')(db));
app.use(require('./src/routes/sales')(db));
app.use(require('./src/routes/returns')(db));
app.use(require('./src/routes/customers')(db));
app.use(require('./src/routes/reports')(db));
app.use(require('./src/routes/admin')(db));
app.use(require('./src/routes/extras')(db, app));
app.use(require('./src/routes/phase2')(db));

app.use('/api', function (req, res) {
  res.status(404).json({ error: 'المسار غير موجود' });
});

const publicDir = path.join(__dirname, 'public');
app.use(express.static(publicDir));

app.get('*', function (req, res) {
  res.sendFile(path.join(publicDir, 'index.html'));
});

app.use(function (error, req, res, next) {
  if (error.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'صيغة الطلب غير صحيحة' });
    return;
  }
  if (error instanceof AppError || error.status) {
    res.status(error.status || 400).json({ error: error.message });
    return;
  }
  console.error('خطأ غير متوقع:', error);
  res.status(500).json({ error: 'حدث خطأ غير متوقع، حاول مرة أخرى' });
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, function () {
  console.log('صيدلية عطا تعمل على المنفذ ' + PORT);
  console.log('قاعدة البيانات: ' + DB_PATH);
});

module.exports = app;
