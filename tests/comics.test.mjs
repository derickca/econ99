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

test('studio catalog references existing set sheets, foreground overlays, character sprites, and props', () => {
  const cat = JSON.parse(fs.readFileSync(path.join(repo, 'comics/studio/catalog.json'), 'utf8'));
  assert.ok(cat.scenes.length >= 4);
  assert.ok(cat.foregrounds.length >= 2);
  assert.equal(cat.characters.length, 4);
  assert.ok(cat.props.length >= 6);

  for (const s of cat.scenes) assert.ok(fs.existsSync(path.join(repo, s.file)), `missing scene ${s.file}`);
  for (const f of cat.foregrounds) assert.ok(fs.existsSync(path.join(repo, f.file)), `missing fg ${f.file}`);
  for (const p of cat.props) assert.ok(fs.existsSync(path.join(repo, p.file)), `missing prop ${p.file}`);
  for (const c of cat.characters) {
    assert.ok(c.poses.length >= 4, `${c.id} needs >=4 poses`);
    for (const pose of c.poses) {
      assert.ok(fs.existsSync(path.join(repo, pose.file)), `missing pose ${pose.file}`);
    }
  }
});

test('layered sample comics validate against catalog scenes, characters, foregrounds, and props', () => {
  const cat = JSON.parse(fs.readFileSync(path.join(repo, 'comics/studio/catalog.json'), 'utf8'));
  const sceneIds = new Set(cat.scenes.map(s => s.id));
  const fgIds = new Set(cat.foregrounds.map(f => f.id));
  const propIds = new Set(cat.props.map(p => p.id));
  const charPoses = Object.fromEntries(cat.characters.map(c => [c.id, new Set(c.poses.map(p => p.id))]));

  const dir = path.join(repo, 'comics/studio/samples');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.json'));
  assert.ok(files.length >= 2);
  for (const fn of files) {
    const comic = JSON.parse(fs.readFileSync(path.join(dir, fn), 'utf8'));
    assert.ok(comic.id && comic.title && comic.frames.length >= 1, fn);
    for (const frame of comic.frames) {
      assert.ok(sceneIds.has(frame.scene), `${fn}: unknown scene ${frame.scene}`);
      for (const layer of frame.layers) {
        if (layer.kind === 'character') {
          assert.ok(charPoses[layer.char]?.has(layer.pose), `${fn}: unknown pose ${layer.char}/${layer.pose}`);
        } else if (layer.kind === 'foreground') {
          assert.ok(fgIds.has(layer.asset), `${fn}: unknown foreground ${layer.asset}`);
        } else if (layer.kind === 'prop') {
          assert.ok(propIds.has(layer.asset), `${fn}: unknown prop ${layer.asset}`);
        } else {
          assert.fail(`${fn}: unknown layer kind ${layer.kind}`);
        }
      }
    }
  }
});

test('/comics/ page builds with fingerprinted engine, player script, and hashed studio assets', () => {
  const html = fs.readFileSync(path.join(site, 'comics/index.html'), 'utf8');
  assert.match(html, /id="comic-player-root"/);
  assert.match(html, /<script src="\/assets\/comic-engine\.[0-9a-f]{8}\.js"><\/script>/);
  assert.match(html, /<script src="\/assets\/comics-player\.[0-9a-f]{8}\.js"><\/script>/);

  const bootMatch = html.match(/<script id="comics-bootstrap" type="application\/json">([\s\S]*?)<\/script>/);
  assert.ok(bootMatch, 'missing comics-bootstrap JSON');
  const boot = JSON.parse(bootMatch[1]);
  assert.ok(boot.comics.length >= 2);
  for (const s of boot.catalog.scenes) {
    assert.match(s.url, /^\/studio-art\/studio-set-.*\.[0-9a-f]{8}\.(jpg|png)$/);
    assert.ok(fs.existsSync(path.join(site, s.url)), `missing built ${s.url}`);
  }
  const totalPoses = boot.catalog.characters.reduce((n, c) => n + c.poses.length, 0);
  assert.ok(totalPoses >= 48, `expected >= 48 character poses, got ${totalPoses}`);
});

test('/studio/ page builds with fingerprinted comic-engine and comic-studio scripts', () => {
  const html = fs.readFileSync(path.join(site, 'studio/index.html'), 'utf8');
  assert.match(html, /id="comic-studio-root"/);
  assert.match(html, /<script src="\/assets\/comic-engine\.[0-9a-f]{8}\.js"><\/script>/);
  assert.match(html, /<script src="\/assets\/comic-studio\.[0-9a-f]{8}\.js"><\/script>/);
  assert.match(html, /id="studio-bootstrap"/);
});

