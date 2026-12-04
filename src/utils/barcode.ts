// Pure deterministic SVG barcode encoder supporting EAN-13 and alphanumeric Code39 fallback

const EAN13_L: Record<string, string> = {
  '0': '0001101',
  '1': '0011001',
  '2': '0010011',
  '3': '0111101',
  '4': '0100011',
  '5': '0110001',
  '6': '0101111',
  '7': '0111011',
  '8': '0110111',
  '9': '0001011',
};

const EAN13_G: Record<string, string> = {
  '0': '0100111',
  '1': '0110011',
  '2': '0011011',
  '3': '0100001',
  '4': '0011101',
  '5': '0111001',
  '6': '0000101',
  '7': '0010001',
  '8': '0001001',
  '9': '0010111',
};

const EAN13_R: Record<string, string> = {
  '0': '1110010',
  '1': '1100110',
  '2': '1101100',
  '3': '1000010',
  '4': '1011100',
  '5': '1001110',
  '6': '1010000',
  '7': '1000100',
  '8': '1001000',
  '9': '1110100',
};

const EAN13_PARITY: Record<string, string> = {
  '0': 'LLLLLL',
  '1': 'LLGLGG',
  '2': 'LLGGLG',
  '3': 'LLGGGL',
  '4': 'LGLLGG',
  '5': 'LGGLLG',
  '6': 'LGGGLL',
  '7': 'LGLGLG',
  '8': 'LGLGGL',
  '9': 'LGGLGL',
};

const CODE39_MAP: Record<string, string> = {
  '0': 'nnnwwnwnn',
  '1': 'wnnwnnnnw',
  '2': 'nnwwnnnnw',
  '3': 'wnwwnnnnn',
  '4': 'nnnwwnnnw',
  '5': 'wnnwwnnnn',
  '6': 'nnwwwnnnn',
  '7': 'nnnwnnwnw',
  '8': 'wnnwnnwnn',
  '9': 'nnwwnnwnn',
  A: 'wnnnnwnnw',
  B: 'nnwnnwnnw',
  C: 'wnwnnwnnn',
  D: 'nnnnwwnnw',
  E: 'wnnnwwnnn',
  F: 'nnwnwwnnn',
  G: 'nnnnnwwnw',
  H: 'wnnnnwwnn',
  I: 'nnwnnwwnn',
  J: 'nnnnwwwnn',
  K: 'wnnnnnnww',
  L: 'nnwnnnnww',
  M: 'wnwnnnnwn',
  N: 'nnnnwnnww',
  O: 'wnnnwnnwn',
  P: 'nnwnwnnwn',
  Q: 'nnnnnnwww',
  R: 'wnnnnnwwn',
  S: 'nnwnnnwwn',
  T: 'nnnnwnwwn',
  U: 'wwnnnnnnw',
  V: 'nwwnnnnnw',
  W: 'wwwnnnnnn',
  X: 'nwnnwnnnw',
  Y: 'wwnnwnnnn',
  Z: 'nwwnwnnnn',
  '-': 'nwnnnnwnw',
  '.': 'wwnnnnwnn',
  ' ': 'nwwnnnwnn',
  '*': 'nwnnwnwnn',
  '$': 'nwnwnwnnn',
  '/': 'nwnwnnnwn',
  '+': 'nwnnnwnwn',
  '%': 'nnnwnwnwn',
};

export interface EncodedBarcode {
  bits: string;
  format: 'EAN-13' | 'CODE-39';
  displayText: string;
}

export function encodeBarcodePattern(rawCode: string): EncodedBarcode {
  const trimmed = rawCode.trim();
  if (/^\d{13}$/.test(trimmed)) {
    const first = trimmed[0];
    const parity = EAN13_PARITY[first] ?? 'LLLLLL';
    let bits = '101'; // left guard
    for (let i = 1; i <= 6; i++) {
      const d = trimmed[i];
      bits += parity[i - 1] === 'G' ? EAN13_G[d] : EAN13_L[d];
    }
    bits += '01010'; // center guard
    for (let i = 7; i <= 12; i++) {
      bits += EAN13_R[trimmed[i]];
    }
    bits += '101'; // right guard
    return { bits, format: 'EAN-13', displayText: trimmed };
  }

  // Code 39 fallback for SKUs / arbitrary codes
  const upper = (trimmed || '000000')
    .toUpperCase()
    .replace(/[^0-9A-Z\-. $/+%]/g, '-');
  const wrapped = `*${upper}*`;
  let bits = '';
  for (let i = 0; i < wrapped.length; i++) {
    const pattern = CODE39_MAP[wrapped[i]] ?? CODE39_MAP['-'];
    for (let j = 0; j < pattern.length; j++) {
      const isBar = j % 2 === 0;
      const width = pattern[j] === 'w' ? 3 : 1;
      bits += (isBar ? '1' : '0').repeat(width);
    }
    if (i < wrapped.length - 1) bits += '0';
  }
  return { bits, format: 'CODE-39', displayText: trimmed || '000000' };
}
