// أدوات الصيدلي: حاسبات وأدوات يومية على نفس بيانات الصيدلية
App.register('tools', {
  render: async function (container) {
    container.innerHTML =
      Ui.pageHeader('أدوات الصيدلي', 'حاسبات وأدوات بتوفر وقت الوقوف على الكاونتر', '') +
      '<div class="grid-2" style="display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(320px,1fr))">' +

      /* 1) جرعة حسب الوزن */
      '<div class="card"><div class="card-head"><h3>حاسبة الجرعة حسب الوزن</h3></div>' +
      '<div class="field"><label>وزن المريض (كجم)</label><input type="number" id="dose-weight" value="20" min="1" step="0.5"></div>' +
      '<div class="field"><label>الجرعة (مجم لكل كجم)</label><input type="number" id="dose-mgkg" value="15" min="0" step="0.1"></div>' +
      '<div class="field"><label>تركيز الشراب (مجم لكل ٥ مل)</label><input type="number" id="dose-conc" value="250" min="1" step="1"></div>' +
      '<div class="field"><label>عدد الجرعات في اليوم</label><input type="number" id="dose-times" value="3" min="1" max="6"></div>' +
      '<div id="dose-out" class="notice" style="margin-top:10px"></div>' +
      '<p class="muted" style="font-size:12px;margin-top:8px">أداة حساب سريعة للعرض فقط — الجرعة النهائية مسؤولية الطبيب والصيدلي المسؤول.</p></div>' +

      /* 2) التسعير والهامش */
      '<div class="card"><div class="card-head"><h3>حاسبة السعر والهامش</h3></div>' +
      '<div class="field"><label>سعر الشراء</label><input type="number" id="price-cost" value="40" min="0" step="0.5"></div>' +
      '<div class="field"><label>نسبة الربح المطلوبة %</label><input type="number" id="price-margin" value="25" min="0" step="1"></div>' +
      '<div class="field"><label>ضريبة %</label><input type="number" id="price-vat" value="0" min="0" step="1"></div>' +
      '<div id="price-out" class="notice" style="margin-top:10px"></div></div>' +

      /* 3) الخصم */
      '<div class="card"><div class="card-head"><h3>حاسبة الخصم</h3></div>' +
      '<div class="field"><label>السعر قبل الخصم</label><input type="number" id="disc-price" value="120" min="0" step="0.5"></div>' +
      '<div class="field"><label>خصم %</label><input type="number" id="disc-percent" value="10" min="0" max="100" step="1"></div>' +
      '<div class="field"><label>خصم إضافي %</label><input type="number" id="disc-extra" value="0" min="0" max="100" step="1"></div>' +
      '<div id="disc-out" class="notice" style="margin-top:10px"></div></div>' +

      /* 4) التخفيف والوحدات */
      '<div class="card"><div class="card-head"><h3>تخفيف ووحدات</h3></div>' +
      '<div class="field"><label>التركيز الأصلي (مجم/مل)</label><input type="number" id="mix-c1" value="500" min="0" step="1"></div>' +
      '<div class="field"><label>الحجم المطلوب أخذه (مل)</label><input type="number" id="mix-v1" value="2" min="0" step="0.1"></div>' +
      '<div class="field"><label>التركيز المطلوب (مجم/مل)</label><input type="number" id="mix-c2" value="50" min="0" step="1"></div>' +
      '<div id="mix-out" class="notice" style="margin-top:10px"></div></div>' +

      /* 5) ملصق دواء */
      '<div class="card"><div class="card-head"><h3>ملصق دواء للطباعة</h3></div>' +
      '<div class="field"><label>اسم الدواء</label><input type="text" id="label-name" placeholder="أموكسيسيلين ٢٥٠"></div>' +
      '<div class="field"><label>الجرعة</label><input type="text" id="label-dose" placeholder="٥ مل"></div>' +
      '<div class="field"><label>عدد المرات</label><input type="text" id="label-times" placeholder="٣ مرات يوميًا"></div>' +
      '<div class="field"><label>المدة</label><input type="text" id="label-days" placeholder="٥ أيام"></div>' +
      '<div class="toolbar" style="margin-top:8px"><button class="primary-btn" id="label-print">اطبع الملصق</button></div></div>' +

      /* 6) بحث سريع */
      '<div class="card"><div class="card-head"><h3>بحث سريع عن صنف</h3></div>' +
      '<div class="field"><label>اسم أو باركود</label><input type="text" id="find-term" placeholder="اكتب حرفين على الأقل"></div>' +
      '<div id="find-out"></div></div>' +

      /* 7) صلاحية قريبة */
      '<div class="card"><div class="card-head"><h3>صلاحية قريبة</h3></div>' +
      '<div id="exp-out"></div></div>' +

      /* 8) إعادة الطلب */
      '<div class="card"><div class="card-head"><h3>قائمة إعادة الطلب</h3><span class="spacer"></span><button class="ghost-btn" id="reorder-csv">تنزيل CSV</button></div>' +
      '<div id="reorder-out"></div></div>' +

      /* 9) فاتورة سريعة */
      '<div class="card"><div class="card-head"><h3>حاسبة فاتورة</h3></div>' +
      '<div class="field"><label>الإجمالي قبل الضريبة</label><input type="number" id="bill-total" value="300" min="0" step="0.5"></div>' +
      '<div class="field"><label>ضريبة %</label><input type="number" id="bill-vat" value="14" min="0" step="1"></div>' +
      '<div class="field"><label>خصم</label><input type="number" id="bill-disc" value="0" min="0" step="0.5"></div>' +
      '<div id="bill-out" class="notice" style="margin-top:10px"></div></div>' +

      /* 10) مؤشرات سريعة */
      '<div class="card"><div class="card-head"><h3>مؤشرات سريعة</h3></div>' +
      '<div id="kpi-out"></div></div>' +

      '</div>';

    const $ = (id) => container.querySelector('#' + id);
    const money = (value) => Ui.money(value);

    /* 1) الجرعة */
    function dose() {
      const weight = Number($('dose-weight').value) || 0;
      const perKg = Number($('dose-mgkg').value) || 0;
      const conc = Number($('dose-conc').value) || 0;
      const times = Number($('dose-times').value) || 1;
      const totalMg = weight * perKg;
      const mlPerDose = conc > 0 ? (totalMg / conc) * 5 : 0;
      const dayMg = totalMg * times;
      $('dose-out').innerHTML =
        '<div><b>الجرعة الواحدة:</b> ' + Ui.number(totalMg.toFixed(1)) + ' مجم ≈ ' + Ui.number(mlPerDose.toFixed(2)) + ' مل</div>' +
        '<div><b>في اليوم:</b> ' + Ui.number(dayMg.toFixed(1)) + ' مجم في ' + times + ' جرعات</div>' +
        '<div><b>الزجاجة ١٢٠ مل تكفي:</b> ' + (mlPerDose > 0 ? Math.floor(120 / (mlPerDose * times)) + ' يوم' : '—') + '</div>';
    }

    /* 2) السعر */
    function price() {
      const cost = Number($('price-cost').value) || 0;
      const margin = Number($('price-margin').value) || 0;
      const vat = Number($('price-vat').value) || 0;
      const sell = cost * (1 + margin / 100);
      const withVat = sell * (1 + vat / 100);
      $('price-out').innerHTML =
        '<div><b>سعر البيع قبل الضريبة:</b> ' + money(sell) + '</div>' +
        '<div><b>بعد الضريبة:</b> ' + money(withVat) + '</div>' +
        '<div><b>الربح للوحدة:</b> ' + money(sell - cost) + '</div>' +
        '<div><b>الهامش الفعلي:</b> ' + (sell > 0 ? Math.round(((sell - cost) / sell) * 100) : 0) + '%</div>';
    }

    /* 3) الخصم */
    function discount() {
      const base = Number($('disc-price').value) || 0;
      const percent = Number($('disc-percent').value) || 0;
      const extra = Number($('disc-extra').value) || 0;
      const afterFirst = base * (1 - percent / 100);
      const final = afterFirst * (1 - extra / 100);
      $('disc-out').innerHTML =
        '<div><b>بعد الخصم الأول:</b> ' + money(afterFirst) + '</div>' +
        '<div><b>السعر النهائي:</b> ' + money(final) + '</div>' +
        '<div><b>قيمة الخصم:</b> ' + money(base - final) + ' (' + (base > 0 ? Math.round(((base - final) / base) * 100) : 0) + '%)</div>';
    }

    /* 4) التخفيف */
    function mix() {
      const c1 = Number($('mix-c1').value) || 0;
      const v1 = Number($('mix-v1').value) || 0;
      const c2 = Number($('mix-c2').value) || 0;
      const mg = c1 * v1;
      const finalVolume = c2 > 0 ? mg / c2 : 0;
      $('mix-out').innerHTML =
        '<div><b>الكمية المأخوذة:</b> ' + Ui.number(mg.toFixed(1)) + ' مجم</div>' +
        '<div><b>الحجم النهائي بعد التخفيف:</b> ' + Ui.number(finalVolume.toFixed(1)) + ' مل</div>' +
        '<div><b>ماء معقّم يُضاف:</b> ' + Ui.number(Math.max(0, finalVolume - v1).toFixed(1)) + ' مل</div>';
    }

    /* 5) الملصق */
    function printLabel() {
      const name = $('label-name').value || '—';
      const doseText = $('label-dose').value || '';
      const timesText = $('label-times').value || '';
      const daysText = $('label-days').value || '';
      Ui.printHtml(
        '<div style="font-family:Cairo,Tahoma,sans-serif;padding:10px;border:2px solid #111;border-radius:10px;width:320px">' +
        '<div style="font-size:18px;font-weight:800">' + Ui.esc(name) + '</div>' +
        '<div style="font-size:14px;margin-top:6px">الجرعة: ' + Ui.esc(doseText) + '</div>' +
        '<div style="font-size:14px">التكرار: ' + Ui.esc(timesText) + '</div>' +
        '<div style="font-size:14px">المدة: ' + Ui.esc(daysText) + '</div>' +
        '<div style="font-size:11px;margin-top:8px;color:#555">صيدلية عطا — اتبع تعليمات الطبيب</div></div>'
      );
    }

    /* 6) بحث */
    let searchTimer = null;
    async function find(term) {
      const box = $('find-out');
      if (!term || term.length < 2) { box.innerHTML = '<p class="muted">اكتب حرفين على الأقل.</p>'; return; }
      box.innerHTML = '<p class="muted">جارٍ البحث…</p>';
      try {
        const data = await Api.get('/api/products?search=' + encodeURIComponent(term) + '&limit=8');
        if (!data.items || !data.items.length) { box.innerHTML = '<p class="muted">مفيش صنف بالاسم ده.</p>'; return; }
        box.innerHTML = data.items.map(function (item) {
          return '<div class="row" style="justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)">' +
            '<span><b>' + Ui.esc(item.name) + '</b><br><small class="muted">' + Ui.esc(item.barcode || '') + '</small></span>' +
            '<span>' + Ui.number(item.stock) + ' ' + Ui.esc(item.unit || '') + ' · ' + money(item.price) + '</span></div>';
        }).join('');
      } catch (error) {
        box.innerHTML = '<p class="muted">' + Ui.esc(error.message) + '</p>';
      }
    }

    /* 7 و8) التنبيهات */
    let alerts = null;
    async function loadAlerts() {
      try {
        alerts = await Api.get('/api/alerts');
      } catch (error) {
        $('exp-out').innerHTML = '<p class="muted">' + Ui.esc(error.message) + '</p>';
        $('reorder-out').innerHTML = '';
        $('kpi-out').innerHTML = '';
        return;
      }
      const expiring = (alerts.visible || []).find(function (group) { return group.type === 'expiring'; });
      const expired = (alerts.visible || []).find(function (group) { return group.type === 'expired'; });
      $('exp-out').innerHTML = (expiring && expiring.items.length) || (expired && expired.items.length)
        ? ((expiring ? expiring.items.slice(0, 6).map(function (item) {
          return '<div class="row" style="justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)"><span>' + Ui.esc(item.name || item.batch_no || '') + '</span><span>' + Ui.number(item.days_left) + ' يوم</span></div>';
        }).join('') : '') +
          (expired && expired.items.length ? '<p class="muted" style="margin-top:8px">منتهي الصلاحية: ' + expired.items.length + ' تشغيلة</p>' : ''))
        : '<p class="muted">مفيش تشغيلات قريبة من الانتهاء.</p>';

      const low = (alerts.visible || []).find(function (group) { return group.type === 'low_stock'; });
      const out = (alerts.visible || []).find(function (group) { return group.type === 'out_of_stock'; });
      const rows = [];
      if (out) out.items.forEach(function (item) { rows.push({ name: item.name, stock: item.stock, min: item.min_stock }); });
      if (low) low.items.forEach(function (item) { rows.push({ name: item.name, stock: item.stock, min: item.min_stock }); });
      $('reorder-out').innerHTML = rows.length
        ? '<table class="table"><thead><tr><th>الصنف</th><th>المتاح</th><th>الحد الأدنى</th><th>المطلوب</th></tr></thead><tbody>' +
          rows.slice(0, 12).map(function (row) {
            return '<tr><td>' + Ui.esc(row.name) + '</td><td>' + Ui.number(row.stock) + '</td><td>' + Ui.number(row.min) + '</td><td>' + Ui.number(Math.max(0, row.min - row.stock)) + '</td></tr>';
          }).join('') + '</tbody></table>'
        : '<p class="muted">كل الأصناف فوق الحد الأدنى.</p>';
      $('reorder-out').dataset.rows = JSON.stringify(rows);

      $('kpi-out').innerHTML =
        '<div class="row" style="justify-content:space-between"><span>إجمالي التنبيهات</span><b>' + Ui.number(alerts.total || 0) + '</b></div>' +
        '<div class="row" style="justify-content:space-between"><span>أصناف ناقصة</span><b>' + (out ? out.items.length : 0) + '</b></div>' +
        '<div class="row" style="justify-content:space-between"><span>أصناف تحت الحد</span><b>' + (low ? low.items.length : 0) + '</b></div>' +
        '<div class="row" style="justify-content:space-between"><span>تشغيلات قرب الانتهاء</span><b>' + (expiring ? expiring.items.length : 0) + '</b></div>';
    }

    /* 9) الفاتورة */
    function bill() {
      const total = Number($('bill-total').value) || 0;
      const vat = Number($('bill-vat').value) || 0;
      const disc = Number($('bill-disc').value) || 0;
      const base = Math.max(0, total - disc);
      const vatValue = base * (vat / 100);
      $('bill-out').innerHTML =
        '<div><b>قبل الضريبة:</b> ' + money(base) + '</div>' +
        '<div><b>الضريبة:</b> ' + money(vatValue) + '</div>' +
        '<div><b>الإجمالي:</b> ' + money(base + vatValue) + '</div>';
    }

    function csv() {
      const rows = JSON.parse($('reorder-out').dataset.rows || '[]');
      const lines = [['الصنف', 'المتاح', 'الحد الأدنى', 'المطلوب']].concat(rows.map(function (row) {
        return [row.name, row.stock, row.min, Math.max(0, row.min - row.stock)];
      }));
      const text = '\ufeff' + lines.map(function (line) {
        return line.map(function (cell) { return '"' + String(cell).replace(/"/g, '""') + '"'; }).join(',');
      }).join('\r\n');
      const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'reorder.csv';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
    }

    const bind = function (ids, fn) {
      ids.forEach(function (id) {
        const el = $(id);
        if (el) el.addEventListener('input', fn);
      });
    };

    bind(['dose-weight', 'dose-mgkg', 'dose-conc', 'dose-times'], dose);
    bind(['price-cost', 'price-margin', 'price-vat'], price);
    bind(['disc-price', 'disc-percent', 'disc-extra'], discount);
    bind(['mix-c1', 'mix-v1', 'mix-c2'], mix);
    bind(['bill-total', 'bill-vat', 'bill-disc'], bill);
    $('label-print').addEventListener('click', printLabel);
    $('reorder-csv').addEventListener('click', csv);
    $('find-term').addEventListener('input', function (event) {
      clearTimeout(searchTimer);
      const term = event.target.value.trim();
      searchTimer = setTimeout(function () { find(term); }, 300);
    });

    dose(); price(); discount(); mix(); bill();
    await loadAlerts();
  }
});
