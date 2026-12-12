// صفحة المساعدة
App.register('help', {
  render: async function (container) {
    container.innerHTML =
      Ui.pageHeader('مساعدة سريعة', 'خطوات العمل اليومية داخل صيدلية عطا', '') +
      '<div class="grid-2">' +
      '<div class="card"><div class="card-head"><h3>البداية</h3></div><div class="kv">' +
      '<div class="row"><span>١</span><span>سجّل الدخول بحسابك من شاشة الدخول</span></div>' +
      '<div class="row"><span>٢</span><span>افتح وردية من زر «الوردية» في نقطة البيع لتسجيل النقد</span></div>' +
      '<div class="row"><span>٣</span><span>ابحث عن الصنف أو امسح الباركود ثم اضغط «حفظ الفاتورة»</span></div>' +
      '<div class="row"><span>٤</span><span>اطبع الإيصال من نافذة الفاتورة أو من شاشة الفواتير</span></div>' +
      '</div></div>' +
      '<div class="card"><div class="card-head"><h3>المخزون</h3></div><div class="kv">' +
      '<div class="row"><span>إضافة صنف</span><span>الأصناف ← صنف جديد، واترك الباركود فارغًا ليُولَّد تلقائيًا</span></div>' +
      '<div class="row"><span>تشغيلة جديدة</span><span>التشغيلات ← تشغيلة جديدة بتاريخ الانتهاء والكمية</span></div>' +
      '<div class="row"><span>إعدام</span><span>من صف التشغيلة اضغط «إعدام» واكتب السبب</span></div>' +
      '<div class="row"><span>الصرف</span><span>النظام يصرف من الأقرب انتهاءً أولًا تلقائيًا</span></div>' +
      '</div></div>' +
      '</div>' +
      '<div class="grid-2" style="margin-top:12px">' +
      '<div class="card"><div class="card-head"><h3>المشتريات والموردون</h3></div><div class="kv">' +
      '<div class="row"><span>أمر شراء</span><span>المشتريات ← أمر شراء جديد، أضف الأصناف والتكاليف وتواريخ الانتهاء</span></div>' +
      '<div class="row"><span>استلام</span><span>افتح الطلب ثم «استلام» فيزيد المخزون وتُنشأ التشغيلات</span></div>' +
      '<div class="row"><span>دفعة</span><span>الموردون ← دفعة لتسجيل ما دُفع نقدًا أو تحويلًا</span></div>' +
      '</div></div>' +
      '<div class="card"><div class="card-head"><h3>المرتجعات والتقارير</h3></div><div class="kv">' +
      '<div class="row"><span>مرتجع</span><span>المرتجعات ← مرتجع جديد، اكتب رقم الفاتورة وحدد الكميات</span></div>' +
      '<div class="row"><span>التقارير</span><span>اختر التقرير، حدد الفترة، ثم صدّر CSV أو اطبع</span></div>' +
      '<div class="row"><span>التنبيهات</span><span>أيقونة الجرس أعلى الشاشة تعرض كل ما يحتاج إجراءً</span></div>' +
      '</div></div>' +
      '</div>' +
      '<div class="card" style="margin-top:12px"><div class="card-head"><h3>اختصارات لوحة المفاتيح</h3></div><div class="kv">' +
      '<div class="row"><span>F2</span><span>الانتقال لمربع البحث في نقطة البيع</span></div>' +
      '<div class="row"><span>F4</span><span>حفظ الفاتورة الحالية</span></div>' +
      '<div class="row"><span>Enter</span><span>إضافة الصنف بالباركود مباشرة</span></div>' +
      '<div class="row"><span>Ctrl + K</span><span>البحث الشامل في الأصناف والعملاء والفواتير والموردين</span></div>' +
      '<div class="row"><span>؟</span><span>فتح صفحة المساعدة في أي وقت</span></div>' +
      '</div></div>';
  }
});
