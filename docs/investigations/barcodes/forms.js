'use strict';
// GTIN check digit (works for UPC-A, EAN-13 and GTIN-14 alike).
function checkOk(d) {
  if (!/^\d{8,14}$/.test(d)) return false;
  const digits = d.split('').map(Number);
  const check = digits.pop();
  let sum = 0;
  digits.reverse().forEach((n, i) => { sum += n * (i % 2 === 0 ? 3 : 1); });
  return (10 - (sum % 10)) % 10 === check;
}
// The same number as UPC-A (12), EAN-13 (13) and GTIN-14 (14) when it can be written that way.
function forms(d) {
  const core = d.replace(/^0+/, '');
  const out = {};
  for (const n of [12, 13, 14]) if (core.length <= n) out[n] = core.padStart(n, '0');
  return out;
}
// Digits from a Discogs barcode identifier like "1 96588 05581 4" or "0 602455 238115 >".
function barcodeDigits(value) {
  const cleaned = String(value).replace(/[\s>]/g, '');
  return /^\d{12,14}$/.test(cleaned) ? cleaned : null;
}
module.exports = { checkOk, forms, barcodeDigits };
