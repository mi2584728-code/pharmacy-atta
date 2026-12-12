// رسوم بيانية بسيطة على canvas بدون مكتبات
const Charts = {
  colors: function () {
    const style = getComputedStyle(document.body);
    return {
      brand: style.getPropertyValue('--brand').trim() || '#0e7c66',
      line: style.getPropertyValue('--line').trim() || '#e2e8e6',
      muted: style.getPropertyValue('--muted').trim() || '#6b7c78',
      text: style.getPropertyValue('--ink').trim() || '#10241f',
      warning: '#c97a15',
      danger: '#cf4040',
      info: '#2d6fca',
      gold: '#d9a441'
    };
  },

  prepare: function (canvas, height) {
    const ratio = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || canvas.parentElement.clientWidth || 320;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    canvas.style.height = height + 'px';
    const context = canvas.getContext('2d');
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.clearRect(0, 0, width, height);
    return { ctx: context, width: width, height: height };
  },

  line: function (canvas, points, options) {
    const settings = options || {};
    const palette = Charts.colors();
    const height = settings.height || 180;
    const prepared = Charts.prepare(canvas, height);
    const ctx = prepared.ctx;
    const width = prepared.width;
    const padding = { top: 14, right: 10, bottom: 26, left: 10 };
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;
    if (!points || points.length === 0) return;
    let max = 0;
    for (const point of points) {
      if (point.value > max) max = point.value;
    }
    if (max <= 0) max = 1;

    ctx.strokeStyle = palette.line;
    ctx.lineWidth = 1;
    for (let i = 0; i <= 3; i++) {
      const y = padding.top + (plotHeight / 3) * i;
      ctx.beginPath();
      ctx.moveTo(padding.left, y);
      ctx.lineTo(width - padding.right, y);
      ctx.stroke();
    }

    const stepX = points.length > 1 ? plotWidth / (points.length - 1) : plotWidth;
    const coordinates = [];
    for (let i = 0; i < points.length; i++) {
      const x = padding.left + stepX * i;
      const y = padding.top + plotHeight - (points[i].value / max) * plotHeight;
      coordinates.push({ x: x, y: y });
    }

    const gradient = ctx.createLinearGradient(0, padding.top, 0, padding.top + plotHeight);
    gradient.addColorStop(0, 'rgba(14, 124, 102, 0.24)');
    gradient.addColorStop(1, 'rgba(14, 124, 102, 0.02)');
    ctx.beginPath();
    ctx.moveTo(coordinates[0].x, padding.top + plotHeight);
    for (const point of coordinates) {
      ctx.lineTo(point.x, point.y);
    }
    ctx.lineTo(coordinates[coordinates.length - 1].x, padding.top + plotHeight);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();

    ctx.beginPath();
    for (let i = 0; i < coordinates.length; i++) {
      if (i === 0) ctx.moveTo(coordinates[i].x, coordinates[i].y);
      else ctx.lineTo(coordinates[i].x, coordinates[i].y);
    }
    ctx.strokeStyle = palette.brand;
    ctx.lineWidth = 2.4;
    ctx.lineJoin = 'round';
    ctx.stroke();

    for (const point of coordinates) {
      ctx.beginPath();
      ctx.arc(point.x, point.y, 2.6, 0, Math.PI * 2);
      ctx.fillStyle = palette.brand;
      ctx.fill();
    }

    ctx.fillStyle = palette.muted;
    ctx.font = '11px Cairo, sans-serif';
    ctx.textAlign = 'center';
    const labelStep = Math.ceil(points.length / 7);
    for (let i = 0; i < points.length; i++) {
      if (i % labelStep !== 0 && i !== points.length - 1) continue;
      ctx.fillText(points[i].label, coordinates[i].x, height - 8);
    }
  },

  bars: function (canvas, items, options) {
    const settings = options || {};
    const palette = Charts.colors();
    const height = settings.height || 200;
    const prepared = Charts.prepare(canvas, height);
    const ctx = prepared.ctx;
    const width = prepared.width;
    const padding = { top: 14, right: 8, bottom: 40, left: 8 };
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;
    if (!items || items.length === 0) return;
    let max = 0;
    for (const item of items) {
      if (item.value > max) max = item.value;
    }
    if (max <= 0) max = 1;
    const slot = plotWidth / items.length;
    const barWidth = Math.min(38, slot * 0.62);
    ctx.font = '11px Cairo, sans-serif';
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const barHeight = (item.value / max) * plotHeight;
      const x = padding.left + slot * i + (slot - barWidth) / 2;
      const y = padding.top + plotHeight - barHeight;
      ctx.fillStyle = item.color || palette.brand;
      ctx.beginPath();
      const radius = Math.min(6, barWidth / 2);
      ctx.moveTo(x, y + barHeight);
      ctx.lineTo(x, y + radius);
      ctx.quadraticCurveTo(x, y, x + radius, y);
      ctx.lineTo(x + barWidth - radius, y);
      ctx.quadraticCurveTo(x + barWidth, y, x + barWidth, y + radius);
      ctx.lineTo(x + barWidth, y + barHeight);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = palette.muted;
      ctx.textAlign = 'center';
      const label = item.label.length > 12 ? item.label.slice(0, 11) + '…' : item.label;
      ctx.fillText(label, x + barWidth / 2, height - 22);
      if (settings.showValues) {
        ctx.fillStyle = palette.text;
        ctx.fillText(String(Math.round(item.value)), x + barWidth / 2, y - 4);
      }
    }
  },

  donut: function (canvas, items, options) {
    const settings = options || {};
    const palette = Charts.colors();
    const height = settings.height || 180;
    const prepared = Charts.prepare(canvas, height);
    const ctx = prepared.ctx;
    const width = prepared.width;
    const total = items.reduce(function (sum, item) {
      return sum + Number(item.value);
    }, 0);
    const centerX = width / 2;
    const centerY = height / 2;
    const radius = Math.min(width, height) / 2 - 8;
    const inner = radius * 0.62;
    const paletteColors = [palette.brand, palette.gold, palette.info, palette.warning, palette.danger, '#7a5af8'];
    if (total <= 0) {
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, 0, Math.PI * 2);
      ctx.strokeStyle = palette.line;
      ctx.lineWidth = radius - inner;
      ctx.stroke();
      return;
    }
    let angle = -Math.PI / 2;
    for (let i = 0; i < items.length; i++) {
      const slice = (Number(items[i].value) / total) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(centerX, centerY, radius, angle, angle + slice);
      ctx.arc(centerX, centerY, inner, angle + slice, angle, true);
      ctx.closePath();
      ctx.fillStyle = items[i].color || paletteColors[i % paletteColors.length];
      ctx.fill();
      angle = angle + slice;
    }
    ctx.fillStyle = palette.text;
    ctx.font = '600 15px Cairo, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(Ui.number(Math.round(total)), centerX, centerY + 5);
  },

  legend: function (items) {
    const palette = Charts.colors();
    const paletteColors = [palette.brand, palette.gold, palette.info, palette.warning, palette.danger, '#7a5af8'];
    let html = '<div style="display:grid;gap:6px;font-size:13px">';
    for (let i = 0; i < items.length; i++) {
      const color = items[i].color || paletteColors[i % paletteColors.length];
      html =
        html +
        '<div style="display:flex;align-items:center;gap:8px"><span style="width:10px;height:10px;border-radius:3px;background:' +
        color +
        '"></span><span style="flex:1">' +
        Ui.esc(items[i].label) +
        '</span><strong>' +
        Ui.money(items[i].value) +
        '</strong></div>';
    }
    html = html + '</div>';
    return html;
  }
};

window.Charts = Charts;
