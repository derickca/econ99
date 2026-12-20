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
const modelsByFamily = Object.fromEntries(data.families.map(f => [f.id, []]));
for (const m of data.models) {
  if (!modelsByFamily[m.family]) throw new Error(`Unknown family "${m.family}" on model "${m.slug}"`);
  modelsByFamily[m.family].push(m);
}

const STATUS_ORDER = { failed: 0, ended: 1, mixed: 2, active: 3 };
const STATUS_LABELS = { failed: 'Failed', ended: 'Ended', mixed: 'Mixed', active: 'Active' };
const sortedCases = [...data.cases].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.title.localeCompare(b.title));

const casesByFamily = Object.fromEntries(data.families.map(f => [f.id, []]));
for (const c of sortedCases) {
  for (const fid of c.families) {
    if (!casesByFamily[fid]) throw new Error(`Unknown family "${fid}" on case "${c.slug}"`);
    casesByFamily[fid].push(c);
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
  ['/models/', 'Models'],
  ['/cases/', 'Cases'],
  ['/debates/', 'Debates'],
  ['/map/', 'Map'],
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
      <a href="/debates/">Debates</a>
      <a href="/map/">Map</a>
    </nav>
  </div>
</footer>
${script ? `<script src="${script}"></script>` : ''}
</body>
</html>
`;
}

// 1. START HERE FRONT DOOR (/)
const START_QUESTIONS = [
  {
    label: 'How can cities keep housing and healthcare affordable?',
    picks: ['basic-services', 'land-wealth'],
    note: 'Compare Vienna municipal apartments and Stockholm waiting lists with Singapore 99-year public land leases and Burlington land trusts.',
  },
  {
    label: 'What happens when employees own their workplace?',
    picks: ['worker-owned', 'mission-firms'],
    note: 'Compare Mondragon cooperatives (including its 2013 Fagor bankruptcy) and Yugoslavia with foundation-owned firms like Bosch, Zeiss, and Patagonia.',
  },
  {
    label: 'How can an economy stay within ecological limits?',
    picks: ['ecological-limits', 'shared-commons'],
    note: 'Look at Amsterdam Doughnut budgets and New Zealand’s 2024 Wellbeing Budget repeal alongside 500-year village pastures in Switzerland.',
  },
  {
    label: 'Why did 20th-century planned economies run into shortages?',
    picks: ['democratic-planning', 'worker-owned'],
    note: 'Compare Soviet Gosplan and Tanzania’s Ujamaa against France’s postwar indicative planning, Kerala’s local budgets, and Yugoslavia.',
  },
  {
    label: 'How can societies support childcare and eldercare?',
    picks: ['care-centered', 'basic-services'],
    note: 'See Bogotá walkable Care Blocks, Japan’s eldercare time credits, and Buurtzorg self-managed Dutch nursing teams.',
  },
  {
    label: 'How do local currencies and mutual credit perform?',
    picks: ['community-finance', 'worker-owned'],
    note: 'Compare Switzerland’s 90-year-old WIR mutual-credit bank and Brazil’s Banco Palmas against the Bristol Pound closure (2021) and Wörgl’s 1933 ban.',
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
      modelCount: modelsByFamily[f.id].length,
      caseCount: casesByFamily[f.id].length,
    })),
  };

  const qButtons = START_QUESTIONS.map((q, idx) =>
    `<button type="button" class="question-btn" data-question-idx="${idx}" aria-pressed="false"><span>${esc(q.label)}</span><span class="question-arrow" aria-hidden="true">→</span></button>`
  ).join('');

  const noScriptLinks = START_QUESTIONS.map(q =>
    `<li class="src-item"><strong>${esc(q.label)}</strong><br>${q.picks.map(fid => `<a href="/family/${fid}/">${esc(familyById[fid].title)}</a>`).join(' · ')}</li>`
  ).join('');

  const body = `<div class="narrow">
  <div class="col">
    <h1>How can an economy work for everyone?</h1>
    <p class="lede">Capitalism and state communism are two ways to run an economy. Societies have built and tested dozens more. Start with the four everyday rules of modern capitalism, then pick a question that interests you.</p>
    <p>An economy is the set of rules a society uses to grow food, build housing, make goods, and care for its people. Before browsing ${data.models.length} alternative models, here is what modern capitalism actually combines—and where non-market rules already run in everyday life.</p>
  </div>

  <section class="group-block col" id="capitalism-baseline">
    <h2>Four arrangements inside modern capitalism</h2>
    <div class="facts-dl">
      <div class="fact-box">
        <div class="fact-head"><span class="step-num">01</span><span class="fact-label">Ownership</span></div>
        <p>Land, factories, and firms belong to private owners and shareholders, who advance capital, bear financial risk, and claim residual profits or losses.</p>
      </div>
      <div class="fact-box">
        <div class="fact-head"><span class="step-num">02</span><span class="fact-label">Decisions</span></div>
        <p>Competitive prices and expected profit steer investment without central committees deciding what gets built.</p>
      </div>
      <div class="fact-box">
        <div class="fact-head"><span class="step-num">03</span><span class="fact-label">Work</span></div>
        <p>Most adults work for contracted wages paid before goods sell, while owners absorb swings in revenue.</p>
      </div>
      <div class="fact-box">
        <div class="fact-head"><span class="step-num">04</span><span class="fact-label">Growth</span></div>
        <p>Loans, pensions, and public budgets assume steady expansion in economic output over time.</p>
      </div>
    </div>
    <div class="panel">
      <h3>Why market economies became dominant</h3>
      <p>${esc(data.baseline.whyDominant)}</p>
      <p class="muted">${esc(data.baseline.limits)}</p>
    </div>
  </section>

  <section class="group-block col">
    <h2>Non-market rules you already use every day</h2>
    <p class="muted">Even inside market economies, huge parts of daily life run on obligation, shared access, or direct coordination instead of auctions.</p>
    <div class="facts-dl">
      <div class="fact-box">
        <div class="fact-label">Household care</div>
        <p>Families divide meals, childcare, and elder support by obligation rather than price—estimated at more than $10 trillion a year worldwide outside GDP.</p>
      </div>
      <div class="fact-box">
        <div class="fact-label">Public libraries</div>
        <p>Funded through local taxes and free at the counter, circulating one copy of a book or tool across dozens of households.</p>
      </div>
      <div class="fact-box">
        <div class="fact-label">Wikipedia and open software</div>
        <p>Wikipedia, Linux, and the internet's TCP/IP rules operate under open licenses—though commercial tech firms fund over 80% of Linux kernel development.</p>
      </div>
      <div class="fact-box">
        <div class="fact-label">Inside big companies</div>
        <p>Inside Walmart and Amazon, software ships stock directly from warehouses to low shelves without internal auctions—yet still relies on outside market prices for supplier contracts, wages, and checkout sales (Ronald Coase; Friedrich Hayek).</p>
      </div>
    </div>
  </section>

  <section class="group-block col">
    <h2>Pick one question to start</h2>
    <p class="muted">Select a question to see which economic families tackle it, then click a family inside the box to read its summary.</p>
    <div class="grid-2 jsonly jsonly-grid">${qButtons}</div>
    <div id="question-result" class="question-result hidden" aria-live="polite"></div>
    <noscript>
      <ul class="list-clean">${noScriptLinks}</ul>
    </noscript>
  </section>

  <div class="cta-bar col">
    <p class="muted">Ready for the full catalog? Explore ${data.families.length} families, ${data.models.length} distinct models, ${sortedCases.length} real-world cases, and ${data.debates.length} open debates.</p>
    <a class="btn primary" href="/models/">Browse all ${data.families.length} families →</a>
  </div>
  </div>
  <script type="application/json" id="start-data">${JSON.stringify(startPayload).replace(/<\/script/gi, '<\\/script')}</script>`;

  writePage('/', layout({
    title: 'Start here',
    desc: `${data.siteName} — a plain-English starting guide to capitalism, everyday non-market rules, and ${data.models.length} economic models for building an economy that works for everyone.`,
    url: '/',
    body,
    current: '/',
    script: startSrc,
  }));
}

// 1B. MODELS DIRECTORY (/models/)
function buildModelsDirectory() {
  const groupHtml = data.groups.map(g => {
    const fams = data.families.filter(f => f.group === g.id);
    const cards = fams.map(f => {
      const ms = modelsByFamily[f.id];
      const cs = casesByFamily[f.id];
      const haystack = [f.title, f.oneLine, f.example, f.formalTerms, ...ms.map(m => `${m.title} ${m.mechanism} ${m.originators}`)].join(' ');
      const dotClass = f.shape === 'speculative' ? 'dot speculative' : `dot ${f.shape} ${f.group}`;
      return `<article class="card" data-family-card data-haystack="${esc(haystack)}">
        <div>
          <div class="card-title-row"><span class="${dotClass}" aria-hidden="true"></span><h3>${esc(f.title)}</h3></div>
          <p>${esc(f.oneLine)}</p>
          <p class="quote-bar">${esc(f.example)}</p>
        </div>
        <div class="card-foot">
          <span class="muted">${ms.length} models · ${cs.length} cases</span>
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

  const body = `<div class="col">
    <h1>Models</h1>
    <p class="lede">${data.families.length} economic families covering ${data.models.length} distinct models and ${sortedCases.length} real-world cases—ordered from targeted market changes to non-market networks. As of ${esc(data.asOf)}.</p>
  </div>
  <div class="search-bar jsonly-flex">
    <label class="sr" for="home-search">Filter families and models</label>
    <input class="input" id="home-search" type="search" placeholder="Filter families or models (e.g. housing, worker co-ops, WIR Bank, AI)..." autocomplete="off">
    <span class="muted" id="home-search-status" aria-live="polite"></span>
  </div>
  <p id="home-search-empty" class="panel hidden">No families or models match that search. Clear the filter to view all ${data.families.length} families.</p>
  ${groupHtml}`;

  writePage('/models/', layout({
    title: 'Models',
    desc: `${data.siteName} catalogs ${data.families.length} families, ${data.models.length} economic models, and ${sortedCases.length} real-world cases exploring how an economy can work for everyone.`,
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
    const group = data.groups.find(g => g.id === f.group);

    const modelCards = ms.map(m => `<article class="card">
      <div>
        <h3>${esc(m.title)}</h3>
        <p>${esc(m.mechanism)}</p>
        <p class="muted">Maturity: ${esc(m.maturity)}</p>
      </div>
      <div class="card-foot">
        <a class="card-link" href="/model/${m.slug}/">${esc(m.title)} →</a>
      </div>
    </article>`).join('');

    const caseCards = cs.map(c => `<article class="card">
      <div>
        <p class="meta-line">${esc(c.where)} · ${esc(c.years)}</p>
        <p>${statusPill(c)}</p>
        <h3>${esc(c.title)}</h3>
        <p>${esc(c.summary)}</p>
      </div>
      <div class="card-foot">
        <a class="card-link" href="/case/${c.slug}/">${esc(c.title)} →</a>
      </div>
    </article>`).join('');

    const body = `${breadcrumbs([{ label: 'Models', href: '/models/' }, { label: f.title }])}
    <div class="col">
      <p class="meta-line">${esc(group.title)} · ${ms.length} models · ${cs.length} cases</p>
      <h1>${esc(f.title)}</h1>
      <p class="lede">${esc(f.oneLine)}</p>
      <div class="panel">
        <h2>How daily life works</h2>
        <p>${esc(f.dailyLife)}</p>
      </div>
    </div>

    <section class="group-block">
      <h2>Models in this family (${ms.length})</h2>
      <div class="grid-2">${modelCards}</div>
    </section>

    <section class="group-block col">
      <h2>Which capitalist rules change</h2>
      <div class="facts-dl">
        <div class="fact-box"><div class="fact-label">1 · Ownership</div><p>${esc(f.rulesChanged.ownership)}</p></div>
        <div class="fact-box"><div class="fact-label">2 · Decisions</div><p>${esc(f.rulesChanged.decisions)}</p></div>
        <div class="fact-box"><div class="fact-label">3 · Work</div><p>${esc(f.rulesChanged.work)}</p></div>
        <div class="fact-box"><div class="fact-label">4 · Growth</div><p>${esc(f.rulesChanged.growth)}</p></div>
      </div>
    </section>

    <section class="group-block">
      <h2>What holds up vs. what breaks</h2>
      <div class="grid-2">
        <div class="panel">
          <h3>Strengths in practice</h3>
          <p>${esc(f.works)}</p>
        </div>
        <div class="panel">
          <h3>Critiques and limits</h3>
          <p>${esc(f.breaks)}</p>
        </div>
      </div>
    </section>

    <section class="group-block">
      <h2>Real-world cases (${cs.length})</h2>
      <div class="grid-2">${caseCards}</div>
    </section>

    <section class="group-block col">
      <h2>Terms in economics literature</h2>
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
    const cs = casesByFamily[f.id];
    const peers = modelsByFamily[f.id].filter(o => o.slug !== m.slug);

    const body = `${breadcrumbs([
      { label: 'Models', href: '/models/' },
      { label: f.title, href: `/family/${f.id}/` },
      { label: m.title },
    ])}
    <div class="col">
      <p class="meta-line">Family: <a href="/family/${f.id}/">${esc(f.title)}</a> · Maturity: ${esc(m.maturity)}</p>
      <h1>${esc(m.title)}</h1>
      <div class="panel">
        <h2>How it works</h2>
        <p>${esc(m.mechanism)}</p>
      </div>
      <div class="facts-dl">
        <div class="fact-box"><div class="fact-label">Originators and anchors</div><p>${esc(m.originators)}</p></div>
        <div class="fact-box"><div class="fact-label">Known limits</div><p>${esc(m.limits)}</p></div>
      </div>
    </div>

    <section class="group-block">
      <h2>Related real-world cases (${cs.length})</h2>
      <div class="grid-2">
        ${cs.map(c => `<article class="card">
          <div>
            <p class="meta-line">${esc(c.where)} · ${esc(c.years)}</p>
            <p>${statusPill(c)}</p>
            <h3>${esc(c.title)}</h3>
            <p>${esc(c.summary)}</p>
          </div>
          <div class="card-foot"><a class="card-link" href="/case/${c.slug}/">${esc(c.title)} →</a></div>
        </article>`).join('')}
      </div>
    </section>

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

// 4. CASES DIRECTORY (/cases/) & INDIVIDUAL CASE PAGES (/case/<slug>/)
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

  // Ordered worst-to-best per EV-PAGE-111
  const chipsHtml = [
    ['all', `All (${counts.all})`],
    ['failed', `Failed (${counts.failed})`],
    ['ended', `Ended (${counts.ended})`],
    ['mixed', `Mixed (${counts.mixed})`],
    ['active', `Active (${counts.active})`],
  ].map(([id, label]) => `<button class="chip" type="button" data-filter-status="${id}" aria-pressed="${id === 'all' ? 'true' : 'false'}">${esc(label)}</button>`).join('');

  const cardsHtml = sortedCases.map(c => {
    const famNames = c.families.map(fid => familyById[fid].short).join(' · ');
    const hay = `${c.title} ${c.where} ${c.summary} ${c.topic} ${c.statusNote} ${famNames}`;
    return `<article class="card" data-case-card data-status="${c.status}" data-region="${esc(c.region)}" data-topic="${esc(c.topic)}" data-haystack="${esc(hay)}">
      <div>
        <p class="meta-line">${esc(c.where)} · ${esc(c.years)}</p>
        <p>${statusPill(c)}</p>
        <h3>${esc(c.title)}</h3>
        <p>${esc(c.summary)}</p>
      </div>
      <div class="card-foot">
        <span class="muted">${esc(famNames)} · ${esc(c.topic)}</span>
        <a class="card-link" href="/case/${c.slug}/">${esc(c.title)} →</a>
      </div>
    </article>`;
  }).join('');

  const body = `<div class="col">
    <h1>Cases</h1>
    <p class="lede">${sortedCases.length} empirical real-world cases ordered from failed and ended experiments to active systems. As of ${esc(data.asOf)}.</p>
  </div>
  <div class="panel jsonly">
    <div class="chips" role="group" aria-label="Filter by outcome">${chipsHtml}</div>
    <div class="search-bar" style="margin:0.75rem 0 0">
      <label class="sr" for="cases-search">Search cases</label>
      <input class="input" id="cases-search" type="search" placeholder="Search places or cases (e.g. Stockholm, Gosplan, WIR, Bristol)..." autocomplete="off">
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
      <span class="muted" id="cases-count" aria-live="polite">${sortedCases.length} of ${sortedCases.length} cases</span>
    </div>
  </div>
  <p id="cases-empty" class="panel hidden">No cases match those filters. Clear a filter to view all ${sortedCases.length} cases.</p>
  <div class="grid-2">${cardsHtml}</div>`;

  writePage('/cases/', layout({
    title: 'Cases',
    desc: `${sortedCases.length} empirical real-world cases of alternative economic models, from failures and repeals to active cities and cooperatives.`,
    url: '/cases/',
    body,
    current: '/cases/',
    script: casesSrc,
  }));

  for (const c of sortedCases) {
    const parents = c.families.map(fid => familyById[fid]);
    const related = sortedCases.filter(o => o.slug !== c.slug && o.families.some(fid => c.families.includes(fid))).slice(0, 4);

    const caseBody = `${breadcrumbs([{ label: 'Cases', href: '/cases/' }, { label: c.title }])}
    <div class="col">
      <p class="meta-line">${esc(c.where)} · ${esc(c.years)} · ${esc(c.topic)}</p>
      <p>${statusPill(c)}</p>
      <h1>${esc(c.title)}</h1>
      <div class="panel">
        <p>${esc(c.summary)}</p>
        <p class="muted">Source: <a href="${esc(c.sourceUrl)}" target="_blank" rel="noopener">${esc(c.sourceName)}</a></p>
      </div>
    </div>

    <section class="group-block col">
      <h2>Economic ${parents.length === 1 ? 'family' : 'families'}</h2>
      <div class="grid-2">
        ${parents.map(p => `<article class="card">
          <div>
            <h3>${esc(p.title)}</h3>
            <p>${esc(p.oneLine)}</p>
          </div>
          <div class="card-foot"><a class="card-link" href="/family/${p.id}/">${esc(p.title)} →</a></div>
        </article>`).join('')}
      </div>
    </section>

    ${related.length ? `<section class="group-block">
      <h2>Related cases</h2>
      <div class="grid-2">
        ${related.map(r => `<article class="card">
          <div>
            <p class="meta-line">${esc(r.where)} · ${esc(r.years)}</p>
            <p>${statusPill(r)}</p>
            <h3>${esc(r.title)}</h3>
          </div>
          <div class="card-foot"><a class="card-link" href="/case/${r.slug}/">${esc(r.title)} →</a></div>
        </article>`).join('')}
      </div>
    </section>` : ''}`;

    writePage(`/case/${c.slug}/`, layout({
      title: c.title,
      desc: `${c.where} (${c.years}): ${c.summary}`,
      url: `/case/${c.slug}/`,
      body: caseBody,
      current: '/cases/',
    }));
  }
}

// 5. DEBATES PAGE (/debates/)
function buildDebates() {
  const items = data.debates.map((d, idx) => `<article class="panel" id="${d.slug}">
    <p class="meta-line">Debate ${idx + 1} of ${data.debates.length}</p>
    <h2>${esc(d.title)}</h2>
    <div class="grid-2" style="margin:1rem 0">
      <div class="fact-box">
        <div class="fact-label">${esc(d.sideA.label)}</div>
        <p>${esc(d.sideA.text)}</p>
      </div>
      <div class="fact-box">
        <div class="fact-label">${esc(d.sideB.label)}</div>
        <p>${esc(d.sideB.text)}</p>
      </div>
    </div>
    <p><strong>Open empirical question:</strong> ${esc(d.openQuestion)}</p>
    <p>${d.families.map(fid => `<a class="btn" href="/family/${fid}/">${esc(familyById[fid].title)} →</a>`).join(' ')}</p>
  </article>`).join('');

  const body = `<div class="col">
    <h1>Debates</h1>
    <p class="lede">Six unresolved questions where economists and historians hold conflicting, evidence-backed positions. As of ${esc(data.asOf)}.</p>
  </div>
  ${items}`;

  writePage('/debates/', layout({
    title: 'Debates',
    desc: 'Six unresolved economic debates comparing planning, growth limits, cooperatives, public services, local commons, and AI dividends.',
    url: '/debates/',
    body,
    current: '/debates/',
  }));
}

// 6. COMPARISON MAP PAGE (/map/)
function buildMap() {
  const pad = { l: 56, r: 30, t: 30, b: 56 };
  const W = 680, H = 440;
  const pw = W - pad.l - pad.r;
  const ph = H - pad.t - pad.b;
  const sx = v => pad.l + (v / 10) * pw;
  const sy = v => pad.t + ph - (v / 10) * ph;

  let grid = '';
  for (let i = 0; i <= 10; i += 2) {
    const gx = sx(i), gy = sy(i);
    const strong = i === 0 || i === 5 || i === 10;
    grid += `<line x1="${gx}" y1="${pad.t}" x2="${gx}" y2="${pad.t + ph}" stroke="var(--line)" stroke-width="${strong ? 1 : 0.6}" stroke-dasharray="${i === 5 ? '4 4' : ''}" />`;
    grid += `<line x1="${pad.l}" y1="${gy}" x2="${pad.l + pw}" y2="${gy}" stroke="var(--line)" stroke-width="${strong ? 1 : 0.6}" stroke-dasharray="${i === 5 ? '4 4' : ''}" />`;
  }

  const base = data.baseline;
  const basePoint = `<g class="plot-point" data-pid="${base.id}" tabindex="0" role="button" aria-label="${esc(base.title)}" style="transform:translate(${sx(base.scores.markets)}px,${sy(base.scores.owners)}px)">
    <circle class="ring" r="15" fill="none" stroke="var(--gilt)" stroke-width="2" />
    <line x1="-10" y1="0" x2="10" y2="0" stroke="var(--gilt)" stroke-width="2" />
    <line x1="0" y1="-10" x2="0" y2="10" stroke="var(--gilt)" stroke-width="2" />
    <circle r="5" fill="var(--surface)" stroke="var(--gilt)" stroke-width="2" />
    <text class="pt-lbl" y="22" text-anchor="middle" fill="var(--ink)" font-size="13" font-weight="600">${esc(base.title)}</text>
  </g>`;

  const famPoints = data.families.map(f => {
    const col = f.shape === 'speculative' ? 'var(--dot-spec)'
      : f.group === 'targeted' ? 'var(--dot-targeted)'
      : f.group === 'broader' ? 'var(--dot-broader)'
      : 'var(--dot-networks)';
    const shape = f.shape === 'diamond'
      ? `<rect x="-7" y="-7" width="14" height="14" transform="rotate(45)" fill="${col}" stroke="var(--surface)" stroke-width="1.5" />`
      : f.shape === 'speculative'
      ? `<circle r="8" fill="var(--surface)" stroke="${col}" stroke-width="2.2" stroke-dasharray="3 2" />`
      : `<circle r="8" fill="${col}" stroke="var(--surface)" stroke-width="1.5" />`;
    return `<g class="plot-point" data-pid="${f.id}" tabindex="0" role="button" aria-label="${esc(f.title)}" style="transform:translate(${sx(f.scores.markets)}px,${sy(f.scores.owners)}px)">
      <circle class="ring" r="14" fill="none" stroke="var(--link)" stroke-width="2" />
      ${shape}
      <text class="pt-lbl" y="-13" text-anchor="middle" fill="var(--ink)" font-size="13">${esc(f.short)}</text>
    </g>`;
  }).join('');

  const payload = {
    axes: data.axes,
    baseline: data.baseline,
    families: data.families.map(f => ({
      id: f.id,
      title: f.title,
      short: f.short,
      oneLine: f.oneLine,
      example: f.example,
      modelCount: modelsByFamily[f.id].length,
      scores: f.scores,
    })),
  };

  const tableRows = [data.baseline, ...data.families].map(item => `<tr>
    <td>${item.id === data.baseline.id ? `<strong>${esc(item.title)}</strong> (baseline)` : `<a href="/family/${item.id}/">${esc(item.title)}</a>`}</td>
    ${data.axes.map(ax => `<td>${item.scores[ax.id]}</td>`).join('')}
  </tr>`).join('');

  const body = `<div class="col">
    <h1>Map</h1>
    <p class="lede">Approximate 0–10 positions for all ${data.families.length} families plotted beside standard capitalism. Select any point—including standard capitalism—to inspect its scores.</p>
  </div>

  <div class="panel jsonly">
    <div class="chips" role="group" aria-label="Comparison presets">
      <button class="chip" type="button" data-preset="markets_owners" aria-pressed="true">Asset ownership vs. role of markets</button>
      <button class="chip" type="button" data-preset="local_proven" aria-pressed="false">Scale vs. real-world track record</button>
      <button class="chip" type="button" data-preset="growth_tech" aria-pressed="false">Ecological limits vs. technology reliance</button>
    </div>
    <div class="search-bar" style="margin:0.75rem 0 0">
      <label for="axis-x">Horizontal axis</label>
      <select class="select" id="axis-x">${data.axes.map(a => `<option value="${a.id}"${a.id === 'markets' ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
      <label for="axis-y">Vertical axis</label>
      <select class="select" id="axis-y">${data.axes.map(a => `<option value="${a.id}"${a.id === 'owners' ? ' selected' : ''}>${esc(a.name)}</option>`).join('')}</select>
    </div>
  </div>

  <div class="map-layout">
    <div class="panel">
      <div class="map-svg-wrap">
        <svg id="compare-svg" class="map-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="Comparison map of 11 economic families and standard capitalism">
          <g>${grid}</g>
          <text id="x-low" x="${pad.l}" y="${H - 14}" text-anchor="start" fill="var(--muted)" font-size="13">← Mostly markets</text>
          <text id="x-high" x="${pad.l + pw}" y="${H - 14}" text-anchor="end" fill="var(--muted)" font-size="13">Mostly shared or planned →</text>
          <text id="y-high" x="${pad.l + 6}" y="${pad.t - 10}" text-anchor="start" fill="var(--muted)" font-size="13">↑ Workers, communities, or public</text>
          <text id="y-low" x="${pad.l + 6}" y="${pad.t + ph - 8}" text-anchor="start" fill="var(--muted)" font-size="13">↓ Private investors</text>
          ${basePoint}
          ${famPoints}
        </svg>
      </div>
    </div>
    <aside class="panel" id="map-inspector" aria-live="polite">
      <p class="muted">Selected family</p>
      <h2>${esc(familyById['worker-owned'].title)}</h2>
      <p>${esc(familyById['worker-owned'].oneLine)}</p>
      <p><a class="btn primary" href="/family/worker-owned/">Open Worker-owned businesses</a></p>
    </aside>
  </div>

  <section class="group-block">
    <h2>Full score table (0–10 rubric)</h2>
    <div class="data-table-wrap">
      <table class="data">
        <thead>
          <tr>
            <th>Family or baseline</th>
            ${data.axes.map(ax => `<th>${esc(ax.name)}</th>`).join('')}
          </tr>
        </thead>
        <tbody>${tableRows}</tbody>
      </table>
    </div>
  </section>

  <section class="group-block col">
    <h2>Axis scoring rubric</h2>
    <ul class="list-clean">
      ${data.axes.map(ax => `<li class="src-item"><strong>${esc(ax.name)}:</strong> ${esc(ax.rubric)}</li>`).join('')}
    </ul>
  </section>
  <script type="application/json" id="map-data">${JSON.stringify(payload)}</script>`;

  writePage('/map/', layout({
    title: 'Map',
    desc: 'Interactive comparison map and full numeric rubric table plotting 11 alternative economic families alongside standard capitalism.',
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

  const body = `<div class="col">
    <h1>Sources</h1>
    <p class="lede">${rows.length} verified reference sources cited across ${sortedCases.length} empirical cases. As of ${esc(data.asOf)}.</p>
    <ol class="list-clean">
      ${rows.map(r => `<li class="src-item">
        <p><a href="${esc(r.url)}" target="_blank" rel="noopener">${esc(r.name)}</a></p>
        <p class="muted">Cited by: ${r.cases.map(c => `<a href="/case/${c.slug}/">${esc(c.title)}</a>`).join(', ')}</p>
      </li>`).join('')}
    </ol>
  </div>`;

  writePage('/sources/', layout({
    title: 'Sources',
    desc: `All ${rows.length} external sources cited across ${sortedCases.length} real-world economic cases.`,
    url: '/sources/',
    body,
    current: null,
  }));
}

// 8. ABOUT PAGE (/about/ — EV-PAGE-1..3)
function buildAbout() {
  const body = `<div class="col">
    <h1>About</h1>
    <p class="lede">${esc(data.siteName)} — ${esc(data.tagline)}</p>
    <p>This reference catalogs ${data.families.length} broad economic families containing ${data.models.length} distinct systems, ${sortedCases.length} empirical real-world cases (covering working institutions alongside historical collapses and repeals), and ${data.debates.length} unresolved debates among economists and historians.</p>

    <section class="group-block">
      <h2>How this guide stays balanced</h2>
      <div class="facts-dl">
        <div class="fact-box"><div class="fact-label">Steel-manned baseline</div><p>Standard capitalism appears directly on the <a href="/">Start page</a> and the <a href="/map/">comparison map</a>, alongside why market economies spread globally.</p></div>
        <div class="fact-box"><div class="fact-label">Failures shown up front</div><p>The <a href="/cases/">cases directory</a> sorts worst-to-best (Failed → Ended → Mixed → Active) so breakdowns and waitlists sit beside successes.</p></div>
        <div class="fact-box"><div class="fact-label">Named scholars and sources</div><p>Every empirical case cites a public reference in the <a href="/sources/">sources registry</a>, and debates attribute arguments to named economists and historians.</p></div>
        <div class="fact-box"><div class="fact-label">Fiction separated from evidence</div><p>Speculative systems are labeled as conceptual models inside their family pages and never mixed into the empirical cases registry.</p></div>
      </div>
    </section>

    <section class="group-block">
      <h2>Visitor counting</h2>
      <p>Each page view records the page address, the referring site's host name, the time, and a coarse location so the owner can see what is read. The counter sets no cookies and stores no visitor internet addresses.</p>
    </section>

    <p><a href="/">Start here</a> · <a href="/models/">Browse all ${data.families.length} families</a> · <a href="/cases/">Explore ${sortedCases.length} empirical cases</a> · <a href="/sources/">Inspect all sources</a></p>
  </div>`;

  writePage('/about/', layout({
    title: 'About',
    desc: `What ${data.siteName} covers, how it stays balanced, and how models and cases are verified.`,
    url: '/about/',
    body,
    current: null,
  }));
}

// 9. 404 PAGE (/404.html — EV-PAGE-24)
function buildNotFound() {
  const body = `<div class="col">
    <h1>Not found</h1>
    <p class="lede">There is no page at this address.</p>
    <p><a class="btn primary" href="/">Return to Start here</a></p>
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
  nextLm[u] = prevLm[u]?.hash === hash ? prevLm[u] : { hash, date: today };
}
const lmText = JSON.stringify(nextLm, null, 2) + '\n';
if (!fs.existsSync(lmFile) || fs.readFileSync(lmFile, 'utf8') !== lmText) {
  fs.writeFileSync(lmFile, lmText);
}

fs.writeFileSync(
  path.join(out, 'sitemap.xml'),
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  urls.map(u => `<url><loc>${BASE}${u}</loc><lastmod>${nextLm[u].date}</lastmod></url>`).join('\n') +
  `\n</urlset>\n`
);

// Pre-computed weak ETags for worker/index.js (EV-PAGE-46)
const etagTable = Object.fromEntries(
  [...pageHtml].map(([u, h]) => [u, `W/"${crypto.createHash('sha1').update(h).digest('hex').slice(0, 16)}"`])
);
const etagText = JSON.stringify(etagTable, null, 2) + '\n';
const etagFile = path.join(repo, 'worker/etags.json');
if (!fs.existsSync(etagFile) || fs.readFileSync(etagFile, 'utf8') !== etagText) {
  fs.writeFileSync(etagFile, etagText);
}

console.log(`Built ${urls.length} static pages (${data.families.length} families, ${data.models.length} models, ${sortedCases.length} cases, ${data.debates.length} debates) into ${path.relative(repo, out) || 'site'}/`);
