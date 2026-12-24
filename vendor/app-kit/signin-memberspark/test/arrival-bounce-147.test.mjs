// app-kit #147 (MemberSpark #1912, #1913 option A): Chromium refuses a
// silent FedCM ask unless the browser itself holds a FedCM sign-in for the
// app, and the cross-site hidden frame never carries the centre's Lax
// session. So where the silent ask is refused and no app session stands,
// the arrival check goes top-level once per browser session (a
// sessionStorage guard) to the app's arrive road: the centre's authorize
// with prompt=none, back to the same page. The Lax cookie rides a
// top-level hop. Signed in there, the page comes back signed in with no
// click; login_required (or any refusal) comes back to the page unchanged,
// never MemberSpark's screen and never a problem page. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createMemberSparkKit, SILENT_REQUIRED_TYPE } from "../memberspark.js";
import { fakeMemberSpark } from "../fake.js";
import { handle, APP_ROUTES } from "../handle.js";
import { arrivalCheck, windowPowers } from "../arrival.js";
import { d1 } from "../../signin-shared/test/d1-stand-in.mjs";

const PRODUCT = "https://product.example.test";
const REDIRECT = PRODUCT + "/auth/memberspark/callback";
const SEAL = crypto.randomUUID() + crypto.randomUUID();
const MIGRATIONS = new URL("../../signin-shared/migrations/", import.meta.url);

async function rig({ roads, hooks: extra = {} } = {}) {
  const fake = await fakeMemberSpark();
  fake.seedClient({ clientId: "testproduct", clientSecret: "test-secret", redirectUri: REDIRECT });
  fake.seedAccount({ sub: "person-1", name: "Test Person", email: "person@example.test" });
  fake.seedAccount({ sub: "person-2", name: "New Person", email: "new@example.test" });
  const kit = createMemberSparkKit({
    clientId: "testproduct", clientSecret: "test-secret", redirectUri: REDIRECT, issuer: fake.issuer,
    fetch: (url, opts) => fake.fetch(new Request(url, opts)),
  });
  const db = d1();
  for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith(".sql")).sort()) await db.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  const toldOf = [];
  const hooks = { account: async (identity) => (identity.sub === "person-1" ? "acct-1" : null), refused: async (r) => { toldOf.push(r); }, ...extra };
  const options = { kit, db, secret: SEAL, ...(roads ? { roads } : {}) };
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
  const send = async (path) => {
    const res = await handle(new Request(PRODUCT + path, { headers: { cookie: cookie() } }), {}, { waitUntil() {} }, hooks, options);
    return res && keep(res);
  };
  async function ride(path, { sub = "person-1" } = {}) {
    const hops = [];
    let res = await send(path);
    for (let i = 0; i < 10 && res && res.status >= 300 && res.status < 400; i++) {
      const to = new URL(res.headers.get("location"), PRODUCT);
      hops.push(to);
      if (to.origin === PRODUCT) { res = await send(to.pathname + to.search); continue; }
      if (sub) to.searchParams.set("fake_sub", sub);
      res = await fake.fetch(new Request(to.toString()));
    }
    return { hops, res };
  }
  return { fake, kit, send, ride, jar, toldOf };
}

const authorizes = (hops) => hops.filter((u) => u.pathname === "/oauth2/authorize");

test("the arrive road is the kit's own address, and it asks the centre with prompt=none, keeping the page", async () => {
  assert.equal(APP_ROUTES.arrive, "/auth/memberspark/arrive");
  const { send } = await rig();
  const res = await send(APP_ROUTES.arrive + "?returnTo=" + encodeURIComponent("/albums/7?week=2"));
  assert.equal(res.status, 302);
  const loc = new URL(res.headers.get("location"));
  assert.equal(loc.pathname, "/oauth2/authorize");
  assert.equal(loc.searchParams.get("prompt"), "none");
  assert.equal(loc.searchParams.get("max_age"), null);
});

test("signed in at MemberSpark, the bounce comes back signed in at the same page, on one authorize", async () => {
  const { ride, jar } = await rig();
  const { hops, res } = await ride(APP_ROUTES.arrive + "?returnTo=" + encodeURIComponent("/albums/7?week=2"));
  assert.equal(authorizes(hops).length, 1);
  const last = hops.at(-1);
  assert.equal(last.origin + last.pathname + last.search, PRODUCT + "/albums/7?week=2");
  assert.equal(res, null, "the ride ends at the product's own page");
  assert.ok(jar.has("app_session"), "signed in");
});

test("login_required comes back to the same page signed out: never MemberSpark's screen, never a problem page", async () => {
  const { fake, ride, jar, toldOf } = await rig();
  fake.seedSilent({ signedIn: false, storageAccess: "granted" });
  const { hops, res } = await ride(APP_ROUTES.arrive + "?returnTo=/albums");
  assert.equal(authorizes(hops).length, 1, "one prompt=none ask, and no second, interactive one: " + hops.map(String).join(" "));
  const last = hops.at(-1);
  assert.equal(last.origin + last.pathname, PRODUCT + "/albums");
  assert.equal(res, null);
  assert.ok(!jar.has("app_session"));
  assert.ok(![...jar.keys()].some((n) => n.startsWith("__Host-ms_state_")), "the flow is cleared");
  assert.deepEqual(toldOf, [], "a signed-out answer is not a refusal");
});

test("any other refusal from the centre also comes back to the page, told, never a problem page", async () => {
  const { kit, send, toldOf } = await rig();
  const start = await send(APP_ROUTES.arrive + "?returnTo=/albums");
  const state = new URL(start.headers.get("location")).searchParams.get("state");
  const res = await send(`/auth/memberspark/callback?error=server_error&state=${state}&iss=${encodeURIComponent(kit.issuer)}`);
  assert.ok(res.status >= 300 && res.status < 400, "a redirect, not a page: " + res.status);
  assert.equal(new URL(res.headers.get("location"), PRODUCT).pathname, "/albums");
  assert.equal(toldOf.length, 1);
  assert.match(toldOf[0].reason, /server_error/);
});

test("a person the app does not know, with no first-visit hook, comes back to the page signed out, never refused on a screen", async () => {
  const { ride, jar } = await rig();
  const { hops, res } = await ride(APP_ROUTES.arrive + "?returnTo=/albums", { sub: "person-2" });
  const last = hops.at(-1);
  assert.equal(last.origin + last.pathname, PRODUCT + "/albums");
  assert.equal(res, null);
  assert.ok(!jar.has("app_session"));
});

test("a person the app does not know meets its first visit, as a click on Sign in would (option A's first visit)", async () => {
  const { ride } = await rig({ hooks: { firstVisit: async () => new Response("welcome", { status: 200 }) } });
  const { res } = await ride(APP_ROUTES.arrive + "?returnTo=/albums", { sub: "person-2" });
  assert.equal(res.status, 200);
  assert.equal(await res.text(), "welcome");
});

test("an unsafe returnTo comes back to the home page", async () => {
  const { fake, ride } = await rig();
  fake.seedSilent({ signedIn: false, storageAccess: "granted" });
  const { hops } = await ride(APP_ROUTES.arrive + "?returnTo=" + encodeURIComponent("//evil.example/x"));
  assert.equal(hops.at(-1).toString(), PRODUCT + "/");
});

test("the arrive road switches off like any other", async () => {
  const { send } = await rig({ roads: { arrive: false } });
  assert.equal(await send(APP_ROUTES.arrive + "?returnTo=/albums"), null);
});

// The page side: powers as arrival-91 hands them, plus the bounce's.
function powers({ fedcm = "refused", session = new Map(), here = "/albums?week=2", go = true, cookies = true } = {}) {
  const log = [];
  let hear = null;
  return {
    log, session,
    origin: PRODUCT,
    async fetch(url, init = {}) {
      const method = init.method || "GET";
      log.push(`${method} ${url}`);
      if (method === "GET") return Response.json({ nonce: "n-1", configURL: "https://centre.test/fedcm/config.json", clientId: "testproduct" });
      return Response.json({ signedIn: true });
    },
    getCredential: fedcm === "absent" ? null : async () => {
      if (fedcm === "refused") throw new Error("NetworkError");
      return { token: "t-1" };
    },
    frame(address) {
      log.push("frame " + address);
      queueMicrotask(() => hear && hear({ origin: PRODUCT, data: { type: SILENT_REQUIRED_TYPE } }));
      return () => {};
    },
    addMessageListener(fn) { hear = fn; return () => { hear = null; }; },
    every() { return () => {}; },
    ...(go ? {
      here,
      cookies,
      remember: session === null ? { get() { throw new Error("SecurityError"); }, set() { throw new Error("SecurityError"); } }
        : { get: (k) => session.get(k) ?? null, set: (k, v) => { session.set(k, v); } },
      go: (address) => log.push("go " + address),
      beforePaint: () => true,
    } : {}),
  };
}

// The check, answered by its first word or its bounce.
function check(p) {
  return new Promise((done) => {
    const words = {
      onSignedIn: (back) => done(["signed-in", back]),
      onSignedOut: () => done(["signed-out"]),
      onNoAnswer: () => done(["no-answer"]),
    };
    const realGo = p.go;
    if (realGo) p.go = (address) => { realGo(address); done(["went", address]); };
    arrivalCheck(p).check({ returnTo: "/albums", ...words });
  });
}

test("the silent ask refused and never tried this session: the page goes top-level to the arrive road, once, and frames nothing", async () => {
  for (const fedcm of ["refused", "absent"]) {
    const p = powers({ fedcm });
    const answer = await check(p);
    assert.deepEqual(answer, ["went", APP_ROUTES.arrive + "?returnTo=" + encodeURIComponent("/albums?week=2")], fedcm);
    assert.ok(!p.log.some((l) => l.startsWith("frame")), p.log.join("\n"));
    assert.ok(p.session.size === 1, "the try is kept before the page leaves");
  }
});

test("tried already this session: no second bounce, and the frame answers as before", async () => {
  const session = new Map();
  await check(powers({ session }));
  const p = powers({ session });
  assert.deepEqual(await check(p), ["signed-out"]);
  assert.ok(!p.log.some((l) => l.startsWith("go ")), p.log.join("\n"));
  assert.ok(p.log.some((l) => l.startsWith("frame")));
});

test("FedCM signing the person in needs no bounce (the page has painted, so none is allowed; #160)", async () => {
  const p = powers({ fedcm: "token" });
  p.beforePaint = () => false;
  assert.deepEqual(await check(p), ["signed-in", "/albums"]);
  assert.ok(!p.log.some((l) => l.startsWith("go ")));
});

test("no bounce where it could loop: sessionStorage unusable, or cookies off", async () => {
  for (const shape of [{ session: null }, { cookies: false }]) {
    const p = powers(shape);
    assert.deepEqual(await check(p), ["signed-out"], JSON.stringify(shape));
    assert.ok(!p.log.some((l) => l.startsWith("go ")), JSON.stringify(shape));
  }
});

test("an unsafe page address bounces back to the home page", async () => {
  const p = powers({ here: "//evil.example/x" });
  assert.deepEqual(await check(p), ["went", APP_ROUTES.arrive + "?returnTo=%2F"]);
});

test("the page's window hands the bounce its powers: the page's own address, sessionStorage, cookies and a top-level go", () => {
  const went = [];
  const stored = new Map();
  const win = {
    location: { origin: PRODUCT, pathname: "/albums", search: "?week=2", hash: "#top", assign: (a) => went.push(a) },
    navigator: { cookieEnabled: true },
    sessionStorage: { getItem: (k) => stored.get(k) ?? null, setItem: (k, v) => stored.set(k, v) },
    document: {}, addEventListener() {}, removeEventListener() {}, setInterval() {}, clearInterval() {},
    fetch() {},
  };
  const p = windowPowers(win);
  assert.equal(p.here, "/albums?week=2#top");
  assert.equal(p.cookies, true);
  p.remember.set("k", "v");
  assert.equal(p.remember.get("k"), "v");
  p.go("/auth/memberspark/arrive?returnTo=%2F");
  assert.deepEqual(went, ["/auth/memberspark/arrive?returnTo=%2F"]);
});
