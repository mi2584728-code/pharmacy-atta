// مسارات مرتجعات المبيعات
const express = require('express');
const { now, round2, toInt, text, required, fail, nextNumber } = require('../util');
const { requirePerm } = require('../auth');
const { audit } = require('../audit');
const { addStock } = require('../stock');

module.exports = function returnRoutes(db) {
  const router = express.Router();

  router.get('/api/returns', requirePerm(db, 'returns.read'), function (req, res) {
    const from = text(req.query.from);
    const to = text(req.query.to);
    const page = Math.max(1, toInt(req.query.page, 1));
    const perPage = Math.min(100, Math.max(5, toInt(req.query.per_page, 20)));
    const conditions = ['1 = 1'];
    const params = [];
    if (from !== '') {
      conditions.push('r.created_at >= ?');
      params.push(from + ' 00:00:00');
    }
    if (to !== '') {
      conditions.push('r.created_at <= ?');
      params.push(to + ' 23:59:59');
    }
    const where = ' WHERE ' + conditions.join(' AND ');
    const base = ' FROM returns r JOIN sales s ON s.id = r.sale_id LEFT JOIN customers c ON c.id = r.customer_id' + where;
    const totalRow = db.prepare('SELECT COUNT(*) AS total' + base).get(params);
    const sumRow = db.prepare('SELECT COALESCE(SUM(r.total), 0) AS total_sum' + base).get(params);
    const items = db
      .prepare(
        'SELECT r.*, s.invoice_no, c.name AS customer_name, (SELECT COUNT(*) FROM return_items ri WHERE ri.return_id = r.id) AS items_count' +
          base +
          ' ORDER BY r.id DESC LIMIT ? OFFSET ?'
      )
      .all(params.concat([perPage, (page - 1) * perPage]));
    res.json({ items: items, total: Number(totalRow.total), total_sum: round2(Number(sumRow.total_sum)), page: page, pages: Math.ceil(Number(totalRow.total) / perPage) });
  });

  router.post('/api/returns', requirePerm(db, 'returns.write'), function (req, res) {
    const body = req.body || {};
    const saleId = toInt(body.sale_id, 0);
    const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
    if (!sale) fail('الفاتورة غير موجودة', 404);
    if (sale.status !== 'completed') fail('لا يمكن الإرجاع من فاتورة ملغاة');
    const reason = required(body.reason, 'سبب الإرجاع');
    const requested = Array.isArray(body.items) ? body.items : [];
    if (requested.length === 0) fail('اختر صنفًا واحدًا على الأقل للإرجاع');
    const refundMethod = text(body.refund_method) || 'cash';

    const lines = [];
    let total = 0;
    for (const row of requested) {
      const quantity = toInt(row.quantity, 0);
      if (quantity <= 0) continue;
      const saleItem = db.prepare('SELECT * FROM sale_items WHERE id = ? AND sale_id = ?').get(toInt(row.sale_item_id, 0), saleId);
      if (!saleItem) fail('صنف غير موجود في هذه الفاتورة');
      const returnedRow = db.prepare('SELECT COALESCE(SUM(quantity), 0) AS total FROM return_items WHERE sale_item_id = ?').get(saleItem.id);
      const already = Number(returnedRow.total);
      if (quantity > Number(saleItem.quantity) - already) {
        fail('كمية الإرجاع أكبر من المتبقي من ' + saleItem.product_name);
      }
      const lineTotal = round2(quantity * Number(saleItem.unit_price));
      total = total + lineTotal;
      lines.push({ saleItem: saleItem, quantity: quantity, lineTotal: lineTotal });
    }
    if (lines.length === 0) fail('لم يتم تحديد كميات للإرجاع');
    total = round2(total);

    const prefix = db.prepare("SELECT value FROM settings WHERE key = 'return_prefix'").get();
    const returnNo = nextNumber(db, 'returns', 'return_no', prefix ? prefix.value : 'RET');
    const shift = db.prepare("SELECT * FROM shifts WHERE user_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1").get(req.user.id);
    const info = db
      .prepare('INSERT INTO returns (return_no, sale_id, customer_id, user_id, user_name, total, refund_method, reason, created_at, shift_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run(returnNo, saleId, sale.customer_id, req.user.id, req.user.name, total, refundMethod, reason, now(), shift ? shift.id : null);
    const returnId = info.lastInsertRowid;

    for (const line of lines) {
      db.prepare('INSERT INTO return_items (return_id, sale_item_id, product_id, batch_id, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
        returnId,
        line.saleItem.id,
        line.saleItem.product_id,
        line.saleItem.batch_id,
        line.quantity,
        line.saleItem.unit_price,
        line.lineTotal
      );
      if (line.saleItem.batch_id) {
        addStock(db, {
          productId: line.saleItem.product_id,
          batchId: line.saleItem.batch_id,
          quantity: line.quantity,
          type: 'return',
          reason: 'مرتجع ' + returnNo,
          refType: 'return',
          refId: returnId,
          userId: req.user.id,
          userName: req.user.name
        });
      }
    }

    if (refundMethod === 'balance' && sale.customer_id) {
      db.prepare('UPDATE customers SET balance = balance - ? WHERE id = ?').run(total, sale.customer_id);
    }
    audit(db, req, 'return', 'return', returnId, 'مرتجع ' + returnNo + ' بقيمة ' + total);
    res.status(201).json({ id: returnId, return_no: returnNo, total: total });
  });

  router.get('/api/returns/:id', requirePerm(db, 'returns.read'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const row = db
      .prepare('SELECT r.*, s.invoice_no, c.name AS customer_name, c.phone AS customer_phone FROM returns r JOIN sales s ON s.id = r.sale_id LEFT JOIN customers c ON c.id = r.customer_id WHERE r.id = ?')
      .get(id);
    if (!row) fail('المرتجع غير موجود', 404);
    const items = db.prepare('SELECT ri.*, p.name AS product_name FROM return_items ri LEFT JOIN products p ON p.id = ri.product_id WHERE ri.return_id = ?').all(id);
    const settings = {};
    for (const setting of db.prepare('SELECT key, value FROM settings').all()) {
      settings[setting.key] = setting.value;
    }
    res.json({ return: row, items: items, settings: settings });
  });

  return router;
};
