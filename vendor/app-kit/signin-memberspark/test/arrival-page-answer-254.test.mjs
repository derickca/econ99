// app-kit #254 (MemberSpark #2648, recurrence 6): a held bounce could
// fire after the page's own session read had already answered signed-in
// and painted the signed-in face, replacing a page that already knew
// the person was signed in - in the Login Review rounds, the sign-out
// page's face never stood long enough to use. The kit owner's ruling:
// a held bounce stands down once the page's own session read has
// answered signed-in. The page's answer stands in the kit's own mark:
// the signed-in account control, [data-ms-account-in], the mark
// swapAccount and the return watch already read. It is a new power,
// pageSignedIn; where the power is absent or answers false, every road
// behaves exactly as before. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalCheck, arrivalHeadScript, WORD_TYPES } from "../arrival.js";

const PRODUCT = "https://product.example.test";
const BOUNCED = "memberspark:arrival-bounced";
const T0 = 1_000_000;

// The #229 powers shape, plus the page's own session read: pageIn is
// false until the test says the read has answered signed-in (the
// signed-in control stands), from the start where pageInFromStart.
function powers({ session = new Map(), credential = "never", windowMs = Infinity, pageInFromStart = false } = {}) {
  const events = [];
  let hear = null;
  let pageIn = pageInFromStart;
  const started = Date.now();
  return {
    events, session,
    origin: PRODUCT,
    async fetch(url, init) {
      if (init && init.method === "POST") return { ok: true, json: async () => ({ signedIn: true }) };
      return { ok: true, json: async () => ({ nonce: "n", configURL: "c", clientId: "i" }) };
    },
    getCredential: credential === "absent" ? null : async () => {
      events.push("fedcm");
      if (credential === "refused") return null;
      return new Promise(() => {}); // "never": the ask does not settle
    },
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
    go: () => { events.push("bounce"); },
    beforePaint: () => Date.now() - started < windowMs,
    now: () => T0,
    fresh: () => true,
    pageSignedIn: () => pageIn,
    answerPageIn: () => { pageIn = true; },
  };
}

function check(p) {
  const word = new Promise((done) => {
    const realGo = p.go;
    p.go = (address) => { realGo(address); done("went"); };
    arrivalCheck(p).check({
      returnTo: "/boards",
      onSignedIn: () => done("signed-in"),
      onSignedOut: () => done("signed-out"),
      onNoAnswer: () => done("no-answer"),
    });
  });
  // Bounded: a word that never comes reads "still-held", so a missing
  // stand-down fails as an assertion, never as a hang.
  return Promise.race([word, new Promise((r) => setTimeout(() => r("still-held"), 700))]);
}

test("the page's own session read answering signed-in while the bounce is held stands it down: no trip, no frame, the arrival told signed-in, the try spent", async () => {
  const p = powers({ credential: "never" }); // the FedCM ask never settles; the window never closes
  const word = check(p);
  await new Promise((r) => setTimeout(r, 80)); // the bounce stands held
  assert.deepEqual(p.events, ["fedcm"], "the ask started with the decision and nothing has fired");
  p.answerPageIn(); // the page's own read answers signed-in and paints the control
  assert.equal(await word, "signed-in");
  assert.deepEqual(p.events, ["fedcm"], "no bounce fired and no frame asked: the page already knew");
  assert.equal(p.session.get(BOUNCED), "0", "the try is spent without a trip, as #233's stand-down spends it");
});

test("the page's answer standing at the moment the bounce would fire stands it down instead: the ask settling without a sign-in fires nothing", async () => {
  const p = powers({ credential: "refused", pageInFromStart: true });
  assert.equal(await check(p), "signed-in");
  assert.deepEqual(p.events, ["fedcm"], "the bounce never fired though the ask settled without a sign-in");
  assert.equal(p.session.get(BOUNCED), "0");
});

test("the page's own read answering signed-out (no signed-in control) changes nothing: the bounce fires exactly as before", async () => {
  const p = powers({ credential: "refused" });
  assert.equal(await check(p), "went");
  assert.deepEqual(p.events, ["fedcm", "bounce"]);
  assert.ok(p.session.get(BOUNCED) && p.session.get(BOUNCED) !== "0", "the try is kept as the bounce has always kept it");
});

// The head script's held bounce (#231), in the #231 fake-window shape,
// grown a document that can say whether the signed-in control stands.
function headWin({ session = new Map(), controlStands = false } = {}) {
  const gone = [];
  let clock = 100;
  const w = {
    location: { origin: PRODUCT, pathname: "/boards", search: "", hash: "", assign: (a) => gone.push(a) },
    navigator: { cookieEnabled: true },
    sessionStorage: { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => { session.set(k, v); } },
    document: {
      cookie: "", referrer: "https://elsewhere.example.test/",
      querySelector: (sel) => (controlStands && sel === "[data-ms-account-in]" ? {} : null),
    },
    performance: { now: () => clock, getEntriesByType: (t) => (t === "paint" ? [] : [{ type: "navigate" }]) },
    setInterval, clearInterval, setTimeout, clearTimeout, AbortController,
    fetch: async (url, init) => {
      if (init && init.method === "POST") return { ok: true, json: async () => ({ signedIn: true }) };
      return { ok: true, json: async () => ({ nonce: "n", configURL: "c", clientId: "i" }) };
    },
    IdentityCredential: function () {},
  };
  w.navigator.credentials = { get: () => new Promise(() => {}) }; // the ask never settles
  w.self = w; w.top = w;
  return { w, gone, session, setClock: (ms) => { clock = ms; } };
}
const runHead = (w) => new Function("window", arrivalHeadScript({ unlessCookies: [] })).call(w, w);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

test("head script: the signed-in control standing when the held going would fire stands it down - no going, the try spent, the ask power cleared", async () => {
  const { w, gone, session, setClock } = headWin({ controlStands: true });
  runHead(w);
  await wait(120); // ticks inside the window: the going stands held
  assert.deepEqual(gone, []);
  setClock(2000); // the window closes: the going would fire on this tick
  await wait(160);
  assert.deepEqual(gone, [], "no bounce: the page's own read had already answered signed-in");
  assert.equal(session.get(BOUNCED), "0", "the try is spent without a trip");
  assert.equal(w.__membersparkArrivalFedcm, null, "the dead ask is cleared, as #233's stand-down clears it");
});

test("head script: no signed-in control standing when the window closes - the held going fires exactly as before", async () => {
  const { w, gone, setClock } = headWin({ controlStands: false });
  runHead(w);
  await wait(120);
  setClock(2000);
  await wait(160);
  assert.equal(gone.length, 1, "the bounce fired at the window's close, as #231 settled");
  assert.ok(gone[0].startsWith("/auth/memberspark/arrive?returnTo="), gone[0]);
});
