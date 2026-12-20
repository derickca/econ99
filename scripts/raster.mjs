// Dependency-free PNG, ICO, and 1200x630 social splash generator for Econ99.
// Draws a clean two-ink balanced-ring and scales emblem on warm paper, following the writers-atlas raster approach.
import zlib from 'node:zlib';

function inRoundRect(x, y, w, h, r) {
  const cx = Math.min(Math.max(x, r), w - r);
  const cy = Math.min(Math.max(y, r), h - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}

function nearSegment(x, y, x1, y1, x2, y2, r) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  const t = len2 === 0 ? 0 : Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / len2));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) <= r;
}

const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4);
  data.copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

export function encodePng(w, h, rgba) {
  const stride = w * 4 + 1;
  const rows = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    rows[y * stride] = 0;
    rgba.copy(rows, y * stride + 1, y * w * 4, (y + 1) * w * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

export function encodeIco(pngBuf, size) {
  const head = Buffer.alloc(22);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(1, 4);
  head[6] = size === 256 ? 0 : size;
  head[7] = size === 256 ? 0 : size;
  head.writeUInt16LE(1, 10);
  head.writeUInt16LE(32, 12);
  head.writeUInt32LE(pngBuf.length, 14);
  head.writeUInt32LE(22, 18);
  return Buffer.concat([head, pngBuf]);
}

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const PAPER = hex('#ffffff');
const GROUND = hex('#faf9f5');
const SOFT = hex('#e5f3ee');
const EDGE = hex('#dde0da');
const INK = hex('#1a2328');
const PINE = hex('#0f6b5c');
const TERRA = hex('#b85224');
const SLATE = hex('#225b84');

function shadeMark(x, y) {
  const d = Math.hypot(x - 32, y - 32);
  // Subtle pine halo ring
  if (Math.abs(d - 22) <= 1.2) return PINE;
  // Vertical pillar + base of scales
  if (nearSegment(x, y, 32, 16, 32, 46, 1.55)) return INK;
  if (nearSegment(x, y, 22, 46, 42, 46, 1.55)) return INK;
  // Crossbeam
  if (nearSegment(x, y, 17, 25, 47, 25, 1.35)) return INK;
  // Left & right balance nodes (Forest pine & warm terracotta)
  if (Math.hypot(x - 19, y - 34) <= 4.4) return PINE;
  if (Math.hypot(x - 45, y - 34) <= 4.4) return TERRA;
  // Suspension cords
  if (nearSegment(x, y, 19, 25, 19, 30, 0.85)) return INK;
  if (nearSegment(x, y, 45, 25, 45, 30, 0.85)) return INK;
  // Top pivot dot
  if (Math.hypot(x - 32, y - 16) <= 2.3) return TERRA;
  return null;
}

export function markPng(size, { rounded = true, maskable = false } = {}) {
  const k = maskable ? 0.78 : 1;
  const px = Buffer.alloc(size * size * 4);
  const S = 3;
  for (let py = 0; py < size; py++) {
    for (let pxIdx = 0; pxIdx < size; pxIdx++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const u = (pxIdx + (sx + 0.5) / S) / size;
          const v = (py + (sy + 0.5) / S) / size;
          const x = (u * 64 - 32) / k + 32;
          const y = (v * 64 - 32) / k + 32;
          let c = null;
          if (rounded && !maskable && !inRoundRect(x, y, 64, 64, 16)) {
            c = null;
          } else if (rounded && !maskable && !inRoundRect(x - 1, y - 1, 62, 62, 15)) {
            c = EDGE;
          } else {
            c = shadeMark(x, y) || SOFT;
          }
          if (c) { r += c[0]; g += c[1]; b += c[2]; a += 1; }
        }
      }
      const o = (py * size + pxIdx) * 4;
      if (a > 0) {
        px[o] = Math.round(r / a);
        px[o + 1] = Math.round(g / a);
        px[o + 2] = Math.round(b / a);
        px[o + 3] = Math.round(255 * a / (S * S));
      }
    }
  }
  return encodePng(size, size, px);
}

// 1200x630 static social splash image (EV-PAGE-11, EV-PAGE-12):
// Civic Studio warm alabaster frame with elevated white card, forest-pine & terracotta emblem, and 2D coordinate plot.
export function splashPng() {
  const W = 1200, H = 630;
  const px = Buffer.alloc(W * H * 4);
  const points = [
    [760, 210, PINE, 14],
    [840, 290, SLATE, 14],
    [930, 175, TERRA, 13],
    [1010, 250, PINE, 15],
    [705, 360, TERRA, 13],
    [890, 395, SLATE, 15],
    [1045, 355, INK, 12],
    [795, 455, PINE, 12],
    [965, 465, TERRA, 14],
    [665, 250, SLATE, 12],
    [1070, 195, PINE, 13],
  ];

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let c = GROUND;
      // Inner elevated white card with crisp Civic Studio hairline border
      if (x >= 40 && x <= W - 40 && y >= 40 && y <= H - 40) {
        c = PAPER;
        if (x === 40 || x === W - 40 || y === 40 || y === H - 40) c = EDGE;
        if (y >= 41 && y <= 46 && x > 40 && x < W - 40) c = PINE;
      }

      // Soft mint emblem medallion centered at (300, 315)
      if (Math.hypot(x - 300, y - 315) <= 155) c = SOFT;
      const mx = (x - 300) / 5.2 + 32;
      const my = (y - 315) / 5.2 + 32;
      if (mx >= 0 && mx <= 64 && my >= 0 && my <= 64) {
        const mc = shadeMark(mx, my);
        if (mc) c = mc;
      }

      // Vertical divider
      if (x >= 560 && x <= 561 && y >= 100 && y <= H - 100) c = EDGE;

      // Right coordinate graticule (620..1120, 110..520)
      if (x >= 620 && x <= 1120 && y >= 110 && y <= 520) {
        if ((x - 620) % 100 === 0 || (y - 110) % 82 === 0) c = EDGE;
        if (x === 870 || y === 315) c = PINE;
        for (const [px0, py0, col, rad] of points) {
          const d = Math.hypot(x - px0, y - py0);
          if (d <= rad) c = col;
          else if (d <= rad + 2.5) c = PAPER;
        }
      }

      const o = (y * W + x) * 4;
      px[o] = c[0];
      px[o + 1] = c[1];
      px[o + 2] = c[2];
      px[o + 3] = 255;
    }
  }
  return encodePng(W, H, px);
}

export function markSvgString(theme = 'light') {
  const ink = theme === 'dark' ? '#f4f2ec' : '#1a2328';
  const pine = theme === 'dark' ? '#7ee0cc' : '#0f6b5c';
  const terra = theme === 'dark' ? '#f0a882' : '#b85224';
  const line = theme === 'dark' ? '#3d4643' : '#dde0da';
  const bg = theme === 'dark' ? '#1b3b35' : '#e5f3ee';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="32" height="32" aria-hidden="true">` +
    `<rect x="1.5" y="1.5" width="61" height="61" rx="16" fill="${bg}" stroke="${line}" stroke-width="2"/>` +
    `<circle cx="32" cy="32" r="21" fill="none" stroke="${pine}" stroke-width="2" opacity="0.45"/>` +
    `<line x1="32" y1="16" x2="32" y2="46" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>` +
    `<line x1="22" y1="46" x2="42" y2="46" stroke="${ink}" stroke-width="3" stroke-linecap="round"/>` +
    `<line x1="17" y1="25" x2="47" y2="25" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>` +
    `<line x1="19" y1="25" x2="19" y2="30" stroke="${ink}" stroke-width="1.6"/>` +
    `<line x1="45" y1="25" x2="45" y2="30" stroke="${ink}" stroke-width="1.6"/>` +
    `<circle cx="19" cy="34" r="4.5" fill="${pine}"/>` +
    `<circle cx="45" cy="34" r="4.5" fill="${terra}"/>` +
    `<circle cx="32" cy="16" r="2.3" fill="${terra}"/>` +
    `</svg>`;
}
