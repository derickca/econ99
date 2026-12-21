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
    const hasExplore = Array.isArray(c.exploreModels) && c.exploreModels.length >= 1;
    assert.ok((Array.isArray(c.families) && c.families.length >= 1) || hasExplore, `${c.slug} needs >=1 family or exploreModel`);
    for (const fid of (c.families || [])) assert.ok(familyIds.has(fid), `${c.slug} references missing family ${fid}`);
    assert.ok((Array.isArray(c.models) && c.models.length >= 1) || hasExplore, `${c.slug} needs >=1 model or exploreModel`);
    for (const mslug of (c.models || [])) assert.ok(modelSlugs.has(mslug), `${c.slug} references missing model ${mslug}`);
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
    const cs = data.cases.filter(c => (c.families || []).includes(f.id));
    assert.ok(ms.length >= 2, `family ${f.id} has fewer than 2 models`);
    assert.ok(cs.length >= 1, `family ${f.id} has no linked cases`);
  }
});

test('citations.json covers every catalog source with valid evidence badges and unique <=30-char titles', () => {
  const citData = JSON.parse(fs.readFileSync(path.join(repo, 'data/citations.json'), 'utf8'));
  assert.deepEqual(citData.evidenceLevels, ['Observed', 'Debated', 'Theory', 'Fiction']);
  const validEv = new Set(citData.evidenceLevels);
  const slugs = new Set();
  const urls = new Set();
  const titles = new Set();

  for (const c of citData.citations) {
    assert.ok(c.slug && !slugs.has(c.slug), `duplicate or missing citation slug: ${c.slug}`);
    slugs.add(c.slug);
    assert.ok(c.title && [...c.title].length <= 30, `citation title > 30 chars: ${c.title}`);
    assert.ok(!titles.has(c.title), `duplicate citation title: ${c.title}`);
    titles.add(c.title);
    assert.ok(validEv.has(c.evidence), `invalid evidence "${c.evidence}" on ${c.slug}`);
    assert.ok(c.outlet && c.outlet.length >= 2, `missing outlet on ${c.slug}`);
    assert.ok(c.summary && c.summary.length >= 20, `missing summary on ${c.slug}`);
    assert.match(c.url, /^https:\/\//, `citation ${c.slug} url must be HTTPS`);
    assert.ok(!urls.has(c.url), `duplicate citation url: ${c.url}`);
    urls.add(c.url);
  }

  for (const kase of data.cases) {
    assert.ok(urls.has(kase.sourceUrl), `case ${kase.slug} sourceUrl missing from citations.json: ${kase.sourceUrl}`);
  }
});

test('explore.json defines 6 building blocks, evidence badges, valid citations, isolated Fiction presets, and all 10 quiz models win cleanly', () => {
  const exp = JSON.parse(fs.readFileSync(path.join(repo, 'data/explore.json'), 'utf8'));
  const citData = JSON.parse(fs.readFileSync(path.join(repo, 'data/citations.json'), 'utf8'));
  const caseSlugs = new Set(data.cases.map(c => c.slug));
  const citSlugs = new Set(citData.citations.map(c => c.slug));

  assert.deepEqual(exp.categories, ['Innovation', 'Work', 'Housing', 'Care', 'Wealth', 'Conservation', 'Resilience', 'Control']);
  assert.deepEqual(exp.evidenceLevels, ['Observed', 'Debated', 'Theory', 'Fiction']);
  const validCats = new Set(exp.categories);
  const validEv = new Set(exp.evidenceLevels);

  const checkEvidence = (loc, item, expectedEv = null) => {
    assert.ok(item && typeof item === 'object', `${loc} must be an evidence object`);
    assert.ok(validCats.has(item.category), `${loc} has invalid category "${item.category}"`);
    assert.ok(validEv.has(item.evidence), `${loc} has invalid evidence "${item.evidence}"`);
    if (expectedEv) assert.equal(item.evidence, expectedEv, `${loc} must have evidence "${expectedEv}"`);
    assert.ok(item.text && item.text.length >= 15, `${loc} missing text`);
    assert.ok(item.citeLabel && item.citeLabel.length >= 3, `${loc} missing citeLabel`);
    assert.ok(item.citationSlug && citSlugs.has(item.citationSlug), `${loc} missing valid citationSlug "${item.citationSlug}"`);
  };

  assert.deepEqual(exp.blocks.map(b => b.id), ['ownership', 'housing', 'land', 'prices', 'governance', 'care']);
  const optSets = Object.fromEntries(exp.blocks.map(b => [b.id, new Set(b.options.map(o => o.id))]));
  for (const b of exp.blocks) {
    assert.equal(b.options.length, 4, `${b.id} needs 4 options`);
    for (const o of b.options) {
      checkEvidence(`block.${b.id}.${o.id}.strength`, o.strength);
      checkEvidence(`block.${b.id}.${o.id}.risk`, o.risk);
    }
  }

  const fictionPresets = exp.presets.filter(p => p.fiction);
  assert.ok(fictionPresets.length >= 2, 'expected >=2 Fiction presets in Explore');

  for (const p of exp.presets) {
    for (const b of exp.blocks) {
      assert.ok(optSets[b.id].has(p.blocks[b.id]), `preset ${p.id} has invalid ${b.id}: ${p.blocks[b.id]}`);
    }
    assert.ok(p.strengths.length >= 3 && p.risks.length >= 3, `preset ${p.id} needs >=3 strengths and >=3 risks`);
    p.strengths.forEach((s, i) => checkEvidence(`preset.${p.id}.strengths[${i}]`, s, p.fiction ? 'Fiction' : null));
    p.risks.forEach((r, i) => checkEvidence(`preset.${p.id}.risks[${i}]`, r, p.fiction ? 'Fiction' : null));

    if (p.fiction) {
      assert.equal(p.inQuiz, false, `Fiction preset ${p.id} must never appear in Quiz`);
      assert.equal(p.inStories, false, `Fiction preset ${p.id} must never appear in Stories`);
      assert.ok(Array.isArray(p.assumptions) && p.assumptions.length >= 2, `Fiction preset ${p.id} needs >=2 starting assumptions`);
      for (const a of p.assumptions) assert.ok(typeof a === 'string' && a.trim().length >= 6, `Fiction preset ${p.id} has empty assumption`);
      assert.deepEqual(p.goodStories, [], `Fiction preset ${p.id} must have no real-world stories`);
      assert.deepEqual(p.hardStories, [], `Fiction preset ${p.id} must have no real-world stories`);
    } else {
      assert.ok(p.goodStories.length >= 2 && p.hardStories.length >= 2, `preset ${p.id} needs good and hard stories`);
      for (const slug of [...p.goodStories, ...p.hardStories]) {
        assert.ok(caseSlugs.has(slug), `preset ${p.id} references missing story ${slug}`);
      }
    }
  }

  // Every quiz model must win cleanly when a synthetic persona picks its strongest options
  const quizModels = exp.presets.filter(p => p.inQuiz && !p.fiction).map(p => p.id);
  assert.equal(quizModels.length, 10);
  for (const target of quizModels) {
    const scores = Object.fromEntries(quizModels.map(m => [m, 0]));
    for (const q of exp.quiz.questions) {
      let best = q.options[0];
      for (const o of q.options) {
        if ((o.weights[target] || 0) > (best.weights[target] || 0)) best = o;
      }
      for (const [m, w] of Object.entries(best.weights)) {
        if (scores[m] !== undefined) scores[m] += w;
      }
    }
    const ranked = Object.entries(scores).sort((a, b) => b[1] - a[1]);
    assert.equal(ranked[0][0], target, `quiz model ${target} failed to win (lost to ${ranked[0][0]})`);
  }
});
