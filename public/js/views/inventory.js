// حركات المخزون والتسوية والتقييم
App.register('inventory', {
  render: async function (container) {
    const state = { page: 1, type: '', from: '', to: '' };

    container.innerHTML =
      Ui.pageHeader('حركات المخزون', 'كل دخول وخروج على المخزون مع تقييم لحظي', '') +
      '<div class="tabs"><button class="tab active" data-tab="movements">الحركات</button><button class="tab" data-tab="adjust">تسوية جرد</button><button class="tab" data-tab="valuation">تقييم المخزون</button></div>' +
      '<div id="inventory-body"></div>';

    const body = container.querySelector('#inventory-body');
    const tabs = container.querySelectorAll('.tab');
    const typeNames = { sale: 'بيع', purchase: 'شراء', return: 'مرتجع', adjust: 'تسوية', damage: 'إعدام', void: 'إلغاء فاتورة', initial: 'رصيد افتتاحي' };

    function setTab(name) {
      tabs.forEach(function (tab) {
        tab.classList.toggle('active', tab.dataset.tab === name);
      });
      if (name === 'movements') renderMovements();
      if (name === 'adjust') renderAdjust();
      if (name === 'valuation') renderValuation();
    }

    async function renderMovements() {
      body.innerHTML =
        '<div class="toolbar">' +
        '<select id="movement-type"><option value="">كل الأنواع</option>' +
        Object.keys(typeNames)
          .map(function (key) {
            return '<option value="' + key + '">' + typeNames[key] + '</option>';
          })
          .join('') +
        '</select>' +
        '<input type="date" id="movement-from" title="من تاريخ">' +
        '<input type="date" id="movement-to" title="إلى تاريخ">' +
        '<button class="ghost-btn" id="movement-export">' + Icons.svg('download', 16) + ' تصدير</button>' +
        '</div>' +
        '<div id="movements-table"></div><div id="movements-pagination"></div>';
      const tableBox = body.querySelector('#movements-table');
      const paginationBox = body.querySelector('#movements-pagination');

      async function load() {
        Ui.loading(tableBox, 'جارٍ تحميل الحركات...');
        try {
          const data = await Api.get(
            '/api/inventory/movements?page=' +
              state.page +
              '&per_page=30&type=' +
              state.type +
              (state.from ? '&from=' + state.from : '') +
              (state.to ? '&to=' + state.to : '')
          );
          tableBox.innerHTML = Ui.table(
            [
              { title: 'التاريخ', render: function (row) { return Ui.date(row.created_at, true); } },
              { title: 'الصنف', render: function (row) { return Ui.esc(row.product_name); } },
              {
                title: 'النوع',
                render: function (row) {
                  const positive = Number(row.quantity) > 0;
                  return Ui.badge(typeNames[row.type] || row.type, positive ? 'ok' : 'info');
                }
              },
              {
                title: 'الكمية',
                align: 'end',
                render: function (row) {
                  return '<strong>' + (Number(row.quantity) > 0 ? '+' : '') + Ui.number(row.quantity) + '</strong>';
                }
              },
              { title: 'الرصيد بعد', align: 'end', render: function (row) { return Ui.number(row.balance_after); } },
              { title: 'السبب', render: function (row) { return Ui.esc(row.reason || '—'); } },
              { title: 'المستخدم', render: function (row) { return Ui.esc(row.user_name || 'النظام'); } }
            ],
            data.items,
            { emptyMessage: 'لا توجد حركات في هذه الفترة' }
          );
          paginationBox.innerHTML = '';
          paginationBox.appendChild(
            Ui.pagination(data, function (page) {
              state.page = page;
              load();
            })
          );
        } catch (error) {
          tableBox.innerHTML = Ui.empty(error.message);
        }
      }

      body.querySelector('#movement-type').addEventListener('change', function (event) {
        state.type = event.target.value;
        state.page = 1;
        load();
      });
      body.querySelector('#movement-from').addEventListener('change', function (event) {
        state.from = event.target.value;
        load();
      });
      body.querySelector('#movement-to').addEventListener('change', function (event) {
        state.to = event.target.value;
        load();
      });
      body.querySelector('#movement-export').addEventListener('click', function () {
        window.location.href = '/api/reports/csv?type=movements' + (state.from ? '&from=' + state.from : '') + (state.to ? '&to=' + state.to : '');
      });
      await load();
    }

    function renderAdjust() {
      body.innerHTML =
        '<div class="card" style="max-width:560px">' +
        '<div class="card-head"><h3>تسوية جرد</h3></div>' +
        '<p class="small muted">استخدم رقمًا موجبًا للزيادة وسالبًا للنقص، مع ذكر السبب ليُسجل في حركة المخزون.</p>' +
        ProductPicker.html('adjust-product', 'الصنف') +
        '<div class="form-grid" style="margin-top:10px">' +
        '<label class="field"><span>الكمية (موجب/سالب)</span><input type="number" id="adjust-quantity" value="1"></label>' +
        '<label class="field"><span>السبب</span><input id="adjust-reason" placeholder="جرد فعلي / تالف / فرق كمية"></label>' +
        '</div>' +
        '<button class="primary-btn" id="save-adjust" style="margin-top:12px">' + Icons.svg('check', 18) + ' تسجيل التسوية</button>' +
        '</div>';
      let selected = null;
      ProductPicker.bind('adjust-product', function (product) {
        selected = product;
      });
      body.querySelector('#save-adjust').addEventListener('click', async function () {
        if (!selected) {
          Ui.toast('اختر الصنف أولًا', 'error');
          return;
        }
        try {
          const result = await Api.post('/api/inventory/adjust', {
            product_id: selected.id,
            quantity: Number(body.querySelector('#adjust-quantity').value || 0),
            reason: body.querySelector('#adjust-reason').value.trim() || 'تسوية جرد'
          });
          Ui.toast('تم تسجيل التسوية، الرصيد الحالي ' + Ui.number(result.stock), 'success');
          App.refreshAlerts();
        } catch (error) {
          Ui.error(error);
        }
      });
    }

    async function renderValuation() {
      Ui.loading(body, 'جارٍ حساب التقييم...');
      try {
        const data = await Api.get('/api/reports/stock-valuation');
        body.innerHTML =
          '<div class="stat-grid">' +
          '<div class="stat-card"><span class="label">عدد الوحدات</span><span class="value">' + Ui.number(data.totals.units) + '</span></div>' +
          '<div class="stat-card"><span class="label">قيمة المخزون بالتكلفة</span><span class="value">' + Ui.money(data.totals.cost_value) + '</span></div>' +
          '<div class="stat-card"><span class="label">قيمة المخزون بالبيع</span><span class="value">' + Ui.money(data.totals.retail_value) + '</span></div>' +
          '<div class="stat-card accent"><span class="label">الربح المتوقع</span><span class="value">' + Ui.money(data.totals.profit) + '</span></div>' +
          '</div>' +
          Ui.table(
            [
              { title: 'التصنيف', render: function (row) { return Ui.esc(row.category); } },
              { title: 'عدد الأصناف', align: 'end', render: function (row) { return Ui.number(row.products); } },
              { title: 'الوحدات', align: 'end', render: function (row) { return Ui.number(row.units); } },
              { title: 'التكلفة', align: 'end', render: function (row) { return Ui.money(row.cost_value); } },
              { title: 'البيع', align: 'end', render: function (row) { return Ui.money(row.retail_value); } },
              { title: 'الربح المتوقع', align: 'end', render: function (row) { return Ui.money(row.profit); } }
            ],
            data.rows,
            { emptyMessage: 'لا يوجد مخزون' }
          );
      } catch (error) {
        body.innerHTML = Ui.empty(error.message);
      }
    }

    tabs.forEach(function (tab) {
      tab.addEventListener('click', function () {
        setTab(tab.dataset.tab);
      });
    });

    setTab('movements');
  }
});
