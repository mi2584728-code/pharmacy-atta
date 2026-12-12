// مسارات التقارير ولوحة التحكم
const express = require('express');
const { today, addDays, round2, toInt, text } = require('../util');
const { requirePerm } = require('../auth');
const { toCsv, sendCsv } = require('../csv');

function periodRange(query) {
  const from = text(query.from) || today().slice(0, 8) + '01';
  const to = text(query.to) || today();
  return { from: from, to: to };
}

function money(db, from, to) {
  const salesRow = db
    .prepare(
      "SELECT COALESCE(SUM(total), 0) AS revenue, COALESCE(SUM(discount), 0) AS discount, COALESCE(SUM(tax), 0) AS tax, COUNT(*) AS invoices FROM sales WHERE status = 'completed' AND created_at >= ? AND created_at <= ?"
    )
    .get(from + ' 00:00:00', to + ' 23:59:59');
  const costRow = db
    .prepare(
      "SELECT COALESCE(SUM(si.quantity * si.unit_cost), 0) AS cost FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE s.status = 'completed' AND s.created_at >= ? AND s.created_at <= ?"
    )
    .get(from + ' 00:00:00', to + ' 23:59:59');
  const returnRow = db
    .prepare('SELECT COALESCE(SUM(total), 0) AS total, COUNT(*) AS count FROM returns WHERE created_at >= ? AND created_at <= ?')
    .get(from + ' 00:00:00', to + ' 23:59:59');
  const returnCostRow = db
    .prepare(
      'SELECT COALESCE(SUM(ri.quantity * si.unit_cost), 0) AS cost FROM return_items ri JOIN sale_items si ON si.id = ri.sale_item_id JOIN returns r ON r.id = ri.return_id WHERE r.created_at >= ? AND r.created_at <= ?'
    )
    .get(from + ' 00:00:00', to + ' 23:59:59');
  const revenue = round2(Number(salesRow.revenue) - Number(salesRow.tax));
  const netRevenue = round2(revenue - Number(returnRow.total));
  const netCost = round2(Number(costRow.cost) - Number(returnCostRow.cost));
  const invoices = Number(salesRow.invoices);
  return {
    from: from,
    to: to,
    revenue: round2(Number(salesRow.revenue)),
    discount: round2(Number(salesRow.discount)),
    tax: round2(Number(salesRow.tax)),
    returns_total: round2(Number(returnRow.total)),
    returns_count: Number(returnRow.count),
    net_revenue: netRevenue,
    cost: netCost,
    profit: round2(netRevenue - netCost),
    invoices: invoices,
    average_invoice: invoices > 0 ? round2(Number(salesRow.revenue) / invoices) : 0
  };
}

function monthStart() {
  return today().slice(0, 8) + '01';
}

module.exports = function reportRoutes(db) {
  const router = express.Router();

  router.get('/api/reports/dashboard', requirePerm(db, 'reports.read'), function (req, res) {
    const day = today();
    const todayTotals = money(db, day, day);
    const monthTotals = money(db, monthStart(), day);
    const previousMonthStart = (function () {
      const parts = monthStart().split('-');
      let year = Number(parts[0]);
      let month = Number(parts[1]) - 1;
      if (month === 0) {
        month = 12;
        year = year - 1;
      }
      return year + '-' + String(month).padStart(2, '0') + '-01';
    })();
    const previousMonthEnd = addDays(monthStart(), -1);
    const previousTotals = money(db, previousMonthStart, previousMonthEnd);

    const counts = {
      products: Number(db.prepare('SELECT COUNT(*) AS c FROM products WHERE active = 1').get().c),
      low_stock: Number(
        db
          .prepare(
            'SELECT COUNT(*) AS c FROM products p WHERE p.active = 1 AND COALESCE((SELECT SUM(quantity) FROM product_batches b WHERE b.product_id = p.id), 0) <= p.min_stock'
          )
          .get().c
      ),
      out_of_stock: Number(
        db
          .prepare(
            'SELECT COUNT(*) AS c FROM products p WHERE p.active = 1 AND COALESCE((SELECT SUM(quantity) FROM product_batches b WHERE b.product_id = p.id), 0) = 0'
          )
          .get().c
      ),
      expiring: Number(
        db
          .prepare("SELECT COUNT(*) AS c FROM product_batches b WHERE b.quantity > 0 AND b.expiry_date >= date('now', 'localtime') AND b.expiry_date <= date('now', 'localtime', '+90 day')")
          .get().c
      ),
      expired: Number(db.prepare("SELECT COUNT(*) AS c FROM product_batches b WHERE b.quantity > 0 AND b.expiry_date < date('now', 'localtime')").get().c),
      customers: Number(db.prepare('SELECT COUNT(*) AS c FROM customers WHERE active = 1').get().c),
      new_customers_month: Number(db.prepare('SELECT COUNT(*) AS c FROM customers WHERE created_at >= ?').get(monthStart()).c)
    };
    const supplierDue = db
      .prepare("SELECT COALESCE(SUM(total - paid), 0) AS due FROM purchases WHERE status = 'received'")
      .get();
    const supplierPaid = db.prepare('SELECT COALESCE(SUM(amount), 0) AS paid FROM supplier_payments').get();
    counts.suppliers_due = round2(Number(supplierDue.due) - Number(supplierPaid.paid));
    const customerDue = db.prepare('SELECT COALESCE(SUM(balance), 0) AS due FROM customers WHERE balance > 0').get();
    counts.customers_due = round2(Number(customerDue.due));

    const series = [];
    for (let i = 13; i >= 0; i--) {
      const date = addDays(day, -i);
      const row = db
        .prepare("SELECT COALESCE(SUM(total), 0) AS total, COUNT(*) AS invoices FROM sales WHERE status = 'completed' AND created_at >= ? AND created_at <= ?")
        .get(date + ' 00:00:00', date + ' 23:59:59');
      series.push({ date: date, total: round2(Number(row.total)), invoices: Number(row.invoices) });
    }

    const paymentSplit = db
      .prepare(
        "SELECT payment_method AS method, COUNT(*) AS count, COALESCE(SUM(total), 0) AS total FROM sales WHERE status = 'completed' AND created_at >= ? GROUP BY payment_method"
      )
      .all(monthStart() + ' 00:00:00')
      .map(function (row) {
        return { method: row.method, count: Number(row.count), total: round2(Number(row.total)) };
      });

    const topProducts = db
      .prepare(
        'SELECT si.product_name AS name, SUM(si.quantity) AS quantity, SUM(si.line_total) AS total, SUM(si.quantity * si.unit_cost) AS cost ' +
          'FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE s.status = ? AND s.created_at >= ? GROUP BY si.product_id ORDER BY quantity DESC LIMIT 5'
      )
      .all('completed', monthStart() + ' 00:00:00')
      .map(function (row) {
        return { name: row.name, quantity: Number(row.quantity), total: round2(Number(row.total)), profit: round2(Number(row.total) - Number(row.cost)) };
      });

    const recentSales = db
      .prepare(
        'SELECT s.id, s.invoice_no, s.total, s.payment_method, s.created_at, c.name AS customer_name FROM sales s LEFT JOIN customers c ON c.id = s.customer_id WHERE s.status = ? ORDER BY s.id DESC LIMIT 8'
      )
      .all('completed');

    res.json({
      today: todayTotals,
      month: monthTotals,
      previous_month: previousTotals,
      counts: counts,
      series: series,
      payment_split: paymentSplit,
      top_products: topProducts,
      recent_sales: recentSales
    });
  });

  router.get('/api/reports/sales', requirePerm(db, 'reports.read'), function (req, res) {
    const range = periodRange(req.query);
    const rows = db
      .prepare(
        "SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS invoices, COALESCE(SUM(total), 0) AS total, COALESCE(SUM(discount), 0) AS discount FROM sales WHERE status = 'completed' AND created_at >= ? AND created_at <= ? GROUP BY date ORDER BY date"
      )
      .all(range.from + ' 00:00:00', range.to + ' 23:59:59')
      .map(function (row) {
        return { date: row.date, invoices: Number(row.invoices), total: round2(Number(row.total)), discount: round2(Number(row.discount)) };
      });
    res.json({ from: range.from, to: range.to, rows: rows, summary: money(db, range.from, range.to) });
  });

  router.get('/api/reports/profit', requirePerm(db, 'reports.read'), function (req, res) {
    const range = periodRange(req.query);
    const rows = db
      .prepare(
        'SELECT si.product_id, si.product_name AS name, SUM(si.quantity) AS quantity, SUM(si.line_total) AS revenue, SUM(si.quantity * si.unit_cost) AS cost ' +
          "FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE s.status = 'completed' AND s.created_at >= ? AND s.created_at <= ? GROUP BY si.product_id ORDER BY (SUM(si.line_total) - SUM(si.quantity * si.unit_cost)) DESC LIMIT 100"
      )
      .all(range.from + ' 00:00:00', range.to + ' 23:59:59')
      .map(function (row) {
        return {
          product_id: row.product_id,
          name: row.name,
          quantity: Number(row.quantity),
          revenue: round2(Number(row.revenue)),
          cost: round2(Number(row.cost)),
          profit: round2(Number(row.revenue) - Number(row.cost))
        };
      });
    res.json({ from: range.from, to: range.to, rows: rows, summary: money(db, range.from, range.to) });
  });

  router.get('/api/reports/top-products', requirePerm(db, 'reports.read'), function (req, res) {
    const range = periodRange(req.query);
    const limit = Math.min(50, toInt(req.query.limit, 10));
    const rows = db
      .prepare(
        'SELECT si.product_name AS name, SUM(si.quantity) AS quantity, SUM(si.line_total) AS revenue, SUM(si.quantity * si.unit_cost) AS cost ' +
          "FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE s.status = 'completed' AND s.created_at >= ? AND s.created_at <= ? GROUP BY si.product_id ORDER BY quantity DESC LIMIT ?"
      )
      .all(range.from + ' 00:00:00', range.to + ' 23:59:59', limit)
      .map(function (row) {
        return { name: row.name, quantity: Number(row.quantity), revenue: round2(Number(row.revenue)), profit: round2(Number(row.revenue) - Number(row.cost)) };
      });
    res.json({ rows: rows });
  });

  router.get('/api/reports/expiry', requirePerm(db, 'reports.read'), function (req, res) {
    const days = toInt(req.query.days, 90);
    const rows = db
      .prepare(
        'SELECT b.id, p.name AS product_name, b.batch_no, b.expiry_date, b.quantity, b.cost, p.price, ' +
          "CAST(julianday(b.expiry_date) - julianday(date('now', 'localtime')) AS INTEGER) AS days_left " +
          'FROM product_batches b JOIN products p ON p.id = b.product_id WHERE b.quantity > 0 AND b.expiry_date <= ? ORDER BY b.expiry_date ASC'
      )
      .all(addDays(today(), days))
      .map(function (row) {
        return {
          id: row.id,
          product_name: row.product_name,
          batch_no: row.batch_no,
          expiry_date: row.expiry_date,
          quantity: Number(row.quantity),
          days_left: Number(row.days_left),
          cost_value: round2(Number(row.quantity) * Number(row.cost)),
          retail_value: round2(Number(row.quantity) * Number(row.price))
        };
      });
    const expired = rows.filter(function (row) {
      return row.days_left < 0;
    });
    res.json({
      days: days,
      rows: rows,
      total_cost: round2(rows.reduce(function (sum, row) {
        return sum + row.cost_value;
      }, 0)),
      expired_cost: round2(expired.reduce(function (sum, row) {
        return sum + row.cost_value;
      }, 0))
    });
  });

  router.get('/api/reports/low-stock', requirePerm(db, 'reports.read'), function (req, res) {
    const rows = db
      .prepare(
        'SELECT p.id, p.name, p.min_stock, p.unit, p.price, COALESCE(c.name, ?) AS category, ' +
          'COALESCE((SELECT SUM(b.quantity) FROM product_batches b WHERE b.product_id = p.id), 0) AS stock, ' +
          "(SELECT MIN(b.expiry_date) FROM product_batches b WHERE b.product_id = p.id AND b.quantity > 0) AS nearest_expiry " +
          'FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.active = 1 ORDER BY stock ASC'
      )
      .all('بدون تصنيف')
      .filter(function (row) {
        return Number(row.stock) <= Number(row.min_stock);
      });
    res.json({ rows: rows, count: rows.length });
  });

  router.get('/api/reports/stock-valuation', requirePerm(db, 'reports.read'), function (req, res) {
    const byCategory = db
      .prepare(
        'SELECT COALESCE(c.name, ?) AS category, SUM(b.quantity) AS units, SUM(b.quantity * b.cost) AS cost_value, SUM(b.quantity * p.price) AS retail_value, COUNT(DISTINCT p.id) AS products ' +
          'FROM product_batches b JOIN products p ON p.id = b.product_id LEFT JOIN categories c ON c.id = p.category_id WHERE b.quantity > 0 GROUP BY c.id ORDER BY cost_value DESC'
      )
      .all('بدون تصنيف')
      .map(function (row) {
        return {
          category: row.category,
          units: Number(row.units),
          products: Number(row.products),
          cost_value: round2(Number(row.cost_value)),
          retail_value: round2(Number(row.retail_value)),
          profit: round2(Number(row.retail_value) - Number(row.cost_value))
        };
      });
    const totals = byCategory.reduce(
      function (acc, row) {
        acc.units = acc.units + row.units;
        acc.cost_value = round2(acc.cost_value + row.cost_value);
        acc.retail_value = round2(acc.retail_value + row.retail_value);
        acc.profit = round2(acc.profit + row.profit);
        return acc;
      },
      { units: 0, cost_value: 0, retail_value: 0, profit: 0 }
    );
    res.json({ rows: byCategory, totals: totals });
  });

  router.get('/api/reports/purchases', requirePerm(db, 'reports.read'), function (req, res) {
    const range = periodRange(req.query);
    const bySupplier = db
      .prepare(
        "SELECT s.name AS supplier, COUNT(*) AS orders, COALESCE(SUM(pu.total), 0) AS total, COALESCE(SUM(pu.paid), 0) AS paid FROM purchases pu JOIN suppliers s ON s.id = pu.supplier_id WHERE pu.status = 'received' AND pu.created_at >= ? AND pu.created_at <= ? GROUP BY pu.supplier_id ORDER BY total DESC"
      )
      .all(range.from + ' 00:00:00', range.to + ' 23:59:59')
      .map(function (row) {
        return { supplier: row.supplier, orders: Number(row.orders), total: round2(Number(row.total)), paid: round2(Number(row.paid)), due: round2(Number(row.total) - Number(row.paid)) };
      });
    const byDay = db
      .prepare(
        "SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS orders, COALESCE(SUM(total), 0) AS total FROM purchases WHERE status = 'received' AND created_at >= ? AND created_at <= ? GROUP BY date ORDER BY date"
      )
      .all(range.from + ' 00:00:00', range.to + ' 23:59:59')
      .map(function (row) {
        return { date: row.date, orders: Number(row.orders), total: round2(Number(row.total)) };
      });
    const totals = bySupplier.reduce(
      function (acc, row) {
        acc.total = round2(acc.total + row.total);
        acc.paid = round2(acc.paid + row.paid);
        acc.due = round2(acc.due + row.due);
        acc.orders = acc.orders + row.orders;
        return acc;
      },
      { total: 0, paid: 0, due: 0, orders: 0 }
    );
    res.json({ from: range.from, to: range.to, by_supplier: bySupplier, by_day: byDay, totals: totals });
  });

  router.get('/api/reports/returns', requirePerm(db, 'reports.read'), function (req, res) {
    const range = periodRange(req.query);
    const rows = db
      .prepare(
        'SELECT r.id, r.return_no, r.total, r.reason, r.refund_method, r.created_at, s.invoice_no, c.name AS customer_name FROM returns r JOIN sales s ON s.id = r.sale_id LEFT JOIN customers c ON c.id = r.customer_id WHERE r.created_at >= ? AND r.created_at <= ? ORDER BY r.id DESC'
      )
      .all(range.from + ' 00:00:00', range.to + ' 23:59:59')
      .map(function (row) {
        return { id: row.id, return_no: row.return_no, invoice_no: row.invoice_no, customer_name: row.customer_name, total: round2(Number(row.total)), reason: row.reason, refund_method: row.refund_method, created_at: row.created_at };
      });
    const total = rows.reduce(function (sum, row) {
      return sum + row.total;
    }, 0);
    res.json({ from: range.from, to: range.to, rows: rows, total: round2(total) });
  });

  router.get('/api/reports/shifts', requirePerm(db, 'reports.read'), function (req, res) {
    const rows = db
      .prepare('SELECT * FROM shifts WHERE opened_at >= ? ORDER BY id DESC')
      .all(addDays(today(), -60) + ' 00:00:00');
    res.json({ rows: rows });
  });

  router.get('/api/reports/tax', requirePerm(db, 'reports.read'), function (req, res) {
    const range = periodRange(req.query);
    const rows = db
      .prepare(
        "SELECT substr(created_at, 1, 10) AS date, COUNT(*) AS invoices, COALESCE(SUM(total - tax), 0) AS net, COALESCE(SUM(tax), 0) AS tax, COALESCE(SUM(total), 0) AS gross FROM sales WHERE status = 'completed' AND created_at >= ? AND created_at <= ? GROUP BY date ORDER BY date"
      )
      .all(range.from + ' 00:00:00', range.to + ' 23:59:59')
      .map(function (row) {
        return { date: row.date, invoices: Number(row.invoices), net: round2(Number(row.net)), tax: round2(Number(row.tax)), gross: round2(Number(row.gross)) };
      });
    const totals = rows.reduce(
      function (acc, row) {
        acc.net = round2(acc.net + row.net);
        acc.tax = round2(acc.tax + row.tax);
        acc.gross = round2(acc.gross + row.gross);
        return acc;
      },
      { net: 0, tax: 0, gross: 0 }
    );
    res.json({ from: range.from, to: range.to, rows: rows, totals: totals });
  });

  router.get('/api/reports/dead-stock', requirePerm(db, 'reports.read'), function (req, res) {
    const days = toInt(req.query.days, 60);
    const since = addDays(today(), -days);
    const rows = db
      .prepare(
        'SELECT p.id, p.name, COALESCE((SELECT SUM(b.quantity) FROM product_batches b WHERE b.product_id = p.id), 0) AS stock, p.price, p.cost, ' +
          '(SELECT MAX(s.created_at) FROM sale_items si JOIN sales s ON s.id = si.sale_id WHERE si.product_id = p.id) AS last_sale ' +
          'FROM products p WHERE p.active = 1'
      )
      .all()
      .filter(function (row) {
        return Number(row.stock) > 0 && (!row.last_sale || row.last_sale < since);
      })
      .map(function (row) {
        return { id: row.id, name: row.name, stock: Number(row.stock), price: round2(Number(row.price)), value: round2(Number(row.stock) * Number(row.cost)), last_sale: row.last_sale };
      });
    res.json({ days: days, rows: rows, count: rows.length });
  });

  router.get('/api/reports/expenses', requirePerm(db, 'reports.read'), function (req, res) {
    const range = periodRange(req.query);
    const rows = db
      .prepare('SELECT * FROM expenses WHERE created_at >= ? AND created_at <= ? ORDER BY created_at DESC')
      .all(range.from + ' 00:00:00', range.to + ' 23:59:59');
    const byCategory = db
      .prepare('SELECT COALESCE(category, ?) AS category, COALESCE(SUM(amount), 0) AS total FROM expenses WHERE created_at >= ? AND created_at <= ? GROUP BY category ORDER BY total DESC')
      .all('أخرى', range.from + ' 00:00:00', range.to + ' 23:59:59')
      .map(function (row) {
        return { category: row.category, total: round2(Number(row.total)) };
      });
    const total = rows.reduce(function (sum, row) {
      return sum + Number(row.amount);
    }, 0);
    res.json({ from: range.from, to: range.to, rows: rows, by_category: byCategory, total: round2(total) });
  });

  router.get('/api/reports/payments', requirePerm(db, 'reports.read'), function (req, res) {
    const range = periodRange(req.query);
    const rows = db
      .prepare(
        "SELECT payment_method AS method, COUNT(*) AS count, COALESCE(SUM(total), 0) AS total FROM sales WHERE status = 'completed' AND created_at >= ? AND created_at <= ? GROUP BY payment_method"
      )
      .all(range.from + ' 00:00:00', range.to + ' 23:59:59')
      .map(function (row) {
        return { method: row.method, count: Number(row.count), total: round2(Number(row.total)) };
      });
    res.json({ from: range.from, to: range.to, rows: rows });
  });

  router.get('/api/reports/csv', requirePerm(db, 'reports.read'), function (req, res) {
    const type = text(req.query.type) || 'sales';
    const range = periodRange(req.query);
    if (type === 'sales') {
      const rows = db
        .prepare(
          'SELECT s.invoice_no, s.created_at, COALESCE(c.name, ?) AS customer, s.payment_method, s.subtotal, s.discount, s.tax, s.total, s.status, s.user_name FROM sales s LEFT JOIN customers c ON c.id = s.customer_id WHERE s.created_at >= ? AND s.created_at <= ? ORDER BY s.id'
        )
        .all('نقدي', range.from + ' 00:00:00', range.to + ' 23:59:59');
      sendCsv(res, 'sales.csv', toCsv(rows, [
        { key: 'invoice_no', title: 'الفاتورة' },
        { key: 'created_at', title: 'التاريخ' },
        { key: 'customer', title: 'العميل' },
        { key: 'payment_method', title: 'طريقة الدفع' },
        { key: 'subtotal', title: 'الإجمالي' },
        { key: 'discount', title: 'الخصم' },
        { key: 'tax', title: 'الضريبة' },
        { key: 'total', title: 'الصافي' },
        { key: 'status', title: 'الحالة' },
        { key: 'user_name', title: 'الكاشير' }
      ]));
      return;
    }
    if (type === 'expiry') {
      const rows = db
        .prepare('SELECT p.name AS product, b.batch_no, b.expiry_date, b.quantity, b.cost FROM product_batches b JOIN products p ON p.id = b.product_id WHERE b.quantity > 0 ORDER BY b.expiry_date')
        .all();
      sendCsv(res, 'expiry.csv', toCsv(rows, [
        { key: 'product', title: 'الصنف' },
        { key: 'batch_no', title: 'التشغيلة' },
        { key: 'expiry_date', title: 'الانتهاء' },
        { key: 'quantity', title: 'الكمية' },
        { key: 'cost', title: 'التكلفة' }
      ]));
      return;
    }
    if (type === 'inventory') {
      const rows = db
        .prepare(
          'SELECT p.name AS product, p.barcode, COALESCE(c.name, ?) AS category, p.unit, COALESCE((SELECT SUM(b.quantity) FROM product_batches b WHERE b.product_id = p.id), 0) AS stock, p.min_stock, p.cost, p.price FROM products p LEFT JOIN categories c ON c.id = p.category_id WHERE p.active = 1 ORDER BY p.name'
        )
        .all('بدون تصنيف');
      sendCsv(res, 'inventory.csv', toCsv(rows, [
        { key: 'product', title: 'الصنف' },
        { key: 'barcode', title: 'الباركود' },
        { key: 'category', title: 'التصنيف' },
        { key: 'unit', title: 'الوحدة' },
        { key: 'stock', title: 'الرصيد' },
        { key: 'min_stock', title: 'الحد الأدنى' },
        { key: 'cost', title: 'التكلفة' },
        { key: 'price', title: 'السعر' }
      ]));
      return;
    }
    const rows = db.prepare('SELECT * FROM stock_movements WHERE created_at >= ? AND created_at <= ? ORDER BY id DESC').all(range.from + ' 00:00:00', range.to + ' 23:59:59');
    sendCsv(res, 'movements.csv', toCsv(rows, [
      { key: 'created_at', title: 'التاريخ' },
      { key: 'type', title: 'النوع' },
      { key: 'product_id', title: 'الصنف' },
      { key: 'quantity', title: 'الكمية' },
      { key: 'balance_after', title: 'الرصيد' },
      { key: 'reason', title: 'السبب' },
      { key: 'user_name', title: 'المستخدم' }
    ]));
  });

  return router;
};
