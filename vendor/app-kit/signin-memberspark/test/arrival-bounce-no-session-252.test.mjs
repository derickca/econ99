// app-kit #252 (follow-up to #250, EV-SIGN-9): the first-visit bounce's
// return load skips the frame by design (#247), so a signed-out visitor
// who views one page left no 'no session' memo and their next new tab
// bounced again before paint. The server now leaves a one-minute,
// script-readable cookie (app_ms_nosession) on the bounce's return only
// where MemberSpark answered login_required (a true 'no session'); an
// error or refused return leaves none. The page check, seeing the
// cookie, keeps the 24 h memo (#250's format) and spends the cookie.
// Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createMemberSparkKit } from "../memberspark.js";
import { fakeMemberSpark } from "../fake.js";
import { handle, APP_ROUTES } from "../handle.js";
import { arrivalCheck, windowPowers, arrivalHeadScript } from "../arrival.js";
import { d1 } from "../../signin-shared/test/d1-stand-in.mjs";

const PRODUCT = "https://product.example.test";
const REDIRECT = PRODUCT + "/auth/memberspark/callback";
const SEAL = crypto.randomUUID() + crypto.randomUUID();
const MIGRATIONS = new URL("../../signin-shared/migrations/", import.meta.url);
const COOKIE = "app_ms_nosession";
const N = "memberspark:arrival-no-session";

async function rig() {
  const fake = await fakeMemberSpark();
  fake.seedClient({ clientId: "testproduct", clientSecret: "test-secret", redirectUri: REDIRECT });
  const kit = createMemberSparkKit({
    clientId: "testproduct", clientSecret: "test-secret", redirectUri: REDIRECT, issuer: fake.issuer,
    fetch: (url, opts) => fake.fetch(new Request(url, opts)),
  });
  const db = d1();
  for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith(".sql")).sort()) await db.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  const options = { kit, db, secret: SEAL };
  const jar = new Map();
  const send = async (path) => {
    const cookie = [...jar].map(([n, v]) => n + "=" + v).join("; ");
    const res = await handle(new Request(PRODUCT + path, { headers: { cookie } }), {}, { waitUntil() {} }, {}, options);
    for (const line of res.headers.getSetCookie()) {
      const [pair, ...attrs] = line.split(";");
      const i = pair.indexOf("=");
      if (pair.slice(i + 1).trim() === "" || attrs.some((a) => /max-age=0/i.test(a.trim()))) jar.delete(pair.slice(0, i).trim());
      else jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    return res;
  };
  return { fake, kit, send };
}

test("a true 'no session' answer on the bounce's return leaves the one-minute readable cookie", async () => {
  const { fake, send } = await rig();
  fake.seedSilent({ signedIn: false, storageAccess: "granted" });
  const start = await send(APP_ROUTES.arrive + "?returnTo=/albums");
  const authorize = new URL(start.headers.get("location"));
  const answer = await fake.fetch(new Request(authorize.toString()));
  const back = new URL(answer.headers.get("location"));
  assert.equal(back.searchParams.get("error"), "login_required");
  const res = await send(back.pathname + back.search);
  assert.equal(new URL(res.headers.get("location"), PRODUCT).pathname, "/albums");
  const line = res.headers.getSetCookie().find((l) => l.startsWith(COOKIE + "="));
  assert.ok(line, "the cookie is set");
  assert.match(line, /Max-Age=60\b/);
  assert.doesNotMatch(line, /HttpOnly/i, "the page script must read it");
});

test("an error or refused return writes nothing", async () => {
  for (const error of ["server_error", "access_denied", "temporarily_unavailable"]) {
    const { kit, send } = await rig();
    const start = await send(APP_ROUTES.arrive + "?returnTo=/albums");
    const state = new URL(start.headers.get("location")).searchParams.get("state");
    const res = await send(`/auth/memberspark/callback?error=${error}&state=${state}&iss=${encodeURIComponent(kit.issuer)}`);
    assert.ok(res.status >= 300 && res.status < 400, error);
    assert.ok(!res.headers.getSetCookie().some((l) => l.startsWith(COOKIE + "=")), error);
  }
});

test("only login_required is a true 'no session': interaction_required and its kin, or a withheld word, leave no cookie", async () => {
  for (const extra of ["error=interaction_required", "error=consent_required", "error=account_selection_required", "error=login_required&ms_storage_access=withheld"]) {
    const { kit, send } = await rig();
    const start = await send(APP_ROUTES.arrive + "?returnTo=/albums");
    const state = new URL(start.headers.get("location")).searchParams.get("state");
    const res = await send(`/auth/memberspark/callback?${extra}&state=${state}&iss=${encodeURIComponent(kit.issuer)}`);
    assert.ok(res.status >= 300 && res.status < 400, extra);
    assert.ok(!res.headers.getSetCookie().some((l) => l.startsWith(COOKIE + "=")), extra);
  }
});

function pagePowers(over = {}) {
  const kept = new Map();
  const acked = [];
  return {
    kept, acked,
    origin: PRODUCT,
    async fetch() { return { ok: true, json: async () => ({}) }; },
    getCredential: null,
    frame() { return () => {}; },
    addMessageListener() { return () => {}; },
    every() { return () => {}; },
    later: () => new Promise(() => {}),
    here: "/albums", cookies: true,
    remember: { get: (k) => kept.get(k) ?? null, set: (k, v) => { kept.set(k, v); }, remove: (k) => { kept.delete(k); } },
    ...over,
  };
}

test("the check keeps the 24 h memo where the bounce's true 'no session' cookie stands, and spends the cookie", () => {
  const p = pagePowers({ bounceNoSession: true, ackBounceNoSession() { p.acked.push(1); } });
  arrivalCheck(p).check({ returnTo: "/albums" });
  assert.ok(p.kept.get(N), "the memo is kept");
  assert.deepEqual(p.acked, [1]);
});

test("no cookie, no memo", () => {
  const p = pagePowers({ bounceNoSession: false });
  arrivalCheck(p).check({ returnTo: "/albums" });
  assert.equal(p.kept.has(N), false);
});

test("one page view, then a new tab within 24 h: the window's powers read the cookie, the memo reaches localStorage, the head does not bounce", () => {
  const local = new Map(), session = new Map();
  const store = (m) => ({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } });
  const gone = [];
  const doc = { cookie: COOKIE + "=1", referrer: "https://centre.example.test/" };
  const win = {
    location: { origin: PRODUCT, pathname: "/albums", search: "", hash: "", assign: (a) => gone.push(a) },
    navigator: { cookieEnabled: true },
    sessionStorage: store(session), localStorage: store(local), document: doc,
    addEventListener() {}, removeEventListener() {}, setInterval() {}, clearInterval() {}, fetch() {},
  };
  const p = windowPowers(win);
  assert.equal(p.bounceNoSession, true);
  arrivalCheck(p).check({ returnTo: "/albums" });
  assert.ok(local.get(N), "kept per browser");
  assert.match(doc.cookie, new RegExp(COOKIE + "=;|" + COOKIE + "=$|max-age=0|expires", "i"), "the cookie is expired");
  // a new tab: fresh sessionStorage, same localStorage
  const tab = {
    location: { origin: PRODUCT, pathname: "/albums", search: "", hash: "", assign: (a) => gone.push(a) },
    navigator: { cookieEnabled: true }, sessionStorage: store(new Map()), localStorage: store(local),
    document: { cookie: "", referrer: "https://elsewhere.example.test/" },
    performance: { now: () => 50, getEntriesByType: (t) => (t === "paint" ? [] : [{ type: "navigate" }]) },
  };
  tab.self = tab; tab.top = tab;
  new Function("window", arrivalHeadScript()).call(tab, tab);
  assert.equal(gone.length, 0, "no bounce");
});

test("the head script stays under its 4000-character cap", () => {
  assert.ok(arrivalHeadScript({ unlessCookies: ["app_sess"] }).length < 4000);
});
