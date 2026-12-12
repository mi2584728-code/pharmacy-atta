// اختبار سريع للواجهة الخلفية: يشغل الخادم على قاعدة مؤقتة ويجرب المسارات الأساسية
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

const PORT = 3999;
const DB_FILE = '/tmp/pharmacy-test.db';
let cookie = '';
let passed = 0;
let failed = 0;

function removeDb() {
  for (const suffix of ['', '-wal', '-shm']) {
    const file = DB_FILE + suffix;
    if (fs.existsSync(file)) fs.unlinkSync(file);
  }
}

async function call(method, url, body) {
  const options = { method: method, headers: { 'Content-Type': 'application/json' } };
  if (cookie) options.headers.Cookie = cookie;
  if (body) options.body = JSON.stringify(body);
  const response = await fetch('http://127.0.0.1:' + PORT + url, options);
  const setCookie = response.headers.get('set-cookie');
  if (setCookie) cookie = setCookie.split(';')[0];
  const textBody = await response.text();
  let data = null;
  try {
    data = JSON.parse(textBody);
  } catch (error) {
    data = textBody;
  }
  return { status: response.status, data: data };
}

function check(label, condition, extra) {
  if (condition) {
    passed = passed + 1;
    console.log('PASS ' + label);
  } else {
    failed = failed + 1;
    console.log('FAIL ' + label + (extra ? ' -> ' + JSON.stringify(extra).slice(0, 300) : ''));
  }
}

async function waitForServer() {
  for (let i = 0; i < 60; i++) {
    try {
      const response = await fetch('http://127.0.0.1:' + PORT + '/api/health');
      if (response.ok) return true;
    } catch (error) {
      // الخادم لسه بيقوم
    }
    await new Promise(function (resolve) {
      setTimeout(resolve, 300);
    });
  }
  return false;
}

async function run() {
  removeDb();
  const server = spawn(process.execPath, ['server.js'], {
    cwd: path.join(__dirname, '..'),
    env: Object.assign({}, process.env, { PORT: String(PORT), DB_PATH: DB_FILE }),
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let serverLog = '';
  server.stdout.on('data', function (chunk) {
    serverLog = serverLog + chunk.toString();
  });
  server.stderr.on('data', function (chunk) {
    serverLog = serverLog + chunk.toString();
  });

  try {
    const ready = await waitForServer();
    check('الخادم يعمل', ready);
    if (!ready) {
      console.log(serverLog);
      return;
    }

    let result = await call('GET', '/api/products');
    check('منع الوصول بدون تسجيل دخول', result.status === 401, result.status);

    result = await call('POST', '/api/auth/login', { username: 'admin', password: 'wrong' });
    check('رفض كلمة مرور خاطئة', result.status === 401, result.status);

    result = await call('POST', '/api/auth/login', { username: 'admin', password: 'admin123' });
    check('تسجيل دخول المدير', result.status === 200 && result.data.user.permissions.length > 10, result.data);

    result = await call('GET', '/api/auth/me');
    check('جلب بيانات المستخدم الحالي', result.status === 200 && result.data.user.role === 'admin');

    result = await call('GET', '/api/reports/dashboard');
    check('لوحة التحكم ترجع أرقامًا', result.status === 200 && result.data.counts.products > 100, result.data && result.data.counts);

    result = await call('GET', '/api/products?per_page=5');
    check('قائمة الأصناف', result.status === 200 && result.data.items.length === 5 && result.data.total > 100, result.data && result.data.total);

    result = await call('GET', '/api/products?stock=low&per_page=5');
    check('فلترة تحت الحد الأدنى', result.status === 200);

    const firstProduct = (await call('GET', '/api/products?per_page=1')).data.items[0];
    result = await call('GET', '/api/products/' + firstProduct.id);
    check('تفاصيل صنف مع التشغيلات', result.status === 200 && Array.isArray(result.data.batches));

    result = await call('GET', '/api/products/barcode/' + firstProduct.barcode);
    check('بحث بالباركود', result.status === 200 && result.data.product.id === firstProduct.id, result.data);

    result = await call('POST', '/api/products', { name: 'صنف اختبار', price: 50, cost: 30, initial_quantity: 20, expiry_date: '2028-01-01', category_id: 1 });
    check('إضافة صنف جديد', result.status === 201 && result.data.product.barcode.length === 13, result.data);
    const newProduct = result.data.product;

    result = await call('POST', '/api/products', { name: 'صنف مكرر', price: 10, cost: 5, barcode: newProduct.barcode });
    check('منع تكرار الباركود', result.status === 400, result.status);

    result = await call('POST', '/api/sales', { items: [{ product_id: newProduct.id, quantity: 3 }], payment_method: 'cash', paid: 150 });
    check('إنشاء فاتورة بيع', result.status === 201 && result.data.sale.total === 150, result.data);
    const saleId = result.data.sale.id;

    result = await call('GET', '/api/products/' + newProduct.id);
    check('خصم المخزون بعد البيع', Number(result.data.product.stock) === 17, result.data.product.stock);

    result = await call('POST', '/api/sales', { items: [{ product_id: newProduct.id, quantity: 1000 }], payment_method: 'cash' });
    check('رفض بيع أكبر من الرصيد', result.status === 400, result.status);

    result = await call('POST', '/api/sales', { items: [{ product_id: newProduct.id, quantity: 1 }], payment_method: 'credit' });
    check('رفض الآجل بدون عميل', result.status === 400, result.status);

    result = await call('GET', '/api/sales/' + saleId);
    check('تفاصيل الفاتورة', result.status === 200 && result.data.items.length === 1 && result.data.settings.pharmacy_name === 'صيدلية عطا');

    const saleItemId = result.data.items[0].id;
    result = await call('POST', '/api/returns', { sale_id: saleId, items: [{ sale_item_id: saleItemId, quantity: 1 }], refund_method: 'cash', reason: 'اختبار' });
    check('إنشاء مرتجع', result.status === 201, result.data);

    result = await call('POST', '/api/returns', { sale_id: saleId, items: [{ sale_item_id: saleItemId, quantity: 5 }], refund_method: 'cash', reason: 'اختبار' });
    check('رفض مرتجع أكبر من المبيع', result.status === 400, result.status);

    result = await call('GET', '/api/products/' + newProduct.id);
    check('إرجاع المخزون بعد المرتجع', Number(result.data.product.stock) === 18, result.data.product.stock);

    result = await call('POST', '/api/purchases', { supplier_id: 1, items: [{ product_id: newProduct.id, quantity: 10, cost: 32, expiry_date: '2029-05-01', batch_no: 'T1' }] });
    check('إنشاء أمر شراء', result.status === 201, result.data);
    const purchaseId = result.data.purchase.id;

    result = await call('POST', '/api/purchases/' + purchaseId + '/receive', { paid: 100 });
    check('استلام أمر الشراء', result.status === 200, result.data);

    result = await call('GET', '/api/products/' + newProduct.id);
    check('زيادة المخزون بعد الاستلام', Number(result.data.product.stock) === 28, result.data.product.stock);

    result = await call('GET', '/api/suppliers');
    check('قائمة الموردين بالرصيد', result.status === 200 && result.data.items.length >= 8, result.data && result.data.items.length);

    result = await call('GET', '/api/batches?status=expiring&days=90');
    check('تشغيلات قاربت على الانتهاء', result.status === 200, result.data && result.data.total);

    result = await call('GET', '/api/alerts');
    check('مركز التنبيهات', result.status === 200 && result.data.groups.length === 7, result.data && result.data.total);

    result = await call('GET', '/api/reports/sales');
    check('تقرير المبيعات', result.status === 200 && result.data.rows.length > 0);

    result = await call('GET', '/api/reports/profit');
    check('تقرير الأرباح', result.status === 200 && result.data.summary.profit !== undefined);

    result = await call('GET', '/api/reports/expiry');
    check('تقرير الانتهاء', result.status === 200);

    result = await call('GET', '/api/reports/low-stock');
    check('تقرير النواقص', result.status === 200);

    result = await call('GET', '/api/reports/stock-valuation');
    check('تقييم المخزون', result.status === 200 && result.data.totals.cost_value > 0);

    result = await call('GET', '/api/customers?per_page=5');
    check('قائمة العملاء', result.status === 200 && result.data.total >= 24);

    result = await call('GET', '/api/users');
    check('قائمة المستخدمين', result.status === 200 && result.data.items.length === 4);

    result = await call('GET', '/api/roles');
    check('الأدوار والصلاحيات', result.status === 200 && result.data.roles[0].permissions.length > 0);

    result = await call('PUT', '/api/roles/3/permissions', { permissions: ['products.read'] });
    check('تعديل صلاحيات دور', result.status === 200 && result.data.permissions.length === 1);

    result = await call('GET', '/api/settings');
    check('قراءة الإعدادات', result.status === 200 && result.data.settings.pharmacy_name === 'صيدلية عطا');

    result = await call('PUT', '/api/settings', { tax_rate: '14' });
    check('تعديل الإعدادات', result.status === 200);

    result = await call('GET', '/api/reports/csv?type=sales');
    check('تصدير CSV', result.status === 200);

    result = await call('GET', '/api/admin/info');
    check('معلومات النظام', result.status === 200 && result.data.counts.products > 100);

    result = await call('POST', '/api/shifts/open', { opening_cash: 500 });
    check('فتح وردية', result.status === 201, result.data);

    result = await call('GET', '/api/shifts/current');
    check('قراءة الوردية الحالية', result.status === 200 && result.data.shift !== null);

    result = await call('POST', '/api/shifts/close', { closing_cash: 520 });
    check('إغلاق الوردية', result.status === 200 && result.data.expected_cash !== undefined, result.data);

    cookie = '';
    result = await call('POST', '/api/auth/login', { username: 'karim', password: 'karim123' });
    check('تسجيل دخول الكاشير', result.status === 200);

    result = await call('GET', '/api/users');
    check('منع الكاشير من إدارة المستخدمين', result.status === 403, result.status);

    result = await call('GET', '/api/reports/dashboard');
    check('منع الكاشير من التقارير', result.status === 403, result.status);

    result = await call('POST', '/api/auth/logout');
    check('تسجيل الخروج', result.status === 200);

    result = await call('GET', '/api/auth/me');
    check('الجلسة انتهت بعد الخروج', result.status === 401, result.status);
  } catch (error) {
    failed = failed + 1;
    console.log('FAIL خطأ غير متوقع: ' + error.message);
  } finally {
    server.kill('SIGTERM');
    await new Promise(function (resolve) {
      setTimeout(resolve, 300);
    });
  }
  console.log('النتيجة: نجح ' + passed + ' وفشل ' + failed);
  if (failed > 0) {
    console.log(serverLog.slice(-2000));
    process.exitCode = 1;
  }
}

run();
