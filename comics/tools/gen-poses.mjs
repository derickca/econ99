#!/usr/bin/env node
// Generates standalone pose & expression plates directly from each character's canonical anchor.jpg.
// Usage:
//   node comics/tools/gen-poses.mjs [--char nora] [--pose front] [--force]
//
// Reads style.json + profile.json + anchor.jpg (never chains off derived poses).
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const style = JSON.parse(fs.readFileSync(path.join(repo, 'comics/bible/style.json'), 'utf8'));

const POSE_PROMPTS = {
  nora: {
    front: 'Standing facing straight forward in a relaxed friendly neutral pose, hands loosely at sides, warm open smile, looking directly ahead.',
    'three-quarter': 'Standing in a lively three-quarter pose turning slightly right, leaning forward eagerly while holding up an old wrinkled vintage 2000s paper receipt in one hand with curious bright eyes, right wrist showing her glowing mint-cyan Commons Band.',
    profile: 'STRICT 90-DEGREE FULL SIDE PROFILE VIEW rotated completely sideways facing right (only her right eye, right ear, and side silhouette of her glasses and curly bun are visible—NOT a three-quarter view). Standing thoughtfully with one hand resting lightly under her chin, mild curious smile.',
    surprised: 'Three-quarter front view with wide-eyed comic surprise and raised eyebrows, mouth slightly open in friendly disbelief, both hands lifted slightly palm-up as if saying "wait, really?".',
  },
  zora: {
    front: 'Standing facing straight forward in a calm poised deadpan pose, arms lightly crossed, half-lidded almond eyes with a dry amused half-smile.',
    'tea-smirk': 'Standing in a relaxed three-quarter pose facing left, one eyebrow slightly raised in dry wry amusement, holding one sage-green hand palm-up with a small cream ceramic tea mug hovering effortlessly an inch above her palm on a faint soft mint-cyan levitation ring (#6CE0CF).',
    profile: 'Clean side profile view facing left, tall relaxed posture, hands tucked casually in trouser pockets, one eyebrow arched and antennae tilted slightly forward in dry curiosity.',
    puzzled: 'Three-quarter front view leaning slightly forward with head tilted and both antennae curling slightly inward in genuine comic bewilderment, staring down toward an unseen oddity in mild disbelief.',
  },
  bram: {
    front: 'STRICT SYMMETRICAL STRAIGHT-ON FRONT VIEW facing the camera dead-center (shoulders, vest lapels, trousers, and shoes completely square to the viewer). Calm friendly posture, hands relaxed at sides, warm glowing mint-teal oval eyes and gentle smile centered on face screen, subtle glowing mint-cyan maglev gaps at neck, elbows, and wrists.',
    'maglev-reach': 'Three-quarter view facing right in a playful futuristic repair-shop pose: Bram stands calmly while his detached right forearm and hand float cleanly forward across a wider soft glowing mint-cyan maglev stream (#6CE0CF) reaching out effortlessly to pick up a small vintage screwdriver.',
    profile: 'STRICT 90-DEGREE FULL SIDE PROFILE VIEW rotated completely sideways facing left (only his left side ear-disc, left arm, and curved side edge of his dark face screen are visible—NOT a three-quarter view). Standing attentively with hands clasped lightly behind his back, glowing mint-cyan maglev neck and elbow gaps clearly visible.',
    baffled: 'Three-quarter front view in comic logical disbelief: Bram\'s smooth matte-ivory head floats an extra two inches higher above his glowing mint-cyan neck gap, shoulders slightly shrugged with palms upturned, and his dark face screen displays three bright glowing mint-teal question marks "???" instead of eyes.',
  },
  biscuit: {
    front: 'STRICT SYMMETRICAL STRAIGHT-ON FRONT VIEW sitting facing directly toward the camera dead-center (nose centered between both eyes, both floppy ears symmetrical on left and right, both front paws facing straight ahead—NOT a three-quarter angle). Cheerful open-mouth dog smile, sleek glowing mint-cyan translator collar clearly visible.',
    'head-tilt': 'Sitting in a three-quarter view with his head tilted sharply sideways at 30 degrees in deep adorable comic confusion, one floppy ear lifted slightly higher than the other, eyebrows furrowed gently, mouth closed in a tiny skeptical curve, glowing mint-cyan collar shining softly.',
    profile: 'STRICT 90-DEGREE FULL SIDE PROFILE VIEW sitting completely sideways facing right (full side silhouette of snout, one eye, one floppy ear, chest, back, and curled tail—NOT a three-quarter view). Upright alert posture, bright attentive eye, glowing mint-cyan translator collar visible around his neck.',
    pointing: 'Sitting in a three-quarter front view with one chunky front paw raised earnestly forward as if interrupting to ask a blunt 4-word question, bright innocent eyes wide open, glowing mint-cyan translator collar emitting a soft speaking glow.',
  },
};

function parseArgs(argv) {
  const opts = { chars: ['nora', 'zora', 'bram', 'biscuit'], pose: null, force: false, concurrency: 4 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--char') opts.chars = argv[++i].split(',');
    else if (a === '--pose') opts.pose = argv[++i];
    else if (a === '--force') opts.force = true;
    else if (a === '--concurrency') opts.concurrency = Number(argv[++i]) || 4;
    else throw new Error(`Unknown flag: ${a}`);
  }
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
  const jobs = [];

  for (const charId of opts.chars) {
    const profilePath = path.join(repo, `comics/characters/${charId}/profile.json`);
    const profile = JSON.parse(fs.readFileSync(profilePath, 'utf8'));
    const anchor = path.join(repo, profile.anchorImage);
    for (const pose of profile.poses) {
      if (opts.pose && pose.id !== opts.pose) continue;
      const outFile = path.join(repo, pose.file);
      if (!opts.force && fs.existsSync(outFile)) {
        console.log(`Skipping existing ${pose.file} (use --force to overwrite)`);
        continue;
      }
      const action = POSE_PROMPTS[charId]?.[pose.id];
      if (!action) throw new Error(`Missing pose prompt for ${charId}.${pose.id}`);

      const prompt = [
        style.stylePromptBlock,
        `Use the attached canonical anchor image as the STRICT identity anchor for ${profile.name}. Keep the exact same face geometry, proportions, hair/head shape, outfit colors, line weight, and signature details with zero drift.`,
        `Character Identity DNA: ${profile.identityDna}`,
        `Pose & Expression: ${action}`,
        `Framing: Isolated SINGLE character ONLY, full body head-to-toe centered cleanly on a completely plain, empty solid warm cream (#FBF8F1) background with zero scenery, zero borders, zero labels, and only a tiny subtle grounding shadow under feet/paws.`,
      ].join('\n\n');

      jobs.push({
        label: `${charId}/${pose.id}`,
        args: ['--ref', anchor, '--aspect', '3:4', '--out', outFile, '--prompt', prompt],
      });
    }
  }

  console.log(`Running ${jobs.length} pose generation job(s)...`);
  let cursor = 0;
  async function worker() {
    while (cursor < jobs.length) {
      const job = jobs[cursor++];
      console.log(`→ Generating ${job.label}`);
      await runGen(job.args);
    }
  }
  await Promise.all(Array.from({ length: Math.min(opts.concurrency, jobs.length) }, worker));
  console.log('All requested pose plates generated.');
}

main().catch(err => {
  console.error(err.message || err);
  process.exit(1);
});
