#!/usr/bin/env node
// Generates the Deploy C expanded character pose library (7 new poses x 4 characters = 28 sprites)
// strictly anchored to each character's locked comics/characters/<id>/anchor.jpg.
// Usage: node comics/tools/gen-pose-expansion.mjs [--only nora:holding-open,bram:camera-deadpan] [--force]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const style = JSON.parse(fs.readFileSync(path.join(repo, 'comics/bible/style.json'), 'utf8'));

const PROFILES = Object.fromEntries(
  ['nora', 'zora', 'bram', 'biscuit'].map(id => [
    id,
    JSON.parse(fs.readFileSync(path.join(repo, `comics/characters/${id}/profile.json`), 'utf8')),
  ])
);

const POSES = [
  // ---- NORA (7 new poses) ----
  {
    char: 'nora', id: 'holding-open',
    desc: 'Standing 3/4 view facing right, holding her right hand open palm-up and slightly extended forward at chest/waist height as if holding or offering a small prop — KEEP HER HAND COMPLETELY EMPTY (zero object drawn in her hand so a separate prop layer can be placed there). Warm inviting smile, left hand relaxed at her side.',
  },
  {
    char: 'nora', id: 'holding-two-hands',
    desc: 'Standing 3/4 view facing right, holding BOTH hands cupped/open forward about shoulder-width apart at chest height as if holding up an invisible newspaper or box — KEEP BOTH HANDS COMPLETELY EMPTY (zero paper, zero object drawn between her hands). Curious animated expression.',
  },
  {
    char: 'nora', id: 'talking-partner',
    desc: 'Standing 3/4 view facing right, leaning slightly forward in lively conversation with a partner off to the right, mouth open mid-sentence with a warm grin, one hand raised gesturing naturally while explaining something.',
  },
  {
    char: 'nora', id: 'camera-deadpan',
    desc: 'FULL BODY FROM HEAD TO SHOES (both legs and both brown low-top shoes 100% visible with generous cream margin below her feet, zoomed out to exact same full-body height as the reference image!). Standing facing straight forward looking directly at the camera/viewer with one raised eyebrow and an amused dry half-smile, hands casually in her trouser pockets.',
  },
  {
    char: 'nora', id: 'laughing',
    desc: 'Standing 3/4 view laughing warmly with genuine joy, eyes happily crinkled behind her round glasses, big open smile, one hand near her chest.',
  },
  {
    char: 'nora', id: 'skeptical',
    desc: 'Standing 3/4 view facing right with arms folded across her chest, head tilted slightly, one eyebrow raised skeptically behind her round glasses.',
  },
  {
    char: 'nora', id: 'facepalm',
    desc: 'Standing 3/4 view gently resting one palm against her forehead in amused disbelief ("oh no"), eyes closed behind her glasses, other hand on her hip.',
  },

  // ---- ZORA (7 new poses) ----
  {
    char: 'zora', id: 'holding-open',
    desc: 'Standing 3/4 view facing right, extending her right slender sage-green hand gracefully palm-up at chest height as if levitating or presenting an object — KEEP HER HAND COMPLETELY EMPTY (zero tea mug, zero saucer, zero object drawn so any prop can sit above her palm). Calm dry half-smile.',
  },
  {
    char: 'zora', id: 'holding-two-hands',
    desc: 'Standing 3/4 view facing right, holding both slender sage-green hands gently apart at chest height as if framing or presenting an unseen relic — KEEP BOTH HANDS COMPLETELY EMPTY (zero object drawn). Amused raised eyebrow.',
  },
  {
    char: 'zora', id: 'talking-partner',
    desc: 'Standing 3/4 view facing right talking calmly to a partner off to the right, slender antennae leaning slightly forward, one hand gesturing gracefully with palm open while delivering a dry remark.',
  },
  {
    char: 'zora', id: 'camera-deadpan',
    desc: 'Standing facing straight forward looking directly into the camera/viewer with classic unimpressed half-lidded deadpan eyes, subtle flat mouth, relaxed antennae, arms loosely at her sides.',
  },
  {
    char: 'zora', id: 'eyeroll',
    desc: 'Standing 3/4 view with both hands on her hips, eyes rolling upward in gentle amused exasperation, slender antennae curved slightly back.',
  },
  {
    char: 'zora', id: 'laughing',
    desc: 'Standing 3/4 view sharing a rare warm amused chuckle, eyes crescent-curved with delight, antennae perked happily upward, one hand lightly near her chin.',
  },
  {
    char: 'zora', id: 'pointing',
    desc: 'Standing 3/4 view facing right, calmly pointing one slender sage-green index finger to the right toward an off-screen object or partner, dry knowing half-smile.',
  },

  // ---- BRAM (7 new poses) ----
  {
    char: 'bram', id: 'holding-open',
    desc: 'Standing 3/4 view facing right, extending his right matte-ivory hand open palm-up at chest/waist height ready to hold a prop — KEEP HIS HAND COMPLETELY EMPTY (zero object drawn). Both hands attached normally with thin mint-cyan wrist rings, friendly glowing cyan eyes/smile, NO halo.',
  },
  {
    char: 'bram', id: 'holding-two-hands',
    desc: 'Standing 3/4 view facing right, holding BOTH matte-ivory hands forward about shoulder-width apart at chest height as if holding up an invisible tool or blueprint — KEEP BOTH HANDS COMPLETELY EMPTY (zero object drawn). Curious glowing cyan eyes, NO halo.',
  },
  {
    char: 'bram', id: 'talking-partner',
    desc: 'Standing 3/4 view facing right talking earnestly to a partner off to the right, bright glowing mint-teal eyes and cheerful smile on the dark obsidian face screen, one hand gesturing gently to illustrate a logical point, NO halo.',
  },
  {
    char: 'bram', id: 'camera-deadpan',
    desc: 'Standing facing straight forward looking directly at the camera/viewer with flat horizontal deadpan glowing mint-cyan lines (-_-) on the dark obsidian face screen, arms straight down at sides, NO halo.',
  },
  {
    char: 'bram', id: 'pointing',
    desc: 'Standing 3/4 view facing right, cheerfully pointing his right matte-ivory index finger to the right with bright enthusiastic glowing mint-cyan eyes and smile, NO halo.',
  },
  {
    char: 'bram', id: 'one-hand-hip',
    desc: 'Standing 3/4 view facing right with his left hand resting casually on his hip and his right forearm angled slightly outward — CRITICAL: HIS RIGHT HAND IS COMPLETELY DETACHED AND ABSENT FROM THE IMAGE! The right forearm terminates cleanly at the rounded matte-ivory cuff with ONLY the standard thin glowing mint-cyan (#6CE0CF) ring along the wrist edge. ZERO floating hand drawn, ZERO cyan splash, ZERO sparkles, NO halo.',
  },
  {
    char: 'bram', id: 'error-glitch',
    desc: 'Standing 3/4 view leaning slightly back in comic astonishment, matte-ivory head hovering slightly higher above the thin glowing mint-cyan maglev neck gap, dark obsidian face screen displaying a bold glowing mint-cyan exclamation mark "!" between wide O-shaped glowing eyes, hands raised defensively, NO halo.',
  },

  // ---- BISCUIT (7 new poses) ----
  {
    char: 'biscuit', id: 'napping',
    desc: 'Curled up tightly into a cozy round cinnamon-roll nap lying flat on the ground, head resting peacefully on his front paws, eyes gently closed in bliss, fluffy tail curled around his body, sleek glowing mint-cyan translator collar clearly visible around his neck. ZERO rug, ZERO blanket, ZERO floor shadow.',
  },
  {
    char: 'biscuit', id: 'holding-mouth',
    desc: 'Sitting eagerly in 3/4 view facing right with ears perked and mouth slightly open ready to hold a prop (like a ball or paper) placed right at his muzzle — KEEP HIS MOUTH COMPLETELY EMPTY (zero ball, zero object drawn in his mouth).',
  },
  {
    char: 'biscuit', id: 'talking-partner',
    desc: 'Sitting in 3/4 view facing right, ears perked attentively forward, mouth open cheerfully mid-sentence chatting to a partner on the right, fluffy tail mid-wag.',
  },
  {
    char: 'biscuit', id: 'camera-deadpan',
    desc: 'Sitting facing straight forward staring deadpan directly into the camera/viewer with unimpressed half-lidded eyes and flat closed mouth ("really, humans?"), floppy ears relaxed.',
  },
  {
    char: 'biscuit', id: 'lying-relaxed',
    desc: 'Lying stretched out comfortably on his belly in 3/4 view facing right, front paws extended forward, head held up happily looking right with a warm relaxed smile, glowing mint-cyan collar clearly visible. ZERO rug, ZERO floor shadow.',
  },
  {
    char: 'biscuit', id: 'shocked',
    desc: 'Sitting bolt upright in 3/4 view facing right with wide round startled eyes, floppy ears popped up high, mouth slightly open in pure comic disbelief.',
  },
  {
    char: 'biscuit', id: 'proud-smug',
    desc: 'Sitting tall and proud in 3/4 view facing right with chest puffed out, eyes half-closed in a hilariously smug satisfied grin, head tilted slightly up ("Ahead of my time!").',
  },
];

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: 'inherit', cwd: repo });
    child.on('exit', code => (code === 0 ? resolve() : reject(new Error(`${cmd} exited ${code}`))));
  });
}

async function main() {
  const argv = process.argv.slice(2);
  let only = null;
  let force = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--only') only = new Set(argv[++i].split(','));
    else if (argv[i] === '--force') force = true;
  }

  const jobs = POSES.filter(p => !only || only.has(`${p.char}:${p.id}`));
  const concurrency = 4;
  let cursor = 0;

  async function worker() {
    while (cursor < jobs.length) {
      const p = jobs[cursor++];
      const prof = PROFILES[p.char];
      const refPath = path.join(repo, prof.anchorImage);
      const rawOut = path.join(repo, `comics/characters/${p.char}/poses/${p.id}.jpg`);
      const spriteOut = path.join(repo, `comics/studio/sprites/${p.char}/${p.id}.png`);
      if (!force && fs.existsSync(spriteOut)) {
        console.log(`Skipping existing ${p.char}/${p.id}`);
        continue;
      }
      fs.mkdirSync(path.dirname(rawOut), { recursive: true });
      const aspect = p.char === 'biscuit' && (p.id === 'napping' || p.id === 'lying-relaxed') ? '4:3' : '3:4';
      const prompt = [
        style.stylePromptBlock,
        'FULL-BODY CHARACTER POSE SHEET ON PURE SOLID FLAT WARM CREAM BACKGROUND (#FBF8F1). ZERO FLOOR SHADOW, ZERO GROUND OVAL, ZERO TEXT, ZERO BACKGROUND OBJECTS, ZERO SPEECH BUBBLES.',
        `Match the EXACT character design, face, colors, and outfit from the reference image: ${prof.identityDna}`,
        `POSE & EXPRESSION: ${p.desc}`,
        'Full body visible from head to shoes/paws with generous clean margin around all edges against pure solid flat warm cream #FBF8F1. Crisp closed dark charcoal #1F2925 ligne claire ink outline around the entire silhouette.',
      ].join('\n\n');

      console.log(`→ Generating ${p.char}/${p.id}`);
      await run(process.execPath, [
        path.join(repo, 'comics/tools/gen-image.mjs'),
        '--ref', refPath,
        '--aspect', aspect,
        '--out', rawOut,
        '--prompt', prompt,
      ]);
      await run('python3', [
        path.join(repo, 'comics/tools/extract-sprites.py'),
        rawOut,
        spriteOut,
        '--max-dim', '560',
        '--tol', p.char === 'bram' ? '32' : '36',
        '--character',
      ]);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
  console.log(`Expanded pose generation complete (${jobs.length} poses).`);
}

main().catch(err => {
  console.error(err.message || err);
  process.exit(1);
});
