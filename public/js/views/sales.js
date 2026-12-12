// الفواتير
App.register('sales', {
  render: async function (container, params) {
    const state = {
      page: 1,
      search: params.get('search') || '',
      method: '',
      status: '',
      from: params.get('from') || '',
      to: params.get('to') || ''
    };

    container.innerHTML =
      Ui.pageHeader('الفواتير', 'كل عمليات البيع مع إمكانية الطباعة والإلغاء', '<button class="primary-btn" data-nav="pos">' + Icons.svg('plus', 18) + ' فاتورة جديدة</button>') +
      '<div class="toolbar">' +
      '<div class="search-field"><span class="search-icon">' + Icons.svg('search', 18) + '</span><input type="search" id="sales-search" placeholder="رقم الفاتورة أو اسم العميل" value="' + Ui.esc(state.search) + '"></div>' +
      '<select id="sales-method"><option value="">كل طرق الدفع</option><option value="cash">نقدي</option><option value="card">بطاقة</option><option value="wallet">محفظة</option><option value="credit">آجل</option></select>' +
      '<select id="sales-status"><option value="">كل الحالات</option><option value="completed">مكتملة</option><option value="voided">ملغاة</option></select>' +
      '<input type="date" id="sales-from" value="' + Ui.esc(state.from) + '" title="من تاريخ">' +
      '<input type="date" id="sales-to" value="' + Ui.esc(state.to) + '" title="إلى تاريخ">' +
      '<button class="ghost-btn" id="sales-reset">' + Icons.svg('refresh', 16) + '</button>' +
      '</div>' +
      '<div id="sales-summary" class="hint-box" style="margin-bottom:10px"></div>' +
      '<div id="sales-table"></div>' +
      '<div id="sales-pagination"></div>';

    const tableBox = container.querySelector('#sales-table');
    const paginationBox = container.querySelector('#sales-pagination');
    const summaryBox = container.querySelector('#sales-summary');

    const methodNames = { cash: 'نقدي', card: 'بطاقة', wallet: 'محفظة', credit: 'آجل' };

    async function load() {
      Ui.loading(tableBox, 'جارٍ تحميل الفواتير...');
      const query =
        '?page=' +
        state.page +
        '&per_page=20' +
        '&search=' +
        encodeURIComponent(state.search) +
        '&method=' +
        encodeURIComponent(state.method) +
        '&status=' +
        encodeURIComponent(state.status) +
        (state.from ? '&from=' + state.from : '') +
        (state.to ? '&to=' + state.to : '');
      try {
        const data = await Api.get('/api/sales' + query);
        summaryBox.innerHTML = 'عدد الفواتير: <strong>' + Ui.number(data.total) + '</strong> — إجمالي المعروض: <strong>' + Ui.money(data.total_sum) + '</strong>';
        tableBox.innerHTML = Ui.table(
          [
            { title: 'الفاتورة', render: function (row) { return '<strong>' + Ui.esc(row.invoice_no) + '</strong>'; } },
            { title: 'التاريخ', render: function (row) { return Ui.date(row.created_at, true); } },
            { title: 'العميل', render: function (row) { return Ui.esc(row.customer_name || 'عميل نقدي'); } },
            { title: 'الأصناف', render: function (row) { return Ui.number(row.items_count); } },
            { title: 'الدفع', render: function (row) { return Ui.badge(methodNames[row.payment_method] || row.payment_method, 'info'); } },
            { title: 'الإجمالي', align: 'end', render: function (row) { return '<strong>' + Ui.money(row.total) + '</strong>'; } },
            {
              title: 'الحالة',
              render: function (row) {
                return row.status === 'completed' ? Ui.badge('مكتملة', 'ok') : Ui.badge('ملغاة', 'bad');
              }
            },
            { title: 'الكاشير', render: function (row) { return Ui.esc(row.user_name || ''); } },
            {
              title: '',
              render: function (row) {
                return '<button class="ghost-btn small-btn" data-view="' + row.id + '">تفاصيل</button>';
              }
            }
          ],
          data.items,
          { emptyMessage: 'لا توجد فواتير مطابقة' }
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

    async function openSale(id) {
      try {
        const data = await Api.get('/api/sales/' + id);
        const sale = data.sale;
        const items = data.items;
        let rows = '';
        for (const item of items) {
          const remaining = Number(item.quantity) - Number(item.returned_qty);
          rows =
            rows +
            '<tr><td data-label="الصنف">' +
            Ui.esc(item.product_name) +
            '</td><td data-label="الكمية">' +
            Ui.number(item.quantity) +
            '</td><td data-label="السعر">' +
            Ui.money(item.unit_price) +
            '</td><td data-label="الإجمالي">' +
            Ui.money(item.line_total) +
            '</td><td data-label="مردود">' +
            Ui.number(item.returned_qty) +
            (remaining > 0 && sale.status === 'completed' ? '' : '') +
            '</td></tr>';
        }
        Ui.modal({
          title: 'فاتورة ' + sale.invoice_no,
          content:
            '<div class="kv" style="margin-bottom:12px">' +
            '<div class="row"><span>التاريخ</span><strong>' + Ui.date(sale.created_at, true) + '</strong></div>' +
            '<div class="row"><span>العميل</span><strong>' + Ui.esc(sale.customer_name || 'عميل نقدي') + '</strong></div>' +
            '<div class="row"><span>الكاشير</span><strong>' + Ui.esc(sale.user_name) + '</strong></div>' +
            '<div class="row"><span>الحالة</span><strong>' + (sale.status === 'completed' ? 'مكتملة' : 'ملغاة') + '</strong></div>' +
            '</div>' +
            '<div class="table-wrap"><table class="responsive"><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th><th>مردود</th></tr></thead><tbody>' +
            rows +
            '</tbody></table></div>' +
            '<div class="kv" style="margin-top:12px">' +
            '<div class="row"><span>المجموع</span><strong>' + Ui.money(sale.subtotal) + '</strong></div>' +
            '<div class="row"><span>الخصم</span><strong>' + Ui.money(sale.discount) + '</strong></div>' +
            (Number(sale.tax) > 0 ? '<div class="row"><span>الضريبة</span><strong>' + Ui.money(sale.tax) + '</strong></div>' : '') +
            '<div class="row"><span>الإجمالي</span><strong>' + Ui.money(sale.total) + '</strong></div>' +
            '<div class="row"><span>المدفوع</span><strong>' + Ui.money(sale.paid) + '</strong></div>' +
            (Number(sale.change_due) > 0 ? '<div class="row"><span>الباقي</span><strong>' + Ui.money(sale.change_due) + '</strong></div>' : '') +
            '</div>' +
            (data.returns.length > 0
              ? '<div class="warn-box" style="margin-top:10px">يوجد ' + data.returns.length + ' مرتجع على هذه الفاتورة بقيمة ' + Ui.money(data.returns.reduce(function (sum, row) { return sum + Number(row.total); }, 0)) + '</div>'
              : ''),
          footer:
            '<button class="ghost-btn" id="print-sale">' + Icons.svg('print', 18) + ' طباعة</button>' +
            (sale.status === 'completed' && App.can('returns.write') ? '<button class="ghost-btn" id="return-sale">إرجاع</button>' : '') +
            (sale.status === 'completed' && App.can('sales.void') ? '<button class="danger-btn" id="void-sale">إلغاء</button>' : ''),
          onMount: function (element, close) {
            element.querySelector('#print-sale').addEventListener('click', function () {
              Ui.printHtml(Receipt.html(sale, items, data.settings, 'فاتورة بيع'));
            });
            const returnButton = element.querySelector('#return-sale');
            if (returnButton) {
              returnButton.addEventListener('click', function () {
                close();
                location.hash = '#/returns?sale=' + sale.id;
              });
            }
            const voidButton = element.querySelector('#void-sale');
            if (voidButton) {
              voidButton.addEventListener('click', async function () {
                const confirmed = await Ui.confirm('سيتم إلغاء الفاتورة وإرجاع الأصناف للمخزون. متابعة؟', { okText: 'إلغاء الفاتورة' });
                if (!confirmed) return;
                try {
                  await Api.post('/api/sales/' + sale.id + '/void', { reason: 'إلغاء من شاشة الفواتير' });
                  Ui.toast('تم إلغاء الفاتورة', 'success');
                  close();
                  load();
                } catch (error) {
                  Ui.error(error);
                }
              });
            }
          }
        });
      } catch (error) {
        Ui.error(error);
      }
    }

    tableBox.addEventListener('click', function (event) {
      const button = event.target.closest('[data-view]');
      if (button) openSale(Number(button.dataset.view));
    });

    container.querySelector('#sales-search').addEventListener(
      'input',
      Ui.debounce(function (event) {
        state.search = event.target.value.trim();
        state.page = 1;
        load();
      }, 300)
    );
    container.querySelector('#sales-method').addEventListener('change', function (event) {
      state.method = event.target.value;
      state.page = 1;
      load();
    });
    container.querySelector('#sales-status').addEventListener('change', function (event) {
      state.status = event.target.value;
      state.page = 1;
      load();
    });
    container.querySelector('#sales-from').addEventListener('change', function (event) {
      state.from = event.target.value;
      load();
    });
    container.querySelector('#sales-to').addEventListener('change', function (event) {
      state.to = event.target.value;
      load();
    });
    container.querySelector('#sales-reset').addEventListener('click', function () {
      state.search = '';
      state.method = '';
      state.status = '';
      state.from = '';
      state.to = '';
      state.page = 1;
      container.querySelector('#sales-search').value = '';
      container.querySelector('#sales-method').value = '';
      container.querySelector('#sales-status').value = '';
      container.querySelector('#sales-from').value = '';
      container.querySelector('#sales-to').value = '';
      load();
    });

    await load();
  }
});
