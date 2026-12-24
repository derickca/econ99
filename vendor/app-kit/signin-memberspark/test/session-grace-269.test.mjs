// app-kit #269: startSession ended the old session before the browser
// had the new cookie, so while a silent renewal was in flight — and
// until the browser stored the new cookie — any request the page sent
// holding the old cookie was told nobody is signed in. The old session
// now stands for a short grace when, and only when, the start is a
// silent renewal of the same account. A sign-out, a change of account,
// a fresh page sign-in and a revocation still end it at once; each is
// pinned below. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createMemberSparkKit } from "../memberspark.js";
import { fakeMemberSpark } from "../fake.js";
import { handle, currentSession, APP_ROUTES } from "../handle.js";
import { REFUSAL_CODES } from "../../signin-shared/refusals.js";
import { d1 } from "../../signin-shared/test/d1-stand-in.mjs";

const PRODUCT = "https://product.example.test";
const REDIRECT = PRODUCT + "/auth/memberspark/callback";
// Minted per run: no fixed value stands in the file.
const SEAL = crypto.randomUUID() + crypto.randomUUID();
const MIGRATIONS = new URL("../../signin-shared/migrations/", import.meta.url);

const words = Object.fromEntries(REFUSAL_CODES.map((c) => [c, { title: `Title ${c}`, body: `Body ${c}` }]));

async function freshDb() {
  const db = d1();
  for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith(".sql")).sort()) await db.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  return db;
}

const sessionsOf = async (db) => (await db.prepare("SELECT * FROM app_kit_sessions ORDER BY created_at").all()).results;

// One app on the kit, on a clock the test moves by hand. accounts:
// sub -> account id the product already knows.
async function rig({ accounts = { "person-1": "acct-1", "person-2": "acct-2" } } = {}) {
  const fake = await fakeMemberSpark();
  fake.seedClient({ clientId: "testproduct", clientSecret: "test-secret", redirectUri: REDIRECT });
  fake.seedAccount({ sub: "person-1", name: "Test Person", email: "person@example.test" });
  fake.seedAccount({ sub: "person-2", name: "Second Person", email: "second@example.test" });
  const kit = createMemberSparkKit({
    clientId: "testproduct", clientSecret: "test-secret", redirectUri: REDIRECT, issuer: fake.issuer,
    fetch: (url, opts) => fake.fetch(new Request(url, opts)),
  });
  const db = await freshDb();
  let clockMs = Date.now();
  const calls = { erase: [] };
  const hooks = {
    account: async (identity) => accounts[identity.sub] ?? null,
    firstVisit: async () => new Response("join page", { status: 200 }),
    erase: async (id) => { calls.erase.push(id); },
    pages: { refusals: words, productName: "Test Product" },
  };
  const options = { kit, db, secret: SEAL, now: () => clockMs };
  const env = {};
  const ctx = { waitUntil() {} };
  const jar = new Map();
  const keep = (res) => {
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(";");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i).trim();
      const value = pair.slice(i + 1).trim();
      if (value === "" || attrs.some((a) => /max-age=0\b/i.test(a.trim()))) jar.delete(name);
      else jar.set(name, value);
    }
    return res;
  };
  const cookie = () => [...jar].map(([n, v]) => `${n}=${v}`).join("; ");
  const send = async (path, init = {}) => keep(await handle(new Request(PRODUCT + path, { ...init, headers: { cookie: cookie(), ...(init.headers || {}) } }), env, ctx, hooks, options));
  // A whole journey: the kit's start, the fake centre's door, the callback.
  async function journey(start = "/auth/memberspark/sign-in?returnTo=/private", { sub = "person-1" } = {}) {
    const started = await send(start);
    assert.equal(started.status, 302, "the start sends the person to the centre");
    const authorize = new URL(started.headers.get("location"));
    if (sub) authorize.searchParams.set("fake_sub", sub);
    const door = await fake.fetch(new Request(authorize.toString()));
    const back = new URL(door.headers.get("location"));
    return { authorize, answer: await send(back.pathname + back.search) };
  }
  // The ask a page's request makes: who does this cookie say is here?
  const ask = (pair) => currentSession(new Request(PRODUCT + "/private", { headers: { cookie: pair } }), options, env);
  return {
    fake, kit, db, hooks, options, env, ctx, calls, jar, cookie, send, journey, ask,
    advance: (seconds) => { clockMs += seconds * 1000; },
    nowSeconds: () => Math.floor(clockMs / 1000),
  };
}

async function viaHandle(r, fn) {
  const real = globalThis.fetch;
  globalThis.fetch = (url, init) => (String(url).startsWith(PRODUCT) ? handle(new Request(url, init), r.env, r.ctx, r.hooks, r.options) : real(url, init));
  try { return await fn(); } finally { globalThis.fetch = real; }
}

// A hooks.started that holds the next session start open until the
// test lets it go: the renewal in flight, its new cookie not yet with
// the browser.
function holdNextStart(r) {
  let entered, release;
  const enteredP = new Promise((res) => (entered = res));
  const heldP = new Promise((res) => (release = res));
  let armed = true;
  r.hooks.started = async () => {
    if (!armed) return {};
    armed = false;
    entered();
    await heldP;
    return {};
  };
  return { enteredP, release: () => release() };
}

test("#269 a request with the old cookie, sent while a same-account silent renewal is in flight, is still answered as signed in", async () => {
  const r = await rig();
  await r.journey();
  const [a] = await sessionsOf(r.db);
  const oldPair = `app_session=${a.id}`;

  const hold = holdNextStart(r);
  const renewedAt = r.nowSeconds();
  const renewing = r.journey(APP_ROUTES.silent);
  try {
    await hold.enteredP;
    const mid = await r.ask(oldPair);
    assert.ok(mid, "the old cookie answers signed in while the renewal is in flight");
    assert.equal(mid.id, a.id);
  } finally {
    hold.release();
  }
  const { answer } = await renewing;
  assert.equal(answer.status, 200);

  const rows = await sessionsOf(r.db);
  assert.equal(rows.length, 2, "the old session stands beside the new one");
  const old = rows.find((s) => s.id === a.id);
  const fresh = rows.find((s) => s.id !== a.id);
  assert.ok(old.expires_at > renewedAt, "the graced session is still live");
  assert.ok(old.expires_at <= renewedAt + 60, `the grace is short: the old session ends at ${old.expires_at}, the renewal began at ${renewedAt}`);
  assert.equal(fresh.account_id, "acct-1");

  // The grace covers the answer's flight too: until it runs out, the
  // old cookie still answers; after it, only the new cookie does.
  assert.equal((await r.ask(oldPair))?.id, a.id);
  r.advance(61);
  assert.equal(await r.ask(oldPair), null);
  assert.equal((await r.ask(r.cookie()))?.id, fresh.id);
});

test("#269 the grace length sits in signin-shared/sessions.js beside the session lengths, at 30 seconds", async () => {
  const { RENEWAL_GRACE } = await import("../../signin-shared/sessions.js");
  assert.equal(RENEWAL_GRACE, 30);
});

test("#269 sign-out ends a graced session at once", async () => {
  const r = await rig();
  await r.journey();
  const [a] = await sessionsOf(r.db);
  const oldPair = `app_session=${a.id}`;
  await r.journey(APP_ROUTES.silent);
  assert.ok((await sessionsOf(r.db)).some((s) => s.id === a.id), "the old session stands in its grace");

  const res = await handle(new Request(PRODUCT + APP_ROUTES.signOut, { method: "POST", headers: { cookie: oldPair } }), r.env, r.ctx, r.hooks, r.options);
  assert.equal(res.status, 303);
  const rows = await sessionsOf(r.db);
  assert.ok(!rows.some((s) => s.id === a.id), "sign-out ended the graced session at once");
  assert.equal(rows.length, 1, "the session sign-out did not name still stands");
});

test("#269 a silent renewal for a different account ends the old session at once", async () => {
  const r = await rig();
  await r.journey();
  const [a] = await sessionsOf(r.db);
  const oldPair = `app_session=${a.id}`;

  const hold = holdNextStart(r);
  const renewing = r.journey(APP_ROUTES.silent, { sub: "person-2" });
  try {
    await hold.enteredP;
    assert.equal(await r.ask(oldPair), null, "no grace across an account change, even mid-flight");
  } finally {
    hold.release();
  }
  await renewing;
  const rows = await sessionsOf(r.db);
  assert.deepEqual(rows.map((s) => s.account_id), ["acct-2"]);
});

test("#269 a fresh page sign-in ends the old session at once, even for the same account", async () => {
  const r = await rig();
  await r.journey();
  const [a] = await sessionsOf(r.db);
  const oldPair = `app_session=${a.id}`;

  const hold = holdNextStart(r);
  const signingIn = r.journey();
  try {
    await hold.enteredP;
    assert.equal(await r.ask(oldPair), null, "no grace for a page sign-in, even mid-flight");
  } finally {
    hold.release();
  }
  await signingIn;
  const rows = await sessionsOf(r.db);
  assert.equal(rows.length, 1);
  assert.notEqual(rows[0].id, a.id);
});

test("#269 a back-channel logout ends a graced session at once", async () => {
  const r = await rig();
  await r.journey();
  const [a] = await sessionsOf(r.db);
  await r.journey(APP_ROUTES.silent);
  assert.equal((await sessionsOf(r.db)).length, 2, "the old session stands in its grace beside the new one");

  const res = await viaHandle(r, () => r.fake.sendLogout(PRODUCT + APP_ROUTES.backchannelLogout, { clientId: "testproduct", sub: "person-1" }));
  assert.equal(res.status, 200);
  assert.equal((await sessionsOf(r.db)).length, 0, "the revocation ended the graced session with all the person's others");
  assert.ok(a);
});

test("#269 a silent renewal refused by hooks.started leaves no session standing", async () => {
  const r = await rig();
  await r.journey();
  assert.equal((await sessionsOf(r.db)).length, 1);
  r.hooks.started = async () => ({ refuse: "suspended", reason: "the account is suspended" });
  const { answer } = await r.journey(APP_ROUTES.silent);
  assert.equal(answer.status, 200);
  assert.match(await answer.text(), /memberspark:sign-in-failed/);
  assert.equal((await sessionsOf(r.db)).length, 0, "a refused renewal starts nothing and the old session ends at once");
});
