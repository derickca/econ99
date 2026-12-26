// Production read-back check after a deploy (Test, Build and Release Standard §4).
// Usage: node scripts/smoke.mjs [base-url]
import { retryFetch } from './retry.mjs';

const base = (process.argv[2] || 'https://econ99.certifiable.media').replace(/\/$/, '');
const checks = [
  ['/', 200, '<title>'],
  ['/explore/', 200, '<title>'],
  ['/cases/', 200, '<title>'],
  ['/quiz/', 200, '<title>'],
  ['/family/basic-services/', 200, '<title>'],
  ['/model/community-land-trusts/', 200, '<title>'],
  ['/case/soviet-gosplan/', 200, '<title>'],
  ['/case/container-shipping-scale/', 200, '<title>'],
  ['/citations/', 200, '<title>'],
  ['/citation/trekonomics/', 200, '<title>'],
  ['/comics/', 200, '<title>'],
  ['/studio/', 200, '<title>'],
  ['/account/', 200, '<title>'],
  ['/auth/memberspark/signed-out', 200, '<title>'],
  ['/api/studio/catalog', 200, '"scenes"'],
  ['/api/studio/directions', 200, 'Econ99'],
  ['/api/studio/me', 200, '"apiReady":true'],
  ['/api/studio/comics?scope=official', 200, '"comics"'],
  ['/about/', 200, '<title>'],
  ['/sitemap.xml', 200, '<urlset'],
  ['/robots.txt', 200, 'Sitemap:'],
  ['/c/c.js', 200, null],
  [`/no-such-page-${Date.now()}/`, 404, null],
];

let failed = 0;
const report = (ok, text) => {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${text}`);
};

for (const [p, status, needle] of checks) {
  const { res, body, error } = await retryFetch(base + p);
  const ok = Boolean(res && res.status === status && (!needle || body.includes(needle)));
  report(ok, `${p} expected ${status}, got ${res ? res.status : error || 'no response'}`);
}

const home = await retryFetch(base + '/');
const cssPath = home.body.match(/href="(\/assets\/site\.[0-9a-f]{8}\.css)"/)?.[1];
report(Boolean(cssPath), 'home links a fingerprinted stylesheet');

if (cssPath) {
  const headerChecks = [
    ['/', /max-age=0, must-revalidate/, /^W\//],
    [cssPath, /max-age=31536000, immutable/, null],
    ['/icons/icon-192.png', /max-age=0, must-revalidate/, null],
  ];
  for (const [p, cc, etag] of headerChecks) {
    const { res } = await retryFetch(base + p);
    const c = res?.headers.get('cache-control') || '';
    const e = res?.headers.get('etag') || '';
    console.log(`     ${p} cache-control: ${c} etag: ${e}`);
    report(Boolean(res && res.status === 200 && cc.test(c) && (!etag || etag.test(e))), `${p} freshness headers`);
  }
}

process.exit(failed ? 1 : 0);
