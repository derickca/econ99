// app-kit #223: the return watch asked on the first foregrounding after the
// page loaded, with no leave before it, so the silent check made 2
// prompt=none trips where the design expects 1. A return implies a leave:
// the watch must not ask until the tab has been hidden or blurred at least
// once since the watch was wired, or since the last ask. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalCheck, watchReturn, windowPowers } from "../arrival.js";

const PRODUCT = "https://product.example.test";

// A fake tab, as in return-watch-169, plus a leave: onLeave hears it, and
// leave() fires it, the way a hidden tab or a blurred window would.
function tab({ frameWord = "memberspark:sign-in-required", clock = { t: 0 } } = {}) {
  const log = []; let hear = null; let onReturn = null; let onLeave = null;
  const p = {
    log, clock, origin: PRODUCT, here: "/boards", cookies: true,
    remember: { get: () => null, set() {} },
    now: () => clock.t,
    async fetch() { return { ok: false }; },
    getCredential: null,
    frame() { log.push("frame"); queueMicrotask(() => hear && hear({ origin: PRODUCT, data: { type: frameWord } })); return () => {}; },
    addMessageListener(fn) { hear = fn; return () => { hear = null; }; },
    every() { return () => {}; },
    go: (a) => log.push("go " + a),
    beforePaint: () => false,
    onReturn: (fn) => { onReturn = fn; return () => { onReturn = null; }; },
    onLeave: (fn) => { onLeave = fn; return () => { onLeave = null; }; },
    comeBack() { if (onReturn) onReturn(); },
    leave() { if (onLeave) onLeave(); },
  };
  return p;
}
const settleTurn = () => new Promise((r) => setTimeout(r, 20));
const frames = (p) => p.log.filter((l) => l === "frame").length;

test("the probe from the issue: the load check frames once, a return with no leave before it frames nothing more", async () => {
  const p = tab();
  arrivalCheck(p).check({ returnTo: "/boards", onSignedIn() {}, onSignedOut() {}, onNoAnswer() {} });
  await settleTurn();
  assert.equal(frames(p), 1, "the load check is the one trip");
  watchReturn(p, { signedOut: () => true, onSignedIn() {}, onSignedOutAgain() {} });
  p.comeBack(); await settleTurn();
  assert.equal(frames(p), 1, "a foregrounding with no leave before it is not a return");
});

test("a return with no leave before it asks nothing, however often it fires", async () => {
  const p = tab();
  watchReturn(p, { signedOut: () => true, onSignedIn: () => assert.fail("no ask, no sign-in") });
  p.comeBack(); p.comeBack(); await settleTurn();
  assert.equal(frames(p), 0);
});

test("a genuine return still asks: leave, come back, signed out, the watch asks once", async () => {
  const p = tab();
  let signedOuts = 0;
  watchReturn(p, { signedOut: () => true, onSignedIn: () => assert.fail("the frame says signed out"), onSignedOutAgain: () => signedOuts++ });
  p.leave(); p.comeBack(); await settleTurn();
  assert.equal(frames(p), 1);
  assert.equal(signedOuts, 1);
});

test("each ask spends the leave: a later return needs a fresh leave, past the gap or not", async () => {
  const p = tab();
  watchReturn(p, { signedOut: () => true, onSignedIn() {}, onSignedOutAgain() {} });
  p.leave(); p.comeBack(); await settleTurn();
  assert.equal(frames(p), 1);
  p.clock.t = 60000; p.comeBack(); await settleTurn();
  assert.equal(frames(p), 1, "past the 30 s gap but no new leave: no ask");
  p.leave(); p.comeBack(); await settleTurn();
  assert.equal(frames(p), 2, "a fresh leave makes the return a return again");
});

test("windowPowers.onLeave hears visibilitychange (hidden) and blur, and lets go", () => {
  const heard = {};
  const win = {
    location: { origin: PRODUCT, pathname: "/", search: "", hash: "" },
    navigator: { cookieEnabled: true },
    document: { visibilityState: "visible", addEventListener: (n, f) => { heard["d" + n] = f; }, removeEventListener: (n) => { delete heard["d" + n]; } },
    addEventListener: (n, f) => { heard[n] = f; }, removeEventListener: (n) => { delete heard[n]; },
  };
  const p = windowPowers(win); let n = 0;
  const stop = p.onLeave(() => n++);
  heard.dvisibilitychange();
  assert.equal(n, 0, "a visibilitychange to visible is not a leave");
  win.document.visibilityState = "hidden"; heard.dvisibilitychange();
  assert.equal(n, 1, "the tab hidden is a leave");
  heard.blur();
  assert.equal(n, 2, "the window blurred is a leave");
  stop();
  assert.equal(heard.blur, undefined);
  assert.equal(heard.dvisibilitychange, undefined);
});
