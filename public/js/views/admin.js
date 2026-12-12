// المستخدمون والأدوار
App.register('users', {
  render: async function (container) {
    container.innerHTML =
      Ui.pageHeader(
        'المستخدمون والصلاحيات',
        'كل مستخدم بدوره، والصلاحيات قابلة للتعديل',
        '<button class="ghost-btn" id="roles-btn">الأدوار والصلاحيات</button><button class="primary-btn" id="add-user">' + Icons.svg('plus', 18) + ' مستخدم جديد</button>'
      ) + '<div class="card" style="margin-bottom:12px"><div class="card-head"><h3>نشاط المستخدمين</h3></div><div id="users-activity" class="mini-list"><span class="muted small">جارٍ التحميل...</span></div></div>' +
      '<div id="users-table"></div>';

    const tableBox = container.querySelector('#users-table');

    async function load() {
      Ui.loading(tableBox, 'جارٍ تحميل المستخدمين...');
      try {
        const data = await Api.get('/api/users');
        state.items = data.items;
        state.roles = data.roles;
        tableBox.innerHTML = Ui.table(
          [
            { title: 'الاسم', render: function (row) { return '<strong>' + Ui.esc(row.name) + '</strong><div class="muted small">' + Ui.esc(row.username) + '</div>'; } },
            { title: 'الدور', render: function (row) { return Ui.badge(row.role_title, row.role === 'admin' ? 'bad' : row.role === 'pharmacist' ? 'ok' : 'info'); } },
            { title: 'الهاتف', render: function (row) { return '<span class="nums">' + Ui.esc(row.phone || '—') + '</span>'; } },
            { title: 'الحالة', render: function (row) { return Number(row.active) === 1 ? Ui.badge('نشط', 'ok') : Ui.badge('موقوف', 'bad'); } },
            { title: 'آخر دخول', render: function (row) { return row.last_login_at ? Ui.date(row.last_login_at, true) : '—'; } },
            {
              title: '',
              render: function (row) {
                return (
                  '<div class="table-actions"><button class="ghost-btn small-btn" data-edit="' +
                  row.id +
                  '">تعديل</button><button class="ghost-btn small-btn" data-password="' +
                  row.id +
                  '">كلمة المرور</button><button class="ghost-btn small-btn" data-delete="' +
                  row.id +
                  '">' +
                  (Number(row.active) === 1 ? 'تعطيل' : 'حذف') +
                  '</button></div>'
                );
              }
            }
          ],
          data.items,
          { emptyMessage: 'لا يوجد مستخدمون' }
        );
      } catch (error) {
        tableBox.innerHTML = Ui.empty(error.message);
      }
    }

    const state = { items: [], roles: [] };

    function userForm(user) {
      const editing = Boolean(user);
      let options = '';
      for (const role of state.roles) {
        options = options + '<option value="' + role.id + '"' + (editing && user.role_id === role.id ? ' selected' : '') + '>' + Ui.esc(role.title_ar) + '</option>';
      }
      Ui.modal({
        title: editing ? 'تعديل مستخدم' : 'مستخدم جديد',
        content:
          '<div class="form-grid">' +
          '<label class="field"><span>الاسم *</span><input id="u-name" value="' + Ui.esc(editing ? user.name : '') + '"></label>' +
          '<label class="field"><span>اسم الدخول *</span><input id="u-username" value="' + Ui.esc(editing ? user.username : '') + '"' + (editing ? ' disabled' : '') + '></label>' +
          '<label class="field"><span>الدور</span><select id="u-role">' + options + '</select></label>' +
          '<label class="field"><span>الهاتف</span><input id="u-phone" value="' + Ui.esc(editing ? user.phone || '' : '') + '"></label>' +
          (editing
            ? '<label class="field"><span>الحالة</span><select id="u-active"><option value="1"' + (Number(user.active) === 1 ? ' selected' : '') + '>نشط</option><option value="0"' + (Number(user.active) === 0 ? ' selected' : '') + '>موقوف</option></select></label>'
            : '<label class="field"><span>كلمة المرور *</span><input type="password" id="u-password" placeholder="٦ أحرف على الأقل"></label>') +
          '</div>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-user">حفظ</button>',
        onMount: function (element, close) {
          element.querySelector('#save-user').addEventListener('click', async function () {
            try {
              if (editing) {
                await Api.put('/api/users/' + user.id, {
                  name: element.querySelector('#u-name').value.trim(),
                  phone: element.querySelector('#u-phone').value.trim(),
                  role_id: Number(element.querySelector('#u-role').value),
                  active: Number(element.querySelector('#u-active').value)
                });
                Ui.toast('تم تحديث المستخدم', 'success');
              } else {
                await Api.post('/api/users', {
                  name: element.querySelector('#u-name').value.trim(),
                  username: element.querySelector('#u-username').value.trim(),
                  password: element.querySelector('#u-password').value,
                  role_id: Number(element.querySelector('#u-role').value),
                  phone: element.querySelector('#u-phone').value.trim()
                });
                Ui.toast('تمت إضافة المستخدم', 'success');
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

    function passwordForm(user) {
      Ui.modal({
        title: 'كلمة مرور جديدة — ' + user.name,
        content: '<label class="field"><span>كلمة المرور</span><input type="password" id="new-pass" placeholder="٦ أحرف على الأقل"></label>',
        footer: '<button class="ghost-btn" data-modal-close>إلغاء</button><button class="primary-btn" id="save-pass">حفظ</button>',
        onMount: function (element, close) {
          element.querySelector('#save-pass').addEventListener('click', async function () {
            try {
              await Api.post('/api/users/' + user.id + '/reset-password', { password: element.querySelector('#new-pass').value });
              Ui.toast('تم تحديث كلمة المرور', 'success');
              close();
            } catch (error) {
              Ui.error(error);
            }
          });
        }
      });
    }

    async function openRoles() {
      try {
        const data = await Api.get('/api/roles');
        let tabs = '';
        let panels = '';
        for (let i = 0; i < data.roles.length; i++) {
          const role = data.roles[i];
          tabs = tabs + '<button class="tab' + (i === 0 ? ' active' : '') + '" data-role-tab="' + role.id + '">' + Ui.esc(role.title_ar) + ' (' + role.users_count + ')</button>';
          let checks = '';
          for (const permission of data.all_permissions) {
            checks =
              checks +
              '<label style="display:flex;align-items:center;gap:8px;font-size:13px;padding:4px 0"><input type="checkbox" value="' +
              permission +
              '"' +
              (role.permissions.indexOf(permission) >= 0 ? ' checked' : '') +
              '><span>' +
              permission +
              '</span></label>';
          }
          panels = panels + '<div data-role-panel="' + role.id + '"' + (i === 0 ? '' : ' hidden') + '><div class="form-grid two">' + checks + '</div></div>';
        }
        Ui.modal({
          title: 'الأدوار والصلاحيات',
          content: '<div class="tabs">' + tabs + '</div>' + panels,
          footer: '<button class="ghost-btn" data-modal-close>إغلاق</button><button class="primary-btn" id="save-roles">حفظ الصلاحيات</button>',
          onMount: function (element, close) {
            let currentRole = data.roles[0].id;
            element.addEventListener('click', function (event) {
              const tab = event.target.closest('[data-role-tab]');
              if (!tab) return;
              currentRole = Number(tab.dataset.roleTab);
              element.querySelectorAll('[data-role-tab]').forEach(function (button) {
                button.classList.toggle('active', Number(button.dataset.roleTab) === currentRole);
              });
              element.querySelectorAll('[data-role-panel]').forEach(function (panel) {
                panel.hidden = Number(panel.dataset.rolePanel) !== currentRole;
              });
            });
            element.querySelector('#save-roles').addEventListener('click', async function () {
              try {
                const panel = element.querySelector('[data-role-panel="' + currentRole + '"]');
                const permissions = [];
                panel.querySelectorAll('input[type="checkbox"]').forEach(function (box) {
                  if (box.checked) permissions.push(box.value);
                });
                await Api.put('/api/roles/' + currentRole + '/permissions', { permissions: permissions });
                Ui.toast('تم حفظ صلاحيات الدور', 'success');
                close();
                const me = await Api.get('/api/auth/me');
                App.state.user = me.user;
                App.renderNav();
              } catch (error) {
                Ui.error(error);
              }
            });
          }
        });
      } catch (error) {
        Ui.error(error);
      }
    }

    tableBox.addEventListener('click', async function (event) {
      const editButton = event.target.closest('[data-edit]');
      const passwordButton = event.target.closest('[data-password]');
      const deleteButton = event.target.closest('[data-delete]');
      if (editButton) {
        const user = state.items.find(function (row) {
          return row.id === Number(editButton.dataset.edit);
        });
        if (user) userForm(user);
      }
      if (passwordButton) {
        const user = state.items.find(function (row) {
          return row.id === Number(passwordButton.dataset.password);
        });
        if (user) passwordForm(user);
      }
      if (deleteButton) {
        const user = state.items.find(function (row) {
          return row.id === Number(deleteButton.dataset.delete);
        });
        if (!user) return;
        const confirmed = await Ui.confirm('حذف أو تعطيل المستخدم ' + user.name + '؟', { okText: 'متابعة' });
        if (!confirmed) return;
        try {
          const result = await Api.del('/api/users/' + user.id);
          Ui.toast(result.message || 'تم', 'success');
          load();
        } catch (error) {
          Ui.error(error);
        }
      }
    });

    container.querySelector('#add-user').addEventListener('click', function () {
      userForm(null);
    });
    container.querySelector('#roles-btn').addEventListener('click', openRoles);

    Api.get('/api/users/activity')
      .then(function (data) {
        let rows = '';
        for (const row of data.rows) {
          rows = rows + '<div class="mini-row"><span class="grow">' + Ui.esc(row.name) + ' <span class="muted small">' + Ui.esc(row.username) + '</span></span><span class="badge info">' + Ui.number(row.invoices) + ' فاتورة</span><strong>' + Ui.money(row.total) + '</strong></div>';
        }
        container.querySelector('#users-activity').innerHTML = rows || '<span class="muted small">لا يوجد نشاط</span>';
      })
      .catch(function () {
        container.querySelector('#users-activity').innerHTML = '<span class="muted small">تعذر التحميل</span>';
      });

    await load();
  }
});

// الإعدادات
App.register('settings', {
  render: async function (container) {
    const data = await Api.get('/api/settings');
    const info = await Api.get('/api/admin/info');
    const settings = data.settings;
    const field = function (key, label, type) {
      return (
        '<label class="field"><span>' +
        Ui.esc(label) +
        '</span><input type="' +
        (type || 'text') +
        '" data-setting="' +
        key +
        '" value="' +
        Ui.esc(settings[key] || '') +
        '"></label>'
      );
    };
    container.innerHTML =
      Ui.pageHeader('الإعدادات', 'بيانات الصيدلية والضريبة والتنبيهات والنسخ الاحتياطي', '<button class="primary-btn" id="save-settings">' + Icons.svg('check', 18) + ' حفظ</button>') +
      '<div class="grid-2">' +
      '<div class="card"><div class="card-head"><h3>بيانات الصيدلية</h3></div><div class="form-grid">' +
      field('pharmacy_name', 'اسم الصيدلية') +
      field('pharmacy_phone', 'الهاتف') +
      '<label class="field full"><span>العنوان</span><input data-setting="pharmacy_address" value="' + Ui.esc(settings.pharmacy_address || '') + '"></label>' +
      field('currency', 'العملة') +
      field('tax_rate', 'نسبة الضريبة %', 'number') +
      '</div></div>' +
      '<div class="card"><div class="card-head"><h3>الفواتير والتنبيهات</h3></div><div class="form-grid">' +
      field('invoice_prefix', 'بادئة الفواتير') +
      field('return_prefix', 'بادئة المرتجعات') +
      field('expiry_alert_days', 'أيام تنبيه الانتهاء', 'number') +
      field('default_min_stock', 'الحد الأدنى الافتراضي', 'number') +
      field('loyalty_points_per_egp', 'نقاط لكل جنيه', 'number') +
      '<label class="field"><span>نظام الولاء</span><select data-setting="loyalty_enabled"><option value="1"' + (settings.loyalty_enabled === '1' ? ' selected' : '') + '>مفعّل</option><option value="0"' + (settings.loyalty_enabled === '0' ? ' selected' : '') + '>متوقف</option></select></label>' +
      '<label class="field"><span>عرض الإيصال</span><select data-setting="printer_width"><option value="80"' + (settings.printer_width !== '58' ? ' selected' : '') + '>٨٠ مم</option><option value="58"' + (settings.printer_width === '58' ? ' selected' : '') + '>٥٨ مم</option></select></label>' +
      '<label class="field"><span>اتجاه الواجهة</span><select data-setting="ui_direction"><option value="rtl"' + (settings.ui_direction !== 'ltr' ? ' selected' : '') + '>من اليمين لليسار</option><option value="ltr"' + (settings.ui_direction === 'ltr' ? ' selected' : '') + '>من اليسار لليمين</option></select></label>' +
      '<label class="field"><span>اللغة</span><select data-setting="language"><option value="ar"' + (settings.language !== 'en' ? ' selected' : '') + '>العربية</option><option value="en"' + (settings.language === 'en' ? ' selected' : '') + '>English</option></select></label>' +
      '<label class="field full"><span>تذييل الإيصال</span><input data-setting="receipt_footer" value="' + Ui.esc(settings.receipt_footer || '') + '"></label>' +
      '</div></div>' +
      '</div>' +
      '<div class="card" style="margin-top:12px"><div class="card-head"><h3>الجلسات النشطة</h3><span class="spacer"></span><button class="danger-btn small-btn" id="logout-all">إلغاء كل الجلسات</button></div><div id="sessions-list" class="mini-list"><span class="muted small">جارٍ التحميل...</span></div></div>' +
      '<div class="grid-2" style="margin-top:12px">' +
      '<div class="card"><div class="card-head"><h3>معلومات النظام</h3></div><div class="kv">' +
      '<div class="row"><span>الإصدار</span><strong>' + Ui.esc(info.version) + '</strong></div>' +
      '<div class="row"><span>وقت الإقلاع</span><strong>' + Ui.date(info.boot_time, true) + '</strong></div>' +
      '<div class="row"><span>إصدار Node</span><strong>' + Ui.esc(info.node) + '</strong></div>' +
      '<div class="row"><span>الأصناف</span><strong>' + Ui.number(info.counts.products) + '</strong></div>' +
      '<div class="row"><span>الفواتير</span><strong>' + Ui.number(info.counts.sales) + '</strong></div>' +
      '<div class="row"><span>حركات المخزون</span><strong>' + Ui.number(info.counts.stock_movements) + '</strong></div>' +
      '</div></div>' +
      '<div class="card"><div class="card-head"><h3>النسخ الاحتياطي والبيانات</h3></div>' +
      '<div class="mini-list" id="backup-list"><div class="muted small">جارٍ تحميل قائمة الجداول...</div></div>' +
      '<a class="ghost-btn wide" href="/api/backup/json/full" style="margin-top:10px">تنزيل نسخة JSON كاملة</a>' +
      '<button class="danger-btn wide" id="reset-demo" style="margin-top:12px">إعادة تعيين البيانات التجريبية</button>' +
      '<p class="small muted" style="margin-top:6px">يمسح كل البيانات الحالية ويعيد بناء بيانات العرض من جديد.</p>' +
      '</div></div>';

    Api.get('/api/backup')
      .then(function (data) {
        let rows = '';
        for (const table of data.tables) {
          rows = rows + '<div class="mini-row"><span class="grow">' + Ui.esc(table) + '</span><a class="ghost-btn small-btn" href="/api/backup/' + table + '">CSV</a></div>';
        }
        container.querySelector('#backup-list').innerHTML = rows;
      })
      .catch(function () {
        container.querySelector('#backup-list').innerHTML = '<div class="muted small">تعذر تحميل القائمة</div>';
      });

    container.querySelector('#save-settings').addEventListener('click', async function () {
      const payload = {};
      container.querySelectorAll('[data-setting]').forEach(function (input) {
        payload[input.dataset.setting] = input.value;
      });
      try {
        await Api.put('/api/settings', payload);
        await App.loadSettings();
        document.documentElement.setAttribute('dir', App.state.settings.ui_direction === 'ltr' ? 'ltr' : 'rtl');
        Ui.toast('تم حفظ الإعدادات', 'success');
      } catch (error) {
        Ui.error(error);
      }
    });

    Api.get('/api/sessions')
      .then(function (data) {
        let rows = '';
        for (const session of data.items) {
          rows = rows + '<div class="mini-row"><span class="grow">' + Ui.esc(session.name) + ' <span class="muted small">' + Ui.esc(session.username) + ' — ' + Ui.date(session.created_at, true) + '</span></span><span class="muted small">' + Ui.esc(session.token_tail) + '</span></div>';
        }
        container.querySelector('#sessions-list').innerHTML = rows || '<span class="muted small">لا توجد جلسات</span>';
      })
      .catch(function () {
        container.querySelector('#sessions-list').innerHTML = '<span class="muted small">تعذر تحميل الجلسات</span>';
      });

    container.querySelector('#logout-all').addEventListener('click', async function () {
      const confirmed = await Ui.confirm('سيتم إخراج كل المستخدمين من كل الأجهزة. متابعة؟', { okText: 'إلغاء الجلسات' });
      if (!confirmed) return;
      try {
        const result = await Api.post('/api/sessions/logout-all', {});
        Ui.toast('تم إلغاء ' + Ui.number(result.deleted) + ' جلسة، سجّل الدخول من جديد', 'success');
        setTimeout(function () {
          location.reload();
        }, 1200);
      } catch (error) {
        Ui.error(error);
      }
    });

    container.querySelector('#reset-demo').addEventListener('click', async function () {
      const confirmed = await Ui.confirm('سيتم مسح كل البيانات وإعادة البيانات التجريبية. متابعة؟', { okText: 'إعادة التعيين' });
      if (!confirmed) return;
      try {
        await Api.post('/api/admin/reset-demo', {});
        Ui.toast('تمت إعادة البيانات، سجّل الدخول من جديد', 'success');
        setTimeout(function () {
          location.reload();
        }, 1200);
      } catch (error) {
        Ui.error(error);
      }
    });
  }
});

// توثيق الـAPI
App.register('docs', {
  render: async function (container) {
    Ui.loading(container, 'جارٍ تحميل توثيق الـAPI...');
    try {
      const data = await Api.get('/api/docs');
      let rows = '';
      for (const route of data.routes) {
        rows =
          rows +
          '<div class="mini-row"><span class="grow"><span class="nums">' +
          Ui.esc(route.path) +
          '</span></span><span class="badge info">' +
          Ui.esc(route.methods.join(' / ')) +
          '</span></div>';
      }
      container.innerHTML =
        Ui.pageHeader('توثيق الـAPI', Ui.number(data.count) + ' نقطة وصول مستخدمة في النظام', '') +
        '<div class="grid-2"><div class="card"><div class="card-head"><h3>نقاط الوصول</h3></div><div class="mini-list" style="max-height:70vh;overflow:auto">' +
        rows +
        '</div></div><div class="card"><div class="card-head"><h3>الصلاحيات</h3></div><div class="mini-list">' +
        data.permissions
          .map(function (permission) {
            return '<div class="mini-row"><span class="grow nums">' + Ui.esc(permission) + '</span></div>';
          })
          .join('') +
        '</div></div></div>';
    } catch (error) {
      container.innerHTML = Ui.empty(error.message);
    }
  }
});

// سجل التدقيق
App.register('audit', {
  render: async function (container) {
    const state = { page: 1, search: '' };
    container.innerHTML =
      Ui.pageHeader('سجل التدقيق', 'كل عملية حساسة مسجلة بالوقت والمستخدم', '') +
      '<div class="toolbar"><div class="search-field"><span class="search-icon">' + Icons.svg('search', 18) + '</span><input type="search" id="audit-search" placeholder="اسم المستخدم أو نوع العملية"></div></div>' +
      '<div id="audit-table"></div><div id="audit-pagination"></div>';
    const tableBox = container.querySelector('#audit-table');
    const paginationBox = container.querySelector('#audit-pagination');

    async function load() {
      Ui.loading(tableBox, 'جارٍ تحميل السجل...');
      try {
        const data = await Api.get('/api/audit?page=' + state.page + '&per_page=40&search=' + encodeURIComponent(state.search));
        tableBox.innerHTML = Ui.table(
          [
            { title: 'الوقت', render: function (row) { return Ui.date(row.created_at, true); } },
            { title: 'المستخدم', render: function (row) { return Ui.esc(row.user_name || ''); } },
            { title: 'العملية', render: function (row) { return Ui.badge(row.action, 'info'); } },
            { title: 'التفاصيل', render: function (row) { return Ui.esc(row.details || ''); } },
            { title: 'العنوان', render: function (row) { return '<span class="nums small">' + Ui.esc(row.ip || '') + '</span>'; } }
          ],
          data.items,
          { emptyMessage: 'لا توجد عمليات مسجلة' }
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

    container.querySelector('#audit-search').addEventListener(
      'input',
      Ui.debounce(function (event) {
        state.search = event.target.value.trim();
        state.page = 1;
        load();
      }, 300)
    );
    await load();
  }
});
