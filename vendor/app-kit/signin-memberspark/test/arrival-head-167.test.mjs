// app-kit #167: the bounce can only happen before first paint, so a page that
// starts the check late (after a session read, a dynamic import, a build flag)
// never signs a returning person in. arrivalHeadScript() is the one thing a
// page puts in its <head> on a signed-out render: a small classic script that
// makes the bounce decision at once, with the same marks as the check's own.
// Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalHeadScript, arrivalCheck } from "../arrival.js";

function win({ session = new Map(), cookie = "", nowMs = 100, paints = [], navType = "navigate", referrer = "https://elsewhere.example.test/", top = true, cookies = true, path = "/boards", search = "?a=1", hash = "#x" } = {}) {
  const gone = [];
  const w = {
    location: { origin: "https://product.example.test", pathname: path, search, hash, assign: (a) => gone.push(a) },
    navigator: { cookieEnabled: cookies },
    sessionStorage: { getItem: (k) => session.get(k) ?? null, setItem: (k, v) => { session.set(k, v); } },
    document: { cookie, referrer },
    performance: { now: () => nowMs, getEntriesByType: (t) => (t === "paint" ? paints : [{ type: navType }]) },
  };
  w.self = w; w.top = top ? w : {};
  return { w, gone, session };
}
const run = (script, w) => new Function("window", script).call(w, w);

test("a signed-out arrival before first paint goes to the arrive road once, returning to the same page", () => {
  const { w, gone, session } = win();
  run(arrivalHeadScript(), w);
  assert.deepEqual(gone, ["/auth/memberspark/arrive?returnTo=" + encodeURIComponent("/boards?a=1#x")]);
  assert.ok(session.get("memberspark:arrival-bounced"));
  run(arrivalHeadScript(), w);
  assert.equal(gone.length, 1, "a spent bounce does not go again on the next page");
});

test("no bounce after paint, after a second, in a frame, with cookies off, or after the centre's 'no session'", () => {
  const cases = [
    { paints: [{ name: "first-contentful-paint" }] }, { nowMs: 1500 }, { top: false }, { cookies: false },
    { session: new Map([["memberspark:arrival-no-session", "1"]]) },
  ];
  for (const c of cases) {
    const { w, gone } = win(c);
    run(arrivalHeadScript(), w);
    assert.equal(gone.length, 0, JSON.stringify(c));
  }
});

test("a blank first-paint entry is not a shown page", () => {
  const { w, gone } = win({ paints: [{ name: "first-paint" }] });
  run(arrivalHeadScript(), w);
  assert.equal(gone.length, 1);
});

test("a named cookie of the app's (its signed-in mark) keeps the bounce away", () => {
  const { w, gone } = win({ cookie: "theme=dark; gs_in=1" });
  run(arrivalHeadScript({ unlessCookies: ["gs_in"] }), w);
  assert.equal(gone.length, 0);
  const { w: w2, gone: g2 } = win({ cookie: "theme=dark; not_gs_in=1" });
  run(arrivalHeadScript({ unlessCookies: ["gs_in"] }), w2);
  assert.equal(g2.length, 1, "a cookie that only ends in the name is not the name");
});

test("a spent mark is spent afresh only by a reload or an outside arrival after the rest, as the check does", () => {
  const spentAt = String(0);
  for (const [c, expect] of [
    [{ navType: "reload", nowMs: 100 }, 1], [{ navType: "back_forward" }, 0], [{ referrer: "https://product.example.test/x" }, 0],
  ]) {
    const session = new Map([["memberspark:arrival-bounced", spentAt]]);
    const { w, gone } = win({ session, ...c });
    const realNow = Date.now; Date.now = () => 120000;
    try { run(arrivalHeadScript(), w); } finally { Date.now = realNow; }
    assert.equal(gone.length, expect, JSON.stringify(c));
  }
});

test("cookie names must be plain; the script is classic (no import/export) and small", () => {
  assert.throws(() => arrivalHeadScript({ unlessCookies: ["a;b"] }));
  assert.throws(() => arrivalHeadScript({ unlessCookies: "gs_in" }));
  const s = arrivalHeadScript();
  assert.ok(!/\b(import|export)\b/.test(s));
  // The bound was 2000 while the head script only made the bounce
  // decision; #231 put the FedCM ask and the window watch in it, under
  // the kit owner's ruling, and the pin moved to fit - still a small
  // script, on purpose rather than by accident. #233 put the stand-down
  // in it (the page beginning its own navigation stands the held
  // bounce down and spends the try without a trip) and the pin moved
  // again, the same way. #235 put the landed stand-down in it (a
  // journey's landing is not a fresh arrival) and the token staging
  // (the going waits past the window's close for a sign-in whose token
  // already stands), and the pin moved again, the same way. #254 put
  // the page-answer stand-down in it (the page's own session read
  // answering signed-in - the signed-in control standing in the
  // document - stands the held going down at the moment it would
  // fire), and the pin moved again, the same way.
  assert.ok(s.length < 4000, String(s.length));
  assert.ok(!s.includes("__name"));
});

test("it stays in step with the check: same keys, so the check after it does not bounce again", async () => {
  const { w, gone, session } = win();
  run(arrivalHeadScript(), w);
  assert.equal(gone.length, 1);
  const log = [];
  const p = {
    origin: "https://product.example.test", async fetch() { throw new Error("no"); }, getCredential: null,
    frame() { log.push("frame"); return () => {}; }, addMessageListener: () => () => {}, every: () => () => {},
    here: "/boards", cookies: true, beforePaint: () => true,
    remember: { get: (k) => session.get(k) ?? null, set: (k, v) => session.set(k, v) },
    go: (a) => log.push("go " + a),
  };
  arrivalCheck(p).check({ returnTo: "/boards" });
  await new Promise((r) => setTimeout(r, 20));
  assert.ok(!log.some((l) => l.startsWith("go ")), log.join("|"));
});
