// Freshness standard check (AK-4, EV-PAGE-45, 47, 48) calling vendored app-kit/freshness.
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { checkFreshness } from '../vendor/app-kit/freshness/freshness.mjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(repo, 'site');

before(() => {
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: repo, stdio: 'pipe' });
});

test('app-kit freshness check passes with zero failures against built site and _headers', () => {
  const res = checkFreshness({
    dist: site,
    headers: path.join(site, '_headers'),
  });
  assert.deepEqual(res.failures, [], JSON.stringify(res.failures, null, 2));
});
