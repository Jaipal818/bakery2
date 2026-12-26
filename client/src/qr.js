// Small QR encoder: byte mode, error correction M, versions 1-10 (up to 213 bytes).
const BLOCKS = [[10,1,16],[16,1,28],[26,1,44],[18,2,32],[24,2,43],[16,4,27],[18,4,31],[22,2,38,2,39],[22,3,36,2,37],[26,4,43,1,44]];
const ALIGN = [[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50]];
const EXP = [], LOG = [];
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x > 255) x ^= 0x11d; }
const mul = (a, b) => (a && b ? EXP[(LOG[a] + LOG[b]) % 255] : 0);

function ecc(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) gen = [...gen, 0].map((c, j) => c ^ (j ? mul(gen[j - 1], EXP[i]) : 0));
  const r = [...data, ...Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = r[i]; gen.forEach((g, j) => (r[i + j] ^= mul(g, f))); }
  return r.slice(data.length);
}

export function qrMatrix(str) {
  const bytes = [...new TextEncoder().encode(str)];
  const capacity = (b) => b[1] * b[2] + (b[3] || 0) * (b[4] || 0);
  const v = BLOCKS.findIndex((b, i) => bytes.length + (i < 9 ? 2 : 3) <= capacity(b)) + 1;
  if (!v) throw new Error('Text is too long for a QR code');
  const [ec, n1, d1, n2 = 0, d2 = 0] = BLOCKS[v - 1], total = capacity(BLOCKS[v - 1]);

  let bits = '0100' + bytes.length.toString(2).padStart(v < 10 ? 8 : 16, '0') + bytes.map((b) => b.toString(2).padStart(8, '0')).join('');
  bits += '0'.repeat(Math.min(4, total * 8 - bits.length));
  bits += '0'.repeat((8 - (bits.length % 8)) % 8);
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let i = 0; data.length < total; i++) data.push(i % 2 ? 0x11 : 0xec);

  const blocks = [];
  for (let i = 0, at = 0; i < n1 + n2; i++) { const len = i < n1 ? d1 : d2; blocks.push(data.slice(at, (at += len))); }
  const codes = blocks.map((b) => ecc(b, ec));
  const stream = [];
  for (let i = 0; i < Math.max(d1, d2); i++) for (const b of blocks) if (i < b.length) stream.push(b[i]);
  for (let i = 0; i < ec; i++) for (const c of codes) stream.push(c[i]);

  const size = 17 + 4 * v;
  const m = Array.from({ length: size }, () => Array(size).fill(null));
  const set = (r, c, x) => { if (r >= 0 && c >= 0 && r < size && c < size) m[r][c] = x ? 1 : 0; };
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]])
    for (let r = -1; r <= 7; r++) for (let c = -1; c <= 7; c++) {
      const d = Math.max(Math.abs(r - 3), Math.abs(c - 3));
      set(r0 + r, c0 + c, d !== 2 && d !== 4);
    }
  for (const r of ALIGN[v - 1]) for (const c of ALIGN[v - 1]) {
    if (m[r][c] !== null) continue;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) set(r + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1);
  }
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }

  // format information (level M, mask 0) and version information
  const bch = (value, poly, len) => { let r = value << len; for (let i = 31; i >= len; i--) if ((r >>> i) & 1) r ^= poly << (i - len); return (value << len) | r; };
  const fmt = bch(0, 0x537, 10) ^ 0x5412;
  for (let i = 0; i < 15; i++) {
    const bit = (fmt >> i) & 1;
    set(i < 6 ? i : i < 8 ? i + 1 : size - 15 + i, 8, bit);
    set(8, i < 8 ? size - 1 - i : i < 9 ? 7 : 14 - i, bit);
  }
  set(size - 8, 8, 1);
  if (v >= 7) { const info = bch(v, 0x1f25, 12); for (let i = 0; i < 18; i++) { const bit = (info >> i) & 1, a = Math.floor(i / 3), b = size - 11 + (i % 3); set(a, b, bit); set(b, a, bit); } }

  let k = 0, up = true;
  for (let c = size - 1; c > 0; c -= 2, up = !up) {
    if (c === 6) c--;
    for (let i = 0; i < size; i++) {
      const r = up ? size - 1 - i : i;
      for (const col of [c, c - 1]) {
        if (m[r][col] !== null) continue;
        const bit = k < stream.length * 8 ? (stream[k >> 3] >> (7 - (k & 7))) & 1 : 0;
        k++;
        m[r][col] = bit ^ ((r + col) % 2 === 0 ? 1 : 0);
      }
    }
  }
  return m;
}
