// app-kit #160: the top-level bounce may only happen before the page is
// shown (before first paint, within a second of the page starting). Never a
// late navigation after the visitor has begun reading; never again once the
// centre has said 'no session' in this tab. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalCheck, windowPowers } from "../arrival.js";

const PRODUCT = "https://product.example.test";

function powers({ session = new Map(), beforePaint, fedcmDelayMs = 0 } = {}) {
  const log = [];
  let hear = null;
  return {
    log, session,
    origin: PRODUCT,
    async fetch() { await new Promise((r) => setTimeout(r, fedcmDelayMs)); throw new Error("no FedCM here"); },
    getCredential: null,
    frame() { log.push("frame"); queueMicrotask(() => hear && hear({ origin: PRODUCT, data: { type: "memberspark:sign-in-required" } })); return () => {}; },
    addMessageListener(fn) { hear = fn; return () => { hear = null; }; },
    every() { return () => {}; },
    here: "/boards", cookies: true,
    remember: { get: (k) => session.get(k) ?? null, set: (k, v) => { session.set(k, v); } },
    go: (address) => log.push("go " + address),
    ...(beforePaint === undefined ? {} : { beforePaint: () => beforePaint }),
  };
}

function check(p) {
  return new Promise((done) => {
    const realGo = p.go;
    p.go = (address) => { realGo(address); done("went"); };
    arrivalCheck(p).check({ returnTo: "/boards", onSignedIn: () => done("signed-in"), onSignedOut: () => done("signed-out"), onNoAnswer: () => done("no-answer") });
  });
}

test("before first paint the bounce goes at once, without waiting for FedCM", async () => {
  const p = powers({ beforePaint: true, fedcmDelayMs: 5000 });
  assert.equal(await check(p), "went");
});

test("once the page has painted (or no power says it has not), there is no navigation at all, however long FedCM takes", async () => {
  for (const shape of [{ beforePaint: false }, {}]) {
    const p = powers({ ...shape, fedcmDelayMs: 30 });
    assert.equal(await check(p), "signed-out", JSON.stringify(shape));
    await new Promise((r) => setTimeout(r, 60));
    assert.ok(!p.log.some((l) => l.startsWith("go ")), p.log.join("\n"));
  }
});

test("the centre's 'no session' is kept for the tab: the next page does not bounce", async () => {
  const session = new Map();
  assert.equal(await check(powers({ session, beforePaint: false })), "signed-out");
  const next = powers({ session, beforePaint: true });
  assert.equal(await check(next), "signed-out");
  assert.ok(!next.log.some((l) => l.startsWith("go ")));
});

test("the window says before paint only with no paint entry and under a second", () => {
  const win = (paints, now) => ({
    location: { origin: PRODUCT, pathname: "/", search: "", hash: "" },
    navigator: { cookieEnabled: true }, sessionStorage: new Map(), document: {},
    performance: { getEntriesByType: () => paints, now: () => now },
  });
  assert.equal(windowPowers(win([], 300)).beforePaint(), true);
  assert.equal(windowPowers(win([], 1500)).beforePaint(), false);
  assert.equal(windowPowers(win([{ name: "first-contentful-paint" }], 300)).beforePaint(), false);
  assert.equal(windowPowers({ ...win([], 1), performance: undefined }).beforePaint(), false);
});

// app-kit #166: the page's module script runs after the browser's blank
// 'first-paint' (background colour, nothing the reader can read); only
// 'first-contentful-paint' means the page has been shown. A blank paint must
// not cancel the bounce, or FedCM-less visitors are never signed in.
test("#166: a blank first-paint entry is not 'shown'; first-contentful-paint is", () => {
  const win = (paints, now) => ({
    location: { origin: PRODUCT, pathname: "/", search: "", hash: "" },
    navigator: { cookieEnabled: true }, sessionStorage: new Map(), document: {},
    performance: { getEntriesByType: () => paints, now: () => now },
  });
  assert.equal(windowPowers(win([{ name: "first-paint" }], 300)).beforePaint(), true);
  assert.equal(windowPowers(win([{ name: "first-paint" }, { name: "first-contentful-paint" }], 300)).beforePaint(), false);
});

test("#166: FedCM unavailable, a blank paint done, a signed-in visitor still takes the one bounce, and a signed-out one at most once per session", async () => {
  const session = new Map();
  const p = powers({ session, beforePaint: true });
  assert.equal(await check(p), "went");
  assert.equal(p.log.filter((l) => l.startsWith("go ")).length, 1);
  const again = powers({ session, beforePaint: true });
  assert.equal(await check(again), "signed-out");
  assert.ok(!again.log.some((l) => l.startsWith("go ")));
});
