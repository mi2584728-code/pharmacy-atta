// الموردون
App.register('suppliers', {
  render: async function (container) {
    const state = { search: '' };

    container.innerHTML =
      Ui.pageHeader('الموردون', 'الأرصدة المستحقة وكشوف الحسابات', App.can('suppliers.write') ? '<button class="primary-btn" id="add-supplier">' + Icons.svg('plus', 18) + ' مورد جديد</button>' : '') +
      '<div class="toolbar"><div class="search-field"><span class="search-icon">' + Icons.svg('search', 18) + '</span><input type="search" id="supplier-search" placeholder="اسم المورد أو الهاتف"></div></div>' +
      '<div id="suppliers-summary" class="hint-box" style="margin-bottom:10px"></div>' +
      '<div id="suppliers-table"></div>';

    const tableBox = container.querySelector('#suppliers-table');
    const summaryBox = container.querySelector('#suppliers-summary');

    async function load() {
      Ui.loading(tableBox, 'جارٍ تحميل الموردين...');
      try {
        const data = await Api.get('/api/suppliers?search=' + encodeURIComponent(state.search));
        summaryBox.innerHTML = 'عدد الموردين: <strong>' + Ui.number(data.items.length) + '</strong> — إجمالي المستحق: <strong>' + Ui.money(data.total_due) + '</strong>';
        tableBox.innerHTML = Ui.table(
          [
            { title: 'المورد', render: function (row) { return '<strong>' + Ui.esc(row.name) + '</strong><div class="muted small">' + Ui.esc(row.contact_person || '') + '</div>'; } },
            { title: 'الهاتف', render: function (row) { return '<span class="nums">' + Ui.esc(row.phone || '—') + '</span>'; } },
            { title: 'أوامر الشراء', align: 'end', render: function (row) { return Ui.number(row.purchases_count); } },
            {
              title: 'المستحق',
              align: 'end',
              render: function (row) {
                const balance = Number(row.balance);
                if (balance > 0) return '<strong>' + Ui.money(balance) + '</strong>';
                if (balance < 0) return Ui.badge('دفعة زائدة ' + Ui.money(Math.abs(balance)), 'info');
                return Ui.badge('مسدد', 'ok');
              }
            },
            {
              title: '',
              render: function (row) {
                return (
                  '<div class="table-actions"><button class="ghost-btn small-btn" data-view="' +
                  row.id +
                  '">كشف حساب</button>' +
                  (App.can('suppliers.write')
                    ? '<button class="ghost-btn small-btn" data-pay="' + row.id + '">دفعة</button><button class="ghost-btn small-btn" data-edit="' + row.id + '">تعديل</button>'
                    : '') +
                  '</div>'
                );
              }
            }
          ],
          data.items,
          { emptyMessage: 'لا يوجد موردون مطابقون' }
        );
        state.items = data.items;
      } catch (error) {
        tableBox.innerHTML = Ui.empty(error.message);
      }
    }

    function supplierForm(supplier) {
      const editing = Boolean(supplier);
      const value = function (key) {
        return editing && supplier[key] ? supplier[key] : '';
      };
      Ui.modal({
        title: editing ? 'تعديل مورد' : 'مورد جديد',
        content:
          '<div class="form-grid">' +
          '<label class="field full"><span>اسم المورد *</span><input id="s-name" value="' + Ui.esc(value('name')) + '"></label>' +
          '<label class="field"><span>مسؤول التواصل</span><input id="s-contact" value="' + Ui.esc(value('contact_person')) + '"></label>' +
          '<label class="field"><span>الهاتف</span><input id="s-phone" value="' + Ui.esc(value('phone')) + '"></label>' +
          '<label class="field"><span>البريد</span><input id="s-email" value="' + Ui.esc(value('email')) + '"></label>' +
          '<label class="field"><span>السجل الضريبي</span><input id="s-tax" value="' + Ui.esc(value('tax_number')) + '"></label>' +
          '<label class="field full"><span>العنوان</span><input id="s-address" value="' + Ui.esc(value('address')) + '"></label>' +
          '<label class="field full"><span>ملاحظات</span><input id="s-notes" value="' + Ui.esc(value('notes')) + '"></label>' +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-supplier">حفظ</button>',
        onMount: function (element, close) {
          element.querySelector('#save-supplier').addEventListener('click', async function () {
            const payload = {
              name: element.querySelector('#s-name').value.trim(),
              contact_person: element.querySelector('#s-contact').value.trim(),
              phone: element.querySelector('#s-phone').value.trim(),
              email: element.querySelector('#s-email').value.trim(),
              tax_number: element.querySelector('#s-tax').value.trim(),
              address: element.querySelector('#s-address').value.trim(),
              notes: element.querySelector('#s-notes').value.trim()
            };
            try {
              if (editing) {
                await Api.put('/api/suppliers/' + supplier.id, payload);
                Ui.toast('تم تحديث المورد', 'success');
              } else {
                await Api.post('/api/suppliers', payload);
                Ui.toast('تمت إضافة المورد', 'success');
              }
              close();
              load();
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    }

    async function openStatement(id) {
      try {
        const data = await Api.get('/api/suppliers/' + id);
        let rows = '';
        for (const row of data.statement) {
          rows =
            rows +
            '<tr><td data-label="التاريخ">' +
            Ui.date(row.date) +
            '</td><td data-label="البيان">' +
            Ui.esc(row.type) +
            ' — ' +
            Ui.esc(row.reference || '') +
            '</td><td data-label="مدين">' +
            Ui.money(row.debit) +
            '</td><td data-label="دائن">' +
            Ui.money(row.credit) +
            '</td></tr>';
        }
        Ui.modal({
          title: 'كشف حساب — ' + data.supplier.name,
          content:
            '<div class="kv" style="margin-bottom:12px">' +
            '<div class="row"><span>الهاتف</span><strong>' + Ui.esc(data.supplier.phone || '—') + '</strong></div>' +
            '<div class="row"><span>إجمالي المشتريات</span><strong>' + Ui.money(data.purchases.reduce(function (sum, row) { return sum + Number(row.total); }, 0)) + '</strong></div>' +
            '<div class="row"><span>المستحق الحالي</span><strong>' + Ui.money(data.supplier.balance) + '</strong></div>' +
            '</div>' +
            '<div class="table-wrap"><table class="responsive"><thead><tr><th>التاريخ</th><th>البيان</th><th>مدين</th><th>دائن</th></tr></thead><tbody>' +
            (rows || '<tr><td colspan="4" class="muted">لا توجد حركات</td></tr>') +
            '</tbody></table></div>',
          footer:
            '<button class="ghost-btn" data-modal-close>إغلاق</button>' +
            '<button class="ghost-btn" id="print-statement">' + Icons.svg('print', 16) + ' طباعة</button>' +
            (App.can('suppliers.write') ? '<button class="primary-btn" id="pay-supplier">تسجيل دفعة</button>' : ''),
          onMount: function (element, close) {
            element.querySelector('#print-statement').addEventListener('click', function () {
              let html = '<h2>كشف حساب — ' + Ui.esc(data.supplier.name) + '</h2><p>المستحق: ' + Ui.money(data.supplier.balance) + '</p>';
              html = html + '<table style="width:100%;border-collapse:collapse"><tr><th>التاريخ</th><th>البيان</th><th>مدين</th><th>دائن</th></tr>';
              for (const row of data.statement) {
                html = html + '<tr><td>' + Ui.date(row.date) + '</td><td>' + Ui.esc(row.type) + ' ' + Ui.esc(row.reference || '') + '</td><td>' + Ui.money(row.debit) + '</td><td>' + Ui.money(row.credit) + '</td></tr>';
              }
              html = html + '</table>';
              Ui.printHtml(html);
            });
            const payButton = element.querySelector('#pay-supplier');
            if (payButton) {
              payButton.addEventListener('click', function () {
                close();
                openPayment(id, data.supplier.name);
              });
            }
          }
        });
      } catch (error) {
        Ui.error(error);
      }
    }

    function openPayment(id, name) {
      Ui.modal({
        title: 'دفعة لمورد — ' + name,
        content:
          '<div class="form-grid">' +
          '<label class="field"><span>المبلغ</span><input type="number" step="0.5" id="pay-amount" value="0"></label>' +
          '<label class="field"><span>الطريقة</span><select id="pay-method"><option value="cash">نقدي</option><option value="bank">تحويل بنكي</option><option value="check">شيك</option></select></label>' +
          '<label class="field full"><span>ملاحظة</span><input id="pay-note"></label>' +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-payment">حفظ</button>',
        onMount: function (element, close) {
          element.querySelector('#save-payment').addEventListener('click', async function () {
            try {
              await Api.post('/api/suppliers/' + id + '/payments', {
                amount: Number(element.querySelector('#pay-amount').value || 0),
                method: element.querySelector('#pay-method').value,
                note: element.querySelector('#pay-note').value.trim()
              });
              Ui.toast('تم تسجيل الدفعة', 'success');
              close();
              load();
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    }

    tableBox.addEventListener('click', function (event) {
      const viewButton = event.target.closest('[data-view]');
      const payButton = event.target.closest('[data-pay]');
      const editButton = event.target.closest('[data-edit]');
      if (viewButton) openStatement(Number(viewButton.dataset.view));
      if (payButton) {
        const supplier = (state.items || []).find(function (row) {
          return row.id === Number(payButton.dataset.pay);
        });
        openPayment(Number(payButton.dataset.pay), supplier ? supplier.name : '');
      }
      if (editButton) {
        const supplier = (state.items || []).find(function (row) {
          return row.id === Number(editButton.dataset.edit);
        });
        if (supplier) supplierForm(supplier);
      }
    });

    container.querySelector('#supplier-search').addEventListener(
      'input',
      Ui.debounce(function (event) {
        state.search = event.target.value.trim();
        load();
      }, 300)
    );
    const addButton = container.querySelector('#add-supplier');
    if (addButton) addButton.addEventListener('click', function () {
      supplierForm(null);
    });

    await load();
  }
});
