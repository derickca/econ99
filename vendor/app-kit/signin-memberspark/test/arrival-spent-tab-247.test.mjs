// app-kit #247: the bounce's return load kept the no-session mark on
// FedCM's settle alone. FedCM settling without a sign-in is the
// unproven shape - the ask may never have carried the centre's cookie,
// the same shape as the withheld word on the frame road (#897) - so
// under the ruling on #247 the mark follows the centre's word on the
// FedCM road as on the frame road: kept only on a true negative, and
// FedCM's settle is no negative at all. A tab whose first arrival was
// a signed-out bounce therefore stays unmarked, and once the bounce's
// rest has passed a fresh arrival bounces again - the spent tab is
// picked up when the person signs in at the centre in another tab
// (GallerySpark #1585). One count per centre authorize ask: a bounce
// hop or a frame start. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalCheck, WORD_TYPES } from "../arrival.js";

const PRODUCT = "https://product.example.test";
const NO_SESSION = "memberspark:arrival-no-session";
const T0 = 1_000_000;

// credential: "token" (the browser's FedCM store holds the person's
// token and the app's road signs them in), "refused" (the ask settles
// with no sign-in - the unproven shape), or "absent" (no FedCM in
// this browser).
function powers({ session = new Map(), now = T0, fresh, credential = "absent", frameWord = "required" } = {}) {
  const trips = [];
  const asks = [];
  let hear = null;
  return {
    trips, asks, session,
    origin: PRODUCT,
    async fetch(url, init) {
      if (init && init.method === "POST") return { ok: true, json: async () => ({ signedIn: true }) };
      return { ok: true, json: async () => ({ nonce: "n", configURL: "c", clientId: "i" }) };
    },
    getCredential: credential === "absent" ? null : async () => {
      asks.push("fedcm");
      return credential === "token" ? { token: "t" } : null;
    },
    frame() {
      trips.push("frame");
      const type = frameWord === "complete" ? WORD_TYPES.complete : WORD_TYPES.required;
      queueMicrotask(() => hear && hear({ origin: PRODUCT, data: { type } }));
      return () => {};
    },
    addMessageListener(fn) { hear = fn; return () => { hear = null; }; },
    every() { return () => {}; },
    later: () => new Promise(() => {}),
    here: "/boards", cookies: true,
    remember: { get: (k) => session.get(k) ?? null, set: (k, v) => { session.set(k, v); } },
    go: () => trips.push("bounce"),
    beforePaint: () => true,
    now: () => now,
    ...(fresh === undefined ? {} : { fresh: () => fresh }),
  };
}

function check(p) {
  return new Promise((done) => {
    arrivalCheck(p).check({
      returnTo: "/boards",
      onSignedIn: () => done("signed-in"),
      onSignedOut: () => done("signed-out"),
      onNoAnswer: () => done("no-answer"),
    });
  });
}

test("the bounce's return keeps no 'no session' on FedCM's settle alone, and the bounce re-arms after its rest", async () => {
  const session = new Map();
  const p1 = powers({ session, now: T0, fresh: true });
  arrivalCheck(p1).check({ returnTo: "/boards" });
  assert.deepEqual(p1.trips, ["bounce"], "the first load bounces, once");

  // The bounce's own return load: FedCM settles without signing in.
  // That settle is the unproven shape - no centre word stands behind
  // it - so the arrival settles signed out for this load and nothing
  // tab-long is kept.
  const p2 = powers({ session, now: T0 + 3000, fresh: false, credential: "refused" });
  assert.equal(await check(p2), "signed-out");
  assert.deepEqual(p2.asks, ["fedcm"], "the FedCM ask runs on the bounce's return load");
  assert.deepEqual(p2.trips, [], "the frame is excused: still one prompt=none trip for the whole arrival");
  assert.equal(session.get(NO_SESSION) ?? null, null, "no 'no session' is kept on FedCM's settle alone: the answer is unproven (#247)");

  // The person signs in at the centre in another tab and this tab is
  // reloaded once the bounce's rest has passed: with no mark kept,
  // the bounce re-arms and the top-level trip - the one road that can
  // carry the centre's Lax cookie - picks the tab up.
  const p3 = powers({ session, now: T0 + 61000, fresh: true });
  arrivalCheck(p3).check({ returnTo: "/boards" });
  assert.deepEqual(p3.trips, ["bounce"], "the bounce re-arms after its rest: the spent tab can be picked up");
});

test("with no FedCM in the browser the return load likewise keeps no 'no session'", async () => {
  const session = new Map();
  const p1 = powers({ session, now: T0, fresh: true });
  arrivalCheck(p1).check({ returnTo: "/boards" });
  assert.deepEqual(p1.trips, ["bounce"], "the first load bounces, once");
  const p2 = powers({ session, now: T0 + 3000, fresh: false, credential: "absent" });
  assert.equal(await check(p2), "signed-out");
  assert.deepEqual(p2.trips, [], "the frame is excused: one prompt=none trip for the whole arrival");
  assert.equal(session.get(NO_SESSION) ?? null, null, "no 'no session' is kept where no road carried a centre word (#247)");
});
