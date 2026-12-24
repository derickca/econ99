// app-kit #235, second shape: the journey landing. A fresh tab whose
// first document on the app is the sign-in journey's own landing - the
// start and callback hops are redirects, so the tab's sessionStorage
// stands empty, and the app's session cookie is HttpOnly, so no script
// can see it - is treated by the head script as a fresh arrival: it
// decides a bounce and starts a silent ask on a page whose arrival the
// journey already answered. The silent ask settles without a sign-in,
// the held going fires, and the bounce's own callback starts a session
// again and re-leaves the app's grant mark, so the return load asks the
// sheet a second time (the rig's tallies: the landing records a silent
// ask and two sheet asks where one sheet ask is expected; the reload
// inherits the count; a closed grant sheet is asked twice). The fix:
// the kit's callback road, where it starts a session and lands a page
// journey, also leaves a short-lived script-readable cookie -
// app_ms_landed - naming that the arrival was just answered top-level.
// The head script stands down where it stands (the try spent without a
// trip, #233's shape), and the check treats the arrival as answered:
// no bounce is decided, no road asks, and the sign-in is told, since
// the app's session already stands. The handle-side pin for the cookie
// itself stands in callback-landed-235.test.mjs. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { arrivalHeadScript, arrivalCheck, windowPowers, WORD_TYPES } from "../arrival.js";

const PRODUCT = "https://product.example.test";
const BOUNCED = "memberspark:arrival-bounced";
const LANDED = "app_ms_landed";

// The #233 fake window, with the browser's cookie jar in hand.
function win({ session = new Map(), cookie = "", credential = "token" } = {}) {
  const gone = [];
  const asks = [];
  let clock = 100;
  const w = {
    location: { origin: PRODUCT, pathname: "/about", search: "", hash: "", assign: (a) => gone.push(a) },
    navigator: { cookieEnabled: true },
    sessionStorage: { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => { session.set(k, v); } },
    document: { cookie, referrer: "https://centre.example.test/", addEventListener: () => {}, removeEventListener: () => {} },
    addEventListener: () => {}, removeEventListener: () => {},
    performance: { now: () => clock, getEntriesByType: (t) => (t === "paint" ? [] : [{ type: "navigate" }]) },
    setInterval: (fn, ms) => { const h = setInterval(fn, ms); if (h && typeof h.unref === "function") h.unref(); return h; },
    clearInterval, setTimeout, clearTimeout, AbortController,
    fetch: async (url, init) => {
      if (init && init.method === "POST") return { ok: true, json: async () => ({ signedIn: true }) };
      return { ok: true, json: async () => ({ nonce: "n", configURL: "c", clientId: "i" }) };
    },
  };
  if (credential !== "absent") {
    w.IdentityCredential = function () {};
    w.navigator.credentials = { get: (arg) => { asks.push(arg); return Promise.resolve({ token: "t" }); } };
  }
  w.self = w; w.top = w;
  return { w, gone, session, asks, setClock: (ms) => { clock = ms; } };
}
const run = (script, w) => new Function("window", script).call(w, w);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("head: on the journey's landing (the landed cookie standing, a fresh tab, the centre as referrer) the head asks nothing and goes nowhere", async () => {
  const session = new Map();
  const landing = win({ session, cookie: "other=1; " + LANDED + "=1" });
  run(arrivalHeadScript(), landing.w);
  await wait(150);
  assert.deepEqual(landing.asks, [], "no silent ask on the landing: the journey already answered the arrival");
  assert.deepEqual(landing.gone, [], "no bounce on the landing");
  assert.equal(landing.w.__membersparkArrivalFedcm, undefined, "no ask is left standing for the check");
  assert.equal(session.get(BOUNCED), "0", "the try is spent without a trip");
});

test("head: the granted reload within the cookie's minute also asks nothing - the rig's reload count stays the landing's one deliberate ask", async () => {
  const session = new Map();
  const landing = win({ session, cookie: LANDED + "=1" });
  run(arrivalHeadScript(), landing.w);
  await wait(60);
  const reload = win({ session, cookie: LANDED + "=1" });
  reload.w.performance.getEntriesByType = (t) => (t === "paint" ? [] : [{ type: "reload" }]);
  run(arrivalHeadScript(), reload.w);
  await wait(150);
  assert.deepEqual(reload.asks, [], "no silent ask on the reload");
  assert.deepEqual(reload.gone, [], "no bounce on the reload");
});

test("head: without the landed cookie the same fresh tab is a fresh arrival as before - the bounce is decided and the ask starts", async () => {
  const landing = win({ cookie: "" });
  run(arrivalHeadScript(), landing.w);
  await wait(60);
  assert.equal(landing.asks.length, 1, "the FedCM ask starts with the decision (#231)");
  assert.equal(landing.session.get(BOUNCED) !== null, true, "the try is kept at decision time");
});

// Check powers in the #229 shape, with the landed power in hand.
function powers({ session = new Map(), landed = undefined, credential = "token", frameWord = "complete" } = {}) {
  const events = [];
  let hear = null;
  const p = {
    events, session,
    origin: PRODUCT,
    async fetch(url, init) {
      if (init && init.method === "POST") return { ok: true, json: async () => ({ signedIn: true }) };
      return { ok: true, json: async () => ({ nonce: "n", configURL: "c", clientId: "i" }) };
    },
    getCredential: credential === "absent" ? null : async () => { events.push("fedcm"); return { token: "t" }; },
    frame() {
      events.push("frame");
      const type = frameWord === "complete" ? WORD_TYPES.complete : WORD_TYPES.required;
      queueMicrotask(() => hear && hear({ origin: PRODUCT, data: { type } }));
      return () => {};
    },
    addMessageListener(fn) { hear = fn; return () => { hear = null; }; },
    every(ms, fn) { const h = setInterval(fn, ms); if (h && typeof h.unref === "function") h.unref(); return () => clearInterval(h); },
    later: () => new Promise(() => {}),
    here: "/about", cookies: true,
    remember: { get: (k) => session.get(k) ?? null, set: (k, v) => { session.set(k, v); } },
    go: () => { events.push("bounce"); },
    beforePaint: () => true,
    now: () => 1_000_000,
    fresh: () => true,
  };
  if (landed !== undefined) p.landed = landed;
  return p;
}
function checkWord(p, timeoutMs = 1200) {
  return Promise.race([
    new Promise((done) => {
      arrivalCheck(p).check({
        returnTo: "/about",
        onSignedIn: () => done("signed-in"),
        onSignedOut: () => done("signed-out"),
        onNoAnswer: () => done("no-answer"),
      });
    }),
    wait(timeoutMs).then(() => "no-word"),
  ]);
}

test("check: where the landed cookie stands the arrival already stands answered - no bounce decided, no road asked, and the sign-in told, since the app's session already stands", async () => {
  const p = powers({ landed: true });
  assert.equal(await checkWord(p), "signed-in");
  assert.deepEqual(p.events, [], "no FedCM ask, no frame, no bounce on the journey's landing");
});

test("check: without the landed power the same arrival is decided as before", async () => {
  const p = powers({ landed: false, frameWord: "complete" });
  assert.equal(await checkWord(p), "signed-in");
  assert.deepEqual(p.events, ["fedcm"], "the held bounce's FedCM ask signs in and stands the bounce down (#229)");
});

test("the landed name is one name in all three places: the head script's string, windowPowers' reading of the cookie jar, and handle.js's set-cookie line", async () => {
  assert.ok(arrivalHeadScript().includes(LANDED), "the head script names the landed cookie");
  const handleSource = readFileSync(new URL("../handle.js", import.meta.url), "utf8");
  assert.ok(handleSource.includes(LANDED), "handle.js names the landed cookie");
  const base = {
    navigator: { cookieEnabled: true },
    location: { origin: PRODUCT, pathname: "/about", search: "", hash: "" },
    performance: { now: () => 0, getEntriesByType: () => [] },
    sessionStorage: { getItem: () => null, setItem: () => {} },
    fetch: async () => { throw new Error("unused"); },
    addEventListener: () => {}, removeEventListener: () => {},
    setInterval, clearInterval,
  };
  const withCookie = { ...base, document: { cookie: "x=1; " + LANDED + "=1", referrer: "", addEventListener: () => {}, removeEventListener: () => {} } };
  withCookie.self = withCookie;
  assert.equal(windowPowers(withCookie).landed, true, "windowPowers reads the landed cookie into the check's power");
  const without = { ...base, document: { cookie: "x=1", referrer: "", addEventListener: () => {}, removeEventListener: () => {} } };
  without.self = without;
  assert.equal(windowPowers(without).landed, false, "and answers false where it does not stand");
});
