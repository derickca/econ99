// app-kit #170: the arrival check asked FedCM first and started the frame
// road only after FedCM settled, so every app waited on Chromium's own delay
// before refusing a silent ask (about 4 s measured). The two roads now run
// together: the first signed-in answer wins; the frame's signed-out word
// stands only if FedCM did not sign in. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalCheck } from "../arrival.js";

const PRODUCT = "https://product.example.test";
const settleTurn = () => new Promise((r) => setTimeout(r, 20));

// getCredential: "never" (a refused ask that never settles), "token", or "refused".
function page({ credential = "never", frameWord = "memberspark:sign-in-complete" } = {}) {
  const log = []; let hear = null; let signal = null;
  const p = {
    log, origin: PRODUCT, here: "/boards", cookies: false, remember: null,
    beforePaint: () => false,
    async fetch(url, init) {
      if (init && init.method === "POST") return { ok: true, json: async () => ({ signedIn: true }) };
      return { ok: true, json: async () => ({ nonce: "n", configURL: "c", clientId: "i" }) };
    },
    getCredential(args) {
      log.push("fedcm");
      signal = args.signal;
      if (credential === "token") return Promise.resolve({ token: "t" });
      if (credential === "refused") return Promise.resolve(null);
      return new Promise((_, reject) => { if (signal) signal.addEventListener("abort", () => reject(new Error("aborted"))); });
    },
    get aborted() { return !!(signal && signal.aborted); },
    frame() { log.push("frame"); queueMicrotask(() => hear && hear({ origin: PRODUCT, data: { type: frameWord } })); return () => {}; },
    addMessageListener(fn) { hear = fn; return () => { hear = null; }; },
    every() { return () => {}; },
    later: () => new Promise(() => {}),
  };
  return p;
}

test("a FedCM ask that never settles does not delay the frame road", async () => {
  const p = page({ credential: "never" });
  const seen = [];
  arrivalCheck(p).check({ onSignedIn: (b) => seen.push(b), onSignedOut: () => seen.push("out") });
  await settleTurn();
  assert.deepEqual(seen, ["/"]);
  assert.ok(p.log.includes("frame"));
  assert.ok(p.aborted, "the frame's sign-in withdraws the FedCM ask");
});

test("FedCM signing in wins over the frame's signed-out word", async () => {
  const p = page({ credential: "token", frameWord: "memberspark:sign-in-required" });
  const seen = [];
  arrivalCheck(p).check({ onSignedIn: () => seen.push("in"), onSignedOut: () => seen.push("out") });
  await settleTurn();
  assert.deepEqual(seen, ["in"]);
});

test("the frame's signed-out word stands once FedCM refuses", async () => {
  const p = page({ credential: "refused", frameWord: "memberspark:sign-in-required" });
  const seen = [];
  arrivalCheck(p).check({ onSignedIn: () => seen.push("in"), onSignedOut: () => seen.push("out") });
  await settleTurn();
  assert.deepEqual(seen, ["out"]);
});

test("a signed-out frame word waits for a FedCM ask still pending", async () => {
  const p = page({ credential: "never", frameWord: "memberspark:sign-in-required" });
  const seen = [];
  arrivalCheck(p).check({ onSignedIn: () => seen.push("in"), onSignedOut: () => seen.push("out") });
  await settleTurn();
  assert.deepEqual(seen, [], "signed-out is not told while FedCM may still sign in");
});

test("one word only, even when both roads sign in", async () => {
  const p = page({ credential: "token" });
  const seen = [];
  arrivalCheck(p).check({ onSignedIn: () => seen.push("in") });
  await settleTurn();
  assert.deepEqual(seen, ["in"]);
});
