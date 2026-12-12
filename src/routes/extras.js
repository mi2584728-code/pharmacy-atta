// مسارات إضافية: مرتجعات الموردين، حركة الخزنة، تعديل الأسعار بالجملة،
// استيراد الأصناف، البحث الشامل، الجلسات، توثيق الـAPI، تنبيهات مؤجلة، تحليلات
const express = require('express');
const { now, today, addDays, round2, toInt, text, required, fail, nextNumber } = require('../util');
const { requirePerm, requireAuth, PERMISSIONS } = require('../auth');
const { audit } = require('../audit');
const { addStock, productStock } = require('../stock');
const { toCsv, sendCsv } = require('../csv');

function getSetting(db, key, fallback) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
  return row ? row.value : fallback;
}

module.exports = function extraRoutes(db, app) {
  const router = express.Router();

  // ---------- مرتجعات الموردين ----------
  router.get('/api/supplier-returns', requirePerm(db, 'purchases.read'), function (req, res) {
    const rows = db
      .prepare(
        'SELECT r.*, s.name AS supplier_name, (SELECT COUNT(*) FROM supplier_return_items i WHERE i.return_id = r.id) AS items_count ' +
          'FROM supplier_returns r JOIN suppliers s ON s.id = r.supplier_id ORDER BY r.id DESC LIMIT 100'
      )
      .all();
    res.json({ items: rows });
  });

  router.post('/api/supplier-returns', requirePerm(db, 'purchases.write'), function (req, res) {
    const body = req.body || {};
    const supplierId = toInt(body.supplier_id, 0);
    const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(supplierId);
    if (!supplier) fail('اختر موردًا صحيحًا');
    const reason = required(body.reason, 'سبب الإرجاع');
    const items = Array.isArray(body.items) ? body.items : [];
    if (items.length === 0) fail('أضف صنفًا واحدًا على الأقل للإرجاع');
    const lines = [];
    let total = 0;
    for (const item of items) {
      const quantity = toInt(item.quantity, 0);
      if (quantity <= 0) continue;
      const batch = db.prepare('SELECT * FROM product_batches WHERE id = ?').get(toInt(item.batch_id, 0));
      if (!batch) fail('التشغيلة غير موجودة');
      if (quantity > Number(batch.quantity)) fail('الكمية أكبر من المتاح في التشغيلة');
      const lineTotal = round2(quantity * Number(batch.cost));
      total = total + lineTotal;
      lines.push({ batch: batch, quantity: quantity, lineTotal: lineTotal });
    }
    if (lines.length === 0) fail('لم يتم تحديد كميات');
    total = round2(total);
    const returnNo = nextNumber(db, 'supplier_returns', 'return_no', 'SRET');
    const info = db
      .prepare('INSERT INTO supplier_returns (return_no, supplier_id, purchase_id, total, reason, user_id, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .run(returnNo, supplierId, toInt(body.purchase_id, 0) || null, total, reason, req.user.id, req.user.name, now());
    const returnId = info.lastInsertRowid;
    for (const line of lines) {
      db.prepare('INSERT INTO supplier_return_items (return_id, product_id, batch_id, quantity, cost, line_total) VALUES (?, ?, ?, ?, ?, ?)').run(
        returnId,
        line.batch.product_id,
        line.batch.id,
        line.quantity,
        line.batch.cost,
        line.lineTotal
      );
      db.prepare('UPDATE product_batches SET quantity = quantity - ? WHERE id = ?').run(line.quantity, line.batch.id);
      require('../stock').recordMovement(db, {
        productId: line.batch.product_id,
        batchId: line.batch.id,
        type: 'supplier_return',
        quantity: -line.quantity,
        balanceAfter: productStock(db, line.batch.product_id),
        reason: 'مرتجع مورد ' + returnNo,
        refType: 'supplier_return',
        refId: returnId,
        userId: req.user.id,
        userName: req.user.name
      });
    }
    audit(db, req, 'supplier_return', 'supplier', supplierId, 'مرتجع مورد ' + returnNo + ' بقيمة ' + total);
    res.status(201).json({ id: returnId, return_no: returnNo, total: total });
  });

  router.get('/api/supplier-returns/:id', requirePerm(db, 'purchases.read'), function (req, res) {
    const row = db
      .prepare('SELECT r.*, s.name AS supplier_name FROM supplier_returns r JOIN suppliers s ON s.id = r.supplier_id WHERE r.id = ?')
      .get(toInt(req.params.id, 0));
    if (!row) fail('المرتجع غير موجود', 404);
    const items = db
      .prepare('SELECT i.*, p.name AS product_name, b.batch_no, b.expiry_date FROM supplier_return_items i LEFT JOIN products p ON p.id = i.product_id LEFT JOIN product_batches b ON b.id = i.batch_id WHERE i.return_id = ?')
      .all(row.id);
    res.json({ supplier_return: row, items: items });
  });

  // ---------- حركة الخزنة داخل الوردية ----------
  router.get('/api/cash-movements', requireAuth(db), function (req, res) {
    const shift = db.prepare("SELECT * FROM shifts WHERE user_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1").get(req.user.id);
    const rows = shift ? db.prepare('SELECT * FROM cash_movements WHERE shift_id = ? ORDER BY id DESC').all(shift.id) : [];
    res.json({ shift: shift || null, items: rows });
  });

  router.post('/api/cash-movements', requirePerm(db, 'sales.write'), function (req, res) {
    const shift = db.prepare("SELECT * FROM shifts WHERE user_id = ? AND status = 'open' ORDER BY id DESC LIMIT 1").get(req.user.id);
    if (!shift) fail('افتح وردية أولًا');
    const type = text(req.body.type) === 'withdraw' ? 'withdraw' : 'deposit';
    const amount = round2(Number((req.body || {}).amount || 0));
    if (amount <= 0) fail('المبلغ لازم يكون أكبر من صفر');
    const reason = required((req.body || {}).reason, 'سبب الحركة');
    db.prepare('INSERT INTO cash_movements (shift_id, type, amount, reason, user_id, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      shift.id,
      type,
      amount,
      reason,
      req.user.id,
      req.user.name,
      now()
    );
    audit(db, req, 'cash_' + type, 'shift', shift.id, (type === 'deposit' ? 'إيداع ' : 'سحب ') + amount + ' — ' + reason);
    res.status(201).json({ ok: true });
  });

  // ---------- تعديل الأسعار بالجملة ----------
  function bulkPricePlan(body) {
    const categoryId = toInt(body.category_id, 0);
    const percent = Number(body.percent || 0);
    const target = text(body.target) === 'cost' ? 'cost' : 'price';
    const conditions = ['active = 1'];
    const params = [];
    if (categoryId > 0) {
      conditions.push('category_id = ?');
      params.push(categoryId);
    }
    const products = db.prepare('SELECT id, name, price, cost FROM products WHERE ' + conditions.join(' AND ')).all(params);
    const changes = [];
    for (const product of products) {
      const current = Number(product[target]);
      const updated = round2(current + (current * percent) / 100);
      changes.push({ id: product.id, name: product.name, old_value: current, new_value: updated });
    }
    return { target: target, percent: percent, changes: changes };
  }

  router.post('/api/products/bulk-price/preview', requirePerm(db, 'products.write'), function (req, res) {
    const plan = bulkPricePlan(req.body || {});
    res.json({ target: plan.target, percent: plan.percent, count: plan.changes.length, sample: plan.changes.slice(0, 10) });
  });

  router.post('/api/products/bulk-price', requirePerm(db, 'products.write'), function (req, res) {
    const plan = bulkPricePlan(req.body || {});
    const column = plan.target === 'cost' ? 'cost' : 'price';
    const update = db.prepare('UPDATE products SET ' + column + ' = ?, updated_at = ? WHERE id = ?');
    const history = db.prepare('INSERT INTO price_history (product_id, field, old_value, new_value, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?)');
    for (const change of plan.changes) {
      update.run(change.new_value, now(), change.id);
      history.run(change.id, column, change.old_value, change.new_value, req.user.name, now());
    }
    audit(db, req, 'bulk_price', 'product', null, 'تعديل ' + plan.target + ' بنسبة ' + plan.percent + '% على ' + plan.changes.length + ' صنف');
    res.json({ updated: plan.changes.length });
  });

  // ---------- استيراد الأصناف من CSV ----------
  router.post('/api/products/import', requirePerm(db, 'products.write'), function (req, res) {
    const body = req.body || {};
    const raw = String(body.csv || '').trim();
    if (raw === '') fail('الصق بيانات CSV أولًا');
    const dryRun = body.dry_run === true;
    const lines = raw.split(/\r?\n/).filter(function (line) {
      return line.trim() !== '';
    });
    const created = [];
    const skipped = [];
    let index = 0;
    for (const line of lines) {
      index = index + 1;
      if (index === 1 && /name|اسم/i.test(line) && !/\d/.test(line)) continue;
      const cells = line.split(',').map(function (cell) {
        return cell.trim().replace(/^"|"$/g, '');
      });
      const name = cells[0] || '';
      const price = Number(cells[2] || 0);
      if (name === '' || price <= 0) {
        skipped.push({ line: index, reason: 'اسم أو سعر غير صحيح' });
        continue;
      }
      const barcode = cells[1] || '';
      if (barcode !== '') {
        const existing = db.prepare('SELECT id FROM products WHERE barcode = ?').get(barcode);
        if (existing) {
          skipped.push({ line: index, reason: 'الباركود موجود' });
          continue;
        }
      }
      created.push({
        name: name,
        barcode: barcode,
        price: round2(price),
        cost: round2(Number(cells[3] || 0)),
        min_stock: toInt(cells[4], 5),
        unit: cells[5] || 'علبة',
        quantity: toInt(cells[6], 0),
        expiry_date: cells[7] || addDays(today(), 720)
      });
    }
    if (dryRun) {
      res.json({ dry_run: true, will_create: created.length, skipped: skipped, sample: created.slice(0, 10) });
      return;
    }
    const insert = db.prepare(
      'INSERT INTO products (name, scientific_name, barcode, sku, category_id, unit, pack_size, cost, price, min_stock, shelf, requires_prescription, active, created_at, updated_at) VALUES (?, ?, ?, ?, NULL, ?, 1, ?, ?, ?, ?, 0, 1, ?, ?)'
    );
    const updateBarcode = db.prepare('UPDATE products SET barcode = ? WHERE id = ?');
    const makeBarcode = require('../util').makeBarcode;
    for (const row of created) {
      const info = insert.run(row.name, '', row.barcode === '' ? null : row.barcode, 'P' + Date.now().toString().slice(-6) + index, row.unit, row.cost, row.price, row.min_stock, 'رف مستورد', now(), now());
      const id = info.lastInsertRowid;
      if (row.barcode === '') updateBarcode.run(makeBarcode(id), id);
      if (row.quantity > 0) {
        const batch = db.prepare('INSERT INTO product_batches (product_id, batch_no, expiry_date, quantity, cost, created_at) VALUES (?, ?, ?, 0, ?, ?)').run(id, 'IMP1', row.expiry_date, row.cost, now());
        addStock(db, {
          productId: id,
          batchId: batch.lastInsertRowid,
          quantity: row.quantity,
          type: 'initial',
          reason: 'استيراد من CSV',
          refType: 'import',
          userId: req.user.id,
          userName: req.user.name
        });
      }
      index = index + 1;
    }
    audit(db, req, 'import', 'product', null, 'استيراد ' + created.length + ' صنف من CSV');
    res.json({ created: created.length, skipped: skipped });
  });

  // ---------- البحث الشامل ----------
  router.get('/api/search', requireAuth(db), function (req, res) {
    const term = text(req.query.q);
    if (term.length < 2) {
      res.json({ products: [], customers: [], sales: [], suppliers: [] });
      return;
    }
    const like = '%' + term + '%';
    const products = db
      .prepare('SELECT id, name, price, barcode FROM products WHERE active = 1 AND (name LIKE ? OR scientific_name LIKE ? OR barcode LIKE ?) LIMIT 6')
      .all(like, like, like);
    const customers = db.prepare('SELECT id, name, phone, balance FROM customers WHERE name LIKE ? OR phone LIKE ? LIMIT 5').all(like, like);
    const sales = db.prepare('SELECT id, invoice_no, total, created_at FROM sales WHERE invoice_no LIKE ? ORDER BY id DESC LIMIT 5').all(like);
    const suppliers = db.prepare('SELECT id, name, phone FROM suppliers WHERE name LIKE ? OR phone LIKE ? LIMIT 5').all(like, like);
    res.json({ products: products, customers: customers, sales: sales, suppliers: suppliers });
  });

  // ---------- الجلسات ----------
  router.get('/api/sessions', requirePerm(db, 'users.read'), function (req, res) {
    const rows = db
      .prepare('SELECT s.token, s.created_at, s.expires_at, u.name, u.username FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.expires_at > ? ORDER BY s.created_at DESC')
      .all(now());
    const items = rows.map(function (row) {
      return {
        token_tail: row.token.slice(-6),
        name: row.name,
        username: row.username,
        created_at: row.created_at,
        expires_at: row.expires_at
      };
    });
    res.json({ items: items });
  });

  router.post('/api/sessions/logout-all', requirePerm(db, 'users.write'), function (req, res) {
    const result = db.prepare('DELETE FROM sessions').run();
    audit(db, req, 'logout_all', 'session', null, 'إلغاء كل الجلسات: ' + result.changes);
    res.json({ deleted: result.changes });
  });

  // ---------- تنبيهات مؤجلة ----------
  router.post('/api/alerts/dismiss', requireAuth(db), function (req, res) {
    const key = required((req.body || {}).alert_key, 'نوع التنبيه');
    const days = Math.min(365, Math.max(1, toInt((req.body || {}).days, 7)));
    db.prepare('INSERT INTO alert_dismissals (alert_key, until_date, user_id, user_name, created_at) VALUES (?, ?, ?, ?, ?)').run(
      key,
      addDays(today(), days),
      req.user.id,
      req.user.name,
      now()
    );
    audit(db, req, 'dismiss_alert', 'alert', null, 'تأجيل تنبيه ' + key + ' لمدة ' + days + ' يوم');
    res.json({ ok: true, until: addDays(today(), days) });
  });

  router.get('/api/alerts/dismissals', requireAuth(db), function (req, res) {
    const rows = db.prepare('SELECT * FROM alert_dismissals WHERE until_date >= ? ORDER BY id DESC').all(today());
    res.json({ items: rows });
  });

  // ---------- تحليلات ----------
  router.get('/api/reports/abc', requirePerm(db, 'reports.read'), function (req, res) {
    const from = text(req.query.from) || today().slice(0, 8) + '01';
    const to = text(req.query.to) || today();
    const rows = db
      .prepare(
        'SELECT si.product_id, si.product_name AS name, SUM(si.quantity) AS quantity, SUM(si.line_total) AS revenue FROM sale_items si JOIN sales s ON s.id = si.sale_id ' +
          "WHERE s.status = 'completed' AND s.created_at >= ? AND s.created_at <= ? GROUP BY si.product_id ORDER BY revenue DESC"
      )
      .all(from + ' 00:00:00', to + ' 23:59:59');
    let total = 0;
    for (const row of rows) {
      total = total + Number(row.revenue);
    }
    let cumulative = 0;
    const result = [];
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i];
      cumulative = cumulative + Number(row.revenue);
      const share = total > 0 ? (cumulative / total) * 100 : 0;
      let grade = 'C';
      if (share <= 70) grade = 'A';
      else if (share <= 90) grade = 'B';
      result.push({
        rank: i + 1,
        name: row.name,
        quantity: Number(row.quantity),
        revenue: round2(Number(row.revenue)),
        cumulative_share: round2(share),
        grade: grade
      });
    }
    res.json({ from: from, to: to, total: round2(total), rows: result.slice(0, 200) });
  });

  router.get('/api/reports/turnover', requirePerm(db, 'reports.read'), function (req, res) {
    const days = Math.min(365, Math.max(7, toInt(req.query.days, 90)));
    const from = addDays(today(), -days);
    const rows = db
      .prepare(
        'SELECT p.id, p.name, COALESCE((SELECT SUM(b.quantity) FROM product_batches b WHERE b.product_id = p.id), 0) AS stock, ' +
          '(SELECT COALESCE(SUM(si.quantity), 0) FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE si.product_id = p.id AND s.status = ? AND s.created_at >= ?) AS sold ' +
          'FROM products p WHERE p.active = 1 ORDER BY sold DESC LIMIT 100'
      )
      .all('completed', from + ' 00:00:00')
      .map(function (row) {
        const sold = Number(row.sold);
        const stock = Number(row.stock);
        const perDay = sold / days;
        return {
          id: row.id,
          name: row.name,
          sold: sold,
          stock: stock,
          per_day: Math.round(perDay * 100) / 100,
          days_of_stock: perDay > 0 ? Math.round(stock / perDay) : null,
          turnover: stock > 0 ? Math.round((sold / stock) * 100) / 100 : null
        };
      });
    res.json({ days: days, rows: rows });
  });

  router.get('/api/reports/top-customers', requirePerm(db, 'reports.read'), function (req, res) {
    const rows = db
      .prepare(
        "SELECT c.id, c.name, c.phone, COUNT(s.id) AS invoices, COALESCE(SUM(s.total), 0) AS total, c.points, c.balance FROM customers c LEFT JOIN sales s ON s.customer_id = c.id AND s.status = 'completed' GROUP BY c.id ORDER BY total DESC LIMIT 20"
      )
      .all()
      .map(function (row) {
        return {
          id: row.id,
          name: row.name,
          phone: row.phone,
          invoices: Number(row.invoices),
          total: round2(Number(row.total)),
          points: Number(row.points),
          balance: round2(Number(row.balance))
        };
      });
    res.json({ rows: rows });
  });

  router.get('/api/reports/supplier-performance', requirePerm(db, 'reports.read'), function (req, res) {
    const rows = db
      .prepare(
        "SELECT s.id, s.name, COUNT(pu.id) AS orders, COALESCE(SUM(pu.total), 0) AS total, COALESCE(SUM(pu.paid), 0) AS paid, " +
          "COALESCE(AVG(julianday(pu.received_at) - julianday(pu.created_at)), 0) AS lead_days " +
          "FROM suppliers s LEFT JOIN purchases pu ON pu.supplier_id = s.id AND pu.status = 'received' GROUP BY s.id ORDER BY total DESC"
      )
      .all()
      .map(function (row) {
        return {
          id: row.id,
          name: row.name,
          orders: Number(row.orders),
          total: round2(Number(row.total)),
          due: round2(Number(row.total) - Number(row.paid)),
          lead_days: Math.round(Number(row.lead_days) * 10) / 10
        };
      });
    res.json({ rows: rows });
  });

  router.get('/api/reports/monthly-comparison', requirePerm(db, 'reports.read'), function (req, res) {
    const rows = db
      .prepare(
        "SELECT substr(created_at, 1, 7) AS month, COUNT(*) AS invoices, COALESCE(SUM(total), 0) AS total FROM sales WHERE status = 'completed' GROUP BY month ORDER BY month DESC LIMIT 12"
      )
      .all()
      .map(function (row) {
        return { month: row.month, invoices: Number(row.invoices), total: round2(Number(row.total)) };
      });
    res.json({ rows: rows.reverse() });
  });

  // ---------- أمر شراء تلقائي من النواقص ----------
  router.post('/api/purchases/from-low-stock', requirePerm(db, 'purchases.write'), function (req, res) {
    const supplierId = toInt((req.body || {}).supplier_id, 0);
    const supplier = db.prepare('SELECT * FROM suppliers WHERE id = ?').get(supplierId);
    if (!supplier) fail('اختر موردًا صحيحًا');
    const low = db
      .prepare(
        'SELECT p.id, p.name, p.cost, p.min_stock, COALESCE((SELECT SUM(b.quantity) FROM product_batches b WHERE b.product_id = p.id), 0) AS stock FROM products p WHERE p.active = 1'
      )
      .all()
      .filter(function (row) {
        return Number(row.stock) <= Number(row.min_stock);
      });
    if (low.length === 0) fail('لا توجد أصناف تحت الحد الأدنى');
    const info = db
      .prepare('INSERT INTO purchases (supplier_id, invoice_no, status, subtotal, total, paid, notes, user_id, user_name, created_at) VALUES (?, ?, ?, 0, 0, 0, ?, ?, ?, ?)')
      .run(supplierId, 'AUTO-' + Date.now().toString().slice(-6), 'draft', 'طلب تلقائي من النواقص', req.user.id, req.user.name, now());
    const purchaseId = info.lastInsertRowid;
    const insertItem = db.prepare(
      'INSERT INTO purchase_items (purchase_id, product_id, product_name, quantity, cost, expiry_date, batch_no) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    let total = 0;
    for (const row of low) {
      const quantity = Math.max(1, Number(row.min_stock) * 2 - Number(row.stock));
      total = total + quantity * Number(row.cost);
      insertItem.run(purchaseId, row.id, row.name, quantity, Number(row.cost), addDays(today(), 720), 'AUTO');
    }
    db.prepare('UPDATE purchases SET subtotal = ?, total = ? WHERE id = ?').run(round2(total), round2(total), purchaseId);
    audit(db, req, 'create', 'purchase', purchaseId, 'طلب تلقائي من النواقص: ' + low.length + ' صنف');
    res.status(201).json({ id: purchaseId, items: low.length, total: round2(total) });
  });

  // ---------- نسخ صنف ----------
  router.post('/api/products/:id/duplicate', requirePerm(db, 'products.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
    if (!product) fail('الصنف غير موجود', 404);
    const info = db
      .prepare(
        'INSERT INTO products (name, scientific_name, barcode, sku, category_id, unit, pack_size, cost, price, min_stock, shelf, requires_prescription, image_url, active, created_at, updated_at) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)'
      )
      .run(
        product.name + ' (نسخة)',
        product.scientific_name,
        'P' + Date.now().toString().slice(-6),
        product.category_id,
        product.unit,
        product.pack_size,
        product.cost,
        product.price,
        product.min_stock,
        product.shelf,
        product.requires_prescription,
        product.image_url,
        now(),
        now()
      );
    const newId = info.lastInsertRowid;
    db.prepare('UPDATE products SET barcode = ? WHERE id = ?').run(require('../util').makeBarcode(newId), newId);
    audit(db, req, 'duplicate', 'product', newId, 'نسخ صنف من ' + product.name);
    res.status(201).json({ id: newId });
  });

  // ---------- إعدام كل التشغيلات المنتهية ----------
  router.post('/api/batches/destroy-expired', requirePerm(db, 'inventory.write'), function (req, res) {
    const batches = db.prepare("SELECT * FROM product_batches WHERE quantity > 0 AND expiry_date < date('now', 'localtime')").all();
    let totalQuantity = 0;
    for (const batch of batches) {
      db.prepare('UPDATE product_batches SET quantity = 0 WHERE id = ?').run(batch.id);
      require('../stock').recordMovement(db, {
        productId: batch.product_id,
        batchId: batch.id,
        type: 'damage',
        quantity: -Number(batch.quantity),
        balanceAfter: productStock(db, batch.product_id),
        reason: 'إعدام جماعي للمنتهي',
        refType: 'batch',
        refId: batch.id,
        userId: req.user.id,
        userName: req.user.name
      });
      totalQuantity = totalQuantity + Number(batch.quantity);
    }
    audit(db, req, 'damage', 'batch', null, 'إعدام جماعي: ' + batches.length + ' تشغيلة');
    res.json({ batches: batches.length, quantity: totalQuantity });
  });

  // ---------- نسخة JSON كاملة ----------
  router.get('/api/backup/json/full', requirePerm(db, 'settings.write'), function (req, res) {
    const tables = ['products', 'categories', 'customers', 'suppliers', 'sales', 'sale_items', 'purchases', 'purchase_items', 'product_batches', 'stock_movements', 'returns', 'return_items', 'shifts', 'expenses', 'settings'];
    const dump = { exported_at: now(), version: getSetting(db, 'version', '1.0.0'), tables: {} };
    for (const table of tables) {
      dump.tables[table] = db.prepare('SELECT * FROM ' + table).all();
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="pharmacy-backup.json"');
    res.send(JSON.stringify(dump, null, 2));
  });

  // ---------- إلغاء تأجيل تنبيه ----------
  router.delete('/api/alerts/dismiss/:key', requireAuth(db), function (req, res) {
    db.prepare('DELETE FROM alert_dismissals WHERE alert_key = ?').run(String(req.params.key));
    res.json({ ok: true });
  });

  // ---------- نشاط المستخدمين ----------
  router.get('/api/users/activity', requirePerm(db, 'users.read'), function (req, res) {
    const rows = db
      .prepare(
        "SELECT u.id, u.name, u.username, COUNT(s.id) AS invoices, COALESCE(SUM(s.total), 0) AS total FROM users u LEFT JOIN sales s ON s.user_id = u.id AND s.status = 'completed' GROUP BY u.id ORDER BY total DESC"
      )
      .all()
      .map(function (row) {
        return { id: row.id, name: row.name, username: row.username, invoices: Number(row.invoices), total: round2(Number(row.total)) };
      });
    res.json({ rows: rows });
  });

  // ---------- توثيق الـAPI ----------
  router.get('/api/docs', requireAuth(db), function (req, res) {
    const routes = [];
    function walk(stack) {
      for (const layer of stack) {
        if (layer.route) {
          const path = layer.route.path;
          if (typeof path === 'string' && path.indexOf('/api/') === 0) {
            const methods = Object.keys(layer.route.methods).map(function (method) {
              return method.toUpperCase();
            });
            routes.push({ path: path, methods: methods });
          }
        } else if (layer.handle && layer.handle.stack) {
          walk(layer.handle.stack);
        }
      }
    }
    walk(app._router && app._router.stack ? app._router.stack : []);
    routes.sort(function (a, b) {
      return a.path < b.path ? -1 : 1;
    });
    res.json({ count: routes.length, permissions: PERMISSIONS, routes: routes });
  });

  return router;
};
