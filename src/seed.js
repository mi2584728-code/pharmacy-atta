// بذر البيانات التجريبية لصيدلية عطا
// يتنفذ تلقائيًا لو القاعدة فاضية، فيرجع الموقع شغال بعد أي إعادة تشغيل
const { now, today, addDays, round2, makeBarcode } = require('./util');
const { ROLE_PERMISSIONS, hashPassword } = require('./auth');
const { ensureBatch, addStock, deductStock, productStock } = require('./stock');

let seedState = 20261212;

function random() {
  seedState = (seedState * 1103515245 + 12345) % 2147483648;
  return seedState / 2147483648;
}

function pick(list) {
  return list[Math.floor(random() * list.length)];
}

function randInt(min, max) {
  return min + Math.floor(random() * (max - min + 1));
}

function chance(percent) {
  return random() * 100 < percent;
}

const CATEGORY_NAMES = [
  'مسكنات وخوافض حرارة',
  'مضادات حيوية',
  'الجهاز التنفسي',
  'الجهاز الهضمي',
  'القلب والضغط',
  'أدوية السكر',
  'فيتامينات ومكملات',
  'العناية بالجلد',
  'العيون والأنف والأذن',
  'أدوية الأطفال',
  'صحة المرأة',
  'مستلزمات طبية'
];

// [الاسم، الاسم العلمي، التصنيف، سعر البيع، سعر التكلفة، وصفة طبية، الوحدة]
const PRODUCTS = [
  ['بنادول إكسترا', 'باراسيتامول + كافيين', 0, 45, 30, 0, 'شريط'],
  ['بنادول أدفانس', 'باراسيتامول', 0, 55, 38, 0, 'شريط'],
  ['سيتامول 500', 'باراسيتامول', 0, 20, 13, 0, 'شريط'],
  ['كتافلام 50', 'ديكلوفيناك بوتاسيوم', 0, 60, 42, 0, 'شريط'],
  ['بروفين 400', 'إيبوبروفين', 0, 40, 28, 0, 'شريط'],
  ['أسبرين بروتكت 100', 'أسبرين', 0, 30, 20, 0, 'شريط'],
  ['نوفالجين', 'ميتاميزول', 0, 35, 24, 0, 'شريط'],
  ['فولتارين جل', 'ديكلوفيناك', 0, 95, 70, 0, 'أنبوبة'],
  ['ديكلوفيناك حقن 75', 'ديكلوفيناك صوديوم', 0, 30, 20, 1, 'أمبول'],
  ['ترامادول 50', 'ترامادول', 0, 90, 65, 1, 'شريط'],
  ['نابروكسين 500', 'نابروكسين', 0, 65, 45, 0, 'شريط'],
  ['باراسيتامول لبوس', 'باراسيتامول', 0, 20, 13, 0, 'شريط'],
  ['أوجمنتين 1جم', 'أموكسيسيلين + كلافولانيك', 1, 165, 120, 1, 'شريط'],
  ['زيثروماكس 500', 'أزيثرومايسين', 1, 190, 140, 1, 'شريط'],
  ['هاي بيوتك 1جم', 'أموكسيسيلين', 1, 120, 88, 1, 'شريط'],
  ['كلافوكسين 625', 'أموكسيسيلين + كلافولانيك', 1, 150, 110, 1, 'شريط'],
  ['دوراسيف 500', 'سيفادروكسيل', 1, 140, 100, 1, 'شريط'],
  ['فلاجيل 500', 'ميترونيدازول', 1, 45, 30, 1, 'شريط'],
  ['تافانيك 500', 'ليفوفلوكساسين', 1, 210, 160, 1, 'شريط'],
  ['كلاسيد 500', 'كلاريثرومايسين', 1, 230, 175, 1, 'شريط'],
  ['أموكسيسيلين 500', 'أموكسيسيلين', 1, 60, 42, 1, 'كبسولة'],
  ['كوتريموكسازول 480', 'سلفاميثوكسازول', 1, 30, 20, 1, 'شريط'],
  ['نيتروفورانتوين 100', 'نيتروفورانتوين', 1, 45, 30, 1, 'شريط'],
  ['أزيثرو 250', 'أزيثرومايسين', 1, 120, 85, 1, 'شريط'],
  ['أوجمنتين حقن 1.2', 'أموكسيسيلين + كلافولانيك', 1, 120, 88, 1, 'فيال'],
  ['كونجستال', 'باراسيتامول مركب', 2, 35, 22, 0, 'شريط'],
  ['تلفاست 180', 'فيكسوفينادين', 2, 90, 65, 0, 'شريط'],
  ['كلاريتين', 'لوراتادين', 2, 55, 38, 0, 'شريط'],
  ['زيرتك', 'سيتريزين', 2, 40, 27, 0, 'شريط'],
  ['فنتولين شراب', 'سالبوتامول', 2, 65, 45, 1, 'زجاجة'],
  ['بيكوتين شراب', 'أوكسيلادين', 2, 45, 30, 0, 'زجاجة'],
  ['ميكوفيج', 'كاربوسيستين', 2, 50, 34, 0, 'زجاجة'],
  ['أوتريفين بخاخ', 'زيلوميتازولين', 2, 75, 52, 0, 'زجاجة'],
  ['إميوكس', 'أمبروكسول', 2, 60, 42, 0, 'زجاجة'],
  ['برونشيكير', 'أمبروكسول + تيربوتالين', 2, 85, 60, 1, 'زجاجة'],
  ['سالبوتامول بخاخ', 'سالبوتامول', 2, 95, 70, 1, 'بخاخة'],
  ['سيريتايد', 'فلوتيكازون', 2, 320, 250, 1, 'بخاخة'],
  ['أفاميس', 'موميتازون', 2, 180, 135, 1, 'بخاخة'],
  ['نيكسيوم 40', 'إيزوميبرازول', 3, 240, 180, 1, 'شريط'],
  ['لوسيك 20', 'أوميبرازول', 3, 90, 65, 1, 'شريط'],
  ['كونترولوك 40', 'بانتوبرازول', 3, 180, 135, 1, 'شريط'],
  ['موتيليوم', 'دومبيريدون', 3, 55, 38, 1, 'شريط'],
  ['ديجستين', 'أعشاب هاضمة', 3, 45, 30, 0, 'شريط'],
  ['أنتودين', 'هيدروكسيد ألومنيوم', 3, 35, 22, 0, 'زجاجة'],
  ['سايميثيكون', 'سيميثيكون', 3, 30, 20, 0, 'زجاجة'],
  ['لاكتيلوز', 'لاكتيلوز', 3, 70, 50, 0, 'زجاجة'],
  ['زنتاك 150', 'رانيتيدين', 3, 40, 28, 0, 'شريط'],
  ['بريمبران', 'ميتوكلوبراميد', 3, 30, 20, 1, 'شريط'],
  ['بريمبران لبوس', 'ميتوكلوبراميد', 3, 25, 16, 1, 'شريط'],
  ['فولتارين لبوس', 'ديكلوفيناك', 3, 50, 35, 0, 'شريط'],
  ['لبوس جلسرين', 'جلسرين', 3, 25, 16, 0, 'شريط'],
  ['كونكور 5', 'بيسوبرولول', 4, 75, 52, 1, 'شريط'],
  ['كابوتين 25', 'كابتوبريل', 4, 45, 30, 1, 'شريط'],
  ['زستور 10', 'أتورفاستاتين', 4, 130, 95, 1, 'شريط'],
  ['أملور 5', 'أملوديبين', 4, 60, 42, 1, 'شريط'],
  ['لوزار 50', 'لوسارتان', 4, 90, 65, 1, 'شريط'],
  ['أسبرين 81', 'أسبرين', 4, 25, 16, 0, 'شريط'],
  ['نيو كارديل', 'ديلتيازيم', 4, 70, 50, 1, 'شريط'],
  ['إنالابريل 10', 'إنالابريل', 4, 50, 35, 1, 'شريط'],
  ['جلوكوفاج 500', 'ميتفورمين', 5, 60, 42, 1, 'شريط'],
  ['داياميكرون 60', 'جليكلازيد', 5, 95, 70, 1, 'شريط'],
  ['جانوفيا 100', 'سيتاجليبتين', 5, 320, 250, 1, 'شريط'],
  ['إنسولين لانتوس', 'إنسولين جلارجين', 5, 380, 300, 1, 'قلم'],
  ['شرائط قياس سكر', 'شرائط تحليل', 5, 250, 190, 0, 'علبة'],
  ['جهاز قياس سكر', 'جهاز منزلي', 5, 450, 360, 0, 'قطعة'],
  ['سنتروم', 'فيتامينات متعددة', 6, 320, 250, 0, 'علبة'],
  ['فيتاسيد سي', 'فيتامين سي', 6, 60, 42, 0, 'علبة'],
  ['فيتامين د 5000', 'كوليكالسيفيرول', 6, 85, 60, 0, 'علبة'],
  ['كالسيوم دي 3', 'كالسيوم + فيتامين د', 6, 70, 50, 0, 'علبة'],
  ['فيروجلوبين', 'حديد + فيتامينات', 6, 95, 70, 0, 'علبة'],
  ['زنك 50', 'زنك', 6, 60, 42, 0, 'علبة'],
  ['أوميجا 3', 'زيت السمك', 6, 180, 135, 0, 'علبة'],
  ['بيرفكتيل', 'مكمل للشعر والأظافر', 6, 250, 190, 0, 'علبة'],
  ['بيوتين 5000', 'بيوتين', 6, 90, 65, 0, 'علبة'],
  ['بروتين واي', 'بروتين مصل اللبن', 6, 700, 560, 0, 'علبة'],
  ['كولاجين بلس', 'كولاجين', 6, 300, 230, 0, 'علبة'],
  ['جلوكوزامين', 'جلوكوزامين', 6, 180, 135, 0, 'علبة'],
  ['فيتامين سي فوار', 'فيتامين سي', 6, 75, 52, 0, 'أنبوبة'],
  ['كالسيوم فوار', 'كالسيوم', 6, 60, 42, 0, 'أنبوبة'],
  ['بيتاديرم كريم', 'بيتاميثازون', 7, 40, 27, 0, 'أنبوبة'],
  ['فيوسيدين كريم', 'حمض الفيوسيديك', 7, 65, 45, 0, 'أنبوبة'],
  ['فونجيكير', 'مضاد فطريات', 7, 55, 38, 0, 'أنبوبة'],
  ['أكرتين', 'أيزوتريتينوين', 7, 90, 65, 1, 'أنبوبة'],
  ['سيتافيل مرطب', 'مرطب جلد', 7, 320, 250, 0, 'أنبوبة'],
  ['صن سكرين 50', 'واقي شمس', 7, 280, 210, 0, 'أنبوبة'],
  ['غسول فاسي', 'غسول وجه', 7, 180, 135, 0, 'زجاجة'],
  ['كريم بيتادين', 'بوفيدون أيودين', 7, 45, 30, 0, 'أنبوبة'],
  ['توبكس', 'توبراميسين', 8, 45, 30, 0, 'قطرة'],
  ['ريفريش تيرز', 'دموع صناعية', 8, 60, 42, 0, 'قطرة'],
  ['أوتوسبورين', 'قطرة أذن', 8, 55, 38, 0, 'قطرة'],
  ['تيراميسين', 'أوكسي تتراسيكلين', 8, 40, 27, 0, 'أنبوبة'],
  ['بنادول شراب أطفال', 'باراسيتامول', 9, 40, 27, 0, 'زجاجة'],
  ['أوجمنتين شراب', 'أموكسيسيلين', 9, 95, 70, 1, 'زجاجة'],
  ['زيثروماكس شراب', 'أزيثرومايسين', 9, 110, 80, 1, 'زجاجة'],
  ['فيرومال شراب', 'حديد للأطفال', 9, 50, 35, 0, 'زجاجة'],
  ['جافيسكون شراب', 'مضاد حموضة للأطفال', 9, 65, 45, 0, 'زجاجة'],
  ['نوزينان شراب', 'مضاد برد للأطفال', 9, 45, 30, 0, 'زجاجة'],
  ['ملتي فيتامين شراب', 'فيتامينات أطفال', 9, 85, 60, 0, 'زجاجة'],
  ['زنك شراب أطفال', 'زنك', 9, 65, 45, 0, 'زجاجة'],
  ['حمض فوليك 5', 'حمض الفوليك', 10, 30, 20, 0, 'شريط'],
  ['إيفوكسين', 'فيتامينات للحوامل', 10, 40, 28, 0, 'شريط'],
  ['دوفاستون', 'ديدروجيستيرون', 10, 95, 70, 1, 'شريط'],
  ['فيروجلوبين حوامل', 'حديد للحوامل', 10, 85, 60, 0, 'علبة'],
  ['كالسيوم حوامل', 'كالسيوم + د', 10, 75, 52, 0, 'علبة'],
  ['كمامات طبية 50', 'مستلزم وقائي', 11, 45, 30, 0, 'علبة'],
  ['قفازات لاتكس', 'مستلزم وقائي', 11, 120, 90, 0, 'علبة'],
  ['شاش طبي', 'ضماد', 11, 25, 16, 0, 'لفة'],
  ['ضمادة لاصقة', 'لاصق جروح', 11, 20, 13, 0, 'علبة'],
  ['سرنجة 5 مل', 'حقن', 11, 5, 3, 0, 'قطعة'],
  ['ميزان حرارة ديجيتال', 'جهاز قياس', 11, 150, 110, 0, 'قطعة'],
  ['جهاز ضغط رقمي', 'جهاز قياس', 11, 850, 700, 0, 'قطعة'],
  ['كحول إيثيليك 70%', 'مطهر', 11, 30, 20, 0, 'زجاجة'],
  ['بخاخة كحول 70%', 'مطهر', 11, 35, 22, 0, 'بخاخة'],
  ['محلول ملح 500 مل', 'محلول معالجة الجفاف', 11, 15, 9, 0, 'كيس'],
  ['قطن طبي', 'قطن', 11, 20, 13, 0, 'كيس'],
  ['كيس ثلج', 'كمادة', 11, 60, 42, 0, 'قطعة'],
  ['مشاية طبية', 'مستلزم حركة', 11, 700, 550, 0, 'قطعة'],
  ['أنتيباس', 'مضاد هيستامين', 2, 40, 28, 0, 'شريط'],
  ['كولشيسين 0.5', 'كولشيسين', 0, 65, 45, 1, 'شريط'],
  ['زيلوري 100', 'ألوبيورينول', 0, 50, 35, 1, 'شريط'],
  ['أومنيك أوكاس 0.4', 'تامسولوسين', 4, 180, 135, 1, 'كبسولة'],
  ['فيناستيريد 1', 'فيناستيريد', 4, 140, 105, 1, 'شريط'],
  ['سيرترالين 50', 'سيرترالين', 0, 110, 80, 1, 'شريط'],
  ['زولوفت 50', 'سيرترالين', 0, 130, 98, 1, 'شريط'],
  ['سيبرالكس 10', 'إسيتالوبرام', 0, 160, 120, 1, 'شريط'],
  ['ليريكا 75', 'بريجابالين', 0, 190, 145, 1, 'كبسولة'],
  ['ميلاتونين 3', 'ميلاتونين', 6, 90, 65, 0, 'شريط'],
  ['سومينكس', 'زولبيديم', 0, 75, 52, 1, 'شريط'],
  ['دوجماتيل 50', 'سولبيريد', 0, 80, 58, 1, 'كبسولة'],
  ['كيتوفان حقن', 'كيتورولاك', 0, 45, 30, 1, 'أمبول'],
  ['نيوروبيون حقن', 'فيتامين ب مركب', 6, 35, 24, 1, 'أمبول'],
  ['فيتامين ب12 حقن', 'سيانوكوبالامين', 6, 40, 28, 1, 'أمبول'],
  ['زنتاك شراب', 'رانيتيدين', 3, 45, 30, 0, 'زجاجة'],
  ['ميبيزول شراب', 'ميترونيدازول', 9, 40, 28, 1, 'زجاجة']
];

function seedDatabase(db) {
  const created = now();
  const summary = {};

  const insertRole = db.prepare('INSERT INTO roles (name, title_ar, description) VALUES (?, ?, ?)');
  const roles = {
    admin: 'مدير',
    pharmacist: 'صيدلي',
    cashier: 'كاشير',
    storekeeper: 'أمين مخزن'
  };
  const roleIds = {};
  for (const key of Object.keys(roles)) {
    const info = insertRole.run(key, roles[key], 'دور ' + roles[key]);
    roleIds[key] = info.lastInsertRowid;
    const permissions = ROLE_PERMISSIONS[key] || [];
    const insertPerm = db.prepare('INSERT INTO role_permissions (role_id, permission) VALUES (?, ?)');
    for (const permission of permissions) {
      insertPerm.run(roleIds[key], permission);
    }
  }

  const insertUser = db.prepare(
    'INSERT INTO users (name, username, password_hash, role_id, phone, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)'
  );
  insertUser.run('أحمد عطا', 'admin', hashPassword('admin123'), roleIds.admin, '01001234567', created);
  insertUser.run('منى عبد الرحمن', 'mona', hashPassword('mona1234'), roleIds.pharmacist, '01002345678', created);
  insertUser.run('كريم سيد', 'karim', hashPassword('karim123'), roleIds.cashier, '01003456789', created);
  insertUser.run('حسن علي', 'hassan', hashPassword('hassan123'), roleIds.storekeeper, '01004567890', created);

  const settings = {
    pharmacy_name: 'صيدلية عطا',
    pharmacy_phone: '01001234567',
    pharmacy_address: 'شارع ٤٥، سموحة، الإسكندرية',
    currency: 'ج.م',
    tax_rate: '0',
    expiry_alert_days: '90',
    invoice_prefix: 'ATT',
    return_prefix: 'RET',
    receipt_footer: 'شكرًا لتعاملكم مع صيدلية عطا — استشر الصيدلي قبل الاستخدام',
    loyalty_enabled: '1',
    loyalty_points_per_egp: '1',
    loyalty_point_value: '0.05',
    default_min_stock: '5',
    language: 'ar',
    version: '1.0.0'
  };
  const insertSetting = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
  for (const key of Object.keys(settings)) {
    insertSetting.run(key, settings[key]);
  }

  const insertCategory = db.prepare('INSERT INTO categories (name, description, created_at) VALUES (?, ?, ?)');
  const categoryIds = [];
  for (const name of CATEGORY_NAMES) {
    const info = insertCategory.run(name, 'أصناف ' + name, created);
    categoryIds.push(info.lastInsertRowid);
  }

  const supplierRows = [
    ['شركة النيل للأدوية', 'محمود فتحي', '01011112222', 'nile@pharma.example', 'المنطقة الصناعية، الإسكندرية', '512-345-678'],
    ['ابن سينا فارما', 'هالة سمير', '01022223333', 'sales@ibnsina.example', 'مدينة نصر، القاهرة', '512-345-679'],
    ['المتحدة للأدوية', 'طارق منصور', '01033334444', 'orders@united.example', 'العاشر من رمضان', '512-345-680'],
    ['الإسكندرية للأدوية', 'سامي رشاد', '01044445555', 'alex@pharma.example', 'الدخيلة، الإسكندرية', '512-345-681'],
    ['فارما أوفرسيز', 'نادية كامل', '01055556666', 'info@overseas.example', 'المعادي، القاهرة', '512-345-682'],
    ['دلتا ميديكال', 'عمرو صبري', '01066667777', 'delta@medical.example', 'طنطا، الغربية', '512-345-683'],
    ['الأهرام للمستلزمات الطبية', 'هشام لطفي', '01077778888', 'ahram@supplies.example', 'شبرا الخيمة', '512-345-684'],
    ['الشفاء للتوريدات', 'إيمان فؤاد', '01088889999', 'shifa@supply.example', 'سيدي جابر، الإسكندرية', '512-345-685']
  ];
  const insertSupplier = db.prepare(
    'INSERT INTO suppliers (name, contact_person, phone, email, address, tax_number, active, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?)'
  );
  const supplierIds = [];
  for (const row of supplierRows) {
    const info = insertSupplier.run(row[0], row[1], row[2], row[3], row[4], row[5], created);
    supplierIds.push(info.lastInsertRowid);
  }

  const insertProduct = db.prepare(
    'INSERT INTO products (name, scientific_name, barcode, sku, category_id, unit, pack_size, cost, price, min_stock, shelf, requires_prescription, active, created_at, updated_at) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)'
  );
  const updateBarcode = db.prepare('UPDATE products SET barcode = ? WHERE id = ?');
  const productIds = [];
  let index = 0;
  for (const row of PRODUCTS) {
    index = index + 1;
    const sku = 'P' + String(index).padStart(5, '0');
    const shelf = 'رف ' + String.fromCharCode(65 + (index % 6)) + (1 + (index % 4));
    const info = insertProduct.run(
      row[0],
      row[1],
      null,
      sku,
      categoryIds[row[2]],
      row[6] || 'علبة',
      randInt(1, 3),
      row[4],
      row[3],
      randInt(4, 12),
      shelf,
      row[5],
      created,
      created
    );
    const id = info.lastInsertRowid;
    updateBarcode.run(makeBarcode(id), id);
    productIds.push(id);
  }
  summary.products = productIds.length;

  // تشغيلات افتتاحية بتواريخ انتهاء مختلفة: منتهية، قريبة، وبعيدة
  let batchCount = 0;
  for (let i = 0; i < productIds.length; i++) {
    const productId = productIds[i];
    const product = db.prepare('SELECT cost FROM products WHERE id = ?').get(productId);
    const batchTotal = randInt(1, 3);
    const emptyProduct = i % 19 === 0;
    for (let b = 0; b < batchTotal; b++) {
      let expiry = '';
      if (chance(7)) {
        expiry = addDays(today(), -randInt(5, 150));
      } else if (chance(18)) {
        expiry = addDays(today(), randInt(5, 80));
      } else {
        expiry = addDays(today(), randInt(100, 900));
      }
      const batch = ensureBatch(db, {
        productId: productId,
        batchNo: 'B' + randInt(1000, 9999),
        expiryDate: expiry,
        cost: round2(product.cost * (0.95 + random() * 0.1))
      });
      let quantity = emptyProduct ? 0 : randInt(5, 120);
      if (chance(12)) quantity = 0;
      if (quantity > 0) {
        addStock(db, {
          productId: productId,
          batchId: batch.id,
          quantity: quantity,
          type: 'initial',
          reason: 'رصيد افتتاحي',
          refType: 'opening',
          userName: 'النظام'
        });
        batchCount = batchCount + 1;
      }
    }
  }
  summary.batches = batchCount;

  const customerRows = [
    ['محمد إبراهيم', '01098765432'],
    ['سارة عبد الله', '01098765433'],
    ['أحمد سمير', '01098765434'],
    ['نورهان مصطفى', '01098765435'],
    ['خالد رمضان', '01098765436'],
    ['هبة الله محمد', '01098765437'],
    ['يوسف الشريف', '01098765438'],
    ['دعاء إبراهيم', '01098765439'],
    ['عمر حسن', '01098765440'],
    ['مريم فؤاد', '01098765441'],
    ['أيمن جمال', '01098765442'],
    ['رانيا عادل', '01098765443'],
    ['صلاح الدين', '01098765444'],
    ['فاطمة الزهراء', '01098765445'],
    ['مصطفى كمال', '01098765446'],
    ['شيرين وجدي', '01098765447'],
    ['علاء عبد الرحمن', '01098765448'],
    ['منال سعيد', '01098765449'],
    ['إسلام ناصر', '01098765450'],
    ['آية محمود', '01098765451'],
    ['باسم يوسف', '01098765452'],
    ['جنى طارق', '01098765453'],
    ['زياد فتحي', '01098765454'],
    ['لبنى حسام', '01098765455']
  ];
  const insertCustomer = db.prepare('INSERT INTO customers (name, phone, address, balance, points, active, created_at) VALUES (?, ?, ?, 0, 0, 1, ?)');
  const customerIds = [];
  for (const row of customerRows) {
    const info = insertCustomer.run(row[0], row[1], pick(['سموحة', 'سيدي جابر', 'العصافرة', 'المنتزه', 'الشاطبي']) + '، الإسكندرية', addDays(today(), -randInt(5, 200)));
    customerIds.push(info.lastInsertRowid);
  }
  summary.customers = customerIds.length;

  // مشتريات مستلمة في آخر ٤٥ يومًا
  const purchaseCount = 16;
  for (let p = 0; p < purchaseCount; p++) {
    const supplierId = pick(supplierIds);
    const dayOffset = -randInt(1, 45);
    const createdAt = addDays(today(), dayOffset) + ' ' + String(randInt(9, 18)).padStart(2, '0') + ':' + String(randInt(0, 59)).padStart(2, '0') + ':00';
    const info = db
      .prepare('INSERT INTO purchases (supplier_id, invoice_no, status, subtotal, total, paid, notes, user_id, user_name, created_at, received_at) VALUES (?, ?, ?, 0, 0, 0, ?, ?, ?, ?, ?)')
      .run(supplierId, 'SUP-' + randInt(1000, 9999), 'received', 'طلب توريد', 4, 'حسن علي', createdAt, createdAt);
    const purchaseId = info.lastInsertRowid;
    const itemCount = randInt(3, 6);
    let total = 0;
    const used = [];
    for (let k = 0; k < itemCount; k++) {
      const productId = pick(productIds);
      if (used.indexOf(productId) >= 0) continue;
      used.push(productId);
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
      const quantity = randInt(10, 60);
      const cost = round2(product.cost * (0.97 + random() * 0.06));
      const expiry = addDays(today(), randInt(240, 900));
      const batchNo = 'P' + randInt(10000, 99999);
      db.prepare('INSERT INTO purchase_items (purchase_id, product_id, product_name, quantity, cost, expiry_date, batch_no) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(purchaseId, productId, product.name, quantity, cost, expiry, batchNo);
      total = total + quantity * cost;
    }
    total = round2(total);
    const paid = chance(70) ? total : round2(total * 0.5);
    db.prepare('UPDATE purchases SET subtotal = ?, total = ?, paid = ? WHERE id = ?').run(total, total, paid, purchaseId);
    db.prepare('UPDATE products SET cost = (SELECT cost FROM purchase_items WHERE purchase_id = ? ORDER BY id LIMIT 1) WHERE id = (SELECT product_id FROM purchase_items WHERE purchase_id = ? ORDER BY id LIMIT 1)').run(purchaseId, purchaseId);
    const items = db.prepare('SELECT * FROM purchase_items WHERE purchase_id = ?').all(purchaseId);
    for (const item of items) {
      const batch = ensureBatch(db, {
        productId: item.product_id,
        batchNo: item.batch_no,
        expiryDate: item.expiry_date,
        cost: item.cost,
        supplierId: supplierId,
        purchaseId: purchaseId
      });
      addStock(db, {
        productId: item.product_id,
        batchId: batch.id,
        quantity: item.quantity,
        type: 'purchase',
        reason: 'استلام أمر شراء',
        refType: 'purchase',
        refId: purchaseId,
        userName: 'حسن علي'
      });
    }
  }
  summary.purchases = purchaseCount;

  // مسودتان لم يُستلما بعد
  for (let d = 0; d < 2; d++) {
    const supplierId = pick(supplierIds);
    const info = db
      .prepare('INSERT INTO purchases (supplier_id, invoice_no, status, subtotal, total, paid, notes, user_id, user_name, created_at) VALUES (?, ?, ?, 0, 0, 0, ?, ?, ?, ?)')
      .run(supplierId, 'SUP-' + randInt(1000, 9999), 'draft', 'مسودة طلب', 4, 'حسن علي', addDays(today(), -randInt(0, 5)) + ' 12:00:00');
    const purchaseId = info.lastInsertRowid;
    let total = 0;
    for (let k = 0; k < 3; k++) {
      const productId = pick(productIds);
      const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
      const quantity = randInt(10, 40);
      const cost = product.cost;
      total = total + quantity * cost;
      db.prepare('INSERT INTO purchase_items (purchase_id, product_id, product_name, quantity, cost, expiry_date, batch_no) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(purchaseId, productId, product.name, quantity, cost, addDays(today(), 600), 'P' + randInt(10000, 99999));
    }
    total = round2(total);
    db.prepare('UPDATE purchases SET subtotal = ?, total = ? WHERE id = ?').run(total, total, purchaseId);
  }

  const cashierNames = ['كريم سيد', 'منى عبد الرحمن', 'أحمد عطا'];
  const paymentMethods = ['cash', 'cash', 'cash', 'card', 'card', 'wallet', 'credit'];
  const saleIds = [];
  let invoiceCounter = 0;
  const days = 60;
  for (let d = days - 1; d >= 0; d--) {
    const date = addDays(today(), -d);
    const salesToday = d === 0 ? randInt(4, 7) : randInt(3, 9);
    for (let s = 0; s < salesToday; s++) {
      const method = pick(paymentMethods);
      const customerId = method === 'credit' ? pick(customerIds) : chance(35) ? pick(customerIds) : null;
      const userName = pick(cashierNames);
      const time = String(randInt(9, 21)).padStart(2, '0') + ':' + String(randInt(0, 59)).padStart(2, '0') + ':00';
      const createdAt = date + ' ' + time;
      invoiceCounter = invoiceCounter + 1;
      const invoiceNo = 'ATT-' + String(invoiceCounter).padStart(6, '0');
      const itemCount = randInt(1, 4);
      const chosen = [];
      for (let k = 0; k < itemCount; k++) {
        const productId = pick(productIds);
        if (chosen.indexOf(productId) < 0) chosen.push(productId);
      }
      const lines = [];
      let subtotal = 0;
      for (const productId of chosen) {
        const product = db.prepare('SELECT * FROM products WHERE id = ?').get(productId);
        const quantity = randInt(1, 3);
        const allocations = [];
        try {
          const plan = require('./stock').planAllocation(db, productId, quantity);
          for (const part of plan) allocations.push(part);
        } catch (error) {
          continue;
        }
        for (const part of allocations) {
          const lineTotal = round2(part.quantity * product.price);
          subtotal = subtotal + lineTotal;
          lines.push({ product: product, quantity: part.quantity, batchId: part.batchId, cost: part.cost, lineTotal: lineTotal });
        }
      }
      if (lines.length === 0) continue;
      subtotal = round2(subtotal);
      const discount = chance(20) ? randInt(2, 10) : 0;
      const total = round2(subtotal - discount);
      const paid = method === 'credit' ? 0 : total;
      const saleInfo = db
        .prepare('INSERT INTO sales (invoice_no, customer_id, user_id, user_name, shift_id, subtotal, discount, tax, total, paid, change_due, payment_method, status, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?, 0, ?, ?, 0, ?, ?, ?)')
        .run(invoiceNo, customerId, 3, userName, subtotal, discount, total, paid, method, 'completed', createdAt);
      const saleId = saleInfo.lastInsertRowid;
      for (const line of lines) {
        db.prepare('INSERT INTO sale_items (sale_id, product_id, product_name, batch_id, quantity, unit_price, unit_cost, discount, line_total) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)')
          .run(saleId, line.product.id, line.product.name, line.batchId, line.quantity, line.product.price, line.cost, line.lineTotal);
        db.prepare('UPDATE product_batches SET quantity = quantity - ? WHERE id = ?').run(line.quantity, line.batchId);
        require('./stock').recordMovement(db, {
          productId: line.product.id,
          batchId: line.batchId,
          type: 'sale',
          quantity: -line.quantity,
          balanceAfter: productStock(db, line.product.id),
          reason: 'فاتورة بيع',
          refType: 'sale',
          refId: saleId,
          userName: userName
        });
      }
      db.prepare('INSERT INTO sale_payments (sale_id, method, amount) VALUES (?, ?, ?)').run(saleId, method, paid);
      if (method === 'credit' && customerId) {
        db.prepare('UPDATE customers SET balance = balance + ? WHERE id = ?').run(total, customerId);
      }
      if (customerId) {
        db.prepare('UPDATE customers SET points = points + ? WHERE id = ?').run(Math.floor(total), customerId);
      }
      saleIds.push(saleId);
    }
  }
  summary.sales = saleIds.length;

  // مرتجعات على فواتير قديمة
  const returnReasons = ['صنف غير مناسب', 'خطأ في الكمية', 'تاريخ صلاحية قريب', 'طلب العميل'];
  for (let r = 0; r < 7; r++) {
    const saleId = saleIds[randInt(0, Math.max(0, saleIds.length - 20))];
    const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
    if (!sale) continue;
    const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId);
    if (items.length === 0) continue;
    const item = items[0];
    const quantity = 1;
    const lineTotal = round2(item.unit_price * quantity);
    const createdAt = addDays(today(), -randInt(1, 20)) + ' 13:00:00';
    const info = db
      .prepare('INSERT INTO returns (return_no, sale_id, customer_id, user_id, user_name, total, refund_method, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .run('RET-' + String(r + 1).padStart(6, '0'), saleId, sale.customer_id, 2, 'منى عبد الرحمن', lineTotal, 'cash', pick(returnReasons), createdAt);
    const returnId = info.lastInsertRowid;
    db.prepare('INSERT INTO return_items (return_id, sale_item_id, product_id, batch_id, quantity, unit_price, line_total) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(returnId, item.id, item.product_id, item.batch_id, quantity, item.unit_price, lineTotal);
    if (item.batch_id) {
      addStock(db, {
        productId: item.product_id,
        batchId: item.batch_id,
        quantity: quantity,
        type: 'return',
        reason: 'مرتجع بيع',
        refType: 'return',
        refId: returnId,
        userName: 'منى عبد الرحمن'
      });
    }
  }
  summary.returns = 7;

  // ورديات مغلقة في الأيام السابقة
  for (let d = 1; d <= 5; d++) {
    const date = addDays(today(), -d);
    const userName = pick(cashierNames);
    const totals = db
      .prepare(
        "SELECT COALESCE(SUM(CASE WHEN payment_method = 'cash' THEN total ELSE 0 END), 0) AS cash, COALESCE(SUM(CASE WHEN payment_method = 'card' THEN total ELSE 0 END), 0) AS card, COALESCE(SUM(CASE WHEN payment_method = 'wallet' THEN total ELSE 0 END), 0) AS wallet, COALESCE(SUM(CASE WHEN payment_method = 'credit' THEN total ELSE 0 END), 0) AS credit FROM sales WHERE substr(created_at, 1, 10) = ? AND status = 'completed'"
      )
      .get(date);
    const opening = 500;
    const expected = round2(opening + Number(totals.cash));
    const closing = round2(expected - (chance(50) ? 0 : randInt(1, 15)));
    db.prepare(
      'INSERT INTO shifts (user_id, user_name, opened_at, closed_at, opening_cash, cash_sales, card_sales, wallet_sales, credit_sales, returns_total, expected_cash, closing_cash, difference, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?)'
    ).run(3, userName, date + ' 09:00:00', date + ' 22:00:00', opening, totals.cash, totals.card, totals.wallet, totals.credit, expected, closing, round2(closing - expected), 'closed');
  }

  const expenseRows = [
    ['إيجار المحل', 'إيجار', 6000],
    ['فاتورة كهرباء', 'مرافق', 850],
    ['فاتورة مياه', 'مرافق', 220],
    ['مرتب مساعد', 'مرتبات', 4500],
    ['أكياس وشنط', 'مستلزمات تشغيل', 400],
    ['نظافة وتعقيم', 'مستلزمات تشغيل', 350],
    ['صيانة ثلاجة الأدوية', 'صيانة', 700],
    ['إنترنت', 'مرافق', 300],
    ['مطبوعات وفواتير', 'مستلزمات تشغيل', 250],
    ['تأمين', 'تأمين', 1200]
  ];
  for (const row of expenseRows) {
    db.prepare('INSERT INTO expenses (title, category, amount, note, user_id, user_name, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)')
      .run(row[0], row[1], row[2], 'مصروف شهري', 'أحمد عطا', addDays(today(), -randInt(1, 28)) + ' 10:00:00');
  }

  db.prepare('INSERT INTO audit_log (user_id, user_name, action, entity, entity_id, details, ip, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .run(1, 'أحمد عطا', 'seed', 'system', null, 'تهيئة البيانات التجريبية للنظام', '127.0.0.1', created);

  summary.categories = CATEGORY_NAMES.length;
  summary.suppliers = supplierIds.length;
  summary.users = 4;
  return summary;
}

module.exports = { seedDatabase, PRODUCTS, CATEGORY_NAMES };
