// app-kit #235, first shape: the #265 check at the new pin. The head's
// held going fires at the window's close while the silent ask's sign-in
// is still completing - the browser answered with a token inside the
// window, but the token POST (the app's own round trip: token, arrive,
// replace) runs past the close, and the head's signed flag flips only
// when the whole ask resolves, so the going fires under a sign-in
// already in flight and the person pays the bounce the ask existed to
// save. The line the fix draws is the token: before it, the browser has
// not answered, and an ask still waiting on the browser at the close
// keeps #229's behaviour - the bounce is not delayed. Once the browser
// has answered with a token, the sign-in is completing on the app's own
// roads, and the going waits for the ask's own answer: a sign-in stands
// it down however long its completion takes, and an answer of no
// sign-in releases the arrival to the frame road rather than bouncing
// late (#160: never later). The same stages in the check's own held
// bounce, and in the check's deferral to the head's ask: where the head
// stood down without a trip (its mark rewritten to "0"), the ask
// settling without a sign-in releases the deferral to the frame road;
// where the bounce fired (a decision time stands), the deferral keeps
// #231's wordless settle. #260 overruled two of those shapes (see
// arrival-fedcm-release-260.test.mjs): a no-sign-in answer after a
// token now fires the bounce on both roads, and a released arrival
// hears the frame's signed-out word as no answer. The three tests
// below that stated the overruled contract are re-shaped to it; every
// other assertion in this file stands. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalHeadScript, arrivalCheck, WORD_TYPES } from "../arrival.js";

const PRODUCT = "https://product.example.test";
const BOUNCED = "memberspark:arrival-bounced";
const ARRIVE = "/auth/memberspark/arrive?returnTo=" + encodeURIComponent("/boards?a=1#x");

// The #233 fake window, grown a token POST the test can slow and fail:
// credential "token" answers a token after askDelayMs; the POST answers
// { signedIn: postSignedIn } after postDelayMs.
function win({ session = new Map(), paints = [], navType = "navigate", referrer = "https://elsewhere.example.test/", credential = "absent", askDelayMs = 10, postDelayMs = 0, postSignedIn = true } = {}) {
  const gone = [];
  const asks = [];
  let clock = 100;
  const w = {
    location: { origin: PRODUCT, pathname: "/boards", search: "?a=1", hash: "#x", assign: (a) => gone.push(a) },
    navigator: { cookieEnabled: true },
    sessionStorage: { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => { session.set(k, v); } },
    document: { cookie: "", referrer, addEventListener: () => {}, removeEventListener: () => {} },
    addEventListener: () => {}, removeEventListener: () => {},
    performance: { now: () => clock, getEntriesByType: (t) => (t === "paint" ? paints : [{ type: navType }]) },
    setInterval: (fn, ms) => { const h = setInterval(fn, ms); if (h && typeof h.unref === "function") h.unref(); return h; },
    clearInterval, setTimeout, clearTimeout, AbortController,
    fetch: async (url, init) => {
      if (init && init.method === "POST") {
        if (postDelayMs) await new Promise((r) => setTimeout(r, postDelayMs));
        return { ok: true, json: async () => ({ signedIn: postSignedIn }) };
      }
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

test("head: a sign-in whose token stood inside the window but whose POST runs past the close still stands the going down - no bounce", async () => {
  const first = win({ credential: "token", askDelayMs: 10, postDelayMs: 400 });
  run(arrivalHeadScript(), first.w);
  const ask = first.w.__membersparkArrivalFedcm;
  assert.ok(ask && typeof ask.then === "function", "the head leaves its ask on the window");
  await wait(120); // the token is in hand; the POST is still running
  first.setClock(1500); // the window closes mid-completion
  assert.equal(await Promise.race([ask, wait(1500).then(() => "unsettled")]), true, "the ask signs in");
  await wait(200); // past every tick that could fire the going
  assert.deepEqual(first.gone, [], "the going never fired: a sign-in completing past the window's close pays no bounce");
});

test("head: a token the server would not sign in with, answered past the close, fires the bounce on the ask's own answer (#260, overruling this test's #235 shape)", async () => {
  const session = new Map();
  const first = win({ session, credential: "token", askDelayMs: 10, postDelayMs: 300, postSignedIn: false });
  run(arrivalHeadScript(), first.w);
  await wait(100); // the token stands; the POST is still running
  first.setClock(1500); // the window closes
  await wait(600); // the ask has settled without a sign-in
  assert.deepEqual(first.gone, [ARRIVE], "the bounce fires on the ask's own answer, waited window or not: the frame road it used to release to cannot carry the centre's cookie");
  assert.notEqual(session.get(BOUNCED), "0", "the mark stands as the bounce's own decision: the trip is taken, not spent");
  assert.ok(first.w.__membersparkArrivalFedcm && typeof first.w.__membersparkArrivalFedcm.then === "function", "the settled ask stands for the check's deferral, as an interval-fired bounce leaves it (#231)");
});

test("head: an ask the browser answered with no token before the close still bounces at the close - the token line holds the going only for a sign-in in completion", async () => {
  const first = win({ credential: "refused", askDelayMs: 10 });
  run(arrivalHeadScript(), first.w);
  await wait(80); // the ask has settled: no token, no sign-in
  first.setClock(1500); // the window closes
  await wait(200);
  assert.deepEqual(first.gone, [ARRIVE], "the bounce fires at the window's close, as #231 settled");
});

// Check powers in the #229 shape, grown the same slow POST.
function powers({ session = new Map(), now = 1_000_000, fresh = true, credential = "token", tokenDelayMs = 10, postDelayMs = 0, postSignedIn = true, windowMs = Infinity, frameWord = "required", headFedcm = undefined } = {}) {
  const events = [];
  let hear = null;
  const started = Date.now();
  const p = {
    events, session,
    origin: PRODUCT,
    async fetch(url, init) {
      if (init && init.method === "POST") {
        if (postDelayMs) await new Promise((r) => setTimeout(r, postDelayMs));
        return { ok: true, json: async () => ({ signedIn: postSignedIn }) };
      }
      return { ok: true, json: async () => ({ nonce: "n", configURL: "c", clientId: "i" }) };
    },
    getCredential: credential === "absent" ? null : async () => {
      events.push("fedcm");
      if (credential === "token") { if (tokenDelayMs) await new Promise((r) => setTimeout(r, tokenDelayMs)); return { token: "t" }; }
      if (credential === "refused") return null;
      return new Promise(() => {}); // "never"
    },
    frame() {
      events.push("frame");
      const type = frameWord === "complete" ? WORD_TYPES.complete : WORD_TYPES.required;
      queueMicrotask(() => hear && hear({ origin: PRODUCT, data: { type } }));
      return () => {};
    },
    addMessageListener(fn) { hear = fn; return () => { hear = null; }; },
    every(ms, fn) { const h = setInterval(fn, ms); if (h && typeof h.unref === "function") h.unref(); return () => clearInterval(h); },
    later: () => new Promise(() => {}),
    here: "/boards", cookies: true,
    remember: { get: (k) => session.get(k) ?? null, set: (k, v) => { session.set(k, v); } },
    go: () => { events.push("bounce"); },
    beforePaint: () => Date.now() - started < windowMs,
    now: () => now,
    fresh: () => fresh,
  };
  if (headFedcm !== undefined) p.headFedcm = headFedcm;
  return p;
}
function checkWord(p, timeoutMs = 1500) {
  return Promise.race([
    new Promise((done) => {
      const realGo = p.go;
      p.go = (a) => { realGo(a); done("went"); };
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

test("check: a sign-in whose token stood inside the window but whose POST runs past the close stands the held bounce down - no trip, no frame", async () => {
  const p = powers({ credential: "token", tokenDelayMs: 10, postDelayMs: 350, windowMs: 120 });
  assert.equal(await checkWord(p), "signed-in");
  assert.deepEqual(p.events, ["fedcm"], "FedCM was asked and nothing else: the bounce waited out the completion and stood down");
  await wait(250);
  assert.deepEqual(p.events, ["fedcm"], "nothing fires after the sign-in either");
});

test("check: a token answered past the close with no sign-in fires the bounce on the ask's own answer (#260, overruling this test's #235 shape)", async () => {
  const session = new Map();
  const p = powers({ session, credential: "token", tokenDelayMs: 10, postDelayMs: 300, postSignedIn: false, windowMs: 120, frameWord: "required" });
  assert.equal(await checkWord(p), "went");
  assert.deepEqual(p.events, ["fedcm", "bounce"], "the bounce fires; the frame road is never asked");
  assert.equal(session.get(BOUNCED), "1000000", "the decision mark stands as the bounce's own: the trip is taken, not spent");
});

test("check: a deferral to the head's ask, where the head stood down without a trip, is released to the frame road when the ask settles without a sign-in - and the frame's signed-out word there is heard as no answer (#260)", async () => {
  const session = new Map([[BOUNCED, "0"]]); // the head's stood-down mark: the try spent, no trip taken
  const headAsk = new Promise((r) => setTimeout(() => r(false), 200));
  const p = powers({ session, headFedcm: headAsk, frameWord: "required" });
  assert.equal(await checkWord(p), "no-answer");
  assert.deepEqual(p.events, ["frame"], "the frame road asks; the check does not ask FedCM again for this arrival");
  assert.equal(session.get("memberspark:arrival-no-session") ?? null, null, "no 'no session' is kept on the frame's word on a released arrival");
});

test("check: a deferral where the bounce did fire keeps #231's wordless settle - the page hears its word on the way back", async () => {
  const session = new Map([[BOUNCED, "1000000"]]); // a decision time stands: the bounce fired
  const headAsk = new Promise((r) => setTimeout(() => r(false), 200));
  const p = powers({ session, headFedcm: headAsk, frameWord: "required" });
  assert.equal(await checkWord(p, 900), "no-word");
  assert.deepEqual(p.events, [], "no road asks again on this load");
});
