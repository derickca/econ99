#!/usr/bin/env node
// Reusable Gemini image generator for No Charge comics.
// Usage:
//   node comics/tools/gen-image.mjs --prompt "..." --out comics/characters/nora/poses/front.png [--ref a.png --ref b.png] [--aspect 3:4] [--model gemini-3-pro-image]
//
// Reads $GEMINI_API_KEY from the environment (never logs or stores the key).
import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const opts = { refs: [], aspect: '1:1', model: process.env.GEMINI_IMAGE_MODEL || 'gemini-3-pro-image' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--prompt') opts.prompt = argv[++i];
    else if (a === '--prompt-file') opts.prompt = fs.readFileSync(argv[++i], 'utf8').trim();
    else if (a === '--out') opts.out = argv[++i];
    else if (a === '--ref') opts.refs.push(argv[++i]);
    else if (a === '--aspect') opts.aspect = argv[++i];
    else if (a === '--model') opts.model = argv[++i];
    else throw new Error(`Unknown flag: ${a}`);
  }
  if (!opts.prompt) throw new Error('Missing --prompt or --prompt-file');
  if (!opts.out) throw new Error('Missing --out');
  return opts;
}

function mimeFor(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.jpg' || ext === '.jpeg') return 'image/jpeg';
  if (ext === '.webp') return 'image/webp';
  return 'image/png';
}

async function main() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    console.error('GEMINI_API_KEY is not set in the environment.');
    process.exit(1);
  }

  const opts = parseArgs(process.argv.slice(2));
  const parts = [];
  for (const refPath of opts.refs) {
    const abs = path.resolve(refPath);
    const data = fs.readFileSync(abs).toString('base64');
    parts.push({ inline_data: { mime_type: mimeFor(abs), data } });
  }
  parts.push({ text: opts.prompt });

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(opts.model)}:generateContent`;
  const payload = JSON.stringify({
    contents: [{ parts }],
    generationConfig: {
      responseModalities: ['IMAGE'],
      imageConfig: { aspectRatio: opts.aspect },
    },
  });

  let imgPart = null;
  let lastErr = '';
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
      },
      body: payload,
    });

    if (!res.ok) {
      lastErr = `Gemini API error ${res.status}: ${(await res.text()).slice(0, 400)}`;
      if (res.status >= 500 && attempt < 2) {
        await new Promise(r => setTimeout(r, 1500));
        continue;
      }
      console.error(lastErr);
      process.exit(1);
    }

    const json = await res.json();
    for (const c of json.candidates || []) {
      for (const p of (c.content && c.content.parts) || []) {
        if (p.inlineData && p.inlineData.data) {
          imgPart = p.inlineData;
          break;
        }
      }
      if (imgPart) break;
    }
    if (imgPart) break;
    lastErr = `No image returned by Gemini API (attempt ${attempt}): ${JSON.stringify(json).slice(0, 400)}`;
    if (attempt < 2) await new Promise(r => setTimeout(r, 1500));
  }

  if (!imgPart) {
    console.error(lastErr);
    process.exit(1);
  }

  const outAbs = path.resolve(opts.out);
  fs.mkdirSync(path.dirname(outAbs), { recursive: true });
  fs.writeFileSync(outAbs, Buffer.from(imgPart.data, 'base64'));
  console.log(`Saved ${opts.out} (${imgPart.mimeType || 'image/png'})`);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
