// تحويل صفوف إلى ملف CSV يفتح في إكسل بالعربي
function escapeCell(value) {
  if (value === null || value === undefined) return '';
  let text = String(value);
  text = text.replace(/"/g, '""');
  return '"' + text + '"';
}

function toCsv(rows, columns) {
  const header = columns.map(function (column) {
    return escapeCell(column.title);
  });
  const lines = [header.join(',')];
  for (const row of rows) {
    const cells = columns.map(function (column) {
      return escapeCell(row[column.key]);
    });
    lines.push(cells.join(','));
  }
  return '\ufeff' + lines.join('\r\n');
}

function sendCsv(res, filename, content) {
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="' + filename + '"');
  res.send(content);
}

module.exports = { toCsv, sendCsv };
