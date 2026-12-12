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

// Code128-B لعرض الأكواد النصية والرقمية معًا
const CODE128_PATTERNS = [
  '11011001100','11001101100','11001100110','10010011000','10010001100','10001001100','10011001000','10011000100','10001100100','11001001000',
  '11001000100','11000100100','10110011100','10011011100','10011001110','10111001100','10011101100','10011100110','11001110010','11001011100',
  '11001001110','11011100100','11001110100','11101101110','11101001100','11100101100','11100100110','11101100100','11100110100','11100110010',
  '11011011000','11011000110','11000110110','10100011000','10001011000','10001000110','10110001000','10001101000','10001100010','11010001000',
  '11000101000','11000100010','10110111000','10110001110','10001101110','10111011000','10111000110','10001110110','11101110110','11010001110',
  '11000101110','11011101000','11011100010','11011101110','11101011000','11101000110','11100010110','11101101000','11101100010','11100011010',
  '11101111010','11001000010','11110001010','10100110000','10100001100','10010110000','10010000110','10000101100','10000100110','10110010000',
  '10110000100','10011010000','10011000010','10000110100','10000110010','11000010010','11001010000','11110111010','11000010100','10001111010',
  '10100111100','10010111100','10010011110','10111100100','10011110100','10011110010','11110100100','11110010100','11110010010','11011011110',
  '11011110110','11110110110','10101111000','10100011110','10001011110','10111101000','10111100010','11110101000','11110100010','10111011110',
  '10111101110','11101011110','11110101110','11010000100','11010010000','11010011100','1100011101011'
];

Barcode.code128 = function (value, options) {
  const settings = options || {};
  const moduleWidth = settings.moduleWidth || 1.6;
  const barHeight = settings.height || 46;
  let checksum = 104;
  let bits = CODE128_PATTERNS[104];
  const text = String(value);
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i) - 32;
    if (code < 0 || code > 94) continue;
    bits = bits + CODE128_PATTERNS[code];
    checksum = checksum + code * (i + 1);
  }
  bits = bits + CODE128_PATTERNS[checksum % 103];
  bits = bits + CODE128_PATTERNS[106];
  let rects = '';
  for (let i = 0; i < bits.length; i++) {
    if (bits[i] !== '1') continue;
    rects = rects + '<rect x="' + i * moduleWidth + '" y="0" width="' + moduleWidth + '" height="' + barHeight + '" fill="#111111"/>';
  }
  const width = bits.length * moduleWidth;
  const height = barHeight + 14;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ' + width + ' ' + height + '" width="' + width + '" height="' + height + '">' +
    rects +
    '<text x="' + width / 2 + '" y="' + (barHeight + 12) + '" text-anchor="middle" font-family="monospace" font-size="11" fill="#111111">' + text + '</text>' +
    '</svg>'
  );
};

window.Barcode = Barcode;
