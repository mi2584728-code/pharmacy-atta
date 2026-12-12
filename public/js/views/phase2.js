// التقفيل اليومي والعروض والمصروفات
App.register('closing', {
  render: async function (container) {
    container.innerHTML =
      Ui.pageHeader('التقفيل اليومي', 'تجميع مبيعات اليوم ومطابقة النقد قبل إغلاق اليوم', '<button class="ghost-btn" id="print-closing">' + Icons.svg('print', 16) + ' طباعة الملخص</button><button class="primary-btn" id="close-day">' + Icons.svg('check', 18) + ' تقفيل اليوم</button>') +
      '<div class="grid-2"><div class="card"><div class="card-head"><h3>ملخص اليوم</h3><span class="spacer"></span><input type="date" id="closing-date" value="' + Ui.today() + '"></div><div id="closing-preview" class="kv"></div></div>' +
      '<div class="card"><div class="card-head"><h3>تقفيلات سابقة</h3></div><div id="closings-list" class="mini-list"><span class="muted small">جارٍ التحميل...</span></div></div></div>';

    const preview = container.querySelector('#closing-preview');
    const listBox = container.querySelector('#closings-list');
    const dateInput = container.querySelector('#closing-date');
    let current = null;

    async function loadPreview() {
      Ui.loading(preview, 'جارٍ الحساب...');
      try {
        const data = await Api.get('/api/closings/preview?date=' + dateInput.value);
        current = data.preview;
        preview.innerHTML =
          '<div class="row"><span>عدد الفواتير</span><strong>' + Ui.number(current.invoices) + '</strong></div>' +
          '<div class="row"><span>إجمالي المبيعات</span><strong>' + Ui.money(current.total_sales) + '</strong></div>' +
          '<div class="row"><span>نقدي</span><strong>' + Ui.money(current.cash_total) + '</strong></div>' +
          '<div class="row"><span>بطاقة</span><strong>' + Ui.money(current.card_total) + '</strong></div>' +
          '<div class="row"><span>محفظة</span><strong>' + Ui.money(current.wallet_total) + '</strong></div>' +
          '<div class="row"><span>آجل</span><strong>' + Ui.money(current.credit_total) + '</strong></div>' +
          '<div class="row"><span>مرتجعات</span><strong>' + Ui.money(current.total_returns) + '</strong></div>' +
          '<div class="row"><span>مصروفات</span><strong>' + Ui.money(current.expenses_total) + '</strong></div>' +
          '<div class="row"><span>النقد المتوقع</span><strong>' + Ui.money(current.expected_cash) + '</strong></div>';
      } catch (error) {
        preview.innerHTML = '<div class="danger-box">' + Ui.esc(error.message) + '</div>';
      }
    }

    async function loadClosings() {
      try {
        const data = await Api.get('/api/closings');
        let rows = '';
        for (const row of data.items) {
          rows =
            rows +
            '<div class="mini-row"><span class="grow">' +
            Ui.date(row.closing_date) +
            ' — ' +
            Ui.number(row.invoices) +
            ' فاتورة</span><span class="muted small">متوقع ' +
            Ui.money(row.expected_cash) +
            ' / معدود ' +
            Ui.money(row.counted_cash) +
            '</span><strong>' +
            Ui.money(row.difference) +
            '</strong></div>';
        }
        listBox.innerHTML = rows || '<span class="muted small">لا توجد تقفيلات</span>';
      } catch (error) {
        listBox.innerHTML = '<span class="muted small">تعذر التحميل</span>';
      }
    }

    container.querySelector('#print-closing').addEventListener('click', function () {
      if (!current) return;
      const pharmacy = App.state.settings.pharmacy_name || 'صيدلية عطا';
      let html = '<h2>' + Ui.esc(pharmacy) + ' — ملخص تقفيل يوم ' + Ui.date(current.date) + '</h2>';
      html = html + '<table style="width:100%;border-collapse:collapse;margin-top:10px">';
      const rows = [
        ['عدد الفواتير', Ui.number(current.invoices)],
        ['إجمالي المبيعات', Ui.money(current.total_sales)],
        ['نقدي', Ui.money(current.cash_total)],
        ['بطاقة', Ui.money(current.card_total)],
        ['محفظة', Ui.money(current.wallet_total)],
        ['آجل', Ui.money(current.credit_total)],
        ['مرتجعات', Ui.money(current.total_returns)],
        ['مصروفات', Ui.money(current.expenses_total)],
        ['النقد المتوقع', Ui.money(current.expected_cash)]
      ];
      for (const row of rows) {
        html = html + '<tr><td>' + row[0] + '</td><td style="text-align:left">' + row[1] + '</td></tr>';
      }
      html = html + '</table>';
      Ui.printHtml(html);
    });

    container.querySelector('#close-day').addEventListener('click', function () {
      if (!current) return;
      Ui.modal({
        title: 'تقفيل يوم ' + Ui.date(current.date),
        content:
          '<div class="hint-box" style="margin-bottom:10px">النقد المتوقع: <strong>' + Ui.money(current.expected_cash) + '</strong></div>' +
          '<label class="field"><span>النقد المعدود في الدرج</span><input type="number" step="0.5" id="counted-cash" value="' + current.expected_cash.toFixed(2) + '"></label>' +
          '<label class="field" style="margin-top:8px"><span>ملاحظات</span><input id="closing-notes"></label>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-closing">تقفيل</button>',
        onMount: function (element, close) {
          element.querySelector('#save-closing').addEventListener('click', async function () {
            try {
              const result = await Api.post('/api/closings', {
                date: current.date,
                counted_cash: Number(element.querySelector('#counted-cash').value || 0),
                notes: element.querySelector('#closing-notes').value.trim()
              });
              Ui.toast('تم التقفيل، الفرق ' + Ui.money(result.difference), 'success');
              close();
              loadClosings();
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    });

    dateInput.addEventListener('change', loadPreview);
    await loadPreview();
    await loadClosings();
  }
});

App.register('offers', {
  render: async function (container) {
    container.innerHTML =
      Ui.pageHeader('العروض والخصومات', 'خصم تلقائي على صنف أو تصنيف خلال فترة محددة', App.can('products.write') ? '<button class="primary-btn" id="add-offer">' + Icons.svg('plus', 18) + ' عرض جديد</button>' : '') +
      '<div id="offers-table"></div>';
    const tableBox = container.querySelector('#offers-table');
    let categories = [];
    let products = [];

    async function load() {
      Ui.loading(tableBox, 'جارٍ تحميل العروض...');
      try {
        const data = await Api.get('/api/offers');
        tableBox.innerHTML = Ui.table(
          [
            { title: 'العرض', render: function (row) { return '<strong>' + Ui.esc(row.title) + '</strong>'; } },
            { title: 'يطبق على', render: function (row) { return Ui.esc(row.target_name) + ' (' + (row.target_type === 'product' ? 'صنف' : 'تصنيف') + ')'; } },
            { title: 'النسبة', align: 'end', render: function (row) { return row.percent + '%'; } },
            { title: 'من', render: function (row) { return Ui.date(row.starts_at); } },
            { title: 'إلى', render: function (row) { return Ui.date(row.ends_at); } },
            { title: 'الحالة', render: function (row) { return row.active ? Ui.badge('نشط', 'ok') : Ui.badge('موقوف', 'neutral'); } },
            {
              title: '',
              render: function (row) {
                if (!App.can('products.write')) return '';
                return (
                  '<div class="table-actions"><button class="ghost-btn small-btn" data-toggle="' +
                  row.id +
                  '" data-active="' +
                  row.active +
                  '">' +
                  (row.active ? 'إيقاف' : 'تنشيط') +
                  '</button><button class="ghost-btn small-btn" data-delete="' +
                  row.id +
                  '">حذف</button></div>'
                );
              }
            }
          ],
          data.items,
          { emptyMessage: 'لا توجد عروض' }
        );
      } catch (error) {
        tableBox.innerHTML = Ui.empty(error.message);
      }
    }

    async function openForm() {
      const categoriesData = await Api.get('/api/categories');
      const productsData = await Api.get('/api/products?per_page=100');
      categories = categoriesData.items;
      products = productsData.items;
      let categoryOptions = '';
      for (const category of categories) {
        categoryOptions = categoryOptions + '<option value="' + category.id + '">' + Ui.esc(category.name) + '</option>';
      }
      let productOptions = '';
      for (const product of products) {
        productOptions = productOptions + '<option value="' + product.id + '">' + Ui.esc(product.name) + '</option>';
      }
      Ui.modal({
        title: 'عرض جديد',
        content:
          '<div class="form-grid">' +
          '<label class="field full"><span>عنوان العرض</span><input id="offer-title" placeholder="خصم الشتاء"></label>' +
          '<label class="field"><span>النسبة %</span><input type="number" step="1" id="offer-percent" value="10"></label>' +
          '<label class="field"><span>النوع</span><select id="offer-type"><option value="product">صنف</option><option value="category">تصنيف</option></select></label>' +
          '<label class="field full" id="offer-product-wrap"><span>الصنف</span><select id="offer-product">' + productOptions + '</select></label>' +
          '<label class="field full" id="offer-category-wrap" hidden><span>التصنيف</span><select id="offer-category">' + categoryOptions + '</select></label>' +
          '<label class="field"><span>من تاريخ</span><input type="date" id="offer-start" value="' + Ui.today() + '"></label>' +
          '<label class="field"><span>إلى تاريخ</span><input type="date" id="offer-end" value="' + Ui.today() + '"></label>' +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-offer">حفظ</button>',
        onMount: function (element, close) {
          element.querySelector('#offer-type').addEventListener('change', function (event) {
            const isProduct = event.target.value === 'product';
            element.querySelector('#offer-product-wrap').hidden = !isProduct;
            element.querySelector('#offer-category-wrap').hidden = isProduct;
          });
          element.querySelector('#save-offer').addEventListener('click', async function () {
            const type = element.querySelector('#offer-type').value;
            try {
              await Api.post('/api/offers', {
                title: element.querySelector('#offer-title').value.trim() || 'عرض',
                percent: Number(element.querySelector('#offer-percent').value || 0),
                target_type: type,
                target_id: Number(type === 'product' ? element.querySelector('#offer-product').value : element.querySelector('#offer-category').value),
                starts_at: element.querySelector('#offer-start').value,
                ends_at: element.querySelector('#offer-end').value
              });
              Ui.toast('تم حفظ العرض', 'success');
              close();
              load();
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    }

    tableBox.addEventListener('click', async function (event) {
      const toggle = event.target.closest('[data-toggle]');
      const remove = event.target.closest('[data-delete]');
      if (toggle) {
        await Api.put('/api/offers/' + toggle.dataset.toggle, { active: toggle.dataset.active === '0' });
        load();
      }
      if (remove) {
        const confirmed = await Ui.confirm('حذف العرض؟', { okText: 'حذف' });
        if (!confirmed) return;
        await Api.del('/api/offers/' + remove.dataset.delete);
        load();
      }
    });

    const addButton = container.querySelector('#add-offer');
    if (addButton) addButton.addEventListener('click', openForm);

    await load();
  }
});

App.register('expenses', {
  render: async function (container) {
    container.innerHTML =
      Ui.pageHeader('المصروفات', 'مصروفات التشغيل اليومية وتأثيرها على تقفيل اليوم', '<button class="primary-btn" id="add-expense">' + Icons.svg('plus', 18) + ' مصروف جديد</button>') +
      '<div id="expenses-table"></div>';
    const tableBox = container.querySelector('#expenses-table');

    async function load() {
      Ui.loading(tableBox, 'جارٍ تحميل المصروفات...');
      try {
        const data = await Api.get('/api/expenses');
        const total = data.items.reduce(function (sum, row) {
          return sum + Number(row.amount);
        }, 0);
        tableBox.innerHTML =
          '<div class="hint-box" style="margin-bottom:10px">إجمالي المصروفات المسجلة: <strong>' + Ui.money(total) + '</strong></div>' +
          Ui.table(
            [
              { title: 'البند', render: function (row) { return '<strong>' + Ui.esc(row.title) + '</strong>'; } },
              { title: 'النوع', render: function (row) { return Ui.esc(row.category || '—'); } },
              { title: 'القيمة', align: 'end', render: function (row) { return Ui.money(row.amount); } },
              { title: 'التاريخ', render: function (row) { return Ui.date(row.created_at, true); } },
              { title: '', render: function (row) { return '<button class="ghost-btn small-btn" data-delete="' + row.id + '">حذف</button>'; } }
            ],
            data.items,
            { emptyMessage: 'لا توجد مصروفات' }
          );
      } catch (error) {
        tableBox.innerHTML = Ui.empty(error.message);
      }
    }

    container.querySelector('#add-expense').addEventListener('click', function () {
      Ui.modal({
        title: 'مصروف جديد',
        content:
          '<div class="form-grid">' +
          '<label class="field full"><span>البند</span><input id="expense-title" placeholder="فاتورة كهرباء"></label>' +
          '<label class="field"><span>النوع</span><input id="expense-category" placeholder="مرافق"></label>' +
          '<label class="field"><span>القيمة</span><input type="number" step="0.5" id="expense-amount" value="0"></label>' +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-expense">حفظ</button>',
        onMount: function (element, close) {
          element.querySelector('#save-expense').addEventListener('click', async function () {
            try {
              await Api.post('/api/expenses', {
                title: element.querySelector('#expense-title').value.trim(),
                category: element.querySelector('#expense-category').value.trim(),
                amount: Number(element.querySelector('#expense-amount').value || 0)
              });
              Ui.toast('تم تسجيل المصروف', 'success');
              close();
              load();
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    });

    tableBox.addEventListener('click', async function (event) {
      const button = event.target.closest('[data-delete]');
      if (!button) return;
      const confirmed = await Ui.confirm('حذف المصروف؟', { okText: 'حذف' });
      if (!confirmed) return;
      await Api.del('/api/expenses/' + button.dataset.delete);
      load();
    });

    await load();
  }
});
