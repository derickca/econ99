import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(repo, 'site');
const BASE = 'https://econ99.certifiable.media';
const read = f => fs.readFileSync(path.join(site, f), 'utf8');
const walk = dir => fs.readdirSync(dir, { withFileTypes: true }).flatMap(d =>
  d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]
);
const pageFiles = () => walk(site).filter(f => f.endsWith('.html') && path.basename(f) !== '404.html');
const rel = f => path.relative(site, f).split(path.sep).join('/');
const urlOf = f => '/' + rel(f).replace(/index\.html$/, '');

function png(file) {
  const b = fs.readFileSync(path.join(site, file));
  assert.equal(b.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${file} is not a PNG`);
  assert.equal(b.subarray(12, 16).toString(), 'IHDR');
  return { w: b.readUInt32BE(16), h: b.readUInt32BE(20), b };
}

before(() => {
  fs.rmSync(site, { recursive: true, force: true });
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: repo, stdio: 'pipe' });
});

test('icons: favicon.ico, PNGs at 32/192/512, apple-touch-icon, SVG, and web manifest (EV-PAGE-6..9)', () => {
  const ico = fs.readFileSync(path.join(site, 'favicon.ico'));
  assert.equal(ico.readUInt16LE(0), 0);
  assert.equal(ico.readUInt16LE(2), 1);
  assert.ok(ico.readUInt16LE(4) >= 1);
  for (const n of [32, 192, 512]) {
    const p = png(`icons/icon-${n}.png`);
    assert.deepEqual([p.w, p.h], [n, n]);
  }
  const touch = png('apple-touch-icon.png');
  assert.deepEqual([touch.w, touch.h], [180, 180]);
  const m = JSON.parse(read('manifest.webmanifest'));
  assert.ok(m.name && m.short_name && m.start_url === '/');
  assert.deepEqual(m.icons.map(i => `${i.sizes} ${i.purpose}`).sort(), ['192x192 any', '512x512 any', '512x512 maskable']);
  for (const i of m.icons) assert.ok(fs.existsSync(path.join(site, i.src)), i.src);
});

test('icons and splash are drawn with multiple colours, not blank (EV-PAGE-8, EV-PAGE-11)', () => {
  const p = png('icons/icon-192.png');
  const idat = [];
  let o = 8;
  while (o < p.b.length) {
    const len = p.b.readUInt32BE(o);
    if (p.b.subarray(o + 4, o + 8).toString() === 'IDAT') idat.push(p.b.subarray(o + 8, o + 8 + len));
    o += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  assert.ok(new Set([...raw].map(x => x >> 4)).size > 6);

  const splash = png('og/splash.png');
  assert.deepEqual([splash.w, splash.h], [1200, 630]);
});

test('every page carries icons, canonical, counter, and full OpenGraph/Twitter splash tags (EV-PAGE-10..21, 35)', () => {
  for (const f of pageFiles()) {
    const h = fs.readFileSync(f, 'utf8');
    const name = rel(f);
    for (const re of [
      /<link rel="icon" type="image\/svg\+xml" href="\/assets\/icon\.[0-9a-f]{8}\.svg"/,
      /<link rel="icon" href="\/assets\/favicon\.[0-9a-f]{8}\.ico" sizes="48x48"/,
      /<link rel="icon" type="image\/png" sizes="32x32" href="\/assets\/icon-32\.[0-9a-f]{8}\.png"/,
      /<link rel="apple-touch-icon" href="\/assets\/apple-touch-icon\.[0-9a-f]{8}\.png"/,
      /<link rel="manifest" href="\/assets\/manifest\.[0-9a-f]{8}\.webmanifest"/,
      /<script async src="\/c\/c\.js"><\/script>/,
    ]) {
      assert.match(h, re, `${name} missing ${re}`);
    }
    const t = h.match(/<title>([^<]+)<\/title>/)[1];
    const d = h.match(/<meta name="description" content="([^"]+)"/)[1];
    assert.ok(h.includes(`<link rel="canonical" href="${BASE}${urlOf(f)}">`), `${name} canonical`);
    assert.ok(h.includes(`<meta property="og:title" content="${t}">`), `${name} og:title`);
    assert.ok(h.includes(`<meta property="og:description" content="${d}">`), `${name} og:description`);
    assert.ok(h.includes(`<meta property="og:image" content="${BASE}/og/splash.png">`), `${name} og:image`);
    assert.ok(h.includes('<meta property="og:image:width" content="1200">'), `${name} og:image:width`);
    assert.ok(h.includes('<meta property="og:image:height" content="630">'), `${name} og:image:height`);
    assert.ok(h.includes('<meta property="og:locale" content="en_CA">'), `${name} og:locale`);
    assert.ok(h.includes(`<meta property="og:url" content="${BASE}${urlOf(f)}">`), `${name} og:url`);
    assert.ok(h.includes('<meta name="twitter:card" content="summary_large_image">'), `${name} twitter:card`);
  }
});

test('robots.txt points at sitemap.xml and sitemap lastmod stays stable across rebuilds (EV-PAGE-16..20)', () => {
  assert.match(read('robots.txt'), new RegExp(`^Sitemap: ${BASE}/sitemap\\.xml$`, 'm'));
  assert.match(read('robots.txt'), /^User-agent: \*$/m);

  const xml = read('sitemap.xml');
  const urls = [...xml.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>(\d{4}-\d{2}-\d{2})<\/lastmod><\/url>/g)];
  assert.equal(urls.length, pageFiles().length);

  const before = fs.readFileSync(path.join(repo, 'site-src/lastmod.json'), 'utf8');
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: repo, stdio: 'pipe' });
  assert.equal(fs.readFileSync(path.join(repo, 'site-src/lastmod.json'), 'utf8'), before);
  assert.equal(read('sitemap.xml'), xml);
});

test('_headers: pages revalidate, fingerprinted assets are immutable per file without splat (EV-PAGE-46..48)', () => {
  const h = read('_headers');
  assert.doesNotMatch(h, /^\/assets\/\*/m, 'no /assets/* splat rule');
  const files = fs.readdirSync(path.join(site, 'assets'));
  assert.ok(files.length >= 10);
  for (const f of files) {
    assert.ok(h.includes(`/assets/${f}\n  Cache-Control: public, max-age=31536000, immutable`), `missing immutable rule for ${f}`);
  }
  for (const p of ['/', '/explore/*', '/cases/*', '/case/*', '/quiz/*', '/family/*', '/model/*', '/citations/*', '/citation/*', '/about/*']) {
    assert.ok(h.includes(`${p}\n  Cache-Control: max-age=0, must-revalidate, public`), `missing page rule for ${p}`);
  }
  const ruleCount = h.split(/\r?\n/).filter(l => l.trim() && !/^\s/.test(l) && !l.trim().startsWith('#')).length;
  assert.ok(ruleCount <= 100, `Cloudflare _headers limit is 100 rules, got ${ruleCount}`);
});

test('first paint: theme script precedes stylesheet, self-hosted fonts only, no font-display swap (EV-PAGE-53..56)', () => {
  const h = read('index.html');
  assert.ok(h.indexOf('/assets/theme.') < h.indexOf('rel="stylesheet"'), 'theme.js must precede stylesheet');
  assert.match(h, /<script src="\/assets\/theme\.[0-9a-f]{8}\.js"><\/script>/);
  assert.match(h, /<link rel="stylesheet" href="\/assets\/site\.[0-9a-f]{8}\.css">/);
  assert.doesNotMatch(h, /fonts\.googleapis\.com/i);

  const css = fs.readFileSync(walk(path.join(site, 'assets')).find(f => f.endsWith('.css')), 'utf8');
  assert.doesNotMatch(css, /font-display\s*:\s*swap/i, 'EV-PAGE-55 forbids font-display: swap');
  assert.ok([...css.matchAll(/url\(([^)]*)\)/g)].every(m => /^\/assets\/[\w-]+\.[0-9a-f]{8}\.woff2$/.test(m[1])), 'only self-hosted fingerprinted woff2 fonts');
});

test('readable typography & 44px controls floor (EV-PAGE-59, EV-PAGE-60)', () => {
  const rawCss = fs.readFileSync(walk(path.join(site, 'assets')).find(f => f.endsWith('.css')), 'utf8');
  // CM-LOOK-24 rules the footer's closing lines at 13.5px, under the 16px
  // floor: that one block is excepted from the scan and pinned here instead.
  const footLines = rawCss.match(/\.foot-lines\{[^}]*\}/);
  assert.ok(footLines && /font-size:13\.5px/.test(footLines[0]), 'CM-LOOK-24: closing lines stand at 13.5px');
  const css = rawCss.replace(/\.foot-lines\{[^}]*\}/, '');
  assert.match(css, /body\{[^}]*line-height:1\.5[;}]/);
  assert.match(css, /(^|[}\n])p\{margin:0 0 1em\}/);
  assert.match(css, /min-height:44px/);
  for (const m of css.matchAll(/font-size:\s*([\d.]+)(rem|px|em)/g)) {
    const px = m[2] === 'px' ? +m[1] : +m[1] * 16;
    assert.ok(px >= 16, `font-size ${m[0]} is under 16px`);
  }
});

test('every page title is unique and fits in 30 characters (EV-PAGE-75, EV-PAGE-76)', () => {
  const seen = new Set();
  for (const f of pageFiles()) {
    const t = fs.readFileSync(f, 'utf8').match(/<title>([^<]+)<\/title>/)[1]
      .replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
    assert.ok([...t].length <= 30, `${rel(f)} title exceeds 30 chars (${[...t].length}): ${t}`);
    assert.ok(!seen.has(t), `duplicate title "${t}" on ${rel(f)}`);
    seen.add(t);
  }
});

test('detail pages carry structural breadcrumbs as the first main element (EV-PAGE-61)', () => {
  for (const sample of ['family/basic-services/index.html', 'model/community-land-trusts/index.html', 'case/soviet-gosplan/index.html', 'citation/trekonomics/index.html']) {
    const h = read(sample);
    assert.match(h, /<main class="wrap">\s*<nav class="crumbs" aria-label="Breadcrumb">/, sample);
  }
});

test('docs/words.md lists the product vocabulary (EV-PAGE-99)', () => {
  const w = fs.readFileSync(path.join(repo, 'docs/words.md'), 'utf8');
  for (const word of ['Family', 'Model', 'Case', 'Debate', 'Map', 'Citations', 'Observed', 'Debated', 'Theory', 'Fiction', 'Failed', 'Ended', 'Mixed', 'Active']) {
    assert.match(w, new RegExp(`^- \\*\\*${word}\\*\\*`, 'm'), word);
  }
});

test('header, main, and footer share identical container margins with zero inner max-width prose caps', () => {
  const css = fs.readFileSync(walk(path.join(site, 'assets')).find(f => f.endsWith('.css')), 'utf8');
  // Header, main, and footer must all share --container and --gutter
  assert.match(css, /\.top-inner\{[^}]*max-width:var\(--container\)[^}]*padding:[^;]*var\(--gutter\)/);
  assert.match(css, /\.wrap\{[^}]*max-width:var\(--container\)[^}]*padding:[^;]*var\(--gutter\)/);
  assert.match(css, /\.closing-inner\{[^}]*max-width:var\(--container\)[^}]*padding:[^;]*var\(--gutter\)/);

  // Strip @media (...) headers so only declaration-level max-width properties remain
  const withoutMediaConditions = css.replace(/@media\s*\([^)]*\)/g, '');
  const innerCaps = [...withoutMediaConditions.matchAll(/max-width\s*:\s*([^;}\n]+)/g)]
    .map(m => m[1].trim())
    .filter(val => val !== 'var(--container)');
  assert.deepEqual(innerCaps, [], `Unexpected inner max-width caps causing short wrapping: ${innerCaps.join(', ')}`);

  // No page may re-introduce a .narrow centered wrapper
  for (const f of pageFiles()) {
    const h = fs.readFileSync(f, 'utf8');
    assert.doesNotMatch(h, /class="[^"]*\bnarrow\b/, `${rel(f)} uses .narrow wrapper`);
  }
});
