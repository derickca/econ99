// Builds the Econ99 static-first website from data/catalog.json into site/.
// Produces fingerprinted assets, self-hosted fonts, PNG/ICO icons, 1200x630 social splash,
// per-page lastmod.json + sitemap.xml, robots.txt, _headers, and worker/etags.json.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { markPng, encodeIco, splashPng, markSvgString } from './raster.mjs';
import { accountSignedOutHtml } from '../vendor/app-kit/ui-memberspark/account.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.env.EA_OUT_DIR || path.join(repo, 'site');
const BASE = (process.env.EA_BASE_URL || 'https://econ99.certifiable.media').replace(/\/$/, '');

const data = JSON.parse(fs.readFileSync(path.join(repo, 'data/catalog.json'), 'utf8'));
const exploreData = JSON.parse(fs.readFileSync(path.join(repo, 'data/explore.json'), 'utf8'));
const citationsData = JSON.parse(fs.readFileSync(path.join(repo, 'data/citations.json'), 'utf8'));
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
const presetById = Object.fromEntries(exploreData.presets.map(p => [p.id, p]));
const citationBySlug = Object.fromEntries(citationsData.citations.map(c => [c.slug, c]));
const citationByUrl = Object.fromEntries(citationsData.citations.map(c => [c.url, c]));
const modelsByFamily = Object.fromEntries(data.families.map(f => [f.id, []]));
for (const m of data.models) {
  if (!modelsByFamily[m.family]) throw new Error(`Unknown family "${m.family}" on model "${m.slug}"`);
  modelsByFamily[m.family].push(m);
}

const STATUS_ORDER = { failed: 0, ended: 1, mixed: 2, active: 3 };
const sortedCases = [...data.cases].sort((a, b) => STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.title.localeCompare(b.title));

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
  for (const fid of (c.families || [])) {
    if (!casesByFamily[fid]) throw new Error(`Unknown family "${fid}" on case "${c.slug}"`);
    casesByFamily[fid].push(c);
  }
  for (const mslug of (c.models || [])) {
    if (!casesByModel[mslug]) throw new Error(`Unknown model "${mslug}" on case "${c.slug}"`);
    casesByModel[mslug].push(c);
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
fontUrl['/fonts/bricolage-grotesque-latin.woff2'] = writeHashed(
  'bricolage-grotesque-latin',
  'woff2',
  fs.readFileSync(path.join(repo, 'vendor/app-kit/ui-memberspark/fonts/bricolage-grotesque-latin.a79fdb52.woff2'))
);
fs.copyFileSync(path.join(repo, 'design-system/fonts/OFL.txt'), path.join(out, 'fonts/OFL.txt'));

// Fingerprinted CSS & JS (EV-PAGE-47, EV-PAGE-54, EV-PAGE-56)
const rawCss = fs.readFileSync(path.join(repo, 'site-src/site.css'), 'utf8')
  .replace(/\/fonts\/[\w-]+\.woff2/g, u => fontUrl[u] || u);
const cssHref = writeHashed('site', 'css', rawCss);
const themeSrc = writeHashed('theme', 'js', fs.readFileSync(path.join(repo, 'site-src/theme.js'), 'utf8'));
const headerAuthSrc = writeHashed('header-auth', 'js', fs.readFileSync(path.join(repo, 'site-src/header-auth.js'), 'utf8'));
const startSrc = writeHashed('start', 'js', fs.readFileSync(path.join(repo, 'site-src/start.js'), 'utf8'));
const exploreSrc = writeHashed('explore', 'js', fs.readFileSync(path.join(repo, 'site-src/explore.js'), 'utf8'));
const storiesSrc = writeHashed('stories', 'js', fs.readFileSync(path.join(repo, 'site-src/stories.js'), 'utf8'));
const quizSrc = writeHashed('quiz', 'js', fs.readFileSync(path.join(repo, 'site-src/quiz.js'), 'utf8'));
const citationsSrc = writeHashed('citations', 'js', fs.readFileSync(path.join(repo, 'site-src/citations.js'), 'utf8'));
const comicEngineSrc = writeHashed('comic-engine', 'js', fs.readFileSync(path.join(repo, 'site-src/comic-engine.js'), 'utf8'));
const comicsPlayerSrc = writeHashed('comics-player', 'js', fs.readFileSync(path.join(repo, 'site-src/comics-player.js'), 'utf8'));
const comicStudioSrc = writeHashed('comic-studio', 'js', fs.readFileSync(path.join(repo, 'site-src/comic-studio.js'), 'utf8'));

// No Charge Open Source Comics Studio catalog & fingerprinted art assets (dedicated /studio-art/ dir for Cloudflare 100-rule _headers limit)
fs.mkdirSync(path.join(out, 'studio-art'), { recursive: true });
const rawStudioCatalog = JSON.parse(fs.readFileSync(path.join(repo, 'comics/studio/catalog.json'), 'utf8'));
function hashStudioAsset(prefix, relFile) {
  const abs = path.join(repo, relFile);
  const ext = path.extname(relFile).replace(/^\./, '').toLowerCase() || 'png';
  const base = path.basename(relFile, path.extname(relFile));
  const buf = fs.readFileSync(abs);
  const hash = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8);
  const file = `studio-${prefix}-${base}.${hash}.${ext}`;
  fs.writeFileSync(path.join(out, 'studio-art', file), buf);
  return '/studio-art/' + file;
}
const studioCatalog = {
  ...rawStudioCatalog,
  scenes: rawStudioCatalog.scenes.map(s => ({ ...s, url: hashStudioAsset('set', s.file) })),
  foregrounds: rawStudioCatalog.foregrounds.map(f => ({ ...f, url: hashStudioAsset('fg', f.file) })),
  characters: rawStudioCatalog.characters.map(c => ({
    ...c,
    poses: c.poses.map(p => ({ ...p, url: hashStudioAsset(`char-${c.id}`, p.file) })),
  })),
  props: rawStudioCatalog.props.map(p => ({ ...p, url: hashStudioAsset('prop', p.file) })),
};
const sampleComicsDir = path.join(repo, 'comics/studio/samples');
const sampleComics = fs.existsSync(sampleComicsDir)
  ? fs.readdirSync(sampleComicsDir).filter(f => f.endsWith('.json')).sort().map(f =>
      JSON.parse(fs.readFileSync(path.join(sampleComicsDir, f), 'utf8'))
    )
  : [];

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
const flagHref = writeHashed('flag-ca', 'svg', fs.readFileSync(path.join(repo, 'design-system/flag-ca.svg')));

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

const CM_BAR = (cls) => `<div class="cm-bar ${cls}" aria-hidden="true">${'<span></span>'.repeat(7)}</div>`;
const FOOT_YEAR = new Date().getFullYear();
const HEADER_MARK = `<span class="mark"><span class="on-light">${markSvgString('light')}</span><span class="on-dark">${markSvgString('dark')}</span></span>`;
const TABS = [
  ['/', 'Start'],
  ['/explore/', 'Explore'],
  ['/cases/', 'Stories'],
  ['/comics/', 'Comics'],
  ['/quiz/', 'Quiz'],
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

function evBadgeHtml(level) {
  const safe = String(level || 'Observed');
  return `<span class="ev-badge ${esc(safe.toLowerCase())}">${esc(safe)}</span>`;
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

function layout({ title, desc, url, body, current, noindex = false, script = null, scripts = null, wrapClass = '' }) {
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
    <div class="top-utils">
      <span id="header-account-slot" class="header-account-slot">${accountSignedOutHtml({ href: '/auth/memberspark/sign-in' })}</span>
      <button class="theme" id="theme" type="button" aria-label="Switch between light and dark">&#9680;</button>
    </div>
  </div>
  <div class="top-bar">${CM_BAR('head-bar')}</div>
</header>
<main class="wrap${wrapClass ? ' ' + esc(wrapClass) : ''}">
${body}
</main>
<footer class="closing">
  <div class="closing-inner">
    <nav aria-label="Footer">
      <a href="/about/">About</a>
      <a href="https://certifiable.media/terms">Terms</a>
      <a href="/comics/#feedback">Feedback</a>
      <a href="/studio/">Comic Studio</a>
      <a href="/account/">Account</a>
      <a href="/citations/">Citations</a>
    </nav>
    ${CM_BAR('foot-bar')}
    <div class="foot-lines">
      <p class="foot-brand">${esc(data.siteName)} © ${FOOT_YEAR}</p>
      <p class="foot-made">Made by <a href="https://certifiable.media">Certifiable Media</a> <img class="foot-flag" src="${flagHref}" width="24" height="12" alt="Canada"></p>
      <p class="foot-tag">Certifiably creative.</p>
    </div>
  </div>
</footer>
${[headerAuthSrc, ...(scripts ? scripts : (script ? [script] : []))].map(s => `<script src="${s}"></script>`).join('\n')}
</body>
</html>
`;
}

// 1. START PAGE (/)
const START_QUESTIONS = [
  {
    label: 'How do we keep housing affordable?',
    picks: ['democratic-socialism', 'nordic-mixed', 'land-wealth', 'shared-commons'],
    paragraphs: [
      'Cities keep homes affordable by treating them as places to live, not bets to flip.',
      'Most lasting plans mix several of these proven tools at once:',
    ],
    bullets: [
      'Public and nonprofit apartments built at cost so rent only covers building and upkeep.',
      'Housing co-ops where neighbors own their building together and vote on repairs.',
      'Community land trusts that hold the ground off the market so every resale stays fair.',
      'Zoning reform that allows apartments and duplexes near transit and jobs.',
      'Taxes on empty lots and raw land so owners build homes instead of hoarding dirt.',
      'Rent caps paired with steady new building, plus Housing First homes for unhoused neighbors.',
    ],
  },
  {
    label: 'What if workers owned their workplace?',
    picks: ['worker-owned', 'mission-firms', 'shared-commons'],
    paragraphs: [
      'Staff share the profits and help steer the company instead of answering only to outside investors.',
      'Millions of people already work under shared-ownership rules like these:',
    ],
    bullets: [
      'Worker co-ops where staff hold one vote each, pick leaders, and cap top pay.',
      'Employee stock plans where workers gradually buy a real stake in their grocery store or firm.',
      'Worker seats on company boards so staff help decide big layoffs and pay.',
      'Mission-locked trusts that keep firms independent so Wall Street cannot strip them for parts.',
      'Member-owned credit unions, farm co-ops, and rural power co-ops run for users.',
    ],
  },
  {
    label: 'Can an economy protect the planet?',
    picks: ['ecological-limits', 'shared-commons', 'democratic-socialism'],
    paragraphs: [
      'Yes, by setting firm limits on pollution and waste ahead of nonstop growth.',
      'Towns and nations already pair those limits with practical tools:',
    ],
    bullets: [
      'Carbon fees that charge polluters and mail rebates to families or fund clean power.',
      'Right-to-repair rules so phones, bikes, and appliances get fixed instead of trashed.',
      'Fast public trains, buses, and walkable neighborhoods that cut daily car trips.',
      'Local and Indigenous stewards guarding shared forests, fisheries, and rivers.',
      'City budgets that track clean air, water, and health alongside money.',
    ],
  },
  {
    label: 'Could an economy work without prices?',
    picks: ['shared-commons', 'democratic-planning', 'care-centered'],
    paragraphs: [
      'Large parts of daily life already run without price tags or profit.',
      'You likely used several of these non-price systems this week:',
    ],
    bullets: [
      'Family care, where parents cook, clean, and raise kids out of love, not invoices.',
      'Firefighters and emergency rooms that help the worst crisis first, never the highest bidder.',
      'Blood drives and kidney swaps that match donors to patients with zero cash.',
      'Public parks, sidewalks, libraries, and tool shares open free to everyone.',
      'GPS, weather alerts, Wikipedia, and the open-source code that runs the internet.',
      'Big firms and hospitals that move supplies between branches using live stock data.',
    ],
  },
  {
    label: 'Who pays for childcare and eldercare?',
    picks: ['care-centered', 'nordic-mixed', 'shared-commons'],
    paragraphs: [
      'Today, families do most care work for free or face steep monthly bills.',
      'Societies can share that load instead of leaving each home on its own:',
    ],
    bullets: [
      'Public daycares and pre-K funded by taxes, just like neighborhood schools.',
      'Paid family leave so parents and adult children keep their paycheck during care months.',
      'Public long-term care insurance so home aides do not drain family savings.',
      'Small local nurse teams who care for seniors at home without billing middlemen.',
      'Neighborhood care hubs offering free laundry and meals while neighbor time banks trade hours.',
      'Caregiver stipends and pension credits that count unpaid care years toward retirement.',
    ],
  },
  {
    label: 'Who shares the profits from AI?',
    picks: ['automated-dividends', 'worker-owned', 'shared-commons', 'land-wealth'],
    paragraphs: [
      'Right now, AI windfalls flow mostly to the owners of a few giant tech firms.',
      'New rules can spread those gains across everyone who helped build our shared knowledge:',
    ],
    bullets: [
      'Public wealth funds that hold a stake in big AI firms and mail yearly cash checks.',
      'Shorter workweeks at full pay so time saved by AI gives workers more free days.',
      'Public data centers and open AI models that schools, clinics, and small shops can use free.',
      'Data co-ops and creator royalties that pay writers, artists, and users for training data.',
      'Taxes on automation profits that fund healthcare, schools, and hands-on care jobs.',
    ],
  },
];

function renderParagraphs(text) {
  return String(text)
    .split(/\n\s*\n/)
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => `<p>${esc(p)}</p>`)
    .join('');
}

function buildStart() {
  const startPayload = {
    questions: START_QUESTIONS,
    presets: exploreData.presets.filter(p => !p.fiction).map(p => ({
      id: p.id,
      title: p.title,
      short: p.short,
      tagline: p.tagline,
      blocks: p.blocks,
    })),
  };

  const qButtons = START_QUESTIONS.map((q, idx) =>
    `<button type="button" class="question-btn" data-question-idx="${idx}" aria-pressed="${idx === 0 ? 'true' : 'false'}"><span>${esc(q.label)}</span><span class="question-arrow" aria-hidden="true">▾</span></button>`
  ).join('');

  const noScriptLinks = START_QUESTIONS.map(q =>
    `<li class="src-item"><strong>${esc(q.label)}</strong>${q.paragraphs.map(p => `<p>${esc(p)}</p>`).join('')}<ul class="answer-list">${(q.bullets || []).map(b => `<li>${esc(b)}</li>`).join('')}</ul><p>${q.picks.map(pid => `<a href="/explore/?left=capitalism&amp;right=${pid}">${esc(presetById[pid].title)}</a>`).join(' · ')}</p></li>`
  ).join('');

  const body = `<div>
    <h1>What comes after capitalism?</h1>
    <p class="lede">Humanity has changed its economic rules before. Climate damage and AI are forcing the next shift, so we all deserve a say.</p>
  </div>

  <section class="panel timeline-panel" aria-label="How long each economy has lasted">
    <h2>How long each economy has lasted</h2>
    <p class="muted">Across 12,000 years of settled life, industrial capitalism is only the last 250.</p>
    <div class="tl-pre">← Before 10,000 BCE: roughly 290,000 years of foraging bands and gift sharing</div>
    <div class="tl-bar" role="img" aria-label="Proportional 12,000-year bar: 58 percent early farming and village commons, 40 percent kingdoms, guilds, and early trade, and 2 percent industrial capitalism">
      <div class="tl-seg is-commons" style="flex:58 1 0%"><span class="tl-seg-label">Village commons · 58%</span></div>
      <div class="tl-seg is-kingdoms" style="flex:40 1 0%"><span class="tl-seg-label">Kingdoms &amp; guilds · 40%</span></div>
      <div class="tl-seg is-cap" style="flex:2 1 0%"></div>
    </div>
    <div class="tl-axis">
      <span class="muted">10,000 BCE</span>
      <span class="tl-cap-pin">Industrial capitalism · ~250 yrs (2%) ▲</span>
    </div>
    <div class="tl-eras">
      <div class="tl-era">
        <div class="tl-era-head"><span class="tl-swatch is-commons" aria-hidden="true"></span>Foraging &amp; farms</div>
        <div class="tl-era-span">300,000–3,000 BCE</div>
        <p>Shared bands, gift rules, and village commons.</p>
      </div>
      <div class="tl-era">
        <div class="tl-era-head"><span class="tl-swatch is-kingdoms" aria-hidden="true"></span>Kingdoms &amp; guilds</div>
        <div class="tl-era-span">3,000 BCE–1770</div>
        <p>Empires, temple stores, craft guilds, and sea trade.</p>
      </div>
      <div class="tl-era">
        <div class="tl-era-head"><span class="tl-swatch is-cap" aria-hidden="true"></span>Industrial capitalism</div>
        <div class="tl-era-span">1770–Today (2%)</div>
        <p>Fast tech gains beside deep gaps and hidden climate harm.</p>
      </div>
      <div class="tl-era is-next">
        <div class="tl-era-head"><span class="tl-swatch is-next" aria-hidden="true"></span>What comes next</div>
        <div class="tl-era-span">Starting now</div>
        <p>Cities already test public housing and co-ops, while AI opens bigger choices.</p>
      </div>
    </div>
  </section>

  <section class="group-block">
    <h2>Start with a question</h2>
    <div class="grid-2 jsonly jsonly-grid">${qButtons}</div>
    <div id="question-result" class="question-result hidden" aria-live="polite"></div>
    <noscript>
      <ul class="list-clean">${noScriptLinks}</ul>
    </noscript>
  </section>

  <div class="cta-bar">
    <a class="btn primary" href="/explore/">Design what comes next →</a>
    <a class="btn" href="/quiz/">Take the quiz →</a>
    <a class="btn" href="/cases/">Learn from real stories →</a>
  </div>
  <script type="application/json" id="start-data">${JSON.stringify(startPayload).replace(/<\/script/gi, '<\\/script')}</script>`;

  writePage('/', layout({
    title: 'Start',
    desc: `${data.siteName} — what comes after capitalism? Compare real upgrades, custom mixes, and post-capitalist futures.`,
    url: '/',
    body,
    current: '/',
    script: startSrc,
  }));
}

// 2. EXPLORE PAGE (/explore/) — Paired Row Head-to-Head + Customize + Local Save
function buildExplore() {
  const optMap = Object.fromEntries(
    exploreData.blocks.map(b => [b.id, Object.fromEntries(b.options.map(o => [o.id, o]))])
  );
  const catOrder = Object.fromEntries(exploreData.categories.map((c, i) => [c, i]));
  const sortCats = arr => [...arr].sort((a, b) => (catOrder[a.category] ?? 99) - (catOrder[b.category] ?? 99));
  const left = presetById[exploreData.defaultLeft];
  const right = presetById[exploreData.defaultRight];

  const renderEvItem = item => {
    const cite = `<a class="cite-link" href="/citation/${esc(item.citationSlug)}/">${esc(item.citeLabel)} →</a>`;
    return `<li class="ev-item"><div class="ev-top"><span class="ev-tags"><span class="cat-tag">${esc(item.category)}</span>${evBadgeHtml(item.evidence)}</span>${cite}</div><p class="ev-text">${esc(item.text)}</p></li>`;
  };

  const fallbackBlocks = exploreData.blocks.map(blk => {
    const isDiff = left.blocks[blk.id] !== right.blocks[blk.id];
    const lo = optMap[blk.id][left.blocks[blk.id]];
    const ro = optMap[blk.id][right.blocks[blk.id]];
    return `<div class="block-pair-group">
      <div class="block-pair-head">
        <h2 class="block-pair-title">${esc(blk.label)} <span class="block-pair-hint muted">${esc(blk.hint)}</span></h2>
        <span class="${isDiff ? 'diff-pill' : 'same-pill'}">${isDiff ? 'Different' : 'Same'}</span>
      </div>
      <div class="explore-pair">
        <div class="block-row${isDiff ? ' is-diff' : ''}"><p class="side-kicker">${esc(left.title)}</p><div class="block-val">${esc(lo.label)}</div><p class="muted block-desc">${esc(lo.summary)}</p></div>
        <div class="block-row${isDiff ? ' is-diff' : ''}"><p class="side-kicker">${esc(right.title)}</p><div class="block-val">${esc(ro.label)}</div><p class="muted block-desc">${esc(ro.summary)}</p></div>
      </div>
    </div>`;
  }).join('');

  const payload = {
    defaultLeft: exploreData.defaultLeft,
    defaultRight: exploreData.defaultRight,
    categories: exploreData.categories,
    evidenceLevels: exploreData.evidenceLevels,
    blocks: exploreData.blocks,
    presets: exploreData.presets.map(p => ({
      id: p.id,
      title: p.title,
      short: p.short,
      tagline: p.tagline,
      fiction: Boolean(p.fiction),
      inStories: p.inStories !== false && !p.fiction,
      assumptions: Array.isArray(p.assumptions) ? p.assumptions : [],
      blocks: p.blocks,
      strengths: p.strengths,
      risks: p.risks,
    })),
  };

  const body = `<div>
    <h1>Explore</h1>
    <p class="lede">Compare today’s capitalism against real upgrades, custom mixes, or post-capitalist futures. Edit any building block and share your blueprint by link.</p>
  </div>
  <div id="explore-app">
    <div class="explore-pair is-heads">
      <section class="model-head-card"><h2>${esc(left.title)}</h2><p class="model-tagline">${esc(left.tagline)}</p><p><a class="card-link" href="/cases/?model=${esc(left.id)}">Stories →</a></p></section>
      <section class="model-head-card"><h2>${esc(right.title)}</h2><p class="model-tagline">${esc(right.tagline)}</p><p><a class="card-link" href="/cases/?model=${esc(right.id)}">Stories →</a></p></section>
    </div>
    <div class="block-pairs">${fallbackBlocks}</div>
    <section class="ev-section"><h2 class="ev-section-head is-pro">Strengths</h2><div class="explore-pair">
      <div class="procon-box is-pro"><p class="side-kicker-always">${esc(left.title)}</p><ul class="ev-list">${sortCats(left.strengths).map(renderEvItem).join('')}</ul></div>
      <div class="procon-box is-pro"><p class="side-kicker-always">${esc(right.title)}</p><ul class="ev-list">${sortCats(right.strengths).map(renderEvItem).join('')}</ul></div>
    </div></section>
    <section class="ev-section"><h2 class="ev-section-head is-con">Risks</h2><div class="explore-pair">
      <div class="procon-box is-con"><p class="side-kicker-always">${esc(left.title)}</p><ul class="ev-list">${sortCats(left.risks).map(renderEvItem).join('')}</ul></div>
      <div class="procon-box is-con"><p class="side-kicker-always">${esc(right.title)}</p><ul class="ev-list">${sortCats(right.risks).map(renderEvItem).join('')}</ul></div>
    </div></section>
  </div>
  <script type="application/json" id="explore-data">${JSON.stringify(payload).replace(/<\/script/gi, '<\\/script')}</script>`;

  writePage('/explore/', layout({
    title: 'Explore',
    desc: 'Compare Standard Capitalism side by side against real-world upgrades, custom mixes, or post-capitalist futures.',
    url: '/explore/',
    body,
    current: '/explore/',
    script: exploreSrc,
  }));
}

// 3. STORIES PAGE (/cases/) & INDIVIDUAL STORY PAGES (/case/<slug>/)
function buildCases() {
  const storyPresets = exploreData.presets.filter(p => p.inStories !== false && !p.fiction);
  const defaultModel = presetById[exploreData.defaultStoriesModel];
  const renderStoryCard = c => `<article class="card">
    <div>
      <p class="meta-line">${esc(c.where)} · ${esc(c.years)}</p>
      <p>${statusPill(c)}</p>
      <h3><a class="card-heading-link" href="/case/${c.slug}/">${esc(c.title)}</a></h3>
      <p>${esc(c.summary)}</p>
    </div>
    <div class="card-foot"><a class="card-link" href="/case/${c.slug}/">Read full story →</a></div>
  </article>`;

  const goodDefaultHtml = defaultModel.goodStories.map(s => caseBySlug[s]).filter(Boolean).map(renderStoryCard).join('');
  const hardDefaultHtml = defaultModel.hardStories.map(s => caseBySlug[s]).filter(Boolean).map(renderStoryCard).join('');

  const archiveCards = balancedCases.map(c => {
    const fams = (c.families || []).map(id => familyById[id]?.short || id).join(', ');
    const hay = `${c.title} ${c.where} ${c.region} ${c.topic} ${c.statusNote} ${c.summary} ${fams}`;
    return `<article class="card" data-archive-card data-haystack="${esc(hay)}">
      <div>
        <p class="meta-line">${esc(c.where)} · ${esc(c.years)}</p>
        <p>${statusPill(c)}</p>
        <h3><a class="card-heading-link" href="/case/${c.slug}/">${esc(c.title)}</a></h3>
        <p>${esc(c.summary)}</p>
      </div>
      <div class="card-foot">
        <a class="card-link" href="/case/${c.slug}/">Read full story →</a>
      </div>
    </article>`;
  }).join('');

  const payload = {
    defaultModel: exploreData.defaultStoriesModel,
    presets: storyPresets.map(p => ({
      id: p.id,
      title: p.title,
      short: p.short,
      tagline: p.tagline,
      goodStories: p.goodStories,
      hardStories: p.hardStories,
    })),
    cases: sortedCases.map(c => ({
      slug: c.slug,
      title: c.title,
      where: c.where,
      years: c.years,
      status: c.status,
      statusNote: c.statusNote,
      summary: c.summary,
    })),
  };

  const body = `<div>
    <h1>Stories</h1>
    <p class="lede">Real-world field notes from places that changed the economic rules—both what worked well and what broke.</p>
  </div>

  <div class="panel">
    <div class="picker-bar" style="margin:0 0 0.5rem">
      <label class="picker-label" for="stories-model">Stories about</label>
      <select class="select model-select" id="stories-model" style="flex:0 1 auto">
        ${storyPresets.map(p => `<option value="${esc(p.id)}"${p.id === defaultModel.id ? ' selected' : ''}>${esc(p.title)}</option>`).join('')}
      </select>
      <a class="btn" id="stories-explore-link" href="/explore/?left=capitalism&amp;right=democratic-socialism">Compare Capitalism in Explore →</a>
    </div>
    <p class="muted" id="stories-tagline" style="margin:0">${esc(defaultModel.tagline)}</p>
  </div>

  <div class="stories-columns">
    <section class="stories-col" aria-label="Where it worked well">
      <h2 class="stories-col-head is-good">Where it worked well</h2>
      <div id="stories-good" class="stories-col">${goodDefaultHtml}</div>
    </section>
    <section class="stories-col" aria-label="Where it struggled or failed">
      <h2 class="stories-col-head is-hard">Where it struggled or failed</h2>
      <div id="stories-hard" class="stories-col">${hardDefaultHtml}</div>
    </section>
  </div>

  <section class="group-block">
    <div class="action-row">
      <button type="button" class="btn jsonly" id="stories-toggle-all" aria-expanded="false">Browse all stories (${sortedCases.length})</button>
    </div>
    <div id="stories-all-panel" class="hidden" style="margin-top:1.25rem">
      <div class="search-bar" style="margin-top:0">
        <label class="sr" for="stories-all-search">Search all stories</label>
        <input class="input" id="stories-all-search" type="search" placeholder="Search places or stories..." autocomplete="off">
        <span class="muted" id="stories-all-status" aria-live="polite"></span>
      </div>
      <div class="grid-2">${archiveCards}</div>
    </div>
  </section>
  <script type="application/json" id="stories-data">${JSON.stringify(payload).replace(/<\/script/gi, '<\\/script')}</script>`;

  writePage('/cases/', layout({
    title: 'Stories',
    desc: 'Pick any economic model to explore real-world wins and struggles—including Standard Capitalism, Democratic Socialism, and worker co-ops.',
    url: '/cases/',
    body,
    current: '/cases/',
    script: storiesSrc,
  }));

  for (const c of sortedCases) {
    const fams = (c.families || []).map(id => familyById[id]).filter(Boolean);
    const mods = (c.models || []).map(slug => modelBySlug[slug]).filter(Boolean);
    const cit = citationByUrl[c.sourceUrl];
    if (!cit) throw new Error(`Missing citation for case ${c.slug} (${c.sourceUrl})`);
    const matchingPresets = storyPresets.filter(
      p => p.goodStories.includes(c.slug) || p.hardStories.includes(c.slug)
    );
    const related = balancedCases
      .filter(o => o.slug !== c.slug && (
        (c.families || []).some(fid => (o.families || []).includes(fid)) ||
        (c.exploreModels || []).some(mid => (o.exploreModels || []).includes(mid))
      ))
      .slice(0, 4);

    const modelLinksHtml = matchingPresets.length
      ? matchingPresets.map(p => `<a href="/explore/?left=capitalism&amp;right=${esc(p.id === 'capitalism' ? 'democratic-socialism' : p.id)}">${esc(p.title)}</a>`).join(' · ')
      : fams.map(f => `<a href="/family/${f.id}/">${esc(f.title)}</a>`).join(' · ');

    const caseBody = `${breadcrumbs([{ label: 'Stories', href: '/cases/' }, { label: c.title }])}
    <div>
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

    <div class="facts-dl">
      <div class="fact-box">
        <div class="fact-label">Explore this model</div>
        <p>${modelLinksHtml || '<a href="/explore/">Open Explore →</a>'}</p>
        ${mods.length ? `<p class="muted">Deeper models: ${mods.map(m => `<a href="/model/${m.slug}/">${esc(m.title)}</a>`).join(' · ')}</p>` : ''}
      </div>
      <div class="fact-box">
        <div class="fact-label">Citation</div>
        <p class="cit-head-meta">${evBadgeHtml(cit.evidence)}<span class="muted">${esc(cit.outlet)}</span></p>
        <p><a class="card-link" href="/citation/${esc(cit.slug)}/">${esc(cit.title)} →</a></p>
      </div>
    </div>

    ${related.length ? `<section class="group-block">
      <h2>More related stories</h2>
      <div class="grid-2">
        ${related.map(r => `<article class="card">
          <div>
            <p class="meta-line">${esc(r.where)} · ${esc(r.years)}</p>
            <p>${statusPill(r)}</p>
            <h3><a class="card-heading-link" href="/case/${r.slug}/">${esc(r.title)}</a></h3>
            <p>${esc(r.summary)}</p>
          </div>
          <div class="card-foot"><a class="card-link" href="/case/${r.slug}/">Read full story →</a></div>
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

// 4. QUIZ PAGE (/quiz/) — "Where do you stand?"
function buildQuiz() {
  const payload = {
    questions: exploreData.quiz.questions,
    blocks: exploreData.blocks.map(b => ({
      id: b.id,
      label: b.label,
      options: b.options.map(o => ({ id: o.id, label: o.label })),
    })),
    presets: exploreData.presets.filter(p => !p.fiction).map(p => ({
      id: p.id,
      title: p.title,
      short: p.short,
      tagline: p.tagline,
      inQuiz: Boolean(p.inQuiz),
      quizBlurb: p.quizBlurb,
      blocks: p.blocks,
    })),
  };

  const body = `<div>
    <h1>${esc(exploreData.quiz.title)}</h1>
    <p class="lede">${esc(exploreData.quiz.lede)}</p>
  </div>
  <div id="quiz-app">
    <noscript>
      <div class="panel">
        <p>Turn on JavaScript to take the interactive quiz, or compare models directly in <a href="/explore/">Explore</a>.</p>
      </div>
    </noscript>
  </div>
  <script type="application/json" id="quiz-data">${JSON.stringify(payload).replace(/<\/script/gi, '<\\/script')}</script>`;

  writePage('/quiz/', layout({
    title: 'Quiz',
    desc: 'Answer seven fair economic trade-offs to discover which economic model matches your instincts and compare it against Standard Capitalism.',
    url: '/quiz/',
    body,
    current: '/quiz/',
    script: quizSrc,
  }));
}

// 5. DEEP REFERENCE FAMILY PAGES (/family/<slug>/)
function buildFamilies() {
  for (const f of data.families) {
    const ms = modelsByFamily[f.id];
    const cs = casesByFamily[f.id];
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
        <a class="card-link" href="/case/${c.slug}/">Read full story →</a>
      </div>
    </article>`).join('');

    const exploreMatch = exploreData.presets.find(p => (p.familyIds || []).includes(f.id));
    const exploreHref = exploreMatch ? `/explore/?left=capitalism&amp;right=${exploreMatch.id}` : '/explore/';

    const body = `${breadcrumbs([{ label: 'Explore', href: '/explore/' }, { label: f.title }])}
    <div>
      <p class="meta-line">${esc(group.title)}</p>
      <h1>${esc(f.title)}</h1>
      <p class="lede">${esc(f.oneLine)}</p>
      <div class="action-row">
        <a class="btn primary" href="${exploreHref}">Compare vs. Capitalism →</a>
        <a class="btn" href="/cases/?model=${esc(exploreMatch ? exploreMatch.id : 'capitalism')}">See Stories →</a>
      </div>
    </div>

    <div class="panel">
      <h2>How daily life works</h2>
      ${renderParagraphs(f.dailyLife)}
    </div>

    <section class="group-block">
      <h2>Models in this family</h2>
      <div class="grid-2">${modelCards}</div>
    </section>

    <section class="group-block">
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

    <section class="group-block">
      <h2>What economists call this</h2>
      <p class="muted">${esc(f.formalTerms)}</p>
    </section>`;

    writePage(`/family/${f.id}/`, layout({
      title: f.title,
      desc: f.oneLine,
      url: `/family/${f.id}/`,
      body,
      current: '/explore/',
    }));
  }
}

// 6. INDIVIDUAL MODEL PAGES (/model/<slug>/)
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
              <div class="card-foot"><a class="card-link" href="/case/${c.slug}/">Read full story →</a></div>
            </article>`).join('')}
          </div>
        </section>`
      : `<section class="group-block">
          <h2>Real-world stories</h2>
          <p class="panel muted">No full-scale real-world trial matches this exact blueprint yet. Explore related stories across <a href="/family/${f.id}/">${esc(f.title)}</a>.</p>
        </section>`;

    const body = `${breadcrumbs([
      { label: 'Explore', href: '/explore/' },
      { label: f.title, href: `/family/${f.id}/` },
      { label: m.title },
    ])}
    <div>
      <p class="meta-line">Family: <a href="/family/${f.id}/">${esc(f.title)}</a> · ${esc(m.maturity)}</p>
      <h1>${esc(m.title)}</h1>
    </div>
    <div class="panel">
      <h2>How it works</h2>
      <p>${esc(m.mechanism)}</p>
    </div>
    <div class="facts-dl">
      <div class="fact-box"><div class="fact-label">Who dreamed it up</div><p>${esc(m.originators)}</p></div>
      <div class="fact-box"><div class="fact-label">The catch</div><p>${esc(m.limits)}</p></div>
    </div>

    ${casesSection}

    ${peers.length ? `<section class="group-block">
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
      current: '/explore/',
    }));
  }
}

// 7. CITATIONS LIBRARY (/citations/) & INDIVIDUAL CITATION PAGES (/citation/<slug>/)
function buildCitations() {
  const catOrder = Object.fromEntries(exploreData.categories.map((c, i) => [c, i]));
  const exploreUsesBySlug = Object.fromEntries(citationsData.citations.map(c => [c.slug, []]));
  const storyUsesBySlug = Object.fromEntries(citationsData.citations.map(c => [c.slug, []]));

  for (const c of sortedCases) {
    const cit = citationByUrl[c.sourceUrl];
    if (cit) storyUsesBySlug[cit.slug].push(c);
  }

  for (const p of exploreData.presets) {
    for (const [kind, list] of [['Strength', p.strengths], ['Risk', p.risks]]) {
      for (const item of list) {
        if (!exploreUsesBySlug[item.citationSlug]) {
          throw new Error(`Unknown citationSlug "${item.citationSlug}" on preset "${p.id}"`);
        }
        exploreUsesBySlug[item.citationSlug].push({
          scope: 'preset',
          presetId: p.id,
          presetTitle: p.title,
          fiction: Boolean(p.fiction),
          kind,
          category: item.category,
          evidence: item.evidence,
          text: item.text,
        });
      }
    }
  }

  // Also capture block-only citations so every citation shows where it is used in Explore
  for (const b of exploreData.blocks) {
    for (const o of b.options) {
      for (const [kind, item] of [['Strength', o.strength], ['Risk', o.risk]]) {
        if (!exploreUsesBySlug[item.citationSlug]) {
          throw new Error(`Unknown citationSlug "${item.citationSlug}" on block "${b.id}.${o.id}"`);
        }
        const already = exploreUsesBySlug[item.citationSlug].some(u => u.text === item.text);
        if (!already) {
          exploreUsesBySlug[item.citationSlug].push({
            scope: 'block',
            blockLabel: `${b.label}: ${o.label}`,
            kind,
            category: item.category,
            evidence: item.evidence,
            text: item.text,
          });
        }
      }
    }
  }

  const evidenceOrder = { Observed: 0, Debated: 1, Theory: 2, Fiction: 3 };
  const sortedCitations = [...citationsData.citations].sort((a, b) =>
    (evidenceOrder[a.evidence] ?? 9) - (evidenceOrder[b.evidence] ?? 9) || a.title.localeCompare(b.title)
  );

  const citationCardsHtml = sortedCitations.map(cit => {
    const uses = exploreUsesBySlug[cit.slug] || [];
    const stories = storyUsesBySlug[cit.slug] || [];
    const cats = [...new Set(uses.map(u => u.category))]
      .sort((a, b) => (catOrder[a] ?? 99) - (catOrder[b] ?? 99));
    const modelNames = [...new Set(uses.map(u => u.presetTitle || u.blockLabel).filter(Boolean))];
    const storyTitles = stories.map(s => `${s.title} ${s.where}`);
    const hay = [cit.title, cit.outlet, cit.evidence, cit.summary, ...cats, ...modelNames, ...storyTitles].join(' ');

    return `<article class="card" data-cit-card data-ev="${esc(cit.evidence)}" data-cats="${esc(cats.join('|'))}" data-haystack="${esc(hay)}">
      <div>
        <div class="cit-head-meta">${evBadgeHtml(cit.evidence)}<span class="muted">${esc(cit.outlet)}</span></div>
        <h3><a class="card-heading-link" href="/citation/${esc(cit.slug)}/">${esc(cit.title)}</a></h3>
        <p>${esc(cit.summary)}</p>
        ${cats.length ? `<div class="ev-tags">${cats.map(cat => `<span class="cat-tag">${esc(cat)}</span>`).join('')}</div>` : ''}
      </div>
      <div class="card-foot">
        <a class="card-link" href="/citation/${esc(cit.slug)}/">Explore citation →</a>
      </div>
    </article>`;
  }).join('');

  const evChips = ['All', ...citationsData.evidenceLevels].map(ev =>
    `<button type="button" class="chip" data-ev-filter="${esc(ev)}" aria-pressed="${ev === 'All' ? 'true' : 'false'}">${esc(ev)}</button>`
  ).join('');

  const catOptions = exploreData.categories.map(c =>
    `<option value="${esc(c)}">${esc(c)}</option>`
  ).join('');

  const libraryBody = `<div>
    <h1>Citations</h1>
    <p class="lede">Every study, report, blueprint, and sci-fi reference cited on Econ99. Open any citation to read its summary and see where it appears across the site.</p>
    <div class="ev-legend" aria-label="Evidence levels">
      <span class="ev-legend-item">${evBadgeHtml('Observed')} Real-world data</span>
      <span class="ev-legend-item">${evBadgeHtml('Debated')} Conflicting studies</span>
      <span class="ev-legend-item">${evBadgeHtml('Theory')} Untested blueprint</span>
      <span class="ev-legend-item">${evBadgeHtml('Fiction')} Imagined future</span>
    </div>
  </div>

  <div class="search-bar jsonly jsonly-flex">
    <label class="sr" for="citations-search">Search citations</label>
    <input class="input" id="citations-search" type="search" placeholder="Search titles, publishers, places, or topics..." autocomplete="off">
    <label class="sr" for="citations-cat">Filter by topic</label>
    <select class="select" id="citations-cat">
      <option value="">All topics</option>
      ${catOptions}
    </select>
    <button type="button" class="btn" id="citations-reset">Reset</button>
  </div>

  <div class="chips jsonly jsonly-flex" role="group" aria-label="Filter by evidence type">${evChips}</div>
  <p class="muted jsonly" id="citations-status" aria-live="polite"></p>

  <div class="grid-2">${citationCardsHtml}</div>
  <div id="citations-empty" class="panel hidden"><p class="muted">No citations match those filters. Try clearing your search or picking All.</p></div>
  <div class="pager-bar jsonly jsonly-flex">
    <button type="button" class="btn hidden" id="citations-more">Show more</button>
  </div>`;

  writePage('/citations/', layout({
    title: 'Citations',
    desc: 'Search and filter every study, policy report, economic blueprint, and sci-fi reference cited across Econ99.',
    url: '/citations/',
    body: libraryBody,
    current: null,
    script: citationsSrc,
  }));

  // Individual citation pages (/citation/<slug>/) with structural breadcrumbs
  for (const cit of sortedCitations) {
    const uses = exploreUsesBySlug[cit.slug] || [];
    const stories = storyUsesBySlug[cit.slug] || [];

    const exploreSection = uses.length
      ? `<section class="group-block">
          <h2>Cited in Explore</h2>
          <ul class="ev-list">
            ${uses.map(u => {
              const targetHref = u.scope === 'preset'
                ? `/explore/?left=capitalism&amp;right=${esc(u.presetId === 'capitalism' ? 'democratic-socialism' : u.presetId)}`
                : '/explore/';
              const linkLabel = u.scope === 'preset' ? u.presetTitle : `Building block (${u.blockLabel})`;
              const kindClass = u.kind === 'Strength' ? 'active' : 'mixed';
              return `<li class="ev-item">
                <div class="ev-top">
                  <span class="ev-tags">
                    <span class="status ${kindClass}">${esc(u.kind)}</span>
                    <span class="cat-tag">${esc(u.category)}</span>
                    ${evBadgeHtml(u.evidence)}
                  </span>
                  <a class="cite-link" href="${targetHref}">${esc(linkLabel)} →</a>
                </div>
                <p class="ev-text">${esc(u.text)}</p>
              </li>`;
            }).join('')}
          </ul>
        </section>`
      : '';

    const storiesSection = stories.length
      ? `<section class="group-block">
          <h2>Cited in Stories</h2>
          <div class="grid-2">
            ${stories.map(c => `<article class="card">
              <div>
                <p class="meta-line">${esc(c.where)} · ${esc(c.years)}</p>
                <p>${statusPill(c)}</p>
                <h3><a class="card-heading-link" href="/case/${esc(c.slug)}/">${esc(c.title)}</a></h3>
                <p>${esc(c.summary)}</p>
              </div>
              <div class="card-foot"><a class="card-link" href="/case/${esc(c.slug)}/">Read full story →</a></div>
            </article>`).join('')}
          </div>
        </section>`
      : '';

    const detailBody = `${breadcrumbs([{ label: 'Citations', href: '/citations/' }, { label: cit.title }])}
    <div>
      <div class="cit-head-meta">${evBadgeHtml(cit.evidence)}<span class="muted">${esc(cit.outlet)}</span></div>
      <h1>${esc(cit.title)}</h1>
      <p class="lede">${esc(cit.summary)}</p>
      <div class="action-row">
        <a class="btn primary" href="${esc(cit.url)}" target="_blank" rel="noopener">Open original (${esc(cit.outlet)}) ↗</a>
        <a class="btn" href="/citations/">All citations</a>
      </div>
    </div>
    ${exploreSection}
    ${storiesSection}`;

    writePage(`/citation/${cit.slug}/`, layout({
      title: cit.title,
      desc: `${cit.evidence} citation (${cit.outlet}): ${cit.summary}`,
      url: `/citation/${cit.slug}/`,
      body: detailBody,
      current: null,
    }));
  }
}

// 8. ABOUT PAGE (/about/ — EV-PAGE-1..3)
function buildAbout() {
  const body = `<div>
    <h1>About ${esc(data.siteName)}</h1>
    <p class="lede">Humanity has upgraded its economic rules before. ${esc(data.siteName)} helps everyday people explore what should come after capitalism.</p>
    <p>Industrial capitalism brought rapid tech breakthroughs alongside severe inequality and decades of hidden climate harm. Cities already test public housing, worker co-ops, and shared funds, while AI forces bigger choices.</p>
    <p>Every model links to documented evidence—both what worked and what broke—so anyone can help design what comes next.</p>
  </div>

  <section class="group-block" id="capitalism-baseline">
    <h2>Why capitalism won the room</h2>
    <div class="panel">
      <p>${esc(data.baseline.whyDominant)}</p>
      <p class="muted">${esc(data.baseline.limits)}</p>
    </div>
    <h3>Non-market rules you already use</h3>
    <div class="facts-dl">
      <div class="fact-box"><div class="fact-label">Household care</div><p>Families cook, clean, and care for kids and elders out of love and duty, not invoices. That unpaid work is worth over $10 trillion a year worldwide.</p></div>
      <div class="fact-box"><div class="fact-label">Emergency rooms and firefighters</div><p>Fire crews, 911, and ER triage help the most urgent case first, never the highest bidder. Nobody haggles over price while a house burns.</p></div>
      <div class="fact-box"><div class="fact-label">Blood drives and kidney swaps</div><p>Volunteers give blood for free, and hospitals match donated kidneys across chains of strangers with zero cash changing hands.</p></div>
      <div class="fact-box"><div class="fact-label">Public parks, roads, and schools</div><p>Towns pool taxes to keep parks, sidewalks, local roads, and K–12 schools open to everyone at the door.</p></div>
      <div class="fact-box"><div class="fact-label">Public libraries and tool shares</div><p>Local taxes pay for books, drills, bikes, and gear once, then neighbors borrow them free at the counter.</p></div>
      <div class="fact-box"><div class="fact-label">GPS, weather alerts, and open science</div><p>Public satellites guide every phone map, national agencies share storm warnings free, and public grants fund basic medical science.</p></div>
      <div class="fact-box"><div class="fact-label">Wikipedia and open software</div><p>Open licenses run Wikipedia, Linux, and the internet’s core plumbing. Tech firms still fund over 80% of Linux kernel work.</p></div>
      <div class="fact-box"><div class="fact-label">Inside big companies</div><p>Walmart and Amazon move stock between warehouses by live data, not internal auctions. They still rely on outside market prices for wages and sales (Ronald Coase and Friedrich Hayek).</p></div>
      <div class="fact-box"><div class="fact-label">Mutual aid and co-ops</div><p>Neighbors stock food pantries, join member-owned credit unions, and step in first with food and shelter after floods or storms.</p></div>
      <div class="fact-box"><div class="fact-label">Voting and juries</div><p>Democracies give each person one vote on laws and trials. Buying a vote or a jury seat is illegal.</p></div>
    </div>
  </section>

  <section class="group-block">
    <h2>How we keep this honest</h2>
    <div class="facts-dl">
      <div class="fact-box"><div class="fact-label">Fair market baseline</div><p>Standard capitalism sits right on <a href="/explore/">Explore</a> and <a href="/cases/">Stories</a>, showing both its breakthroughs and its blind spots.</p></div>
      <div class="fact-box"><div class="fact-label">Failures up front</div><p>Every model in <a href="/cases/">Stories</a> pairs places where it worked well beside places where it struggled or failed.</p></div>
      <div class="fact-box"><div class="fact-label">Evidence badges &amp; citations</div><p>Every claim is labeled Observed, Debated, Theory, or Fiction with its own page in <a href="/citations/">Citations</a>.</p></div>
      <div class="fact-box"><div class="fact-label">Private in your browser</div><p>Your custom models in <a href="/explore/">Explore</a> and answers in <a href="/quiz/">Quiz</a> stay private in your browser.</p></div>
    </div>
  </section>

  <section class="group-block">
    <h2>What we count</h2>
    <p>Each page view logs the page URL, referring host, time, and rough region so we know what people read. We set no cookies and never store IP addresses.</p>
  </section>

  <p><a href="/">Start</a> · <a href="/explore/">Explore</a> · <a href="/cases/">Stories</a> · <a href="/quiz/">Quiz</a> · <a href="/citations/">Citations</a></p>`;

  writePage('/about/', layout({
    title: 'About',
    desc: `What ${data.siteName} covers, why capitalism spread, and how Explore, Stories, Quiz, and Citations stay balanced.`,
    url: '/about/',
    body,
    current: null,
  }));
}

// 9. 404 PAGE (/404.html — EV-PAGE-24)
function buildNotFound() {
  const body = `<div>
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

function buildComics() {
  const safeJson = JSON.stringify({ catalog: studioCatalog, comics: sampleComics })
    .replace(/</g, '\\u003c');
  const body = `
<section class="page-head">
  <h1>No Charge Comics</h1>
  <p class="lede">Short strips from the year 2075 poking fun at early-2000s economic habits. Step through one frame at a time, switch to the full strip, or <a href="/studio/">open the Comic Studio</a> to make your own.</p>
</section>
<div id="comic-player-root" class="comic-shell">
  <p>Loading comic player…</p>
</div>
<section id="feedback" class="comic-companion">
  <h2>Got thoughts or a comic idea?</h2>
  <p>Send a note about a strip, suggest an early-2000s economic quirk to roast, or tell us what landed.</p>
  <form id="comic-feedback-form" class="comic-feedback-form" method="post" action="/feedback?page=/comics/">
    <input type="hidden" name="type" value="suggestion">
    <input type="hidden" name="openedAt" id="feedback-opened-at" value="0">
    <label class="studio-field">Your note
      <textarea class="studio-input" name="note" rows="3" maxlength="4000" required placeholder="What made you laugh, or what should No Charge tackle next?"></textarea>
    </label>
    <label class="studio-field">Email (optional, if you want a reply)
      <input class="studio-input" type="email" name="email" maxlength="254" autocomplete="email" placeholder="you@example.com">
    </label>
    <label aria-hidden="true" class="hp-field">Leave this empty
      <input type="text" name="website" tabindex="-1" autocomplete="off">
    </label>
    <div class="studio-btn-row">
      <button type="submit" class="btn primary">Send feedback</button>
      <span id="comic-feedback-status" class="studio-status" role="status" aria-live="polite"></span>
    </div>
  </form>
</section>
<script id="comics-bootstrap" type="application/json">${safeJson}</script>
`;
  writePage('/comics/', layout({
    title: 'No Charge Comics · Econ99',
    desc: 'Frame-by-frame post-capitalism comics from No Charge, a 2075 neighborhood museum and repair shop.',
    url: '/comics/',
    body,
    current: '/comics/',
    scripts: [comicEngineSrc, comicsPlayerSrc],
  }));
}

function buildStudio() {
  const safeJson = JSON.stringify({ catalog: studioCatalog, comics: sampleComics })
    .replace(/</g, '\\u003c');
  const body = `
<div id="comic-studio-root" class="studio-shell">
  <h1 class="studio-h1">Comic Studio</h1>
  <p>Loading Comic Studio…</p>
</div>
<script id="studio-bootstrap" type="application/json">${safeJson}</script>
`;
  writePage('/studio/', layout({
    title: 'Comic Studio · Econ99',
    desc: 'Layer-by-layer open-source HTML comic builder for No Charge strips on Econ99.',
    url: '/studio/',
    body,
    current: '/comics/',
    wrapClass: 'studio-wrap',
    scripts: [comicEngineSrc, comicStudioSrc],
  }));
}

function buildAccount() {
  const body = `
<section class="page-head">
  <h1>Account</h1>
  <p class="lede">Manage your MemberSpark sign-in and Comic Studio standing on Econ99.</p>
</section>
<div id="account-page-root">
  <div class="comic-companion">
    <h2>Sign in to Econ99</h2>
    <p>Sign in with your MemberSpark account to save cloud comic drafts, remix strips, and collaborate with AI agents.</p>
    <a class="btn primary" href="/auth/memberspark/sign-in?returnTo=/studio/">Sign in with MemberSpark</a>
  </div>
</div>
`;
  writePage('/account/', layout({
    title: 'Account · Econ99',
    desc: 'Manage your MemberSpark sign-in, Comic Studio drafts, and publisher standing on Econ99.',
    url: '/account/',
    body,
    current: null,
  }));
}

function buildSignedOut() {
  const body = `
<section class="page-head">
  <h1>Signed out</h1>
  <p class="lede">You have signed out of Econ99 and MemberSpark.</p>
</section>
<div class="comic-companion">
  <p>Your session on this browser has ended. Sign back in anytime to continue saving drafts in the Comic Studio.</p>
  <div class="studio-btn-row">
    <a class="btn primary" href="/auth/memberspark/sign-in?returnTo=/studio/">Sign in again</a>
    <a class="btn ghost" href="/comics/">Back to Comics</a>
    <a class="btn ghost" href="/">Home</a>
  </div>
</div>
`;
  const html = layout({
    title: 'Signed out · Econ99',
    desc: 'You have signed out of Econ99.',
    url: '/auth/memberspark/signed-out',
    body,
    current: null,
    noindex: true,
  });
  fs.writeFileSync(
    path.join(repo, 'worker/signed-out-page.js'),
    `// Generated by scripts/build.mjs — served by worker/studio.js at /auth/memberspark/signed-out\nexport const SIGNED_OUT_HTML = ${JSON.stringify(html)};\n`
  );
}

// Keep fingerprinted Studio catalog for Worker GET /api/studio/catalog (never published in site/)
fs.writeFileSync(path.join(repo, 'worker/studio-catalog.json'), JSON.stringify(studioCatalog, null, 2) + '\n');

buildStart();
buildExplore();
buildCases();
buildComics();
buildStudio();
buildAccount();
buildSignedOut();
buildQuiz();
buildFamilies();
buildModels();
buildCitations();
buildAbout();
buildNotFound();

// Static robots.txt (EV-PAGE-19)
fs.writeFileSync(path.join(out, 'robots.txt'), `User-agent: *\nAllow: /\n\nSitemap: ${BASE}/sitemap.xml\n`);

// Static _headers (EV-PAGE-46..48, no /assets/* splat rule!)
const pageRule = 'Cache-Control: max-age=0, must-revalidate, public';
const pageRoutes = ['/', '/explore/*', '/cases/*', '/case/*', '/comics/*', '/studio/*', '/account/*', '/quiz/*', '/family/*', '/model/*', '/citations/*', '/citation/*', '/about/*', '/404.html'];
const assetFiles = fs.readdirSync(path.join(out, 'assets')).sort();
const iconRoutes = ['/icons/*', '/icon.svg', '/favicon.ico', '/apple-touch-icon.png', '/manifest.webmanifest'];
fs.writeFileSync(
  path.join(out, '_headers'),
  pageRoutes.map(p => `${p}\n  ${pageRule}`).join('\n') + '\n' +
  assetFiles.map(f => `/assets/${f}\n  Cache-Control: public, max-age=31536000, immutable`).join('\n') + '\n' +
  `/studio-art/*\n  Cache-Control: public, max-age=31536000, immutable\n` +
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

console.log(`Built ${urls.length} static pages (${exploreData.presets.length} Explore presets, ${sortedCases.length} stories, ${citationsData.citations.length} citations, ${exploreData.quiz.questions.length} quiz questions) into ${path.relative(repo, out)}/`);
