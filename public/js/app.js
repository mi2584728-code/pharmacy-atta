// هيكل التطبيق: التوجيه، القائمة، الجلسة
const NAV = [
  { id: 'dashboard', title: 'لوحة التحكم', icon: 'dashboard', perm: 'reports.read' },
  { id: 'pos', title: 'نقطة البيع', icon: 'cart', perm: 'sales.write' },
  { id: 'sales', title: 'الفواتير', icon: 'receipt', perm: 'sales.read' },
  { id: 'closing', title: 'التقفيل اليومي', icon: 'money', perm: 'sales.read' },
  { id: 'returns', title: 'المرتجعات', icon: 'returns', perm: 'returns.read' },
  { id: 'products', title: 'الأصناف', icon: 'pill', perm: 'products.read' },
  { id: 'batches', title: 'التشغيلات والصلاحية', icon: 'calendar', perm: 'inventory.read' },
  { id: 'inventory', title: 'حركات المخزون', icon: 'box', perm: 'inventory.read' },
  { id: 'suppliers', title: 'الموردون', icon: 'factory', perm: 'suppliers.read' },
  { id: 'purchases', title: 'المشتريات', icon: 'truck', perm: 'purchases.read' },
  { id: 'customers', title: 'العملاء', icon: 'users', perm: 'customers.read' },
  { id: 'offers', title: 'العروض', icon: 'store', perm: 'products.read' },
  { id: 'expenses', title: 'المصروفات', icon: 'money', perm: 'reports.read' },
  { id: 'alerts', title: 'التنبيهات', icon: 'bell', perm: 'products.read' },
  { id: 'reports', title: 'التقارير', icon: 'chart', perm: 'reports.read' },
  { id: 'users', title: 'المستخدمون', icon: 'key', perm: 'users.read' },
  { id: 'settings', title: 'الإعدادات', icon: 'settings', perm: 'settings.read' },
  { id: 'audit', title: 'سجل التدقيق', icon: 'audit', perm: 'audit.read' },
  { id: 'docs', title: 'توثيق API', icon: 'audit', perm: null },
  { id: 'tools', title: 'أدوات الصيدلي', icon: 'help', perm: null },
  { id: 'help', title: 'مساعدة', icon: 'help', perm: null }
];

const BOTTOM_NAV = ['dashboard', 'pos', 'products', 'sales'];

const App = {
  state: {
    user: null,
    settings: {},
    alerts: 0,
    theme: 'light'
  },
  views: {},

  register: function (name, view) {
    App.views[name] = view;
  },

  can: function (permission) {
    if (!permission) return true;
    if (!App.state.user) return false;
    return App.state.user.permissions.indexOf(permission) >= 0;
  },

  currency: function () {
    return App.state.settings.currency || 'ج.م';
  },

  applyDirection: function () {
    const direction = (App.state.settings && App.state.settings.ui_direction) === 'ltr' ? 'ltr' : 'rtl';
    document.documentElement.setAttribute('dir', direction);
  },

  applyTheme: function (theme) {
    App.state.theme = theme;
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('atta-theme', theme);
    const button = document.getElementById('theme-btn');
    if (button) button.innerHTML = Icons.svg(theme === 'dark' ? 'sun' : 'moon');
  },

  showLogin: function (message) {
    App.state.user = null;
    document.getElementById('app').hidden = true;
    document.getElementById('login-screen').hidden = false;
    const errorBox = document.getElementById('login-error');
    if (message) {
      errorBox.textContent = message;
      errorBox.hidden = false;
    } else {
      errorBox.hidden = true;
    }
    document.getElementById('login-username').focus();
  },

  showApp: function () {
    document.getElementById('login-screen').hidden = true;
    document.getElementById('app').hidden = false;
    document.getElementById('user-name').textContent = App.state.user.name;
    document.getElementById('user-role').textContent = App.state.user.roleTitle;
    document.getElementById('user-avatar').textContent = App.state.user.name.slice(0, 1);
    App.renderNav();
    App.navigate();
  },

  renderNav: function () {
    const sideNav = document.getElementById('side-nav');
    const bottomNav = document.getElementById('bottom-nav');
    const current = App.parseHash().name;
    let side = '';
    for (const item of NAV) {
      if (!App.can(item.perm)) continue;
      side =
        side +
        '<button type="button" class="nav-item' +
        (item.id === current ? ' active' : '') +
        '" data-nav="' +
        item.id +
        '">' +
        Icons.svg(item.icon) +
        '<span>' +
        item.title +
        '</span></button>';
    }
    sideNav.innerHTML = side;

    let bottom = '';
    for (const id of BOTTOM_NAV) {
      const item = NAV.find(function (entry) {
        return entry.id === id;
      });
      if (!item || !App.can(item.perm)) continue;
      bottom =
        bottom +
        '<button type="button" class="' +
        (id === current ? 'active' : '') +
        '" data-nav="' +
        id +
        '">' +
        Icons.svg(item.icon) +
        '<span>' +
        item.title +
        '</span></button>';
    }
    bottom = bottom + '<button type="button" data-drawer>' + Icons.svg('menu') + '<span>المزيد</span></button>';
    bottomNav.innerHTML = bottom;
  },

  parseHash: function () {
    const raw = location.hash.replace(/^#\/?/, '');
    const parts = raw.split('?');
    return { name: parts[0] || 'dashboard', params: new URLSearchParams(parts[1] || '') };
  },

  navigate: async function () {
    const route = App.parseHash();
    const view = App.views[route.name] || App.views.notFound;
    const container = document.getElementById('view');
    const navItem = NAV.find(function (item) {
      return item.id === route.name;
    });
    document.getElementById('page-title').textContent = navItem ? navItem.title : 'صفحة غير موجودة';
    App.renderNav();
    App.closeDrawer();
    if (navItem && !App.can(navItem.perm)) {
      container.innerHTML = Ui.empty('لا تملك صلاحية الوصول لهذه الصفحة');
      return;
    }
    container.innerHTML = '';
    window.scrollTo(0, 0);
    try {
      await view.render(container, route.params);
    } catch (error) {
      container.innerHTML = Ui.empty(error.message || 'تعذر تحميل الصفحة');
    }
  },

  refreshAlerts: async function () {
    if (!App.state.user) return;
    try {
      const data = await Api.get('/api/alerts');
      App.state.alerts = data.total;
      const badge = document.getElementById('alerts-badge');
      badge.textContent = data.total > 99 ? '99+' : String(data.total);
      badge.hidden = data.total === 0;
    } catch (error) {
      // تجاهل أخطاء التنبيهات حتى لا تعطل الواجهة
    }
  },

  loadSettings: async function () {
    try {
      const data = await Api.get('/api/public-settings');
      App.state.settings = data.settings || {};
      App.applyDirection();
    } catch (error) {
      App.state.settings = {};
    }
  },

  openDrawer: function () {
    document.getElementById('sidebar').classList.add('open');
    document.getElementById('drawer-backdrop').hidden = false;
  },

  closeDrawer: function () {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('drawer-backdrop').hidden = true;
  },

  openUserMenu: function () {
    Ui.modal({
      title: App.state.user.name + ' — ' + App.state.user.roleTitle,
      content:
        '<div class="form-grid">' +
        '<div class="field"><span>اسم المستخدم</span><strong>' +
        Ui.esc(App.state.user.username) +
        '</strong></div>' +
        '<div class="field"><span>الصلاحيات</span><strong>' +
        App.state.user.permissions.length +
        ' صلاحية</strong></div>' +
        '</div>',
      footer:
        '<button type="button" class="ghost-btn" id="change-password-btn">تغيير كلمة المرور</button>' +
        '<button type="button" class="danger-btn" id="logout-btn">خروج</button>',
      onMount: function (element, close) {
        element.querySelector('#change-password-btn').addEventListener('click', function () {
          close();
          App.openPasswordModal();
        });
        element.querySelector('#logout-btn').addEventListener('click', async function () {
          close();
          await Api.post('/api/auth/logout', {});
          App.showLogin('تم تسجيل الخروج');
        });
      }
    });
  },

  openSearch: function () {
    Ui.modal({
      title: 'بحث شامل',
      content:
        '<label class="field"><span>ابحث عن صنف أو عميل أو فاتورة أو مورد</span><input type="search" id="global-search" placeholder="اكتب حرفين على الأقل" autocomplete="off"></label>' +
        '<div id="global-results" style="margin-top:10px"></div>',
      footer: '<button class="ghost-btn" data-modal-close>إغلاق</button>',
      onMount: function (element, close) {
        const input = element.querySelector('#global-search');
        const results = element.querySelector('#global-results');
        input.focus();
        input.addEventListener(
          'input',
          Ui.debounce(async function () {
            const term = input.value.trim();
            if (term.length < 2) {
              results.innerHTML = '';
              return;
            }
            try {
              const data = await Api.get('/api/search?q=' + encodeURIComponent(term));
              let html = '';
              for (const product of data.products) {
                html = html + '<div class="mini-row"><span class="grow">' + Ui.esc(product.name) + ' <span class="muted small">' + Ui.esc(product.barcode) + '</span></span><button class="ghost-btn small-btn" data-goto="products">فتح</button></div>';
              }
              for (const customer of data.customers) {
                html = html + '<div class="mini-row"><span class="grow">' + Ui.esc(customer.name) + ' <span class="muted small">' + Ui.esc(customer.phone || '') + '</span></span><button class="ghost-btn small-btn" data-goto="customers">فتح</button></div>';
              }
              for (const sale of data.sales) {
                html = html + '<div class="mini-row"><span class="grow">' + Ui.esc(sale.invoice_no) + ' — ' + Ui.money(sale.total) + '</span><button class="ghost-btn small-btn" data-goto="sales">فتح</button></div>';
              }
              for (const supplier of data.suppliers) {
                html = html + '<div class="mini-row"><span class="grow">' + Ui.esc(supplier.name) + '</span><button class="ghost-btn small-btn" data-goto="suppliers">فتح</button></div>';
              }
              results.innerHTML = html || '<div class="muted small">لا توجد نتائج</div>';
            } catch (error) {
              Ui.error(error);
            }
          }, 300)
        );
        results.addEventListener('click', function (event) {
          const button = event.target.closest('[data-goto]');
          if (!button) return;
          close();
          location.hash = '#/' + button.dataset.goto;
        });
      }
    });
  },

  openPasswordModal: function () {
    Ui.modal({
      title: 'تغيير كلمة المرور',
      content:
        '<div class="form-grid">' +
        '<label class="field full"><span>كلمة المرور الحالية</span><input type="password" id="current-password"></label>' +
        '<label class="field full"><span>كلمة المرور الجديدة</span><input type="password" id="new-password"></label>' +
        '</div><p class="small muted">كلمة المرور لازم تكون ٦ أحرف على الأقل.</p>',
      footer: '<button type="button" class="ghost-btn" data-modal-close>إلغاء</button><button type="button" class="primary-btn" id="save-password">حفظ</button>',
      onMount: function (element, close) {
        element.querySelector('#save-password').addEventListener('click', async function () {
          try {
            await Api.post('/api/auth/change-password', {
              current_password: element.querySelector('#current-password').value,
              new_password: element.querySelector('#new-password').value
            });
            Ui.toast('تم تغيير كلمة المرور', 'success');
            close();
          } catch (error) {
            Ui.error(error);
          }
        });
      }
    });
  },

  boot: async function () {
    App.applyTheme(localStorage.getItem('atta-theme') || 'light');
    document.getElementById('login-logo').innerHTML = '';
    document.getElementById('top-logo').innerHTML = '';
    document.getElementById('menu-btn').innerHTML = Icons.svg('menu');
    document.getElementById('theme-btn').innerHTML = Icons.svg(App.state.theme === 'dark' ? 'sun' : 'moon');
    document.getElementById('alerts-btn').insertAdjacentHTML('afterbegin', Icons.svg('bell'));

    document.getElementById('login-form').addEventListener('submit', async function (event) {
      event.preventDefault();
      const errorBox = document.getElementById('login-error');
      const submit = document.getElementById('login-submit');
      errorBox.hidden = true;
      submit.disabled = true;
      submit.textContent = 'جارٍ الدخول...';
      try {
        const data = await Api.post('/api/auth/login', {
          username: document.getElementById('login-username').value.trim(),
          password: document.getElementById('login-password').value
        });
        App.state.user = data.user;
        await App.loadSettings();
        App.showApp();
        App.refreshAlerts();
      } catch (error) {
        errorBox.textContent = error.message;
        errorBox.hidden = false;
      } finally {
        submit.disabled = false;
        submit.textContent = 'دخول';
      }
    });

    document.getElementById('toggle-password').addEventListener('click', function () {
      const input = document.getElementById('login-password');
      const isPassword = input.type === 'password';
      input.type = isPassword ? 'text' : 'password';
      this.textContent = isPassword ? 'إخفاء' : 'إظهار';
    });

    document.getElementById('menu-btn').addEventListener('click', App.openDrawer);
    document.getElementById('drawer-backdrop').addEventListener('click', App.closeDrawer);
    document.getElementById('theme-btn').addEventListener('click', function () {
      App.applyTheme(App.state.theme === 'dark' ? 'light' : 'dark');
      if (App.views[App.parseHash().name]) App.navigate();
    });
    document.getElementById('alerts-btn').addEventListener('click', function () {
      location.hash = '#/alerts';
    });
    document.getElementById('user-btn').addEventListener('click', App.openUserMenu);

    document.addEventListener('keydown', function (event) {
      if (event.key === '?' && App.state.user) {
        location.hash = '#/help';
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        if (App.state.user) App.openSearch();
      }
    });

    document.addEventListener('click', function (event) {
      const navTarget = event.target.closest('[data-nav]');
      if (navTarget) {
        location.hash = '#/' + navTarget.dataset.nav;
        App.closeDrawer();
        return;
      }
      if (event.target.closest('[data-drawer]')) {
        App.openDrawer();
      }
    });

    window.addEventListener('hashchange', function () {
      if (App.state.user) App.navigate();
    });

    try {
      const data = await Api.get('/api/auth/me');
      App.state.user = data.user;
      await App.loadSettings();
      App.showApp();
      App.refreshAlerts();
    } catch (error) {
      App.showLogin('');
    }

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(function () {
        return null;
      });
    }
  }
};

App.register('notFound', {
  render: function (container) {
    container.innerHTML = Ui.empty('الصفحة غير موجودة', '<button class="primary-btn" data-nav="dashboard">العودة للوحة التحكم</button>');
  }
});

window.App = App;
document.addEventListener('DOMContentLoaded', App.boot);
