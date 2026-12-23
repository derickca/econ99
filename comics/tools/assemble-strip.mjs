#!/usr/bin/env node
// Assembles a 4-panel No Charge strip SVG with crisp vector speech bubbles from strip.json.
// Usage:
//   node comics/tools/assemble-strip.mjs comics/drafts/001-you-can-own-dirt/strip.json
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
  const fontSize = b.fontSize || 16;
  const lineH = Math.round(fontSize * 1.32);
  const lines = wrapLines(b.text, b.maxChars || 20);
  const padX = 20;
  const padY = 10;
  const charW = fontSize * 0.61;
  const longest = Math.max(...lines.map(l => l.length));
  const w = Math.min(panelSize - 24, Math.max(106, Math.round(longest * charW + padX * 2)));
  const h = lines.length * lineH + padY * 2;
  const rawX = Math.round((b.x ?? 0.5) * panelSize - w / 2);
  const x = Math.max(12, Math.min(panelSize - w - 12, rawX));
  const y = Math.round((b.y ?? 0.03) * panelSize);

  const textEls = lines.map((line, idx) =>
    `<text x="${x + w / 2}" y="${y + padY + Math.round(fontSize * 0.92) + idx * lineH}" text-anchor="middle" font-family="'DejaVu Sans', 'Liberation Sans', system-ui, -apple-system, sans-serif" font-size="${fontSize}" font-weight="700" fill="#1F2925">${esc(line)}</text>`
  ).join('');

  if (b.type === 'caption') {
    return `<g class="caption">
      <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="6" ry="6" fill="#FBF8F1" stroke="#1F2925" stroke-width="2.5"/>
      ${textEls}
    </g>`;
  }

  if (b.type === 'paywall') {
    const pwW = Math.min(panelSize - 24, Math.max(210, Math.round(longest * charW + padX * 2 + 28)));
    const pwH = lines.length * lineH + padY * 2 + 6;
    const pwX = Math.max(12, Math.min(panelSize - pwW - 12, Math.round((b.x ?? 0.5) * panelSize - pwW / 2)));
    const pwTailX = Math.round((b.tailX ?? (b.x ?? 0.5)) * panelSize);
    const pwTailTipY = Math.round(b.tailY ? b.tailY * panelSize : y + pwH + 20);
    const pwCenter = Math.max(pwX + 26, Math.min(pwX + pwW - 26, pwTailX));
    const lockX = pwX + 16;
    const lockY = y + Math.round(pwH / 2) - 11;
    const pwTexts = lines.map((line, idx) =>
      `<text x="${pwX + 44 + (pwW - 56) / 2}" y="${y + padY + 3 + Math.round(fontSize * 0.92) + idx * lineH}" text-anchor="middle" font-family="'DejaVu Sans', system-ui, sans-serif" font-size="${fontSize - 1}" font-weight="800" letter-spacing="0.4" fill="#9E2A2B">${esc(line)}</text>`
    ).join('');
    return `<g class="bubble paywall">
      <path d="M ${pwCenter - 8} ${y + pwH - 2} L ${pwTailX} ${pwTailTipY} L ${pwCenter + 8} ${y + pwH - 2} Z" fill="#FFF4E6" stroke="#9E2A2B" stroke-width="2.5" stroke-linejoin="round"/>
      <rect x="${pwX}" y="${y}" width="${pwW}" height="${pwH}" rx="12" ry="12" fill="#FFF4E6" stroke="#9E2A2B" stroke-width="2.8" stroke-dasharray="6 3"/>
      <path d="M ${pwCenter - 6.5} ${y + pwH - 3} L ${pwTailX} ${pwTailTipY - 3} L ${pwCenter + 6.5} ${y + pwH - 3} Z" fill="#FFF4E6"/>
      <g transform="translate(${lockX}, ${lockY})">
        <path d="M 5 10 V 6 A 6 6 0 0 1 17 6 V 10" fill="none" stroke="#9E2A2B" stroke-width="2.4" stroke-linecap="round"/>
        <rect x="2" y="10" width="18" height="13" rx="3" fill="#C85A32" stroke="#1F2925" stroke-width="1.8"/>
        <circle cx="11" cy="16" r="2" fill="#FFF4E6"/>
      </g>
      ${pwTexts}
    </g>`;
  }

  const tailX = Math.round((b.tailX ?? (b.x ?? 0.5)) * panelSize);
  const tailTipY = Math.round(b.tailY ? b.tailY * panelSize : y + h + 20);
  const anchorCenter = Math.max(x + 26, Math.min(x + w - 26, tailX));
  const tailBaseA = anchorCenter - 8;
  const tailBaseB = anchorCenter + 8;

  return `<g class="bubble">
    <path d="M ${tailBaseA} ${y + h - 2} L ${tailX} ${tailTipY} L ${tailBaseB} ${y + h - 2} Z" fill="#FFFFFF" stroke="#1F2925" stroke-width="2.5" stroke-linejoin="round"/>
    <rect x="${x}" y="${y}" width="${w}" height="${h}" rx="18" ry="18" fill="#FFFFFF" stroke="#1F2925" stroke-width="2.5"/>
    <path d="M ${tailBaseA + 1.5} ${y + h - 3} L ${tailX} ${tailTipY - 3} L ${tailBaseB - 1.5} ${y + h - 3} Z" fill="#FFFFFF"/>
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

  const panelSize = 440;
  const gap = 16;
  const pad = 22;
  const headerH = 46;
  const footerH = 38;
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

  const statusTag = strip.status === 'draft' ? 'DRAFT · ' : '';
  const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${totalW} ${totalH}" width="${totalW}" height="${totalH}" role="img" aria-label="${esc(strip.title)} — No Charge comic strip">
  <rect width="${totalW}" height="${totalH}" fill="#FBF8F1"/>
  <text x="${pad}" y="${pad + 27}" font-family="Georgia, 'DejaVu Serif', serif" font-size="25" font-weight="700" fill="#1F2925">No Charge — “${esc(strip.title)}”</text>
  <text x="${totalW - pad}" y="${pad + 26}" text-anchor="end" font-family="'DejaVu Sans', system-ui, sans-serif" font-size="14" font-weight="600" fill="#52605A">${esc(statusTag)}#${esc(strip.number)} · econ99.certifiable.media</text>
  ${panelSvg}
  <text x="${pad}" y="${totalH - pad + 4}" font-family="'DejaVu Sans', system-ui, sans-serif" font-size="15" font-weight="700" fill="#1F6E58">${esc(strip.footerNote || 'No Charge · Co-op 2000s Museum & Repair Shop')}</text>
  <text x="${totalW - pad}" y="${totalH - pad + 4}" text-anchor="end" font-family="'DejaVu Sans', system-ui, sans-serif" font-size="13" font-weight="600" fill="#52605A">${esc(strip.concept || '')}</text>
</svg>
`;

  const outPath = path.join(stripDir, 'strip.svg');
  fs.writeFileSync(outPath, svg, 'utf8');
  console.log(`Assembled ${path.relative(process.cwd(), outPath)}`);
}

main();
