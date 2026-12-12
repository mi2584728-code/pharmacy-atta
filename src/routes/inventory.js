// مسارات التشغيلات وحركات المخزون والجرد والملصقات
const express = require('express');
const { now, today, addDays, toInt, text, required, fail, round2 } = require('../util');
const { requirePerm } = require('../auth');
const { audit } = require('../audit');
const { productStock, recordMovement, addStock } = require('../stock');

module.exports = function inventoryRoutes(db) {
  const router = express.Router();

  router.get('/api/batches', requirePerm(db, 'inventory.read'), function (req, res) {
    const status = text(req.query.status) || 'all';
    const days = toInt(req.query.days, 90);
    const search = text(req.query.search);
    const page = Math.max(1, toInt(req.query.page, 1));
    const perPage = Math.min(100, Math.max(5, toInt(req.query.per_page, 25)));
    const conditions = ['b.quantity > 0'];
    const params = [];
    if (status === 'expiring') {
      conditions.push('b.expiry_date >= ? AND b.expiry_date <= ?');
      params.push(today(), addDays(today(), days));
    }
    if (status === 'expired') {
      conditions.push('b.expiry_date < ?');
      params.push(today());
    }
    if (search !== '') {
      conditions.push('(p.name LIKE ? OR b.batch_no LIKE ? OR p.barcode LIKE ?)');
      const like = '%' + search + '%';
      params.push(like, like, like);
    }
    const where = ' WHERE ' + conditions.join(' AND ');
    const base =
      'FROM product_batches b JOIN products p ON p.id = b.product_id LEFT JOIN suppliers s ON s.id = b.supplier_id' + where;
    const totalRow = db.prepare('SELECT COUNT(*) AS total ' + base).get(params);
    const items = db
      .prepare(
        'SELECT b.*, p.name AS product_name, p.unit, p.price, s.name AS supplier_name, ' +
          "CAST(julianday(b.expiry_date) - julianday(date('now', 'localtime')) AS INTEGER) AS days_left " +
          base +
          ' ORDER BY b.expiry_date ASC LIMIT ? OFFSET ?'
      )
      .all(params.concat([perPage, (page - 1) * perPage]));
    res.json({ items: items, total: Number(totalRow.total), page: page, pages: Math.ceil(Number(totalRow.total) / perPage) });
  });

  router.post('/api/batches', requirePerm(db, 'inventory.write'), function (req, res) {
    const body = req.body || {};
    const productId = toInt(body.product_id, 0);
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
    if (!product) fail('الصنف غير موجود');
    const expiryDate = required(body.expiry_date, 'تاريخ الانتهاء');
    const quantity = toInt(body.quantity, 0);
    if (quantity <= 0) fail('الكمية لازم تكون أكبر من صفر');
    const cost = round2(Number(body.cost || product.cost));
    const info = db
      .prepare('INSERT INTO product_batches (product_id, batch_no, expiry_date, quantity, cost, supplier_id, created_at) VALUES (?, ?, ?, 0, ?, ?, ?)')
      .run(productId, text(body.batch_no) || null, expiryDate, cost, toInt(body.supplier_id, 0) || null, now());
    addStock(db, {
      productId: productId,
      batchId: info.lastInsertRowid,
      quantity: quantity,
      type: 'adjust',
      reason: 'إضافة تشغيلة',
      refType: 'batch',
      refId: info.lastInsertRowid,
      userId: req.user.id,
      userName: req.user.name
    });
    audit(db, req, 'create', 'batch', info.lastInsertRowid, 'إضافة تشغيلة للصنف ' + product.name);
    res.status(201).json({ id: info.lastInsertRowid });
  });

  router.put('/api/batches/:id', requirePerm(db, 'inventory.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const batch = db.prepare('SELECT * FROM product_batches WHERE id = ?').get(id);
    if (!batch) fail('التشغيلة غير موجودة', 404);
    const body = req.body || {};
    const newQuantity = body.quantity === undefined ? Number(batch.quantity) : toInt(body.quantity, 0);
    if (newQuantity < 0) fail('الكمية لا تكون سالبة');
    const difference = newQuantity - Number(batch.quantity);
    db.prepare('UPDATE product_batches SET batch_no = ?, expiry_date = ?, cost = ? WHERE id = ?').run(
      text(body.batch_no) || batch.batch_no,
      text(body.expiry_date) || batch.expiry_date,
      round2(Number(body.cost === undefined ? batch.cost : body.cost)),
      id
    );
    if (difference !== 0) {
      db.prepare('UPDATE product_batches SET quantity = ? WHERE id = ?').run(newQuantity, id);
      recordMovement(db, {
        productId: batch.product_id,
        batchId: id,
        type: 'adjust',
        quantity: difference,
        balanceAfter: productStock(db, batch.product_id),
        reason: 'تعديل كمية تشغيلة',
        refType: 'batch',
        refId: id,
        userId: req.user.id,
        userName: req.user.name
      });
    }
    audit(db, req, 'update', 'batch', id, 'تعديل تشغيلة');
    res.json({ ok: true });
  });

  router.post('/api/batches/:id/damage', requirePerm(db, 'inventory.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const batch = db.prepare('SELECT * FROM product_batches WHERE id = ?').get(id);
    if (!batch) fail('التشغيلة غير موجودة', 404);
    const quantity = toInt((req.body || {}).quantity, 0);
    const reason = required((req.body || {}).reason, 'سبب الإعدام');
    if (quantity <= 0) fail('الكمية لازم تكون أكبر من صفر');
    if (quantity > Number(batch.quantity)) fail('الكمية أكبر من المتاح في التشغيلة');
    db.prepare('UPDATE product_batches SET quantity = quantity - ? WHERE id = ?').run(quantity, id);
    recordMovement(db, {
      productId: batch.product_id,
      batchId: id,
      type: 'damage',
      quantity: -quantity,
      balanceAfter: productStock(db, batch.product_id),
      reason: reason,
      refType: 'batch',
      refId: id,
      userId: req.user.id,
      userName: req.user.name
    });
    audit(db, req, 'damage', 'batch', id, 'إعدام ' + quantity + ' — ' + reason);
    res.json({ ok: true, message: 'تم تسجيل الإعدام' });
  });

  router.post('/api/inventory/adjust', requirePerm(db, 'inventory.write'), function (req, res) {
    const body = req.body || {};
    const productId = toInt(body.product_id, 0);
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
    if (!product) fail('الصنف غير موجود');
    const quantity = toInt(body.quantity, 0);
    if (quantity === 0) fail('أدخل كمية مختلفة عن صفر');
    const reason = required(body.reason, 'سبب التسوية');
    let batchId = toInt(body.batch_id, 0);
    if (batchId === 0) {
      const batch = db.prepare('SELECT * FROM product_batches WHERE product_id = ? ORDER BY expiry_date ASC LIMIT 1').get(productId);
      if (!batch) fail('لا توجد تشغيلة لهذا الصنف، أضف تشغيلة أولًا');
      batchId = batch.id;
    }
    if (quantity > 0) {
      addStock(db, {
        productId: productId,
        batchId: batchId,
        quantity: quantity,
        type: 'adjust',
        reason: reason,
        refType: 'manual',
        userId: req.user.id,
        userName: req.user.name
      });
    } else {
      const batch = db.prepare('SELECT * FROM product_batches WHERE id = ?').get(batchId);
      if (Number(batch.quantity) + quantity < 0) fail('التسوية أكبر من رصيد التشغيلة');
      db.prepare('UPDATE product_batches SET quantity = quantity + ? WHERE id = ?').run(quantity, batchId);
      recordMovement(db, {
        productId: productId,
        batchId: batchId,
        type: 'adjust',
        quantity: quantity,
        balanceAfter: productStock(db, productId),
        reason: reason,
        refType: 'manual',
        userId: req.user.id,
        userName: req.user.name
      });
    }
    audit(db, req, 'adjust', 'product', productId, 'تسوية مخزون ' + quantity + ' — ' + reason);
    res.json({ ok: true, stock: productStock(db, productId) });
  });

  router.get('/api/inventory/movements', requirePerm(db, 'inventory.read'), function (req, res) {
    const type = text(req.query.type);
    const from = text(req.query.from);
    const to = text(req.query.to);
    const productId = toInt(req.query.product_id, 0);
    const page = Math.max(1, toInt(req.query.page, 1));
    const perPage = Math.min(200, Math.max(10, toInt(req.query.per_page, 30)));
    const conditions = ['1 = 1'];
    const params = [];
    if (type !== '') {
      conditions.push('m.type = ?');
      params.push(type);
    }
    if (from !== '') {
      conditions.push('m.created_at >= ?');
      params.push(from + ' 00:00:00');
    }
    if (to !== '') {
      conditions.push('m.created_at <= ?');
      params.push(to + ' 23:59:59');
    }
    if (productId > 0) {
      conditions.push('m.product_id = ?');
      params.push(productId);
    }
    const where = ' WHERE ' + conditions.join(' AND ');
    const base = ' FROM stock_movements m JOIN products p ON p.id = m.product_id' + where;
    const totalRow = db.prepare('SELECT COUNT(*) AS total' + base).get(params);
    const items = db
      .prepare('SELECT m.*, p.name AS product_name' + base + ' ORDER BY m.id DESC LIMIT ? OFFSET ?')
      .all(params.concat([perPage, (page - 1) * perPage]));
    res.json({ items: items, total: Number(totalRow.total), page: page, pages: Math.ceil(Number(totalRow.total) / perPage) });
  });

  router.get('/api/inventory/valuation', requirePerm(db, 'inventory.read'), function (req, res) {
    const row = db
      .prepare(
        'SELECT COALESCE(SUM(b.quantity), 0) AS units, COALESCE(SUM(b.quantity * b.cost), 0) AS cost_value, ' +
          'COALESCE(SUM(b.quantity * (SELECT p.price FROM products p WHERE p.id = b.product_id)), 0) AS retail_value ' +
          'FROM product_batches b WHERE b.quantity > 0'
      )
      .get();
    const byCategory = db
      .prepare(
        'SELECT COALESCE(c.name, ?) AS category, SUM(b.quantity) AS units, SUM(b.quantity * b.cost) AS cost_value, SUM(b.quantity * p.price) AS retail_value ' +
          'FROM product_batches b JOIN products p ON p.id = b.product_id LEFT JOIN categories c ON c.id = p.category_id ' +
          'WHERE b.quantity > 0 GROUP BY c.id ORDER BY cost_value DESC'
      )
      .all('بدون تصنيف');
    res.json({
      units: Number(row.units),
      cost_value: round2(Number(row.cost_value)),
      retail_value: round2(Number(row.retail_value)),
      expected_profit: round2(Number(row.retail_value) - Number(row.cost_value)),
      by_category: byCategory
    });
  });

  router.get('/api/labels', requirePerm(db, 'products.read'), function (req, res) {
    const ids = text(req.query.ids)
      .split(',')
      .map(function (value) {
        return toInt(value, 0);
      })
      .filter(function (value) {
        return value > 0;
      });
    if (ids.length === 0) fail('اختر صنفًا واحدًا على الأقل');
    const placeholders = ids.map(function () {
      return '?';
    }).join(',');
    const items = db
      .prepare('SELECT id, name, price, barcode, unit FROM products WHERE id IN (' + placeholders + ')')
      .all(ids);
    const pharmacy = db.prepare("SELECT value FROM settings WHERE key = 'pharmacy_name'").get();
    res.json({ items: items, pharmacy_name: pharmacy ? pharmacy.value : 'صيدلية عطا', copies: toInt(req.query.copies, 1) });
  });

  return router;
};
