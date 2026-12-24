// app-kit #149: the bounce's mark lived as long as the tab, so a restored
// or long-open tab never went top-level again. The mark now carries the
// time of the bounce; a reload, or an arrival from outside the site, once
// a minute has passed, spends it afresh. The bounce's own return (seconds
// later) and a move between the site's own pages never re-arm it.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalCheck, windowPowers } from "../arrival.js";
import { APP_ROUTES } from "../handle.js";

const PRODUCT = "https://product.example.test";
const KEY = "memberspark:arrival-bounced";
const MINUTE = 60000;

function powers({ session = new Map(), now = 1_000_000, fresh } = {}) {
  const log = [];
  let hear = null;
  return {
    log, session,
    origin: PRODUCT,
    async fetch() { throw new Error("no FedCM here"); },
    getCredential: null,
    frame() { queueMicrotask(() => hear && hear({ origin: PRODUCT, data: { type: "memberspark:sign-in-required" } })); return () => {}; },
    addMessageListener(fn) { hear = fn; return () => { hear = null; }; },
    every() { return () => {}; },
    here: "/boards", cookies: true,
    remember: { get: (k) => session.get(k) ?? null, set: (k, v) => { session.set(k, v); } },
    go: (address) => log.push("go " + address),
    beforePaint: () => true,
    now: () => now,
    ...(fresh === undefined ? {} : { fresh: () => fresh }),
  };
}

function check(p) {
  return new Promise((done) => {
    const realGo = p.go;
    p.go = (address) => { realGo(address); done("went"); };
    arrivalCheck(p).check({ returnTo: "/boards", onSignedIn: () => done("signed-in"), onSignedOut: () => done("signed-out"), onNoAnswer: () => done("no-answer") });
  });
}

test("a bounce spent over a minute ago is re-armed by a fresh arrival: the page goes top-level again", async () => {
  const session = new Map([[KEY, "1000000"]]);
  const p = powers({ session, now: 1_000_000 + MINUTE, fresh: true });
  assert.equal(await check(p), "went");
  assert.equal(session.get(KEY), String(1_000_000 + MINUTE), "the new bounce is kept with its time");
});

test("a spent bounce stays spent inside the minute (the bounce's own return), and where the arrival is not fresh", async () => {
  for (const shape of [{ now: 1_000_000 + MINUTE - 1, fresh: true }, { now: 1_000_000 + 10 * MINUTE, fresh: false }, { now: 1_000_000 + 10 * MINUTE }]) {
    const p = powers({ session: new Map([[KEY, "1000000"]]), ...shape });
    assert.equal(await check(p), "signed-out", JSON.stringify(shape));
    assert.ok(!p.log.some((l) => l.startsWith("go ")), JSON.stringify(shape));
  }
});

test("a mark an older kit left (no time in it) counts as long spent", async () => {
  const p = powers({ session: new Map([[KEY, "1"]]), fresh: true });
  assert.equal(await check(p), "went");
});

test("the bounce loop stays guarded: after the re-armed bounce, the return finds it spent", async () => {
  const session = new Map([[KEY, "1000000"]]);
  await check(powers({ session, now: 1_000_000 + MINUTE, fresh: true }));
  const back = powers({ session, now: 1_000_000 + MINUTE + 3000, fresh: true });
  assert.equal(await check(back), "signed-out");
  assert.ok(!back.log.some((l) => l.startsWith("go ")));
});

test("the window says fresh for a reload, and for an arrival from outside the site; not for the site's own pages", () => {
  const win = (type, referrer) => ({
    location: { origin: PRODUCT, pathname: "/", search: "", hash: "" },
    navigator: { cookieEnabled: true }, sessionStorage: new Map(),
    document: { referrer }, performance: { getEntriesByType: () => [{ type }] },
  });
  const fresh = (type, referrer) => windowPowers(win(type, referrer)).fresh();
  assert.equal(fresh("reload", PRODUCT + "/a"), true);
  assert.equal(fresh("navigate", ""), true);
  assert.equal(fresh("navigate", "https://elsewhere.example/x"), true);
  assert.equal(fresh("navigate", PRODUCT + "/other"), false);
  assert.equal(fresh("back_forward", ""), false);
});
