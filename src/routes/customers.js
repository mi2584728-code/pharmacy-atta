// مسارات العملاء والأرصدة والولاء
const express = require('express');
const { now, round2, toInt, text, required, fail } = require('../util');
const { requirePerm } = require('../auth');
const { audit } = require('../audit');

module.exports = function customerRoutes(db) {
  const router = express.Router();

  router.get('/api/customers', requirePerm(db, 'customers.read'), function (req, res) {
    const search = text(req.query.search);
    const page = Math.max(1, toInt(req.query.page, 1));
    const perPage = Math.min(100, Math.max(5, toInt(req.query.per_page, 20)));
    const conditions = ['c.active = 1'];
    const params = [];
    if (search !== '') {
      conditions.push('(c.name LIKE ? OR c.phone LIKE ?)');
      const like = '%' + search + '%';
      params.push(like, like);
    }
    const where = ' WHERE ' + conditions.join(' AND ');
    const totalRow = db.prepare('SELECT COUNT(*) AS total FROM customers c' + where).get(params);
    const items = db
      .prepare(
        'SELECT c.*, (SELECT COUNT(*) FROM sales s WHERE s.customer_id = c.id AND s.status = ?) AS sales_count, ' +
          '(SELECT COALESCE(SUM(total), 0) FROM sales s WHERE s.customer_id = c.id AND s.status = ?) AS total_spent, ' +
          '(SELECT MAX(created_at) FROM sales s WHERE s.customer_id = c.id) AS last_purchase ' +
          'FROM customers c' +
          where +
          ' ORDER BY c.name LIMIT ? OFFSET ?'
      )
      .all(['completed', 'completed'].concat(params).concat([perPage, (page - 1) * perPage]));
    res.json({ items: items, total: Number(totalRow.total), page: page, pages: Math.ceil(Number(totalRow.total) / perPage) });
  });

  router.post('/api/customers', requirePerm(db, 'customers.write'), function (req, res) {
    const body = req.body || {};
    const name = required(body.name, 'اسم العميل');
    const phone = text(body.phone);
    if (phone !== '') {
      const existing = db.prepare('SELECT id FROM customers WHERE phone = ?').get(phone);
      if (existing) fail('رقم الهاتف مسجل لعميل آخر');
    }
    const info = db
      .prepare('INSERT INTO customers (name, phone, address, balance, points, notes, active, created_at) VALUES (?, ?, ?, 0, 0, ?, 1, ?)')
      .run(name, phone === '' ? null : phone, text(body.address), text(body.notes), now());
    audit(db, req, 'create', 'customer', info.lastInsertRowid, 'إضافة عميل: ' + name);
    res.status(201).json({ id: info.lastInsertRowid });
  });

  router.put('/api/customers/:id', requirePerm(db, 'customers.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const body = req.body || {};
    const name = required(body.name, 'اسم العميل');
    const phone = text(body.phone);
    if (phone !== '') {
      const existing = db.prepare('SELECT id FROM customers WHERE phone = ? AND id <> ?').get(phone, id);
      if (existing) fail('رقم الهاتف مسجل لعميل آخر');
    }
    db.prepare('UPDATE customers SET name = ?, phone = ?, address = ?, notes = ?, active = ? WHERE id = ?').run(
      name,
      phone === '' ? null : phone,
      text(body.address),
      text(body.notes),
      body.active === undefined ? 1 : body.active ? 1 : 0,
      id
    );
    audit(db, req, 'update', 'customer', id, 'تعديل عميل: ' + name);
    res.json({ ok: true });
  });

  router.delete('/api/customers/:id', requirePerm(db, 'customers.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    db.prepare('UPDATE customers SET active = 0 WHERE id = ?').run(id);
    audit(db, req, 'deactivate', 'customer', id, 'تعطيل عميل');
    res.json({ ok: true });
  });

  router.get('/api/customers/:id', requirePerm(db, 'customers.read'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer) fail('العميل غير موجود', 404);
    const sales = db.prepare('SELECT * FROM sales WHERE customer_id = ? ORDER BY id DESC LIMIT 100').all(id);
    const returns = db.prepare('SELECT * FROM returns WHERE customer_id = ? ORDER BY id DESC LIMIT 50').all(id);
    const payments = db.prepare('SELECT * FROM customer_payments WHERE customer_id = ? ORDER BY id DESC').all(id);
    const statement = [];
    for (const sale of sales) {
      if (sale.status !== 'completed') continue;
      statement.push({ date: sale.created_at, type: 'فاتورة ' + sale.invoice_no, debit: round2(Number(sale.total)), credit: round2(Number(sale.paid)) });
    }
    for (const row of returns) {
      statement.push({ date: row.created_at, type: 'مرتجع ' + row.return_no, debit: 0, credit: round2(Number(row.total)) });
    }
    for (const payment of payments) {
      statement.push({ date: payment.created_at, type: 'سداد', debit: 0, credit: round2(Number(payment.amount)) });
    }
    statement.sort(function (a, b) {
      return a.date < b.date ? -1 : 1;
    });
    res.json({ customer: customer, sales: sales, returns: returns, payments: payments, statement: statement });
  });

  router.post('/api/customers/:id/payments', requirePerm(db, 'customers.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
    if (!customer) fail('العميل غير موجود', 404);
    const amount = round2(Number((req.body || {}).amount || 0));
    if (amount <= 0) fail('قيمة السداد لازم تكون أكبر من صفر');
    db.prepare('INSERT INTO customer_payments (customer_id, amount, method, note, user_id, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      id,
      amount,
      text(req.body.method) || 'cash',
      text(req.body.note),
      req.user.id,
      req.user.name,
      now()
    );
    db.prepare('UPDATE customers SET balance = balance - ? WHERE id = ?').run(amount, id);
    audit(db, req, 'payment', 'customer', id, 'سداد من عميل ' + customer.name + ' بقيمة ' + amount);
    res.status(201).json({ ok: true });
  });

  return router;
};
