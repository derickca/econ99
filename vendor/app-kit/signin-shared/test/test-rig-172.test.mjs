// app-kit #172 (Testing reset M5): signin-shared/test-rig.mjs, the one shared test-setup module for a
// suite that launches a real browser. Importing it is the whole act. It does three things (and a
// fourth, the fail-fast on the kit's error page), each checked here in a real Chromium:
//   1. the live display (DISPLAY, WAYLAND_DISPLAY) stays out of the environment (GallerySpark #1410);
//   2. every browser context records the kit's no-session word before any page script (GallerySpark #1551);
//   3. sign out with no centre: when the kit's sign-out road fails with a 5xx the context ends the
//      session by the app's own road and lands on the home (GallerySpark #1530); an answered road is
//      left alone.
// Based on GallerySpark tests/e2e/browser/rig-browser.mjs (#1553). Each case runs a throwaway local
// server; no network.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { launchBrowser } from "../../ui-shared/test/browser.mjs";

process.env.DISPLAY = ":0";
process.env.WAYLAND_DISPLAY = "wayland-0";
const rig = await import("../test-rig.mjs");

async function serve(t, handler) {
  const seen = [];
  const server = http.createServer((req, res) => { seen.push(req.method + " " + req.url); handler(req, res); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  return { origin: `http://127.0.0.1:${server.address().port}`, seen };
}

test("importing the rig removes the live display from the environment", () => {
  assert.equal(process.env.DISPLAY, undefined);
  assert.equal(process.env.WAYLAND_DISPLAY, undefined);
});

test("the no-session key is the kit's own word", async () => {
  const { readFileSync } = await import("node:fs");
  const arrival = readFileSync(new URL("../../signin-memberspark/arrival.js", import.meta.url), "utf8");
  assert.ok(arrival.includes(`"${rig.NO_SESSION_KEY}"`), "arrival.js names the key the rig seeds");
});

test("every context a suite makes on a launched browser holds the no-session word before any page script", async (t) => {
  const browser = await launchBrowser();
  if (!browser) { t.skip("no Chromium on this machine"); return; }
  t.after(() => browser.close());
  const { origin } = await serve(t, (req, res) => { res.setHeader("content-type", "text/html"); res.end("<!doctype html><title>x</title><p>hi</p>"); });
  for (const make of [() => browser.newContext(), async () => { const c = await browser.newContext({ viewport: { width: 390, height: 600 } }); return c; }]) {
    const context = await make();
    const page = await context.newPage();
    await page.goto(origin + "/");
    assert.equal(await page.evaluate((k) => sessionStorage.getItem(k), rig.NO_SESSION_KEY), "1");
    await context.close();
  }
  const bare = await browser.newPage();
  await bare.goto(origin + "/");
  assert.equal(await bare.evaluate((k) => sessionStorage.getItem(k), rig.NO_SESSION_KEY), "1", "browser.newPage() too");
});

test("sign out with no centre: a 5xx from the kit's road ends the session by the app's own road and lands on the home", async (t) => {
  const browser = await launchBrowser();
  if (!browser) { t.skip("no Chromium on this machine"); return; }
  t.after(() => browser.close());
  const { origin, seen } = await serve(t, (req, res) => {
    if (req.url === "/auth/memberspark/sign-out" && req.method === "POST") { res.statusCode = 500; res.end("no centre"); return; }
    if (req.url === "/api/auth/sign-out" && req.method === "POST") { res.setHeader("set-cookie", "session=; Max-Age=0; Path=/"); res.end("{}"); return; }
    res.setHeader("content-type", "text/html");
    res.end(req.url === "/account"
      ? `<!doctype html><title>Account</title><form method="post" action="/auth/memberspark/sign-out"><button>Sign out</button></form>`
      : `<!doctype html><title>Home</title><p id="home">home</p>`);
  });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(origin + "/account");
  await page.click("button");
  await page.waitForSelector("#home");
  assert.equal(new URL(page.url()).pathname, "/");
  assert.ok(seen.includes("POST /api/auth/sign-out"), "the session was ended by the app's own road: " + seen.join(", "));
  await context.close();
});

test("sign out with no centre: a road that answers is left alone", async (t) => {
  const browser = await launchBrowser();
  if (!browser) { t.skip("no Chromium on this machine"); return; }
  t.after(() => browser.close());
  const { origin, seen } = await serve(t, (req, res) => {
    if (req.url === "/auth/memberspark/sign-out" && req.method === "POST") { res.statusCode = 303; res.setHeader("location", "/signed-out"); res.end(); return; }
    res.setHeader("content-type", "text/html");
    res.end(req.url === "/account"
      ? `<!doctype html><form method="post" action="/auth/memberspark/sign-out"><button>Sign out</button></form>`
      : `<!doctype html><p id="out">out</p>`);
  });
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(origin + "/account");
  await page.click("button");
  await page.waitForSelector("#out");
  assert.equal(new URL(page.url()).pathname, "/signed-out");
  assert.ok(!seen.includes("POST /api/auth/sign-out"), seen.join(", "));
  await context.close();
});

test("the sign-out stand-in's own road is the app's to name", async (t) => {
  const browser = await launchBrowser();
  if (!browser) { t.skip("no Chromium on this machine"); return; }
  t.after(() => browser.close());
  const { origin, seen } = await serve(t, (req, res) => {
    if (req.url === "/auth/memberspark/sign-out") { res.statusCode = 502; res.end(); return; }
    if (req.url === "/my/end-session") { res.end("{}"); return; }
    res.setHeader("content-type", "text/html");
    res.end(req.url === "/account" ? `<!doctype html><form method="post" action="/auth/memberspark/sign-out"><button>Sign out</button></form>` : `<!doctype html><p id="home">home</p>`);
  });
  rig.configureRig({ endSessionPath: "/my/end-session" });
  t.after(() => rig.configureRig({ endSessionPath: "/api/auth/sign-out" }));
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(origin + "/account");
  await page.click("button");
  await page.waitForSelector("#home");
  assert.ok(seen.includes("POST /my/end-session"), seen.join(", "));
  await context.close();
});

test("the sign-in error page is told apart from any other page", () => {
  assert.equal(rig.isErrorPage({ title: "An error has occurred" }), true);
  assert.equal(rig.isErrorPage({ h1: " An error has occurred " }), true);
  assert.equal(rig.isErrorPage({ title: "Albums", h1: "Albums" }), false);
  assert.equal(rig.isErrorPage(), false);
});
