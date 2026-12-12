// مسارات الإدارة: المستخدمون والأدوار والإعدادات والتنبيهات والسجل
const express = require('express');
const { now, today, addDays, round2, toInt, text, required, fail } = require('../util');
const { PERMISSIONS, hashPassword, requirePerm, requireAuth } = require('../auth');
const { audit } = require('../audit');
const { toCsv, sendCsv } = require('../csv');
const { seedDatabase } = require('../seed');

const ALLOWED_SETTINGS = [
  'pharmacy_name',
  'pharmacy_phone',
  'pharmacy_address',
  'currency',
  'tax_rate',
  'expiry_alert_days',
  'invoice_prefix',
  'return_prefix',
  'receipt_footer',
  'loyalty_enabled',
  'loyalty_points_per_egp',
  'loyalty_point_value',
  'default_min_stock',
  'language'
];

const BACKUP_TABLES = {
  products: 'SELECT id, name, scientific_name, barcode, sku, cost, price, min_stock, unit, active FROM products',
  customers: 'SELECT id, name, phone, address, balance, points, active FROM customers',
  suppliers: 'SELECT id, name, contact_person, phone, email, address, tax_number, active FROM suppliers',
  sales: 'SELECT id, invoice_no, customer_id, user_name, subtotal, discount, tax, total, paid, payment_method, status, created_at FROM sales',
  purchases: 'SELECT id, supplier_id, invoice_no, status, total, paid, created_at FROM purchases',
  batches: 'SELECT id, product_id, batch_no, expiry_date, quantity, cost FROM product_batches',
  categories: 'SELECT id, name, description FROM categories',
  users: 'SELECT id, name, username, role_id, phone, active, last_login_at FROM users',
  sale_items: 'SELECT id, sale_id, product_name, quantity, unit_price, unit_cost, discount, line_total FROM sale_items',
  purchase_items: 'SELECT id, purchase_id, product_name, quantity, cost, expiry_date, batch_no FROM purchase_items',
  returns: 'SELECT id, return_no, sale_id, customer_id, total, refund_method, reason, created_at FROM returns',
  shifts: 'SELECT id, user_name, opened_at, closed_at, opening_cash, cash_sales, expected_cash, closing_cash, difference FROM shifts',
  expenses: 'SELECT id, title, category, amount, created_at FROM expenses',
  supplier_payments: 'SELECT id, supplier_id, amount, method, created_at FROM supplier_payments',
  customer_payments: 'SELECT id, customer_id, amount, method, created_at FROM customer_payments',
  audit_log: 'SELECT id, user_name, action, entity, details, created_at FROM audit_log',
  held_carts: 'SELECT id, label, total, created_at FROM held_carts',
  settings: 'SELECT key, value FROM settings',
  movements: 'SELECT id, product_id, batch_id, type, quantity, balance_after, reason, user_name, created_at FROM stock_movements'
};

function buildAlerts(db) {
  const settings = {};
  for (const row of db.prepare('SELECT key, value FROM settings').all()) {
    settings[row.key] = row.value;
  }
  const alertDays = Number(settings.expiry_alert_days || 90);
  const groups = [];

  const outOfStock = db
    .prepare(
      'SELECT p.id, p.name, p.unit, p.min_stock FROM products p WHERE p.active = 1 AND COALESCE((SELECT SUM(b.quantity) FROM product_batches b WHERE b.product_id = p.id), 0) = 0 ORDER BY p.name LIMIT 50'
    )
    .all();
  groups.push({ type: 'out_of_stock', level: 'danger', title: 'أصناف نفدت من المخزون', link: '#/products?stock=out', count: outOfStock.length, items: outOfStock });

  const lowStock = db
    .prepare(
      'SELECT p.id, p.name, p.min_stock, COALESCE((SELECT SUM(b.quantity) FROM product_batches b WHERE b.product_id = p.id), 0) AS stock FROM products p WHERE p.active = 1 AND COALESCE((SELECT SUM(b.quantity) FROM product_batches b WHERE b.product_id = p.id), 0) > 0 AND COALESCE((SELECT SUM(b.quantity) FROM product_batches b WHERE b.product_id = p.id), 0) <= p.min_stock ORDER BY stock ASC LIMIT 50'
    )
    .all();
  groups.push({ type: 'low_stock', level: 'warning', title: 'أصناف تحت الحد الأدنى', link: '#/products?stock=low', count: lowStock.length, items: lowStock });

  const expiring = db
    .prepare(
      "SELECT p.id, p.name, b.batch_no, b.expiry_date, b.quantity, CAST(julianday(b.expiry_date) - julianday(date('now', 'localtime')) AS INTEGER) AS days_left FROM product_batches b JOIN products p ON p.id = b.product_id WHERE b.quantity > 0 AND b.expiry_date >= date('now', 'localtime') AND b.expiry_date <= ? ORDER BY b.expiry_date ASC LIMIT 50"
    )
    .all(addDays(today(), alertDays));
  groups.push({ type: 'expiring', level: 'warning', title: 'تشغيلات قاربت على الانتهاء', link: '#/batches?status=expiring', count: expiring.length, items: expiring });

  const expired = db
    .prepare(
      "SELECT p.id, p.name, b.batch_no, b.expiry_date, b.quantity FROM product_batches b JOIN products p ON p.id = b.product_id WHERE b.quantity > 0 AND b.expiry_date < date('now', 'localtime') ORDER BY b.expiry_date ASC LIMIT 50"
    )
    .all();
  groups.push({ type: 'expired', level: 'danger', title: 'تشغيلات منتهية لا بد من إعدامها', link: '#/batches?status=expired', count: expired.length, items: expired });

  const supplierDue = db
    .prepare(
      "SELECT s.id, s.name, COALESCE((SELECT SUM(total - paid) FROM purchases pu WHERE pu.supplier_id = s.id AND pu.status = 'received'), 0) - COALESCE((SELECT SUM(amount) FROM supplier_payments sp WHERE sp.supplier_id = s.id), 0) AS balance FROM suppliers s WHERE s.active = 1"
    )
    .all()
    .filter(function (row) {
      return Number(row.balance) > 0;
    });
  groups.push({ type: 'supplier_due', level: 'info', title: 'مستحقات للموردين', link: '#/suppliers', count: supplierDue.length, items: supplierDue });

  const customerDue = db
    .prepare('SELECT id, name, phone, balance FROM customers WHERE balance > 0 ORDER BY balance DESC LIMIT 50')
    .all();
  groups.push({ type: 'customer_due', level: 'info', title: 'أرصدة آجلة على العملاء', link: '#/customers', count: customerDue.length, items: customerDue });

  const overdue = db
    .prepare(
      "SELECT c.id, c.name, c.phone, c.balance, MIN(s.created_at) AS oldest FROM customers c JOIN sales s ON s.customer_id = c.id WHERE c.balance > 0 AND s.status = 'completed' AND s.payment_method = 'credit' GROUP BY c.id HAVING oldest <= ? ORDER BY c.balance DESC LIMIT 50"
    )
    .all(addDays(today(), -30));
  groups.push({ type: 'customer_overdue', level: 'warning', title: 'آجل متأخر أكثر من ٣٠ يومًا', link: '#/customers', count: overdue.length, items: overdue });

  const dismissed = db.prepare('SELECT alert_key FROM alert_dismissals WHERE until_date >= ?').all(today()).map(function (row) {
    return row.alert_key;
  });
  const visible = groups.filter(function (group) {
    return group.count > 0 && dismissed.indexOf(group.type) < 0;
  });
  const total = visible.reduce(function (sum, group) {
    return sum + group.count;
  }, 0);
  return { groups: groups, visible: visible, dismissed: dismissed, total: total, expiry_alert_days: alertDays };
}

module.exports = function adminRoutes(db) {
  const router = express.Router();

  router.get('/api/alerts', requireAuth(db), function (req, res) {
    res.json(buildAlerts(db));
  });


  router.get('/api/public-settings', requireAuth(db), function (req, res) {
    const keys = ['pharmacy_name', 'pharmacy_phone', 'pharmacy_address', 'currency', 'tax_rate', 'expiry_alert_days', 'loyalty_enabled', 'loyalty_point_value', 'ui_direction', 'version'];
    const settings = {};
    for (const key of keys) {
      const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(key);
      settings[key] = row ? row.value : '';
    }
    res.json({ settings: settings });
  });

  router.get('/api/users', requirePerm(db, 'users.read'), function (req, res) {
    const rows = db
      .prepare(
        'SELECT u.id, u.name, u.username, u.phone, u.active, u.last_login_at, u.created_at, r.title_ar AS role_title, r.name AS role, u.role_id FROM users u JOIN roles r ON r.id = u.role_id ORDER BY u.id'
      )
      .all();
    const roles = db.prepare('SELECT * FROM roles ORDER BY id').all();
    res.json({ items: rows, roles: roles });
  });

  router.post('/api/users', requirePerm(db, 'users.write'), function (req, res) {
    const body = req.body || {};
    const name = required(body.name, 'اسم المستخدم');
    const username = required(body.username, 'اسم الدخول');
    const password = String(body.password || '');
    if (password.length < 6) fail('كلمة المرور لازم تكون ٦ أحرف على الأقل');
    const existing = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (existing) fail('اسم الدخول مستخدم بالفعل');
    const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(toInt(body.role_id, 0));
    if (!role) fail('اختر دورًا صحيحًا');
    const info = db
      .prepare('INSERT INTO users (name, username, password_hash, role_id, phone, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)')
      .run(name, username, hashPassword(password), role.id, text(body.phone), now());
    audit(db, req, 'create', 'user', info.lastInsertRowid, 'إضافة مستخدم: ' + name);
    res.status(201).json({ id: info.lastInsertRowid });
  });

  router.put('/api/users/:id', requirePerm(db, 'users.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!user) fail('المستخدم غير موجود', 404);
    const body = req.body || {};
    const active = body.active === undefined ? Number(user.active) : body.active ? 1 : 0;
    if (id === req.user.id && active === 0) fail('لا يمكنك تعطيل حسابك');
    const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(toInt(body.role_id, user.role_id));
    if (!role) fail('الدور غير موجود');
    if (active === 0 && role.name === 'admin') {
      const admins = db.prepare("SELECT COUNT(*) AS total FROM users u JOIN roles r ON r.id = u.role_id WHERE r.name = 'admin' AND u.active = 1 AND u.id <> ?").get(id);
      if (Number(admins.total) === 0) fail('لا يمكن تعطيل آخر مدير نشط');
    }
    db.prepare('UPDATE users SET name = ?, phone = ?, role_id = ?, active = ? WHERE id = ?').run(
      required(body.name || user.name, 'اسم المستخدم'),
      text(body.phone || user.phone),
      role.id,
      active,
      id
    );
    audit(db, req, 'update', 'user', id, 'تعديل مستخدم');
    res.json({ ok: true });
  });

  router.delete('/api/users/:id', requirePerm(db, 'users.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    if (id === req.user.id) fail('لا يمكنك حذف حسابك');
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!user) fail('المستخدم غير موجود', 404);
    const movements = db.prepare('SELECT COUNT(*) AS total FROM stock_movements WHERE user_id = ?').get(id);
    const sales = db.prepare('SELECT COUNT(*) AS total FROM sales WHERE user_id = ?').get(id);
    if (Number(movements.total) > 0 || Number(sales.total) > 0) {
      db.prepare('UPDATE users SET active = 0 WHERE id = ?').run(id);
      audit(db, req, 'deactivate', 'user', id, 'تعطيل مستخدم له حركات');
      res.json({ ok: true, message: 'تم تعطيل المستخدم لأن له حركات مسجلة' });
      return;
    }
    db.prepare('DELETE FROM users WHERE id = ?').run(id);
    audit(db, req, 'delete', 'user', id, 'حذف مستخدم');
    res.json({ ok: true, message: 'تم حذف المستخدم' });
  });

  router.post('/api/users/:id/reset-password', requirePerm(db, 'users.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
    if (!user) fail('المستخدم غير موجود', 404);
    const password = String((req.body || {}).password || '');
    if (password.length < 6) fail('كلمة المرور لازم تكون ٦ أحرف على الأقل');
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(password), id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
    audit(db, req, 'reset_password', 'user', id, 'إعادة تعيين كلمة مرور');
    res.json({ ok: true, message: 'تم تحديث كلمة المرور' });
  });

  router.get('/api/roles', requirePerm(db, 'users.read'), function (req, res) {
    const roles = db.prepare('SELECT * FROM roles ORDER BY id').all();
    for (const role of roles) {
      role.permissions = db.prepare('SELECT permission FROM role_permissions WHERE role_id = ?').all(role.id).map(function (row) {
        return row.permission;
      });
      role.users_count = Number(db.prepare('SELECT COUNT(*) AS total FROM users WHERE role_id = ?').get(role.id).total);
    }
    res.json({ roles: roles, all_permissions: PERMISSIONS });
  });

  router.put('/api/roles/:id/permissions', requirePerm(db, 'users.write'), function (req, res) {
    const id = toInt(req.params.id, 0);
    const role = db.prepare('SELECT * FROM roles WHERE id = ?').get(id);
    if (!role) fail('الدور غير موجود', 404);
    const requested = Array.isArray((req.body || {}).permissions) ? req.body.permissions : [];
    const clean = requested.filter(function (permission) {
      return PERMISSIONS.indexOf(permission) >= 0;
    });
    db.prepare('DELETE FROM role_permissions WHERE role_id = ?').run(id);
    const insert = db.prepare('INSERT INTO role_permissions (role_id, permission) VALUES (?, ?)');
    for (const permission of clean) {
      insert.run(id, permission);
    }
    audit(db, req, 'update', 'role', id, 'تعديل صلاحيات ' + role.title_ar);
    res.json({ ok: true, permissions: clean });
  });

  router.get('/api/settings', requirePerm(db, 'settings.read'), function (req, res) {
    const settings = {};
    for (const row of db.prepare('SELECT key, value FROM settings').all()) {
      settings[row.key] = row.value;
    }
    res.json({ settings: settings });
  });

  router.put('/api/settings', requirePerm(db, 'settings.write'), function (req, res) {
    const body = req.body || {};
    const update = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value');
    const changed = [];
    for (const key of Object.keys(body)) {
      if (ALLOWED_SETTINGS.indexOf(key) < 0) continue;
      update.run(key, String(body[key]));
      changed.push(key);
    }
    audit(db, req, 'update', 'settings', null, 'تعديل الإعدادات: ' + changed.join(', '));
    res.json({ ok: true, changed: changed });
  });

  router.get('/api/audit', requirePerm(db, 'audit.read'), function (req, res) {
    const page = Math.max(1, toInt(req.query.page, 1));
    const perPage = Math.min(200, Math.max(10, toInt(req.query.per_page, 40)));
    const search = text(req.query.search);
    const conditions = ['1 = 1'];
    const params = [];
    if (search !== '') {
      conditions.push('(user_name LIKE ? OR action LIKE ? OR details LIKE ?)');
      const like = '%' + search + '%';
      params.push(like, like, like);
    }
    const where = ' WHERE ' + conditions.join(' AND ');
    const totalRow = db.prepare('SELECT COUNT(*) AS total FROM audit_log' + where).get(params);
    const items = db
      .prepare('SELECT * FROM audit_log' + where + ' ORDER BY id DESC LIMIT ? OFFSET ?')
      .all(params.concat([perPage, (page - 1) * perPage]));
    res.json({ items: items, total: Number(totalRow.total), page: page, pages: Math.ceil(Number(totalRow.total) / perPage) });
  });

  router.get('/api/admin/info', requirePerm(db, 'settings.read'), function (req, res) {
    const tables = [
      'users',
      'products',
      'product_batches',
      'sales',
      'sale_items',
      'returns',
      'purchases',
      'customers',
      'suppliers',
      'stock_movements',
      'expenses',
      'audit_log'
    ];
    const counts = {};
    for (const table of tables) {
      counts[table] = Number(db.prepare('SELECT COUNT(*) AS total FROM ' + table).get().total);
    }
    const version = db.prepare("SELECT value FROM settings WHERE key = 'version'").get();
    res.json({
      version: version ? version.value : '1.0.0',
      boot_time: global.bootTime || now(),
      server_time: now(),
      counts: counts,
      node: process.version
    });
  });

  router.post('/api/admin/reset-demo', requirePerm(db, 'settings.write'), function (req, res) {
    const tables = [
      'return_items',
      'returns',
      'sale_payments',
      'sale_items',
      'sales',
      'held_cart_items',
      'held_carts',
      'customer_payments',
      'supplier_payments',
      'purchase_items',
      'purchases',
      'stock_movements',
      'product_batches',
      'products',
      'categories',
      'customers',
      'suppliers',
      'shifts',
      'expenses',
      'audit_log',
      'sessions',
      'role_permissions',
      'roles',
      'users',
      'settings'
    ];
    for (const table of tables) {
      db.prepare('DELETE FROM ' + table).run();
    }
    const summary = seedDatabase(db);
    res.setHeader('Set-Cookie', 'sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
    res.json({ ok: true, summary: summary, message: 'تمت إعادة البيانات التجريبية، سجّل الدخول من جديد' });
  });

  router.get('/api/backup', requirePerm(db, 'settings.read'), function (req, res) {
    res.json({ tables: Object.keys(BACKUP_TABLES) });
  });

  router.get('/api/backup/:table', requirePerm(db, 'settings.read'), function (req, res) {
    const table = String(req.params.table);
    const query = BACKUP_TABLES[table];
    if (!query) fail('جدول غير متاح للتصدير', 400);
    const rows = db.prepare(query).all();
    const columns = rows.length > 0 ? Object.keys(rows[0]).map(function (key) {
      return { key: key, title: key };
    }) : [{ key: 'id', title: 'id' }];
    sendCsv(res, table + '.csv', toCsv(rows, columns));
  });

  router.get('/api/expenses', requirePerm(db, 'reports.read'), function (req, res) {
    const rows = db.prepare('SELECT * FROM expenses ORDER BY id DESC LIMIT 200').all();
    res.json({ items: rows });
  });

  router.post('/api/expenses', requirePerm(db, 'settings.write'), function (req, res) {
    const body = req.body || {};
    const title = required(body.title, 'عنوان المصروف');
    const amount = round2(Number(body.amount || 0));
    if (amount <= 0) fail('قيمة المصروف لازم تكون أكبر من صفر');
    const info = db
      .prepare('INSERT INTO expenses (title, category, amount, note, user_id, user_name, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(title, text(body.category) || 'أخرى', amount, text(body.note), req.user.id, req.user.name, now());
    audit(db, req, 'create', 'expense', info.lastInsertRowid, 'إضافة مصروف: ' + title);
    res.status(201).json({ id: info.lastInsertRowid });
  });

  router.delete('/api/expenses/:id', requirePerm(db, 'settings.write'), function (req, res) {
    db.prepare('DELETE FROM expenses WHERE id = ?').run(toInt(req.params.id, 0));
    res.json({ ok: true });
  });

  return router;
};
