// مسارات المشتريات وأوامر الشراء والاستلام
const express = require('express');
const { now, round2, toInt, text, required, fail } = require('../util');
const { requirePerm } = require('../auth');
const { audit } = require('../audit');
const { ensureBatch, addStock } = require('../stock');

function loadPurchase(db, id) {
  const purchase = db
    .prepare('SELECT pu.*, s.name AS supplier_name, s.phone AS supplier_phone FROM purchases pu JOIN suppliers s ON s.id = pu.supplier_id WHERE pu.id = ?')
    .get(id);
  if (!purchase) return null;
  const items = db.prepare('SELECT * FROM purchase_items WHERE purchase_id = ? ORDER BY id').all(id);
  return { purchase: purchase, items: items };
}

function recalcTotals(db, purchaseId) {
  const row = db.prepare('SELECT COALESCE(SUM(quantity * cost), 0) AS total FROM purchase_items WHERE purchase_id = ?').get(purchaseId);
  const total = round2(Number(row.total));
  db.prepare('UPDATE purchases SET subtotal = ?, total = ? WHERE id = ?').run(total, total, purchaseId);
  return total;
}

function validateItems(db, items) {
  if (!Array.isArray(items) || items.length === 0) fail('أضف صنفًا واحدًا على الأقل للطلب');
  const clean = [];
  for (const item of items) {
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(toInt(item.product_id, 0));
    if (!product) fail('صنف غير موجود في الطلب');
    const quantity = toInt(item.quantity, 0);
    if (quantity <= 0) fail('كمية غير صحيحة للصنف ' + product.name);
    const cost = round2(Number(item.cost === undefined ? product.cost : item.cost));
    if (cost < 0) fail('تكلفة غير صحيحة للصنف ' + product.name);
    clean.push({
      productId: product.id,
      productName: product.name,
      quantity: quantity,
      cost: cost,
      expiryDate: text(item.expiry_date),
      batchNo: text(item.batch_no)
    });
  }
  return clean;
}

module.exports = function purchaseRoutes(db) {
  const router = express.Router();

  router.get('/api/purchases', requirePerm(db, 'purchases.read'), function (req, res) {
    const status = text(req.query.status);
    const supplierId = toInt(req.query.supplier_id, 0);
    const from = text(req.query.from);
    const to = text(req.query.to);
    const page = Math.max(1, toInt(req.query.page, 1));
    const perPage = Math.min(100, Math.max(5, toInt(req.query.per_page, 20)));
    const conditions = ['1 = 1'];
    const params = [];
    if (status !== '') {
      conditions.push('pu.status = ?');
      params.push(status);
    }
    if (supplierId > 0) {
      conditions.push('pu.supplier_id = ?');
      params.push(supplierId);
    }
    if (from !== '') {
      conditions.push('pu.created_at >= ?');
      params.push(from + ' 00:00:00');
    }
    if (to !== '') {
      conditions.push('pu.created_at <= ?');
      params.push(to + ' 23:59:59');
    }
    const where = ' WHERE ' + conditions.join(' AND ');
    const base = ' FROM purchases pu JOIN suppliers s ON s.id = pu.supplier_id' + where;
    const totalRow = db.prepare('SELECT COUNT(*) AS total' + base).get(params);
    const items = db
      .prepare(
        'SELECT pu.*, s.name AS supplier_name, (SELECT COUNT(*) FROM purchase_items pi WHERE pi.purchase_id = pu.id) AS items_count' +
          base +
          ' ORDER BY pu.id DESC LIMIT ? OFFSET ?'
      )
      .all(params.concat([perPage, (page - 1) * perPage]));
    res.json({ items: items, total: Number(totalRow.total), page: page, pages: Math.ceil(Number(totalRow.total) / perPage) });
  });

  router.post('/api/purchases', requirePerm(db, 'purchases.write'), function (req, res) {
    const body = req.body || {};
    const supplierId = toInt(body.supplier_id, 0);
    const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(supplierId);
    if (!supplier) fail('اختر موردًا صحيحًا');
    const clean = validateItems(db, body.items);
    const info = db
      .prepare('INSERT INTO purchases (supplier_id, invoice_no, status, subtotal, total, paid, notes, user_id, user_name, created_at) VALUES (?, ?, ?, 0, 0, 0, ?, ?, ?, ?)')
      .run(supplierId, text(body.invoice_no) || 'SUP-' + Date.now().toString().slice(-6), 'draft', text(body.notes), req.user.id, req.user.name, now());
    const purchaseId = info.lastInsertRowid;
    const insertItem = db.prepare(
      'INSERT INTO purchase_items (purchase_id, product_id, product_name, quantity, cost, expiry_date, batch_no) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const item of clean) {
      insertItem.run(purchaseId, item.productId, item.productName, item.quantity, item.cost, item.expiryDate, item.batchNo);
    }
    recalcTotals(db, purchaseId);
    audit(db, req, 'create', 'purchase', purchaseId, 'إنشاء أمر شراء من ' + supplier.name);
    res.status(201).json(loadPurchase(db, purchaseId));
  });

  router.get('/api/purchases/:id', requirePerm(db, 'purchases.read'), function (req, res) {
    const data = loadPurchase(db, toInt(req.params.id, 0));
    if (!data) fail('أمر الشراء غير موجود', 404);
    res.json(data);
  });

  router.put('/api/purchases/:id', requirePerm(db, 'purchases.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const purchase = db.prepare('SELECT * FROM purchases WHERE id = ?').get(id);
    if (!purchase) fail('أمر الشراء غير موجود', 404);
    if (purchase.status !== 'draft') fail('لا يمكن تعديل طلب تم استلامه');
    const body = req.body || {};
    const supplierId = toInt(body.supplier_id, purchase.supplier_id);
    db.prepare('UPDATE purchases SET supplier_id = ?, invoice_no = ?, notes = ? WHERE id = ?').run(
      supplierId,
      text(body.invoice_no) || purchase.invoice_no,
      text(body.notes),
      id
    );
    if (Array.isArray(body.items)) {
      const clean = validateItems(db, body.items);
      db.prepare('DELETE FROM purchase_items WHERE purchase_id = ?').run(id);
      const insertItem = db.prepare(
        'INSERT INTO purchase_items (purchase_id, product_id, product_name, quantity, cost, expiry_date, batch_no) VALUES (?, ?, ?, ?, ?, ?, ?)'
      );
      for (const item of clean) {
        insertItem.run(id, item.productId, item.productName, item.quantity, item.cost, item.expiryDate, item.batchNo);
      }
    }
    recalcTotals(db, id);
    audit(db, req, 'update', 'purchase', id, 'تعديل أمر شراء');
    res.json(loadPurchase(db, id));
  });

  router.post('/api/purchases/:id/receive', requirePerm(db, 'purchases.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const purchase = db.prepare('SELECT * FROM purchases WHERE id = ?').get(id);
    if (!purchase) fail('أمر الشراء غير موجود', 404);
    if (purchase.status !== 'draft') fail('هذا الطلب مستلم بالفعل');
    const items = db.prepare('SELECT * FROM purchase_items WHERE purchase_id = ?').all(id);
    if (items.length === 0) fail('لا يمكن استلام طلب بدون أصناف');
    for (const item of items) {
      if (!item.expiry_date) fail('حدد تاريخ انتهاء للصنف ' + item.product_name);
    }
    const warnings = [];
    for (const item of items) {
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(item.product_id);
      if (product && Number(item.cost) > Number(product.cost) && Number(product.cost) > 0) {
        warnings.push({ product: product.name, old_cost: Number(product.cost), new_cost: Number(item.cost) });
      }
      const batch = ensureBatch(db, {
        productId: item.product_id,
        batchNo: item.batch_no,
        expiryDate: item.expiry_date,
        cost: item.cost,
        supplierId: purchase.supplier_id,
        purchaseId: id
      });
      addStock(db, {
        productId: item.product_id,
        batchId: batch.id,
        quantity: item.quantity,
        type: 'purchase',
        reason: 'استلام أمر شراء ' + purchase.invoice_no,
        refType: 'purchase',
        refId: id,
        userId: req.user.id,
        userName: req.user.name
      });
      db.prepare('UPDATE products SET cost = ?, updated_at = ? WHERE id = ?').run(round2(Number(item.cost)), now(), item.product_id);
    }
    const total = recalcTotals(db, id);
    const paid = round2(Math.min(Number((req.body || {}).paid || 0), total));
    db.prepare('UPDATE purchases SET status = ?, received_at = ?, paid = ? WHERE id = ?').run('received', now(), paid, id);
    db.prepare('INSERT INTO notifications (title, body, link, level, created_at) VALUES (?, ?, ?, ?, ?)').run(
      'استلام أمر شراء',
      'تم استلام ' + purchase.invoice_no + ' بقيمة ' + total,
      '#/purchases',
      'success',
      now()
    );
    audit(db, req, 'receive', 'purchase', id, 'استلام أمر شراء بقيمة ' + total);
    res.json({ purchase: loadPurchase(db, id).purchase, warnings: warnings });
  });

  router.post('/api/purchases/:id/cancel', requirePerm(db, 'purchases.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const purchase = db.prepare('SELECT * FROM purchases WHERE id = ?').get(id);
    if (!purchase) fail('أمر الشراء غير موجود', 404);
    if (purchase.status !== 'draft') fail('لا يمكن إلغاء طلب مستلم');
    db.prepare("UPDATE purchases SET status = 'cancelled' WHERE id = ?").run(id);
    audit(db, req, 'cancel', 'purchase', id, 'إلغاء أمر شراء');
    res.json({ ok: true });
  });

  router.delete('/api/purchases/:id', requirePerm(db, 'purchases.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const purchase = db.prepare('SELECT * FROM purchases WHERE id = ?').get(id);
    if (!purchase) fail('أمر الشراء غير موجود', 404);
    if (purchase.status !== 'draft') fail('لا يمكن حذف طلب مستلم');
    db.prepare('DELETE FROM purchases WHERE id = ?').run(id);
    audit(db, req, 'delete', 'purchase', id, 'حذف مسودة أمر شراء');
    res.json({ ok: true });
  });

  return router;
};
