// Enforces agents-policy/standards/how-we-work/writing.html (AI slop standard, ruled 2026-12-02)
// and Test, Build and Release TBR-5 (no silent catch {}).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(repo, 'site');

before(() => {
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: repo, stdio: 'pipe' });
});

// Watchlist words and stock phrases from agents-policy/standards/how-we-work/writing.html
const WATCHLIST = [
  /\badditionally\b/i,
  /\baligns?\s+with\b/i,
  /\bboasts?\b/i,
  /\bbolstered\b/i,
  /\bcrucial\b/i,
  /\bdeep dive\b/i,
  /\bdelve[sd]?\b/i,
  /\bemphasizing\b/i,
  /\benduring\b/i,
  /\benhanc(?:e|ed|es|ing)\b/i,
  /\bfoster(?:s|ed|ing)?\b/i,
  /\bgarner(?:s|ed|ing)?\b/i,
  /\bhighlight(?:s|ed|ing)?\b/i,
  /\binterplay\b/i,
  /\bintricate\b/i,
  /\bintricacies\b/i,
  /\bkey\s+(?:role|moment|factor|authors?|thinkers?|turning|takeaway)\b/i,
  /\bmeticulous(?:ly)?\b/i,
  /\bpivotal\b/i,
  /\brobust\b/i,
  /\bshowcase[sd]?\b/i,
  /\btapestry\b/i,
  /\btestament\b/i,
  /\bunderscore[sd]?\b/i,
  /\bvaluable\b/i,
  /\bvibrant\b/i,
  /\bseamless(?:ly)?\b/i,
  /\bleverage[sd]?\b/i,
  /\belevate[sd]?\b/i,
  /\brealm\b/i,
  /\bserves?\s+as\b/i,
  /\bstands?\s+as\b/i,
  /\bassociated\s+with\b/i,
  /\bnot only\b.+\bbut also\b/i,
  /\bit(?:'s| is) not just\b/i,
  /\bexperts argue\b/i,
  /\bsome critics argue\b/i,
  /\bobservers have cited\b/i,
  /\bworth noting\b/i,
  /\bin summary\b/i,
  /\bin conclusion\b/i,
  /\bholistic\b/i,
  /\band more\b/i,
  /\boperates?\s+as\b/i,
  /\busually\b/i,
  /\bmulti-domain\b/i,
  /\bempirical\s+real-world\b/i,
  /\bmainstream\s+finance\s+economists\b/i,
  /\bfiscal\s+conservatives\b/i,
  /\bpublic-finance\s+economists\b/i,
];

test('catalog.json carries zero AI-slop watchlist words or stock phrases', () => {
  const raw = JSON.parse(fs.readFileSync(path.join(repo, 'data/catalog.json'), 'utf8'));
  const strings = [];
  const collect = (node, p) => {
    if (typeof node === 'string') {
      if (!p.endsWith('sourceUrl') && !p.endsWith('sourceName')) strings.push([p, node]);
    } else if (Array.isArray(node)) {
      node.forEach((v, i) => collect(v, `${p}[${i}]`));
    } else if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) collect(v, p ? `${p}.${k}` : k);
    }
  };
  collect(raw, '');

  const hits = [];
  for (const [loc, text] of strings) {
    for (const re of WATCHLIST) {
      const m = text.match(re);
      if (m) hits.push(`${loc}: matched "${m[0]}" in "${text}"`);
    }
  }
  assert.deepEqual(hits, [], `Watchlist hits found:\n${hits.join('\n')}`);
});

test('main pages never put catalog inventory counts inside prose sentences or headings', () => {
  const pages = [
    'index.html',
    'models/index.html',
    'cases/index.html',
    'debates/index.html',
    'map/index.html',
    'about/index.html',
    'sources/index.html',
  ];
  const INVENTORY_PROSE = /\b(?:11|46|54|six|eleven)\s+(?:economic\s+)?(?:families|models|ways|cases|real-world|empirical|debates|unresolved|open|arguments|alternative)\b/i;
  const bad = [];
  for (const rel of pages) {
    const html = fs.readFileSync(path.join(site, rel), 'utf8');
    const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/)?.[1] || '';
    for (const m of main.matchAll(/<(h1|h2|p)[^>]*>([\s\S]*?)<\/\1>/g)) {
      const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (INVENTORY_PROSE.test(text)) bad.push(`${rel} <${m[1]}>: "${text}"`);
    }
  }
  assert.deepEqual(bad, [], `Catalog counts in prose found:\n${bad.join('\n')}`);
});

test('no silent catch {} exists in repo source files (TBR-5)', () => {
  const dirs = ['scripts', 'site-src', 'worker'];
  const bad = [];
  for (const d of dirs) {
    for (const f of fs.readdirSync(path.join(repo, d))) {
      if (!/\.(m?js)$/.test(f)) continue;
      const src = fs.readFileSync(path.join(repo, d, f), 'utf8');
      if (/catch\s*(\([^)]*\))?\s*\{\s*\}/.test(src)) bad.push(`${d}/${f}`);
    }
  }
  assert.deepEqual(bad, [], `Silent catch blocks found: ${bad.join(', ')}`);
});
