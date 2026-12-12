// مركز التنبيهات
App.register('alerts', {
  render: async function (container, params) {
    const state = { type: params.get('type') || '' };
    container.innerHTML = Ui.pageHeader('التنبيهات', 'كل ما يحتاج إجراءً في مكان واحد', '<button class="ghost-btn" id="refresh-alerts">' + Icons.svg('refresh', 16) + ' تحديث</button>') + '<div id="alerts-body"></div>';
    const body = container.querySelector('#alerts-body');

    async function load() {
      Ui.loading(body, 'جارٍ تحميل التنبيهات...');
      try {
        const data = await Api.get('/api/alerts');
        App.state.alerts = data.total;
        App.refreshAlerts();
        let chips = '<div class="toolbar"><button class="chip' + (state.type === '' ? ' active' : '') + '" data-type="">الكل (' + data.total + ')</button>';
        for (const group of data.groups) {
          chips = chips + '<button class="chip' + (state.type === group.type ? ' active' : '') + '" data-type="' + group.type + '">' + Ui.esc(group.title) + ' (' + group.count + ')</button>';
        }
        chips = chips + '</div>';
        let groups = '';
        for (const group of data.groups) {
          if (state.type !== '' && state.type !== group.type) continue;
          let items = '';
          for (const item of group.items.slice(0, 12)) {
            let detail = '';
            if (group.type === 'out_of_stock') detail = 'الحد الأدنى ' + item.min_stock;
            if (group.type === 'low_stock') detail = 'المتاح ' + item.stock + ' — الحد ' + item.min_stock;
            if (group.type === 'expiring') detail = 'تشغيلة ' + (item.batch_no || '—') + ' — ' + Ui.date(item.expiry_date) + ' (' + item.days_left + ' يوم) — كمية ' + item.quantity;
            if (group.type === 'expired') detail = 'تشغيلة ' + (item.batch_no || '—') + ' — ' + Ui.date(item.expiry_date) + ' — كمية ' + item.quantity;
            if (group.type === 'supplier_due') detail = 'مستحق ' + Ui.money(item.balance);
            if (group.type === 'customer_due') detail = 'رصيد ' + Ui.money(item.balance) + (item.phone ? ' — ' + item.phone : '');
            items =
              items +
              '<div class="alert-item"><span class="grow"><strong>' +
              Ui.esc(item.name) +
              '</strong><div class="muted small">' +
              Ui.esc(detail) +
              '</div></span></div>';
          }
          if (group.items.length === 0) {
            items = '<div class="alert-item muted">لا توجد عناصر</div>';
          }
          groups =
            groups +
            '<div class="alert-group" style="margin-bottom:10px"><div class="alert-group-head">' +
            (group.level === 'danger' ? Ui.badge('عاجل', 'bad') : group.level === 'warning' ? Ui.badge('متابعة', 'warn') : Ui.badge('معلومة', 'info')) +
            '<span>' +
            Ui.esc(group.title) +
            '</span><span class="count">' +
            Ui.number(group.count) +
            '</span><a class="ghost-btn small-btn" href="' +
            group.link +
            '">فتح</a></div>' +
            items +
            '</div>';
        }
        body.innerHTML = chips + (groups || Ui.empty('لا توجد تنبيهات في هذا التصنيف'));
      } catch (error) {
        body.innerHTML = Ui.empty(error.message);
      }
    }

    body.addEventListener('click', function (event) {
      const chip = event.target.closest('[data-type]');
      if (!chip) return;
      state.type = chip.dataset.type;
      load();
    });
    container.querySelector('#refresh-alerts').addEventListener('click', load);

    await load();
  }
});
