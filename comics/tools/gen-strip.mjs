#!/usr/bin/env node
// Generates all (or one) raw panel images for a No Charge strip from strip.json.
// Usage:
//   node comics/tools/gen-strip.mjs comics/drafts/001-you-can-own-dirt/strip.json [--panel 3] [--force] [--concurrency 4]
//
// Reads style.json + character profile.json + ONLY the standalone pose/anchor images listed per panel.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const style = JSON.parse(fs.readFileSync(path.join(repo, 'comics/bible/style.json'), 'utf8'));

function loadProfile(charId) {
  return JSON.parse(fs.readFileSync(path.join(repo, `comics/characters/${charId}/profile.json`), 'utf8'));
}

function resolveCharRef(charId, poseId) {
  const profile = loadProfile(charId);
  if (poseId && poseId !== 'anchor') {
    const found = (profile.poses || []).find(p => p.id === poseId);
    if (found) return { profile, file: path.join(repo, found.file) };
  }
  return { profile, file: path.join(repo, profile.anchorImage) };
}

function parseArgs(argv) {
  const opts = { stripPath: null, panel: null, force: false, concurrency: 4 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--panel') opts.panel = Number(argv[++i]);
    else if (a === '--force') opts.force = true;
    else if (a === '--concurrency') opts.concurrency = Number(argv[++i]) || 4;
    else if (!opts.stripPath) opts.stripPath = a;
    else throw new Error(`Unknown arg: ${a}`);
  }
  if (!opts.stripPath) throw new Error('Usage: node comics/tools/gen-strip.mjs <path/to/strip.json> [--panel N] [--force]');
  return opts;
}

function runGen(args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(repo, 'comics/tools/gen-image.mjs'), ...args], {
      stdio: 'inherit',
      cwd: repo,
    });
    child.on('exit', code => (code === 0 ? resolve() : reject(new Error(`gen-image exited with ${code}`))));
  });
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const absStrip = path.resolve(opts.stripPath);
  const stripDir = path.dirname(absStrip);
  const strip = JSON.parse(fs.readFileSync(absStrip, 'utf8'));

  const jobs = [];
  for (let idx = 0; idx < strip.panels.length; idx++) {
    const pNum = idx + 1;
    if (opts.panel && opts.panel !== pNum) continue;
    const panel = strip.panels[idx];
    const outFile = path.resolve(stripDir, panel.image);
    if (!opts.force && fs.existsSync(outFile)) {
      console.log(`Skipping existing ${path.relative(repo, outFile)} (use --force to overwrite)`);
      continue;
    }

    const refs = [];
    const castSpecs = [];
    for (const c of (panel.cast || [])) {
      const charId = typeof c === 'string' ? c : c.id;
      const poseId = typeof c === 'string' ? 'anchor' : (c.pose || 'anchor');
      const { profile, file } = resolveCharRef(charId, poseId);
      refs.push(file);
      castSpecs.push(`${profile.name.toUpperCase()}: ${profile.identityDna}`);
    }

    const prompt = [
      style.stylePromptBlock,
      `STRICT CHARACTER IDENTITY LOCK: Use the attached standalone character reference image(s) as exact identity anchors for the characters in this panel. Match their exact faces, hair/head shapes, colors, outfits, glowing mint-cyan bands/collars/maglev gaps, and line weights with zero drift. Do NOT add halos to Bram. Do NOT add extra unrequested characters.`,
      `Characters present in this panel:\n- ${castSpecs.join('\n- ')}`,
      `Setting: Inside "No Charge", a sunlit cozy neighborhood co-op 2000s Museum & Repair Shop in the year 2075 — warm cream walls (#FBF8F1), light wood repair bench and museum display shelves holding recognizable vintage early-2000s relics, potted plants, and a curved window showing a soft green solarpunk skyline with rooftop trees and a quiet monorail in simple flat background lines.`,
      `Camera & Composition: ${panel.camera || 'Medium shot at eye level.'} FULL-BLEED FRAMING RULE: Draw one continuous, unbroken full-bleed interior scene from edge to edge with ZERO inner borders, ZERO white margins, and ZERO horizontal divider lines or empty header boxes at the top. Position the characters naturally in the lower two-thirds of the frame beneath a tall warm cream shop wall/ceiling so there is open natural wall space above their heads (and above Zora's antennae and Bram's floating head) for speech bubbles.`,
      `Panel Action & Staging: ${panel.scene}`,
      `NO speech bubbles, NO captions, NO dialogue text, NO comic panel borders, NO white outer frame. Keep each character's species and distinct features strictly separate (Nora is human with brown curly bun and glasses; Zora has smooth sage-green skin, bald head, and two prominent curved green bulb-tipped antennae; Bram is matte-ivory maglev android standing normally on his feet unless explicitly floating a hand; Biscuit is a scruffy golden dog with glowing mint collar).`,
    ].join('\n\n');

    const args = [];
    for (const r of refs) args.push('--ref', r);
    args.push('--aspect', '1:1', '--out', outFile, '--prompt', prompt);
    jobs.push({ label: `${strip.slug}/p${pNum}`, args });
  }

  console.log(`Running ${jobs.length} panel job(s) for ${strip.slug}...`);
  let cursor = 0;
  async function worker() {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      console.log(`→ Generating ${job.label}`);
      await runGen(job.args);
    }
  }
  await Promise.all(Array.from({ length: Math.min(opts.concurrency, jobs.length) }, worker));
  console.log(`Done generating panels for ${strip.slug}.`);
}

main().catch(err => {
  console.error(err.message || err);
  process.exit(1);
});
