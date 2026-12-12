// المرحلة الثانية: التقفيل اليومي، العروض، سجل الأسعار، قائمة الأسعار،
// الإشعارات الداخلية، تقارير الساعات والأيام
const express = require('express');
const { now, today, addDays, round2, toInt, text, required, fail } = require('../util');
const { requirePerm, requireAuth } = require('../auth');
const { audit } = require('../audit');

function dayTotals(db, date) {
  const sales = db
    .prepare(
      "SELECT COALESCE(SUM(total), 0) AS total, COUNT(*) AS invoices, " +
        "COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN total ELSE 0 END), 0) AS cash, " +
        "COALESCE(SUM(CASE WHEN payment_method = 'card' THEN total ELSE 0 END), 0) AS card, " +
        "COALESCE(SUM(CASE WHEN payment_method = 'wallet' THEN total ELSE 0 END), 0) AS wallet, " +
        "COALESCE(SUM(CASE WHEN payment_method = 'credit' THEN total ELSE 0 END), 0) AS credit " +
        "FROM sales WHERE status = 'completed' AND created_at >= ? AND created_at <= ?"
    )
    .get(date + ' 00:00:00', date + ' 23:59:59');
  const returnsRow = db.prepare('SELECT COALESCE(SUM(total), 0) AS total FROM returns WHERE created_at >= ? AND created_at <= ?').get(date + ' 00:00:00', date + ' 23:59:59');
  const expensesRow = db.prepare('SELECT COALESCE(SUM(amount), 0) AS total FROM expenses WHERE created_at >= ? AND created_at <= ?').get(date + ' 00:00:00', date + ' 23:59:59');
  const expected = round2(Number(sales.cash) - Number(returnsRow.total) - Number(expensesRow.total));
  return {
    date: date,
    total_sales: round2(Number(sales.total)),
    invoices: Number(sales.invoices),
    cash_total: round2(Number(sales.cash)),
    card_total: round2(Number(sales.card)),
    wallet_total: round2(Number(sales.wallet)),
    credit_total: round2(Number(sales.credit)),
    total_returns: round2(Number(returnsRow.total)),
    expenses_total: round2(Number(expensesRow.total)),
    expected_cash: expected
  };
}

module.exports = function phaseTwoRoutes(db) {
  const router = express.Router();

  // ---------- التقفيل اليومي ----------
  router.get('/api/closings/preview', requirePerm(db, 'sales.read'), function (req, res) {
    const date = text(req.query.date) || today();
    res.json({ preview: dayTotals(db, date) });
  });

  router.get('/api/closings', requirePerm(db, 'sales.read'), function (req, res) {
    const rows = db.prepare('SELECT * FROM daily_closings ORDER BY closing_date DESC LIMIT 60').all();
    res.json({ items: rows });
  });

  router.post('/api/closings', requirePerm(db, 'sales.write'), function (req, res) {
    const body = req.body || {};
    const date = text(body.date) || today();
    const totals = dayTotals(db, date);
    const counted = round2(Number(body.counted_cash || 0));
    const existing = db.prepare('SELECT id FROM daily_closings WHERE closing_date = ?').get(date);
    if (existing) fail('تم تقفيل هذا اليوم بالفعل');
    const info = db
      .prepare(
        'INSERT INTO daily_closings (closing_date, total_sales, total_returns, cash_total, card_total, wallet_total, credit_total, expenses_total, expected_cash, counted_cash, difference, invoices, notes, user_id, user_name, created_at) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        date,
        totals.total_sales,
        totals.total_returns,
        totals.cash_total,
        totals.card_total,
        totals.wallet_total,
        totals.credit_total,
        totals.expenses_total,
        totals.expected_cash,
        counted,
        round2(counted - totals.expected_cash),
        totals.invoices,
        text(body.notes),
        req.user.id,
        req.user.name,
        now()
      );
    audit(db, req, 'closing', 'closing', info.lastInsertRowid, 'تقفيل يوم ' + date + ' بفرق ' + round2(counted - totals.expected_cash));
    res.status(201).json({ id: info.lastInsertRowid, totals: totals, difference: round2(counted - totals.expected_cash) });
  });

  // ---------- العروض ----------
  router.get('/api/offers', requirePerm(db, 'products.read'), function (req, res) {
    const rows = db.prepare('SELECT * FROM offers ORDER BY id DESC LIMIT 100').all();
    const items = rows.map(function (row) {
      let targetName = 'كل الأصناف';
      if (row.target_type === 'product') {
        const product = db.prepare('SELECT name FROM products WHERE id = ?').get(row.target_id);
        targetName = product ? product.name : 'صنف محذوف';
      }
      if (row.target_type === 'category') {
        const category = db.prepare('SELECT name FROM categories WHERE id = ?').get(row.target_id);
        targetName = category ? category.name : 'تصنيف محذوف';
      }
      return {
        id: row.id,
        title: row.title,
        target_type: row.target_type,
        target_id: row.target_id,
        target_name: targetName,
        percent: Number(row.percent),
        starts_at: row.starts_at,
        ends_at: row.ends_at,
        active: Number(row.active)
      };
    });
    res.json({ items: items });
  });

  router.post('/api/offers', requirePerm(db, 'products.write'), function (req, res) {
    const body = req.body || {};
    const title = required(body.title, 'عنوان العرض');
    const percent = round2(Number(body.percent || 0));
    if (percent <= 0 || percent >= 100) fail('نسبة الخصم لازم تكون بين ١ و١٠٠');
    const targetType = text(body.target_type) === 'category' ? 'category' : 'product';
    const targetId = toInt(body.target_id, 0);
    if (targetId <= 0) fail('اختر الصنف أو التصنيف');
    const startsAt = text(body.starts_at) || today();
    const endsAt = text(body.ends_at) || addDays(today(), 7);
    const info = db
      .prepare('INSERT INTO offers (title, target_type, target_id, percent, starts_at, ends_at, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)')
      .run(title, targetType, targetId, percent, startsAt, endsAt, now());
    audit(db, req, 'create', 'offer', info.lastInsertRowid, 'عرض ' + title + ' بنسبة ' + percent);
    res.status(201).json({ id: info.lastInsertRowid });
  });

  router.put('/api/offers/:id', requirePerm(db, 'products.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const offer = db.prepare('SELECT * FROM offers WHERE id = ?').get(id);
    if (!offer) fail('العرض غير موجود', 404);
    db.prepare('UPDATE offers SET active = ? WHERE id = ?').run((req.body || {}).active ? 1 : 0, id);
    audit(db, req, 'update', 'offer', id, 'تغيير حالة عرض');
    res.json({ ok: true });
  });

  router.delete('/api/offers/:id', requirePerm(db, 'products.write'), function (req, res) {
    db.prepare('DELETE FROM offers WHERE id = ?').run(toInt(req.params.id, 0));
    res.json({ ok: true });
  });

  // ---------- سجل الأسعار ----------
  router.get('/api/products/:id/price-history', requirePerm(db, 'products.read'), function (req, res) {
    const rows = db.prepare('SELECT * FROM price_history WHERE product_id = ? ORDER BY id DESC LIMIT 50').all(toInt(req.params.id, 0));
    res.json({ items: rows });
  });

  // ---------- قائمة الأسعار ----------
  router.get('/api/price-list', requirePerm(db, 'products.read'), function (req, res) {
    const categoryId = toInt(req.query.category, 0);
    const conditions = ['p.active = 1'];
    const params = [];
    if (categoryId > 0) {
      conditions.push('p.category_id = ?');
      params.push(categoryId);
    }
    const rows = db
      .prepare(
        'SELECT p.name, p.unit, p.price, p.barcode, COALESCE(c.name, ?) AS category FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE ' +
          conditions.join(' AND ') +
          ' ORDER BY c.name, p.name'
      )
      .all(['بدون تصنيف'].concat(params));
    const pharmacy = db.prepare("SELECT value FROM settings WHERE key = 'pharmacy_name'").get();
    res.json({ items: rows, pharmacy_name: pharmacy ? pharmacy.value : 'صيدلية عطا', date: today() });
  });

  // ---------- الإشعارات الداخلية ----------
  router.get('/api/notifications', requireAuth(db), function (req, res) {
    const rows = db.prepare('SELECT * FROM notifications ORDER BY id DESC LIMIT 20').all();
    const unread = db.prepare('SELECT COUNT(*) AS total FROM notifications WHERE read_at IS NULL').get();
    res.json({ items: rows, unread: Number(unread.total) });
  });

  router.post('/api/notifications/read-all', requireAuth(db), function (req, res) {
    db.prepare('UPDATE notifications SET read_at = ? WHERE read_at IS NULL').run(now());
    res.json({ ok: true });
  });

  router.post('/api/notifications', requirePerm(db, 'settings.write'), function (req, res) {
    const title = required((req.body || {}).title, 'عنوان الإشعار');
    const info = db
      .prepare('INSERT INTO notifications (title, body, link, level, created_at) VALUES (?, ?, ?, ?, ?)')
      .run(title, text(req.body.body), text(req.body.link), text(req.body.level) || 'info', now());
    res.status(201).json({ id: info.lastInsertRowid });
  });

  // ---------- تقارير الساعات والأيام ----------
  router.get('/api/reports/hourly', requirePerm(db, 'reports.read'), function (req, res) {
    const from = text(req.query.from) || today().slice(0, 8) + '01';
    const to = text(req.query.to) || today();
    const rows = db
      .prepare(
        "SELECT CAST(substr(created_at, 12, 2) AS INTEGER) AS hour, COUNT(*) AS invoices, COALESCE(SUM(total), 0) AS total FROM sales WHERE status = 'completed' AND created_at >= ? AND created_at <= ? GROUP BY hour ORDER BY hour"
      )
      .all(from + ' 00:00:00', to + ' 23:59:59')
      .map(function (row) {
        return { hour: Number(row.hour), invoices: Number(row.invoices), total: round2(Number(row.total)) };
      });
    res.json({ from: from, to: to, rows: rows });
  });

  router.get('/api/reports/weekday', requirePerm(db, 'reports.read'), function (req, res) {
    const rows = db
      .prepare(
        "SELECT CAST(strftime('%w', created_at) AS INTEGER) AS weekday, COUNT(*) AS invoices, COALESCE(SUM(total), 0) AS total FROM sales WHERE status = 'completed' GROUP BY weekday ORDER BY weekday"
      )
      .all()
      .map(function (row) {
        return { weekday: Number(row.weekday), invoices: Number(row.invoices), total: round2(Number(row.total)) };
      });
    const names = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];
    res.json({ rows: rows.map(function (row) { return { day: names[row.weekday], invoices: row.invoices, total: row.total }; }) });
  });

  return router;
};
