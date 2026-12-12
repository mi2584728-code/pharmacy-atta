// التشغيلات وتواريخ الانتهاء
App.register('batches', {
  render: async function (container, params) {
    const state = { page: 1, status: params.get('status') || 'all', days: 90, search: '' };

    container.innerHTML =
      Ui.pageHeader(
        'التشغيلات والصلاحية',
        'كل تشغيلة بتاريخ انتهائها، والصرف بالأقرب انتهاءً أولًا',
        App.can('inventory.write') ? '<button class="danger-btn" id="destroy-expired">إعدام كل المنتهي</button><button class="primary-btn" id="add-batch">' + Icons.svg('plus', 18) + ' تشغيلة جديدة</button>' : ''
      ) +
      '<div class="toolbar">' +
      '<div class="search-field"><span class="search-icon">' + Icons.svg('search', 18) + '</span><input type="search" id="batch-search" placeholder="اسم الصنف أو رقم التشغيلة"></div>' +
      '<select id="batch-status"><option value="all">كل التشغيلات</option><option value="expiring">قاربت على الانتهاء</option><option value="expired">منتهية</option></select>' +
      '<label class="field" style="min-width:150px"><span>عدد أيام التنبيه</span><input type="number" id="batch-days" value="90" min="7" max="365"></label>' +
      '</div>' +
      '<div id="batch-summary" class="hint-box" style="margin-bottom:10px"></div>' +
      '<div id="batch-table"></div>' +
      '<div id="batch-pagination"></div>';

    const tableBox = container.querySelector('#batch-table');
    const paginationBox = container.querySelector('#batch-pagination');
    const summaryBox = container.querySelector('#batch-summary');
    container.querySelector('#batch-status').value = state.status;

    function expiryCell(row) {
      const days = Number(row.days_left);
      if (days < 0) return Ui.badge('منتهي منذ ' + Math.abs(days) + ' يوم', 'bad');
      if (days <= 30) return Ui.badge(Ui.date(row.expiry_date) + ' — ' + days + ' يوم', 'bad');
      if (days <= state.days) return Ui.badge(Ui.date(row.expiry_date) + ' — ' + days + ' يوم', 'warn');
      return Ui.date(row.expiry_date);
    }

    async function load() {
      Ui.loading(tableBox, 'جارٍ تحميل التشغيلات...');
      try {
        const data = await Api.get(
          '/api/batches?page=' + state.page + '&per_page=25&status=' + state.status + '&days=' + state.days + '&search=' + encodeURIComponent(state.search)
        );
        const totalQuantity = data.items.reduce(function (sum, row) {
          return sum + Number(row.quantity);
        }, 0);
        summaryBox.innerHTML = 'عدد التشغيلات: <strong>' + Ui.number(data.total) + '</strong> — كمية المعروض: <strong>' + Ui.number(totalQuantity) + '</strong>';
        tableBox.innerHTML = Ui.table(
          [
            { title: 'الصنف', render: function (row) { return '<strong>' + Ui.esc(row.product_name) + '</strong>'; } },
            { title: 'التشغيلة', render: function (row) { return Ui.esc(row.batch_no || '—'); } },
            { title: 'الانتهاء', render: function (row) { return expiryCell(row); } },
            { title: 'الكمية', align: 'end', render: function (row) { return Ui.number(row.quantity); } },
            { title: 'التكلفة', align: 'end', render: function (row) { return Ui.money(row.cost); } },
            { title: 'المورد', render: function (row) { return Ui.esc(row.supplier_name || '—'); } },
            {
              title: '',
              render: function (row) {
                if (!App.can('inventory.write')) return '';
                return (
                  '<div class="table-actions"><button class="ghost-btn small-btn" data-edit="' +
                  row.id +
                  '">تعديل</button><button class="ghost-btn small-btn" data-damage="' +
                  row.id +
                  '">إعدام</button></div>'
                );
              }
            }
          ],
          data.items,
          { emptyMessage: 'لا توجد تشغيلات مطابقة' }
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

    function addBatchForm() {
      Ui.modal({
        title: 'تشغيلة جديدة',
        content:
          ProductPicker.html('batch-product', 'الصنف') +
          '<div class="form-grid" style="margin-top:10px">' +
          '<label class="field"><span>رقم التشغيلة</span><input id="batch-no" placeholder="B1234"></label>' +
          '<label class="field"><span>تاريخ الانتهاء *</span><input type="date" id="batch-expiry" value="2028-01-01"></label>' +
          '<label class="field"><span>الكمية *</span><input type="number" id="batch-quantity" min="1" value="10"></label>' +
          '<label class="field"><span>التكلفة</span><input type="number" step="0.25" id="batch-cost" value="0"></label>' +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-batch">حفظ</button>',
        onMount: function (element, close) {
          let selected = null;
          ProductPicker.bind('batch-product', function (product) {
            selected = product;
            element.querySelector('#batch-cost').value = product.cost;
          });
          element.querySelector('#save-batch').addEventListener('click', async function () {
            if (!selected) {
              Ui.toast('اختر الصنف أولًا', 'error');
              return;
            }
            try {
              await Api.post('/api/batches', {
                product_id: selected.id,
                batch_no: element.querySelector('#batch-no').value.trim(),
                expiry_date: element.querySelector('#batch-expiry').value,
                quantity: Number(element.querySelector('#batch-quantity').value || 0),
                cost: Number(element.querySelector('#batch-cost').value || 0)
              });
              Ui.toast('تمت إضافة التشغيلة', 'success');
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

    function editBatch(batch) {
      Ui.modal({
        title: 'تعديل تشغيلة',
        content:
          '<div class="hint-box" style="margin-bottom:10px">' + Ui.esc(batch.product_name) + '</div>' +
          '<div class="form-grid">' +
          '<label class="field"><span>رقم التشغيلة</span><input id="edit-batch-no" value="' + Ui.esc(batch.batch_no || '') + '"></label>' +
          '<label class="field"><span>تاريخ الانتهاء</span><input type="date" id="edit-batch-expiry" value="' + Ui.esc(batch.expiry_date) + '"></label>' +
          '<label class="field"><span>الكمية</span><input type="number" id="edit-batch-qty" value="' + batch.quantity + '"></label>' +
          '<label class="field"><span>التكلفة</span><input type="number" step="0.25" id="edit-batch-cost" value="' + batch.cost + '"></label>' +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="update-batch">حفظ</button>',
        onMount: function (element, close) {
          element.querySelector('#update-batch').addEventListener('click', async function () {
            try {
              await Api.put('/api/batches/' + batch.id, {
                batch_no: element.querySelector('#edit-batch-no').value.trim(),
                expiry_date: element.querySelector('#edit-batch-expiry').value,
                quantity: Number(element.querySelector('#edit-batch-qty').value || 0),
                cost: Number(element.querySelector('#edit-batch-cost').value || 0)
              });
              Ui.toast('تم تحديث التشغيلة', 'success');
              close();
              load();
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    }

    function damageBatch(batch) {
      Ui.modal({
        title: 'إعدام من تشغيلة',
        content:
          '<div class="warn-box" style="margin-bottom:10px">' +
          Ui.esc(batch.product_name) +
          ' — المتاح ' +
          batch.quantity +
          '</div>' +
          '<div class="form-grid">' +
          '<label class="field"><span>الكمية</span><input type="number" id="damage-qty" min="1" max="' + batch.quantity + '" value="1"></label>' +
          '<label class="field"><span>السبب</span><input id="damage-reason" value="منتهي الصلاحية"></label>' +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="danger-btn" id="save-damage">تسجيل الإعدام</button>',
        onMount: function (element, close) {
          element.querySelector('#save-damage').addEventListener('click', async function () {
            try {
              await Api.post('/api/batches/' + batch.id + '/damage', {
                quantity: Number(element.querySelector('#damage-qty').value || 0),
                reason: element.querySelector('#damage-reason').value.trim()
              });
              Ui.toast('تم تسجيل الإعدام', 'success');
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

    tableBox.addEventListener('click', async function (event) {
      const editButton = event.target.closest('[data-edit]');
      const damageButton = event.target.closest('[data-damage]');
      if (!editButton && !damageButton) return;
      const id = Number((editButton || damageButton).dataset[editButton ? 'edit' : 'damage']);
      const batch = (state.items || []).find(function (row) {
        return row.id === id;
      });
      if (!batch) return;
      if (editButton) editBatch(batch);
      else damageBatch(batch);
    });

    container.querySelector('#batch-search').addEventListener(
      'input',
      Ui.debounce(function (event) {
        state.search = event.target.value.trim();
        state.page = 1;
        load();
      }, 300)
    );
    container.querySelector('#batch-status').addEventListener('change', function (event) {
      state.status = event.target.value;
      state.page = 1;
      load();
    });
    container.querySelector('#batch-days').addEventListener('change', function (event) {
      state.days = Number(event.target.value || 90);
      load();
    });
    const destroyButton = container.querySelector('#destroy-expired');
    if (destroyButton) destroyButton.addEventListener('click', async function () {
      const confirmed = await Ui.confirm('سيتم تصفير كل التشغيلات المنتهية وتسجيل حركة إعدام لكل واحدة. متابعة؟', { okText: 'إعدام' });
      if (!confirmed) return;
      try {
        const data = await Api.post('/api/batches/destroy-expired', {});
        Ui.toast('تم إعدام ' + Ui.number(data.batches) + ' تشغيلة (' + Ui.number(data.quantity) + ' وحدة)', 'success');
        load();
        App.refreshAlerts();
      } catch (error) {
        Ui.error(error);
      }
    });

    const addButton = container.querySelector('#add-batch');
    if (addButton) addButton.addEventListener('click', addBatchForm);

    await load();
  }
});
