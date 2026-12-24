// app-kit #231: #229 held the CHECK's bounce for the FedCM ask, but the
// head script (arrivalHeadScript, #167) still decided and went in one
// synchronous act, and the shop's pages are all head-wired - so a person
// the browser's FedCM store knows still paid the bounce on a fresh tab,
// and the certifiablemedia rig's zero-trip FedCM check still failed. The
// kit owner's ruling: the head script gains the same held bounce. Where
// a bounce is due and the browser has FedCM, the head starts the FedCM
// ask with its decision and defers the going to the bounce window's
// close, standing down for good if a sign-in lands inside the window; a
// refused ask that takes seconds never pushes the going past the
// window. Where the browser has no FedCM the going stays synchronous,
// exactly as today - there is no ask to hold for. The head leaves its
// ask on the window, and the page's check defers to it (the headFedcm
// power): no second FedCM ask and no frame for that arrival. One count
// per centre authorize ask: a bounce hop or a frame start. Invented
// people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalHeadScript, arrivalCheck, watchReturn, WORD_TYPES } from "../arrival.js";

const PRODUCT = "https://product.example.test";
const NO_SESSION = "memberspark:arrival-no-session";
const BOUNCED = "memberspark:arrival-bounced";
const ARRIVE = "/auth/memberspark/arrive?returnTo=" + encodeURIComponent("/boards?a=1#x");

// A fake window for the head script, in arrival-head-167's shape, grown
// a FedCM road and a clock the test turns by hand: performance.now() is
// the clock, so the bounce window (the head's own gate: no
// first-contentful-paint and now under 1000) opens and closes as the
// test says. credential: "token" (the browser's FedCM store holds the
// person's token; the ask signs in after a short delay), "refused" (the
// ask settles with no credential), "never" (the ask never settles), or
// "absent" (no FedCM in this browser: no IdentityCredential and no
// credentials.get).
function win({ session = new Map(), paints = [], navType = "navigate", referrer = "https://elsewhere.example.test/", credential = "absent", askDelayMs = 30 } = {}) {
  const gone = [];
  const asks = [];
  let clock = 100;
  const w = {
    location: { origin: PRODUCT, pathname: "/boards", search: "?a=1", hash: "#x", assign: (a) => gone.push(a) },
    navigator: { cookieEnabled: true },
    sessionStorage: { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => { session.set(k, v); } },
    document: { cookie: "", referrer },
    performance: { now: () => clock, getEntriesByType: (t) => (t === "paint" ? paints : [{ type: navType }]) },
    setInterval, clearInterval, setTimeout, clearTimeout, AbortController,
    fetch: async (url, init) => {
      if (init && init.method === "POST") return { ok: true, json: async () => ({ signedIn: true }) };
      return { ok: true, json: async () => ({ nonce: "n", configURL: "c", clientId: "i" }) };
    },
  };
  if (credential !== "absent") {
    w.IdentityCredential = function () {};
    w.navigator.credentials = {
      get: (arg) => {
        asks.push(arg);
        if (credential === "token") return new Promise((r) => setTimeout(() => r({ token: "t" }), askDelayMs));
        if (credential === "refused") return new Promise((r) => setTimeout(() => r(null), askDelayMs));
        return new Promise(() => {}); // "never": the ask does not settle
      },
    };
  }
  w.self = w; w.top = w;
  return { w, gone, session, asks, setClock: (ms) => { clock = ms; } };
}
const run = (script, w) => new Function("window", script).call(w, w);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 800) {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) return false; await wait(10); }
  return true;
}

// Check powers in the #227/#229 shape, sharing a session with the head
// script's window, plus the headFedcm power the head's ask rides on.
function checkPowers({ session = new Map(), headFedcm = null, fresh = true, now = Date.now(), credential = "absent" } = {}) {
  const events = [];
  let hear = null;
  return {
    events, session,
    origin: PRODUCT,
    async fetch(url, init) {
      if (init && init.method === "POST") return { ok: true, json: async () => ({ signedIn: true }) };
      return { ok: true, json: async () => ({ nonce: "n", configURL: "c", clientId: "i" }) };
    },
    getCredential: credential === "absent" ? null : async () => { events.push("fedcm"); return credential === "token" ? { token: "t" } : null; },
    frame() {
      events.push("frame");
      queueMicrotask(() => hear && hear({ origin: PRODUCT, data: { type: WORD_TYPES.required } }));
      return () => {};
    },
    addMessageListener(fn) { hear = fn; return () => { hear = null; }; },
    every(ms, fn) { const h = setInterval(fn, ms); if (h && typeof h.unref === "function") h.unref(); return () => clearInterval(h); },
    later: () => new Promise(() => {}),
    here: "/boards", cookies: true,
    remember: { get: (k) => session.get(k) ?? null, set: (k, v) => { session.set(k, v); } },
    go: () => events.push("bounce"),
    beforePaint: () => false,
    now: () => now,
    fresh: () => fresh,
    headFedcm,
  };
}
function checkWord(p) {
  return new Promise((done) => {
    arrivalCheck(p).check({
      returnTo: "/boards",
      onSignedIn: () => done("signed-in"),
      onSignedOut: () => done("signed-out"),
      onNoAnswer: () => done("no-answer"),
    });
  });
}

test("a FedCM sign-in inside the window stands the head's bounce down for good, and the check defers to the head's ask: no trip, no frame, no second ask", async () => {
  const { w, gone, session, asks, setClock } = win({ credential: "token" });
  run(arrivalHeadScript(), w);
  assert.equal(gone.length, 0, "the going is held while the window stands open");
  assert.ok(w.__membersparkArrivalFedcm && typeof w.__membersparkArrivalFedcm.then === "function", "the head leaves its ask on the window for the page's check");
  await wait(120); // the ask settles: a sign-in, inside the window
  assert.equal(asks.length, 1, "FedCM was asked once, by the head");
  setClock(1500); // the window closes
  await wait(150);
  assert.equal(gone.length, 0, "a sign-in inside the window stands the bounce down for good: the window closing fires nothing");
  const p = checkPowers({ session, headFedcm: w.__membersparkArrivalFedcm, credential: "token" });
  assert.equal(await checkWord(p), "signed-in");
  assert.deepEqual(p.events, [], "the check asked nothing again: no FedCM ask of its own, no frame, no bounce");
  assert.equal(asks.length, 1, "one FedCM ask for the whole arrival");
});

test("FedCM settling without a sign-in: the going waits for the window's close, then fires once, and firing withdraws the ask", async () => {
  const { w, gone, asks, setClock } = win({ credential: "refused" });
  run(arrivalHeadScript(), w);
  await wait(120); // the ask has settled (30 ms) with no sign-in
  assert.equal(asks.length, 1, "the ask started with the bounce decision");
  assert.equal(gone.length, 0, "the going is deferred to the window's close, not the ask's settle");
  setClock(1500);
  assert.ok(await until(() => gone.length === 1), "the bounce fires at the window's close");
  assert.deepEqual(gone, [ARRIVE]);
  assert.equal(asks[0].signal.aborted, true, "firing the bounce withdraws the ask");
});

test("a FedCM ask still unsettled when the window closes does not delay the going past its window", async () => {
  const { w, gone, setClock } = win({ credential: "never" });
  run(arrivalHeadScript(), w);
  await wait(120);
  assert.equal(gone.length, 0, "the going is held while the window stands open");
  setClock(1500);
  assert.ok(await until(() => gone.length === 1, 600), "the bounce fires at the window's close though the ask never settles");
  assert.deepEqual(gone, [ARRIVE]);
});

test("the whole arrival still makes one trip: the head bounces, and the return load's check excuses the frame and asks FedCM (#225, #227)", async () => {
  const session = new Map();
  const first = win({ session, credential: "refused" });
  run(arrivalHeadScript(), first.w);
  await wait(80);
  first.setClock(1500);
  assert.ok(await until(() => first.gone.length === 1), "the first load bounces, once");
  // The bounce's own return load: the head script runs again and does
  // nothing - the mark is spent and this load is the bounce's own return.
  const back = win({ session, credential: "refused", referrer: PRODUCT + "/boards" });
  run(arrivalHeadScript(), back.w);
  await wait(80);
  assert.equal(back.gone.length, 0, "the head does not bounce its own return");
  assert.equal(back.asks.length, 0, "the head asks nothing on the return load: no bounce is due there");
  const mark = Number(session.get(BOUNCED));
  const p = checkPowers({ session, now: mark + 3000, fresh: false, credential: "refused" });
  assert.equal(await checkWord(p), "signed-out");
  assert.deepEqual(p.events, ["fedcm"], "the return load asks FedCM and excuses the frame, as #227 settled");
  assert.equal(session.get(NO_SESSION) ?? null, null, "no 'no session' is kept on the return load's FedCM settle: the unproven shape, under #247's ruling");
  assert.equal(first.gone.length, 1, "one prompt=none trip for the whole arrival");
});

test("with no FedCM in the browser the head's going is synchronous, exactly as today", () => {
  const { w, gone } = win({ credential: "absent" });
  run(arrivalHeadScript(), w);
  assert.deepEqual(gone, [ARRIVE], "no ask to hold for: the bounce fires at once");
  const h2 = win({ credential: "absent" });
  h2.w.navigator.credentials = { get: async () => null }; // a credentials road but no FedCM on it
  run(arrivalHeadScript(), h2.w);
  assert.deepEqual(h2.gone, [ARRIVE], "FedCM absent is FedCM absent, credentials road or not");
});

test("a check handed the head's ask defers to it: a sign-in is the arrival's answer, with no road asked again", async () => {
  const session = new Map([[BOUNCED, String(Date.now())]]);
  const p = checkPowers({ session, headFedcm: Promise.resolve(true), credential: "token" });
  assert.equal(await checkWord(p), "signed-in");
  assert.deepEqual(p.events, [], "no FedCM ask of its own, no frame, no bounce");
});

test("a check handed the head's ask settling without a sign-in leaves the word to the bounce's return load", async () => {
  const session = new Map([[BOUNCED, String(Date.now())]]);
  const p = checkPowers({ session, headFedcm: new Promise((r) => setTimeout(() => r(false), 20)), credential: "token" });
  let word = null;
  arrivalCheck(p).check({
    returnTo: "/boards",
    onSignedIn: () => { word = "signed-in"; },
    onSignedOut: () => { word = "signed-out"; },
    onNoAnswer: () => { word = "no-answer"; },
  });
  await wait(120);
  assert.equal(word, null, "no word on this load: the page hears it on the way back, as with the check's own bounce");
  assert.deepEqual(p.events, [], "no road asked again on this load");
});

test("the return watch asks the roads afresh: the head's ask belongs to the load's own check alone", async () => {
  const log = [];
  let hear = null; let onReturn = null; let onLeave = null;
  const p = {
    origin: PRODUCT, here: "/boards", cookies: true,
    remember: { get: () => null, set() {} },
    now: () => 0,
    async fetch() { return { ok: false }; },
    getCredential: null,
    headFedcm: Promise.resolve(true), // a settled head ask stands in the tab's powers
    frame() { log.push("frame"); queueMicrotask(() => hear && hear({ origin: PRODUCT, data: { type: WORD_TYPES.required } })); return () => {}; },
    addMessageListener(fn) { hear = fn; return () => { hear = null; }; },
    every() { return () => {}; },
    go() {},
    beforePaint: () => false,
    onReturn: (fn) => { onReturn = fn; return () => {}; },
    onLeave: (fn) => { onLeave = fn; return () => {}; },
  };
  let signedOuts = 0;
  watchReturn(p, { signedOut: () => true, onSignedIn: () => assert.fail("a return must not settle on the load's head ask"), onSignedOutAgain: () => signedOuts++ });
  onLeave(); onReturn();
  await wait(40);
  assert.deepEqual(log, ["frame"], "the return ask runs the frame road, not the head's settled ask");
  assert.equal(signedOuts, 1);
});
