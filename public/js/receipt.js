// قوالب الإيصالات الحرارية ٨٠ مم
const Receipt = {
  html: function (sale, items, settings, title) {
    const pharmacy = (settings && settings.pharmacy_name) || 'صيدلية عطا';
    const phone = (settings && settings.pharmacy_phone) || '';
    const address = (settings && settings.pharmacy_address) || '';
    const footer = (settings && settings.receipt_footer) || 'شكرًا لتعاملكم معنا';
    let rows = '';
    for (const item of items) {
      rows =
        rows +
        '<tr><td style="text-align:start">' +
        Ui.esc(item.product_name) +
        '</td><td style="text-align:center">' +
        Ui.number(item.quantity) +
        '</td><td style="text-align:center">' +
        Number(item.unit_price).toFixed(2) +
        '</td><td style="text-align:end">' +
        Number(item.line_total).toFixed(2) +
        '</td></tr>';
    }
    const width = (settings && settings.printer_width) === '58' ? ' receipt-58' : '';
    const total = Number(sale.total);
    const paid = Number(sale.paid);
    const change = Number(sale.change_due || 0);
    return (
      '<div class="receipt' + width + '" dir="rtl">' +
      '<h4>' +
      Ui.esc(pharmacy) +
      '</h4>' +
      (phone ? '<div class="center">' + Ui.esc(phone) + '</div>' : '') +
      (address ? '<div class="center" style="font-size:10px">' + Ui.esc(address) + '</div>' : '') +
      '<div class="dash"></div>' +
      '<div class="totals-line"><span>' +
      Ui.esc(title || 'فاتورة بيع') +
      ': ' +
      Ui.esc(sale.invoice_no || sale.return_no || '') +
      '</span><span>' +
      Ui.date(sale.created_at, true) +
      '</span></div>' +
      '<div class="totals-line"><span>الكاشير: ' +
      Ui.esc(sale.user_name || '') +
      '</span><span>' +
      Ui.esc(sale.customer_name || 'عميل نقدي') +
      '</span></div>' +
      '<div class="dash"></div>' +
      '<table><thead><tr><th style="text-align:start">الصنف</th><th>كمية</th><th>سعر</th><th style="text-align:end">إجمالي</th></tr></thead><tbody>' +
      rows +
      '</tbody></table>' +
      '<div class="dash"></div>' +
      '<div class="totals-line"><span>المجموع</span><span>' +
      Number(sale.subtotal).toFixed(2) +
      '</span></div>' +
      (Number(sale.discount) > 0
        ? '<div class="totals-line"><span>الخصم</span><span>-' + Number(sale.discount).toFixed(2) + '</span></div>'
        : '') +
      (Number(sale.tax) > 0 ? '<div class="totals-line"><span>الضريبة</span><span>' + Number(sale.tax).toFixed(2) + '</span></div>' : '') +
      '<div class="totals-line grand"><span>الإجمالي</span><span>' +
      total.toFixed(2) +
      '</span></div>' +
      '<div class="totals-line"><span>المدفوع</span><span>' +
      paid.toFixed(2) +
      '</span></div>' +
      (change > 0 ? '<div class="totals-line"><span>الباقي</span><span>' + change.toFixed(2) + '</span></div>' : '') +
      '<div class="dash"></div>' +
      '<div class="center" style="font-size:10px">' +
      Ui.esc(footer) +
      '</div>' +
      '<div class="center" style="font-size:10px;margin-top:4px">' +
      Ui.esc(pharmacy) +
      ' — نظام إدارة الصيدلية</div>' +
      '</div>'
    );
  }
};

window.Receipt = Receipt;
