// app-kit #233: in a browser whose FedCM refuses silent asks (the ask
// throws NotAllowedError), the closed-sheet scenario strands: the first
// load settles signed out and Sign in paints; the person clicks Sign in,
// the sheet throws, the fallback link starts the sign-in journey - and
// the journey's landing never paints the signed-in control. The held
// bounce (#229, #231) is the composition that breaks: the bounce mark is
// kept at decision time, but the going is deferred to the window's
// close, so a mark no longer proves a trip happened, and the going can
// fire after the person has begun their own navigation from the same
// document - replacing the journey's navigation with the bounce's - or
// never fire at all, leaving a later load to be misread as the bounce's
// own return, the frame excused on the strength of a trip that never
// happened. The fix: a held bounce stands down for good when the page
// begins its own navigation (a document click in the capture phase, or
// pagehide), and standing down spends the try without a trip - the mark
// is rewritten so no later load takes it for the bounce's answer - and
// clears the head's ask power where the ask has not signed in, so a
// check reading the window afterwards asks its own roads. Invented
// people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalHeadScript, arrivalCheck, WORD_TYPES } from "../arrival.js";

const PRODUCT = "https://product.example.test";
const NO_SESSION = "memberspark:arrival-no-session";
const BOUNCED = "memberspark:arrival-bounced";
const ARRIVE = "/auth/memberspark/arrive?returnTo=" + encodeURIComponent("/boards?a=1#x");

// A fake window for the head script, in arrival-head-bounce-231's shape,
// grown listeners the test can fire: a document click (the person's own
// act, capture phase) and pagehide (the page leaving). credential:
// "throws" (the browser's FedCM refuses every ask: credentials.get
// rejects NotAllowedError), "token", "refused", "never", or "absent".
function win({ session = new Map(), paints = [], navType = "navigate", referrer = "https://elsewhere.example.test/", credential = "absent", askDelayMs = 20 } = {}) {
  const gone = [];
  const asks = [];
  const docListeners = [];
  const winListeners = [];
  let clock = 100;
  const w = {
    location: { origin: PRODUCT, pathname: "/boards", search: "?a=1", hash: "#x", assign: (a) => gone.push(a) },
    navigator: { cookieEnabled: true },
    sessionStorage: { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => { session.set(k, v); } },
    document: {
      cookie: "", referrer,
      addEventListener: (type, fn) => docListeners.push({ type, fn }),
      removeEventListener: (type, fn) => { const i = docListeners.findIndex((l) => l.type === type && l.fn === fn); if (i >= 0) docListeners.splice(i, 1); },
    },
    addEventListener: (type, fn) => winListeners.push({ type, fn }),
    removeEventListener: (type, fn) => { const i = winListeners.findIndex((l) => l.type === type && l.fn === fn); if (i >= 0) winListeners.splice(i, 1); },
    performance: { now: () => clock, getEntriesByType: (t) => (t === "paint" ? paints : [{ type: navType }]) },
    setInterval: (fn, ms) => { const h = setInterval(fn, ms); if (h && typeof h.unref === "function") h.unref(); return h; },
    clearInterval, setTimeout, clearTimeout, AbortController,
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
        if (credential === "throws") return new Promise((_, reject) => setTimeout(() => reject(Object.assign(new Error("The user closed the dialog"), { name: "NotAllowedError" })), askDelayMs));
        return new Promise(() => {}); // "never": the ask does not settle
      },
    };
  }
  w.self = w; w.top = w;
  const fire = (list, type) => { for (const l of [...list]) if (l.type === type) l.fn({ type }); };
  return { w, gone, session, asks, setClock: (ms) => { clock = ms; }, click: () => fire(docListeners, "click"), pagehide: () => fire(winListeners, "pagehide") };
}
const run = (script, w) => new Function("window", script).call(w, w);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function until(fn, ms = 800) {
  const t0 = Date.now();
  while (!fn()) { if (Date.now() - t0 > ms) return false; await wait(10); }
  return true;
}

// Check powers in the #231 shape, sharing a session, with a frame word
// the test chooses and an onNavigate power the test can fire (#233).
function checkPowers({ session = new Map(), headFedcm = null, fresh = true, now = Date.now(), credential = "throws", frameWord = "required", windowMs = Infinity, onNavigate = undefined } = {}) {
  const events = [];
  let hear = null;
  const started = Date.now();
  const p = {
    events, session,
    origin: PRODUCT,
    async fetch(url, init) {
      if (init && init.method === "POST") return { ok: true, json: async () => ({ signedIn: true }) };
      return { ok: true, json: async () => ({ nonce: "n", configURL: "c", clientId: "i" }) };
    },
    getCredential: credential === "absent" ? null : async () => {
      events.push("fedcm");
      if (credential === "token") return { token: "t" };
      if (credential === "throws") throw Object.assign(new Error("The user closed the dialog"), { name: "NotAllowedError" });
      if (credential === "never") return new Promise(() => {});
      return null;
    },
    frame() {
      events.push("frame");
      const type = frameWord === "complete" ? WORD_TYPES.complete : WORD_TYPES.required;
      queueMicrotask(() => hear && hear({ origin: PRODUCT, data: { type } }));
      return () => {};
    },
    addMessageListener(fn) { hear = fn; return () => { hear = null; }; },
    every(ms, fn) { const h = setInterval(fn, ms); if (h && typeof h.unref === "function") h.unref(); return () => clearInterval(h); },
    later: () => new Promise(() => {}), // the ask's own settle is the word the tests wait on
    here: "/boards", cookies: true,
    remember: { get: (k) => session.get(k) ?? null, set: (k, v) => { session.set(k, v); } },
    go: () => events.push("bounce"),
    beforePaint: () => Date.now() - started < windowMs,
    now: () => now,
    fresh: () => fresh,
    headFedcm,
  };
  if (onNavigate) p.onNavigate = onNavigate;
  return p;
}
function checkWord(p, timeoutMs = 1500) {
  return Promise.race([
    new Promise((done) => {
      arrivalCheck(p).check({
        returnTo: "/boards",
        onSignedIn: () => done("signed-in"),
        onSignedOut: () => done("signed-out"),
        onNoAnswer: () => done("no-answer"),
      });
    }),
    wait(timeoutMs).then(() => "no-word"),
  ]);
}

test("the person's own click inside the window stands the head's held bounce down for good: the window closing fires nothing, the try is spent without a trip, and no dead ask is left standing for the check", async () => {
  const session = new Map();
  const first = win({ session, credential: "throws" });
  run(arrivalHeadScript(), first.w);
  assert.equal(first.gone.length, 0, "the going is held while the window stands open");
  assert.ok(first.w.__membersparkArrivalFedcm && typeof first.w.__membersparkArrivalFedcm.then === "function", "the head leaves its ask on the window");
  // The load's check defers to the head's ask: it asks nothing again and
  // tells no word on this load (the #231 shape).
  const p1 = checkPowers({ session, headFedcm: first.w.__membersparkArrivalFedcm });
  let word = null;
  arrivalCheck(p1).check({
    returnTo: "/boards",
    onSignedIn: () => { word = "signed-in"; },
    onSignedOut: () => { word = "signed-out"; },
    onNoAnswer: () => { word = "no-answer"; },
  });
  await wait(150); // the ask has thrown and settled without a sign-in
  assert.equal(word, null, "the deferral tells no word on this load");
  assert.deepEqual(p1.events, [], "the deferral asks nothing again");
  // The person clicks Sign in: their own navigation begins from this
  // document, inside the bounce window.
  first.click();
  assert.equal(first.w.__membersparkArrivalFedcm, null, "standing down clears the head's ask power: a check reading the window now asks its own roads, not a dead ask");
  assert.equal(session.get(BOUNCED), "0", "the try is spent without a trip: the mark no longer reads as the bounce's answer");
  first.setClock(1500); // the window closes
  await wait(200);
  assert.equal(first.gone.length, 0, "the bounce never fires: the person's own navigation is the only one this document makes");
});

test("the journey's landing after a stood-down bounce: the head asks nothing, and the check settles signed in by the frame road, the road that carries a standing session", async () => {
  const session = new Map();
  const first = win({ session, credential: "throws" });
  run(arrivalHeadScript(), first.w);
  await wait(60);
  first.click(); // the journey begins; it signs the person in at the centre
  first.setClock(1500);
  await wait(120);
  assert.equal(first.gone.length, 0, "the bounce did not replace the journey");
  // The landing load: a fresh window on the same tab. The head script
  // runs and does nothing - no bounce is due on the journey's own return.
  const back = win({ session, credential: "throws", referrer: PRODUCT + "/boards" });
  run(arrivalHeadScript(), back.w);
  await wait(80);
  assert.equal(back.gone.length, 0, "the head does not bounce the journey's landing");
  assert.equal(back.asks.length, 0, "the head asks nothing on the landing");
  // The landing's check: FedCM still refuses, but a session now stands
  // at the centre, and the frame road carries it.
  const mark = Number(session.get(BOUNCED)) || Date.now();
  const p = checkPowers({ session, headFedcm: null, fresh: false, now: mark + 3000, frameWord: "complete" });
  assert.equal(await checkWord(p), "signed-in");
  assert.ok(p.events.includes("frame"), "the frame road carried the standing session: " + p.events.join(","));
  assert.ok(!p.events.includes("bounce"), "no bounce on the landing");
});

test("the check's own held bounce stands down when the page begins its own navigation, and the arrival is settled by the roads instead", async () => {
  const session = new Map();
  let navigate = null;
  const p = checkPowers({
    session, credential: "never", frameWord: "complete",
    onNavigate: (fn) => { navigate = fn; return () => {}; },
  });
  const word = checkWord(p);
  await wait(80); // the ask has started; the going is held for the window
  assert.deepEqual(p.events, ["fedcm"], "the FedCM ask started with the bounce decision; nothing else yet");
  assert.ok(typeof navigate === "function", "the check hears the page's own navigation");
  navigate(); // the person clicks: their own navigation begins
  assert.equal(await word, "signed-in");
  assert.ok(p.events.includes("frame"), "the frame road settled the arrival: " + p.events.join(","));
  assert.ok(!p.events.includes("bounce"), "the held bounce never fired");
  assert.equal(session.get(BOUNCED), "0", "the try is spent without a trip");
});

test("pagehide stands the head's held bounce down too: a page leaving under its own power is not bounced on its way out", async () => {
  const session = new Map();
  const first = win({ session, credential: "throws" });
  run(arrivalHeadScript(), first.w);
  await wait(60);
  first.pagehide();
  first.setClock(1500);
  await wait(200);
  assert.equal(first.gone.length, 0, "no bounce fires after the page has begun to leave");
  assert.equal(session.get(BOUNCED), "0", "the try is spent without a trip");
});
