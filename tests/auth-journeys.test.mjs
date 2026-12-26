// End-to-end MemberSpark browser auth journeys, APP_ROUTES contract check, and wrangler.toml route coverage.
// Runs offline against app-kit's fakeMemberSpark centre so sign-in, ops standing, sign-out,
// /auth/memberspark/signed-out, backchannel-logout, and account.deleted are verified end-to-end.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { d1 } from '../vendor/app-kit/services/test/d1.mjs';
import { fakeMemberSpark } from '../vendor/app-kit/signin-memberspark/fake.js';
import { APP_ROUTES } from '../vendor/app-kit/signin-memberspark/handle.js';
import { handleStudioAndAuth } from '../worker/studio.js';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ORIGIN = 'https://econ99.certifiable.media';
const CLIENT_SECRET = 'econ99-test-client-secret';
const APP_SECRET = '0123456789abcdef0123456789abcdef';

async function makeMigratedDb() {
  const db = d1();
  const dir = path.join(repo, 'migrations');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  for (const fn of files) {
    db.raw.exec(fs.readFileSync(path.join(dir, fn), 'utf8'));
  }
  return db;
}

const sampleComic = {
  version: 1,
  title: 'Journey Test Strip',
  subtitle: 'End-to-end auth verification',
  frames: [
    {
      id: 'f1',
      scene: 'tea-lounge',
      camera: { zoom: 1.0, panX: 50, panY: 52, flipX: false },
      layers: [],
      bubbles: [{ id: 'b1', speaker: 'nora', style: 'speech', text: 'Signed in and tested.', x: 32, y: 14, w: 42, tailX: 33, tailY: 32, beat: 1 }],
    },
  ],
};

async function createBrowserHarness() {
  const db = await makeMigratedDb();
  const env = { DB: db, MEMBERSPARK_CLIENT_SECRET: CLIENT_SECRET, APP_SECRET };
  const ctx = { waitUntil() {} };

  let overrides;
  const fake = await fakeMemberSpark({
    deliver: async (url, init) => {
      const res = await handleStudioAndAuth(new Request(url, init), env, ctx, overrides);
      return res ?? new Response(null, { status: 404 });
    },
  });
  fake.seedClient({
    clientId: 'econ99',
    clientSecret: CLIENT_SECRET,
    redirectUri: `${ORIGIN}/auth/memberspark/callback`,
    backchannelLogoutUri: `${ORIGIN}/auth/memberspark/backchannel-logout`,
  });

  overrides = {
    issuer: fake.issuer,
    apiBase: `${fake.issuer}/api/v1`,
    redirectUri: `${ORIGIN}/auth/memberspark/callback`,
    fetch: (url, init) => fake.fetch(new Request(url, init)),
  };

  function makeBrowser(sub) {
    const jar = new Map();
    const keep = res => {
      if (!res) return res;
      for (const line of res.headers.getSetCookie()) {
        const [pair, ...attrs] = line.split(';');
        const idx = pair.indexOf('=');
        const name = pair.slice(0, idx).trim();
        const val = pair.slice(idx + 1).trim();
        if (val === '' || attrs.some(a => /max-age=0\b/i.test(a.trim()))) jar.delete(name);
        else jar.set(name, val);
      }
      return res;
    };
    const cookieHeader = () => [...jar].map(([k, v]) => `${k}=${v}`).join('; ');

    async function call(pathOrUrl, init = {}) {
      const target = pathOrUrl.startsWith('http') ? pathOrUrl : `${ORIGIN}${pathOrUrl}`;
      const headers = new Headers(init.headers || {});
      const c = cookieHeader();
      if (c) headers.set('cookie', c);
      return keep(await handleStudioAndAuth(new Request(target, { ...init, headers }), env, ctx, overrides));
    }

    async function ride(startPath, init = {}) {
      const hops = [];
      let res = await call(startPath, init);
      for (let i = 0; i < 10 && res && res.status >= 300 && res.status < 400; i++) {
        const to = new URL(res.headers.get('location'), ORIGIN);
        hops.push(to);
        if (to.origin === ORIGIN) {
          // Only follow Worker-owned auth/api/feedback paths; landing on /studio/ ends the redirect journey.
          if (to.pathname.startsWith('/auth/memberspark') || to.pathname.startsWith('/api/studio') || to.pathname === '/feedback') {
            res = await call(to.toString());
            continue;
          }
          break;
        }
        if (sub) to.searchParams.set('fake_sub', sub);
        res = await fake.fetch(new Request(to.toString()));
      }
      return { hops, res };
    }

    return { jar, call, ride };
  }

  return { db, env, ctx, fake, overrides, makeBrowser };
}

test('full browser journey: sign-in -> /api/studio/me -> official lock -> sign-out -> /auth/memberspark/signed-out (200 HTML) -> session dead', async () => {
  const { fake, makeBrowser } = await createBrowserHarness();
  fake.seedAccount({ sub: 'sub-reader-1', name: 'Alex Reader', email: 'alex@example.test', sid: 'sid-reader-1' });
  const browser = makeBrowser('sub-reader-1');

  // 1. Sign in via /auth/memberspark/sign-in and land back on /studio/
  const signIn = await browser.ride('/auth/memberspark/sign-in?returnTo=/studio/');
  assert.equal(signIn.hops.at(-1).pathname, '/studio/', 'callback should land back on /studio/');
  assert.ok(browser.jar.has('app_session'), 'browser should hold an active app_session cookie');

  // 2. /api/studio/me reports signed-in contributor (not official publisher)
  const meRes = await browser.call('/api/studio/me');
  assert.equal(meRes.status, 200);
  const me = await meRes.json();
  assert.equal(me.apiReady, true);
  assert.equal(me.user.sub, 'sub-reader-1');
  assert.equal(me.user.name, 'Alex Reader');
  assert.equal(me.user.isOfficialPublisher, false);
  assert.ok(!/sign\s*out/i.test(me.headerAccountHtml), 'header menu must never contain Sign out');
  assert.match(me.accountPageHtml, /action="\/auth\/memberspark\/sign-out"/);
  assert.doesNotMatch(me.accountPageHtml, /Official No Charge Publisher/);

  // 3. Regular contributor cannot overwrite official strip ID
  const lockRes = await browser.call('/api/studio/comics', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...sampleComic, id: '007-national-prosperity' }),
  });
  assert.equal(lockRes.status, 403);
  assert.equal((await lockRes.json()).error, 'official_comic_locked');

  // 4. Sign out via POST /auth/memberspark/sign-out -> MemberSpark logout -> /auth/memberspark/signed-out
  const signOut = await browser.ride('/auth/memberspark/sign-out', {
    method: 'POST',
    headers: { origin: ORIGIN },
  });
  assert.equal(signOut.hops[0].pathname, '/oauth2/logout');
  assert.equal(signOut.hops.at(-1).origin + signOut.hops.at(-1).pathname, `${ORIGIN}/auth/memberspark/signed-out`);
  assert.equal(signOut.res.status, 200, '/auth/memberspark/signed-out must return 200 HTML, never 404');
  assert.match(signOut.res.headers.get('content-type') || '', /text\/html/i);
  assert.equal(signOut.res.headers.get('cache-control'), 'no-store');
  const outHtml = await signOut.res.text();
  assert.match(outHtml, /<title>Signed out · Econ99<\/title>/);
  assert.match(outHtml, /Sign in again/);

  // 5. Session is genuinely gone after sign-out
  const afterMe = await (await browser.call('/api/studio/me')).json();
  assert.equal(afterMe.user, null);
});

test('browser ops standing: ops=["econ99"] and ops="all" unlock official editing & publishing; other-product ops stays locked', async () => {
  const { fake, makeBrowser } = await createBrowserHarness();
  fake.seedAccount({ sub: 'sub-ops-named', name: 'Named Ops', email: 'named@example.test', sid: 'sid-named', ops: ['econ99'] });
  fake.seedAccount({ sub: 'sub-ops-all', name: 'All Ops', email: 'all@example.test', sid: 'sid-all', ops: 'all' });
  fake.seedAccount({ sub: 'sub-ops-other', name: 'Other Ops', email: 'other@example.test', sid: 'sid-other', ops: ['grabaspot'] });

  // Named econ99 ops publisher
  const bNamed = makeBrowser('sub-ops-named');
  await bNamed.ride('/auth/memberspark/sign-in?returnTo=/studio/');
  const meNamed = await (await bNamed.call('/api/studio/me')).json();
  assert.equal(meNamed.user.isOfficialPublisher, true);
  assert.match(meNamed.accountPageHtml, /Official No Charge Publisher/);

  // First edit of a built-in official strip saves straight to status='official' (live immediately)
  const saveOfficial = await bNamed.call('/api/studio/comics', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...sampleComic, id: '007-national-prosperity' }),
  });
  assert.equal(saveOfficial.status, 201);
  const savedOfficialBody = await saveOfficial.json();
  assert.equal(savedOfficialBody.comic.status, 'official');
  assert.ok(savedOfficialBody.comic.publishedAt, 'first official save must stamp publishedAt');

  const liveList = await (await bNamed.call('/api/studio/comics?scope=official')).json();
  assert.ok(liveList.comics.some(c => c.id === '007-national-prosperity'), 'first official save must immediately appear in scope=official');

  // New non-official drafts still start as 'draft' until explicitly published
  const saveDraft = await bNamed.call('/api/studio/comics', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...sampleComic, id: 'brand-new-strip-draft' }),
  });
  assert.equal(saveDraft.status, 201);
  assert.equal((await saveDraft.json()).comic.status, 'draft');

  const pubDraft = await bNamed.call('/api/studio/comics/brand-new-strip-draft/publish', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ target: 'official' }),
  });
  assert.equal(pubDraft.status, 200);
  assert.equal((await pubDraft.json()).comic.status, 'official');

  // All-apps ops publisher
  const bAll = makeBrowser('sub-ops-all');
  await bAll.ride('/auth/memberspark/sign-in?returnTo=/studio/');
  const meAll = await (await bAll.call('/api/studio/me')).json();
  assert.equal(meAll.user.isOfficialPublisher, true);

  // Ops grant for a different product must NOT unlock econ99
  const bOther = makeBrowser('sub-ops-other');
  await bOther.ride('/auth/memberspark/sign-in?returnTo=/studio/');
  const meOther = await (await bOther.call('/api/studio/me')).json();
  assert.equal(meOther.user.isOfficialPublisher, false);
  const blocked = await bOther.call('/api/studio/comics', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...sampleComic, id: '007-national-prosperity' }),
  });
  assert.equal(blocked.status, 403);
});

test('backchannel-logout ends active browser session immediately', async () => {
  const { fake, makeBrowser } = await createBrowserHarness();
  fake.seedAccount({ sub: 'sub-bc-1', name: 'Logout Target', email: 'bc@example.test', sid: 'sid-bc-1' });
  const browser = makeBrowser('sub-bc-1');
  await browser.ride('/auth/memberspark/sign-in?returnTo=/studio/');
  assert.equal((await (await browser.call('/api/studio/me')).json()).user.sub, 'sub-bc-1');

  // Trigger centre-side logout push (simulating sign-out on another Certifiable Media app)
  const push = await fake.fetch(new Request(`${fake.issuer}/oauth2/logout?client_id=econ99&logout_hint=sid-bc-1`));
  assert.ok(push.status >= 200 && push.status < 400);
  const after = await (await browser.call('/api/studio/me')).json();
  assert.equal(after.user, null, 'backchannel-logout must invalidate the Econ99 session');
});

test('account.deleted event ends session, deletes drafts and account row, and preserves official strips', async () => {
  const { db, fake, makeBrowser } = await createBrowserHarness();
  fake.seedAccount({ sub: 'sub-del-1', name: 'Leaving Ops', email: 'del@example.test', sid: 'sid-del-1', ops: ['econ99'] });
  const browser = makeBrowser('sub-del-1');
  await browser.ride('/auth/memberspark/sign-in?returnTo=/studio/');

  // Create one private draft and one official published strip
  const draftRes = await browser.call('/api/studio/comics', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...sampleComic, id: 'private-draft-del' }),
  });
  assert.equal(draftRes.status, 201);

  const offRes = await browser.call('/api/studio/comics', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ ...sampleComic, id: '008-ahead-of-my-time' }),
  });
  assert.equal(offRes.status, 201);
  const pubRes = await browser.call('/api/studio/comics/008-ahead-of-my-time/publish', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ target: 'official' }),
  });
  assert.equal(pubRes.status, 200);

  // Mark account deleted at the centre (app-kit probes for 410 account_deleted before erasing)
  fake.accounts.get('sub-del-1').deleted = true;
  const evRes = await fake.sendEvent(`${ORIGIN}/auth/memberspark/events`, {
    clientId: 'econ99',
    kind: 'account.deleted',
    sub: 'sub-del-1',
  });
  assert.equal(evRes.status, 200);

  // Session ended, account row & private draft deleted, official strip preserved
  assert.equal((await (await browser.call('/api/studio/me')).json()).user, null);
  assert.equal(await db.prepare('SELECT id FROM studio_accounts WHERE sub = ?').bind('sub-del-1').first(), null);
  assert.equal(await db.prepare('SELECT id FROM studio_comics WHERE id = ?').bind('private-draft-del').first(), null);
  const kept = await db.prepare('SELECT id, status FROM studio_comics WHERE id = ?').bind('008-ahead-of-my-time').first();
  assert.equal(kept?.status, 'official');
});

test('every APP_ROUTES path and /auth/memberspark/signin alias is wired (no accidental JSON 404)', async () => {
  const { makeBrowser } = await createBrowserHarness();
  const browser = makeBrowser(null);

  const methodFor = {
    signOut: 'POST',
    backchannelLogout: 'POST',
    events: 'POST',
  };
  const routesToCheck = [
    ...Object.entries(APP_ROUTES).filter(([k]) => k !== 'fedcm'),
    ['signInAlias', '/auth/memberspark/signin'],
  ];

  for (const [name, routePath] of routesToCheck) {
    const method = methodFor[name] || 'GET';
    const res = await browser.call(routePath, {
      method,
      headers: method === 'POST' ? { origin: ORIGIN } : {},
    });
    assert.ok(res, `route ${name} (${routePath}) must return a Response`);
    const isJson404 = res.status === 404 && /application\/json/i.test(res.headers.get('content-type') || '');
    assert.equal(isJson404, false, `route ${name} (${method} ${routePath}) fell through to JSON 404`);
  }
});

test('wrangler.toml run_worker_first covers every auth/API route and every built HTML page prefix', () => {
  const wrangler = fs.readFileSync(path.join(repo, 'wrangler.toml'), 'utf8');
  const m = wrangler.match(/run_worker_first\s*=\s*\[([^\]]+)\]/s);
  assert.ok(m, 'wrangler.toml must declare run_worker_first');
  const patterns = [...m[1].matchAll(/"([^"]+)"/g)].map(x => x[1]);

  const matches = pathname => patterns.some(p => {
    if (p.endsWith('/*')) return pathname.startsWith(p.slice(0, -1));
    return pathname === p;
  });

  // Core Worker API & auth roads
  for (const required of ['/c/c.js', '/c/count', '/auth/memberspark/signed-out', '/api/studio/me', '/feedback', '/']) {
    assert.ok(matches(required), `run_worker_first must cover ${required}`);
  }

  // Every built HTML route in worker/etags.json
  const etags = JSON.parse(fs.readFileSync(path.join(repo, 'worker/etags.json'), 'utf8'));
  const uncovered = Object.keys(etags).filter(route => !matches(route));
  assert.deepEqual(uncovered, [], `Every built HTML route must be covered by run_worker_first; missing: ${uncovered.join(', ')}`);
});
