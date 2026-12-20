// Builds the Econ99 static-first website from data/catalog.json into site/.
// Produces fingerprinted assets, self-hosted fonts, PNG/ICO icons, 1200x630 social splash,
// per-page lastmod.json + sitemap.xml, robots.txt, _headers, and worker/etags.json.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { markPng, encodeIco, splashPng, markSvgString } from './raster.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.env.EA_OUT_DIR || path.join(repo, 'site');
const BASE = (process.env.EA_BASE_URL || 'https://econ99.certifiable.media').replace(/\/$/, '');

const data = JSON.parse(fs.readFileSync(path.join(repo, 'data/catalog.json'), 'utf8'));
const tokens = JSON.parse(fs.readFileSync(path.join(repo, 'design-system/tokens.json'), 'utf8'));

const esc = s => String(s)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;');

const shortDesc = (s, n = 155) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, '') + '…');
const shortTitle = (s, n = 30) => {
  const chars = [...s];
  if (chars.length <= n) return s;
  return chars.slice(0, n - 1).join('').replace(/\s+\S*$/, '').replace(/[\s,;:.-]+$/, '') + '…';
};

const familyById = Object.fromEntries(data.families.map(f => [f.id, f]));
const modelBySlug = Object.fromEntries(data.models.map(m => [m.slug, m]));
const modelsByFamily = Object.fromEntries(data.families.map(f => [f.id, []]));
for (const m of data.models) {
  if (!modelsByFamily[m.family]) throw new Error(`Unknown family "${m.family}" on model "${m.slug}"`);
  modelsByFamily[m.family].push(m);
}

const STATUS_ORDER = { failed: 0, ended: 1, mixed: 2, active: 3 };
const sortedCases = [...data.cases].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.title.localeCompare(b.title));

// Balanced display order for the Real World gallery so the opening screen shows
// thriving systems alongside strained and failed/ended experiments instead of 20 straight collapses.
const balancedCases = (() => {
  const buckets = {
    active: sortedCases.filter(c => c.status === 'active'),
    mixed: sortedCases.filter(c => c.status === 'mixed'),
    ended: sortedCases.filter(c => c.status === 'ended'),
    failed: sortedCases.filter(c => c.status === 'failed'),
  };
  const pattern = ['active', 'mixed', 'active', 'failed', 'active', 'ended'];
  const result = [];
  let idx = 0;
  while (buckets.active.length || buckets.mixed.length || buckets.ended.length || buckets.failed.length) {
    const key = pattern[idx % pattern.length];
    idx++;
    if (buckets[key].length) result.push(buckets[key].shift());
  }
  return result;
})();

const casesByFamily = Object.fromEntries(data.families.map(f => [f.id, []]));
const casesByModel = Object.fromEntries(data.models.map(m => [m.slug, []]));
const caseBySlug = Object.fromEntries(sortedCases.map(c => [c.slug, c]));
for (const c of sortedCases) {
  for (const fid of c.families) {
    if (!casesByFamily[fid]) throw new Error(`Unknown family "${fid}" on case "${c.slug}"`);
    casesByFamily[fid].push(c);
  }
  for (const mslug of (c.models || [])) {
    if (!casesByModel[mslug]) throw new Error(`Unknown model "${mslug}" on case "${c.slug}"`);
    casesByModel[mslug].push(c);
  }
}

const debatesByFamily = Object.fromEntries(data.families.map(f => [f.id, []]));
const debatesByCase = Object.fromEntries(sortedCases.map(c => [c.slug, []]));
for (const d of data.debates) {
  for (const fid of d.families) {
    if (debatesByFamily[fid]) debatesByFamily[fid].push(d);
  }
  for (const cslug of (d.cases || [])) {
    if (debatesByCase[cslug]) debatesByCase[cslug].push(d);
  }
}

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'assets'), { recursive: true });
fs.mkdirSync(path.join(out, 'icons'), { recursive: true });
fs.mkdirSync(path.join(out, 'og'), { recursive: true });
fs.mkdirSync(path.join(out, 'fonts'), { recursive: true });

function writeHashed(name, ext, bufOrText) {
  const buf = Buffer.isBuffer(bufOrText) ? bufOrText : Buffer.from(bufOrText, 'utf8');
  const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8);
  const file = `${name}.${hash}.${ext}`;
  fs.writeFileSync(path.join(out, 'assets', file), buf);
  return '/assets/' + file;
}

// Self-hosted fonts (EV-PAGE-55)
const fontUrl = {};
for (const f of tokens.type.fonts) {
  const buf = fs.readFileSync(path.join(repo, 'design-system', f.file));
  const base = path.basename(f.file, '.woff2');
  fontUrl['/fonts/' + base + '.woff2'] = writeHashed(base, 'woff2', buf);
}
fs.copyFileSync(path.join(repo, 'design-system/fonts/OFL.txt'), path.join(out, 'fonts/OFL.txt'));

// Fingerprinted CSS & JS (EV-PAGE-47, EV-PAGE-54, EV-PAGE-56)
const rawCss = fs.readFileSync(path.join(repo, 'site-src/site.css'), 'utf8')
  .replace(/\/fonts\/[\w-]+\.woff2/g, u => fontUrl[u] || u);
const cssHref = writeHashed('site', 'css', rawCss);
const themeSrc = writeHashed('theme', 'js', fs.readFileSync(path.join(repo, 'site-src/theme.js'), 'utf8'));
const startSrc = writeHashed('start', 'js', fs.readFileSync(path.join(repo, 'site-src/start.js'), 'utf8'));
const homeSrc = writeHashed('home', 'js', fs.readFileSync(path.join(repo, 'site-src/home.js'), 'utf8'));
const casesSrc = writeHashed('cases', 'js', fs.readFileSync(path.join(repo, 'site-src/cases.js'), 'utf8'));
const debatesSrc = writeHashed('debates', 'js', fs.readFileSync(path.join(repo, 'site-src/debates.js'), 'utf8'));
const mapSrc = writeHashed('map', 'js', fs.readFileSync(path.join(repo, 'site-src/map.js'), 'utf8'));

// Icons, manifest, and 1200x630 splash (EV-PAGE-6..12)
const GROUND = tokens.color.tokens.find(t => t.name === 'ground').value.light;
const sizes = { 32: markPng(32), 192: markPng(192), 512: markPng(512) };
const iconSrc = {};
for (const [n, buf] of Object.entries(sizes)) {
  fs.writeFileSync(path.join(out, 'icons', `icon-${n}.png`), buf);
  iconSrc[n] = writeHashed(`icon-${n}`, 'png', buf);
}
const maskHref = writeHashed('icon-maskable-512', 'png', markPng(512, { maskable: true }));
const touchBuf = markPng(180, { rounded: false });
fs.writeFileSync(path.join(out, 'apple-touch-icon.png'), touchBuf);
const touchHref = writeHashed('apple-touch-icon', 'png', touchBuf);

const icoBuf = encodeIco(sizes[32], 32);
fs.writeFileSync(path.join(out, 'favicon.ico'), icoBuf);
const icoHref = writeHashed('favicon', 'ico', icoBuf);

const iconSvg = Buffer.from(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><style>.d{display:none}@media (prefers-color-scheme:dark){.l{display:none}.d{display:inline}}</style>` +
  `<g class="l">${markSvgString('light').replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</g>` +
  `<g class="d">${markSvgString('dark').replace(/^<svg[^>]*>/, '').replace(/<\/svg>$/, '')}</g></svg>\n`
);
fs.writeFileSync(path.join(out, 'icon.svg'), iconSvg);
const svgHref = writeHashed('icon', 'svg', iconSvg);

const manifestBuf = Buffer.from(JSON.stringify({
  id: '/',
  name: data.siteName,
  short_name: 'Econ99',
  start_url: '/',
  display: 'standalone',
  background_color: GROUND,
  theme_color: GROUND,
  icons: [
    { src: iconSrc[192], sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: iconSrc[512], sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: maskHref, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
}, null, 2) + '\n');
fs.writeFileSync(path.join(out, 'manifest.webmanifest'), manifestBuf);
const manifestHref = writeHashed('manifest', 'webmanifest', manifestBuf);

fs.writeFileSync(path.join(out, 'og/splash.png'), splashPng());

const HEADER_MARK = `<span class="mark"><span class="on-light">${markSvgString('light')}</span><span class="on-dark">${markSvgString('dark')}</span></span>`;
const TABS = [
  ['/', 'Start'],
  ['/models/', 'Systems'],
  ['/cases/', 'Stories'],
  ['/debates/', 'Debates'],
  ['/map/', 'Compare'],
];

const urls = [];
const pageHtml = new Map();

function writePage(urlPath, html, { sitemap = true } = {}) {
  const file = urlPath === '/404.html' ? '404.html' : path.join(urlPath.replace(/^\//, ''), 'index.html');
  fs.mkdirSync(path.dirname(path.join(out, file)), { recursive: true });
  fs.writeFileSync(path.join(out, file), html);
  if (sitemap) {
    urls.push(urlPath);
    pageHtml.set(urlPath, html);
  }
}

function breadcrumbs(items) {
  const html = items.map((item, idx) => {
    const isLast = idx === items.length - 1;
    const sep = idx > 0 ? '<span class="sep" aria-hidden="true">/</span>' : '';
    if (isLast) return `${sep}<span class="here" aria-current="page">${esc(item.label)}</span>`;
    return `${sep}<a href="${item.href}">${esc(item.label)}</a>`;
  }).join('');
  return `<nav class="crumbs" aria-label="Breadcrumb">${html}</nav>`;
}

function statusPill(c) {
  return `<span class="status ${c.status}">${esc(c.statusNote)}</span>`;
}

function shapeLegendHtml({ includeBaseline = false } = {}) {
  return `<div class="legend" aria-label="Symbol key">
    <span class="legend-item"><span class="dot diamond targeted" aria-hidden="true"></span> Market tweaks</span>
    <span class="legend-item"><span class="dot circle broader" aria-hidden="true"></span> Ownership &amp; goals</span>
    <span class="legend-item"><span class="dot circle networks" aria-hidden="true"></span> Beyond prices</span>
    <span class="legend-item"><span class="dot speculative" aria-hidden="true"></span> Speculative future</span>
    ${includeBaseline ? '<span class="legend-item"><span style="color:var(--gilt);font-weight:700" aria-hidden="true">⌖</span> Standard capitalism</span>' : ''}
  </div>`;
}

function layout({ title, desc, url, body, current, noindex = false, script = null }) {
  const safeTitle = shortTitle(title, 30);
  const safeDesc = shortDesc(desc, 155);
  const tabsHtml = TABS.map(([href, label]) =>
    `<a href="${href}"${href === current ? ' aria-current="page"' : ''}>${esc(label)}</a>`
  ).join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(safeTitle)}</title>
<meta name="description" content="${esc(safeDesc)}">
${url ? `<link rel="canonical" href="${BASE}${url}">` : ''}${noindex ? '<meta name="robots" content="noindex">' : ''}
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="${GROUND}">
<link rel="icon" type="image/svg+xml" href="${svgHref}">
<link rel="icon" href="${icoHref}" sizes="48x48">
<link rel="icon" type="image/png" sizes="32x32" href="${iconSrc[32]}">
<link rel="apple-touch-icon" href="${touchHref}">
<link rel="manifest" href="${manifestHref}">
${url ? `<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(data.siteName)}">
<meta property="og:locale" content="en_CA">
<meta property="og:title" content="${esc(safeTitle)}">
<meta property="og:description" content="${esc(safeDesc)}">
<meta property="og:url" content="${BASE}${url}">
<meta property="og:image" content="${BASE}/og/splash.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Econ99 emblem and comparison coordinate chart">
<meta name="twitter:card" content="summary_large_image">
` : ''}<script src="${themeSrc}"></script>
<link rel="preload" href="${fontUrl['/fonts/plus-jakarta-sans-400.woff2']}" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="${fontUrl['/fonts/fraunces-600.woff2']}" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${cssHref}">
<script async src="/c/c.js"></script>
</head>
<body>
<header class="top">
  <div class="top-inner">
    <a class="brand" href="/">${HEADER_MARK}<span>${esc(data.siteName)}</span></a>
    <nav class="tabs" aria-label="Main">${tabsHtml}</nav>
    <button class="theme" id="theme" type="button" aria-label="Switch between light and dark">&#9680;</button>
  </div>
</header>
<main class="wrap">
${body}
</main>
<footer class="closing">
  <div class="closing-inner">
    <p>${esc(data.siteName)} · As of ${esc(data.asOf)}</p>
    <nav aria-label="Footer">
      <a href="/about/">About</a>
      <a href="/sources/">Sources</a>
    </nav>
  </div>
</footer>
${script ? `<script src="${script}"></script>` : ''}
</body>
</html>
`;
}

// 1. START PAGE (/)
const START_QUESTIONS = [
  {
    label: 'Why is Vienna’s rent so much lower—and why does Stockholm have a long waitlist?',
    picks: ['basic-services', 'land-wealth'],
    cases: ['vienna-public-housing', 'stockholm-housing-queue', 'singapore-public-land'],
    note: 'Put Vienna’s municipal apartments and Singapore’s public land leases beside Stockholm’s rental queues and Burlington’s community land trusts.',
  },
  {
    label: 'What happens when employees own the shop instead of outside investors?',
    picks: ['worker-owned', 'mission-firms'],
    cases: ['mondragon-federation', 'fagor-mondragon', 'patagonia-purpose-trust'],
    note: 'Compare Spain’s Mondragon cooperatives (including its Fagor bankruptcy) with foundation-owned companies like Zeiss, Bosch, and Patagonia.',
  },
  {
    label: 'How can an economy live within nature’s limits?',
    picks: ['ecological-limits', 'shared-commons'],
    cases: ['valencia-water-court', 'amsterdam-doughnut', 'nz-wellbeing-budget'],
    note: 'Look at Amsterdam’s city targets and New Zealand’s repealed Wellbeing Budget next to century-old Swiss pastures and Spain’s water court.',
  },
  {
    label: 'Why did Soviet planning run out of shoes—and can live data do better?',
    picks: ['democratic-planning', 'open-collaboration'],
    cases: ['soviet-gosplan', 'project-cybersyn', 'wikipedia-linux'],
    note: 'Compare Soviet factory quotas and Chile’s telex control room against Wikipedia, Linux, and participatory local budgets.',
  },
  {
    label: 'Who pays for childcare, eldercare, and nursing when markets skip them?',
    picks: ['care-centered', 'basic-services'],
    cases: ['bogota-care-blocks', 'buurtzorg-nursing', 'fureai-kippu'],
    note: 'Explore Bogotá’s walkable Care Blocks, self-managed Dutch nursing teams, and Japan’s eldercare time credits.',
  },
  {
    label: 'Can a town print its own money—or share profits if AI does the work?',
    picks: ['community-finance', 'automated-dividends'],
    cases: ['worgl-scrip', 'swiss-wir-bank', 'alaska-permanent-fund'],
    note: 'Compare Depression-era melting money in Austria and Switzerland’s business clearing bank with Alaska’s oil dividend and AI-trust proposals.',
  },
];

function buildStart() {
  const startPayload = {
    questions: START_QUESTIONS,
    families: data.families.map(f => ({
      id: f.id,
      title: f.title,
      short: f.short,
      oneLine: f.oneLine,
      example: f.example,
      scores: f.scores,
    })),
    cases: sortedCases.map(c => ({ slug: c.slug, title: c.title })),
  };

  const qButtons = START_QUESTIONS.map((q, idx) =>
    `<button type="button" class="question-btn" data-question-idx="${idx}" aria-pressed="${idx === 0 ? 'true' : 'false'}"><span>${esc(q.label)}</span><span class="question-arrow" aria-hidden="true">▾</span></button>`
  ).join('');

  const noScriptLinks = START_QUESTIONS.map(q =>
    `<li class="src-item"><strong>${esc(q.label)}</strong><br>${q.picks.map(fid => `<a href="/family/${fid}/">${esc(familyById[fid].title)}</a>`).join(' · ')}</li>`
  ).join('');

  const body = `<div class="narrow">
  <div class="col">
    <h1>There are more than two ways to run an economy</h1>
    <p class="lede">Most arguments get stuck on capitalism versus state communism. Explore how societies organize ownership, work, housing, and care—paired with real places that tried them, including the ones that broke.</p>
  </div>

  <section class="group-block col">
    <h2>Start with a question you care about</h2>
    <p class="muted">Pick any question below to see which families tackle it and which real places put it to the test.</p>
    <div class="grid-2 jsonly jsonly-grid">${qButtons}</div>
    <div id="question-result" class="question-result hidden" aria-live="polite"></div>
    <noscript>
      <ul class="list-clean">${noScriptLinks}</ul>
    </noscript>
  </section>

  <section class="group-block col" id="capitalism-baseline">
    <h2>Flip the rules of standard capitalism</h2>
    <p class="muted">Every system here tweaks—or replaces—at least one of these everyday rules. Tap any rule to flip it and see which families change it.</p>
    <div class="facts-dl">
      <button type="button" class="rule-btn" data-rule-flip="ownership" aria-pressed="false">
        <div class="rule-btn-top"><div class="fact-head" style="margin:0"><span class="step-num">01</span><span class="fact-label">Ownership</span></div><span class="rule-state" data-rule-state>Standard</span></div>
        <span>Private owners and shareholders hold land, factories, and firms.</span>
      </button>
      <button type="button" class="rule-btn" data-rule-flip="decisions" aria-pressed="false">
        <div class="rule-btn-top"><div class="fact-head" style="margin:0"><span class="step-num">02</span><span class="fact-label">Decisions</span></div><span class="rule-state" data-rule-state>Standard</span></div>
        <span>Competitive prices and expected profit steer what gets built.</span>
      </button>
      <button type="button" class="rule-btn" data-rule-flip="work" aria-pressed="false">
        <div class="rule-btn-top"><div class="fact-head" style="margin:0"><span class="step-num">03</span><span class="fact-label">Work</span></div><span class="rule-state" data-rule-state>Standard</span></div>
        <span>Most adults work for a wage paid before goods are sold.</span>
      </button>
      <button type="button" class="rule-btn" data-rule-flip="growth" aria-pressed="false">
        <div class="rule-btn-top"><div class="fact-head" style="margin:0"><span class="step-num">04</span><span class="fact-label">Growth</span></div><span class="rule-state" data-rule-state>Standard</span></div>
        <span>Loans, pensions, and public budgets assume steady expansion.</span>
      </button>
    </div>
    <div id="rule-flip-result" class="question-result hidden" aria-live="polite"></div>
    <p class="muted" style="margin-top:0.85rem"><a href="/about/#capitalism-baseline">Why capitalism spread so far—and the shared rules already hiding inside everyday life →</a></p>
  </section>

  <div class="cta-bar col">
    <a class="btn primary" href="/models/">Explore all systems →</a>
    <a class="btn" href="/cases/">Browse real-world stories →</a>
    <button type="button" class="btn jsonly" id="start-surprise">Surprise me ↻</button>
  </div>
  </div>
  <script type="application/json" id="start-data">${JSON.stringify(startPayload).replace(/<\/script/gi, '<\\/script')}</script>`;

  writePage('/', layout({
    title: 'Start',
    desc: `${data.siteName} — a plain-English field guide to economic systems, real-world experiments, and open debates alongside standard capitalism.`,
    url: '/',
    body,
    current: '/',
    script: startSrc,
  }));
}

// 1B. SYSTEMS DIRECTORY (/models/)
function buildModelsDirectory() {
  const groupHtml = data.groups.map(g => {
    const fams = data.families.filter(f => f.group === g.id);
    const cards = fams.map(f => {
      const ms = modelsByFamily[f.id];
      const cs = casesByFamily[f.id];
      const haystack = [f.title, f.oneLine, f.example, f.formalTerms, ...ms.map(m => `${m.title} ${m.mechanism} ${m.originators}`)].join(' ');
      const miniModels = ms.map(m => ({ s: m.slug, t: m.title, h: `${m.mechanism} ${m.originators}` }));
      const dotClass = f.shape === 'speculative' ? 'dot speculative' : `dot ${f.shape} ${f.group}`;
      return `<article class="card" data-family-card data-haystack="${esc(haystack)}" data-models="${esc(JSON.stringify(miniModels))}">
        <div>
          <div class="card-title-row"><span class="${dotClass}" aria-hidden="true"></span><h3><a class="card-heading-link" href="/family/${f.id}/">${esc(f.title)}</a></h3></div>
          <p>${esc(f.oneLine)}</p>
          <p class="quote-bar">${esc(f.example)}</p>
          <div class="model-matches hidden" data-model-matches></div>
        </div>
        <div class="card-foot">
          <span class="muted">${ms.length} models · ${cs.length} stories</span>
          <a class="card-link" href="/family/${f.id}/">${esc(f.short)} →</a>
        </div>
      </article>`;
    }).join('');
    return `<section class="group-block" data-group-block>
      <div class="group-head">
        <h2>${esc(g.title)}</h2>
        <p class="muted">${esc(g.desc)}</p>
      </div>
      <div class="grid-3">${cards}</div>
    </section>`;
  }).join('');

  const allModelsHtml = data.models.map(m => {
    const f = familyById[m.family];
    const hay = `${m.title} ${m.mechanism} ${m.originators} ${m.maturity} ${f.title}`;
    return `<article class="card" data-model-card data-href="/model/${m.slug}/" data-haystack="${esc(hay)}">
      <div>
        <p class="meta-line"><a href="/family/${f.id}/">${esc(f.short)}</a> · ${esc(m.maturity)}</p>
        <h3><a class="card-heading-link" href="/model/${m.slug}/">${esc(m.title)}</a></h3>
        <p>${esc(m.mechanism)}</p>
      </div>
      <div class="card-foot">
        <a class="card-link" href="/model/${m.slug}/">Read model →</a>
      </div>
    </article>`;
  }).join('');

  const body = `<div class="col">
    <h1>Systems</h1>
    <p class="lede">Ways societies organize work, land, money, and care—arranged from small tweaks inside everyday markets to systems that move beyond prices.</p>
  </div>
  <div class="search-bar jsonly jsonly-flex">
    <div class="seg" role="group" aria-label="Browse view">
      <button type="button" data-systems-view="families" aria-pressed="true">By family</button>
      <button type="button" data-systems-view="models" aria-pressed="false">All models</button>
    </div>
    <label class="sr" for="home-search">Search systems or models</label>
    <input class="input" id="home-search" type="search" placeholder="Search systems, models, or places (try housing, Patagonia, WIR Bank, kidneys)..." autocomplete="off">
    <button type="button" class="btn" id="systems-surprise">Surprise me ↻</button>
    <span class="muted" id="home-search-status" aria-live="polite"></span>
  </div>
  ${shapeLegendHtml()}
  <p id="home-search-empty" class="panel hidden">Nothing matches that search. Clear the filter to browse all systems.</p>
  <div id="view-families">${groupHtml}</div>
  <div id="view-all-models" class="grid-3 hidden">${allModelsHtml}</div>`;

  writePage('/models/', layout({
    title: 'Systems',
    desc: `${data.siteName} — browse economic families and individual models for organizing work, land, money, and care alongside standard capitalism.`,
    url: '/models/',
    body,
    current: '/models/',
    script: homeSrc,
  }));
}

// 2. FAMILY PAGES (/family/<slug>/)
function buildFamilies() {
  for (const f of data.families) {
    const ms = modelsByFamily[f.id];
    const cs = casesByFamily[f.id];
    const ds = debatesByFamily[f.id];
    const group = data.groups.find(g => g.id === f.group);

    const modelCards = ms.map(m => `<article class="card">
      <div>
        <h3><a class="card-heading-link" href="/model/${m.slug}/">${esc(m.title)}</a></h3>
        <p>${esc(m.mechanism)}</p>
        <p class="muted">${esc(m.maturity)}</p>
      </div>
      <div class="card-foot">
        <a class="card-link" href="/model/${m.slug}/">Read model →</a>
      </div>
    </article>`).join('');

    const caseCards = cs.map(c => `<article class="card">
      <div>
        <p class="meta-line">${esc(c.where)} · ${esc(c.years)}</p>
        <p>${statusPill(c)}</p>
        <h3><a class="card-heading-link" href="/case/${c.slug}/">${esc(c.title)}</a></h3>
        <p>${esc(c.summary)}</p>
      </div>
      <div class="card-foot">
        <a class="card-link" href="/case/${c.slug}/">Read story →</a>
      </div>
    </article>`).join('');

    const debateLinks = ds.length ? `<section class="group-block col">
      <h2>Related debates</h2>
      <ul class="list-clean">
        ${ds.map(d => `<li class="src-item"><a href="/debates/#${d.slug}">${esc(d.title)}</a></li>`).join('')}
      </ul>
    </section>` : '';

    const body = `${breadcrumbs([{ label: 'Systems', href: '/models/' }, { label: f.title }])}
    <div class="col">
      <p class="meta-line">${esc(group.title)}</p>
      <h1>${esc(f.title)}</h1>
      <p class="lede">${esc(f.oneLine)}</p>
      <div class="action-row">
        <a class="btn" href="/map/?pick=${f.id}">Plot on Compare →</a>
        <a class="btn" href="/cases/?family=${f.id}">Filter Real World stories →</a>
      </div>
      <div class="panel">
        <h2>How daily life works</h2>
        <p>${esc(f.dailyLife)}</p>
      </div>
    </div>

    <section class="group-block">
      <h2>Models in this family</h2>
      <div class="grid-2">${modelCards}</div>
    </section>

    <section class="group-block col">
      <h2>Which capitalist rules change</h2>
      <div class="facts-dl">
        <div class="fact-box"><div class="fact-head"><span class="step-num">01</span><span class="fact-label">Ownership</span></div><p>${esc(f.rulesChanged.ownership)}</p></div>
        <div class="fact-box"><div class="fact-head"><span class="step-num">02</span><span class="fact-label">Decisions</span></div><p>${esc(f.rulesChanged.decisions)}</p></div>
        <div class="fact-box"><div class="fact-head"><span class="step-num">03</span><span class="fact-label">Work</span></div><p>${esc(f.rulesChanged.work)}</p></div>
        <div class="fact-box"><div class="fact-head"><span class="step-num">04</span><span class="fact-label">Growth</span></div><p>${esc(f.rulesChanged.growth)}</p></div>
      </div>
    </section>

    <section class="group-block">
      <h2>What holds up vs. what breaks</h2>
      <div class="grid-2">
        <div class="panel">
          <h3>What works in practice</h3>
          <p>${esc(f.works)}</p>
        </div>
        <div class="panel">
          <h3>Where it runs into trouble</h3>
          <p>${esc(f.breaks)}</p>
        </div>
      </div>
    </section>

    <section class="group-block">
      <h2>Real-world stories</h2>
      <div class="grid-2">${caseCards}</div>
    </section>

    ${debateLinks}

    <section class="group-block col">
      <h2>What economists call this</h2>
      <p class="muted">${esc(f.formalTerms)}</p>
    </section>`;

    writePage(`/family/${f.id}/`, layout({
      title: f.title,
      desc: f.oneLine,
      url: `/family/${f.id}/`,
      body,
      current: '/models/',
    }));
  }
}

// 3. INDIVIDUAL MODEL PAGES (/model/<slug>/)
function buildModels() {
  for (const m of data.models) {
    const f = familyById[m.family];
    const cs = casesByModel[m.slug] || [];
    const peers = modelsByFamily[f.id].filter(o => o.slug !== m.slug);

    const casesSection = cs.length
      ? `<section class="group-block">
          <h2>Real-world stories</h2>
          <div class="grid-2">
            ${cs.map(c => `<article class="card">
              <div>
                <p class="meta-line">${esc(c.where)} · ${esc(c.years)}</p>
                <p>${statusPill(c)}</p>
                <h3><a class="card-heading-link" href="/case/${c.slug}/">${esc(c.title)}</a></h3>
                <p>${esc(c.summary)}</p>
              </div>
              <div class="card-foot"><a class="card-link" href="/case/${c.slug}/">Read story →</a></div>
            </article>`).join('')}
          </div>
        </section>`
      : `<section class="group-block col">
          <h2>Real-world stories</h2>
          <p class="panel muted">No full-scale real-world trial matches this exact blueprint yet. Explore related stories across <a href="/family/${f.id}/">${esc(f.title)}</a>.</p>
        </section>`;

    const body = `${breadcrumbs([
      { label: 'Systems', href: '/models/' },
      { label: f.title, href: `/family/${f.id}/` },
      { label: m.title },
    ])}
    <div class="col">
      <p class="meta-line">Family: <a href="/family/${f.id}/">${esc(f.title)}</a> · ${esc(m.maturity)}</p>
      <h1>${esc(m.title)}</h1>
      <div class="panel">
        <h2>How it works</h2>
        <p>${esc(m.mechanism)}</p>
      </div>
      <div class="facts-dl">
        <div class="fact-box"><div class="fact-label">Who dreamed it up</div><p>${esc(m.originators)}</p></div>
        <div class="fact-box"><div class="fact-label">The catch</div><p>${esc(m.limits)}</p></div>
      </div>
    </div>

    ${casesSection}

    ${peers.length ? `<section class="group-block col">
      <h2>Other models in ${esc(f.title)}</h2>
      <ul class="list-clean">
        ${peers.map(p => `<li class="src-item"><a href="/model/${p.slug}/">${esc(p.title)}</a> — ${esc(p.maturity)}</li>`).join('')}
      </ul>
    </section>` : ''}`;

    writePage(`/model/${m.slug}/`, layout({
      title: m.title,
      desc: `${m.mechanism} (${f.title}).`,
      url: `/model/${m.slug}/`,
      body,
      current: '/models/',
    }));
  }
}

// 4. REAL WORLD DIRECTORY (/cases/) & INDIVIDUAL CASE PAGES (/case/<slug>/)
function buildCases() {
  const counts = {
    all: sortedCases.length,
    failed: sortedCases.filter(c => c.status === 'failed').length,
    ended: sortedCases.filter(c => c.status === 'ended').length,
    mixed: sortedCases.filter(c => c.status === 'mixed').length,
    active: sortedCases.filter(c => c.status === 'active').length,
  };
  const regions = [...new Set(sortedCases.map(c => c.region))].sort();
  const topics = [...new Set(sortedCases.map(c => c.topic))].sort();

  const cards = balancedCases.map(c => {
    const fams = c.families.map(id => familyById[id]?.short || id).join(', ');
    const hay = `${c.title} ${c.where} ${c.region} ${c.topic} ${c.statusNote} ${c.summary} ${fams}`;
    return `<article class="card" data-case-card data-href="/case/${c.slug}/" data-status="${c.status}" data-families="${esc(c.families.join(','))}" data-region="${esc(c.region)}" data-topic="${esc(c.topic)}" data-haystack="${esc(hay)}">
      <div>
        <p class="meta-line">${esc(c.where)} · ${esc(c.years)}</p>
        <p>${statusPill(c)}</p>
        <h3><a class="card-heading-link" href="/case/${c.slug}/">${esc(c.title)}</a></h3>
        <p>${esc(c.summary)}</p>
      </div>
      <div class="card-foot">
        <span class="muted">${esc(fams)}</span>
        <a class="card-link" href="/case/${c.slug}/">Read story →</a>
      </div>
    </article>`;
  }).join('');

  const body = `<div class="col">
    <h1>Stories</h1>
    <p class="lede">Ideas look tidy on paper. See what actually happened when cities, villages, and countries tried them—from centuries-old commons to modern collapses and waitlists.</p>
  </div>
  <div class="panel jsonly">
    <div class="chips" role="group" aria-label="Filter by outcome (worst to best)">
      <button class="chip" type="button" data-filter-status="all" aria-pressed="true">All (${counts.all})</button>
      <button class="chip" type="button" data-filter-status="failed" aria-pressed="false">Failed (${counts.failed})</button>
      <button class="chip" type="button" data-filter-status="ended" aria-pressed="false">Ended (${counts.ended})</button>
      <button class="chip" type="button" data-filter-status="mixed" aria-pressed="false">Mixed (${counts.mixed})</button>
      <button class="chip" type="button" data-filter-status="active" aria-pressed="false">Active (${counts.active})</button>
    </div>
    <div class="search-bar" style="margin:0.75rem 0 0">
      <label class="sr" for="cases-search">Search stories</label>
      <input class="input" id="cases-search" type="search" placeholder="Search places or stories (e.g. Vienna, Gosplan, WIR, Valencia)..." autocomplete="off">
      <label class="sr" for="cases-family">Filter by family</label>
      <select class="select" id="cases-family">
        <option value="all">All families</option>
        ${data.families.map(f => `<option value="${f.id}">${esc(f.short)}</option>`).join('')}
      </select>
      <label class="sr" for="cases-topic">Filter by topic</label>
      <select class="select" id="cases-topic">
        <option value="all">All topics</option>
        ${topics.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')}
      </select>
      <label class="sr" for="cases-region">Filter by region</label>
      <select class="select" id="cases-region">
        <option value="all">All regions</option>
        ${regions.map(r => `<option value="${esc(r)}">${esc(r)}</option>`).join('')}
      </select>
    </div>
    <div class="action-row">
      <span class="muted" id="cases-count" aria-live="polite"></span>
      <button type="button" class="btn" data-cases-reset>Reset filters</button>
      <button type="button" class="btn" id="cases-surprise">Surprise me ↻</button>
    </div>
  </div>
  <div id="cases-empty" class="panel hidden">
    <p>No stories match those filters.</p>
    <button type="button" class="btn" data-cases-reset>Reset filters</button>
  </div>
  <div class="grid-2">${cards}</div>
  <div id="cases-more-wrap" class="pager-bar jsonly hidden">
    <button type="button" class="btn primary" id="cases-more">Show more</button>
    <button type="button" class="btn" id="cases-all">Show all</button>
  </div>`;

  writePage('/cases/', layout({
    title: 'Stories',
    desc: 'Real-world stories of cities, cooperatives, commons, and states testing alternatives to standard capitalism—including failures, waitlists, and repeals.',
    url: '/cases/',
    body,
    current: '/cases/',
    script: casesSrc,
  }));

  for (const c of sortedCases) {
    const fams = c.families.map(id => familyById[id]).filter(Boolean);
    const mods = (c.models || []).map(slug => modelBySlug[slug]).filter(Boolean);
    const ds = debatesByCase[c.slug] || [];
    const related = balancedCases.filter(o => o.slug !== c.slug && o.families.some(fid => c.families.includes(fid))).slice(0, 4);

    const caseBody = `${breadcrumbs([{ label: 'Stories', href: '/cases/' }, { label: c.title }])}
    <div class="col">
      <p class="meta-line">${esc(c.where)} · ${esc(c.years)} · ${esc(c.topic)}</p>
      <p>${statusPill(c)}</p>
      <h1>${esc(c.title)}</h1>
      <p class="lede">${esc(c.summary)}</p>
    </div>

    <div class="grid-2 group-block">
      <div class="panel">
        <h2>What worked</h2>
        <p>${esc(c.worked)}</p>
      </div>
      <div class="panel">
        <h2>The catch</h2>
        <p>${esc(c.catch)}</p>
      </div>
    </div>

    <div class="col">
      <div class="facts-dl">
        <div class="fact-box">
          <div class="fact-label">Related systems</div>
          <p>${fams.map(f => `<a href="/family/${f.id}/">${esc(f.title)}</a>`).join(' · ')}</p>
          ${mods.length ? `<p class="muted">Models: ${mods.map(m => `<a href="/model/${m.slug}/">${esc(m.title)}</a>`).join(' · ')}</p>` : ''}
        </div>
        <div class="fact-box">
          <div class="fact-label">Verified source</div>
          <p><a href="${esc(c.sourceUrl)}" target="_blank" rel="noopener">${esc(c.sourceName)}</a></p>
        </div>
      </div>
    </div>

    ${ds.length ? `<section class="group-block col">
      <h2>Debates where this story comes up</h2>
      <ul class="list-clean">
        ${ds.map(d => `<li class="src-item"><a href="/debates/#${d.slug}">${esc(d.title)}</a></li>`).join('')}
      </ul>
    </section>` : ''}

    ${related.length ? `<section class="group-block">
      <h2>More stories in this family</h2>
      <div class="grid-2">
        ${related.map(r => `<article class="card">
          <div>
            <p class="meta-line">${esc(r.where)} · ${esc(r.years)}</p>
            <p>${statusPill(r)}</p>
            <h3><a class="card-heading-link" href="/case/${r.slug}/">${esc(r.title)}</a></h3>
            <p>${esc(r.summary)}</p>
          </div>
          <div class="card-foot"><a class="card-link" href="/case/${r.slug}/">Read story →</a></div>
        </article>`).join('')}
      </div>
    </section>` : ''}`;

    writePage(`/case/${c.slug}/`, layout({
      title: c.title,
      desc: `${c.statusNote} (${c.where}, ${c.years}): ${c.summary}`,
      url: `/case/${c.slug}/`,
      body: caseBody,
      current: '/cases/',
    }));
  }
}

// 5. DEBATES PAGE (/debates/)
function buildDebates() {
  const payload = {
    total: data.debates.length,
    families: data.families.map(f => ({ id: f.id, title: f.title, oneLine: f.oneLine })),
  };

  const blocks = data.debates.map(d => {
    const fams = d.families.map(id => familyById[id]).filter(Boolean);
    const storyPills = (d.cases || []).map(slug => caseBySlug[slug]).filter(Boolean).map(c =>
      `<a class="story-pill" href="/case/${c.slug}/">${esc(c.title)}</a>`
    ).join('');

    return `<article class="panel" id="${esc(d.slug)}">
      <h2>${esc(d.title)}</h2>
      <div class="grid-2">
        <div class="fact-box">
          <div class="fact-label">${esc(d.sideA.stance)}</div>
          <p>${esc(d.sideA.text)}</p>
          <p class="debate-voices">Key voices: ${esc(d.sideA.label)}</p>
        </div>
        <div class="fact-box">
          <div class="fact-label">${esc(d.sideB.stance)}</div>
          <p>${esc(d.sideB.text)}</p>
          <p class="debate-voices">Key voices: ${esc(d.sideB.label)}</p>
        </div>
      </div>
      <p style="margin-top:1rem"><strong>What we still don’t know:</strong> ${esc(d.openQuestion)}</p>
      ${storyPills ? `<div class="story-row"><span class="muted">Real-world stories:</span> ${storyPills}</div>` : ''}
      <p class="muted">Systems involved: ${fams.map(f => `<a href="/family/${f.id}/">${esc(f.title)}</a>`).join(' · ')}</p>
      <div class="debate-lean jsonly jsonly-flex">
        <span class="muted">Where do you lean?</span>
        <div class="chips" style="margin:0" role="group" aria-label="Your view on ${esc(d.title)}">
          <button type="button" class="chip" data-debate-slug="${esc(d.slug)}" data-debate-pick="a" aria-pressed="false">Lean first side</button>
          <button type="button" class="chip" data-debate-slug="${esc(d.slug)}" data-debate-pick="mix" aria-pressed="false">Mix both</button>
          <button type="button" class="chip" data-debate-slug="${esc(d.slug)}" data-debate-pick="b" aria-pressed="false">Lean second side</button>
        </div>
      </div>
    </article>`;
  }).join('');

  const body = `<div class="narrow">
    <h1>Debates</h1>
    <p class="lede">Big economic arguments with real evidence on both sides and no neat referee’s verdict. Tap where you lean on any debate to see which systems fit your instincts.</p>
    <div id="debate-summary" class="question-result hidden" aria-live="polite" style="margin-bottom:1.5rem"></div>
    ${blocks}
  </div>
  <script type="application/json" id="debates-data">${JSON.stringify(payload).replace(/<\/script/gi, '<\\/script')}</script>`;

  writePage('/debates/', layout({
    title: 'Debates',
    desc: 'Open economic debates with plain-English positions, named scholars on both sides, and real-world counterexamples.',
    url: '/debates/',
    body,
    current: '/debates/',
    script: debatesSrc,
  }));
}

// 6. COMPARE PAGE (/map/)
function buildMap() {
  const payload = {
    axes: data.axes,
    baseline: data.baseline,
    families: data.families.map(f => ({
      id: f.id,
      title: f.title,
      short: f.short,
      group: f.group,
      shape: f.shape,
      oneLine: f.oneLine,
      example: f.example,
      scores: f.scores,
      modelCount: modelsByFamily[f.id].length,
    })),
  };

  const pad = { l: 56, r: 30, t: 30, b: 56 };
  const W = 680, H = 440, pw = W - pad.l - pad.r, ph = H - pad.t - pad.b;
  const sx = v => pad.l + (v / 10) * pw;
  const sy = v => pad.t + ph - (v / 10) * ph;

  const grid = [0, 2, 4, 6, 8, 10].map(v =>
    `<line x1="${sx(v)}" y1="${pad.t}" x2="${sx(v)}" y2="${pad.t + ph}" stroke="var(--line)" stroke-width="1" opacity="0.6"/>` +
    `<line x1="${pad.l}" y1="${sy(v)}" x2="${pad.l + pw}" y2="${sy(v)}" stroke="var(--line)" stroke-width="1" opacity="0.6"/>`
  ).join('');

  const dotColor = f => f.shape === 'speculative' ? 'var(--dot-spec)' : `var(--dot-${f.group})`;
  const basePoint = `<g class="plot-point" data-point="${data.baseline.id}" tabindex="0" role="button" aria-label="${esc(data.baseline.title)}" transform="translate(${sx(data.baseline.scores.markets)},${sy(data.baseline.scores.owners)})">
    <circle class="ring" r="14" fill="none" stroke="var(--gilt)" stroke-width="2"/>
    <circle r="6" fill="none" stroke="var(--gilt)" stroke-width="2"/>
    <line x1="-10" y1="0" x2="10" y2="0" stroke="var(--gilt)" stroke-width="1.6"/>
    <line x1="0" y1="-10" x2="0" y2="10" stroke="var(--gilt)" stroke-width="1.6"/>
    <text y="-15" text-anchor="middle" fill="var(--ink)" font-size="13" font-weight="600">${esc(data.baseline.title)}</text>
  </g>`;

  const famPoints = data.families.map(f => {
    const col = dotColor(f);
    const marker = f.shape === 'diamond'
      ? `<rect x="-6" y="-6" width="12" height="12" transform="rotate(45)" fill="${col}"/>`
      : f.shape === 'speculative'
        ? `<circle r="7" fill="var(--surface)" stroke="${col}" stroke-width="2" stroke-dasharray="3 2"/>`
        : `<circle r="7" fill="${col}"/>`;
    return `<g class="plot-point${f.id === 'worker-owned' ? ' is-active' : ''}" data-point="${f.id}" tabindex="0" role="button" aria-label="${esc(f.title)}" transform="translate(${sx(f.scores.markets)},${sy(f.scores.owners)})">
      <circle class="ring" r="13" fill="none" stroke="${col}" stroke-width="2"/>
      ${marker}
      <text y="-14" text-anchor="middle" fill="var(--ink)" font-size="13">${esc(f.short)}</text>
    </g>`;
  }).join('');

  const tableRows = [data.baseline, ...data.families].map(item => {
    const isBase = item.id === data.baseline.id;
    const labelCell = isBase
      ? `<strong>${esc(item.title)}</strong>`
      : `<a href="/family/${item.id}/">${esc(item.title)}</a>`;
    return `<tr data-row-id="${esc(item.id)}">
      <td>${labelCell}</td>
      ${data.axes.map(ax => `<td data-label="${esc(ax.name)}">${item.scores[ax.id]}</td>`).join('')}
    </tr>`;
  }).join('');

  const body = `<div class="col">
    <h1>Compare</h1>
    <p class="lede">Every dot is a rough 0–10 judgment call, not a lab measurement. Pick a question preset, swap the axes, or click any dot—including standard capitalism—to compare two systems side by side.</p>
  </div>

  <div class="panel jsonly">
    <div class="chips" role="group" aria-label="Comparison presets">
      <button class="chip" type="button" data-preset="markets_owners" aria-pressed="true">Who owns it vs. markets or shared rules</button>
      <button class="chip" type="button" data-preset="local_proven" aria-pressed="false">Local vs. national—and has it worked?</button>
      <button class="chip" type="button" data-preset="growth_tech" aria-pressed="false">Ecological limits vs. reliance on tech</button>
    </div>
    <div class="search-bar" style="margin:0.75rem 0 0">
      <label for="axis-x">Horizontal</label>
      <select class="select" id="axis-x">${data.axes.map(a => `<option value="${a.id}"${a.id === 'markets' ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
      <label for="axis-y">Vertical</label>
      <select class="select" id="axis-y">${data.axes.map(a => `<option value="${a.id}"${a.id === 'owners' ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
    </div>
  </div>

  <div class="map-layout">
    <div class="panel">
      ${shapeLegendHtml({ includeBaseline: true })}
      <div class="map-svg-wrap">
        <svg id="compare-svg" class="map-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Comparison chart of economic families and standard capitalism">
          <g>${grid}</g>
          <text id="x-low" x="${pad.l}" y="${H - 14}" text-anchor="start" fill="var(--muted)" font-size="13">← Mostly markets</text>
          <text id="x-high" x="${pad.l + pw}" y="${H - 14}" text-anchor="end" fill="var(--muted)" font-size="13">Shared or planned →</text>
          <text id="y-high" x="${pad.l + 6}" y="${pad.t - 10}" text-anchor="start" fill="var(--muted)" font-size="13">↑ Workers, communities, or public</text>
          <text id="y-low" x="${pad.l + 6}" y="${pad.t + ph - 8}" text-anchor="start" fill="var(--muted)" font-size="13">↓ Private investors</text>
          ${basePoint}
          ${famPoints}
        </svg>
      </div>
      <p id="map-takeaway" class="map-takeaway">Notice the wide middle ground: mission-locked firms, worker co-ops, and land-value capture keep everyday markets while changing who owns the business or land.</p>
    </div>
    <aside class="panel" id="map-inspector" aria-live="polite">
      <p class="muted">Selected family</p>
      <h2>${esc(familyById['worker-owned'].title)}</h2>
      <p>${esc(familyById['worker-owned'].oneLine)}</p>
      <p><a class="btn primary" href="/family/worker-owned/">Open Worker-owned →</a></p>
    </aside>
  </div>

  <section class="group-block">
    <h2>All scores at a glance (0–10)</h2>
    <p class="muted">Tap any row to highlight that system on the chart above.</p>
    <div class="data-table-wrap">
      <table class="data">
        <thead>
          <tr>
            <th>System or baseline</th>
            ${data.axes.map(ax => `<th>${esc(ax.name)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>
    </div>
  </section>

  <section class="group-block col">
    <h2>How each scale works</h2>
    <ul class="list-clean">
      ${data.axes.map(ax => `<li class="src-item"><strong>${esc(ax.name)}:</strong> ${esc(ax.rubric)}</li>`).join('')}
    </ul>
  </section>
  <script type="application/json" id="map-data">${JSON.stringify(payload)}</script>`;

  writePage('/map/', layout({
    title: 'Compare',
    desc: 'Interactive comparison chart and side-by-side bipolar spectrum view plotting economic systems beside standard capitalism.',
    url: '/map/',
    body,
    current: '/map/',
    script: mapSrc,
  }));
}

// 7. SOURCES REGISTRY (/sources/)
function buildSources() {
  const byUrl = new Map();
  for (const c of sortedCases) {
    if (!byUrl.has(c.sourceUrl)) byUrl.set(c.sourceUrl, { name: c.sourceName, url: c.sourceUrl, cases: [] });
    byUrl.get(c.sourceUrl).cases.push(c);
  }
  const rows = [...byUrl.values()].sort((a, b) => a.name.localeCompare(b.name));

  const body = `<div class="narrow">
    <h1>Sources</h1>
    <p class="lede">Every verified external reference cited across our real-world stories.</p>
    <ol class="list-clean">
      ${rows.map(r => `<li class="src-item">
        <p><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)}</a></p>
        <p class="muted">Cited by: ${r.cases.map(c => `<a href="/case/${c.slug}/">${esc(c.title)}</a>`).join(', ')}</p>
      </li>`).join('')}
    </ol>
  </div>`;

  writePage('/sources/', layout({
    title: 'Sources',
    desc: 'Verified external sources cited across every real-world story on Econ99.',
    url: '/sources/',
    body,
    current: null,
  }));
}

// 8. ABOUT PAGE (/about/ — EV-PAGE-1..3)
function buildAbout() {
  const body = `<div class="narrow">
    <h1>About ${esc(data.siteName)}</h1>
    <p class="lede">${esc(data.tagline)}</p>
    <p>${esc(data.siteName)} groups economic alternatives into approachable families, pairs each system with real places that tested it (from centuries-old water courts to modern closures and repeals), and lays out the arguments economists still fight over.</p>

    <section class="group-block" id="capitalism-baseline">
      <h2>Why capitalism won the room</h2>
      <div class="panel">
        <p>${esc(data.baseline.whyDominant)}</p>
        <p class="muted">${esc(data.baseline.limits)}</p>
      </div>
      <h3>Shared, non-market economies you already use</h3>
      <div class="facts-dl">
        <div class="fact-box"><div class="fact-label">Household care</div><p>Families divide meals, childcare, and elder support by obligation rather than price—estimated at more than $10 trillion a year worldwide outside GDP.</p></div>
        <div class="fact-box"><div class="fact-label">Public libraries</div><p>Funded through local taxes and free at the counter, circulating one copy of a book or tool across dozens of households.</p></div>
        <div class="fact-box"><div class="fact-label">Wikipedia and open software</div><p>Wikipedia, Linux, and the internet's TCP/IP rules operate under open licenses—though commercial tech firms fund over 80% of Linux kernel development.</p></div>
        <div class="fact-box"><div class="fact-label">Inside big companies</div><p>Inside Walmart and Amazon, software ships stock directly from warehouses to low shelves without internal auctions—yet still relies on outside market prices for supplier contracts, wages, and checkout sales (Ronald Coase; Friedrich Hayek).</p></div>
      </div>
    </section>

    <section class="group-block">
      <h2>How we keep this honest</h2>
      <div class="facts-dl">
        <div class="fact-box"><div class="fact-label">Fair market baseline</div><p>Standard capitalism appears directly on <a href="/">Start</a> and <a href="/map/">Compare</a>, alongside concrete reasons market economies spread worldwide.</p></div>
        <div class="fact-box"><div class="fact-label">Failures shown up front</div><p>Every story in <a href="/cases/">Real World</a> names what worked beside the catch—including collapses, waitlists, and repealed laws.</p></div>
        <div class="fact-box"><div class="fact-label">Named scholars and sources</div><p>Every story cites a public reference in <a href="/sources/">Sources</a>, and <a href="/debates/">Debates</a> credits arguments to named economists and historians.</p></div>
        <div class="fact-box"><div class="fact-label">Fiction kept separate</div><p>Speculative futures stay labeled as conceptual models inside Systems and never appear in Real World.</p></div>
      </div>
    </section>

    <section class="group-block">
      <h2>What we count</h2>
      <p>Each page view records the page address, the referring site's host name, the time, and a coarse location so the owner can see what is read. The counter sets no cookies and stores no visitor internet addresses.</p>
    </section>

    <p><a href="/">Start</a> · <a href="/models/">Systems</a> · <a href="/cases/">Real World</a> · <a href="/sources/">Sources</a></p>
  </div>`;

  writePage('/about/', layout({
    title: 'About',
    desc: `What ${data.siteName} covers, why capitalism spread, and how stories and debates stay balanced.`,
    url: '/about/',
    body,
    current: null,
  }));
}

// 9. 404 PAGE (/404.html — EV-PAGE-24)
function buildNotFound() {
  const body = `<div class="narrow">
    <h1>Not found</h1>
    <p class="lede">There is no page at this address.</p>
    <p><a class="btn primary" href="/">Return to Start</a></p>
  </div>`;
  writePage('/404.html', layout({
    title: 'Not found',
    desc: 'There is no page at this address. Return to the Start page.',
    url: null,
    body,
    current: null,
    noindex: true,
  }), { sitemap: false });
}

buildStart();
buildModelsDirectory();
buildFamilies();
buildModels();
buildCases();
buildDebates();
buildMap();
buildSources();
buildAbout();
buildNotFound();

// Static robots.txt (EV-PAGE-19)
fs.writeFileSync(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${BASE}/sitemap.xml\n`);

// Static _headers (EV-PAGE-46..48, no /assets/* splat rule!)
const pageRule = 'Cache-Control: max-age=0, must-revalidate, public';
const pageRoutes = ['/', '/models/*', '/family/*', '/model/*', '/cases/*', '/case/*', '/debates/*', '/map/*', '/sources/*', '/about/*', '/404.html'];
const assetFiles = fs.readdirSync(path.join(out, 'assets')).sort();
const iconRoutes = ['/icons/*', '/icon.svg', '/favicon.ico', '/apple-touch-icon.png', '/manifest.webmanifest'];
fs.writeFileSync(
  path.join(out, '_headers'),
  pageRoutes.map(p => `${p}\n  ${pageRule}`).join('\n') + '\n' +
  assetFiles.map(f => `/assets/${f}\n  Cache-Control: public, max-age=31536000, immutable`).join('\n') + '\n' +
  iconRoutes.map(p => `${p}\n  ${pageRule}`).join('\n') + '\n' +
  `/og/*\n  Cache-Control: public, max-age=86400\n`
);

// Per-page lastmod.json & sitemap.xml (EV-PAGE-16, EV-PAGE-17, EV-PAGE-20)
const lmFile = process.env.EA_LASTMOD_FILE || path.join(repo, 'site-src/lastmod.json');
const prevLm = fs.existsSync(lmFile) ? JSON.parse(fs.readFileSync(lmFile, 'utf8')) : {};
const today = new Date().toISOString().slice(0, 10);
const nextLm = {};
for (const u of urls) {
  const hash = crypto.createHash('sha1').update(pageHtml.get(u)).digest('hex').slice(0, 12);
  nextLm[u] = prevLm[u]?.hash === hash ? prevLm[u] : { hash, lastmod: today };
}
fs.writeFileSync(lmFile, JSON.stringify(nextLm, null, 2) + '\n');

fs.writeFileSync(
  path.join(out, 'sitemap.xml'),
  '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map(u => `  <url><loc>${BASE}${u}</loc><lastmod>${nextLm[u].lastmod}</lastmod></url>`).join('\n') +
  '\n</urlset>\n'
);

// Pre-computed weak ETags for HTML pages (EV-PAGE-46, kept in worker/etags.json — never published in site/)
const etagMap = {};
for (const u of urls) {
  const file = path.join(out, u.replace(/^\//, ''), 'index.html');
  const sha = crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex').slice(0, 16);
  etagMap[u] = `W/"${sha}"`;
}
fs.writeFileSync(path.join(repo, 'worker/etags.json'), JSON.stringify(etagMap, null, 2) + '\n');

console.log(`Built ${urls.length} static pages (${data.families.length} families, ${data.models.length} models, ${sortedCases.length} cases, ${data.debates.length} debates) into ${path.relative(repo, out)}/`);
