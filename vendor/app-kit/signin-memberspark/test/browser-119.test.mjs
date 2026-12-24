// app-kit #119, #120: the page-side kit is one file a page can be served
// alone. signin-memberspark/browser.js holds createMemberSparkBrowserKit
// and the word shapes, imports nothing, and carries none of the server
// half (membership/, agents/, the client secret's roads). It is written
// by scripts/browser-kit.mjs (through browser-source.js) from memberspark.js's and arrival.js's own
// functions, so the popup and silent semantics still exist once; these
// tests fail until it is regenerated after a change to either.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import * as server from "../memberspark.js";
import { browserKitSource } from "../browser-source.js";

const FILE = new URL("../browser.js", import.meta.url);
const PRODUCT = "https://product.example.test";
const REDIRECT = PRODUCT + "/auth/memberspark/callback";
const text = () => readFileSync(FILE, "utf8");
// Loaded from a data: address, where any import of a sibling file fails.
const alone = () => import("data:text/javascript;base64," + Buffer.from(text()).toString("base64"));

test("browser.js is the generator's output, so it never drifts from the code the suite runs", () => {
  assert.equal(text(), browserKitSource(), "run node scripts/browser-kit.mjs to regenerate signin-memberspark/browser.js");
});

test("browser.js imports nothing and names none of the server half", () => {
  const src = text();
  assert.doesNotMatch(src, /^\s*import\b|\bimport\s*\(|\bfrom\s*["']/m);
  for (const server of ["createMembership", "createAgents", "clientSecret:", "createMemberSparkKit"]) assert.ok(!src.includes(server), server);
});

test("browser.js loaded alone gives the browser kit and the word shapes the server kit uses", async () => {
  const page = await alone();
  for (const name of ["POPUP_COMPLETE_TYPE", "POPUP_FAILED_TYPE", "POPUP_CANCELLED_TYPE", "SILENT_REQUIRED_TYPE", "SILENT_UNKNOWN_TYPE", "POPUP_WINDOW_NAME", "COMPLETED_COOKIE"]) {
    assert.equal(page[name], server[name], name);
  }
  assert.throws(() => page.createMemberSparkBrowserKit({ redirectUri: REDIRECT }), /clientId/);
  assert.throws(() => page.createMemberSparkBrowserKit({ clientId: "x" }), /redirectUri/);
});

// The same powers through both kits: the same window asked for, the
// same words heard, the same frame asked.
async function walk(createMemberSparkBrowserKit, words) {
  const seen = { opened: [], framed: [], done: [], out: [] };
  const listeners = [];
  const powers = {
    open: (url, name, features) => { seen.opened.push({ url, name, features }); return { closed: false }; },
    addMessageListener: (fn) => { listeners.push(fn); return () => listeners.splice(listeners.indexOf(fn), 1); },
    every: () => () => {},
    frame: (url) => { seen.framed.push(url); return () => {}; },
  };
  const kit = createMemberSparkBrowserKit({ clientId: "testproduct", redirectUri: REDIRECT });
  const pop = kit.forBrowser(powers);
  assert.equal(pop.signIn({ returnTo: "/deep/page", onDone: (p) => seen.done.push(p) }).mode, "popup");
  for (const fn of [...listeners]) fn({ origin: PRODUCT, data: { type: words.POPUP_COMPLETE_TYPE, returnTo: "/deep/page" } });
  kit.silentForBrowser(powers).checkSignedIn({ returnTo: "/here", onSignedOut: () => seen.out.push("out") });
  for (const fn of [...listeners]) fn({ origin: PRODUCT, data: { type: words.SILENT_REQUIRED_TYPE } });
  return seen;
}

test("browser.js's kit behaves as memberspark.js's: the pop-up, its completion, the silent check", async () => {
  const page = await alone();
  const a = await walk(page.createMemberSparkBrowserKit, page);
  const b = await walk(server.createMemberSparkBrowserKit, server);
  assert.deepEqual(a, b);
  assert.equal(new URL(a.opened[0].url).pathname, "/auth/memberspark/popup");
  assert.deepEqual(a.done, ["/deep/page"]);
  assert.equal(new URL(a.framed[0]).pathname, "/auth/memberspark/silent");
  assert.deepEqual(a.out, ["out"]);
});

test("browser.js's kit runs on a page's window: the context probe, the geometry, the completion marker", async () => {
  const page = await alone();
  const marker = Buffer.from(JSON.stringify({ returnTo: "/marked" })).toString("base64url");
  const opened = [];
  const win = {
    navigator: { userAgent: "test" }, matchMedia: () => ({ matches: false }), screen: { availWidth: 1000, availHeight: 800 },
    screenX: 0, screenY: 0, outerWidth: 1000, outerHeight: 800,
    document: { cookie: `${page.COMPLETED_COOKIE}=${marker}` },
    open: (url, name, features) => { opened.push(features); return { closed: false }; },
    addEventListener() {}, removeEventListener() {}, setInterval: () => 1, clearInterval() {},
  };
  globalThis.window = win;
  try {
    const kit = page.createMemberSparkBrowserKit({ clientId: "testproduct", redirectUri: REDIRECT });
    assert.equal(kit.signIn({ returnTo: "/x" }).mode, "popup");
    assert.match(opened[0], /left=260,top=80$/);
    const back = await new Promise((done) => { kit.resume({ onDone: done }); setTimeout(() => done("no marker read"), 200); });
    assert.equal(back, "/marked");
  } finally {
    delete globalThis.window;
  }
});

// #120: a page that shows initials loads ui-memberspark/initials.js, which
// is one file that imports nothing too, beside browser.js; browser.js does
// not carry it, so a sign-in page that shows no initials never ships it.
test("ui-memberspark/initials.js loads alone and gives what memberspark.js re-exports (#120)", async () => {
  const src = readFileSync(new URL("../../ui-memberspark/initials.js", import.meta.url), "utf8");
  assert.doesNotMatch(src, /^\s*import\b|\bimport\s*\(|\bfrom\s*["']/m);
  const initials = await import("data:text/javascript;base64," + Buffer.from(src).toString("base64"));
  for (const name of ["INITIALS_COMBOS", "DEFAULT_INITIALS_COMBO", "initialsSvg", "initialsPicker"]) {
    assert.equal(typeof initials[name], typeof server[name], name);
  }
  assert.deepEqual(initials.INITIALS_COMBOS, server.INITIALS_COMBOS);
  assert.equal(initials.initialsSvg("Aurora", "TP"), server.initialsSvg("Aurora", "TP"));
  assert.ok(!text().includes("INITIALS_COMBOS"), "browser.js leaves initials to their own file");
});

test("browser.js is a fraction of the server kit a page used to be served (#120)", () => {
  const size = (rel) => readFileSync(new URL(rel, import.meta.url)).length;
  const server = ["../memberspark.js", "../arrival.js", "../arrival-script.js", "../../membership/membership.js", "../../agents/agents.js", "../../ui-memberspark/initials.js"].reduce((n, f) => n + size(f), 0);
  assert.ok(size("../browser.js") * 3 < server, `browser.js ${size("../browser.js")} bytes against ${server}`);
});
