import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const data = JSON.parse(fs.readFileSync(path.join(repo, 'data/catalog.json'), 'utf8'));

test('catalog holds 11 families, 46 distinct models, 50+ empirical cases, and 6 debates', () => {
  assert.equal(data.families.length, 11);
  assert.equal(data.models.length, 46);
  assert.ok(data.cases.length >= 50, `expected >=50 cases, got ${data.cases.length}`);
  assert.equal(data.debates.length, 6);
});

test('all IDs and slugs are unique and cross-references resolve cleanly', () => {
  const familyIds = new Set(data.families.map(f => f.id));
  assert.equal(familyIds.size, data.families.length, 'duplicate family id');

  const modelSlugs = new Set(data.models.map(m => m.slug));
  assert.equal(modelSlugs.size, data.models.length, 'duplicate model slug');
  for (const m of data.models) {
    assert.ok(familyIds.has(m.family), `model ${m.slug} references missing family ${m.family}`);
  }

  const caseSlugs = new Set(data.cases.map(c => c.slug));
  assert.equal(caseSlugs.size, data.cases.length, 'duplicate case slug');
  const validStatuses = new Set(['failed', 'ended', 'mixed', 'active']);
  for (const c of data.cases) {
    assert.ok(validStatuses.has(c.status), `invalid status on ${c.slug}: ${c.status}`);
    assert.ok(Array.isArray(c.families) && c.families.length >= 1, `${c.slug} needs >=1 family`);
    for (const fid of c.families) assert.ok(familyIds.has(fid), `${c.slug} references missing family ${fid}`);
    assert.ok(Array.isArray(c.models) && c.models.length >= 1, `${c.slug} needs >=1 model`);
    for (const mslug of c.models) assert.ok(modelSlugs.has(mslug), `${c.slug} references missing model ${mslug}`);
    assert.ok(c.worked && c.worked.length >= 20, `${c.slug} needs distinct worked text`);
    assert.ok(c.catch && c.catch.length >= 20, `${c.slug} needs distinct catch text`);
    assert.match(c.sourceUrl, /^https:\/\//, `${c.slug} sourceUrl must be HTTPS`);
    assert.ok(c.sourceName && c.sourceName.length >= 4, `${c.slug} missing sourceName`);
    assert.ok(!/fiction/i.test(c.where), `non-empirical fiction should not live in cases: ${c.slug}`);
  }

  for (const d of data.debates) {
    assert.ok(d.sideA.label && d.sideB.label, `debate ${d.slug} needs named labels on both sides`);
    assert.ok(d.sideA.stance && d.sideB.stance, `debate ${d.slug} needs plain-English stances on both sides`);
    assert.ok(Array.isArray(d.cases) && d.cases.length >= 2, `debate ${d.slug} needs linked cases`);
    for (const cslug of d.cases) assert.ok(caseSlugs.has(cslug), `debate ${d.slug} references missing case ${cslug}`);
    for (const fid of d.families) assert.ok(familyIds.has(fid), `debate ${d.slug} references missing family ${fid}`);
  }
});

test('every family and baseline carries numeric 0–10 scores for every axis', () => {
  const axisIds = data.axes.map(a => a.id);
  for (const item of [data.baseline, ...data.families]) {
    for (const ax of axisIds) {
      const v = item.scores[ax];
      assert.equal(typeof v, 'number', `${item.id}.${ax} must be a number`);
      assert.ok(v >= 0 && v <= 10, `${item.id}.${ax} out of 0..10 range: ${v}`);
    }
  }
});

test('every family has at least one linked model and one linked empirical case', () => {
  for (const f of data.families) {
    const ms = data.models.filter(m => m.family === f.id);
    const cs = data.cases.filter(c => c.families.includes(f.id));
    assert.ok(ms.length >= 2, `family ${f.id} has fewer than 2 models`);
    assert.ok(cs.length >= 1, `family ${f.id} has no linked cases`);
  }
});
