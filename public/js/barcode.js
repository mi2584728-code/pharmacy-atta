// توليد باركود EAN-13 كصورة SVG داخل المتصفح
const Barcode = {
  L: ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011'],
  G: ['0100111', '0110011', '0011011', '0100001', '0011101', '0111001', '0000101', '0010001', '0001001', '0010111'],
  R: ['1110010', '1100110', '1101100', '1000010', '1011100', '1001110', '1010000', '1000100', '1001000', '1110100'],
  PARITY: ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'],

  validate: function (code) {
    if (!/^\d{13}$/.test(code)) return false;
    let sum = 0;
    for (let i = 0; i < 12; i++) {
      const digit = Number(code[i]);
      sum = sum + (i % 2 === 0 ? digit : digit * 3);
    }
    const check = (10 - (sum % 10)) % 10;
    return check === Number(code[12]);
  },

  pattern: function (code) {
    if (!/^\d{13}$/.test(code)) return '';
    const first = Number(code[0]);
    const parity = Barcode.PARITY[first];
    let bits = '101';
    for (let i = 1; i <= 6; i++) {
      const digit = Number(code[i]);
      bits = bits + (parity[i - 1] === 'L' ? Barcode.L[digit] : Barcode.G[digit]);
    }
    bits = bits + '01010';
    for (let i = 7; i <= 12; i++) {
      bits = bits + Barcode.R[Number(code[i])];
    }
    bits = bits + '101';
    return bits;
  },

  svg: function (code, options) {
    const settings = options || {};
    const moduleWidth = settings.moduleWidth || 2;
    const barHeight = settings.height || 52;
    const showText = settings.showText !== false;
    const bits = Barcode.pattern(code);
    if (bits === '') return '';
    const totalWidth = bits.length * moduleWidth;
    const textHeight = showText ? 14 : 0;
    const height = barHeight + textHeight;
    let rects = '';
    for (let i = 0; i < bits.length; i++) {
      if (bits[i] !== '1') continue;
      rects = rects + '<rect x="' + i * moduleWidth + '" y="0" width="' + moduleWidth + '" height="' + barHeight + '" fill="#111111"/>';
    }
    const text = showText
      ? '<text x="' + totalWidth / 2 + '" y="' + (barHeight + 12) + '" text-anchor="middle" font-family="monospace" font-size="11" fill="#111111">' + code + '</text>'
      : '';
    return (
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' +
      totalWidth +
      ' ' +
      height +
      '" width="' +
      settings.width +
      '" height="' +
      (settings.width ? (height / totalWidth) * settings.width : height) +
      '" role="img" aria-label="' +
      code +
      '">' +
      rects +
      text +
      '</svg>'
    );
  }
};

window.Barcode = Barcode;
