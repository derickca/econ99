// Enforces agents-policy/standards/how-we-work/writing.html (AI slop standard, ruled 2026-12-02)
// and Test, Build and Release TBR-5 (no silent catch {}).
import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const site = path.join(repo, 'site');

before(() => {
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: repo, stdio: 'pipe' });
});

// Watchlist words and stock phrases from agents-policy/standards/how-we-work/writing.html
const WATCHLIST = [
  /\badditionally\b/i,
  /\baligns?\s+with\b/i,
  /\bboasts?\b/i,
  /\bbolstered\b/i,
  /\bcrucial\b/i,
  /\bdeep dive\b/i,
  /\bdelve[sd]?\b/i,
  /\bemphasizing\b/i,
  /\benduring\b/i,
  /\benhanc(?:e|ed|es|ing)\b/i,
  /\bfoster(?:s|ed|ing)?\b/i,
  /\bgarner(?:s|ed|ing)?\b/i,
  /\bhighlight(?:s|ed|ing)?\b/i,
  /\binterplay\b/i,
  /\bintricate\b/i,
  /\bintricacies\b/i,
  /\bkey\s+(?:role|moment|factor|authors?|thinkers?|turning|takeaway)\b/i,
  /\bmeticulous(?:ly)?\b/i,
  /\bpivotal\b/i,
  /\brobust\b/i,
  /\bshowcase[sd]?\b/i,
  /\btapestry\b/i,
  /\btestament\b/i,
  /\bunderscore[sd]?\b/i,
  /\bvaluable\b/i,
  /\bvibrant\b/i,
  /\bseamless(?:ly)?\b/i,
  /\bleverage[sd]?\b/i,
  /\belevate[sd]?\b/i,
  /\brealm\b/i,
  /\bserves?\s+as\b/i,
  /\bstands?\s+as\b/i,
  /\bassociated\s+with\b/i,
  /\bnot only\b.+\bbut also\b/i,
  /\bit(?:'s| is) not just\b/i,
  /\bexperts argue\b/i,
  /\bsome critics argue\b/i,
  /\bobservers have cited\b/i,
  /\bworth noting\b/i,
  /\bin summary\b/i,
  /\bin conclusion\b/i,
  /\bholistic\b/i,
  /\band more\b/i,
  /\boperates?\s+as\b/i,
  /\busually\b/i,
  /\bmulti-domain\b/i,
  /\bempirical\s+real-world\b/i,
  /\bmainstream\s+finance\s+economists\b/i,
  /\bfiscal\s+conservatives\b/i,
  /\bpublic-finance\s+economists\b/i,
];

test('catalog.json, explore.json, and citations.json carry zero AI-slop watchlist words or stock phrases', () => {
  const sources = [
    ['catalog', JSON.parse(fs.readFileSync(path.join(repo, 'data/catalog.json'), 'utf8'))],
    ['explore', JSON.parse(fs.readFileSync(path.join(repo, 'data/explore.json'), 'utf8'))],
    ['citations', JSON.parse(fs.readFileSync(path.join(repo, 'data/citations.json'), 'utf8'))],
  ];
  const strings = [];
  const collect = (node, p) => {
    if (typeof node === 'string') {
      if (!p.endsWith('sourceUrl') && !p.endsWith('sourceName') && !p.endsWith('.url')) strings.push([p, node]);
    } else if (Array.isArray(node)) {
      node.forEach((v, i) => collect(v, `${p}[${i}]`));
    } else if (node && typeof node === 'object') {
      for (const [k, v] of Object.entries(node)) collect(v, p ? `${p}.${k}` : k);
    }
  };
  for (const [label, raw] of sources) collect(raw, label);

  const hits = [];
  for (const [loc, text] of strings) {
    for (const re of WATCHLIST) {
      const m = text.match(re);
      if (m) hits.push(`${loc}: matched "${m[0]}" in "${text}"`);
    }
  }
  assert.deepEqual(hits, [], `Watchlist hits found:\n${hits.join('\n')}`);
});

test('main pages never put catalog inventory counts inside prose sentences or headings', () => {
  const pages = [
    'index.html',
    'explore/index.html',
    'cases/index.html',
    'quiz/index.html',
    'about/index.html',
    'citations/index.html',
  ];
  const INVENTORY_PROSE = /\b(?:11|46|54|60|69|six|eleven)\s+(?:economic\s+)?(?:families|models|ways|cases|real-world|empirical|debates|unresolved|open|arguments|alternative|citations)\b/i;
  const bad = [];
  for (const rel of pages) {
    const html = fs.readFileSync(path.join(site, rel), 'utf8');
    const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/)?.[1] || '';
    for (const m of main.matchAll(/<(h1|h2|p)[^>]*>([\s\S]*?)<\/\1>/g)) {
      const text = m[2].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (INVENTORY_PROSE.test(text)) bad.push(`${rel} <${m[1]}>: "${text}"`);
    }
  }
  assert.deepEqual(bad, [], `Catalog counts in prose found:\n${bad.join('\n')}`);
});

test('no silent catch {} exists in repo source files (TBR-5)', () => {
  const dirs = ['scripts', 'site-src', 'worker'];
  const bad = [];
  for (const d of dirs) {
    for (const f of fs.readdirSync(path.join(repo, d))) {
      if (!/\.(m?js)$/.test(f)) continue;
      const src = fs.readFileSync(path.join(repo, d, f), 'utf8');
      if (/catch\s*(\([^)]*\))?\s*\{\s*\}/.test(src)) bad.push(`${d}/${f}`);
    }
  }
  assert.deepEqual(bad, [], `Silent catch blocks found: ${bad.join(', ')}`);
});

// Readability & structure helpers (docs/editorial-rules.md)
function splitSentences(text) {
  return String(text)
    .replace(/\s+/g, ' ')
    .trim()
    .split(/(?<=[.!?])\s+/)
    .map(s => s.trim())
    .filter(Boolean);
}

function wordCount(text) {
  return String(text).trim().split(/\s+/).filter(Boolean).length;
}

function countSyllables(word) {
  const w = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  const cleaned = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const groups = cleaned.match(/[aeiouy]{1,2}/g);
  return Math.max(1, groups ? groups.length : 1);
}

function fkGrade(texts) {
  const sents = texts.flatMap(splitSentences);
  const words = sents.flatMap(s => s.split(/\s+/).filter(Boolean));
  const syllables = words.reduce((sum, w) => sum + countSyllables(w), 0);
  return 0.39 * (words.length / sents.length) + 11.8 * (syllables / words.length) - 15.59;
}

test('Start page stays short, plain (Grade <= 8.5), semicolon-free, and place-free in questions', () => {
  const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
  const main = html.match(/<main[^>]*>([\s\S]*?)<\/main>/)?.[1] || '';
  const dataJson = html.match(/<script type="application\/json" id="start-data">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(dataJson, 'missing start-data JSON on Start page');
  const startData = JSON.parse(dataJson);

  const PLACE_NAMES = /\b(?:Vienna|Singapore|Stockholm|Mondragon|Chile|Japan|Bogotá|Bogota|Alaska|Switzerland|Swiss|Sweden|Soviet|New Zealand|Valencia|Amsterdam|China|France|Brazil|Catalonia|Tanzania|Yugoslavia|Israel|Rojava|Bristol|Wörgl|Kerala|Preston|Emilia)\b/i;

  const badQuestions = [];
  const badStartSents = [];
  const badStartParas = [];
  const startProse = [];

  // Check visible <p> elements inside main (excluding noscript)
  const mainNoScript = main.replace(/<noscript>[\s\S]*?<\/noscript>/g, '');
  for (const m of mainNoScript.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)) {
    const text = m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const sents = splitSentences(text);
    if (sents.length > 2) badStartParas.push(`Start <p> has ${sents.length} sentences: "${text}"`);
    for (const s of sents) {
      if (wordCount(s) > 22) badStartSents.push(`${wordCount(s)}w: "${s}"`);
      if (s.includes(';')) badStartSents.push(`semicolon in Start prose: "${s}"`);
    }
    startProse.push(text);
  }

  // Check starter questions, multi-paragraph answers, bullets, and rule-flip examples
  for (const q of startData.questions) {
    if (PLACE_NAMES.test(q.label)) badQuestions.push(`Place name in Start question: "${q.label}"`);
    assert.ok(Array.isArray(q.paragraphs) && q.paragraphs.length >= 2, `Start question "${q.label}" should split distinct ideas into separate paragraphs`);
    for (const para of q.paragraphs) {
      const sents = splitSentences(para);
      if (sents.length > 2) badStartParas.push(`Question "${q.label}" paragraph has ${sents.length} sentences: "${para}"`);
      for (const s of sents) {
        if (wordCount(s) > 22) badStartSents.push(`${wordCount(s)}w in "${q.label}": "${s}"`);
        if (s.includes(';')) badStartSents.push(`semicolon in "${q.label}": "${s}"`);
      }
      startProse.push(para);
    }
    for (const b of (q.bullets || [])) {
      for (const s of splitSentences(b)) {
        if (wordCount(s) > 22) badStartSents.push(`${wordCount(s)}w in bullet of "${q.label}": "${s}"`);
        if (s.includes(';')) badStartSents.push(`semicolon in bullet of "${q.label}": "${s}"`);
      }
      startProse.push(b);
    }
  }
  for (const [key, rf] of Object.entries(startData.ruleFlips || {})) {
    for (const text of [rf.intro, ...(rf.bullets || [])]) {
      for (const s of splitSentences(text)) {
        if (wordCount(s) > 22) badStartSents.push(`${wordCount(s)}w in ruleFlip.${key}: "${s}"`);
        if (s.includes(';')) badStartSents.push(`semicolon in ruleFlip.${key}: "${s}"`);
      }
      startProse.push(text);
    }
  }

  assert.deepEqual(badQuestions, [], badQuestions.join('\n'));
  assert.deepEqual(badStartParas, [], badStartParas.join('\n'));
  assert.deepEqual(badStartSents, [], badStartSents.join('\n'));

  const grade = fkGrade(startProse);
  assert.ok(grade <= 8.5, `Start prose Flesch-Kincaid grade ${grade.toFixed(2)} exceeds 8.5 ceiling`);
});

test('catalog.json respects max 25 words per sentence and <=2 sentences per dailyLife paragraph', () => {
  const raw = JSON.parse(fs.readFileSync(path.join(repo, 'data/catalog.json'), 'utf8'));
  const tooLong = [];
  const badParas = [];

  const check = (loc, text) => {
    if (typeof text !== 'string') return;
    for (const s of splitSentences(text)) {
      const wc = wordCount(s);
      if (wc > 25) tooLong.push(`${wc}w | ${loc}: "${s}"`);
    }
  };

  for (const f of raw.families) {
    check(`family.${f.id}.oneLine`, f.oneLine);
    check(`family.${f.id}.dailyLife`, f.dailyLife);
    check(`family.${f.id}.works`, f.works);
    check(`family.${f.id}.breaks`, f.breaks);
    for (const [k, v] of Object.entries(f.rulesChanged)) check(`family.${f.id}.rules.${k}`, v);

    const paras = f.dailyLife.split(/\n\s*\n/).map(p => p.trim()).filter(Boolean);
    assert.ok(paras.length >= 2, `family.${f.id}.dailyLife should split distinct ideas into paragraphs`);
    for (const p of paras) {
      const sc = splitSentences(p).length;
      if (sc > 2) badParas.push(`family.${f.id}.dailyLife paragraph has ${sc} sentences: "${p}"`);
    }
  }
  for (const m of raw.models) {
    check(`model.${m.slug}.mechanism`, m.mechanism);
    check(`model.${m.slug}.limits`, m.limits);
  }
  for (const c of raw.cases) {
    check(`case.${c.slug}.summary`, c.summary);
    check(`case.${c.slug}.worked`, c.worked);
    check(`case.${c.slug}.catch`, c.catch);
  }
  for (const d of raw.debates) {
    check(`debate.${d.slug}.sideA`, d.sideA.text);
    check(`debate.${d.slug}.sideB`, d.sideB.text);
    check(`debate.${d.slug}.open`, d.openQuestion);
  }

  assert.deepEqual(tooLong, [], `Sentences over 25 words:\n${tooLong.join('\n')}`);
  assert.deepEqual(badParas, [], `Overstuffed paragraphs:\n${badParas.join('\n')}`);
});

test('explore.json respects max 18 words per quiz option and max 25 words per sentence elsewhere', () => {
  const exp = JSON.parse(fs.readFileSync(path.join(repo, 'data/explore.json'), 'utf8'));
  const bad = [];
  const check = (loc, text, maxW = 25) => {
    for (const s of splitSentences(text)) {
      const wc = wordCount(s);
      if (wc > maxW) bad.push(`${wc}w (max ${maxW}) | ${loc}: "${s}"`);
    }
  };
  for (const b of exp.blocks) {
    for (const o of b.options) {
      check(`block.${b.id}.${o.id}.summary`, o.summary);
      check(`block.${b.id}.${o.id}.strength`, o.strength.text);
      check(`block.${b.id}.${o.id}.risk`, o.risk.text);
    }
  }
  for (const p of exp.presets) {
    check(`preset.${p.id}.tagline`, p.tagline);
    check(`preset.${p.id}.quizBlurb`, p.quizBlurb);
    p.strengths.forEach((s, i) => check(`preset.${p.id}.strengths[${i}]`, s.text));
    p.risks.forEach((r, i) => check(`preset.${p.id}.risks[${i}]`, r.text));
  }
  for (const q of exp.quiz.questions) {
    check(`quiz.${q.id}.prompt`, q.prompt, 18);
    for (const o of q.options) check(`quiz.${q.id}.${o.id}`, o.text, 18);
  }
  const citData = JSON.parse(fs.readFileSync(path.join(repo, 'data/citations.json'), 'utf8'));
  for (const c of citData.citations) {
    check(`citation.${c.slug}.summary`, c.summary, 25);
  }
  assert.deepEqual(bad, [], bad.join('\n'));
});

test('Start answers, Quiz options/blurbs, and model taglines never bolt on downside/counterpoint clauses', () => {
  const BOLTED_DOWNSIDE = /\b(?:even if|even when|even though|even without|although|the catch is|the downside is|the tradeoff is|the risk is|the tough part is)\b|\btrading\s+[\w\s]{1,24}\s+for\b|,\s*though\b|—\s*(?:even|though|although|but|still)\b/i;

  const html = fs.readFileSync(path.join(site, 'index.html'), 'utf8');
  const startData = JSON.parse(html.match(/<script type="application\/json" id="start-data">([\s\S]*?)<\/script>/)[1]);
  const exp = JSON.parse(fs.readFileSync(path.join(repo, 'data/explore.json'), 'utf8'));

  const hits = [];
  const check = (loc, text) => {
    const m = String(text).match(BOLTED_DOWNSIDE);
    if (m) hits.push(`${loc}: matched "${m[0]}" in "${text}"`);
  };

  for (const q of startData.questions) {
    q.paragraphs.forEach((p, i) => check(`start.${q.label}[${i}]`, p));
    (q.bullets || []).forEach((b, i) => check(`start.${q.label}.bullet[${i}]`, b));
  }
  for (const [key, rf] of Object.entries(startData.ruleFlips || {})) {
    check(`ruleFlip.${key}.intro`, rf.intro);
    (rf.bullets || []).forEach((b, i) => check(`ruleFlip.${key}.bullet[${i}]`, b));
  }
  for (const p of exp.presets) {
    check(`preset.${p.id}.tagline`, p.tagline);
    check(`preset.${p.id}.quizBlurb`, p.quizBlurb);
  }
  for (const q of exp.quiz.questions) {
    check(`quiz.${q.id}.prompt`, q.prompt);
    for (const o of q.options) check(`quiz.${q.id}.${o.id}`, o.text);
  }

  assert.deepEqual(hits, [], `Bolted-on downsides/counterpoints found:\n${hits.join('\n')}`);
});
