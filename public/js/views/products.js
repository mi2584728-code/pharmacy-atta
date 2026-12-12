// الأصناف
App.register('products', {
  render: async function (container, params) {
    const state = {
      page: 1,
      search: params.get('search') || '',
      category: params.get('category') || '',
      stock: params.get('stock') || 'all',
      sort: 'name',
      categories: []
    };

    container.innerHTML =
      Ui.pageHeader(
        'الأصناف',
        'المخزون والأسعار والباركود',
        (App.can('products.write')
          ? '<button class="ghost-btn" id="bulk-price">تعديل أسعار بالجملة</button><button class="ghost-btn" id="import-products">استيراد CSV</button><button class="ghost-btn" id="categories-btn">التصنيفات</button><button class="primary-btn" id="add-product">' + Icons.svg('plus', 18) + ' صنف جديد</button>'
          : '') +
          '<button class="ghost-btn" id="export-products">' + Icons.svg('download', 16) + ' تصدير</button>'
      ) +
      '<div class="toolbar">' +
      '<div class="search-field"><span class="search-icon">' + Icons.svg('search', 18) + '</span><input type="search" id="products-search" placeholder="اسم الصنف أو الباركود" value="' + Ui.esc(state.search) + '"></div>' +
      '<select id="products-category"><option value="">كل التصنيفات</option></select>' +
      '<select id="products-stock"><option value="all">كل الأرصدة</option><option value="low">تحت الحد الأدنى</option><option value="out">نفد الرصيد</option><option value="expiring">قارب الانتهاء</option></select>' +
      '<select id="products-sort"><option value="name">الترتيب: الاسم</option><option value="stock">الرصيد</option><option value="price">السعر</option><option value="expiry">أقرب صلاحية</option></select>' +
      '</div>' +
      '<div id="products-count" class="muted small" style="margin-bottom:8px"></div>' +
      '<div id="products-table"></div>' +
      '<div id="products-pagination"></div>';

    const tableBox = container.querySelector('#products-table');
    const paginationBox = container.querySelector('#products-pagination');
    const categorySelect = container.querySelector('#products-category');
    const countBox = container.querySelector('#products-count');

    const categoriesData = await Api.get('/api/categories');
    state.categories = categoriesData.items;
    for (const category of state.categories) {
      categorySelect.insertAdjacentHTML('beforeend', '<option value="' + category.id + '">' + Ui.esc(category.name) + ' (' + category.products_count + ')</option>');
    }
    categorySelect.value = state.category;
    container.querySelector('#products-stock').value = state.stock;

    function stockBadge(row) {
      const stock = Number(row.stock);
      if (stock <= 0) return Ui.badge('نفد', 'bad');
      if (stock <= Number(row.min_stock)) return Ui.badge('قليل: ' + stock, 'warn');
      return Ui.badge('متاح: ' + stock, 'ok');
    }

    function expiryBadge(row) {
      if (!row.nearest_expiry) return '<span class="muted">—</span>';
      const today = Ui.today();
      if (row.nearest_expiry < today) return Ui.badge('منتهي', 'bad');
      const days = Math.round((new Date(row.nearest_expiry) - new Date(today)) / 86400000);
      if (days <= 90) return Ui.badge(Ui.date(row.nearest_expiry), 'warn');
      return Ui.date(row.nearest_expiry);
    }

    async function load() {
      Ui.loading(tableBox, 'جارٍ تحميل الأصناف...');
      const query =
        '?page=' +
        state.page +
        '&per_page=20&search=' +
        encodeURIComponent(state.search) +
        '&category=' +
        encodeURIComponent(state.category) +
        '&stock=' +
        encodeURIComponent(state.stock) +
        '&sort=' +
        encodeURIComponent(state.sort);
      try {
        const data = await Api.get('/api/products' + query);
        countBox.textContent = 'عدد الأصناف: ' + Ui.number(data.total);
        tableBox.innerHTML = Ui.table(
          [
            {
              title: 'الصنف',
              render: function (row) {
                return (
                  '<strong>' +
                  Ui.esc(row.name) +
                  '</strong>' +
                  (row.requires_prescription ? ' ' + Ui.badge('وصفة', 'warn') : '') +
                  '<div class="muted small">' +
                  Ui.esc(row.scientific_name || '') +
                  '</div>'
                );
              }
            },
            { title: 'التصنيف', render: function (row) { return Ui.esc(row.category_name || '—'); } },
            { title: 'الباركود', render: function (row) { return '<span class="nums">' + Ui.esc(row.barcode || '') + '</span>'; } },
            { title: 'الرصيد', render: function (row) { return stockBadge(row); } },
            { title: 'السعر', align: 'end', render: function (row) { return Ui.money(row.price); } },
            { title: 'أقرب صلاحية', render: function (row) { return expiryBadge(row); } },
            {
              title: '',
              render: function (row) {
                return (
                  '<div class="table-actions"><button class="ghost-btn small-btn" data-view="' +
                  row.id +
                  '">تفاصيل</button>' +
                  (App.can('products.write') ? '<button class="ghost-btn small-btn" data-edit="' + row.id + '">تعديل</button><button class="ghost-btn small-btn" data-copy="' + row.id + '">نسخ</button>' : '') +
                  '<button class="ghost-btn small-btn" data-print-label="' + row.id + '">ملصق</button></div>'
                );
              }
            }
          ],
          data.items,
          { emptyMessage: 'لا توجد أصناف مطابقة' }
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

    function productForm(product) {
      const editing = Boolean(product);
      const value = function (key, fallback) {
        return editing && product[key] !== null && product[key] !== undefined ? product[key] : fallback;
      };
      let options = '<option value="">بدون تصنيف</option>';
      for (const category of state.categories) {
        options = options + '<option value="' + category.id + '"' + (Number(value('category_id', 0)) === category.id ? ' selected' : '') + '>' + Ui.esc(category.name) + '</option>';
      }
      Ui.modal({
        title: editing ? 'تعديل صنف' : 'صنف جديد',
        content:
          '<div class="form-grid">' +
          '<label class="field full"><span>اسم الصنف *</span><input id="f-name" value="' + Ui.esc(value('name', '')) + '"><small class="form-error" id="f-name-error" hidden></small></label>' +
          '<label class="field"><span>الاسم العلمي</span><input id="f-scientific" value="' + Ui.esc(value('scientific_name', '')) + '"></label>' +
          '<label class="field"><span>التصنيف</span><select id="f-category">' + options + '</select></label>' +
          '<label class="field"><span>الباركود</span><input id="f-barcode" value="' + Ui.esc(value('barcode', '')) + '" placeholder="اتركه فارغًا للتوليد"></label>' +
          '<label class="field"><span>الوحدة</span><input id="f-unit" value="' + Ui.esc(value('unit', 'علبة')) + '"></label>' +
          '<label class="field"><span>سعر التكلفة</span><input type="number" step="0.25" id="f-cost" value="' + value('cost', 0) + '"></label>' +
          '<label class="field"><span>سعر البيع</span><input type="number" step="0.25" id="f-price" value="' + value('price', 0) + '"><small class="form-error" id="f-price-error" hidden></small></label>' +
          '<label class="field"><span>الحد الأدنى للرصيد</span><input type="number" id="f-min" value="' + value('min_stock', 5) + '"></label>' +
          '<label class="field"><span>موقع الرف</span><input id="f-shelf" value="' + Ui.esc(value('shelf', '')) + '"></label>' +
          '<label class="field"><span>رابط صورة الصنف</span><input id="f-image" value="' + Ui.esc(value('image_url', '')) + '" placeholder="https://..."></label>' +
          '<label class="field"><span>وصفة طبية</span><select id="f-rx"><option value="0">لا</option><option value="1"' + (Number(value('requires_prescription', 0)) === 1 ? ' selected' : '') + '>نعم</option></select></label>' +
          (editing
            ? ''
            : '<label class="field"><span>رصيد افتتاحي</span><input type="number" id="f-qty" value="0"></label>' +
              '<label class="field"><span>تاريخ الانتهاء</span><input type="date" id="f-expiry" value="2030-12-31"></label>') +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-product">حفظ</button>',
        onMount: function (element, close) {
          element.querySelector('#save-product').addEventListener('click', async function () {
            const payload = {
              name: element.querySelector('#f-name').value.trim(),
              scientific_name: element.querySelector('#f-scientific').value.trim(),
              category_id: Number(element.querySelector('#f-category').value || 0) || null,
              barcode: element.querySelector('#f-barcode').value.trim(),
              unit: element.querySelector('#f-unit').value.trim(),
              cost: Number(element.querySelector('#f-cost').value || 0),
              price: Number(element.querySelector('#f-price').value || 0),
              min_stock: Number(element.querySelector('#f-min').value || 0),
              shelf: element.querySelector('#f-shelf').value.trim(),
              requires_prescription: Number(element.querySelector('#f-rx').value),
              image_url: element.querySelector('#f-image').value.trim()
            };
            const nameInput = element.querySelector('#f-name');
            const nameError = element.querySelector('#f-name-error');
            if (payload.name === '') {
              nameError.textContent = 'اسم الصنف مطلوب';
              nameError.hidden = false;
              nameInput.focus();
              return;
            }
            nameError.hidden = true;
            if (payload.price <= 0) {
              const priceError = element.querySelector('#f-price-error');
              priceError.textContent = 'سعر البيع لازم يكون أكبر من صفر';
              priceError.hidden = false;
              return;
            }
            if (!editing) {
              payload.initial_quantity = Number(element.querySelector('#f-qty').value || 0);
              payload.expiry_date = element.querySelector('#f-expiry').value;
            }
            try {
              if (editing) {
                await Api.put('/api/products/' + product.id, payload);
                Ui.toast('تم تحديث الصنف', 'success');
              } else {
                await Api.post('/api/products', payload);
                Ui.toast('تمت إضافة الصنف', 'success');
              }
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

    async function openDetail(id) {
      try {
        const data = await Api.get('/api/products/' + id);
        const product = data.product;
        let batchRows = '';
        for (const batch of data.batches) {
          batchRows =
            batchRows +
            '<tr><td data-label="التشغيلة">' +
            Ui.esc(batch.batch_no || '—') +
            '</td><td data-label="الانتهاء">' +
            Ui.date(batch.expiry_date) +
            '</td><td data-label="الكمية">' +
            Ui.number(batch.quantity) +
            '</td><td data-label="التكلفة">' +
            Ui.money(batch.cost) +
            '</td></tr>';
        }
        let historyRows = '';
        try {
          const history = await Api.get('/api/products/' + id + '/price-history');
          for (const row of history.items) {
            historyRows =
              historyRows +
              '<tr><td data-label="التاريخ">' +
              Ui.date(row.created_at, true) +
              '</td><td data-label="الحقل">' +
              (row.field === 'price' ? 'سعر البيع' : 'التكلفة') +
              '</td><td data-label="قبل">' +
              Ui.money(row.old_value) +
              '</td><td data-label="بعد">' +
              Ui.money(row.new_value) +
              '</td><td data-label="المستخدم">' +
              Ui.esc(row.user_name || '') +
              '</td></tr>';
          }
        } catch (error) {
          historyRows = '';
        }
        let movementRows = '';
        const typeNames = { sale: 'بيع', purchase: 'شراء', return: 'مرتجع', adjust: 'تسوية', damage: 'إعدام', void: 'إلغاء فاتورة', initial: 'رصيد افتتاحي' };
        for (const movement of data.movements) {
          movementRows =
            movementRows +
            '<tr><td data-label="التاريخ">' +
            Ui.date(movement.created_at, true) +
            '</td><td data-label="النوع">' +
            Ui.esc(typeNames[movement.type] || movement.type) +
            '</td><td data-label="الكمية">' +
            (movement.quantity > 0 ? '+' : '') +
            Ui.number(movement.quantity) +
            '</td><td data-label="الرصيد">' +
            Ui.number(movement.balance_after) +
            '</td></tr>';
        }
        Ui.modal({
          title: product.name,
          content:
            '<div class="grid-2" style="align-items:start">' +
            '<div><div class="kv">' +
            '<div class="row"><span>الاسم العلمي</span><strong>' + Ui.esc(product.scientific_name || '—') + '</strong></div>' +
            '<div class="row"><span>التصنيف</span><strong>' + Ui.esc(product.category_name || '—') + '</strong></div>' +
            '<div class="row"><span>الرصيد</span><strong>' + Ui.number(product.stock) + ' ' + Ui.esc(product.unit) + '</strong></div>' +
            '<div class="row"><span>سعر البيع</span><strong>' + Ui.money(product.price) + '</strong></div>' +
            '<div class="row"><span>سعر التكلفة</span><strong>' + Ui.money(product.cost) + '</strong></div>' +
            '<div class="row"><span>الحد الأدنى</span><strong>' + Ui.number(product.min_stock) + '</strong></div>' +
            '<div class="row"><span>الرف</span><strong>' + Ui.esc(product.shelf || '—') + '</strong></div>' +
            '<div class="row"><span>مبيعات الصنف</span><strong>' + Ui.number(data.sold) + ' وحدة</strong></div>' +
            '</div></div>' +
            '<div style="display:grid;gap:10px;justify-items:center"><div class="barcode-box">' + Barcode.svg(product.barcode, { moduleWidth: 2, height: 60, width: 220 }) + '</div>' +
            (product.image_url ? '<img src="' + Ui.esc(product.image_url) + '" alt="' + Ui.esc(product.name) + '" style="width:120px;height:120px;object-fit:cover;border-radius:12px;border:1px solid var(--line)">' : '') +
            '</div>' +
            '</div>' +
            '<div class="section-title" style="margin-top:14px">التشغيلات</div>' +
            '<div class="table-wrap"><table class="responsive"><thead><tr><th>التشغيلة</th><th>الانتهاء</th><th>الكمية</th><th>التكلفة</th></tr></thead><tbody>' +
            (batchRows || '<tr><td colspan="4" class="muted">لا توجد تشغيلات</td></tr>') +
            '</tbody></table></div>' +
            '<div class="section-title" style="margin-top:14px">سجل الأسعار</div>' +
            '<div class="table-wrap"><table class="responsive"><thead><tr><th>التاريخ</th><th>الحقل</th><th>قبل</th><th>بعد</th><th>المستخدم</th></tr></thead><tbody>' +
            (historyRows || '<tr><td colspan="5" class="muted">لا يوجد تغيير في الأسعار</td></tr>') +
            '</tbody></table></div>' +
            '<div class="section-title" style="margin-top:14px">آخر الحركات</div>' +
            '<div class="table-wrap"><table class="responsive"><thead><tr><th>التاريخ</th><th>النوع</th><th>الكمية</th><th>الرصيد</th></tr></thead><tbody>' +
            (movementRows || '<tr><td colspan="4" class="muted">لا توجد حركات</td></tr>') +
            '</tbody></table></div>',
          footer:
            '<button class="ghost-btn" data-modal-close>إغلاق</button>' +
            '<button class="ghost-btn" id="print-barcode">' + Icons.svg('print', 16) + ' ملصق</button>' +
            (App.can('products.write') ? '<button class="primary-btn" id="edit-product">تعديل</button>' : ''),
          onMount: function (element, close) {
            element.querySelector('#print-barcode').addEventListener('click', function () {
              close();
              openLabels([product.id]);
            });
            const editButton = element.querySelector('#edit-product');
            if (editButton) {
              editButton.addEventListener('click', function () {
                close();
                productForm(product);
              });
            }
          }
        });
      } catch (error) {
        Ui.error(error);
      }
    }

    function openLabels(ids) {
      const data = { ids: ids };
      Api.get('/api/labels?ids=' + ids.join(',') + '&copies=1')
        .then(function (response) {
        const pharmacy = response.pharmacy_name;
        function render(copies) {
          let html = '<div class="labels-grid">';
          for (const item of response.items) {
            for (let i = 0; i < copies; i++) {
              html =
                html +
                '<div class="label-card"><div class="label-pharmacy">' +
                Ui.esc(pharmacy) +
                '</div><div class="label-name">' +
                Ui.esc(item.name) +
                '</div><div class="label-price">' +
                Ui.money(item.price) +
                '</div>' +
                (document.getElementById('label-type') && document.getElementById('label-type').value === 'code128'
                  ? Barcode.code128(item.barcode, { moduleWidth: 1, height: 32 })
                  : Barcode.svg(item.barcode, { moduleWidth: 1.2, height: 32, width: 120 })) +
                '</div>';
            }
          }
          html = html + '</div>';
          return html;
        }
        Ui.modal({
          title: 'طباعة ملصقات',
          content:
            '<div class="form-grid" style="max-width:340px"><label class="field"><span>عدد الملصقات لكل صنف</span><input type="number" id="label-copies" min="1" max="30" value="2"></label>' +
          '<label class="field"><span>نوع الباركود</span><select id="label-type"><option value="ean">EAN-13</option><option value="code128">Code128</option></select></label></div>' +
            '<div id="labels-preview" style="margin-top:12px">' +
            render(2) +
            '</div>',
          footer: '<button class="ghost-btn" data-modal-close>إغلاق</button><button class="primary-btn" id="print-labels">' + Icons.svg('print', 18) + ' طباعة</button>',
          onMount: function (element) {
            const copiesInput = element.querySelector('#label-copies');
            const preview = element.querySelector('#labels-preview');
            copiesInput.addEventListener('input', function () {
              preview.innerHTML = render(Math.max(1, Number(copiesInput.value || 1)));
            });
            const typeInput = element.querySelector('#label-type');
            if (typeInput) {
              typeInput.addEventListener('change', function () {
                preview.innerHTML = render(Math.max(1, Number(copiesInput.value || 1)));
              });
            }
            element.querySelector('#print-labels').addEventListener('click', function () {
              Ui.printHtml(render(Math.max(1, Number(copiesInput.value || 1))));
            });
          }
        });
        return data;
        })
        .catch(function (error) {
          Ui.error(error);
        });
    }

    function openCategories() {
      let rows = '';
      for (const category of state.categories) {
        rows =
          rows +
          '<div class="mini-row"><span class="grow">' +
          Ui.esc(category.name) +
          ' <span class="muted small">(' +
          category.products_count +
          ' صنف)</span></span><button class="ghost-btn small-btn" data-rename="' +
          category.id +
          '">تعديل</button><button class="ghost-btn small-btn" data-delete="' +
          category.id +
          '">حذف</button></div>';
      }
      Ui.modal({
        title: 'التصنيفات',
        content:
          '<div class="mini-list" id="category-list">' +
          rows +
          '</div>' +
          '<div style="display:flex;gap:8px;margin-top:12px"><input type="text" id="new-category" placeholder="اسم تصنيف جديد"><button class="primary-btn" id="add-category">إضافة</button></div>',
        footer: '<button class="ghost-btn" data-modal-close>إغلاق</button>',
        onMount: function (element, close) {
          element.querySelector('#add-category').addEventListener('click', async function () {
            const name = element.querySelector('#new-category').value.trim();
            if (name === '') return;
            try {
              await Api.post('/api/categories', { name: name });
              Ui.toast('تمت إضافة التصنيف', 'success');
              close();
              App.navigate();
            } catch (error) {
              Ui.error(error);
            }
          });
          element.querySelector('#category-list').addEventListener('click', async function (event) {
            const renameButton = event.target.closest('[data-rename]');
            const deleteButton = event.target.closest('[data-delete]');
            if (renameButton) {
              const id = Number(renameButton.dataset.rename);
              const category = state.categories.find(function (row) {
                return row.id === id;
              });
              const newName = prompt('اسم التصنيف الجديد', category ? category.name : '');
              if (!newName) return;
              try {
                await Api.put('/api/categories/' + id, { name: newName });
                close();
                App.navigate();
              } catch (error) {
                Ui.error(error);
              }
            }
            if (deleteButton) {
              const id = Number(deleteButton.dataset.delete);
              const confirmed = await Ui.confirm('حذف التصنيف؟ لا يمكن حذف تصنيف مرتبط بأصناف.', { okText: 'حذف' });
              if (!confirmed) return;
              try {
                await Api.del('/api/categories/' + id);
                close();
                App.navigate();
              } catch (error) {
                Ui.error(error);
              }
            }
          });
        }
      });
    }

    tableBox.addEventListener('click', function (event) {
      const viewButton = event.target.closest('[data-view]');
      const editButton = event.target.closest('[data-edit]');
      const labelButton = event.target.closest('[data-print-label]');
      if (viewButton) openDetail(Number(viewButton.dataset.view));
      if (editButton) {
        Api.get('/api/products/' + editButton.dataset.edit).then(function (data) {
          productForm(data.product);
        });
      }
      if (labelButton) openLabels([Number(labelButton.dataset.printLabel)]);
      const copyButton = event.target.closest('[data-copy]');
      if (copyButton) {
        Api.post('/api/products/' + copyButton.dataset.copy + '/duplicate', {})
          .then(function () {
            Ui.toast('تم نسخ الصنف', 'success');
            load();
          })
          .catch(Ui.error);
      }
    });

    container.querySelector('#products-search').addEventListener(
      'input',
      Ui.debounce(function (event) {
        state.search = event.target.value.trim();
        state.page = 1;
        load();
      }, 300)
    );
    categorySelect.addEventListener('change', function (event) {
      state.category = event.target.value;
      state.page = 1;
      load();
    });
    container.querySelector('#products-stock').addEventListener('change', function (event) {
      state.stock = event.target.value;
      state.page = 1;
      load();
    });
    container.querySelector('#products-sort').addEventListener('change', function (event) {
      state.sort = event.target.value;
      load();
    });
    container.querySelector('#export-products').addEventListener('click', function () {
      window.location.href = '/api/products/export.csv';
    });
    function openBulkPrice() {
      let options = '<option value="0">كل التصنيفات</option>';
      for (const category of state.categories) {
        options = options + '<option value="' + category.id + '">' + Ui.esc(category.name) + '</option>';
      }
      Ui.modal({
        title: 'تعديل الأسعار بالجملة',
        content:
          '<div class="form-grid">' +
          '<label class="field"><span>التصنيف</span><select id="bulk-category">' + options + '</select></label>' +
          '<label class="field"><span>النسبة %</span><input type="number" step="0.5" id="bulk-percent" value="5"></label>' +
          '<label class="field"><span>الحقل</span><select id="bulk-target"><option value="price">سعر البيع</option><option value="cost">سعر التكلفة</option></select></label>' +
          '</div>' +
          '<div id="bulk-preview" class="hint-box" style="margin-top:10px">اضغط معاينة لعرض أول التغييرات قبل التطبيق.</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="ghost-btn" id="bulk-preview-btn">معاينة</button><button class="primary-btn" id="bulk-apply">تطبيق</button>',
        onMount: function (element, close) {
          const payload = function () {
            return {
              category_id: Number(element.querySelector('#bulk-category').value || 0),
              percent: Number(element.querySelector('#bulk-percent').value || 0),
              target: element.querySelector('#bulk-target').value
            };
          };
          element.querySelector('#bulk-preview-btn').addEventListener('click', async function () {
            try {
              const data = await Api.post('/api/products/bulk-price/preview', payload());
              let rows = '';
              for (const change of data.sample) {
                rows = rows + '<div class="mini-row"><span class="grow">' + Ui.esc(change.name) + '</span><span class="muted small">' + Ui.money(change.old_value) + ' ← ' + Ui.money(change.new_value) + '</span></div>';
              }
              element.querySelector('#bulk-preview').innerHTML = 'سيتغير <strong>' + Ui.number(data.count) + '</strong> صنف.' + (rows ? '<div class="mini-list" style="margin-top:6px">' + rows + '</div>' : '');
            } catch (error) {
              Ui.error(error);
            }
          });
          element.querySelector('#bulk-apply').addEventListener('click', async function () {
            const confirmed = await Ui.confirm('تطبيق تعديل الأسعار على كل الأصناف المطابقة؟', { okText: 'تطبيق' });
            if (!confirmed) return;
            try {
              const data = await Api.post('/api/products/bulk-price', payload());
              Ui.toast('تم تعديل ' + Ui.number(data.updated) + ' صنف', 'success');
              close();
              load();
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    }

    function openImport() {
      Ui.modal({
        title: 'استيراد أصناف من CSV',
        content:
          '<p class="small muted">كل سطر: الاسم, الباركود, سعر البيع, التكلفة, الحد الأدنى, الوحدة, الكمية, تاريخ الانتهاء</p>' +
          '<textarea id="import-csv" rows="7" placeholder="بنادول,200000000001,45,30,5,شريط,20,2028-01-01"></textarea>' +
          '<div id="import-result" style="margin-top:10px"></div>',
        footer: '<button class="ghost-btn" data-modal-close>إغلاق</button><button class="ghost-btn" id="import-preview">معاينة</button><button class="primary-btn" id="import-save">استيراد</button>',
        onMount: function (element, close) {
          const read = function (dryRun) {
            return Api.post('/api/products/import', { csv: element.querySelector('#import-csv').value, dry_run: dryRun });
          };
          element.querySelector('#import-preview').addEventListener('click', async function () {
            try {
              const data = await read(true);
              element.querySelector('#import-result').innerHTML =
                '<div class="hint-box">سيُنشأ <strong>' + Ui.number(data.will_create) + '</strong> صنف، وسيُتجاهل <strong>' + Ui.number(data.skipped.length) + '</strong> سطر.</div>';
            } catch (error) {
              Ui.error(error);
            }
          });
          element.querySelector('#import-save').addEventListener('click', async function () {
            try {
              const data = await read(false);
              Ui.toast('تم استيراد ' + Ui.number(data.created) + ' صنف', 'success');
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

    async function openPriceList() {
      try {
        const data = await Api.get('/api/price-list');
        let rows = '';
        let lastCategory = '';
        for (const item of data.items) {
          if (item.category !== lastCategory) {
            rows = rows + '<tr><td colspan="3" style="font-weight:700;background:#f5f8f7">' + Ui.esc(item.category) + '</td></tr>';
            lastCategory = item.category;
          }
          rows = rows + '<tr><td>' + Ui.esc(item.name) + '</td><td>' + Ui.esc(item.unit) + '</td><td>' + Ui.money(item.price) + '</td></tr>';
        }
        Ui.modal({
          title: 'قائمة الأسعار',
          content:
            '<div style="max-height:60vh;overflow:auto"><table class="responsive"><thead><tr><th>الصنف</th><th>الوحدة</th><th>السعر</th></tr></thead><tbody>' +
            rows +
            '</tbody></table></div>',
          footer: '<button class="ghost-btn" data-modal-close>إغلاق</button><button class="primary-btn" id="print-price-list">' + Icons.svg('print', 18) + ' طباعة</button>',
          onMount: function (element) {
            element.querySelector('#print-price-list').addEventListener('click', function () {
              let html = '<h2>' + Ui.esc(data.pharmacy_name) + ' — قائمة الأسعار</h2><p>' + Ui.date(data.date) + '</p>';
              html = html + '<table style="width:100%;border-collapse:collapse"><tr><th>الصنف</th><th>الوحدة</th><th>السعر</th></tr>';
              for (const item of data.items) {
                html = html + '<tr><td>' + Ui.esc(item.name) + '</td><td>' + Ui.esc(item.unit) + '</td><td>' + Ui.money(item.price) + '</td></tr>';
              }
              html = html + '</table>';
              Ui.printHtml(html);
            });
          }
        });
      } catch (error) {
        Ui.error(error);
      }
    }

    const priceListButton = container.querySelector('#price-list');
    if (priceListButton) priceListButton.addEventListener('click', openPriceList);

    const bulkButton = container.querySelector('#bulk-price');
    if (bulkButton) bulkButton.addEventListener('click', openBulkPrice);
    const importButton = container.querySelector('#import-products');
    if (importButton) importButton.addEventListener('click', openImport);
    const addButton = container.querySelector('#add-product');
    if (addButton) addButton.addEventListener('click', function () {
      productForm(null);
    });
    const categoriesButton = container.querySelector('#categories-btn');
    if (categoriesButton) categoriesButton.addEventListener('click', openCategories);

    await load();
  }
});
