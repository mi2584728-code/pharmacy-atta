// لوحة التحكم
App.register('dashboard', {
  render: async function (container) {
    const data = await Api.get('/api/reports/dashboard');
    const todayTotals = data.today;
    const monthTotals = data.month;
    const previous = data.previous_month;
    const growth = previous.revenue > 0 ? Math.round(((monthTotals.revenue - previous.revenue) / previous.revenue) * 100) : 0;
    const counts = data.counts;

    container.innerHTML =
      Ui.pageHeader('لوحة التحكم', 'ملخص أداء الصيدلية — ' + Ui.date(Ui.today()), '<button class="primary-btn" data-nav="pos">' + Icons.svg('cart', 18) + ' فاتورة جديدة</button>') +
      '<div class="stat-grid">' +
      '<div class="stat-card accent"><span class="label">' + Icons.svg('money', 15) + ' مبيعات اليوم</span><span class="value">' + Ui.money(todayTotals.revenue) + '</span><span class="hint">' + Ui.number(todayTotals.invoices) + ' فاتورة — متوسط ' + Ui.money(todayTotals.average_invoice) + '</span></div>' +
      '<div class="stat-card"><span class="label">' + Icons.svg('chart', 15) + ' مبيعات الشهر</span><span class="value">' + Ui.money(monthTotals.revenue) + '</span><span class="hint">' + (growth >= 0 ? '▲' : '▼') + ' ' + Math.abs(growth) + '% عن الشهر السابق</span></div>' +
      '<div class="stat-card"><span class="label">' + Icons.svg('money', 15) + ' ربح الشهر</span><span class="value">' + Ui.money(monthTotals.profit) + '</span><span class="hint">بعد خصم التكلفة والمرتجعات</span></div>' +
      '<div class="stat-card"><span class="label">' + Icons.svg('bell', 15) + ' تنبيهات تحتاج إجراء</span><span class="value">' + Ui.number(App.state.alerts) + '</span><span class="hint">' + Ui.number(counts.low_stock) + ' نقص مخزون — ' + Ui.number(counts.expiring) + ' قارب الانتهاء</span></div>' +
      '</div>' +

      '<div class="grid-2">' +
      '<div class="card"><div class="card-head"><h3>مبيعات آخر ١٤ يومًا</h3><span class="spacer"></span><span class="badge ok">' + Ui.money(data.series.reduce(function (sum, row) { return sum + row.total; }, 0)) + '</span></div><canvas id="sales-chart" style="width:100%;display:block"></canvas></div>' +
      '<div class="card"><div class="card-head"><h3>طرق الدفع هذا الشهر</h3></div><div class="grid-2" style="align-items:center"><canvas id="payment-chart" style="width:100%;display:block"></canvas><div id="payment-legend"></div></div></div>' +
      '</div>' +

      '<div class="grid-2" style="margin-top:12px">' +
      '<div class="card"><div class="card-head"><h3>الأكثر مبيعًا هذا الشهر</h3></div><div class="mini-list" id="top-products"></div></div>' +
      '<div class="card"><div class="card-head"><h3>آخر الفواتير</h3><span class="spacer"></span><button class="ghost-btn small-btn" data-nav="sales">الكل</button></div><div class="mini-list" id="recent-sales"></div></div>' +
      '</div>' +

      '<div class="stat-grid" style="margin-top:12px">' +
      '<div class="stat-card"><span class="label">نواقص المخزون</span><span class="value">' + Ui.number(counts.low_stock) + '</span><span class="hint"><button class="ghost-btn small-btn" data-nav="products">مراجعة</button></span></div>' +
      '<div class="stat-card"><span class="label">قاربت على الانتهاء</span><span class="value">' + Ui.number(counts.expiring) + '</span><span class="hint"><button class="ghost-btn small-btn" data-nav="batches">مراجعة</button></span></div>' +
      '<div class="stat-card"><span class="label">مستحقات الموردين</span><span class="value">' + Ui.money(counts.suppliers_due) + '</span><span class="hint"><button class="ghost-btn small-btn" data-nav="suppliers">كشوف الحساب</button></span></div>' +
      '<div class="stat-card"><span class="label">أرصدة آجلة للعملاء</span><span class="value">' + Ui.money(counts.customers_due) + '</span><span class="hint"><button class="ghost-btn small-btn" data-nav="customers">متابعة</button></span></div>' +
      '</div>';

    const points = data.series.map(function (row) {
      return { label: Ui.date(row.date).slice(0, 5), value: row.total };
    });
    Charts.line(document.getElementById('sales-chart'), points, { height: 190 });

    const methodNames = { cash: 'نقدي', card: 'بطاقة', wallet: 'محفظة', credit: 'آجل' };
    const paymentItems = data.payment_split.map(function (row) {
      return { label: methodNames[row.method] || row.method, value: row.total };
    });
    Charts.donut(document.getElementById('payment-chart'), paymentItems, { height: 160 });
    document.getElementById('payment-legend').innerHTML = paymentItems.length > 0 ? Charts.legend(paymentItems) : '<span class="muted small">لا توجد مبيعات هذا الشهر</span>';

    const topBox = document.getElementById('top-products');
    if (data.top_products.length === 0) {
      topBox.innerHTML = Ui.empty('لا توجد مبيعات هذا الشهر');
    } else {
      topBox.innerHTML = data.top_products
        .map(function (item) {
          return (
            '<div class="mini-row"><span class="grow">' +
            Ui.esc(item.name) +
            '</span><span class="badge info">' +
            Ui.number(item.quantity) +
            ' وحدة</span><strong>' +
            Ui.money(item.total) +
            '</strong></div>'
          );
        })
        .join('');
    }

    const recentBox = document.getElementById('recent-sales');
    if (data.recent_sales.length === 0) {
      recentBox.innerHTML = Ui.empty('لا توجد فواتير بعد');
    } else {
      recentBox.innerHTML = data.recent_sales
        .map(function (sale) {
          return (
            '<div class="mini-row"><span class="grow">' +
            Ui.esc(sale.invoice_no) +
            ' — ' +
            Ui.esc(sale.customer_name || 'عميل نقدي') +
            '</span><span class="muted small">' +
            Ui.date(sale.created_at, true) +
            '</span><strong>' +
            Ui.money(sale.total) +
            '</strong></div>'
          );
        })
        .join('');
    }
  }
});
