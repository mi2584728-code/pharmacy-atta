// التقارير
App.register('reports', {
  render: async function (container, params) {
    const state = { report: params.get('report') || '', from: Ui.monthStart(), to: Ui.today() };

    const REPORTS = [
      { key: 'sales', title: 'تقرير المبيعات', hint: 'مبيعات يومية مع رسم بياني', icon: 'chart' },
      { key: 'profit', title: 'تقرير الأرباح', hint: 'ربح كل صنف بسعر البيع ناقص التكلفة', icon: 'money' },
      { key: 'top-products', title: 'الأكثر مبيعًا', hint: 'ترتيب الأصناف بالكمية والقيمة', icon: 'pill' },
      { key: 'expiry', title: 'تقرير الانتهاء', hint: 'التشغيلات القريبة والمنتهية وقيمتها', icon: 'calendar' },
      { key: 'low-stock', title: 'تقرير النواقص', hint: 'أصناف وصلت للحد الأدنى', icon: 'box' },
      { key: 'stock-valuation', title: 'تقييم المخزون', hint: 'قيمة المخزون بالتكلفة والبيع', icon: 'store' },
      { key: 'purchases', title: 'تقرير المشتريات', hint: 'المشتريات حسب المورد واليوم', icon: 'truck' },
      { key: 'returns', title: 'تقرير المرتجعات', hint: 'كل المرتجعات وأسبابها', icon: 'returns' },
      { key: 'shifts', title: 'تقرير الورديات', hint: 'الكاشير والنقد المتوقع والفرق', icon: 'clock' },
      { key: 'tax', title: 'تقرير الضريبة', hint: 'الضريبة المحصلة يوميًا', icon: 'receipt' },
      { key: 'dead-stock', title: 'الأصناف الراكدة', hint: 'أصناف بدون بيع ٦٠ يومًا', icon: 'filter' },
      { key: 'expenses', title: 'تقرير المصروفات', hint: 'مصروفات التشغيل حسب النوع', icon: 'money' },
      { key: 'payments', title: 'طرق الدفع', hint: 'توزيع المبيعات على طرق الدفع', icon: 'money' },
      { key: 'abc', title: 'تحليل ABC', hint: 'ترتيب الأصناف بأهميتها في الإيراد', icon: 'chart' },
      { key: 'turnover', title: 'دوران المخزون', hint: 'سرعة بيع كل صنف وأيام التغطية', icon: 'box' },
      { key: 'top-customers', title: 'أفضل العملاء', hint: 'ترتيب العملاء بالشراء والنقاط', icon: 'users' },
      { key: 'supplier-performance', title: 'أداء الموردين', hint: 'المشتريات ومدة التوريد والمستحق', icon: 'factory' },
      { key: 'monthly-comparison', title: 'مقارنة الشهور', hint: 'مبيعات كل شهر في آخر سنة', icon: 'calendar' }
    ];

    container.innerHTML = Ui.pageHeader('التقارير', 'كل تقرير بفلتر تاريخ وتصدير CSV وطباعة', '') + '<div id="reports-body"></div>';
    const body = container.querySelector('#reports-body');

    function hub() {
      let cards = '';
      for (const report of REPORTS) {
        cards =
          cards +
          '<button class="report-card" data-report="' +
          report.key +
          '"><strong>' +
          Ui.esc(report.title) +
          '</strong><span>' +
          Ui.esc(report.hint) +
          '</span></button>';
      }
      body.innerHTML = '<div class="report-cards">' + cards + '</div>';
    }

    function money(name, value) {
      return '<div class="stat-card"><span class="label">' + Ui.esc(name) + '</span><span class="value">' + value + '</span></div>';
    }

    async function showReport(key) {
      state.report = key;
      const meta = REPORTS.find(function (item) {
        return item.key === key;
      });
      Ui.loading(body, 'جارٍ تحضير التقرير...');
      try {
        let query = '?from=' + state.from + '&to=' + state.to;
        let data = null;
        if (key === 'expiry') {
          data = await Api.get('/api/reports/expiry?days=90');
        } else if (key === 'low-stock') {
          data = await Api.get('/api/reports/low-stock');
        } else if (key === 'stock-valuation') {
          data = await Api.get('/api/reports/stock-valuation');
        } else if (key === 'dead-stock') {
          data = await Api.get('/api/reports/dead-stock?days=60');
        } else if (key === 'abc' || key === 'turnover' || key === 'top-customers' || key === 'supplier-performance' || key === 'monthly-comparison') {
          data = await Api.get('/api/reports/' + key + (key === 'turnover' ? '?days=90' : query));
        } else if (key === 'shifts') {
          data = await Api.get('/api/reports/shifts');
        } else {
          data = await Api.get('/api/reports/' + key + query);
        }

        let header =
          '<div class="page-head" style="margin-bottom:10px"><button class="ghost-btn" id="back-reports">' + Icons.svg('arrow', 16) + ' كل التقارير</button><h2 style="font-size:17px">' + Ui.esc(meta.title) + '</h2><div class="page-actions">' +
          '<input type="date" id="report-from" value="' + state.from + '"><input type="date" id="report-to" value="' + state.to + '">' +
          '<button class="ghost-btn" id="export-report">' + Icons.svg('download', 16) + ' CSV</button>' +
          '<button class="ghost-btn" id="print-report">' + Icons.svg('print', 16) + ' طباعة</button></div></div>';
        let content = '';

        if (key === 'sales') {
          content =
            '<div class="stat-grid">' +
            money('إجمالي المبيعات', Ui.money(data.summary.revenue)) +
            money('عدد الفواتير', Ui.number(data.summary.invoices)) +
            money('متوسط الفاتورة', Ui.money(data.summary.average_invoice)) +
            money('المرتجعات', Ui.money(data.summary.returns_total)) +
            '</div><div class="card" style="margin-bottom:12px"><canvas id="report-chart" style="width:100%"></canvas></div>' +
            Ui.table(
              [
                { title: 'اليوم', render: function (row) { return Ui.date(row.date); } },
                { title: 'الفواتير', align: 'end', render: function (row) { return Ui.number(row.invoices); } },
                { title: 'الخصومات', align: 'end', render: function (row) { return Ui.money(row.discount); } },
                { title: 'المبيعات', align: 'end', render: function (row) { return '<strong>' + Ui.money(row.total) + '</strong>'; } }
              ],
              data.rows,
              { emptyMessage: 'لا توجد مبيعات في هذه الفترة' }
            );
        } else if (key === 'profit') {
          content =
            '<div class="stat-grid">' +
            money('صافي المبيعات', Ui.money(data.summary.net_revenue)) +
            money('تكلفة الأصناف', Ui.money(data.summary.cost)) +
            money('إجمالي الربح', Ui.money(data.summary.profit)) +
            money('هامش الربح', data.summary.net_revenue > 0 ? Math.round((data.summary.profit / data.summary.net_revenue) * 100) + '%' : '0%') +
            '</div>' +
            Ui.table(
              [
                { title: 'الصنف', render: function (row) { return Ui.esc(row.name); } },
                { title: 'الكمية', align: 'end', render: function (row) { return Ui.number(row.quantity); } },
                { title: 'المبيعات', align: 'end', render: function (row) { return Ui.money(row.revenue); } },
                { title: 'التكلفة', align: 'end', render: function (row) { return Ui.money(row.cost); } },
                { title: 'الربح', align: 'end', render: function (row) { return '<strong>' + Ui.money(row.profit) + '</strong>'; } }
              ],
              data.rows,
              { emptyMessage: 'لا توجد مبيعات في هذه الفترة' }
            );
        } else if (key === 'top-products') {
          content = Ui.table(
            [
              { title: 'الصنف', render: function (row) { return Ui.esc(row.name); } },
              { title: 'الكمية', align: 'end', render: function (row) { return Ui.number(row.quantity); } },
              { title: 'المبيعات', align: 'end', render: function (row) { return Ui.money(row.revenue); } },
              { title: 'الربح', align: 'end', render: function (row) { return Ui.money(row.profit); } }
            ],
            data.rows,
            { emptyMessage: 'لا توجد مبيعات' }
          );
        } else if (key === 'expiry') {
          content =
            '<div class="stat-grid">' + money('عدد التشغيلات', Ui.number(data.rows.length)) + money('قيمة بالتكلفة', Ui.money(data.total_cost)) + money('قيمة المنتهي', Ui.money(data.expired_cost)) + money('مهلة التنبيه', data.days + ' يوم') + '</div>' +
            Ui.table(
              [
                { title: 'الصنف', render: function (row) { return Ui.esc(row.product_name); } },
                { title: 'التشغيلة', render: function (row) { return Ui.esc(row.batch_no || '—'); } },
                { title: 'الانتهاء', render: function (row) { return Ui.date(row.expiry_date); } },
                { title: 'الأيام', align: 'end', render: function (row) { return row.days_left < 0 ? Ui.badge('منتهي', 'bad') : Ui.number(row.days_left); } },
                { title: 'الكمية', align: 'end', render: function (row) { return Ui.number(row.quantity); } },
                { title: 'القيمة', align: 'end', render: function (row) { return Ui.money(row.cost_value); } }
              ],
              data.rows,
              { emptyMessage: 'لا توجد تشغيلات قريبة الانتهاء' }
            );
        } else if (key === 'low-stock') {
          content = Ui.table(
            [
              { title: 'الصنف', render: function (row) { return Ui.esc(row.name); } },
              { title: 'التصنيف', render: function (row) { return Ui.esc(row.category); } },
              { title: 'الرصيد', align: 'end', render: function (row) { return '<strong>' + Ui.number(row.stock) + '</strong>'; } },
              { title: 'الحد الأدنى', align: 'end', render: function (row) { return Ui.number(row.min_stock); } },
              { title: 'السعر', align: 'end', render: function (row) { return Ui.money(row.price); } },
              { title: 'أقرب صلاحية', render: function (row) { return row.nearest_expiry ? Ui.date(row.nearest_expiry) : '—'; } }
            ],
            data.rows,
            { emptyMessage: 'كل الأصناف فوق الحد الأدنى' }
          );
        } else if (key === 'stock-valuation') {
          content =
            '<div class="stat-grid">' + money('الوحدات', Ui.number(data.totals.units)) + money('قيمة التكلفة', Ui.money(data.totals.cost_value)) + money('قيمة البيع', Ui.money(data.totals.retail_value)) + money('الربح المتوقع', Ui.money(data.totals.profit)) + '</div>' +
            Ui.table(
              [
                { title: 'التصنيف', render: function (row) { return Ui.esc(row.category); } },
                { title: 'الأصناف', align: 'end', render: function (row) { return Ui.number(row.products); } },
                { title: 'الوحدات', align: 'end', render: function (row) { return Ui.number(row.units); } },
                { title: 'التكلفة', align: 'end', render: function (row) { return Ui.money(row.cost_value); } },
                { title: 'البيع', align: 'end', render: function (row) { return Ui.money(row.retail_value); } },
                { title: 'الربح', align: 'end', render: function (row) { return Ui.money(row.profit); } }
              ],
              data.rows,
              { emptyMessage: 'لا يوجد مخزون' }
            );
        } else if (key === 'purchases') {
          content =
            '<div class="stat-grid">' + money('أوامر مستلمة', Ui.number(data.totals.orders)) + money('إجمالي المشتريات', Ui.money(data.totals.total)) + money('المدفوع', Ui.money(data.totals.paid)) + money('المستحق', Ui.money(data.totals.due)) + '</div>' +
            Ui.table(
              [
                { title: 'المورد', render: function (row) { return Ui.esc(row.supplier); } },
                { title: 'الأوامر', align: 'end', render: function (row) { return Ui.number(row.orders); } },
                { title: 'الإجمالي', align: 'end', render: function (row) { return Ui.money(row.total); } },
                { title: 'المدفوع', align: 'end', render: function (row) { return Ui.money(row.paid); } },
                { title: 'المستحق', align: 'end', render: function (row) { return Ui.money(row.due); } }
              ],
              data.by_supplier,
              { emptyMessage: 'لا توجد مشتريات في هذه الفترة' }
            );
        } else if (key === 'returns') {
          content =
            '<div class="stat-grid">' + money('عدد المرتجعات', Ui.number(data.rows.length)) + money('إجمالي المرتجعات', Ui.money(data.total)) + '</div>' +
            Ui.table(
              [
                { title: 'المرتجع', render: function (row) { return Ui.esc(row.return_no); } },
                { title: 'الفاتورة', render: function (row) { return Ui.esc(row.invoice_no); } },
                { title: 'العميل', render: function (row) { return Ui.esc(row.customer_name || 'عميل نقدي'); } },
                { title: 'السبب', render: function (row) { return Ui.esc(row.reason || ''); } },
                { title: 'القيمة', align: 'end', render: function (row) { return Ui.money(row.total); } },
                { title: 'التاريخ', render: function (row) { return Ui.date(row.created_at, true); } }
              ],
              data.rows,
              { emptyMessage: 'لا توجد مرتجعات' }
            );
        } else if (key === 'abc' || key === 'turnover' || key === 'top-customers' || key === 'supplier-performance' || key === 'monthly-comparison') {
          data = await Api.get('/api/reports/' + key + (key === 'turnover' ? '?days=90' : query));
        } else if (key === 'shifts') {
          content = Ui.table(
            [
              { title: 'الكاشير', render: function (row) { return Ui.esc(row.user_name || ''); } },
              { title: 'من', render: function (row) { return Ui.date(row.opened_at, true); } },
              { title: 'إلى', render: function (row) { return row.closed_at ? Ui.date(row.closed_at, true) : Ui.badge('مفتوحة', 'ok'); } },
              { title: 'افتتاحي', align: 'end', render: function (row) { return Ui.money(row.opening_cash); } },
              { title: 'نقدي', align: 'end', render: function (row) { return Ui.money(row.cash_sales); } },
              { title: 'المتوقع', align: 'end', render: function (row) { return Ui.money(row.expected_cash); } },
              { title: 'الفرق', align: 'end', render: function (row) { return row.difference === null ? '—' : Ui.money(row.difference); } }
            ],
            data.rows,
            { emptyMessage: 'لا توجد ورديات' }
          );
        } else if (key === 'tax') {
          content =
            '<div class="stat-grid">' + money('صافي المبيعات', Ui.money(data.totals.net)) + money('الضريبة', Ui.money(data.totals.tax)) + money('الإجمالي', Ui.money(data.totals.gross)) + '</div>' +
            Ui.table(
              [
                { title: 'اليوم', render: function (row) { return Ui.date(row.date); } },
                { title: 'الفواتير', align: 'end', render: function (row) { return Ui.number(row.invoices); } },
                { title: 'الصافي', align: 'end', render: function (row) { return Ui.money(row.net); } },
                { title: 'الضريبة', align: 'end', render: function (row) { return Ui.money(row.tax); } },
                { title: 'الإجمالي', align: 'end', render: function (row) { return Ui.money(row.gross); } }
              ],
              data.rows,
              { emptyMessage: 'لا توجد بيانات' }
            );
        } else if (key === 'dead-stock') {
          content =
            '<div class="stat-grid">' + money('عدد الأصناف', Ui.number(data.count)) + money('قيمة المخزون الراكد', Ui.money(data.rows.reduce(function (sum, row) { return sum + row.value; }, 0))) + '</div>' +
            Ui.table(
              [
                { title: 'الصنف', render: function (row) { return Ui.esc(row.name); } },
                { title: 'الرصيد', align: 'end', render: function (row) { return Ui.number(row.stock); } },
                { title: 'القيمة', align: 'end', render: function (row) { return Ui.money(row.value); } },
                { title: 'آخر بيع', render: function (row) { return row.last_sale ? Ui.date(row.last_sale) : 'لم يُبع'; } }
              ],
              data.rows,
              { emptyMessage: 'لا توجد أصناف راكدة' }
            );
        } else if (key === 'expenses') {
          content =
            '<div class="stat-grid">' + money('إجمالي المصروفات', Ui.money(data.total)) + money('عدد البنود', Ui.number(data.rows.length)) + '</div>' +
            Ui.table(
              [
                { title: 'البند', render: function (row) { return Ui.esc(row.title); } },
                { title: 'النوع', render: function (row) { return Ui.esc(row.category || ''); } },
                { title: 'القيمة', align: 'end', render: function (row) { return Ui.money(row.amount); } },
                { title: 'التاريخ', render: function (row) { return Ui.date(row.created_at); } }
              ],
              data.rows,
              { emptyMessage: 'لا توجد مصروفات' }
            );
        } else if (key === 'abc') {
          content =
            '<div class="stat-grid">' + money('إجمالي الإيراد', Ui.money(data.total)) + money('عدد الأصناف', Ui.number(data.rows.length)) + '</div>' +
            Ui.table(
              [
                { title: '#', render: function (row) { return Ui.number(row.rank); } },
                { title: 'الصنف', render: function (row) { return Ui.esc(row.name); } },
                { title: 'الفئة', render: function (row) { return Ui.badge(row.grade, row.grade === 'A' ? 'ok' : row.grade === 'B' ? 'warn' : 'neutral'); } },
                { title: 'الكمية', align: 'end', render: function (row) { return Ui.number(row.quantity); } },
                { title: 'الإيراد', align: 'end', render: function (row) { return Ui.money(row.revenue); } },
                { title: 'التراكمي %', align: 'end', render: function (row) { return row.cumulative_share + '%'; } }
              ],
              data.rows,
              { emptyMessage: 'لا توجد مبيعات في هذه الفترة' }
            );
        } else if (key === 'turnover') {
          content =
            '<div class="stat-grid">' + money('الفترة', data.days + ' يوم') + money('أصناف', Ui.number(data.rows.length)) + '</div>' +
            Ui.table(
              [
                { title: 'الصنف', render: function (row) { return Ui.esc(row.name); } },
                { title: 'مبيعات الفترة', align: 'end', render: function (row) { return Ui.number(row.sold); } },
                { title: 'الرصيد', align: 'end', render: function (row) { return Ui.number(row.stock); } },
                { title: 'متوسط يومي', align: 'end', render: function (row) { return Ui.number(row.per_day); } },
                { title: 'أيام التغطية', align: 'end', render: function (row) { return row.days_of_stock === null ? '—' : Ui.number(row.days_of_stock); } },
                { title: 'الدوران', align: 'end', render: function (row) { return row.turnover === null ? '—' : Ui.number(row.turnover); } }
              ],
              data.rows,
              { emptyMessage: 'لا توجد بيانات' }
            );
        } else if (key === 'top-customers') {
          content = Ui.table(
            [
              { title: 'العميل', render: function (row) { return Ui.esc(row.name); } },
              { title: 'الهاتف', render: function (row) { return Ui.esc(row.phone || '—'); } },
              { title: 'الفواتير', align: 'end', render: function (row) { return Ui.number(row.invoices); } },
              { title: 'إجمالي الشراء', align: 'end', render: function (row) { return Ui.money(row.total); } },
              { title: 'النقاط', align: 'end', render: function (row) { return Ui.number(row.points); } },
              { title: 'الرصيد', align: 'end', render: function (row) { return Ui.money(row.balance); } }
            ],
            data.rows,
            { emptyMessage: 'لا يوجد عملاء' }
          );
        } else if (key === 'supplier-performance') {
          content = Ui.table(
            [
              { title: 'المورد', render: function (row) { return Ui.esc(row.name); } },
              { title: 'الأوامر', align: 'end', render: function (row) { return Ui.number(row.orders); } },
              { title: 'المشتريات', align: 'end', render: function (row) { return Ui.money(row.total); } },
              { title: 'المستحق', align: 'end', render: function (row) { return Ui.money(row.due); } },
              { title: 'مدة التوريد (يوم)', align: 'end', render: function (row) { return Ui.number(row.lead_days); } }
            ],
            data.rows,
            { emptyMessage: 'لا يوجد موردون' }
          );
        } else if (key === 'monthly-comparison') {
          content = Ui.table(
            [
              { title: 'الشهر', render: function (row) { return Ui.esc(row.month); } },
              { title: 'الفواتير', align: 'end', render: function (row) { return Ui.number(row.invoices); } },
              { title: 'المبيعات', align: 'end', render: function (row) { return Ui.money(row.total); } }
            ],
            data.rows,
            { emptyMessage: 'لا توجد بيانات' }
          );
        } else if (key === 'payments') {
          const total = data.rows.reduce(function (sum, row) { return sum + row.total; }, 0);
          content =
            '<div class="grid-2"><div class="card"><canvas id="report-chart" style="width:100%"></canvas></div><div class="card"><div id="report-legend"></div></div></div>' +
            Ui.table(
              [
                { title: 'الطريقة', render: function (row) { return Ui.esc(row.method); } },
                { title: 'عدد الفواتير', align: 'end', render: function (row) { return Ui.number(row.count); } },
                { title: 'الإجمالي', align: 'end', render: function (row) { return Ui.money(row.total); } },
                { title: 'النسبة', align: 'end', render: function (row) { return total > 0 ? Math.round((row.total / total) * 100) + '%' : '0%'; } }
              ],
              data.rows,
              { emptyMessage: 'لا توجد بيانات' }
            );
        }

        body.innerHTML = header + content;

        body.querySelector('#back-reports').addEventListener('click', function () {
          location.hash = '#/reports';
          hub();
        });
        body.querySelector('#report-from').addEventListener('change', function (event) {
          state.from = event.target.value;
          showReport(key);
        });
        body.querySelector('#report-to').addEventListener('change', function (event) {
          state.to = event.target.value;
          showReport(key);
        });
        const exportButton = body.querySelector('#export-report');
        exportButton.addEventListener('click', function () {
          const map = { sales: 'sales', expiry: 'expiry', 'stock-valuation': 'inventory', 'low-stock': 'inventory', 'dead-stock': 'inventory', profit: 'sales' };
          const type = map[key] || 'movements';
          window.location.href = '/api/reports/csv?type=' + type + '&from=' + state.from + '&to=' + state.to;
        });
        body.querySelector('#print-report').addEventListener('click', function () {
          Ui.printHtml('<h2>' + Ui.esc(meta.title) + '</h2><p>' + state.from + ' — ' + state.to + '</p>' + body.querySelector('.table-wrap').outerHTML);
        });

        if (key === 'sales') {
          const points = data.rows.map(function (row) {
            return { label: Ui.date(row.date).slice(0, 5), value: row.total };
          });
          const canvas = body.querySelector('#report-chart');
          if (canvas) Charts.line(canvas, points, { height: 200 });
        }
        if (key === 'payments') {
          const methodNames = { cash: 'نقدي', card: 'بطاقة', wallet: 'محفظة', credit: 'آجل' };
          const items = data.rows.map(function (row) {
            return { label: methodNames[row.method] || row.method, value: row.total };
          });
          const canvas = body.querySelector('#report-chart');
          if (canvas) Charts.donut(canvas, items, { height: 180 });
          body.querySelector('#report-legend').innerHTML = Charts.legend(items);
        }
      } catch (error) {
        body.innerHTML = Ui.empty(error.message);
      }
    }

    body.addEventListener('click', function (event) {
      const card = event.target.closest('[data-report]');
      if (card) showReport(card.dataset.report);
    });

    if (state.report) showReport(state.report);
    else hub();
  }
});
