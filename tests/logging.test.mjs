// Central logging tests matching writers-atlas and app-kit services/log.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(repo, f), 'utf8');

test('wrangler.toml turns Workers Logs observability on', () => {
  assert.match(read('wrangler.toml'), /^\[observability\]\nenabled\s*=\s*true$/m);
});

test('app-kit log-check.mjs passes and deploy workflow runs it before wrangler deploy', () => {
  const r = spawnSync(
    process.execPath,
    ['vendor/app-kit/services/log-check.mjs', '--product', 'economic-alternatives', '--logging', 'logging.json', '--wrangler', 'wrangler.toml', '--source', 'worker/index.js'],
    { cwd: repo, encoding: 'utf8' }
  );
  assert.equal(r.status, 0, r.stderr || r.stdout);
  const y = read('.github/workflows/deploy.yml');
  assert.ok(y.includes('check:log') && y.indexOf('check:log') < y.indexOf('npx wrangler deploy'));
});

const capture = async fn => {
  const lines = [];
  const orig = console.error;
  console.error = s => lines.push(JSON.parse(s));
  try { return [await fn(), lines]; } finally { console.error = orig; }
};

const baseEnv = over => ({
  ASSETS: { fetch: async () => new Response('ok', { status: 200 }) },
  COUNTER: { fetch: async () => new Response('c', { status: 200 }) },
  AUDIT: { send: async () => {} },
  ...over,
});

test('a 5xx from the counter logs counter.failed and passes response through', async () => {
  const { default: worker } = await import('../worker/index.js');
  const [res, lines] = await capture(() =>
    worker.fetch(new Request('https://economic-alternatives.certifiable.media/c/c.js'), baseEnv({
      COUNTER: { fetch: async () => new Response('err', { status: 503 }) },
    }))
  );
  assert.equal(res.status, 503);
  assert.deepEqual(lines.map(l => l.signature), ['counter.failed']);
});

test('an unexpected throw logs unhandled by error name only (never message text)', async () => {
  const { default: worker } = await import('../worker/index.js');
  const [, lines] = await capture(() =>
    worker.fetch(new Request('https://economic-alternatives.certifiable.media/c/count'), baseEnv({
      COUNTER: { fetch: async () => { throw new TypeError('sensitive payload'); } },
    })).catch(() => null)
  );
  assert.deepEqual(lines.map(l => [l.signature, l.errName]), [['unhandled', 'TypeError']]);
  assert.ok(!JSON.stringify(lines).includes('sensitive payload'));
});

test('a healthy request logs nothing', async () => {
  const { default: worker } = await import('../worker/index.js');
  const [res, lines] = await capture(() =>
    worker.fetch(new Request('https://economic-alternatives.certifiable.media/c/count'), baseEnv())
  );
  assert.equal(res.status, 200);
  assert.deepEqual(lines, []);
});

test('daily cron plants watch.planted error line and platform audit event', async () => {
  const { default: worker } = await import('../worker/index.js');
  const sent = [];
  const [, lines] = await capture(() =>
    worker.scheduled({ cron: '29 9 * * *' }, baseEnv({ AUDIT: { send: async e => { sent.push(e); } } }))
  );
  assert.deepEqual(lines.map(l => l.signature), ['watch.planted']);
  assert.deepEqual(sent.map(e => [e.action, e.audience]), [['watch.planted', 'platform']]);
});
