// app-kit #225: a fresh tab's first arrival made two prompt=none trips.
// The check bounces top-level to the arrive road (one trip), the centre
// answers 'no session', and the bounce's own return load ran the hidden
// frame (a second trip) because nothing kept the bounce's answer. The
// kit's design says the frame is asked on every LATER arrival; the
// bounce's own return is the same arrival completing, not a later one.
// One count per centre authorize ask: a bounce hop or a frame start.
// Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalCheck, WORD_TYPES } from "../arrival.js";

const PRODUCT = "https://product.example.test";
const NO_SESSION = "memberspark:arrival-no-session";
const T0 = 1_000_000;

function powers({ session = new Map(), now = T0, fresh, frameWord = "required" } = {}) {
  const trips = [];
  let hear = null;
  return {
    trips, session,
    origin: PRODUCT,
    async fetch() { throw new Error("no FedCM here"); },
    getCredential: null,
    frame() {
      trips.push("frame");
      const type = frameWord === "complete" ? WORD_TYPES.complete : WORD_TYPES.required;
      queueMicrotask(() => hear && hear({ origin: PRODUCT, data: { type } }));
      return () => {};
    },
    addMessageListener(fn) { hear = fn; return () => { hear = null; }; },
    every() { return () => {}; },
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

// A fresh tab whose first check has bounced and whose bounce has come
// back signed out: the two loads of the one arrival.
async function bouncedTab() {
  const session = new Map();
  const p1 = powers({ session, now: T0, fresh: true });
  arrivalCheck(p1).check({ returnTo: "/boards" });
  assert.deepEqual(p1.trips, ["bounce"], "the first load bounces, once");
  const p2 = powers({ session, now: T0 + 3000, fresh: false });
  assert.equal(await check(p2), "signed-out");
  assert.deepEqual(p2.trips, [], "the bounce's own return load asks nothing");
  return { session };
}

test("fresh tab, bounce then return load: one prompt=none trip in total, and no 'no session' is kept", async () => {
  const { session } = await bouncedTab();
  // #247: this test once asserted the mark is kept here, "as the frame's
  // word keeps it". The ruling on #247 corrects that: the frame's word
  // keeps the mark only on a true negative, and the return load's FedCM
  // settle is the unproven shape, so nothing is kept - the spent tab
  // can be picked up once the bounce re-arms (arrival-spent-tab-247).
  assert.equal(session.get(NO_SESSION) ?? null, null, "no 'no session' is kept on the bounce's return (#247)");
});

test("a later arrival in the tab asks the frame: one more trip", async () => {
  const { session } = await bouncedTab();
  // The person's own new arrival (fresh) inside the bounce's rest window.
  const own = powers({ session, now: T0 + 10000, fresh: true });
  assert.equal(await check(own), "signed-out");
  assert.deepEqual(own.trips, ["frame"]);
  // A move between the site's own pages once the rest has passed.
  const later = powers({ session, now: T0 + 61000, fresh: false });
  assert.equal(await check(later), "signed-out");
  assert.deepEqual(later.trips, ["frame"]);
});

test("the stand-down spends itself: the next check in the tab asks the frame", async () => {
  const { session } = await bouncedTab();
  // Same window, not fresh: only the kept 'no session' mark tells this
  // check from the bounce's return, and it must ask - the return watch
  // (#169) and any second ask in the tab ride on this.
  const next = powers({ session, now: T0 + 5000, fresh: false });
  assert.equal(await check(next), "signed-out");
  assert.deepEqual(next.trips, ["frame"]);
});

test("no sign-in is lost: a later arrival whose frame finds the session signs in", async () => {
  const { session } = await bouncedTab();
  const p = powers({ session, now: T0 + 10000, fresh: true, frameWord: "complete" });
  assert.equal(await check(p), "signed-in");
  assert.deepEqual(p.trips, ["frame"]);
});

test("without the fresh power the return load asks the frame, as before: the stand-down never guesses", async () => {
  const session = new Map();
  const p1 = powers({ session, now: T0 });
  arrivalCheck(p1).check({ returnTo: "/boards" });
  assert.deepEqual(p1.trips, ["bounce"]);
  const p2 = powers({ session, now: T0 + 3000 });
  assert.equal(await check(p2), "signed-out");
  assert.deepEqual(p2.trips, ["frame"]);
});
