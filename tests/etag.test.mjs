import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(repo, 'site');
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e =>
  e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]
);

before(() => {
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: repo, stdio: 'pipe' });
});

const pages = () => walk(site)
  .filter(f => f.endsWith('.html') && path.basename(f) !== '404.html')
  .map(f => ['/' + path.relative(site, f).split(path.sep).join('/').replace(/index\.html$/, ''), f]);

const etags = () => JSON.parse(fs.readFileSync(path.join(repo, 'worker/etags.json'), 'utf8'));

test('worker/etags.json holds a weak SHA-1 ETag for every built HTML page and is not published in site/', () => {
  const e = etags();
  const ps = pages();
  assert.ok(ps.length >= 115, `expected >=115 pages, got ${ps.length}`);
  assert.deepEqual(Object.keys(e).sort(), ps.map(p => p[0]).sort());
  for (const [u, f] of ps) {
    const sha = crypto.createHash('sha1').update(fs.readFileSync(f)).digest('hex').slice(0, 16);
    assert.equal(e[u], `W/"${sha}"`, u);
  }
  assert.ok(!fs.existsSync(path.join(site, 'etags.json')));
});

test('wrangler run_worker_first covers page routes and counter, never /assets/*', () => {
  const t = fs.readFileSync(path.join(repo, 'wrangler.toml'), 'utf8');
  const list = JSON.parse(t.match(/^run_worker_first\s*=\s*(\[.*\])$/m)[1]);
  assert.ok(!list.some(p => p.startsWith('/assets')), 'static assets must bypass Worker');
  for (const p of ['/', '/explore/*', '/cases/*', '/case/*', '/comics/*', '/studio/*', '/account/*', '/quiz/*', '/family/*', '/model/*', '/citations/*', '/citation/*', '/about/*', '/c/c.js', '/c/count', '/auth/memberspark/*', '/api/studio/*', '/feedback']) {
    assert.ok(list.includes(p), `missing ${p} in run_worker_first`);
  }
});

const mockEnv = calls => ({
  COUNTER: { fetch: async () => new Response('c') },
  AUDIT: { send: async () => {} },
  ASSETS: {
    fetch: async r => {
      calls.push(r);
      return new Response('<html>', {
        status: 200,
        headers: { 'content-type': 'text/html; charset=utf-8' },
      });
    },
  },
});

test('worker answers 304 without touching ASSETS on matching If-None-Match, and 200 with ETag otherwise', async () => {
  const { default: worker } = await import('../worker/index.js');
  const e = etags();
  const u = '/family/basic-services/';
  const calls = [];

  const r304 = await worker.fetch(new Request(`https://econ99.certifiable.media${u}`, {
    headers: { 'if-none-match': e[u] },
  }), mockEnv(calls));
  assert.equal(r304.status, 304);
  assert.equal(r304.headers.get('etag'), e[u]);
  assert.equal(await r304.text(), '');
  assert.equal(calls.length, 0);

  const r200 = await worker.fetch(new Request(`https://econ99.certifiable.media${u}`), mockEnv(calls));
  assert.equal(r200.status, 200);
  assert.equal(r200.headers.get('etag'), e[u]);
  assert.equal(r200.headers.get('cache-control'), 'max-age=0, must-revalidate, public');
  assert.equal(r200.headers.get('x-served-by'), 'worker');
  assert.equal(calls.length, 1);
});
