// app-kit #229: the bounce was decided before FedCM was ever asked, so a
// person the browser's FedCM store knows - the very person road 1 exists
// for - still paid a full-page bounce on a fresh tab. The kit owner's
// ruling: on a fresh arrival the FedCM ask starts with the bounce
// decision, bounded by the bounce's own before-paint window (#160). A
// FedCM sign-in inside the window stands the bounce down - no
// prompt=none trip, no frame. If the window closes with no FedCM
// sign-in (the ask not settled, settled without signing in, or FedCM
// absent), the bounce fires exactly as before, and a refused ask that
// takes seconds in Chromium never delays it past its window. One count
// per centre authorize ask: a bounce hop or a frame start. Invented
// people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalCheck, WORD_TYPES } from "../arrival.js";

const PRODUCT = "https://product.example.test";
const NO_SESSION = "memberspark:arrival-no-session";
const BOUNCED = "memberspark:arrival-bounced";
const T0 = 1_000_000;

// credential: "token-slow" (the browser's FedCM store holds the person's
// token; the ask signs in after a short real delay, inside the window),
// "refused" (the ask settles with no sign-in), "never" (the ask never
// settles - Chromium's refused-ask delay, stretched), or "absent" (no
// FedCM in this browser). windowMs: how long beforePaint() keeps saying
// the page is unshown; Infinity leaves the window open for the test.
function powers({ session = new Map(), now = T0, fresh = true, credential = "absent", windowMs = Infinity, frameWord = "required" } = {}) {
  const events = [];
  let hear = null;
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
      if (credential === "token-slow") { await new Promise((r) => setTimeout(r, 30)); return { token: "t" }; }
      if (credential === "refused") return null;
      return new Promise(() => {}); // "never": the ask does not settle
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
}

// The check, answered by its first word or by the page leaving.
function check(p) {
  return new Promise((done) => {
    const realGo = p.go;
    p.go = (address) => { realGo(address); done("went"); };
    arrivalCheck(p).check({
      returnTo: "/boards",
      onSignedIn: () => done("signed-in"),
      onSignedOut: () => done("signed-out"),
      onNoAnswer: () => done("no-answer"),
    });
  });
}

test("a FedCM sign-in inside the bounce window stands the bounce down for good: no trip, no frame, and the window closing later fires nothing", async () => {
  const p = powers({ credential: "token-slow", windowMs: 150 });
  assert.equal(await check(p), "signed-in");
  assert.deepEqual(p.events, ["fedcm"], "FedCM was asked and nothing else: no bounce, no frame");
  await new Promise((r) => setTimeout(r, 250));
  assert.deepEqual(p.events, ["fedcm"], "the window closing after the sign-in fires no bounce");
});

test("FedCM settling without a sign-in fires the bounce, the ask first, and the try is kept before the page leaves", async () => {
  const p = powers({ credential: "refused" });
  assert.equal(await check(p), "went");
  assert.deepEqual(p.events, ["fedcm", "bounce"], "the FedCM ask starts with the bounce decision; the frame never asks");
  assert.ok(p.session.get(BOUNCED), "the try is kept before the page leaves, as the bounce has always kept it");
});

test("a FedCM ask still unsettled when the window closes does not delay the bounce past its window", async () => {
  const p = powers({ credential: "never", windowMs: 120 });
  const t0 = Date.now();
  assert.equal(await check(p), "went");
  const elapsed = Date.now() - t0;
  assert.deepEqual(p.events, ["fedcm", "bounce"], "the ask started with the decision, and the frame never asked");
  assert.ok(elapsed >= 100, "the bounce waited for the window, not for the ask: " + elapsed + "ms");
  assert.ok(elapsed < 1500, "the bounce fired at the window, not at the ask's own settle: " + elapsed + "ms");
});

test("with no FedCM in the browser the bounce fires at once, exactly as today", async () => {
  const p = powers({ credential: "absent" });
  const pending = check(p);
  assert.deepEqual(p.events, ["bounce"], "the bounce is synchronous where FedCM is absent");
  assert.equal(await pending, "went");
});

test("the whole arrival still makes one trip: the first load asks FedCM then bounces, the return load excuses the frame and asks FedCM (#225, #227)", async () => {
  const session = new Map();
  const p1 = powers({ session, credential: "refused" });
  assert.equal(await check(p1), "went");
  assert.deepEqual(p1.events, ["fedcm", "bounce"]);
  const p2 = powers({ session, now: T0 + 3000, fresh: false, credential: "refused" });
  assert.equal(await check(p2), "signed-out");
  assert.deepEqual(p2.events, ["fedcm"], "the return load asks FedCM and excuses the frame, as #227 settled");
  assert.equal(session.get(NO_SESSION) ?? null, null, "no 'no session' is kept on the return load's FedCM settle: the unproven shape, under #247's ruling");
});

test("a check retired while it waits fires no bounce: one live check per page", async () => {
  const p = powers({ credential: "never", windowMs: 120 });
  const kit = arrivalCheck(p);
  kit.check({ returnTo: "/boards" });
  kit.check({ returnTo: "/boards" }); // a new check retires the first while it waits
  await new Promise((r) => setTimeout(r, 300)); // past the window
  assert.ok(!p.events.includes("bounce"), "the retired check's held bounce never fires: " + p.events.join(","));
});
