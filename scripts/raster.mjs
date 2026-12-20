// Dependency-free PNG, ICO, and 1200x630 social splash generator for Economic Alternatives.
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
const PAPER = hex('#fbf6ea');
const GROUND = hex('#f3ead6');
const EDGE = hex('#d8c8a6');
const INK = hex('#2a2016');
const BLUE = hex('#1f4f80');
const GILT = hex('#9a7425');
const TEAL = hex('#246b5d');

function shadeMark(x, y) {
  const d = Math.hypot(x - 32, y - 32);
  // Outer gilt compass ring + inner subtle ring
  if (Math.abs(d - 23) <= 1.2) return GILT;
  if (Math.abs(d - 16.5) <= 0.65) return EDGE;
  // Vertical pillar + base of scales
  if (nearSegment(x, y, 32, 15, 32, 47, 1.45)) return INK;
  if (nearSegment(x, y, 22, 47, 42, 47, 1.45)) return INK;
  // Crossbeam
  if (nearSegment(x, y, 16, 24, 48, 24, 1.35)) return INK;
  // Left & right balance nodes (Prussian blue & forest teal)
  if (Math.hypot(x - 18.5, y - 33) <= 4.2) return BLUE;
  if (Math.hypot(x - 45.5, y - 33) <= 4.2) return TEAL;
  // Suspension cords
  if (nearSegment(x, y, 18.5, 24, 18.5, 29, 0.8)) return INK;
  if (nearSegment(x, y, 45.5, 24, 45.5, 29, 0.8)) return INK;
  // Top pivot jewel
  if (Math.hypot(x - 32, y - 15) <= 2.3) return GILT;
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
          if (rounded && !maskable && !inRoundRect(x, y, 64, 64, 14)) {
            c = null;
          } else if (rounded && !maskable && !inRoundRect(x - 1, y - 1, 62, 62, 13)) {
            c = EDGE;
          } else {
            c = shadeMark(x, y) || PAPER;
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
// Engraved warm-paper frame with the balance-compass emblem on the left and a subtle 2D economic coordinate grid on the right.
export function splashPng() {
  const W = 1200, H = 630;
  const px = Buffer.alloc(W * H * 4);
  const points = [
    [760, 210, BLUE, 14],
    [840, 290, TEAL, 14],
    [930, 175, GILT, 13],
    [1010, 250, BLUE, 15],
    [705, 360, GILT, 13],
    [890, 395, TEAL, 15],
    [1045, 355, INK, 12],
    [795, 455, BLUE, 12],
    [965, 465, GILT, 14],
    [665, 250, TEAL, 12],
    [1070, 195, BLUE, 13],
  ];

  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let c = GROUND;
      // Inner paper card with hairline border
      if (x >= 36 && x <= W - 36 && y >= 36 && y <= H - 36) {
        c = PAPER;
        if (x === 36 || x === W - 36 || y === 36 || y === H - 36) c = EDGE;
        if (x === 44 || x === W - 44 || y === 44 || y === H - 44) c = GILT;
      }

      // Left emblem centered at (300, 315), radius scale ~ 5.2x
      const mx = (x - 300) / 5.4 + 32;
      const my = (y - 315) / 5.4 + 32;
      if (mx >= 0 && mx <= 64 && my >= 0 && my <= 64) {
        const mc = shadeMark(mx, my);
        if (mc) c = mc;
      }

      // Vertical divider
      if (x >= 560 && x <= 561 && y >= 96 && y <= H - 96) c = EDGE;

      // Right coordinate graticule (620..1120, 110..520)
      if (x >= 620 && x <= 1120 && y >= 110 && y <= 520) {
        if ((x - 620) % 100 === 0 || (y - 110) % 82 === 0) c = EDGE;
        if (x === 870 || y === 315) c = GILT;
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
  const ink = theme === 'dark' ? '#efe6d2' : '#2a2016';
  const gilt = theme === 'dark' ? '#cfa95a' : '#9a7425';
  const blue = theme === 'dark' ? '#8db8e3' : '#1f4f80';
  const teal = theme === 'dark' ? '#70cdba' : '#246b5d';
  const line = theme === 'dark' ? '#33445c' : '#d8c8a6';
  const paper = theme === 'dark' ? '#1b2838' : '#fbf6ea';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="32" height="32" aria-hidden="true">` +
    `<rect x="1" y="1" width="62" height="62" rx="14" fill="${paper}" stroke="${line}" stroke-width="2"/>` +
    `<circle cx="32" cy="32" r="23" fill="none" stroke="${gilt}" stroke-width="2.2"/>` +
    `<circle cx="32" cy="32" r="16.5" fill="none" stroke="${line}" stroke-width="1.2"/>` +
    `<line x1="32" y1="15" x2="32" y2="47" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>` +
    `<line x1="22" y1="47" x2="42" y2="47" stroke="${ink}" stroke-width="2.8" stroke-linecap="round"/>` +
    `<line x1="16" y1="24" x2="48" y2="24" stroke="${ink}" stroke-width="2.6" stroke-linecap="round"/>` +
    `<line x1="18.5" y1="24" x2="18.5" y2="29" stroke="${ink}" stroke-width="1.6"/>` +
    `<line x1="45.5" y1="24" x2="45.5" y2="29" stroke="${ink}" stroke-width="1.6"/>` +
    `<circle cx="18.5" cy="33" r="4.2" fill="${blue}"/>` +
    `<circle cx="45.5" cy="33" r="4.2" fill="${teal}"/>` +
    `<circle cx="32" cy="15" r="2.4" fill="${gilt}"/>` +
    `</svg>`;
}
