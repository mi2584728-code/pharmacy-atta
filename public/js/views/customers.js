// العملاء
App.register('customers', {
  render: async function (container) {
    const state = { search: '', page: 1 };

    container.innerHTML =
      Ui.pageHeader('العملاء', 'الأرصدة الآجلة ونقاط الولاء وتاريخ الشراء', App.can('customers.write') ? '<button class="primary-btn" id="add-customer">' + Icons.svg('plus', 18) + ' عميل جديد</button>' : '') +
      '<div class="toolbar"><div class="search-field"><span class="search-icon">' + Icons.svg('search', 18) + '</span><input type="search" id="customer-search" placeholder="اسم العميل أو رقم الهاتف"></div></div>' +
      '<div id="customers-table"></div><div id="customers-pagination"></div>';

    const tableBox = container.querySelector('#customers-table');
    const paginationBox = container.querySelector('#customers-pagination');

    async function load() {
      Ui.loading(tableBox, 'جارٍ تحميل العملاء...');
      try {
        const data = await Api.get('/api/customers?page=' + state.page + '&per_page=20&search=' + encodeURIComponent(state.search));
        tableBox.innerHTML = Ui.table(
          [
            { title: 'العميل', render: function (row) { return '<strong>' + Ui.esc(row.name) + '</strong>'; } },
            { title: 'الهاتف', render: function (row) { return '<span class="nums">' + Ui.esc(row.phone || '—') + '</span>'; } },
            { title: 'عدد الفواتير', align: 'end', render: function (row) { return Ui.number(row.sales_count); } },
            { title: 'إجمالي الشراء', align: 'end', render: function (row) { return Ui.money(row.total_spent); } },
            {
              title: 'الرصيد',
              align: 'end',
              render: function (row) {
                const balance = Number(row.balance);
                if (balance > 0) return '<strong>' + Ui.money(balance) + '</strong>';
                if (balance < 0) return Ui.badge('رصيد له ' + Ui.money(Math.abs(balance)), 'info');
                return Ui.badge('لا مستحقات', 'ok');
              }
            },
            { title: 'النقاط', align: 'end', render: function (row) { return Ui.number(row.points); } },
            { title: 'آخر شراء', render: function (row) { return row.last_purchase ? Ui.date(row.last_purchase) : '—'; } },
            {
              title: '',
              render: function (row) {
                return (
                  '<div class="table-actions"><button class="ghost-btn small-btn" data-view="' +
                  row.id +
                  '">كشف حساب</button>' +
                  (App.can('customers.write')
                    ? '<button class="ghost-btn small-btn" data-pay="' + row.id + '">سداد</button><button class="ghost-btn small-btn" data-edit="' + row.id + '">تعديل</button>'
                    : '') +
                  '</div>'
                );
              }
            }
          ],
          data.items,
          { emptyMessage: 'لا يوجد عملاء مطابقون' }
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

    function customerForm(customer) {
      const editing = Boolean(customer);
      const value = function (key) {
        return editing && customer[key] ? customer[key] : '';
      };
      Ui.modal({
        title: editing ? 'تعديل عميل' : 'عميل جديد',
        content:
          '<div class="form-grid">' +
          '<label class="field"><span>الاسم *</span><input id="c-name" value="' + Ui.esc(value('name')) + '"></label>' +
          '<label class="field"><span>الهاتف</span><input id="c-phone" value="' + Ui.esc(value('phone')) + '"></label>' +
          '<label class="field full"><span>العنوان</span><input id="c-address" value="' + Ui.esc(value('address')) + '"></label>' +
          '<label class="field full"><span>ملاحظات</span><input id="c-notes" value="' + Ui.esc(value('notes')) + '"></label>' +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-customer">حفظ</button>',
        onMount: function (element, close) {
          element.querySelector('#save-customer').addEventListener('click', async function () {
            const payload = {
              name: element.querySelector('#c-name').value.trim(),
              phone: element.querySelector('#c-phone').value.trim(),
              address: element.querySelector('#c-address').value.trim(),
              notes: element.querySelector('#c-notes').value.trim()
            };
            try {
              if (editing) {
                await Api.put('/api/customers/' + customer.id, payload);
                Ui.toast('تم تحديث العميل', 'success');
              } else {
                await Api.post('/api/customers', payload);
                Ui.toast('تمت إضافة العميل', 'success');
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

    async function openCustomer(id) {
      try {
        const data = await Api.get('/api/customers/' + id);
        let rows = '';
        for (const row of data.statement) {
          rows =
            rows +
            '<tr><td data-label="التاريخ">' +
            Ui.date(row.date) +
            '</td><td data-label="البيان">' +
            Ui.esc(row.type) +
            '</td><td data-label="مدين">' +
            Ui.money(row.debit) +
            '</td><td data-label="دائن">' +
            Ui.money(row.credit) +
            '</td></tr>';
        }
        Ui.modal({
          title: 'كشف حساب — ' + data.customer.name,
          content:
            '<div class="kv" style="margin-bottom:12px">' +
            '<div class="row"><span>الهاتف</span><strong>' + Ui.esc(data.customer.phone || '—') + '</strong></div>' +
            '<div class="row"><span>الرصيد الحالي</span><strong>' + Ui.money(data.customer.balance) + '</strong></div>' +
            '<div class="row"><span>نقاط الولاء</span><strong>' + Ui.number(data.customer.points) + '</strong></div>' +
            '<div class="row"><span>عدد الفواتير</span><strong>' + Ui.number(data.sales.length) + '</strong></div>' +
            '</div>' +
            '<div class="table-wrap"><table class="responsive"><thead><tr><th>التاريخ</th><th>البيان</th><th>مدين</th><th>دائن</th></tr></thead><tbody>' +
            (rows || '<tr><td colspan="4" class="muted">لا توجد حركات</td></tr>') +
            '</tbody></table></div>',
          footer:
            '<button class="ghost-btn" id="print-customer">' + Icons.svg('print', 16) + ' طباعة</button>' +
            (data.customer.phone ? '<a class="ghost-btn" id="wa-customer" target="_blank" rel="noopener" href="#">واتساب</a>' : '') +
            (App.can('customers.write') ? '<button class="primary-btn" id="pay-customer">تسجيل سداد</button>' : ''),
          onMount: function (element, close) {
            element.querySelector('#print-customer').addEventListener('click', function () {
              let html = '<h2>كشف حساب — ' + Ui.esc(data.customer.name) + '</h2>';
              html = html + '<p>الرصيد: ' + Ui.money(data.customer.balance) + '</p>';
              html = html + '<table style="width:100%;border-collapse:collapse"><tr><th>التاريخ</th><th>البيان</th><th>مدين</th><th>دائن</th></tr>';
              for (const row of data.statement) {
                html = html + '<tr><td>' + Ui.date(row.date) + '</td><td>' + Ui.esc(row.type) + '</td><td>' + Ui.money(row.debit) + '</td><td>' + Ui.money(row.credit) + '</td></tr>';
              }
              html = html + '</table>';
              Ui.printHtml(html);
            });
            const waButton = element.querySelector('#wa-customer');
            if (waButton) {
              const phone = String(data.customer.phone).replace(/\D/g, '');
              const international = phone.indexOf('0') === 0 ? '20' + phone.slice(1) : phone;
              const text = encodeURIComponent('كشف حساب ' + data.customer.name + ' — الرصيد: ' + Ui.money(data.customer.balance));
              waButton.setAttribute('href', 'https://wa.me/' + international + '?text=' + text);
            }
            const payButton = element.querySelector('#pay-customer');
            if (payButton) {
              payButton.addEventListener('click', function () {
                close();
                paymentForm(data.customer);
              });
            }
          }
        });
      } catch (error) {
        Ui.error(error);
      }
    }

    function paymentForm(customer) {
      Ui.modal({
        title: 'سداد من ' + customer.name,
        content:
          '<div class="kv" style="margin-bottom:10px"><div class="row"><span>الرصيد الحالي</span><strong>' + Ui.money(customer.balance) + '</strong></div></div>' +
          '<div class="form-grid">' +
          '<label class="field"><span>المبلغ</span><input type="number" step="0.5" id="cust-amount" value="' + Math.max(0, Number(customer.balance)).toFixed(2) + '"></label>' +
          '<label class="field"><span>الطريقة</span><select id="cust-method"><option value="cash">نقدي</option><option value="card">بطاقة</option><option value="wallet">محفظة</option></select></label>' +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-cust-pay">حفظ</button>',
        onMount: function (element, close) {
          element.querySelector('#save-cust-pay').addEventListener('click', async function () {
            try {
              await Api.post('/api/customers/' + customer.id + '/payments', {
                amount: Number(element.querySelector('#cust-amount').value || 0),
                method: element.querySelector('#cust-method').value
              });
              Ui.toast('تم تسجيل السداد', 'success');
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

    tableBox.addEventListener('click', function (event) {
      const viewButton = event.target.closest('[data-view]');
      const payButton = event.target.closest('[data-pay]');
      const editButton = event.target.closest('[data-edit]');
      if (viewButton) openCustomer(Number(viewButton.dataset.view));
      if (payButton) {
        const customer = (state.items || []).find(function (row) {
          return row.id === Number(payButton.dataset.pay);
        });
        if (customer) paymentForm(customer);
      }
      if (editButton) {
        const customer = (state.items || []).find(function (row) {
          return row.id === Number(editButton.dataset.edit);
        });
        if (customer) customerForm(customer);
      }
    });

    container.querySelector('#customer-search').addEventListener(
      'input',
      Ui.debounce(function (event) {
        state.search = event.target.value.trim();
        state.page = 1;
        load();
      }, 300)
    );
    const addButton = container.querySelector('#add-customer');
    if (addButton) addButton.addEventListener('click', function () {
      customerForm(null);
    });

    await load();
  }
});
