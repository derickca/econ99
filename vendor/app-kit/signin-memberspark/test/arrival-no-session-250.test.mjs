// app-kit #250 (EV-SIGN-9): the centre's 'no session' answer is kept per
// browser (localStorage) for 24 h, not per tab, so a signed-out visitor's
// second tab paints without leaving the origin. The per-tab bounce memo
// stays in sessionStorage. A sign-in or sign-out word clears the answer;
// missing or corrupt storage falls back to the per-tab behaviour.
// Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalHeadScript, windowPowers } from "../arrival.js";

const N = "memberspark:arrival-no-session";
const K = "memberspark:arrival-bounced";
const DAY = 24 * 60 * 60 * 1000;
const store = (m = new Map()) => ({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); } });

function tab({ local = new Map(), session = new Map(), localThrows = false, nowMs = 100 } = {}) {
  const gone = [];
  const ls = store(local);
  const w = {
    location: { origin: "https://product.example.test", pathname: "/boards", search: "", hash: "", assign: (a) => gone.push(a) },
    navigator: { cookieEnabled: true },
    sessionStorage: store(session),
    document: { cookie: "", referrer: "https://elsewhere.example.test/" },
    performance: { now: () => nowMs, getEntriesByType: (t) => (t === "paint" ? [] : [{ type: "navigate" }]) },
  };
  if (localThrows) Object.defineProperty(w, "localStorage", { get() { throw new Error("blocked"); } });
  else w.localStorage = ls;
  w.self = w; w.top = w;
  return { w, gone, local, session };
}
const run = (script, w) => new Function("window", "Date", script).call(w, w, w.Date || Date);
const withNow = (w, t) => { w.Date = Object.assign(function () {}, { now: () => t }); return w; };

test("a second tab in the same browser within 24 h paints without leaving the origin", () => {
  const local = new Map([[N, String(1_000_000)]]);
  const { w, gone, session } = tab({ local });
  run(arrivalHeadScript(), withNow(w, 1_000_000 + DAY - 1));
  assert.equal(gone.length, 0);
  assert.equal(session.get(K), undefined, "no bounce mark is spent either");
});

test("after 24 h the memo is dropped and exactly one bounce happens", () => {
  const local = new Map([[N, String(1_000_000)]]);
  const { w, gone } = tab({ local });
  withNow(w, 1_000_000 + DAY);
  run(arrivalHeadScript(), w);
  assert.equal(gone.length, 1);
  assert.equal(local.has(N), false, "the stale memo is cleared");
  run(arrivalHeadScript(), w);
  assert.equal(gone.length, 1, "the per-tab bounce memo still stops a second bounce in the tab");
});

test("corrupt, future or unreadable storage falls back to today's behaviour without throwing", () => {
  for (const v of ["garbage", "", "1e999x", String(9e15)]) {
    const { w, gone } = tab({ local: new Map([[N, v]]) });
    withNow(w, 5_000_000);
    run(arrivalHeadScript(), w);
    assert.equal(gone.length, 1, JSON.stringify(v));
  }
  const blocked = tab({ localThrows: true });
  run(arrivalHeadScript(), withNow(blocked.w, 5_000_000));
  assert.equal(blocked.gone.length, 1, "no localStorage: the bounce decision is today's");
  const old = tab({ session: new Map([[N, "1"]]), localThrows: true });
  run(arrivalHeadScript(), withNow(old.w, 5_000_000));
  assert.equal(old.gone.length, 0, "a per-tab 'no session' still stands");
});

function pagePowers({ localThrows = false, nowMs = 2_000_000 } = {}) {
  const local = new Map(), session = new Map(), listeners = [];
  const win = {
    location: { origin: "https://product.example.test", pathname: "/", search: "", hash: "", assign() {} },
    navigator: { cookieEnabled: true },
    sessionStorage: store(session), document: {},
    addEventListener: (t, f) => { if (t === "message") listeners.push(f); }, removeEventListener() {}, setInterval() {}, clearInterval() {}, fetch() {},
  };
  if (localThrows) Object.defineProperty(win, "localStorage", { get() { throw new Error("blocked"); } });
  else win.localStorage = store(local);
  const realNow = Date.now; Date.now = () => nowMs;
  try { return { p: windowPowers(win), local, session, say: (type, origin = win.location.origin) => listeners.forEach((f) => f({ origin, data: { type } })) }; } finally { Date.now = realNow; }
}

test("the check keeps its 'no session' in localStorage with the time, and reads it back for 24 h", () => {
  const { p, local, session } = pagePowers();
  p.remember.set(N, "1");
  assert.ok(Number(local.get(N)) > 0);
  assert.equal(session.has(N), false);
  assert.equal(p.remember.get(N), "1");
  local.set(N, String(Date.now() - DAY - 1));
  assert.ok(!p.remember.get(N), "past 24 h it reads as none");
  p.remember.set(K, "9");
  assert.equal(session.get(K), "9", "the bounce memo stays per tab");
  assert.equal(local.has(K), false);
});

test("a sign-in or sign-out word clears the memo; another origin's word does not", () => {
  for (const type of ["memberspark:sign-in-complete", "memberspark:sign-out-complete"]) {
    const { p, local, say } = pagePowers();
    p.remember.set(N, "1");
    say(type, "https://evil.example.test");
    assert.ok(local.has(N), "foreign origin ignored");
    say("memberspark:sign-in-required");
    assert.ok(local.has(N), "the no-session word itself does not clear it");
    say(type);
    assert.equal(local.has(N), false, type);
  }
});

test("blocked localStorage falls back to the tab's sessionStorage without throwing", () => {
  const { p, session, say } = pagePowers({ localThrows: true });
  p.remember.set(N, "1");
  assert.equal(session.get(N), "1");
  assert.equal(p.remember.get(N), "1");
  say("memberspark:sign-in-complete");
  assert.ok(!p.remember.get(N));
});

// A sign-in on this site that tells no word to the page (a full-page
// journey, a session cookie already standing) still ends the memo.
test("the head script clears the memo where the landed or a session cookie stands", () => {
  for (const [cookie, opts] of [["app_ms_landed=1", {}], ["app_sess=abc", { unlessCookies: ["app_sess"] }]]) {
    const local = new Map([[N, String(1_000_000)]]);
    const { w, gone } = tab({ local });
    w.document.cookie = cookie;
    run(arrivalHeadScript(opts), withNow(w, 1_000_500));
    assert.equal(gone.length, 0, cookie);
    assert.equal(local.has(N), false, cookie);
  }
});

test("the head script stays under its 4000-character cap", () => {
  assert.ok(arrivalHeadScript({ unlessCookies: ["app_sess"] }).length < 4000);
});

test("a sign-in the check tells ends the memo", async () => {
  const { arrivalCheck } = await import("../arrival.js");
  const { p, local } = pagePowers();
  p.remember.set(N, "1");
  p.landed = true;
  const told = [];
  arrivalCheck(p).check({ onSignedIn: () => told.push("in") });
  assert.deepEqual(told, ["in"]);
  assert.equal(local.has(N), false);
});
