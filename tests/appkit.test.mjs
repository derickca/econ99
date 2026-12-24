// App-kit pin integrity tests (AK-2, AK-3, AK-4).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const vendor = path.join(repo, 'vendor/app-kit');
const PIN_COMMIT = 'f97aa7a1385acde48e1632bee2abd2c490e852d3'; // app-kit v1.19.0 adding signin-memberspark + agents + ui-memberspark for Open Source Comics Studio (econ99 #5)
const TOOL = 'vendor/app-kit/signin-shared/test-pin.mjs';
const pinTool = () => import(pathToFileURL(path.join(repo, TOOL)).href);

test('app-kit.pin.json pins app-kit f97aa7a with signin-memberspark, services, freshness and agent-report kits', () => {
  const rec = JSON.parse(fs.readFileSync(path.join(repo, 'app-kit.pin.json'), 'utf8'));
  assert.equal(rec.commit, PIN_COMMIT);
  assert.deepEqual(rec.kits, ['signin-memberspark', 'services', 'freshness', 'agent-report']);
  assert.ok('vendor/app-kit/signin-memberspark/memberspark.js' in rec.files);
  assert.ok('vendor/app-kit/agents/agents.js' in rec.files);
  assert.ok('vendor/app-kit/services/index.js' in rec.files);
  assert.ok('vendor/app-kit/freshness/freshness.mjs' in rec.files);
  assert.ok('vendor/app-kit/agent-report/agent-report.js' in rec.files);
  assert.ok(TOOL in rec.files);
});

test('vendored app-kit copy matches app-kit.pin.json with zero drift', async () => {
  const { checkPin } = await pinTool();
  const r = checkPin(repo);
  assert.deepEqual({ changed: r.changed, extra: r.extra, missing: r.missing }, { changed: [], extra: [], missing: [] });
  assert.equal(r.ok, true);
});

test('any edit or extra file inside vendor/app-kit is caught', async () => {
  const { checkPin } = await pinTool();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ea-pin-'));
  try {
    fs.cpSync(vendor, path.join(tmp, 'vendor/app-kit'), { recursive: true });
    fs.copyFileSync(path.join(repo, 'app-kit.pin.json'), path.join(tmp, 'app-kit.pin.json'));
    assert.equal(checkPin(tmp).ok, true);
    fs.appendFileSync(path.join(tmp, 'vendor/app-kit/services/log.js'), '\n// drift\n');
    fs.writeFileSync(path.join(tmp, 'vendor/app-kit/services/extra.js'), 'export {};\n');
    const r = checkPin(tmp);
    assert.equal(r.ok, false);
    assert.deepEqual(r.changed, ['vendor/app-kit/services/log.js']);
    assert.deepEqual(r.extra, ['vendor/app-kit/services/extra.js']);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('branch test workflow runs on self-hosted runner with no deploy secrets', () => {
  const y = fs.readFileSync(path.join(repo, '.github/workflows/test.yml'), 'utf8');
  assert.match(y, /branches-ignore:\s*\[\s*main\s*\]/);
  assert.match(y, /runs-on:\s*\[\s*self-hosted,\s*linux,\s*econ99\s*\]/);
  assert.doesNotMatch(y, /secrets\.|wrangler|smoke/i);
});
