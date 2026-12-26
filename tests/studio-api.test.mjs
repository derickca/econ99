import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { d1 } from '../vendor/app-kit/services/test/d1.mjs';
import { assertDirectionsStateLimits, aiKeyCheck } from '../vendor/app-kit/agents/agents.js';
import {
  handleStudioAndAuth,
  STUDIO_AGENT_LINES,
  MAX_FRAMES,
  MAX_LAYERS_PER_FRAME,
  MAX_BUBBLES_PER_FRAME,
  MAX_BUBBLE_CHARS,
  MAX_SCRIPT_BYTES,
  MAX_DRAFTS_PER_AUTHOR,
} from '../worker/studio.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

before(() => {
  execFileSync(process.execPath, ['scripts/build.mjs'], { cwd: repo, stdio: 'pipe' });
});

async function makeMigratedDb() {
  const db = d1();
  const dir = path.join(repo, 'migrations');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  assert.ok(files.length >= 9, 'expected signin-shared + studio migrations');
  for (const fn of files) {
    const sql = fs.readFileSync(path.join(dir, fn), 'utf8');
    db.raw.exec(sql);
  }
  return db;
}

async function mintValidKey(keyId = 'AAAAAAAAAAAAAAAA', secret = 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB') {
  const body = `msk_econ99_${keyId}_${secret}`;
  const check = await aiKeyCheck(body);
  return `${body}_${check}`;
}

function makeFakeCentreFetch(keysByToken) {
  return async (url, init = {}) => {
    const u = String(url);
    if (u.endsWith('/ai-keys/check')) {
      const body = JSON.parse(init.body || '{}');
      const rec = keysByToken[body.key];
      if (!rec) return new Response(JSON.stringify({ valid: false }), { status: 200, headers: { 'content-type': 'application/json' } });
      if (body.question === 'admin') {
        return new Response(JSON.stringify({
          admin: Boolean(rec.admin),
          sub: rec.sub,
          keyId: rec.keyId,
          keyName: rec.keyName,
        }), { status: 200, headers: { 'content-type': 'application/json' } });
      }
      return new Response(JSON.stringify({
        valid: true,
        sub: rec.sub,
        keyId: rec.keyId,
        keyName: rec.keyName,
        access: rec.access,
      }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    if (u.endsWith('/api/submit')) {
      return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response('not found', { status: 404 });
  };
}

const sampleComicPayload = {
  title: 'The 13-Minute Drill',
  subtitle: 'Tool libraries beat 40 dusty drills in 40 closets',
  articleNote: 'Neighborhood tool libraries let one high-quality drill serve a whole block.',
  frames: [
    {
      id: 'f1',
      scene: 'repair-bench',
      camera: { zoom: 1.1, panX: 50, panY: 50, flipX: false },
      layers: [{ id: 'l1', kind: 'character', char: 'bram', pose: 'baffled', x: 50, y: 90, scale: 1 }],
      bubbles: [{ id: 'b1', speaker: 'bram', style: 'speech', text: 'Every house owned its own drill?', x: 50, y: 15, w: 50, tailX: 50, tailY: 32, beat: 1 }],
    },
  ],
};

test('agent directions state every numeric studio limit (app-kit R7)', () => {
  assertDirectionsStateLimits(STUDIO_AGENT_LINES, [
    { name: 'frames per comic', says: [String(MAX_FRAMES), 'frames'] },
    { name: 'layers per frame', says: [String(MAX_LAYERS_PER_FRAME), 'layers'] },
    { name: 'bubbles per frame', says: [String(MAX_BUBBLES_PER_FRAME), 'bubbles'] },
    { name: 'bubble characters', says: [String(MAX_BUBBLE_CHARS), 'characters'] },
    { name: 'script bytes', says: [String(MAX_SCRIPT_BYTES), 'bytes'] },
    { name: 'drafts per account', says: [String(MAX_DRAFTS_PER_AUTHOR), 'drafts'] },
  ]);
});

test('public /api/studio/catalog, /api/studio/directions, and /api/studio/me respond cleanly', async () => {
  const db = await makeMigratedDb();
  const env = { DB: db, MEMBERSPARK_CLIENT_SECRET: 'sec', APP_SECRET: '0123456789abcdef0123456789abcdef' };

  const catRes = await handleStudioAndAuth(new Request('https://econ99.certifiable.media/api/studio/catalog'), env);
  assert.equal(catRes.status, 200);
  const cat = await catRes.json();
  assert.ok(cat.scenes.length >= 4 && cat.characters.length === 4);

  const dirRes = await handleStudioAndAuth(new Request('https://econ99.certifiable.media/api/studio/directions'), env);
  assert.equal(dirRes.status, 200);
  const dirText = await dirRes.text();
  assert.match(dirText, /GET \/api\/studio\/catalog/);

  const meRes = await handleStudioAndAuth(new Request('https://econ99.certifiable.media/api/studio/me'), env);
  assert.equal(meRes.status, 200);
  const me = await meRes.json();
  assert.equal(me.apiReady, true);
  assert.equal(me.user, null);
});

test('AI keys can create drafts; only econ99 ops standing can publish to official', async () => {
  const db = await makeMigratedDb();
  const env = { DB: db, MEMBERSPARK_CLIENT_SECRET: 'sec', APP_SECRET: '0123456789abcdef0123456789abcdef' };

  const userKey = await mintValidKey('USERKEY234567AAA', 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB');
  const adminKey = await mintValidKey('ADMINKEY23456BBB', 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC');
  const fakeFetch = makeFakeCentreFetch({
    [userKey]: { sub: 'sub-community-1', keyId: 'k1', keyName: 'CommunityBot', access: 'write', admin: false },
    [adminKey]: { sub: 'sub-derick', keyId: 'k2', keyName: 'DerickStudioBot', access: 'write', admin: true },
  });
  const overrides = { fetch: fakeFetch, issuer: 'https://fake.memberspark.test', apiBase: 'https://fake.memberspark.test/api/v1' };

  // Unauthenticated POST rejected
  const unauth = await handleStudioAndAuth(
    new Request('https://econ99.certifiable.media/api/studio/comics', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(sampleComicPayload),
    }),
    env, null, overrides
  );
  assert.equal(unauth.status, 401);

  // Community write key creates draft
  const createRes = await handleStudioAndAuth(
    new Request('https://econ99.certifiable.media/api/studio/comics', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${userKey}` },
      body: JSON.stringify(sampleComicPayload),
    }),
    env, null, overrides
  );
  assert.equal(createRes.status, 201);
  const created = await createRes.json();
  assert.equal(created.comic.status, 'draft');
  const comicId = created.id;

  // Community key CANNOT publish to official (403)
  const deniedPub = await handleStudioAndAuth(
    new Request(`https://econ99.certifiable.media/api/studio/comics/${comicId}/publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${userKey}` },
      body: JSON.stringify({ target: 'official' }),
    }),
    env, null, overrides
  );
  assert.equal(deniedPub.status, 403);

  // Community key CAN submit for official review
  const submitRes = await handleStudioAndAuth(
    new Request(`https://econ99.certifiable.media/api/studio/comics/${comicId}/publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${userKey}` },
      body: JSON.stringify({ target: 'submitted' }),
    }),
    env, null, overrides
  );
  assert.equal(submitRes.status, 200);
  assert.equal((await submitRes.json()).comic.status, 'submitted');

  // Official publisher key CAN publish to official (200)
  const officialRes = await handleStudioAndAuth(
    new Request(`https://econ99.certifiable.media/api/studio/comics/${comicId}/publish`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${adminKey}` },
      body: JSON.stringify({ target: 'official' }),
    }),
    env, null, overrides
  );
  assert.equal(officialRes.status, 200);
  assert.equal((await officialRes.json()).comic.status, 'official');

  // Public official feed now includes the published strip!
  const feedRes = await handleStudioAndAuth(
    new Request('https://econ99.certifiable.media/api/studio/comics?scope=official'),
    env, null, overrides
  );
  assert.equal(feedRes.status, 200);
  const feed = await feedRes.json();
  assert.equal(feed.comics.length, 1);
  assert.equal(feed.comics[0].id, comicId);
});

test('/feedback posts to Certifiable Media Feedback service with sender key', async () => {
  let seenHeader = null;
  let seenBody = null;
  const fakeFetch = async (url, init) => {
    seenHeader = init.headers['x-feedback-sender'];
    seenBody = JSON.parse(init.body);
    return new Response(JSON.stringify({ ok: true }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  const fd = new FormData();
  fd.set('type', 'suggestion');
  fd.set('note', 'Love the GDP comic!');
  fd.set('openedAt', String(Date.now() - 5000));
  fd.set('website', '');

  const res = await handleStudioAndAuth(
    new Request('https://econ99.certifiable.media/feedback?page=/comics/', {
      method: 'POST',
      headers: { accept: 'application/json' },
      body: fd,
    }),
    { FEEDBACK_SENDER_KEY: 'sender-secret-123' },
    null,
    { fetch: fakeFetch, feedbackUrl: 'https://feedback.test' }
  );
  assert.equal(res.status, 200);
  const ans = await res.json();
  assert.equal(ans.ok, true);
  assert.equal(seenHeader, 'sender-secret-123');
  assert.equal(seenBody.service, 'econ99');
  assert.equal(seenBody.fields.note, 'Love the GDP comic!');
});

test('blank unmigrated D1 database self-bootstraps idempotently via ensureSchema', async () => {
  const blankDb = d1();
  const env = { DB: blankDb, MEMBERSPARK_CLIENT_SECRET: 'sec', APP_SECRET: '0123456789abcdef0123456789abcdef' };
  const res = await handleStudioAndAuth(new Request('https://econ99.certifiable.media/api/studio/comics?scope=official'), env);
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.comics, []);
});

test('non-official accounts cannot overwrite reserved official strip IDs or official comics', async () => {
  const db = await makeMigratedDb();
  const env = { DB: db, MEMBERSPARK_CLIENT_SECRET: 'sec', APP_SECRET: '0123456789abcdef0123456789abcdef' };

  const userKey = await mintValidKey('USERLOCK34567AAA', 'BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB');
  const adminKey = await mintValidKey('ADMINLOCK4567BBB', 'CCCCCCCCCCCCCCCCCCCCCCCCCCCCCCCC');
  const fakeFetch = makeFakeCentreFetch({
    [userKey]: { sub: 'sub-regular-user', keyId: 'k3', keyName: 'RegularBot', access: 'write', admin: false },
    [adminKey]: { sub: 'sub-derick', keyId: 'k4', keyName: 'DerickBot', access: 'write', admin: true },
  });
  const overrides = { fetch: fakeFetch, issuer: 'https://fake.memberspark.test', apiBase: 'https://fake.memberspark.test/api/v1' };

  // Community user attempting to save over reserved official sample ID must get 403 official_comic_locked
  const blocked = await handleStudioAndAuth(
    new Request('https://econ99.certifiable.media/api/studio/comics', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${userKey}` },
      body: JSON.stringify({ ...sampleComicPayload, id: '007-national-prosperity' }),
    }),
    env, null, overrides
  );
  assert.equal(blocked.status, 403);
  const blockedBody = await blocked.json();
  assert.equal(blockedBody.error, 'official_comic_locked');

  // Official publisher CAN save to reserved official ID
  const allowed = await handleStudioAndAuth(
    new Request('https://econ99.certifiable.media/api/studio/comics', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${adminKey}` },
      body: JSON.stringify({ ...sampleComicPayload, id: '007-national-prosperity' }),
    }),
    env, null, overrides
  );
  assert.equal(allowed.status, 201);
});

test('MemberSpark headerAccountHtml obeys EV-SIGN-9 (no Sign out in header; Sign out at foot of /account/)', async () => {
  const { accountMenuHtml, signOutHtml } = await import('../vendor/app-kit/ui-memberspark/initials.js');
  const headerHtml = accountMenuHtml({
    id: 'econ99-account',
    letters: 'DC',
    combo: 'Aurora',
    accountHref: '/account/',
    items: [
      { href: '/account/', label: 'Account' },
      { href: '/studio/', label: 'Comic Studio' },
    ],
  });
  assert.ok(!/sign\s*out/i.test(headerHtml), 'header account menu must never contain Sign out');
  assert.match(headerHtml, /href="\/account\/"/);
  const outHtml = signOutHtml({ action: '/auth/memberspark/sign-out' });
  assert.match(outHtml, /action="\/auth\/memberspark\/sign-out"/);
  assert.match(outHtml, /Sign out/);
});

test('GET /auth/memberspark/signed-out serves a 200 HTML page (never JSON 404)', async () => {
  const res = await handleStudioAndAuth(
    new Request('https://econ99.certifiable.media/auth/memberspark/signed-out'),
    {}, null, {}
  );
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-type') || '', /text\/html/i);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const html = await res.text();
  assert.match(html, /Signed out/i);
  assert.match(html, /\/auth\/memberspark\/sign-in/);
});
