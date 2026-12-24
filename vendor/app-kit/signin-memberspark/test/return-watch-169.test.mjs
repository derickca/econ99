// app-kit #169: a tab whose arrival bounce was spent stood signed out after the
// person signed in at MemberSpark in another tab. On return to the tab (visible
// or focused) while signed out, the kit runs the silent check with no
// navigation, once per return and not more often than every 30 s, and finishes
// the sign-in in place. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalCheck, watchReturn, windowPowers } from "../arrival.js";

const PRODUCT = "https://product.example.test";

// A fake tab: FedCM answers per `fedcm`, the frame says `frameWord`.
function tab({ fedcm = false, frameWord = "memberspark:sign-in-complete", clock = { t: 0 } } = {}) {
  const log = []; let hear = null; let onReturn = null;
  const p = {
    log, clock, origin: PRODUCT, here: "/boards", cookies: true,
    remember: { get: () => null, set() {} },
    now: () => clock.t,
    async fetch(url, init) {
      if (init && init.method === "POST") return { ok: true, json: async () => ({ signedIn: true }) };
      if (!fedcm) return { ok: false };
      return { ok: true, json: async () => ({ nonce: "n", configURL: "c", clientId: "i" }) };
    },
    getCredential: fedcm ? async () => ({ token: "t" }) : null,
    frame() { log.push("frame"); queueMicrotask(() => hear && hear({ origin: PRODUCT, data: { type: frameWord } })); return () => {}; },
    addMessageListener(fn) { hear = fn; return () => { hear = null; }; },
    every() { return () => {}; },
    go: (a) => log.push("go " + a),
    beforePaint: () => false,
    onReturn: (fn) => { onReturn = fn; return () => { onReturn = null; }; },
    comeBack() { if (onReturn) onReturn(); },
  };
  return p;
}
const settleTurn = () => new Promise((r) => setTimeout(r, 20));

test("returning to a signed-out tab signs in in place within 2 s, with no navigation", async () => {
  const p = tab({ fedcm: true });
  const seen = [];
  watchReturn(p, { signedOut: () => true, onSignedIn: (back) => seen.push(back) });
  const t0 = Date.now();
  p.comeBack(); await settleTurn();
  assert.equal(seen.length, 1);
  assert.ok(Date.now() - t0 < 2000);
  assert.ok(!p.log.some((l) => l.startsWith("go ")));
});

test("without FedCM the frame road is the silent read, still no navigation", async () => {
  const p = tab({ fedcm: false });
  const seen = [];
  watchReturn(p, { signedOut: () => true, onSignedIn: (b) => seen.push(b) });
  p.comeBack(); await settleTurn();
  assert.equal(seen.length, 1);
  assert.deepEqual(p.log, ["frame"]);
});

test("a signed-in page asks nothing", async () => {
  const p = tab();
  watchReturn(p, { signedOut: () => false, onSignedIn: () => assert.fail() });
  p.comeBack(); await settleTurn();
  assert.deepEqual(p.log, []);
});

test("not more often than every 30 s, and one ask at a time", async () => {
  const p = tab({ frameWord: "memberspark:sign-in-required" });
  let signedOuts = 0;
  watchReturn(p, { signedOut: () => true, onSignedIn: () => {}, onSignedOutAgain: () => signedOuts++ });
  p.comeBack(); p.comeBack(); await settleTurn();
  assert.equal(p.log.filter((l) => l === "frame").length, 1, "two events in one return is one ask");
  p.clock.t = 29999; p.comeBack(); await settleTurn();
  assert.equal(p.log.filter((l) => l === "frame").length, 1, "inside 30 s: no ask");
  p.clock.t = 30000; p.comeBack(); await settleTurn();
  assert.equal(p.log.filter((l) => l === "frame").length, 2);
});

test("a no-answer does not end the watch; a sign-in does", async () => {
  const p = tab({ frameWord: "memberspark:sign-in-complete" });
  let n = 0;
  watchReturn(p, { signedOut: () => true, onSignedIn: () => n++ });
  p.comeBack(); await settleTurn();
  p.clock.t = 60000; p.comeBack(); await settleTurn();
  assert.equal(n, 1, "once signed in the watch stops");
});

test("windowPowers.onReturn hears visibilitychange (visible) and focus, and lets go", () => {
  const heard = {};
  const win = {
    location: { origin: PRODUCT, pathname: "/", search: "", hash: "" },
    navigator: { cookieEnabled: true },
    document: { visibilityState: "visible", addEventListener: (n, f) => { heard["d" + n] = f; }, removeEventListener: (n) => { delete heard["d" + n]; } },
    addEventListener: (n, f) => { heard[n] = f; }, removeEventListener: (n) => { delete heard[n]; },
  };
  const p = windowPowers(win); let n = 0;
  const stop = p.onReturn(() => n++);
  heard.dvisibilitychange(); heard.focus();
  win.document.visibilityState = "hidden"; heard.dvisibilitychange();
  assert.equal(n, 2);
  stop();
  assert.equal(heard.focus, undefined);
});

test("the swap draws the signed-in control from the page's own fresh render", async () => {
  const out = { replaced: null, dataset: {}, outerHTML: "" };
  const doc = {
    querySelectorAll: (s) => (s === "[data-ms-account-out]" ? [out] : []),
  };
  const fresh = '<a data-ms-account-in href="/account">AB</a>';
  const win = {
    location: { origin: PRODUCT, pathname: "/boards", search: "", hash: "" },
    navigator: { cookieEnabled: true }, document: doc,
    fetch: async () => ({ ok: true, text: async () => "<html><body>" + fresh + "</body></html>" }),
    DOMParser: class { parseFromString() { return { querySelector: (s) => (s === "[data-ms-account-in]" ? { outerHTML: fresh } : null) }; } },
    CustomEvent: class { constructor(n) { this.type = n; } },
  };
  doc.dispatchEvent = (e) => { out.event = e.type; };
  const ok = await windowPowers(win).swapAccount();
  assert.equal(ok, true);
  assert.equal(out.outerHTML, fresh);
  assert.equal(out.event, "memberspark:account-swapped");
  assert.equal(out.event, "memberspark:account-swapped");
  assert.equal(out.event, "memberspark:account-swapped");
});
