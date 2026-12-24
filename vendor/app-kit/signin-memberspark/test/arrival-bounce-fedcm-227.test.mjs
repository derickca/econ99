// app-kit #227: the #225 fix excused both silent roads on the bounce's
// own return load, but the bounce only answered the frame's question -
// it asked the centre top-level and came back signed out. FedCM is a
// different road, the browser's own record of the person's centre
// sign-ins, and the bounce never asked it: a person the centre answers
// signed out while their token stands in the browser's FedCM store was
// settled signed out without FedCM ever being asked. On the return load
// the frame alone is excused; the FedCM ask still runs, and its
// settling without a sign-in settles the arrival signed out. It keeps
// no 'no session': #247's ruling - FedCM's settle is the unproven
// shape, and the mark follows the centre's word.
// A FedCM ask is not a prompt=none trip, so #225's one-trip win stands.
// One count per centre authorize ask: a bounce hop or a frame start.
// Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalCheck, WORD_TYPES } from "../arrival.js";

const PRODUCT = "https://product.example.test";
const NO_SESSION = "memberspark:arrival-no-session";
const T0 = 1_000_000;

// credential: "token" (the browser's FedCM store holds the person's
// token and the app's road signs them in), "refused" (the ask settles
// with no sign-in), or "absent" (no FedCM in this browser).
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

// A fresh tab whose first check has bounced: the first load of the
// arrival. bounceReturn() then runs the bounce's own return load with
// the given FedCM standing.
async function bouncedTab() {
  const session = new Map();
  const p1 = powers({ session, now: T0, fresh: true });
  arrivalCheck(p1).check({ returnTo: "/boards" });
  assert.deepEqual(p1.trips, ["bounce"], "the first load bounces, once");
  return session;
}

test("the return load asks FedCM: it settles without signing in, so the arrival settles signed out, the frame never asks, and no 'no session' is kept", async () => {
  const session = await bouncedTab();
  const p2 = powers({ session, now: T0 + 3000, fresh: false, credential: "refused" });
  assert.equal(await check(p2), "signed-out");
  assert.deepEqual(p2.asks, ["fedcm"], "the FedCM ask runs on the bounce's return load");
  assert.deepEqual(p2.trips, [], "the frame is excused: still one prompt=none trip for the whole arrival");
  assert.equal(session.get(NO_SESSION) ?? null, null, "no 'no session' is kept on FedCM's settle: the unproven shape, under #247's ruling");
});

test("a FedCM sign-in on the return load is the arrival's answer", async () => {
  const session = await bouncedTab();
  const p2 = powers({ session, now: T0 + 3000, fresh: false, credential: "token" });
  assert.equal(await check(p2), "signed-in");
  assert.deepEqual(p2.asks, ["fedcm"], "the FedCM ask runs on the bounce's return load");
  assert.deepEqual(p2.trips, [], "the frame is excused even when FedCM signs in");
  assert.equal(session.get(NO_SESSION) ?? null, null, "no 'no session' is kept against a person FedCM signed in");
});

test("with no FedCM in the browser the return load settles signed out as #225 settled it, asking nothing", async () => {
  const session = await bouncedTab();
  const p2 = powers({ session, now: T0 + 3000, fresh: false, credential: "absent" });
  assert.equal(await check(p2), "signed-out");
  assert.deepEqual(p2.trips, [], "the frame is excused: one prompt=none trip for the whole arrival");
  assert.equal(session.get(NO_SESSION) ?? null, null, "no 'no session' is kept where no road carried a centre word (#247)");
});

test("the stand-down still spends itself through the FedCM path: the next check in the tab asks the frame", async () => {
  const session = await bouncedTab();
  const p2 = powers({ session, now: T0 + 3000, fresh: false, credential: "refused" });
  assert.equal(await check(p2), "signed-out");
  const next = powers({ session, now: T0 + 5000, fresh: false, credential: "refused" });
  assert.equal(await check(next), "signed-out");
  assert.deepEqual(next.trips, ["frame"], "only the kept 'no session' mark tells this check from the bounce's return, and it must ask");
});
