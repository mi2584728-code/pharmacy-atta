// نقطة البيع
App.register('pos', {
  render: async function (container) {
    const state = {
      cart: [],
      customerId: Number(localStorage.getItem('atta-last-customer') || 0) || 0,
      customers: [],
      discount: 0,
      method: 'cash',
      paidInput: '',
      pointsUsed: 0,
      products: [],
      shift: null,
      searching: false
    };

    container.innerHTML =
      Ui.pageHeader('نقطة البيع', 'ابحث عن الصنف أو امسح الباركود، والفاتورة تُحفظ بضغطة واحدة', '<button class="ghost-btn" id="held-btn">' + Icons.svg('clock', 18) + ' المعلقة</button><button class="ghost-btn" id="shift-btn">' + Icons.svg('money', 18) + ' الوردية</button>') +
      '<div class="pos-layout">' +
      '<div class="card pos-products">' +
      '<div class="pos-search"><div class="toolbar" style="margin:0"><div class="search-field"><span class="search-icon">' + Icons.svg('search', 18) + '</span><input type="search" id="pos-search" placeholder="ابحث بالاسم أو امسح الباركود ثم Enter" autocomplete="off"></div><button class="ghost-btn" id="pos-reload">' + Icons.svg('refresh', 16) + '</button></div></div>' +
      '<div class="product-grid" id="pos-grid"></div>' +
      '</div>' +
      '<div class="cart-panel" id="cart-panel"><div id="cart-body"></div></div>' +
      '</div>' +
      '<button class="mobile-cart-bar" id="mobile-cart-bar"><span>السلة (٠)</span><span>0.00</span></button>';

    const grid = container.querySelector('#pos-grid');
    const cartBody = container.querySelector('#cart-body');
    const cartPanel = container.querySelector('#cart-panel');
    const searchInput = container.querySelector('#pos-search');
    const mobileBar = container.querySelector('#mobile-cart-bar');

    const customersData = await Api.get('/api/customers?per_page=100');
    state.customers = customersData.items;
    const shiftData = await Api.get('/api/shifts/current');
    state.shift = shiftData.shift;

    function selectedCustomer() {
      return state.customers.find(function (row) {
        return row.id === state.customerId;
      }) || null;
    }

    function pointsValue() {
      const pointValue = Number(App.state.settings.loyalty_point_value || 0.05);
      const customer = selectedCustomer();
      if (!customer) return 0;
      const used = Math.min(Number(state.pointsUsed || 0), Number(customer.points));
      return Math.round(used * pointValue * 100) / 100;
    }

    function cartTotal() {
      let subtotal = 0;
      for (const line of state.cart) {
        subtotal = subtotal + line.price * line.quantity;
      }
      const taxRate = Number(App.state.settings.tax_rate || 0);
      const discount = Math.min(Number(state.discount || 0) + pointsValue(), subtotal);
      const tax = ((subtotal - discount) * taxRate) / 100;
      const total = subtotal - discount + tax;
      return { subtotal: subtotal, discount: discount, tax: tax, total: total };
    }

    function renderGrid() {
      if (state.products.length === 0) {
        grid.innerHTML = Ui.empty('لا توجد نتائج مطابقة');
        return;
      }
      let html = '';
      for (const product of state.products) {
        const out = Number(product.stock) <= 0;
        html =
          html +
          '<button type="button" class="product-tile" data-add="' +
          product.id +
          '"' +
          (out ? ' disabled' : '') +
          '><strong>' +
          Ui.esc(product.name) +
          '</strong><span class="price">' +
          Ui.money(product.price) +
          '</span><span class="meta">' +
          (out ? 'نفد الرصيد' : 'المتاح: ' + Ui.number(product.stock) + ' ' + Ui.esc(product.unit || '')) +
          (Number(product.requires_prescription) === 1 ? ' — وصفة' : '') +
          '</span></button>';
      }
      grid.innerHTML = html;
    }

    function renderCart() {
      const totals = cartTotal();
      let lines = '';
      for (const line of state.cart) {
        lines =
          lines +
          '<div class="cart-line"><div><div class="name">' +
          Ui.esc(line.name) +
          '</div><div class="sub">' +
          Ui.money(line.price) +
          ' × ' +
          line.quantity +
          ' = ' +
          Ui.money(line.price * line.quantity) +
          '</div></div><div class="qty-control"><button type="button" data-dec="' +
          line.id +
          '">−</button><span>' +
          line.quantity +
          '</span><button type="button" data-inc="' +
          line.id +
          '">+</button><button type="button" data-remove="' +
          line.id +
          '" style="border:none">' +
          Icons.svg('trash', 16) +
          '</button></div></div>';
      }
      if (state.cart.length === 0) {
        lines = Ui.empty('السلة فاضية — اضغط على صنف لإضافته');
      }
      let customerOptions = '<option value="0">عميل نقدي</option>';
      for (const customer of state.customers) {
        customerOptions =
          customerOptions +
          '<option value="' +
          customer.id +
          '"' +
          (customer.id === state.customerId ? ' selected' : '') +
          '>' +
          Ui.esc(customer.name) +
          (customer.phone ? ' — ' + Ui.esc(customer.phone) : '') +
          '</option>';
      }
      const methods = [
        { key: 'cash', label: 'نقدي' },
        { key: 'card', label: 'بطاقة' },
        { key: 'wallet', label: 'محفظة' },
        { key: 'credit', label: 'آجل' }
      ];
      let methodButtons = '';
      for (const method of methods) {
        methodButtons =
          methodButtons +
          '<button type="button" class="payment-option' +
          (state.method === method.key ? ' active' : '') +
          '" data-method="' +
          method.key +
          '">' +
          method.label +
          '</button>';
      }
      const paidValue = state.paidInput === '' ? totals.total.toFixed(2) : state.paidInput;
      const paidNumber = Number(paidValue || 0);
      const change = paidNumber - totals.total;

      cartBody.innerHTML =
        '<div class="card-head" style="margin-bottom:4px"><h3>الفاتورة الحالية</h3><span class="spacer"></span>' +
        (state.shift ? '<span class="badge ok">وردية مفتوحة</span>' : '<span class="badge warn">بدون وردية</span>') +
        '</div>' +
        '<label class="field"><span>هاتف العميل (اختيار سريع)</span><input type="tel" id="cart-phone" placeholder="اكتب أول أرقام الهاتف" value="' +
        (state.customerId ? (state.customers.find(function (row) { return row.id === state.customerId; }) || {}).phone || '' : '') +
        '"></label>' +
        '<label class="field"><span>العميل</span><select id="cart-customer">' +
        customerOptions +
        '</select></label>' +
        (selectedCustomer() && Number(selectedCustomer().points) > 0
          ? '<label class="field"><span>استخدام نقاط الولاء (المتاح ' + Ui.number(selectedCustomer().points) + ' نقطة)</span><input type="number" id="cart-points" min="0" max="' + selectedCustomer().points + '" value="' + state.pointsUsed + '"></label>'
          : '') +
        '<div class="cart-lines">' +
        lines +
        '</div>' +
        '<div class="totals">' +
        '<div class="row"><span>المجموع</span><span>' +
        Ui.money(totals.subtotal) +
        '</span></div>' +
        '<div class="row"><span>خصم الفاتورة</span><input type="number" min="0" step="0.5" id="cart-discount" value="' +
        state.discount +
        '" style="width:110px;padding:4px 8px;text-align:end"></div>' +
        (totals.tax > 0 ? '<div class="row"><span>الضريبة</span><span>' + Ui.money(totals.tax) + '</span></div>' : '') +
        '<div class="row total"><span>الإجمالي</span><span>' +
        Ui.money(totals.total) +
        '</span></div>' +
        '</div>' +
        '<div class="payment-options">' +
        methodButtons +
        '</div>' +
        '<label class="field"><span>المدفوع</span><input type="number" min="0" step="0.5" id="cart-paid" value="' +
        paidValue +
        '"></label>' +
        '<div class="row" style="display:flex;justify-content:space-between;font-size:13px"><span>الباقي للعميل</span><strong>' +
        Ui.money(change > 0 ? change : 0) +
        '</strong></div>' +
        '<button type="button" class="primary-btn wide" id="pay-btn">' +
        Icons.svg('check', 18) +
        ' حفظ الفاتورة (F4)</button>' +
        '<div style="display:flex;gap:8px"><button type="button" class="ghost-btn" id="hold-cart" style="flex:1">تعليق</button><button type="button" class="ghost-btn" id="clear-cart" style="flex:1">تفريغ</button></div>';

      mobileBar.querySelector('span').textContent = 'السلة (' + state.cart.length + ')';
      mobileBar.lastElementChild.textContent = Ui.money(totals.total);

      cartBody.querySelector('#cart-customer').addEventListener('change', function (event) {
        state.customerId = Number(event.target.value);
        localStorage.setItem('atta-last-customer', String(state.customerId));
      });
      const phoneInput = cartBody.querySelector('#cart-phone');
      if (phoneInput) {
        phoneInput.addEventListener('change', function () {
          const term = phoneInput.value.trim();
          if (term === '') return;
          const match = state.customers.find(function (row) {
            return row.phone && String(row.phone).indexOf(term) >= 0;
          });
          if (match) {
            state.customerId = match.id;
            localStorage.setItem('atta-last-customer', String(match.id));
            renderCart();
          } else {
            Ui.toast('لا يوجد عميل بهذا الهاتف', 'error');
          }
        });
      }
      const pointsInput = cartBody.querySelector('#cart-points');
      if (pointsInput) {
        pointsInput.addEventListener('input', function (event) {
          state.pointsUsed = Number(event.target.value || 0);
          renderCart();
        });
      }
      cartBody.querySelector('#cart-discount').addEventListener('input', function (event) {
        state.discount = Number(event.target.value || 0);
        const position = event.target.selectionStart;
        renderCart();
        const input = cartBody.querySelector('#cart-discount');
        if (input) {
          input.focus();
          input.setSelectionRange(position, position);
        }
      });
      cartBody.querySelector('#cart-paid').addEventListener('input', function (event) {
        state.paidInput = event.target.value;
        const changeBox = cartBody.querySelectorAll('.row')[3];
        const totals2 = cartTotal();
        const change2 = Number(state.paidInput || 0) - totals2.total;
        if (changeBox) changeBox.lastElementChild.textContent = Ui.money(change2 > 0 ? change2 : 0);
      });
      cartBody.querySelectorAll('[data-method]').forEach(function (button) {
        button.addEventListener('click', function () {
          state.method = button.dataset.method;
          renderCart();
        });
      });
      cartBody.querySelector('#pay-btn').addEventListener('click', pay);
      cartBody.querySelector('#hold-cart').addEventListener('click', holdCart);
      cartBody.querySelector('#clear-cart').addEventListener('click', function () {
        state.cart = [];
        state.discount = 0;
        state.paidInput = '';
        renderCart();
      });
    }

    function addProduct(product) {
      const existing = state.cart.find(function (line) {
        return line.id === product.id;
      });
      if (existing) {
        if (existing.quantity + 1 > Number(product.stock)) {
          Ui.toast('الرصيد المتاح من ' + product.name + ' هو ' + product.stock + ' فقط', 'error');
          return;
        }
        existing.quantity = existing.quantity + 1;
      } else {
        if (Number(product.stock) <= 0) {
          Ui.toast('الصنف ' + product.name + ' نفد من المخزون', 'error');
          return;
        }
        state.cart.push({
          id: product.id,
          name: product.name,
          price: Number(product.price),
          quantity: 1,
          stock: Number(product.stock),
          requires_prescription: Number(product.requires_prescription)
        });
      }
      renderCart();
    }

    async function search(term) {
      state.searching = true;
      try {
        const data = await Api.get('/api/products?search=' + encodeURIComponent(term) + '&per_page=18');
        state.products = data.items;
        renderGrid();
      } catch (error) {
        Ui.error(error);
      } finally {
        state.searching = false;
      }
    }

    async function pay() {
      if (state.cart.length === 0) {
        Ui.toast('أضف صنفًا واحدًا على الأقل', 'error');
        return;
      }
      const totals = cartTotal();
      const payload = {
        customer_id: state.customerId || null,
        items: state.cart.map(function (line) {
          return { product_id: line.id, quantity: line.quantity };
        }),
        discount: Number(state.discount || 0),
        payment_method: state.method,
        paid: state.paidInput === '' ? totals.total : Number(state.paidInput),
        points_used: state.pointsUsed
      };
      const button = cartBody.querySelector('#pay-btn');
      button.disabled = true;
      try {
        const result = await Api.post('/api/sales', payload);
        showReceipt(result.sale, result.items);
        state.cart = [];
        state.discount = 0;
        state.paidInput = '';
        state.pointsUsed = 0;
        renderCart();
        search(searchInput.value.trim());
        App.refreshAlerts();
        if (result.warnings && result.warnings.length > 0) {
          Ui.toast(result.warnings.join(' — '), 'error');
        }
      } catch (error) {
        Ui.error(error);
      } finally {
        button.disabled = false;
      }
    }

    function showReceipt(sale, items) {
      const settings = App.state.settings;
      Ui.modal({
        title: 'تم حفظ الفاتورة ' + sale.invoice_no,
        content:
          '<div style="display:flex;justify-content:center">' +
          Receipt.html(sale, items, settings, 'فاتورة بيع') +
          '</div>' +
          '<div class="hint-box" style="margin-top:10px">الإجمالي ' +
          Ui.money(sale.total) +
          ' — المدفوع ' +
          Ui.money(sale.paid) +
          (Number(sale.change_due) > 0 ? ' — الباقي ' + Ui.money(sale.change_due) : '') +
          '</div>',
        footer:
          '<button type="button" class="ghost-btn" data-modal-close>إغلاق</button><button type="button" class="primary-btn" id="print-receipt">' +
          Icons.svg('print', 18) +
          ' طباعة</button>',
        onMount: function (element, close) {
          element.querySelector('#print-receipt').addEventListener('click', function () {
            Ui.printHtml(Receipt.html(sale, items, settings, 'فاتورة بيع'));
          });
        }
      });
    }

    async function holdCart() {
      if (state.cart.length === 0) {
        Ui.toast('لا توجد أصناف لتعليقها', 'error');
        return;
      }
      try {
        await Api.post('/api/held-carts', {
          label: 'فاتورة معلقة',
          customer_id: state.customerId || null,
          items: state.cart.map(function (line) {
            return { product_id: line.id, quantity: line.quantity, price: line.price };
          })
        });
        state.cart = [];
        state.discount = 0;
        state.paidInput = '';
        renderCart();
        Ui.toast('تم تعليق الفاتورة', 'success');
      } catch (error) {
        Ui.error(error);
      }
    }

    async function openHeld() {
      try {
        const data = await Api.get('/api/held-carts');
        let body = '';
        if (data.items.length === 0) {
          body = Ui.empty('لا توجد فواتير معلقة');
        } else {
          body = '<div class="mini-list">';
          for (const cart of data.items) {
            body =
              body +
              '<div class="mini-row"><span class="grow">' +
              Ui.esc(cart.label) +
              ' — ' +
              cart.items.length +
              ' صنف — ' +
              Ui.money(cart.total) +
              '</span><button class="ghost-btn small-btn" data-resume="' +
              cart.id +
              '">استرجاع</button><button class="ghost-btn small-btn" data-drop="' +
              cart.id +
              '">حذف</button></div>';
          }
          body = body + '</div>';
        }
        const modal = Ui.modal({
          title: 'الفواتير المعلقة',
          content: body,
          footer: '<button type="button" class="ghost-btn" data-modal-close>إغلاق</button>',
          onMount: function (element, close) {
            element.addEventListener('click', async function (event) {
              const resumeButton = event.target.closest('[data-resume]');
              const dropButton = event.target.closest('[data-drop]');
              if (resumeButton) {
                try {
                  const result = await Api.post('/api/held-carts/' + resumeButton.dataset.resume + '/resume', {});
                  state.cart = result.items.map(function (item) {
                    return { id: item.product_id, name: item.product_name, price: Number(item.unit_price), quantity: item.quantity, stock: 9999 };
                  });
                  state.customerId = result.cart.customer_id || 0;
                  close();
                  renderCart();
                } catch (error) {
                  Ui.error(error);
                }
              }
              if (dropButton) {
                await Api.del('/api/held-carts/' + dropButton.dataset.drop);
                close();
                Ui.toast('تم حذف الفاتورة المعلقة', 'success');
              }
            });
          }
        });
        return modal;
      } catch (error) {
        Ui.error(error);
      }
    }

    function openShiftModal() {
      if (state.shift) {
        Ui.modal({
          title: 'الوردية المفتوحة',
          content:
            '<div class="kv"><div class="row"><span>بدأت</span><strong>' +
            Ui.date(state.shift.opened_at, true) +
            '</strong></div><div class="row"><span>رصيد الافتتاح</span><strong>' +
            Ui.money(state.shift.opening_cash) +
            '</strong></div><div class="row"><span>مبيعات نقدية</span><strong>' +
            Ui.money(state.shift.totals ? state.shift.totals.cash : 0) +
            '</strong></div><div class="row"><span>عدد الفواتير</span><strong>' +
            Ui.number(state.shift.totals ? state.shift.totals.invoices : 0) +
            '</strong></div></div>' +
            '<label class="field" style="margin-top:12px"><span>النقد عند الإغلاق</span><input type="number" id="closing-cash" step="0.5" value="' +
            Number(state.shift.opening_cash + (state.shift.totals ? state.shift.totals.cash : 0)).toFixed(2) +
            '"></label>',
          footer: '<button type="button" class="ghost-btn" id="cash-move">حركة خزنة</button><button type="button" class="ghost-btn" data-modal-close>إغلاق</button><button type="button" class="danger-btn" id="close-shift">إغلاق الوردية</button>',
          onMount: function (element, close) {
            element.querySelector('#cash-move').addEventListener('click', function () {
              close();
              cashMovementModal();
            });
            element.querySelector('#close-shift').addEventListener('click', async function () {
              try {
                const result = await Api.post('/api/shifts/close', { closing_cash: Number(element.querySelector('#closing-cash').value || 0) });
                close();
                state.shift = null;
                Ui.toast('تم إغلاق الوردية، الفرق ' + Ui.money(result.difference), 'success');
                renderCart();
              } catch (error) {
                Ui.error(error);
              }
            });
          }
        });
        return;
      }
      Ui.modal({
        title: 'فتح وردية',
        content: '<label class="field"><span>رصيد النقد الافتتاحي</span><input type="number" id="opening-cash" step="0.5" value="500"></label>',
        footer: '<button type="button" class="ghost-btn" data-modal-close>إلغاء</button><button type="button" class="primary-btn" id="open-shift">فتح</button>',
        onMount: function (element, close) {
          element.querySelector('#open-shift').addEventListener('click', async function () {
            try {
              await Api.post('/api/shifts/open', { opening_cash: Number(element.querySelector('#opening-cash').value || 0) });
              const data = await Api.get('/api/shifts/current');
              state.shift = data.shift;
              close();
              renderCart();
              Ui.toast('تم فتح الوردية', 'success');
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    }

    function cashMovementModal() {
      Ui.modal({
        title: 'حركة خزنة',
        content:
          '<div class="form-grid">' +
          '<label class="field"><span>النوع</span><select id="cash-type"><option value="deposit">إيداع نقدي</option><option value="withdraw">سحب نقدي</option></select></label>' +
          '<label class="field"><span>المبلغ</span><input type="number" step="0.5" id="cash-amount" value="0"></label>' +
          '<label class="field full"><span>السبب</span><input id="cash-reason" placeholder="فكة / مصروف / توريد للخزنة"></label>' +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-cash">حفظ</button>',
        onMount: function (element, close) {
          element.querySelector('#save-cash').addEventListener('click', async function () {
            try {
              await Api.post('/api/cash-movements', {
                type: element.querySelector('#cash-type').value,
                amount: Number(element.querySelector('#cash-amount').value || 0),
                reason: element.querySelector('#cash-reason').value.trim() || 'حركة خزنة'
              });
              Ui.toast('تم تسجيل حركة الخزنة', 'success');
              close();
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    }

    grid.addEventListener('click', function (event) {
      const button = event.target.closest('[data-add]');
      if (!button) return;
      const product = state.products.find(function (item) {
        return item.id === Number(button.dataset.add);
      });
      if (product) addProduct(product);
    });

    cartBody.addEventListener('click', function (event) {
      const inc = event.target.closest('[data-inc]');
      const dec = event.target.closest('[data-dec]');
      const remove = event.target.closest('[data-remove]');
      if (inc) {
        const line = state.cart.find(function (item) {
          return item.id === Number(inc.dataset.inc);
        });
        if (line) {
          if (line.quantity + 1 > line.stock) {
            Ui.toast('الرصيد المتاح ' + line.stock + ' فقط', 'error');
            return;
          }
          line.quantity = line.quantity + 1;
          renderCart();
        }
      }
      if (dec) {
        const line = state.cart.find(function (item) {
          return item.id === Number(dec.dataset.dec);
        });
        if (line) {
          line.quantity = line.quantity - 1;
          if (line.quantity <= 0) {
            state.cart = state.cart.filter(function (item) {
              return item.id !== line.id;
            });
          }
          renderCart();
        }
      }
      if (remove) {
        state.cart = state.cart.filter(function (item) {
          return item.id !== Number(remove.dataset.remove);
        });
        renderCart();
      }
    });

    searchInput.addEventListener(
      'input',
      Ui.debounce(function () {
        search(searchInput.value.trim());
      }, 250)
    );

    searchInput.addEventListener('keydown', async function (event) {
      if (event.key !== 'Enter') return;
      event.preventDefault();
      const term = searchInput.value.trim();
      if (term === '') return;
      try {
        const data = await Api.get('/api/products/barcode/' + encodeURIComponent(term));
        addProduct(data.product);
        searchInput.value = '';
        search('');
      } catch (error) {
        quickAdd(term);
      }
    });

    function quickAdd(barcode) {
      Ui.modal({
        title: 'باركود غير معروف: ' + barcode,
        content:
          '<p class="small muted">أضف الصنف الآن وسيُضاف للسلة بعد الحفظ.</p>' +
          '<div class="form-grid">' +
          '<label class="field full"><span>اسم الصنف *</span><input id="q-name"></label>' +
          '<label class="field"><span>سعر البيع</span><input type="number" step="0.25" id="q-price" value="0"></label>' +
          '<label class="field"><span>سعر التكلفة</span><input type="number" step="0.25" id="q-cost" value="0"></label>' +
          '<label class="field"><span>رصيد افتتاحي</span><input type="number" id="q-qty" value="0"></label>' +
          '<label class="field"><span>تاريخ الانتهاء</span><input type="date" id="q-expiry" value="2030-12-31"></label>' +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="q-save">حفظ وإضافة</button>',
        onMount: function (element, close) {
          element.querySelector('#q-save').addEventListener('click', async function () {
            try {
              const result = await Api.post('/api/products', {
                name: element.querySelector('#q-name').value.trim(),
                barcode: barcode,
                price: Number(element.querySelector('#q-price').value || 0),
                cost: Number(element.querySelector('#q-cost').value || 0),
                initial_quantity: Number(element.querySelector('#q-qty').value || 0),
                expiry_date: element.querySelector('#q-expiry').value
              });
              close();
              searchInput.value = '';
              await search('');
              addProduct(result.product);
              Ui.toast('تمت إضافة الصنف وإضافته للسلة', 'success');
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    }

    container.querySelector('#pos-reload').addEventListener('click', function () {
      search(searchInput.value.trim());
    });
    container.querySelector('#held-btn').addEventListener('click', openHeld);
    container.querySelector('#shift-btn').addEventListener('click', openShiftModal);
    mobileBar.addEventListener('click', function () {
      cartPanel.classList.add('sheet', 'open');
      const backdrop = document.createElement('div');
      backdrop.className = 'sheet-backdrop';
      backdrop.addEventListener('click', function () {
        cartPanel.classList.remove('open');
        backdrop.remove();
      });
      document.body.appendChild(backdrop);
    });

    document.addEventListener('keydown', function (event) {
      if (event.key === 'F2') {
        event.preventDefault();
        searchInput.focus();
      }
      if (event.key === 'F4') {
        event.preventDefault();
        pay();
      }
    });

    search('');
    renderCart();
    searchInput.focus();
  }
});
