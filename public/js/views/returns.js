// المرتجعات
App.register('returns', {
  render: async function (container, params) {
    const state = { page: 1, from: '', to: '' };

    container.innerHTML =
      Ui.pageHeader('المرتجعات', 'إرجاع أصناف من فاتورة وإعادة الكمية للمخزون', '<button class="primary-btn" id="new-return">' + Icons.svg('plus', 18) + ' مرتجع جديد</button>') +
      '<div class="toolbar">' +
      '<input type="date" id="returns-from" title="من تاريخ">' +
      '<input type="date" id="returns-to" title="إلى تاريخ">' +
      '<button class="ghost-btn" id="returns-reset">' + Icons.svg('refresh', 16) + '</button>' +
      '</div>' +
      '<div id="returns-summary" class="hint-box" style="margin-bottom:10px"></div>' +
      '<div id="returns-table"></div>' +
      '<div id="returns-pagination"></div>';

    const tableBox = container.querySelector('#returns-table');
    const paginationBox = container.querySelector('#returns-pagination');
    const summaryBox = container.querySelector('#returns-summary');
    const refundNames = { cash: 'نقدي', card: 'بطاقة', balance: 'رصيد للعميل' };

    async function load() {
      Ui.loading(tableBox, 'جارٍ تحميل المرتجعات...');
      try {
        const data = await Api.get(
          '/api/returns?page=' + state.page + '&per_page=20' + (state.from ? '&from=' + state.from : '') + (state.to ? '&to=' + state.to : '')
        );
        summaryBox.innerHTML = 'عدد المرتجعات: <strong>' + Ui.number(data.total) + '</strong> — الإجمالي: <strong>' + Ui.money(data.total_sum) + '</strong>';
        tableBox.innerHTML = Ui.table(
          [
            { title: 'المرتجع', render: function (row) { return '<strong>' + Ui.esc(row.return_no) + '</strong>'; } },
            { title: 'الفاتورة', render: function (row) { return Ui.esc(row.invoice_no); } },
            { title: 'العميل', render: function (row) { return Ui.esc(row.customer_name || 'عميل نقدي'); } },
            { title: 'الأصناف', render: function (row) { return Ui.number(row.items_count); } },
            { title: 'الإجمالي', align: 'end', render: function (row) { return Ui.money(row.total); } },
            { title: 'طريقة الاسترداد', render: function (row) { return Ui.badge(refundNames[row.refund_method] || row.refund_method, 'info'); } },
            { title: 'السبب', render: function (row) { return Ui.esc(row.reason || ''); } },
            { title: 'التاريخ', render: function (row) { return Ui.date(row.created_at, true); } },
            { title: '', render: function (row) { return '<button class="ghost-btn small-btn" data-view="' + row.id + '">تفاصيل</button>'; } }
          ],
          data.items,
          { emptyMessage: 'لا توجد مرتجعات في هذه الفترة' }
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

    async function openReturn(id) {
      try {
        const data = await Api.get('/api/returns/' + id);
        let rows = '';
        for (const item of data.items) {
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
            '</td></tr>';
        }
        Ui.modal({
          title: 'مرتجع ' + data.return.return_no,
          content:
            '<div class="kv" style="margin-bottom:12px">' +
            '<div class="row"><span>الفاتورة</span><strong>' + Ui.esc(data.return.invoice_no) + '</strong></div>' +
            '<div class="row"><span>العميل</span><strong>' + Ui.esc(data.return.customer_name || 'عميل نقدي') + '</strong></div>' +
            '<div class="row"><span>السبب</span><strong>' + Ui.esc(data.return.reason) + '</strong></div>' +
            '<div class="row"><span>الاسترداد</span><strong>' + Ui.esc(refundNames[data.return.refund_method] || data.return.refund_method) + '</strong></div>' +
            '<div class="row"><span>الإجمالي</span><strong>' + Ui.money(data.return.total) + '</strong></div>' +
            '</div>' +
            '<div class="table-wrap"><table class="responsive"><thead><tr><th>الصنف</th><th>الكمية</th><th>السعر</th><th>الإجمالي</th></tr></thead><tbody>' +
            rows +
            '</tbody></table></div>',
          footer: '<button class="ghost-btn" data-modal-close>إغلاق</button><button class="primary-btn" id="print-return">' + Icons.svg('print', 18) + ' طباعة</button>',
          onMount: function (element) {
            element.querySelector('#print-return').addEventListener('click', function () {
              Ui.printHtml(Receipt.html(data.return, data.items, data.settings, 'إيصال مرتجع'));
            });
          }
        });
      } catch (error) {
        Ui.error(error);
      }
    }

    function openNewReturn(saleId) {
      Ui.modal({
        title: 'مرتجع جديد',
        content:
          '<label class="field"><span>رقم الفاتورة</span><input type="text" id="return-invoice" placeholder="ATT-000123" value=""></label>' +
          '<div id="return-sale-box" style="margin-top:12px"></div>',
        footer: '<button class="ghost-btn" data-modal-close>إغلاق</button><button class="primary-btn" id="save-return" disabled>حفظ المرتجع</button>',
        onMount: function (element, close) {
          const invoiceInput = element.querySelector('#return-invoice');
          const box = element.querySelector('#return-sale-box');
          const saveButton = element.querySelector('#save-return');
          let currentSale = null;
          let currentItems = [];

          async function loadSale() {
            const term = invoiceInput.value.trim();
            if (term === '') return;
            box.innerHTML = '<div class="loading-block"><div class="spinner"></div>جارٍ البحث...</div>';
            try {
              const list = await Api.get('/api/sales?search=' + encodeURIComponent(term) + '&per_page=5');
              const match = list.items.find(function (row) {
                return row.invoice_no === term;
              }) || list.items[0];
              if (!match) {
                box.innerHTML = '<div class="danger-box">لا توجد فاتورة بهذا الرقم</div>';
                saveButton.disabled = true;
                return;
              }
              const data = await Api.get('/api/sales/' + match.id);
              currentSale = data.sale;
              currentItems = data.items.filter(function (item) {
                return Number(item.quantity) - Number(item.returned_qty) > 0;
              });
              if (currentSale.status !== 'completed') {
                box.innerHTML = '<div class="danger-box">هذه الفاتورة ملغاة ولا يمكن الإرجاع منها</div>';
                saveButton.disabled = true;
                return;
              }
              if (currentItems.length === 0) {
                box.innerHTML = '<div class="warn-box">كل أصناف هذه الفاتورة تم إرجاعها</div>';
                saveButton.disabled = true;
                return;
              }
              let rows = '';
              for (const item of currentItems) {
                const remaining = Number(item.quantity) - Number(item.returned_qty);
                rows =
                  rows +
                  '<tr><td data-label="الصنف">' +
                  Ui.esc(item.product_name) +
                  '</td><td data-label="المتبقي">' +
                  Ui.number(remaining) +
                  '</td><td data-label="السعر">' +
                  Ui.money(item.unit_price) +
                  '</td><td data-label="كمية الإرجاع"><input type="number" min="0" max="' +
                  remaining +
                  '" value="0" data-qty="' +
                  item.id +
                  '" style="width:80px;padding:4px 8px"></td></tr>';
              }
              box.innerHTML =
                '<div class="hint-box" style="margin-bottom:8px">فاتورة ' +
                Ui.esc(currentSale.invoice_no) +
                ' — ' +
                Ui.money(currentSale.total) +
                '</div>' +
                '<div class="table-wrap"><table class="responsive"><thead><tr><th>الصنف</th><th>المتبقي</th><th>السعر</th><th>كمية الإرجاع</th></tr></thead><tbody>' +
                rows +
                '</tbody></table></div>' +
                '<label class="field" style="margin-top:10px"><span>سبب الإرجاع</span><select id="return-reason"><option>صنف غير مناسب</option><option>خطأ في الكمية</option><option>تاريخ صلاحية قريب</option><option>طلب العميل</option><option>خطأ في السعر</option></select></label>' +
                '<label class="field"><span>طريقة الاسترداد</span><select id="return-method"><option value="cash">نقدي</option><option value="card">بطاقة</option><option value="balance">رصيد للعميل</option></select></label>';
              saveButton.disabled = false;
            } catch (error) {
              box.innerHTML = '<div class="danger-box">' + Ui.esc(error.message) + '</div>';
              saveButton.disabled = true;
            }
          }

          invoiceInput.addEventListener('keydown', function (event) {
            if (event.key === 'Enter') {
              event.preventDefault();
              loadSale();
            }
          });

          saveButton.addEventListener('click', async function () {
            if (!currentSale) return;
            const items = [];
            box.querySelectorAll('[data-qty]').forEach(function (input) {
              const quantity = Number(input.value || 0);
              if (quantity > 0) items.push({ sale_item_id: Number(input.dataset.qty), quantity: quantity });
            });
            if (items.length === 0) {
              Ui.toast('حدد كمية لصنف واحد على الأقل', 'error');
              return;
            }
            try {
              const result = await Api.post('/api/returns', {
                sale_id: currentSale.id,
                items: items,
                reason: box.querySelector('#return-reason').value,
                refund_method: box.querySelector('#return-method').value
              });
              Ui.toast('تم حفظ المرتجع ' + result.return_no + ' بقيمة ' + Ui.money(result.total), 'success');
              close();
              load();
              App.refreshAlerts();
            } catch (error) {
              Ui.error(error);
            }
          });

          if (saleId) {
            invoiceInput.value = '';
            Api.get('/api/sales/' + saleId).then(function (data) {
              invoiceInput.value = data.sale.invoice_no;
              loadSale();
            });
          }
        }
      });
    }

    tableBox.addEventListener('click', function (event) {
      const button = event.target.closest('[data-view]');
      if (button) openReturn(Number(button.dataset.view));
    });
    container.querySelector('#new-return').addEventListener('click', function () {
      openNewReturn(null);
    });
    container.querySelector('#returns-from').addEventListener('change', function (event) {
      state.from = event.target.value;
      load();
    });
    container.querySelector('#returns-to').addEventListener('change', function (event) {
      state.to = event.target.value;
      load();
    });
    container.querySelector('#returns-reset').addEventListener('click', function () {
      state.from = '';
      state.to = '';
      container.querySelector('#returns-from').value = '';
      container.querySelector('#returns-to').value = '';
      load();
    });

    await load();
    if (params.get('sale')) openNewReturn(Number(params.get('sale')));
  }
});
