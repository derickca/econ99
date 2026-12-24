#!/usr/bin/env node
// Generates locked Set Sheet backgrounds, foreground furniture cutouts, and starter props
// for the No Charge HTML Comic Studio.
// Usage: node comics/tools/gen-studio-assets.mjs [--only id1,id2] [--force]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const repo = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const style = JSON.parse(fs.readFileSync(path.join(repo, 'comics/bible/style.json'), 'utf8'));
const styleRef = path.join(repo, 'comics/bible/style-reference.jpg');

const ASSETS = [
  // ---- SET SHEETS (Wide 16:9 empty room plates matching the approved Floor Plan) ----
  {
    id: 'repair-bench',
    kind: 'set',
    aspect: '16:9',
    out: 'comics/studio/sets/repair-bench.jpg',
    prompt: [
      style.stylePromptBlock,
      'EMPTY ROOM BACKGROUND PLATE — ZERO CHARACTERS, ZERO PEOPLE, ZERO ANIMALS, ZERO ROBOTS, ZERO WORKBENCH, ZERO TABLES, ZERO COUNTERS ON THE FLOOR.',
      'Exact architectural view: Inside "No Charge" (Co-op 2000s Museum & Repair Shop, Est. 2075), standing in the center aisle facing EAST toward The Repair Bay wall.',
      'LEFT SIDE OF FRAME: A half-glass timber doorway leading to the North Parts Vault (neat glass jars dimly visible inside).',
      'CENTER OF FRAME: A neat forest-green (#1F6E58) modular Tool Pegboard mounted mid-height on the warm cream (#FBF8F1) East wall holding tidy hanging wrenches, screwdrivers, and a warm wall-mounted swing lamp. COMPLETELY OPEN, EMPTY sunlit light-wood floor planks below the pegboard (NO workbench, NO desk, NO table, NO counter standing on the floor — foreground furniture is placed as a movable separate layer!).',
      'RIGHT SIDE OF FRAME: Curved sunlit timber-and-glass arched front window looking out onto lush rooftop greenery and a faint quiet sky-tram, with low built-in wall cubbies and a potted monstera tucked tight in the far right corner.',
      'COMPOSITION: Full-bleed continuous interior from edge to edge with tall warm cream upper wall space above the pegboard and doorway so comic speech bubbles sit cleanly above characters. Zero text clutter, zero borders, zero inner frames.',
    ].join('\n\n'),
  },
  {
    id: 'tea-lounge',
    kind: 'set',
    aspect: '16:9',
    out: 'comics/studio/sets/tea-lounge.jpg',
    prompt: [
      style.stylePromptBlock,
      'EMPTY ROOM BACKGROUND PLATE — ZERO CHARACTERS, ZERO PEOPLE, ZERO ANIMALS, ZERO ROBOTS, ZERO TABLES, ZERO CHAIRS, ZERO WORKBENCHES ON THE FLOOR.',
      'Exact architectural view: Inside "No Charge" (Co-op 2000s Museum & Repair Shop, Est. 2075), looking SOUTH from the center aisle toward The Tea Corner and sunlit front storefront windows.',
      'CENTER OF FRAME: Big arched timber-and-glass storefront windows and welcoming double doors across the back wall. Through the arched windows, sunlit car-free Commons Lane, planters, lush greenery, and a quiet elevated mint-and-green sky-tram in soft background lines. On the sunlit light-wood floor in front of the windows lies a flat warm woven terracotta oval rug — COMPLETELY EMPTY FLOOR AND EMPTY RUG (NO tea table, NO chairs, NO stools, NO workbench anywhere on the floor so movable foreground furniture and napping characters can be placed freely!).',
      'LEFT & RIGHT EDGES: Subtle warm cream wall trim and the very far edge of built-in birch shelving flush against the side walls, leaving the entire middle floor clear and unobstructed.',
      'COMPOSITION: Full-bleed continuous interior from edge to edge with tall warm cream (#FBF8F1) upper wall/ceiling space above the arched window tops for comic speech bubbles. Zero borders, zero inner frames.',
    ].join('\n\n'),
  },
  {
    id: 'museum-wall',
    kind: 'set',
    aspect: '16:9',
    out: 'comics/studio/sets/museum-wall.jpg',
    prompt: [
      style.stylePromptBlock,
      'EMPTY ROOM BACKGROUND PLATE — ZERO CHARACTERS, ZERO PEOPLE, ZERO ANIMALS, ZERO ROBOTS. Completely uninhabited interior.',
      'Exact architectural view: Inside "No Charge" (Co-op 2000s Museum & Repair Shop, Est. 2075), standing in the Tea Corner facing WEST at The 2000s Museum Gallery.',
      'LEFT SIDE OF FRAME: A tall curved sunlit front window and a lush potted indoor plant in the warm corner.',
      'CENTER OF FRAME: Floor-to-ceiling light birch museum display shelves along the warm cream (#FBF8F1) West wall neatly displaying recognizable chunky early-2000s relics (a yellow cordless drill, a classic board game box, a glass jar of tangled charging cables, an old thick smartphone, a curling long receipt scroll), plus a low glass pedestal case in front.',
      'RIGHT SIDE OF FRAME: A half-glass timber doorway leading to the back Relic Intake & Archive room (wooden crates faintly visible inside).',
      'COMPOSITION: Full-bleed continuous interior from edge to edge with clean warm cream upper wall space above the top shelf for comic speech bubbles. Zero text clutter, zero borders, zero inner frames.',
    ].join('\n\n'),
  },
  {
    id: 'shop-front',
    kind: 'set',
    aspect: '16:9',
    out: 'comics/studio/sets/shop-front.jpg',
    prompt: [
      style.stylePromptBlock,
      'EMPTY EXTERIOR BACKGROUND PLATE — ZERO CHARACTERS, ZERO PEOPLE, ZERO ANIMALS, ZERO ROBOTS. Completely uninhabited street view.',
      'Exact architectural view: Standing across sunlit car-free pedestrian Commons Lane looking NORTH at the ground-floor facade of "No Charge" (Co-op 2000s Museum & Repair Shop, Est. 2075).',
      'CENTER: Warm timber-and-cream corner storefront with welcoming forest-green (#1F6E58) double doors under a clean curved awning/signboard (keep sign minimal clean forest green with subtle warm cream trim, NO garbled small text).',
      'LEFT & RIGHT: Two big arched storefront windows (left window glimpsing museum shelves + planter box outside; right window glimpsing a wooden repair bench + outdoor bicycle rack). Lush rooftop gardens and a calm blue sky with soft cream clouds above.',
      'COMPOSITION: Full-bleed continuous exterior from edge to edge with generous calm light sky in the upper third for comic speech bubbles. Zero borders, zero inner frames.',
    ].join('\n\n'),
  },

  // ---- FOREGROUND FURNITURE OVERLAYS (on flat pure white #FFFFFF for surgical alpha extraction) ----
  {
    id: 'repair-bench-fg',
    kind: 'foreground',
    aspect: '16:9',
    rawOut: 'comics/studio/raw/repair-bench-fg.jpg',
    out: 'comics/studio/foregrounds/repair-bench-fg.png',
    maxDim: 960,
    prompt: [
      style.stylePromptBlock,
      'ISOLATED SINGLE FURNITURE PROP CUTOUT ON PURE SOLID FLAT WHITE BACKGROUND (#FFFFFF). Zero room background, zero floor, zero shadows on the background, zero characters.',
      'Front straight-on comic illustration of a wide, sturdy light-wood Repair Workbench (clean horizontal wooden tabletop, simple dark charcoal #1F2925 ligne claire ink outline, two neat under-bench tool drawers, clean empty tabletop ready for props to sit on).',
      'Must be completely closed by clean dark ink outlines against pure solid flat white #FFFFFF so it can be cleanly cut out as a transparent foreground overlay layer.',
    ].join('\n\n'),
  },
  {
    id: 'tea-table-fg',
    kind: 'foreground',
    aspect: '4:3',
    rawOut: 'comics/studio/raw/tea-table-fg.jpg',
    out: 'comics/studio/foregrounds/tea-table-fg.png',
    maxDim: 720,
    prompt: [
      style.stylePromptBlock,
      'ISOLATED SINGLE FURNITURE PROP CUTOUT ON PURE SOLID FLAT WHITE BACKGROUND (#FFFFFF). Zero room background, zero floor, zero shadows on the background, zero characters.',
      'Eye-level straight-on comic illustration of a cozy round light-wood Tea Table (warm birch wood tabletop and clean tapered legs, crisp dark charcoal #1F2925 ligne claire ink outline, clean tabletop surface).',
      'Must be completely closed by clean dark ink outlines against pure solid flat white #FFFFFF so it can be cleanly cut out as a transparent foreground overlay layer.',
    ].join('\n\n'),
  },

  // ---- BRAM DETACHED MAGLEV HAND SYSTEM (clean subtle #6CE0CF wrist ring, ZERO cyan splash!) ----
  {
    id: 'bram-maglev-reach',
    kind: 'character',
    aspect: '3:4',
    ref: 'comics/characters/bram/anchor.jpg',
    rawOut: 'comics/characters/bram/poses/maglev-reach.jpg',
    out: 'comics/studio/sprites/bram/maglev-reach.png',
    maxDim: 560,
    isCharacter: true,
    prompt: [
      style.stylePromptBlock,
      'FULL-BODY CHARACTER POSE SHEET ON PURE SOLID FLAT WARM CREAM BACKGROUND (#FBF8F1). ZERO FLOOR SHADOW, ZERO GROUND OVAL, ZERO TEXT, ZERO BACKGROUND OBJECTS.',
      'Match the exact character in the reference image: Bram, friendly futuristic equal-citizen android with smooth sculpted matte-ivory ceramic oval head (#F2ECE1, clean smooth bare top with NO halo), dark obsidian face screen with warm glowing mint-teal eyes and smile (#6CE0CF), glowing mint-cyan maglev neck/elbow/wrist seams, open forest-green canvas zip repair vest (#1F6E58), relaxed warm stone-taupe trousers (#9E9589), and minimalist ivory slip-on shoes.',
      'CRITICAL POSE DETAIL: Bram stands in a relaxed 3/4 view facing slightly right, extending their right forearm forward/outward — AND THEIR RIGHT HAND IS COMPLETELY DETACHED AND ABSENT FROM THE IMAGE! The right forearm ends cleanly at the smooth rounded matte-ivory wrist cuff with ONLY the standard thin glowing mint-cyan (#6CE0CF) ring along the wrist edge. ZERO floating hand drawn anywhere in the frame, ZERO cyan splash, ZERO energy beams, ZERO sparkles, ZERO lightning! Their left hand remains normally attached at their left side with its normal thin mint-cyan wrist ring.',
      'Full body visible from head to shoes with comfortable margin around all edges against pure solid flat cream #FBF8F1.',
    ].join('\n\n'),
  },
  {
    id: 'bram-hand-open',
    kind: 'prop',
    aspect: '1:1',
    ref: 'comics/characters/bram/anchor.jpg',
    rawOut: 'comics/studio/raw/prop-bram-hand-open.jpg',
    out: 'comics/studio/props/bram-hand-open.png',
    maxDim: 260,
    prompt: [
      style.stylePromptBlock,
      'ISOLATED SINGLE DETACHED ANDROID HAND PROP ON PURE SOLID FLAT WHITE BACKGROUND (#FFFFFF). STRICTLY ONLY THE HAND — ZERO FOREARM, ZERO WRIST STUB BEHIND THE CYAN RING, ZERO BODY, ZERO SPLASH, ZERO SPARKLES.',
      'Match the exact matte-ivory ceramic hand design of Bram from the reference image: one clean detached smooth matte-ivory ceramic android hand (#F2ECE1) with slender articulated fingers open palm-up reaching gracefully to the right. The hand terminates cleanly at the wrist base with ONLY a thin glowing mint-cyan (#6CE0CF) maglev cap forming the very bottom-left edge of the hand (NOTHING extending past the cyan cap). Bold crisp #1F2925 charcoal ligne claire ink outline.',
    ].join('\n\n'),
  },
  {
    id: 'bram-hand-grab',
    kind: 'prop',
    aspect: '1:1',
    ref: 'comics/characters/bram/anchor.jpg',
    rawOut: 'comics/studio/raw/prop-bram-hand-grab.jpg',
    out: 'comics/studio/props/bram-hand-grab.png',
    maxDim: 260,
    prompt: [
      style.stylePromptBlock,
      'ISOLATED SINGLE DETACHED ANDROID HAND PROP ON PURE SOLID FLAT WHITE BACKGROUND (#FFFFFF). Zero body, zero forearm, zero prop held inside, zero background, zero splash, zero sparkles, zero lightning.',
      'Match the exact matte-ivory ceramic hand design of Bram from the reference image: one clean detached smooth matte-ivory ceramic android hand (#F2ECE1) with fingers curled in a gentle pinching/gripping pose ready to hold a banknote, tool, or mug, cleanly capped at the wrist with ONLY a neat thin glowing mint-cyan (#6CE0CF) maglev wrist rim (same subtle style as Bram’s normal wrist ring — NO cyan splash or energy burst). Bold crisp #1F2925 charcoal ligne claire ink outline.',
    ].join('\n\n'),
  },

  // ---- STARTER REUSABLE PROPS (on pure solid flat white #FFFFFF for clean transparent PNG extraction) ----
  {
    id: 'newspaper',
    kind: 'prop',
    aspect: '1:1',
    rawOut: 'comics/studio/raw/prop-newspaper.jpg',
    out: 'comics/studio/props/newspaper.png',
    maxDim: 360,
    prompt: [
      style.stylePromptBlock,
      'ISOLATED SINGLE COMIC PROP ON PURE SOLID FLAT WHITE BACKGROUND (#FFFFFF). Zero hands, zero characters, zero background.',
      'A classic vintage folded early-2000s broadsheet newspaper slightly angled, cream-grey newsprint with neat horizontal grey column lines and bold abstract headline bars (NO readable text or letters), crisp #1F2925 charcoal ink outline.',
    ].join('\n\n'),
  },
  {
    id: 'dollar-bill',
    kind: 'prop',
    aspect: '1:1',
    rawOut: 'comics/studio/raw/prop-dollar-bill.jpg',
    out: 'comics/studio/props/dollar-bill.png',
    maxDim: 320,
    prompt: [
      style.stylePromptBlock,
      'ISOLATED SINGLE COMIC PROP ON PURE SOLID FLAT WHITE BACKGROUND (#FFFFFF). Zero hands, zero characters, zero background.',
      'A crisp vintage green paper banknote bill slightly curved in mid-air, pale sage-green paper with simple ornate oval frame and bold "100" corner styling in clean ligne claire #1F2925 charcoal ink outline.',
    ].join('\n\n'),
  },
  {
    id: 'yellow-drill',
    kind: 'prop',
    aspect: '1:1',
    rawOut: 'comics/studio/raw/prop-yellow-drill.jpg',
    out: 'comics/studio/props/yellow-drill.png',
    maxDim: 360,
    prompt: [
      style.stylePromptBlock,
      'ISOLATED SINGLE COMIC PROP ON PURE SOLID FLAT WHITE BACKGROUND (#FFFFFF). Zero hands, zero characters, zero background.',
      'A clunky vintage early-2000s ochre-yellow (#D99B26) cordless power drill with dark charcoal handle and metal drill bit, bold clean #1F2925 charcoal ligne claire ink outline.',
    ].join('\n\n'),
  },
  {
    id: 'tea-mug',
    kind: 'prop',
    aspect: '1:1',
    rawOut: 'comics/studio/raw/prop-tea-mug.jpg',
    out: 'comics/studio/props/tea-mug.png',
    maxDim: 300,
    prompt: [
      style.stylePromptBlock,
      'ISOLATED SINGLE COMIC PROP ON PURE SOLID FLAT WHITE BACKGROUND (#FFFFFF). Zero hands, zero characters, zero background.',
      'A warm sage-green ceramic tea mug with a tiny curl of steam above it and a sleek slim glowing mint-cyan (#6CE0CF) levitation ring floating just beneath its base, crisp #1F2925 charcoal ligne claire ink outline.',
    ].join('\n\n'),
  },
  {
    id: 'tennis-ball',
    kind: 'prop',
    aspect: '1:1',
    rawOut: 'comics/studio/raw/prop-tennis-ball.jpg',
    out: 'comics/studio/props/tennis-ball.png',
    maxDim: 240,
    prompt: [
      style.stylePromptBlock,
      'ISOLATED SINGLE COMIC PROP ON PURE SOLID FLAT WHITE BACKGROUND (#FFFFFF). Zero hands, zero characters, zero background.',
      'A classic scruffy yellow-green dog tennis ball with white curved seam line, crisp #1F2925 charcoal ligne claire ink outline.',
    ].join('\n\n'),
  },
  {
    id: 'receipt-scroll',
    kind: 'prop',
    aspect: '1:1',
    rawOut: 'comics/studio/raw/prop-receipt-scroll.jpg',
    out: 'comics/studio/props/receipt-scroll.png',
    maxDim: 360,
    prompt: [
      style.stylePromptBlock,
      'ISOLATED SINGLE COMIC PROP ON PURE SOLID FLAT WHITE BACKGROUND (#FFFFFF). Zero hands, zero characters, zero background.',
      'An absurdly long curling early-2000s thermal paper store receipt unrolling in a comical S-curve with neat grey dashed horizontal price lines (NO readable text), crisp #1F2925 charcoal ligne claire ink outline.',
    ].join('\n\n'),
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

  const jobs = ASSETS.filter(a => !only || only.has(a.id));
  const concurrency = 4;
  let cursor = 0;

  async function worker() {
    while (cursor < jobs.length) {
      const a = jobs[cursor++];
      const genTarget = path.join(repo, a.rawOut || a.out);
      const finalTarget = path.join(repo, a.out);
      if (!force && fs.existsSync(finalTarget)) {
        console.log(`Skipping existing ${a.out}`);
        continue;
      }
      fs.mkdirSync(path.dirname(genTarget), { recursive: true });
      console.log(`→ Generating ${a.id} (${a.kind})`);
      const refPath = a.ref ? path.join(repo, a.ref) : styleRef;
      await run(process.execPath, [
        path.join(repo, 'comics/tools/gen-image.mjs'),
        '--ref', refPath,
        '--aspect', a.aspect,
        '--out', genTarget,
        '--prompt', a.prompt,
      ]);
      if (a.rawOut) {
        const extractArgs = [
          path.join(repo, 'comics/tools/extract-sprites.py'),
          genTarget,
          finalTarget,
          '--max-dim', String(a.maxDim || 560),
          '--tol', a.isCharacter ? '36' : '30',
        ];
        if (a.isCharacter) extractArgs.push('--character');
        await run('python3', extractArgs);
      }
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, jobs.length) }, worker));
  console.log('Studio asset generation complete.');
}

main().catch(err => {
  console.error(err.message || err);
  process.exit(1);
});
