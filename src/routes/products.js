// مسارات الأصناف والتصنيفات والباركود
const express = require('express');
const { now, round2, toInt, text, required, fail, makeBarcode } = require('../util');
const { requireAuth, requirePerm } = require('../auth');
const { audit } = require('../audit');
const { toCsv, sendCsv } = require('../csv');

const STOCK_EXPR = 'COALESCE((SELECT SUM(quantity) FROM product_batches b WHERE b.product_id = p.id), 0)';
const NEAREST_EXPIRY = '(SELECT MIN(expiry_date) FROM product_batches b WHERE b.product_id = p.id AND b.quantity > 0)';

const SORT_COLUMNS = {
  name: 'p.name',
  price: 'p.price',
  cost: 'p.cost',
  stock: STOCK_EXPR,
  expiry: NEAREST_EXPIRY,
  created: 'p.created_at'
};

function productRow(db, id) {
  return db
    .prepare(
      'SELECT p.*, c.name AS category_name, ' +
        STOCK_EXPR +
        ' AS stock, ' +
        NEAREST_EXPIRY +
        ' AS nearest_expiry FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.id = ?'
    )
    .get(id);
}

module.exports = function productRoutes(db) {
  const router = express.Router();

  router.get('/api/products/export.csv', requirePerm(db, 'products.read'), function (req, res) {
    const rows = db
      .prepare(
        'SELECT p.name, p.scientific_name, p.barcode, p.sku, c.name AS category, p.unit, p.cost, p.price, p.min_stock, ' +
          STOCK_EXPR +
          ' AS stock, ' +
          NEAREST_EXPIRY +
          ' AS nearest_expiry FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.active = 1 ORDER BY p.name'
      )
      .all();
    const csv = toCsv(rows, [
      { key: 'name', title: 'الصنف' },
      { key: 'scientific_name', title: 'الاسم العلمي' },
      { key: 'barcode', title: 'الباركود' },
      { key: 'sku', title: 'الكود' },
      { key: 'category', title: 'التصنيف' },
      { key: 'unit', title: 'الوحدة' },
      { key: 'cost', title: 'التكلفة' },
      { key: 'price', title: 'سعر البيع' },
      { key: 'stock', title: 'الرصيد' },
      { key: 'min_stock', title: 'الحد الأدنى' },
      { key: 'nearest_expiry', title: 'أقرب صلاحية' }
    ]);
    sendCsv(res, 'products.csv', csv);
  });

  router.get('/api/products/barcode/:code', requirePerm(db, 'products.read'), function (req, res) {
    const code = String(req.params.code).trim();
    const product = db
      .prepare(
        'SELECT p.*, c.name AS category_name, ' +
          STOCK_EXPR +
          ' AS stock, ' +
          NEAREST_EXPIRY +
          ' AS nearest_expiry FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.active = 1 AND (p.barcode = ? OR p.sku = ?)'
      )
      .get(code, code);
    if (!product) {
      res.status(404).json({ error: 'لا يوجد صنف بهذا الباركود' });
      return;
    }
    res.json({ product: product });
  });

  router.get('/api/products', requirePerm(db, 'products.read'), function (req, res) {
    const search = text(req.query.search);
    const categoryId = toInt(req.query.category, 0);
    const stockFilter = text(req.query.stock) || 'all';
    const page = Math.max(1, toInt(req.query.page, 1));
    const perPage = Math.min(100, Math.max(5, toInt(req.query.per_page, 20)));
    const sortKey = SORT_COLUMNS[text(req.query.sort)] ? text(req.query.sort) : 'name';
    const direction = text(req.query.dir) === 'desc' ? 'DESC' : 'ASC';

    const conditions = ['p.active = 1'];
    const params = [];
    if (search !== '') {
      conditions.push('(p.name LIKE ? OR p.scientific_name LIKE ? OR p.barcode LIKE ? OR p.sku LIKE ?)');
      const like = '%' + search + '%';
      params.push(like, like, like, like);
    }
    if (categoryId > 0) {
      conditions.push('p.category_id = ?');
      params.push(categoryId);
    }
    if (stockFilter === 'out') {
      conditions.push(STOCK_EXPR + ' = 0');
    }
    if (stockFilter === 'low') {
      conditions.push(STOCK_EXPR + ' > 0 AND ' + STOCK_EXPR + ' <= p.min_stock');
    }
    if (stockFilter === 'expiring') {
      conditions.push(NEAREST_EXPIRY + ' IS NOT NULL AND ' + NEAREST_EXPIRY + " <= date('now', 'localtime', '+90 day')");
    }
    const where = ' WHERE ' + conditions.join(' AND ');
    const totalRow = db.prepare('SELECT COUNT(*) AS total FROM products p' + where).get(params);
    const offset = (page - 1) * perPage;
    const items = db
      .prepare(
        'SELECT p.id, p.name, p.scientific_name, p.barcode, p.sku, p.unit, p.cost, p.price, p.min_stock, p.shelf, ' +
          'p.requires_prescription, p.active, c.name AS category_name, ' +
          STOCK_EXPR +
          ' AS stock, ' +
          NEAREST_EXPIRY +
          ' AS nearest_expiry FROM products p LEFT JOIN categories c ON c.id = p.category_id' +
          where +
          ' ORDER BY ' +
          SORT_COLUMNS[sortKey] +
          ' ' +
          direction +
          ' LIMIT ? OFFSET ?'
      )
      .all(params.concat([perPage, offset]));
    res.json({ items: items, total: Number(totalRow.total), page: page, pages: Math.ceil(Number(totalRow.total) / perPage) });
  });

  router.get('/api/products/:id', requirePerm(db, 'products.read'), function (req, res) {
    const product = productRow(db, toInt(req.params.id, 0));
    if (!product) {
      res.status(404).json({ error: 'الصنف غير موجود' });
      return;
    }
    const batches = db
      .prepare('SELECT * FROM product_batches WHERE product_id = ? AND quantity > 0 ORDER BY expiry_date ASC')
      .all(product.id);
    const movements = db
      .prepare('SELECT * FROM stock_movements WHERE product_id = ? ORDER BY id DESC LIMIT 20')
      .all(product.id);
    const soldRow = db
      .prepare("SELECT COALESCE(SUM(si.quantity), 0) AS sold FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE si.product_id = ? AND s.status = 'completed'")
      .get(product.id);
    res.json({ product: product, batches: batches, movements: movements, sold: Number(soldRow.sold) });
  });

  router.post('/api/products', requirePerm(db, 'products.write'), function (req, res) {
    const body = req.body || {};
    const name = required(body.name, 'اسم الصنف');
    const price = round2(Number(body.price || 0));
    const cost = round2(Number(body.cost || 0));
    if (price <= 0) fail('سعر البيع لازم يكون أكبر من صفر');
    let barcode = text(body.barcode);
    if (barcode !== '') {
      const existing = db.prepare('SELECT id FROM products WHERE barcode = ?').get(barcode);
      if (existing) fail('الباركود مستخدم بالفعل في صنف آخر');
    }
    const createdAt = now();
    const sku = text(body.sku) || 'P' + String(db.prepare('SELECT COUNT(*) AS total FROM products').get().total + 1).padStart(5, '0');
    const info = db
      .prepare(
        'INSERT INTO products (name, scientific_name, barcode, sku, category_id, unit, pack_size, cost, price, min_stock, shelf, requires_prescription, image_url, active, created_at, updated_at) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)'
      )
      .run(
        name,
        text(body.scientific_name),
        barcode === '' ? null : barcode,
        sku,
        toInt(body.category_id, 0) || null,
        text(body.unit) || 'علبة',
        toInt(body.pack_size, 1),
        cost,
        price,
        toInt(body.min_stock, 5),
        text(body.shelf),
        body.requires_prescription ? 1 : 0,
        text(body.image_url),
        createdAt,
        createdAt
      );
    const id = info.lastInsertRowid;
    if (barcode === '') {
      barcode = makeBarcode(id);
      db.prepare('UPDATE products SET barcode = ? WHERE id = ?').run(barcode, id);
    }
    if (Number(body.initial_quantity || 0) > 0) {
      const batch = db
        .prepare('INSERT INTO product_batches (product_id, batch_no, expiry_date, quantity, cost, created_at) VALUES (?, ?, ?, 0, ?, ?)')
        .run(id, text(body.batch_no) || 'B0001', text(body.expiry_date) || '2030-12-31', cost, createdAt);
      const { addStock } = require('../stock');
      addStock(db, {
        productId: id,
        batchId: batch.lastInsertRowid,
        quantity: toInt(body.initial_quantity, 0),
        type: 'initial',
        reason: 'رصيد افتتاحي',
        refType: 'product',
        refId: id,
        userId: req.user.id,
        userName: req.user.name
      });
    }
    audit(db, req, 'create', 'product', id, 'إضافة صنف: ' + name);
    res.status(201).json({ product: productRow(db, id) });
  });

  router.put('/api/products/:id', requirePerm(db, 'products.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({ error: 'الصنف غير موجود' });
      return;
    }
    const body = req.body || {};
    const name = required(body.name || existing.name, 'اسم الصنف');
    const barcode = text(body.barcode) || existing.barcode;
    const duplicate = db.prepare('SELECT id FROM products WHERE barcode = ? AND id <> ?').get(barcode, id);
    if (duplicate) fail('الباركود مستخدم بالفعل في صنف آخر');
    db.prepare(
      'UPDATE products SET name = ?, scientific_name = ?, barcode = ?, category_id = ?, unit = ?, pack_size = ?, cost = ?, price = ?, min_stock = ?, shelf = ?, requires_prescription = ?, image_url = ?, active = ?, updated_at = ? WHERE id = ?'
    ).run(
      name,
      text(body.scientific_name || existing.scientific_name),
      barcode,
      toInt(body.category_id, existing.category_id || 0) || null,
      text(body.unit || existing.unit),
      toInt(body.pack_size, existing.pack_size),
      round2(Number(body.cost === undefined ? existing.cost : body.cost)),
      round2(Number(body.price === undefined ? existing.price : body.price)),
      toInt(body.min_stock, existing.min_stock),
      text(body.shelf || existing.shelf),
      body.requires_prescription === undefined ? existing.requires_prescription : body.requires_prescription ? 1 : 0,
      text(body.image_url || existing.image_url),
      body.active === undefined ? existing.active : body.active ? 1 : 0,
      now(),
      id
    );
    if (Number(existing.price) !== Number(body.price === undefined ? existing.price : body.price)) {
      db.prepare('INSERT INTO price_history (product_id, field, old_value, new_value, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        id,
        'price',
        Number(existing.price),
        Number(body.price === undefined ? existing.price : body.price),
        req.user.name,
        now()
      );
    }
    if (Number(existing.cost) !== Number(body.cost === undefined ? existing.cost : body.cost)) {
      db.prepare('INSERT INTO price_history (product_id, field, old_value, new_value, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?)').run(
        id,
        'cost',
        Number(existing.cost),
        Number(body.cost === undefined ? existing.cost : body.cost),
        req.user.name,
        now()
      );
    }
    audit(db, req, 'update', 'product', id, 'تعديل صنف: ' + name);
    res.json({ product: productRow(db, id) });
  });

  router.delete('/api/products/:id', requirePerm(db, 'products.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!product) {
      res.status(404).json({ error: 'الصنف غير موجود' });
      return;
    }
    db.prepare('UPDATE products SET active = 0, updated_at = ? WHERE id = ?').run(now(), id);
    audit(db, req, 'deactivate', 'product', id, 'تعطيل صنف: ' + product.name);
    res.json({ ok: true, message: 'تم تعطيل الصنف' });
  });

  router.get('/api/products/:id/batches', requirePerm(db, 'products.read'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const batches = db.prepare('SELECT * FROM product_batches WHERE product_id = ? ORDER BY expiry_date ASC').all(id);
    res.json({ batches: batches });
  });

  router.get('/api/products/:id/movements', requirePerm(db, 'products.read'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const movements = db.prepare('SELECT * FROM stock_movements WHERE product_id = ? ORDER BY id DESC LIMIT 200').all(id);
    res.json({ movements: movements });
  });

  // التصنيفات
  router.get('/api/categories', requirePerm(db, 'products.read'), function (req, res) {
    const rows = db
      .prepare(
        'SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id AND p.active = 1) AS products_count FROM categories c ORDER BY c.name'
      )
      .all();
    res.json({ items: rows });
  });

  router.post('/api/categories', requirePerm(db, 'products.write'), function (req, res) {
    const name = required((req.body || {}).name, 'اسم التصنيف');
    const existing = db.prepare('SELECT id FROM categories WHERE name = ?').get(name);
    if (existing) fail('هذا التصنيف موجود بالفعل');
    const info = db.prepare('INSERT INTO categories (name, description, created_at) VALUES (?, ?, ?)').run(name, text(req.body.description), now());
    audit(db, req, 'create', 'category', info.lastInsertRowid, 'إضافة تصنيف: ' + name);
    res.status(201).json({ id: info.lastInsertRowid });
  });

  router.put('/api/categories/:id', requirePerm(db, 'products.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const name = required((req.body || {}).name, 'اسم التصنيف');
    db.prepare('UPDATE categories SET name = ?, description = ? WHERE id = ?').run(name, text(req.body.description), id);
    audit(db, req, 'update', 'category', id, 'تعديل تصنيف: ' + name);
    res.json({ ok: true });
  });

  router.delete('/api/categories/:id', requirePerm(db, 'products.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const used = db.prepare('SELECT COUNT(*) AS total FROM products WHERE category_id = ?').get(id);
    if (Number(used.total) > 0) fail('لا يمكن حذف تصنيف مرتبط بأصناف');
    db.prepare('DELETE FROM categories WHERE id = ?').run(id);
    audit(db, req, 'delete', 'category', id, 'حذف تصنيف');
    res.json({ ok: true });
  });

  return router;
};
