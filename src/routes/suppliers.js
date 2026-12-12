// مسارات الموردين وكشوف الحسابات والدفعات
const express = require('express');
const { now, round2, toInt, text, required, fail } = require('../util');
const { requirePerm } = require('../auth');
const { audit } = require('../audit');

const BALANCE_EXPR =
  "COALESCE((SELECT SUM(total - paid) FROM purchases pu WHERE pu.supplier_id = s.id AND pu.status = 'received'), 0) - " +
  'COALESCE((SELECT SUM(amount) FROM supplier_payments sp WHERE sp.supplier_id = s.id), 0) - ' +
  'COALESCE((SELECT SUM(total) FROM supplier_returns sr WHERE sr.supplier_id = s.id), 0)';

module.exports = function supplierRoutes(db) {
  const router = express.Router();

  router.get('/api/suppliers', requirePerm(db, 'suppliers.read'), function (req, res) {
    const search = text(req.query.search);
    const conditions = ['s.active = 1'];
    const params = [];
    if (search !== '') {
      conditions.push('(s.name LIKE ? OR s.phone LIKE ? OR s.contact_person LIKE ?)');
      const like = '%' + search + '%';
      params.push(like, like, like);
    }
    const rows = db
      .prepare(
        'SELECT s.*, ' +
          BALANCE_EXPR +
          ' AS balance, (SELECT COUNT(*) FROM purchases pu WHERE pu.supplier_id = s.id) AS purchases_count FROM suppliers s WHERE ' +
          conditions.join(' AND ') +
          ' ORDER BY s.name'
      )
      .all(params);
    const totalDue = rows.reduce(function (sum, row) {
      return sum + Number(row.balance);
    }, 0);
    res.json({ items: rows, total_due: round2(totalDue) });
  });

  router.post('/api/suppliers', requirePerm(db, 'suppliers.write'), function (req, res) {
    const body = req.body || {};
    const name = required(body.name, 'اسم المورد');
    const info = db
      .prepare('INSERT INTO suppliers (name, contact_person, phone, email, address, tax_number, notes, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)')
      .run(name, text(body.contact_person), text(body.phone), text(body.email), text(body.address), text(body.tax_number), text(body.notes), now());
    audit(db, req, 'create', 'supplier', info.lastInsertRowid, 'إضافة مورد: ' + name);
    res.status(201).json({ id: info.lastInsertRowid });
  });

  router.put('/api/suppliers/:id', requirePerm(db, 'suppliers.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const body = req.body || {};
    const name = required(body.name, 'اسم المورد');
    db.prepare(
      'UPDATE suppliers SET name = ?, contact_person = ?, phone = ?, email = ?, address = ?, tax_number = ?, notes = ?, active = ? WHERE id = ?'
    ).run(
      name,
      text(body.contact_person),
      text(body.phone),
      text(body.email),
      text(body.address),
      text(body.tax_number),
      text(body.notes),
      body.active === undefined ? 1 : body.active ? 1 : 0,
      id
    );
    audit(db, req, 'update', 'supplier', id, 'تعديل مورد: ' + name);
    res.json({ ok: true });
  });

  router.delete('/api/suppliers/:id', requirePerm(db, 'suppliers.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    db.prepare('UPDATE suppliers SET active = 0 WHERE id = ?').run(id);
    audit(db, req, 'deactivate', 'supplier', id, 'تعطيل مورد');
    res.json({ ok: true });
  });

  router.get('/api/suppliers/:id', requirePerm(db, 'suppliers.read'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const supplier = db.prepare('SELECT *, ' + BALANCE_EXPR + ' AS balance FROM suppliers s WHERE s.id = ?').get(id);
    if (!supplier) fail('المورد غير موجود', 404);
    const purchases = db.prepare('SELECT * FROM purchases WHERE supplier_id = ? ORDER BY id DESC').all(id);
    const payments = db.prepare('SELECT * FROM supplier_payments WHERE supplier_id = ? ORDER BY id DESC').all(id);
    const statement = [];
    for (const purchase of purchases) {
      if (purchase.status !== 'received') continue;
      statement.push({
        date: purchase.received_at || purchase.created_at,
        type: 'فاتورة شراء',
        reference: purchase.invoice_no,
        debit: round2(Number(purchase.total)),
        credit: round2(Number(purchase.paid))
      });
    }
    for (const payment of payments) {
      statement.push({ date: payment.created_at, type: 'دفعة', reference: 'دفعة #' + payment.id, debit: 0, credit: round2(Number(payment.amount)) });
    }
    statement.sort(function (a, b) {
      return a.date < b.date ? -1 : 1;
    });
    res.json({ supplier: supplier, purchases: purchases, payments: payments, statement: statement });
  });

  router.post('/api/suppliers/:id/payments', requirePerm(db, 'suppliers.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(id);
    if (!supplier) fail('المورد غير موجود', 404);
    const amount = round2(Number((req.body || {}).amount || 0));
    if (amount <= 0) fail('قيمة الدفعة لازم تكون أكبر من صفر');
    db.prepare('INSERT INTO supplier_payments (supplier_id, amount, method, note, user_id, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      id,
      amount,
      text(req.body.method) || 'cash',
      text(req.body.note),
      req.user.id,
      req.user.name,
      now()
    );
    audit(db, req, 'payment', 'supplier', id, 'دفعة لمورد ' + supplier.name + ' بقيمة ' + amount);
    res.status(201).json({ ok: true });
  });

  return router;
};
