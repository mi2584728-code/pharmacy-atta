// أدوات الواجهة: أرقام، جداول، نوافذ، إشعارات
const Ui = {
  esc: function (value) {
    if (value === null || value === undefined) return '';
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  },

  money: function (value) {
    const number = Number(value || 0);
    const currency = (window.App && App.state.settings && App.state.settings.currency) || 'ج.م';
    return number.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + ' ' + currency;
  },

  number: function (value) {
    return Number(value || 0).toLocaleString('en-US');
  },

  date: function (value, withTime) {
    if (!value) return '—';
    const parts = String(value).split(' ');
    const dateParts = parts[0].split('-');
    if (dateParts.length !== 3) return String(value);
    const result = dateParts[2] + '/' + dateParts[1] + '/' + dateParts[0];
    if (!withTime) return result;
    return result + ' — ' + (parts[1] || '').slice(0, 5);
  },

  today: function () {
    const d = new Date();
    const pad = function (n) {
      return n < 10 ? '0' + n : String(n);
    };
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  },

  monthStart: function () {
    return Ui.today().slice(0, 8) + '01';
  },

  toast: function (message, type) {
    const area = document.getElementById('toast-area');
    const element = document.createElement('div');
    element.className = 'toast ' + (type || '');
    element.textContent = message;
    area.appendChild(element);
    setTimeout(function () {
      element.remove();
    }, 3600);
  },

  error: function (error) {
    const message = error && error.message ? error.message : 'حدث خطأ';
    Ui.toast(message, 'error');
  },

  loading: function (container, text) {
    container.innerHTML = '<div class="loading-block"><div class="spinner"></div><span>' + Ui.esc(text || 'جارٍ التحميل...') + '</span></div>';
  },

  empty: function (message, actionHtml) {
    return (
      '<div class="empty-state">' +
      Icons.svg('box', 40) +
      '<div>' +
      Ui.esc(message) +
      '</div>' +
      (actionHtml || '') +
      '</div>'
    );
  },

  badge: function (text, type) {
    return '<span class="badge ' + (type || 'neutral') + '">' + Ui.esc(text) + '</span>';
  },

  pageHeader: function (title, subtitle, actionsHtml) {
    return (
      '<div class="page-head"><div><h2>' +
      Ui.esc(title) +
      '</h2>' +
      (subtitle ? '<div class="sub">' + Ui.esc(subtitle) + '</div>' : '') +
      '</div>' +
      (actionsHtml ? '<div class="page-actions">' + actionsHtml + '</div>' : '') +
      '</div>'
    );
  },

  table: function (columns, rows, options) {
    const settings = options || {};
    if (!rows || rows.length === 0) return Ui.empty(settings.emptyMessage || 'لا توجد بيانات لعرضها');
    let head = '<thead><tr>';
    for (const column of columns) {
      head = head + '<th class="' + (column.align === 'end' ? 'nums' : '') + '">' + Ui.esc(column.title) + '</th>';
    }
    head = head + '</tr></thead>';
    let body = '<tbody>';
    for (const row of rows) {
      body = body + '<tr>';
      for (const column of columns) {
        const content = column.render ? column.render(row) : Ui.esc(row[column.key]);
        body = body + '<td class="' + (column.align === 'end' ? 'nums' : '') + '" data-label="' + Ui.esc(column.title) + '">' + content + '</td>';
      }
      body = body + '</tr>';
    }
    body = body + '</tbody>';
    return '<div class="table-wrap"><table class="responsive">' + head + body + '</table></div>';
  },

  pagination: function (state, onPage) {
    const wrapper = document.createElement('div');
    if (!state || state.pages <= 1) return wrapper;
    wrapper.className = 'pagination';
    wrapper.innerHTML =
      '<button type="button" data-page="' +
      (state.page - 1) +
      '"' +
      (state.page <= 1 ? ' disabled' : '') +
      '>السابق</button><span>صفحة ' +
      state.page +
      ' من ' +
      state.pages +
      ' — ' +
      Ui.number(state.total) +
      ' سجل</span><button type="button" data-page="' +
      (state.page + 1) +
      '"' +
      (state.page >= state.pages ? ' disabled' : '') +
      '>التالي</button>';
    wrapper.addEventListener('click', function (event) {
      const button = event.target.closest('button[data-page]');
      if (!button || button.disabled) return;
      onPage(Number(button.dataset.page));
    });
    return wrapper;
  },

  modal: function (options) {
    const root = document.getElementById('modal-root');
    const element = document.createElement('div');
    element.className = 'modal';
    element.innerHTML =
      '<div class="modal-card" role="dialog" aria-modal="true">' +
      '<div class="modal-head"><h3>' +
      Ui.esc(options.title || '') +
      '</h3><button type="button" class="icon-btn" data-modal-close aria-label="إغلاق">' +
      Icons.svg('close', 18) +
      '</button></div>' +
      '<div class="modal-body">' +
      (options.content || '') +
      '</div>' +
      (options.footer ? '<div class="modal-foot">' + options.footer + '</div>' : '') +
      '</div>';
    root.appendChild(element);
    const close = function () {
      element.remove();
    };
    element.addEventListener('click', function (event) {
      if (event.target === element) close();
      if (event.target.closest('[data-modal-close]')) close();
    });
    if (options.onMount) options.onMount(element, close);
    return { element: element, close: close };
  },

  confirm: function (message, options) {
    const settings = options || {};
    return new Promise(function (resolve) {
      const modal = Ui.modal({
        title: settings.title || 'تأكيد',
        content: '<p style="margin:0;font-size:14px">' + Ui.esc(message) + '</p>',
        footer:
          '<button type="button" class="ghost-btn" data-cancel>إلغاء</button>' +
          '<button type="button" class="' +
          (settings.danger === false ? 'primary-btn' : 'danger-btn') +
          '" data-ok>' +
          Ui.esc(settings.okText || 'تأكيد') +
          '</button>',
        onMount: function (element, close) {
          element.querySelector('[data-cancel]').addEventListener('click', function () {
            close();
            resolve(false);
          });
          element.querySelector('[data-ok]').addEventListener('click', function () {
            close();
            resolve(true);
          });
        }
      });
      return modal;
    });
  },

  debounce: function (fn, delay) {
    let timer = null;
    return function () {
      const args = arguments;
      clearTimeout(timer);
      timer = setTimeout(function () {
        fn.apply(null, args);
      }, delay);
    };
  },

  printHtml: function (html) {
    const frame = document.createElement('iframe');
    frame.setAttribute('aria-hidden', 'true');
    frame.style.position = 'fixed';
    frame.style.left = '-9999px';
    frame.style.top = '0';
    frame.style.width = '0';
    frame.style.height = '0';
    frame.style.border = '0';
    document.body.appendChild(frame);
    const doc = frame.contentWindow.document;
    doc.open();
    doc.write(
      '<html dir="rtl" lang="ar"><head><meta charset="utf-8"><title>طباعة</title>' +
        '<link rel="stylesheet" href="/css/app.css">' +
        '<style>body{padding:10px;background:#fff;color:#111}</style>' +
        '</head><body>' +
        html +
        '</body></html>'
    );
    doc.close();
    setTimeout(function () {
      frame.contentWindow.focus();
      frame.contentWindow.print();
      setTimeout(function () {
        frame.remove();
      }, 1200);
    }, 320);
  },

  query: function (name) {
    return new URLSearchParams(location.hash.split('?')[1] || '').get(name) || '';
  },

  go: function (route) {
    location.hash = '#' + route;
  }
};

window.Ui = Ui;
