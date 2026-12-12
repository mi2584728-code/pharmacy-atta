// المشتريات وأوامر الشراء
App.register('purchases', {
  render: async function (container, params) {
    const state = { page: 1, status: params.get('status') || '', suppliers: [] };

    container.innerHTML =
      Ui.pageHeader('المشتريات', 'أوامر الشراء والاستلام ومرتجعات الموردين', App.can('purchases.write') ? '<button class="ghost-btn" id="low-stock-order">طلب من النواقص</button><button class="ghost-btn" id="supplier-returns">مرتجعات الموردين</button><button class="primary-btn" id="new-purchase">' + Icons.svg('plus', 18) + ' أمر شراء جديد</button>' : '') +
      '<div class="toolbar"><select id="purchase-status"><option value="">كل الحالات</option><option value="draft">مسودة</option><option value="received">مستلم</option><option value="cancelled">ملغي</option></select></div>' +
      '<div id="purchases-table"></div><div id="purchases-pagination"></div>';

    const tableBox = container.querySelector('#purchases-table');
    const paginationBox = container.querySelector('#purchases-pagination');
    container.querySelector('#purchase-status').value = state.status;

    const suppliersData = await Api.get('/api/suppliers');
    state.suppliers = suppliersData.items;

    const statusBadge = function (status) {
      if (status === 'received') return Ui.badge('مستلم', 'ok');
      if (status === 'draft') return Ui.badge('مسودة', 'warn');
      return Ui.badge('ملغي', 'bad');
    };

    async function load() {
      Ui.loading(tableBox, 'جارٍ تحميل المشتريات...');
      try {
        const data = await Api.get('/api/purchases?page=' + state.page + '&per_page=20&status=' + state.status);
        tableBox.innerHTML = Ui.table(
          [
            { title: 'الطلب', render: function (row) { return '<strong>' + Ui.esc(row.invoice_no || '#' + row.id) + '</strong>'; } },
            { title: 'المورد', render: function (row) { return Ui.esc(row.supplier_name); } },
            { title: 'التاريخ', render: function (row) { return Ui.date(row.created_at, true); } },
            { title: 'الأصناف', align: 'end', render: function (row) { return Ui.number(row.items_count); } },
            { title: 'الإجمالي', align: 'end', render: function (row) { return Ui.money(row.total); } },
            { title: 'المدفوع', align: 'end', render: function (row) { return Ui.money(row.paid); } },
            { title: 'الحالة', render: function (row) { return statusBadge(row.status); } },
            {
              title: '',
              render: function (row) {
                return '<button class="ghost-btn small-btn" data-view="' + row.id + '">تفاصيل</button>';
              }
            }
          ],
          data.items,
          { emptyMessage: 'لا توجد أوامر شراء' }
        );
        state.items = data.items;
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

    function newPurchaseForm() {
      let lines = [];
      let selectedProduct = null;
      let options = '';
      for (const supplier of state.suppliers) {
        options = options + '<option value="' + supplier.id + '">' + Ui.esc(supplier.name) + '</option>';
      }
      Ui.modal({
        title: 'أمر شراء جديد',
        content:
          '<div class="form-grid">' +
          '<label class="field"><span>المورد *</span><select id="p-supplier">' + options + '</select></label>' +
          '<label class="field"><span>رقم فاتورة المورد</span><input id="p-invoice" placeholder="SUP-1234"></label>' +
          '</div>' +
          '<div class="section-title" style="margin-top:14px">أصناف الطلب</div>' +
          ProductPicker.html('p-product', 'ابحث عن صنف لإضافته') +
          '<div class="form-grid" style="margin-top:8px">' +
          '<label class="field"><span>الكمية</span><input type="number" id="p-qty" min="1" value="10"></label>' +
          '<label class="field"><span>التكلفة</span><input type="number" step="0.25" id="p-cost" value="0"></label>' +
          '<label class="field"><span>تاريخ الانتهاء</span><input type="date" id="p-expiry" value="2028-12-31"></label>' +
          '<label class="field"><span>رقم التشغيلة</span><input id="p-batch" placeholder="B1234"></label>' +
          '</div>' +
          '<button class="ghost-btn" id="add-line" style="margin-top:8px">' + Icons.svg('plus', 16) + ' إضافة الصنف للطلب</button>' +
          '<div id="p-lines" style="margin-top:12px"></div>' +
          '<div class="totals" style="margin-top:10px"><div class="row total"><span>إجمالي الطلب</span><span id="p-total">0.00</span></div></div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-purchase">حفظ كمسودة</button>',
        onMount: function (element, close) {
          ProductPicker.bind('p-product', function (product) {
            selectedProduct = product;
            element.querySelector('#p-cost').value = product.cost;
            element.querySelector('#p-qty').value = 10;
          });

          function renderLines() {
            let html = '';
            if (lines.length === 0) {
              html = '<div class="muted small">لم تُضف أصناف بعد</div>';
            } else {
              html = '<div class="mini-list">';
              let total = 0;
              for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                total = total + line.quantity * line.cost;
                html =
                  html +
                  '<div class="mini-row"><span class="grow">' +
                  Ui.esc(line.product_name) +
                  ' — ' +
                  line.quantity +
                  ' × ' +
                  Ui.money(line.cost) +
                  '</span><button class="ghost-btn small-btn" data-remove="' +
                  i +
                  '">حذف</button></div>';
              }
              html = html + '</div>';
              element.querySelector('#p-total').textContent = Ui.money(total);
            }
            element.querySelector('#p-lines').innerHTML = html;
          }

          element.querySelector('#p-lines').addEventListener('click', function (event) {
            const button = event.target.closest('[data-remove]');
            if (!button) return;
            lines.splice(Number(button.dataset.remove), 1);
            renderLines();
          });

          element.querySelector('#add-line').addEventListener('click', function () {
            if (!selectedProduct) {
              Ui.toast('اختر الصنف أولًا', 'error');
              return;
            }
            lines.push({
              product_id: selectedProduct.id,
              product_name: selectedProduct.name,
              quantity: Number(element.querySelector('#p-qty').value || 0),
              cost: Number(element.querySelector('#p-cost').value || 0),
              expiry_date: element.querySelector('#p-expiry').value,
              batch_no: element.querySelector('#p-batch').value.trim()
            });
            selectedProduct = null;
            element.querySelector('#p-product-input').value = '';
            element.querySelector('#p-product-value').value = '';
            renderLines();
          });

          element.querySelector('#save-purchase').addEventListener('click', async function () {
            if (lines.length === 0) {
              Ui.toast('أضف صنفًا واحدًا على الأقل', 'error');
              return;
            }
            try {
              await Api.post('/api/purchases', {
                supplier_id: Number(element.querySelector('#p-supplier').value),
                invoice_no: element.querySelector('#p-invoice').value.trim(),
                items: lines
              });
              Ui.toast('تم حفظ أمر الشراء كمسودة', 'success');
              close();
              load();
            } catch (error) {
              Ui.error(error);
            }
          });

          renderLines();
        }
      });
    }

    async function openPurchase(id) {
      try {
        const data = await Api.get('/api/purchases/' + id);
        const purchase = data.purchase;
        let rows = '';
        for (const item of data.items) {
          rows =
            rows +
            '<tr><td data-label="الصنف">' +
            Ui.esc(item.product_name || '') +
            '</td><td data-label="الكمية">' +
            Ui.number(item.quantity) +
            '</td><td data-label="التكلفة">' +
            Ui.money(item.cost) +
            '</td><td data-label="الانتهاء">' +
            Ui.date(item.expiry_date) +
            '</td><td data-label="التشغيلة">' +
            Ui.esc(item.batch_no || '—') +
            '</td></tr>';
        }
        Ui.modal({
          title: 'أمر شراء ' + (purchase.invoice_no || '#' + purchase.id),
          content:
            '<div class="kv" style="margin-bottom:12px">' +
            '<div class="row"><span>المورد</span><strong>' + Ui.esc(purchase.supplier_name) + '</strong></div>' +
            '<div class="row"><span>الحالة</span><strong>' + statusBadge(purchase.status) + '</strong></div>' +
            '<div class="row"><span>التاريخ</span><strong>' + Ui.date(purchase.created_at, true) + '</strong></div>' +
            '<div class="row"><span>الإجمالي</span><strong>' + Ui.money(purchase.total) + '</strong></div>' +
            '<div class="row"><span>المدفوع</span><strong>' + Ui.money(purchase.paid) + '</strong></div>' +
            '</div>' +
            '<div class="table-wrap"><table class="responsive"><thead><tr><th>الصنف</th><th>الكمية</th><th>التكلفة</th><th>الانتهاء</th><th>التشغيلة</th></tr></thead><tbody>' +
            rows +
            '</tbody></table></div>',
          footer:
            '<button class="ghost-btn" id="print-purchase">' + Icons.svg('print', 16) + ' طباعة</button>' +
            (purchase.status === 'draft' && App.can('purchases.write')
              ? '<button class="ghost-btn" id="delete-purchase">حذف</button><button class="primary-btn" id="receive-purchase">استلام</button>'
              : ''),
          onMount: function (element, close) {
            element.querySelector('#print-purchase').addEventListener('click', function () {
              let html = '<h2>أمر شراء ' + Ui.esc(purchase.invoice_no || '') + '</h2>';
              html = html + '<p>المورد: ' + Ui.esc(purchase.supplier_name) + ' — التاريخ: ' + Ui.date(purchase.created_at) + '</p>';
              html = html + '<table style="width:100%;border-collapse:collapse"><tr><th>الصنف</th><th>الكمية</th><th>التكلفة</th><th>الانتهاء</th></tr>';
              for (const item of data.items) {
                html = html + '<tr><td>' + Ui.esc(item.product_name) + '</td><td>' + item.quantity + '</td><td>' + Ui.money(item.cost) + '</td><td>' + Ui.date(item.expiry_date) + '</td></tr>';
              }
              html = html + '</table><h3>الإجمالي: ' + Ui.money(purchase.total) + '</h3>';
              Ui.printHtml(html);
            });
            const deleteButton = element.querySelector('#delete-purchase');
            if (deleteButton) {
              deleteButton.addEventListener('click', async function () {
                const confirmed = await Ui.confirm('حذف مسودة أمر الشراء؟', { okText: 'حذف' });
                if (!confirmed) return;
                try {
                  await Api.del('/api/purchases/' + purchase.id);
                  Ui.toast('تم حذف المسودة', 'success');
                  close();
                  load();
                } catch (error) {
                  Ui.error(error);
                }
              });
            }
            const receiveButton = element.querySelector('#receive-purchase');
            if (receiveButton) {
              receiveButton.addEventListener('click', function () {
                close();
                receivePurchase(purchase);
              });
            }
          }
        });
      } catch (error) {
        Ui.error(error);
      }
    }

    function receivePurchase(purchase) {
      Ui.modal({
        title: 'استلام أمر شراء',
        content:
          '<div class="hint-box" style="margin-bottom:10px">سيتم إضافة الكميات إلى المخزون وإنشاء تشغيلات جديدة، وتحديث تكلفة الأصناف.</div>' +
          '<div class="kv"><div class="row"><span>إجمالي الطلب</span><strong>' + Ui.money(purchase.total) + '</strong></div></div>' +
          '<label class="field" style="margin-top:10px"><span>المبلغ المدفوع للمورد الآن</span><input type="number" step="0.5" id="receive-paid" value="0"></label>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="confirm-receive">تأكيد الاستلام</button>',
        onMount: function (element, close) {
          element.querySelector('#confirm-receive').addEventListener('click', async function () {
            try {
              const result = await Api.post('/api/purchases/' + purchase.id + '/receive', {
                paid: Number(element.querySelector('#receive-paid').value || 0)
              });
              close();
              if (result.warnings && result.warnings.length > 0) {
                Ui.toast('تنبيه: ' + result.warnings.length + ' صنف بسعر أعلى من آخر تكلفة', 'error');
              } else {
                Ui.toast('تم استلام الطلب وتحديث المخزون', 'success');
              }
              load();
              App.refreshAlerts();
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    }

    async function openSupplierReturns() {
      try {
        const data = await Api.get('/api/supplier-returns');
        let rows = '';
        for (const row of data.items) {
          rows =
            rows +
            '<div class="mini-row"><span class="grow">' +
            Ui.esc(row.return_no) +
            ' — ' +
            Ui.esc(row.supplier_name) +
            ' <span class="muted small">(' +
            row.items_count +
            ' صنف)</span></span><strong>' +
            Ui.money(row.total) +
            '</strong><span class="muted small">' +
            Ui.date(row.created_at) +
            '</span></div>';
        }
        Ui.modal({
          title: 'مرتجعات الموردين',
          content: rows ? '<div class="mini-list">' + rows + '</div>' : Ui.empty('لا توجد مرتجعات للموردين'),
          footer: App.can('purchases.write') ? '<button class="ghost-btn" data-modal-close>إغلاق</button><button class="primary-btn" id="new-supplier-return">مرتجع جديد</button>' : '<button class="ghost-btn" data-modal-close>إغلاق</button>',
          onMount: function (element, close) {
            const button = element.querySelector('#new-supplier-return');
            if (button) {
              button.addEventListener('click', function () {
                close();
                newSupplierReturn();
              });
            }
          }
        });
      } catch (error) {
        Ui.error(error);
      }
    }

    function newSupplierReturn() {
      let options = '';
      for (const supplier of state.suppliers) {
        options = options + '<option value="' + supplier.id + '">' + Ui.esc(supplier.name) + '</option>';
      }
      Ui.modal({
        title: 'مرتجع للمورد',
        content:
          '<div class="form-grid">' +
          '<label class="field"><span>المورد</span><select id="sr-supplier">' + options + '</select></label>' +
          '<label class="field"><span>السبب</span><input id="sr-reason" placeholder="صنف تالف / قرب الانتهاء"></label>' +
          '</div>' +
          ProductPicker.html('sr-product', 'الصنف المرتجع') +
          '<div class="form-grid" style="margin-top:8px">' +
          '<label class="field"><span>التشغيلة</span><select id="sr-batch"><option value="">اختر الصنف أولًا</option></select></label>' +
          '<label class="field"><span>الكمية</span><input type="number" id="sr-qty" min="1" value="1"></label>' +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-supplier-return">حفظ المرتجع</button>',
        onMount: function (element, close) {
          let selected = null;
          ProductPicker.bind('sr-product', async function (product) {
            selected = product;
            const data = await Api.get('/api/products/' + product.id + '/batches');
            let batches = '';
            for (const batch of data.batches) {
              if (Number(batch.quantity) <= 0) continue;
              batches = batches + '<option value="' + batch.id + '">' + Ui.esc(batch.batch_no || 'بدون رقم') + ' — ' + Ui.date(batch.expiry_date) + ' — ' + batch.quantity + '</option>';
            }
            element.querySelector('#sr-batch').innerHTML = batches || '<option value="">لا توجد تشغيلات بها رصيد</option>';
          });
          element.querySelector('#save-supplier-return').addEventListener('click', async function () {
            if (!selected) {
              Ui.toast('اختر الصنف أولًا', 'error');
              return;
            }
            try {
              const result = await Api.post('/api/supplier-returns', {
                supplier_id: Number(element.querySelector('#sr-supplier').value),
                reason: element.querySelector('#sr-reason').value.trim() || 'مرتجع للمورد',
                items: [{ batch_id: Number(element.querySelector('#sr-batch').value), quantity: Number(element.querySelector('#sr-qty').value || 0) }]
              });
              Ui.toast('تم حفظ المرتجع ' + result.return_no, 'success');
              close();
              load();
              App.refreshAlerts();
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    }

    const lowStockButton = container.querySelector('#low-stock-order');
    if (lowStockButton) lowStockButton.addEventListener('click', function () {
      let options = '';
      for (const supplier of state.suppliers) {
        options = options + '<option value="' + supplier.id + '">' + Ui.esc(supplier.name) + '</option>';
      }
      Ui.modal({
        title: 'طلب شراء من النواقص',
        content: '<p class="small muted">سيُنشأ طلب مسودة بكل الأصناف التي وصلت للحد الأدنى بكمية تعيد رصيدها.</p><label class="field"><span>المورد</span><select id="ls-supplier">' + options + '</select></label>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="ls-create">إنشاء الطلب</button>',
        onMount: function (element, close) {
          element.querySelector('#ls-create').addEventListener('click', async function () {
            try {
              const data = await Api.post('/api/purchases/from-low-stock', { supplier_id: Number(element.querySelector('#ls-supplier').value) });
              Ui.toast('تم إنشاء طلب ب' + Ui.number(data.items) + ' صنف', 'success');
              close();
              load();
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    });

    const supplierReturnsButton = container.querySelector('#supplier-returns');
    if (supplierReturnsButton) supplierReturnsButton.addEventListener('click', openSupplierReturns);

    tableBox.addEventListener('click', function (event) {
      const button = event.target.closest('[data-view]');
      if (button) openPurchase(Number(button.dataset.view));
    });

    container.querySelector('#purchase-status').addEventListener('change', function (event) {
      state.status = event.target.value;
      state.page = 1;
      load();
    });
    const newButton = container.querySelector('#new-purchase');
    if (newButton) newButton.addEventListener('click', newPurchaseForm);

    await load();
  }
});
