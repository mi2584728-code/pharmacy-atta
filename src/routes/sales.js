// مسارات نقطة البيع والفواتير والورديات والفواتير المعلقة
const express = require('express');
const { now, today, round2, toInt, text, fail, nextNumber } = require('../util');
const { requirePerm } = require('../auth');
const { audit } = require('../audit');
const { planAllocation, recordMovement, productStock, addStock } = require('../stock');

function getSetting(db, key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  if (!row) return fallback;
  return row.value;
}

function currentShift(db, userId) {
  return db.prepare("SELECT * FROM shifts WHERE user_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1").get(userId);
}

function shiftTotals(db, shiftId) {
  const row = db
    .prepare(
      "SELECT COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN total ELSE 0 END), 0) AS cash, " +
        "COALESCE(SUM(CASE WHEN payment_method = 'card' THEN total ELSE 0 END), 0) AS card, " +
        "COALESCE(SUM(CASE WHEN payment_method = 'wallet' THEN total ELSE 0 END), 0) AS wallet, " +
        "COALESCE(SUM(CASE WHEN payment_method = 'credit' THEN total ELSE 0 END), 0) AS credit, " +
        'COUNT(*) AS invoices, COALESCE(SUM(total), 0) AS total ' +
        "FROM sales WHERE shift_id = ? AND status = 'completed'"
    )
    .get(shiftId);
  const returnsRow = db.prepare('SELECT COALESCE(SUM(total), 0) AS total FROM returns WHERE shift_id = ?').get(shiftId);
  const cashRow = db
    .prepare(
      "SELECT COALESCE(SUM(CASE WHEN type = 'deposit' THEN amount ELSE 0 END), 0) AS deposits, COALESCE(SUM(CASE WHEN type = 'withdraw' THEN amount ELSE 0 END), 0) AS withdrawals FROM cash_movements WHERE shift_id = ?"
    )
    .get(shiftId);
  return {
    cash: round2(Number(row.cash)),
    card: round2(Number(row.card)),
    wallet: round2(Number(row.wallet)),
    credit: round2(Number(row.credit)),
    invoices: Number(row.invoices),
    total: round2(Number(row.total)),
    returns_total: round2(Number(returnsRow.total)),
    deposits: round2(Number(cashRow.deposits)),
    withdrawals: round2(Number(cashRow.withdrawals))
  };
}

module.exports = function salesRoutes(db) {
  const router = express.Router();

  router.get('/api/sales', requirePerm(db, 'sales.read'), function (req, res) {
    const from = text(req.query.from);
    const to = text(req.query.to);
    const search = text(req.query.search);
    const method = text(req.query.method);
    const status = text(req.query.status);
    const page = Math.max(1, toInt(req.query.page, 1));
    const perPage = Math.min(100, Math.max(5, toInt(req.query.per_page, 20)));
    const conditions = ['1 = 1'];
    const params = [];
    if (from !== '') {
      conditions.push('s.created_at >= ?');
      params.push(from + ' 00:00:00');
    }
    if (to !== '') {
      conditions.push('s.created_at <= ?');
      params.push(to + ' 23:59:59');
    }
    if (search !== '') {
      conditions.push('(s.invoice_no LIKE ? OR c.name LIKE ? OR c.phone LIKE ?)');
      const like = '%' + search + '%';
      params.push(like, like, like);
    }
    if (method !== '') {
      conditions.push('s.payment_method = ?');
      params.push(method);
    }
    if (status !== '') {
      conditions.push('s.status = ?');
      params.push(status);
    }
    const where = ' WHERE ' + conditions.join(' AND ');
    const base = ' FROM sales s LEFT JOIN customers c ON c.id = s.customer_id' + where;
    const totalRow = db.prepare('SELECT COUNT(*) AS total' + base).get(params);
    const sumRow = db.prepare("SELECT COALESCE(SUM(s.total), 0) AS total_sum" + base + " AND s.status = 'completed'").get(params);
    const items = db
      .prepare(
        'SELECT s.*, c.name AS customer_name, c.phone AS customer_phone, ' +
          '(SELECT COUNT(*) FROM sale_items si WHERE si.sale_id = s.id) AS items_count, ' +
          '(SELECT COUNT(*) FROM returns r WHERE r.sale_id = s.id) AS returns_count' +
          base +
          ' ORDER BY s.id DESC LIMIT ? OFFSET ?'
      )
      .all(params.concat([perPage, (page - 1) * perPage]));
    res.json({
      items: items,
      total: Number(totalRow.total),
      total_sum: round2(Number(sumRow.total_sum)),
      page: page,
      pages: Math.ceil(Number(totalRow.total) / perPage)
    });
  });

  router.post('/api/sales', requirePerm(db, 'sales.write'), function (req, res) {
    const body = req.body || {};
    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length === 0) fail('أضف صنفًا واحدًا على الأقل للفاتورة');
    const method = text(body.payment_method) || 'cash';
    const customerId = toInt(body.customer_id, 0) || null;
    if (method === 'credit' && !customerId) fail('البيع الآجل يحتاج اختيار عميل');
    if (customerId) {
      const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
      if (!customer) fail('العميل غير موجود');
    }

    const lines = [];
    const warnings = [];
    let gross = 0;
    let lineDiscounts = 0;
    for (const item of items) {
      const product = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1').get(toInt(item.product_id, 0));
      if (!product) fail('صنف غير موجود في الفاتورة');
      const quantity = toInt(item.quantity, 0);
      if (quantity <= 0) fail('كمية غير صحيحة للصنف ' + product.name);
      const unitPrice = round2(Number(item.price === undefined ? product.price : item.price));
      if (unitPrice < 0) fail('سعر غير صحيح للصنف ' + product.name);
      if (unitPrice < Number(product.cost)) {
        warnings.push('سعر ' + product.name + ' أقل من التكلفة');
      }
      let lineDiscount = round2(Number(item.discount || 0));
      const offer = db
        .prepare(
          "SELECT percent FROM offers WHERE active = 1 AND starts_at <= ? AND ends_at >= ? AND ((target_type = 'product' AND target_id = ?) OR (target_type = 'category' AND target_id = ?)) ORDER BY percent DESC LIMIT 1"
        )
        .get(today(), today(), product.id, product.category_id || 0);
      if (offer) {
        lineDiscount = round2(lineDiscount + (quantity * unitPrice * Number(offer.percent)) / 100);
      }
      const plan = planAllocation(db, product.id, quantity);
      for (const part of plan) {
        const share = round2((lineDiscount * part.quantity) / quantity);
        const lineTotal = round2(part.quantity * unitPrice - share);
        gross = gross + round2(part.quantity * unitPrice);
        lineDiscounts = lineDiscounts + share;
        lines.push({
          productId: product.id,
          productName: product.name,
          batchId: part.batchId,
          quantity: part.quantity,
          unitPrice: unitPrice,
          unitCost: part.cost,
          discount: share,
          lineTotal: lineTotal
        });
      }
    }

    gross = round2(gross);
    lineDiscounts = round2(lineDiscounts);
    let pointsDiscount = 0;
    let pointsUsed = 0;
    if (customerId && Number(body.points_used || 0) > 0) {
      const customer = db.prepare('SELECT * FROM customers WHERE id = ?').get(customerId);
      const pointValue = Number(getSetting(db, 'loyalty_point_value', '0.05'));
      pointsUsed = Math.min(Number(body.points_used), Number(customer.points));
      pointsDiscount = round2(pointsUsed * pointValue);
    }
    const invoiceDiscount = round2(Number(body.discount || 0) + pointsDiscount);
    if (invoiceDiscount < 0) fail('الخصم لا يكون سالبًا');
    const totalDiscount = round2(lineDiscounts + invoiceDiscount);
    if (totalDiscount > gross) fail('الخصم أكبر من قيمة الفاتورة');
    const taxRate = Number(getSetting(db, 'tax_rate', '0'));
    const tax = round2(((gross - totalDiscount) * taxRate) / 100);
    const total = round2(gross - totalDiscount + tax);
    let paid = round2(Number(body.paid === undefined ? total : body.paid));
    if (method === 'credit') paid = round2(Number(body.paid || 0));
    if (paid < 0) fail('المبلغ المدفوع لا يكون سالبًا');
    const changeDue = paid > total ? round2(paid - total) : 0;

    const prefix = getSetting(db, 'invoice_prefix', 'ATT');
    const invoiceNo = nextNumber(db, 'sales', 'invoice_no', prefix);
    const shift = currentShift(db, req.user.id);
    const createdAt = now();
    const saleInfo = db
      .prepare(
        'INSERT INTO sales (invoice_no, customer_id, user_id, user_name, shift_id, subtotal, discount, tax, total, paid, change_due, payment_method, status, note, created_at) ' +
          'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
      )
      .run(
        invoiceNo,
        customerId,
        req.user.id,
        req.user.name,
        shift ? shift.id : null,
        gross,
        totalDiscount,
        tax,
        total,
        paid,
        changeDue,
        method,
        'completed',
        text(body.note),
        createdAt
      );
    const saleId = saleInfo.lastInsertRowid;

    const insertItem = db.prepare(
      'INSERT INTO sale_items (sale_id, product_id, product_name, batch_id, quantity, unit_price, unit_cost, discount, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const line of lines) {
      insertItem.run(saleId, line.productId, line.productName, line.batchId, line.quantity, line.unitPrice, line.unitCost, line.discount, line.lineTotal);
      db.prepare('UPDATE product_batches SET quantity = quantity - ? WHERE id = ?').run(line.quantity, line.batchId);
      recordMovement(db, {
        productId: line.productId,
        batchId: line.batchId,
        type: 'sale',
        quantity: -line.quantity,
        balanceAfter: productStock(db, line.productId),
        reason: 'فاتورة ' + invoiceNo,
        refType: 'sale',
        refId: saleId,
        userId: req.user.id,
        userName: req.user.name
      });
    }

    if (paid > 0) {
      db.prepare('INSERT INTO sale_payments (sale_id, method, amount) VALUES (?, ?, ?)').run(saleId, method, paid);
    }

    const loyaltyEnabled = getSetting(db, 'loyalty_enabled', '1') === '1';
    if (customerId) {
      const dueAmount = round2(total - paid);
      if (dueAmount > 0) {
        db.prepare('UPDATE customers SET balance = balance + ? WHERE id = ?').run(dueAmount, customerId);
      }
      if (loyaltyEnabled) {
        const pointsPer = Number(getSetting(db, 'loyalty_points_per_egp', '1'));
        db.prepare('UPDATE customers SET points = points + ? WHERE id = ?').run(Math.floor(total * pointsPer) - pointsUsed, customerId);
      }
    }

    if (total >= 1000) {
      db.prepare('INSERT INTO notifications (title, body, link, level, created_at) VALUES (?, ?, ?, ?, ?)').run(
        'فاتورة كبيرة',
        'فاتورة ' + invoiceNo + ' بقيمة ' + total,
        '#/sales',
        'info',
        now()
      );
    }
    audit(db, req, 'sale', 'sale', saleId, 'فاتورة ' + invoiceNo + ' بقيمة ' + total);
    const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
    const saleItems = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId);
    res.status(201).json({ sale: sale, items: saleItems, warnings: warnings });
  });

  router.get('/api/sales/:id', requirePerm(db, 'sales.read'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const sale = db
      .prepare('SELECT s.*, c.name AS customer_name, c.phone AS customer_phone, c.balance AS customer_balance FROM sales s LEFT JOIN customers c ON c.id = s.customer_id WHERE s.id = ?')
      .get(id);
    if (!sale) fail('الفاتورة غير موجودة', 404);
    const items = db
      .prepare(
        'SELECT si.*, (SELECT COALESCE(SUM(ri.quantity), 0) FROM return_items ri WHERE ri.sale_item_id = si.id) AS returned_qty ' +
          'FROM sale_items si WHERE si.sale_id = ? ORDER BY si.id'
      )
      .all(id);
    const payments = db.prepare('SELECT * FROM sale_payments WHERE sale_id = ?').all(id);
    const returns = db.prepare('SELECT * FROM returns WHERE sale_id = ? ORDER BY id').all(id);
    const settings = {};
    for (const row of db.prepare('SELECT key, value FROM settings').all()) {
      settings[row.key] = row.value;
    }
    res.json({ sale: sale, items: items, payments: payments, returns: returns, settings: settings });
  });

  router.post('/api/sales/:id/void', requirePerm(db, 'sales.void'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(id);
    if (!sale) fail('الفاتورة غير موجودة', 404);
    if (sale.status !== 'completed') fail('الفاتورة ملغاة بالفعل');
    const reason = text((req.body || {}).reason) || 'إلغاء فاتورة';
    const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(id);
    for (const item of items) {
      if (!item.batch_id) continue;
      addStock(db, {
        productId: item.product_id,
        batchId: item.batch_id,
        quantity: item.quantity,
        type: 'void',
        reason: 'إلغاء فاتورة ' + sale.invoice_no,
        refType: 'sale',
        refId: id,
        userId: req.user.id,
        userName: req.user.name
      });
    }
    db.prepare("UPDATE sales SET status = 'voided', note = ? WHERE id = ?").run(reason, id);
    if (sale.customer_id) {
      const dueAmount = round2(Number(sale.total) - Number(sale.paid));
      if (dueAmount > 0) {
        db.prepare('UPDATE customers SET balance = balance - ? WHERE id = ?').run(dueAmount, sale.customer_id);
      }
    }
    audit(db, req, 'void', 'sale', id, 'إلغاء فاتورة ' + sale.invoice_no + ' — ' + reason);
    res.json({ ok: true, message: 'تم إلغاء الفاتورة وإرجاع المخزون' });
  });

  // الفواتير المعلقة
  router.get('/api/held-carts', requirePerm(db, 'sales.read'), function (req, res) {
    const carts = db.prepare('SELECT * FROM held_carts ORDER BY id DESC').all();
    const items = db.prepare('SELECT * FROM held_cart_items').all();
    for (const cart of carts) {
      cart.items = items.filter(function (item) {
        return item.cart_id === cart.id;
      });
    }
    res.json({ items: carts });
  });

  router.post('/api/held-carts', requirePerm(db, 'sales.write'), function (req, res) {
    const body = req.body || {};
    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length === 0) fail('لا توجد أصناف لتعليقها');
    let total = 0;
    for (const item of items) {
      total = total + Number(item.quantity) * Number(item.price || 0);
    }
    const info = db
      .prepare('INSERT INTO held_carts (label, customer_id, user_id, user_name, total, created_at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(text(body.label) || 'فاتورة معلقة', toInt(body.customer_id, 0) || null, req.user.id, req.user.name, round2(total), now());
    const cartId = info.lastInsertRowid;
    for (const item of items) {
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(toInt(item.product_id, 0));
      if (!product) continue;
      db.prepare('INSERT INTO held_cart_items (cart_id, product_id, product_name, quantity, unit_price) VALUES (?, ?, ?, ?, ?)').run(
        cartId,
        product.id,
        product.name,
        toInt(item.quantity, 1),
        round2(Number(item.price === undefined ? product.price : item.price))
      );
    }
    res.status(201).json({ id: cartId });
  });

  router.post('/api/held-carts/:id/resume', requirePerm(db, 'sales.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const cart = db.prepare('SELECT * FROM held_carts WHERE id = ?').get(id);
    if (!cart) fail('الفاتورة المعلقة غير موجودة', 404);
    const items = db.prepare('SELECT * FROM held_cart_items WHERE cart_id = ?').all(id);
    db.prepare('DELETE FROM held_carts WHERE id = ?').run(id);
    res.json({ cart: cart, items: items });
  });

  router.delete('/api/held-carts/:id', requirePerm(db, 'sales.write'), function (req, res) {
    db.prepare('DELETE FROM held_carts WHERE id = ?').run(toInt(req.params.id, 0));
    res.json({ ok: true });
  });

  // الورديات
  router.get('/api/shifts/current', requirePerm(db, 'sales.read'), function (req, res) {
    const shift = currentShift(db, req.user.id);
    if (!shift) {
      res.json({ shift: null });
      return;
    }
    shift.totals = shiftTotals(db, shift.id);
    res.json({ shift: shift });
  });

  router.post('/api/shifts/open', requirePerm(db, 'sales.write'), function (req, res) {
    const existing = currentShift(db, req.user.id);
    if (existing) fail('لديك وردية مفتوحة بالفعل');
    const openingCash = round2(Number((req.body || {}).opening_cash || 0));
    const info = db
      .prepare("INSERT INTO shifts (user_id, user_name, opened_at, opening_cash, status) VALUES (?, ?, ?, ?, 'open')")
      .run(req.user.id, req.user.name, now(), openingCash);
    audit(db, req, 'shift_open', 'shift', info.lastInsertRowid, 'فتح وردية برصيد ' + openingCash);
    res.status(201).json({ id: info.lastInsertRowid });
  });

  router.post('/api/shifts/close', requirePerm(db, 'sales.write'), function (req, res) {
    const shift = currentShift(db, req.user.id);
    if (!shift) fail('لا توجد وردية مفتوحة');
    const totals = shiftTotals(db, shift.id);
    const expected = round2(Number(shift.opening_cash) + totals.cash - totals.returns_total + totals.deposits - totals.withdrawals);
    const closing = round2(Number((req.body || {}).closing_cash || 0));
    db.prepare(
      "UPDATE shifts SET closed_at = ?, cash_sales = ?, card_sales = ?, wallet_sales = ?, credit_sales = ?, returns_total = ?, expected_cash = ?, closing_cash = ?, difference = ?, notes = ?, status = 'closed' WHERE id = ?"
    ).run(
      now(),
      totals.cash,
      totals.card,
      totals.wallet,
      totals.credit,
      totals.returns_total,
      expected,
      closing,
      round2(closing - expected),
      text((req.body || {}).notes),
      shift.id
    );
    audit(db, req, 'shift_close', 'shift', shift.id, 'إغلاق وردية، الفرق ' + round2(closing - expected));
    res.json({ expected_cash: expected, difference: round2(closing - expected), totals: totals });
  });

  router.get('/api/shifts', requirePerm(db, 'sales.read'), function (req, res) {
    const rows = db.prepare('SELECT * FROM shifts ORDER BY id DESC LIMIT 60').all();
    res.json({ items: rows });
  });

  return router;
};
