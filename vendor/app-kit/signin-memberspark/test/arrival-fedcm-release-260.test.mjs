// app-kit #260: #247's sibling. The held bounce's two release paths
// settled a fresh arrival on the frame road's word when a FedCM token's
// POST did not sign in. Path 1: the check's held bounce, where the
// token stood inside the window and the POST answered past the close
// with no sign-in, released the arrival to the frame road instead of
// firing. Path 2: the head script's waited settle rewrote its mark to
// "0", which the check read as a stand-down and released the same way.
// The frame asks the centre in a cross-site frame, where the centre's
// SameSite=Lax session cookie is not carried, so its login_required is
// no verdict on the person the bounce - the one road that carries the
// cookie top-level - exists to find (FundingSpark #559: a person signed
// in at MemberSpark opened the app's home page and was not signed in).
// The ruling, following #247: (a) on a fresh arrival where a bounce is
// due, a FedCM settle without a sign-in fires the bounce, in the
// check's held bounce and in the head script's waited settle alike;
// the frame release remains only for the person's own navigation
// standing the bounce down (#233); and (b) there, the frame's
// signed-out word is heard as no answer and keeps no 'no session',
// since the frame cannot prove that negative. The plain roads are
// untouched: there the frame's required word still settles the arrival
// signed out and keeps the mark, as #247 left it. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalHeadScript, arrivalCheck, WORD_TYPES } from "../arrival.js";

const PRODUCT = "https://product.example.test";
const BOUNCED = "memberspark:arrival-bounced";
const NO_SESSION = "memberspark:arrival-no-session";
const ARRIVE = "/auth/memberspark/arrive?returnTo=" + encodeURIComponent("/boards?a=1#x");

// The #235 fake window, grown the #233 click listener and a slow,
// failable token POST: credential "token" answers a token after
// askDelayMs; the POST answers { signedIn: postSignedIn } after
// postDelayMs. pageIn stands the kit's signed-in account control in
// the document (#254).
function win({ session = new Map(), paints = [], navType = "navigate", referrer = "https://elsewhere.example.test/", credential = "absent", askDelayMs = 10, postDelayMs = 0, postSignedIn = true, pageIn = false } = {}) {
  const gone = [];
  const asks = [];
  const docListeners = [];
  let clock = 100;
  const w = {
    location: { origin: PRODUCT, pathname: "/boards", search: "?a=1", hash: "#x", assign: (a) => gone.push(a) },
    navigator: { cookieEnabled: true },
    sessionStorage: { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => { session.set(k, v); } },
    document: {
      cookie: "", referrer,
      addEventListener: (type, fn) => docListeners.push({ type, fn }),
      removeEventListener: (type, fn) => { const i = docListeners.findIndex((l) => l.type === type && l.fn === fn); if (i >= 0) docListeners.splice(i, 1); },
      querySelector: () => (pageIn ? {} : null),
    },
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
  const click = () => { for (const l of [...docListeners]) if (l.type === "click") l.fn({ type: "click" }); };
  return { w, gone, session, asks, setClock: (ms) => { clock = ms; }, click };
}
const run = (script, w) => new Function("window", script).call(w, w);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Check powers in the #235 shape, grown an onNavigate power (#233) and
// a credential that refuses slowly, so a test can begin the page's own
// navigation while the ask still stands.
function powers({ session = new Map(), now = 1_000_000, fresh = true, credential = "token", tokenDelayMs = 10, postDelayMs = 0, postSignedIn = true, windowMs = Infinity, frameWord = "required", headFedcm = undefined, onNavigate = undefined } = {}) {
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
      if (credential === "slow-refused") { if (tokenDelayMs) await new Promise((r) => setTimeout(r, tokenDelayMs)); return null; }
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
  if (onNavigate !== undefined) p.onNavigate = onNavigate;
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

test("check: a token answered past the close with no sign-in fires the bounce - the frame road is never asked (#260 path 1)", async () => {
  const session = new Map();
  const p = powers({ session, credential: "token", tokenDelayMs: 10, postDelayMs: 300, postSignedIn: false, windowMs: 120, frameWord: "required" });
  assert.equal(await checkWord(p), "went");
  assert.deepEqual(p.events, ["fedcm", "bounce"], "the bounce fires on the ask's own answer; no frame is asked");
  assert.equal(session.get(BOUNCED), "1000000", "the decision mark stands as the bounce's own: the trip is taken, not spent");
});

test("check: the person's own navigation stands the held bounce down (#233), and there the frame's signed-out word is heard as no answer and keeps no 'no session' (#260, b)", async () => {
  const session = new Map();
  let navigate = null;
  const p = powers({
    session, credential: "slow-refused", tokenDelayMs: 250, frameWord: "required",
    onNavigate: (fn) => { navigate = fn; return () => {}; },
  });
  const word = checkWord(p);
  await wait(80); // the ask stands; the going is held for the window
  assert.deepEqual(p.events, ["fedcm"], "the FedCM ask started with the bounce decision; nothing else yet");
  assert.ok(typeof navigate === "function", "the check hears the page's own navigation");
  navigate(); // the person clicks: their own navigation begins
  assert.equal(await word, "no-answer", "the frame cannot prove the negative on a released arrival: its signed-out word is no answer");
  assert.ok(p.events.includes("frame"), "the frame road was asked, as #233 settles");
  assert.ok(!p.events.includes("bounce"), "the held bounce never fired");
  assert.equal(session.get(BOUNCED), "0", "the try is spent without a trip");
  assert.equal(session.get(NO_SESSION) ?? null, null, "no 'no session' is kept on the frame's word");
});

test("check: a deferral to the head's ask, where the head stood down without a trip, is released to the frame road - and the frame's signed-out word there is no answer, keeping no 'no session' (#260, b)", async () => {
  const session = new Map([[BOUNCED, "0"]]); // the head's stood-down mark: the try spent, no trip taken
  const headAsk = new Promise((r) => setTimeout(() => r(false), 200));
  const p = powers({ session, headFedcm: headAsk, frameWord: "required" });
  assert.equal(await checkWord(p), "no-answer");
  assert.deepEqual(p.events, ["frame"], "the frame road asks; the check does not ask FedCM again for this arrival");
  assert.equal(session.get(NO_SESSION) ?? null, null, "no 'no session' is kept on the frame's word");
});

test("head: a token the server would not sign in with, answered past the close, fires the bounce - the one road that carries the cookie top-level (#260 path 2)", async () => {
  const session = new Map();
  const first = win({ session, credential: "token", askDelayMs: 10, postDelayMs: 300, postSignedIn: false });
  run(arrivalHeadScript(), first.w);
  await wait(100); // the token stands; the POST is still running
  first.setClock(1500); // the window closes mid-POST: the going waits
  await wait(600); // the ask has settled without a sign-in
  assert.deepEqual(first.gone, [ARRIVE], "the bounce fires on the ask's own answer, waited window or not");
  assert.notEqual(session.get(BOUNCED), "0", "the mark stands as the bounce's own decision: the trip is taken, not spent");
  assert.ok(first.w.__membersparkArrivalFedcm && typeof first.w.__membersparkArrivalFedcm.then === "function", "the settled ask stands for the check's deferral, as an interval-fired bounce leaves it (#231)");
});

test("head: the person's own click after the window closed mid-POST still stands the going down - the waited settle spends the try without a trip (#233 over #260)", async () => {
  const session = new Map();
  const first = win({ session, credential: "token", askDelayMs: 10, postDelayMs: 300, postSignedIn: false });
  run(arrivalHeadScript(), first.w);
  await wait(100); // the token stands; the POST is still running
  first.setClock(1500); // the window closes mid-POST: the going waits
  await wait(80); // a tick has stood the going into its wait
  first.click(); // the person's own navigation begins before the POST answers
  await wait(500); // the ask has settled without a sign-in
  assert.deepEqual(first.gone, [], "no bounce fires: the person's own navigation is never the bounce's to replace");
  assert.equal(session.get(BOUNCED), "0", "the try is spent without a trip");
  assert.equal(first.w.__membersparkArrivalFedcm, null, "the dead ask is cleared, as a stood-down bounce clears it (#233)");
});

test("head: a page whose own session read has answered signed-in by the waited settle is not bounced (#254 over #260)", async () => {
  const session = new Map();
  const first = win({ session, credential: "token", askDelayMs: 10, postDelayMs: 300, postSignedIn: false, pageIn: true });
  run(arrivalHeadScript(), first.w);
  await wait(100);
  first.setClock(1500);
  await wait(600);
  assert.deepEqual(first.gone, [], "the page already knows the person is signed in: no bounce");
  assert.equal(session.get(BOUNCED), "0", "the try is spent without a trip");
});

test("the plain roads keep #247's shape: no bounce due, the frame's required word settles the arrival signed out and keeps the 'no session' mark", async () => {
  const session = new Map([[BOUNCED, "1000000"]]); // a spent bounce, past its rest, not re-armed (fresh says no)
  const p = powers({ session, now: 1_070_000, fresh: false, credential: "refused", frameWord: "required" });
  assert.equal(await checkWord(p), "signed-out");
  assert.deepEqual([...p.events].sort(), ["fedcm", "frame"], "the ordinary roads ask, as before");
  assert.equal(session.get(NO_SESSION), "1", "the frame's required word, a true negative on the plain road, still keeps the mark");
});
