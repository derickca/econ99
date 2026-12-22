#!/usr/bin/env node
// Assembles a 4-panel No Charge strip SVG with crisp vector speech bubbles from strip.json.
// Usage:
//   node comics/tools/assemble-strip.mjs comics/strips/001-the-30-drills/strip.json
//
// Keeps dialogue 100% editable in strip.json without regenerating panel artwork.
import fs from 'node:fs';
import path from 'node:path';

function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function wrapLines(text, maxChars = 22) {
  const words = String(text).trim().split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    if (!cur) cur = w;
    else if ((cur + ' ' + w).length <= maxChars) cur += ' ' + w;
    else {
      lines.push(cur);
      cur = w;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function mimeFor(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'image/png';
}

function renderBubble(b, panelSize) {
  const lines = wrapLines(b.text, b.maxChars || 20);
  const lineH = 22;
  const padX = 16;
  const padY = 12;
  const longest = Math.max(...lines.map(l => l.length));
  const w = Math.min(panelSize - 24, Math.max(110, longest * 9.5 + padX * 2));
  const h = lines.length * lineH + padY * 2;
  const x = Math.round((b.x ?? 0.5) * panelSize - w / 2);
  const clampedX = Math.max(12, Math.min(panelSize - w - 12, x));
  const y = Math.round((b.y ?? 0.04) * panelSize);
  const tailX = Math.round((b.tailX ?? (b.x ?? 0.5)) * panelSize);
  const tailTipY = y + h + 18;
  const tailBaseA = Math.max(clampedX + 18, Math.min(clampedX + w - 28, tailX - 8));
  const tailBaseB = tailBaseA + 16;

  const textEls = lines.map((line, idx) =>
    `<text x="${clampedX + w / 2}" y="${y + padY + 16 + idx * lineH}" text-anchor="middle" font-family="system-ui, -apple-system, 'Segoe UI', sans-serif" font-size="16" font-weight="700" fill="#1F2925">${esc(line)}</text>`
  ).join('');

  return `<g class="bubble">
    <path d="M ${tailBaseA} ${y + h - 2} L ${tailX} ${tailTipY} L ${tailBaseB} ${y + h - 2} Z" fill="#FFFFFF" stroke="#1F2925" stroke-width="2.5" stroke-linejoin="round"/>
    <rect x="${clampedX}" y="${y}" width="${w}" height="${h}" rx="16" ry="16" fill="#FFFFFF" stroke="#1F2925" stroke-width="2.5"/>
    <path d="M ${tailBaseA + 1.5} ${y + h - 2.5} L ${tailX} ${tailTipY - 2} L ${tailBaseB - 1.5} ${y + h - 2.5} Z" fill="#FFFFFF"/>
    ${textEls}
  </g>`;
}

function main() {
  const stripJsonPath = process.argv[2];
  if (!stripJsonPath) {
    console.error('Usage: node comics/tools/assemble-strip.mjs <path/to/strip.json>');
    process.exit(1);
  }
  const absJson = path.resolve(stripJsonPath);
  const stripDir = path.dirname(absJson);
  const strip = JSON.parse(fs.readFileSync(absJson, 'utf8'));

  const panelSize = 420;
  const gap = 16;
  const pad = 20;
  const headerH = 44;
  const footerH = 34;
  const cols = strip.panels.length;
  const totalW = pad * 2 + cols * panelSize + (cols - 1) * gap;
  const totalH = pad * 2 + headerH + panelSize + footerH;

  const panelSvg = strip.panels.map((p, i) => {
    const px = pad + i * (panelSize + gap);
    const py = pad + headerH;
    const imgFile = path.resolve(stripDir, p.image);
    const dataUri = `data:${mimeFor(imgFile)};base64,${fs.readFileSync(imgFile).toString('base64')}`;
    const bubbles = (p.bubbles || []).map(b => renderBubble(b, panelSize)).join('\n');
    return `<g transform="translate(${px}, ${py})">
      <defs><clipPath id="clip-p${i}"><rect width="${panelSize}" height="${panelSize}" rx="10" ry="10"/></clipPath></defs>
      <image href="${dataUri}" width="${panelSize}" height="${panelSize}" preserveAspectRatio="xMidYMid slice" clip-path="url(#clip-p${i})"/>
      <rect width="${panelSize}" height="${panelSize}" rx="10" ry="10" fill="none" stroke="#1F2925" stroke-width="3"/>
      ${bubbles}
    </g>`;
  }).join('\n');

  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}" role="img" aria-label="${esc(strip.title)} — No Charge comic strip">
  <rect width="${totalW}" height="${totalH}" fill="#FBF8F1"/>
  <text x="${pad}" y="${pad + 26}" font-family="Georgia, 'Times New Roman', serif" font-size="24" font-weight="700" fill="#1F2925">No Charge — ${esc(strip.title)}</text>
  <text x="${totalW - pad}" y="${pad + 25}" text-anchor="end" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="#52605A">#${esc(strip.number)} · econ99.certifiable.media</text>
  ${panelSvg}
  <text x="${pad}" y="${totalH - pad + 4}" font-family="system-ui, sans-serif" font-size="14" font-weight="600" fill="#1F6E58">${esc(strip.footerNote || 'No Charge · A 2000s Museum & Repair Shop comic')}</text>
</svg>
`;

  const outPath = path.join(stripDir, 'strip.svg');
  fs.writeFileSync(outPath, svg, 'utf8');
  console.log(`Assembled ${path.relative(process.cwd(), outPath)}`);
}

main();
