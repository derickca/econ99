// app-kit #177 and #178: signin-shared/test-rig.mjs reaches a chromium the app loads by another
// road, and the no-session seed can be stood down by a suite that models the arrival road.
//   #177: wrapChromium(chromium) applies the module's own launch wrap to a chromium the caller
//         hands over, so an app whose browser does not arrive as its own npm package
//         (RoadmapSpark #394: no packages at all, the fleet's home-folder copy loaded by path)
//         can put its actual browser under the rig. The module's own guarded import is unchanged.
//   #178: configureRig({ seedNoSession: false }) leaves the kit's no-session word unseeded,
//         honoured by prepareContext and by the launch wrap alike; the default stands, the word
//         seeded. The sign-out stand-in and the error-page fail-fast carry no switch: an answered
//         sign-out road is left alone by the stand-in's own rule, and the fail-fast matches the
//         kit's error words only, so each is inert in a suite that models the arrival road.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { launchBrowser } from "../../ui-shared/test/browser.mjs";

const rig = await import("../test-rig.mjs");

async function serve(t, handler) {
  const seen = [];
  const server = http.createServer((req, res) => { seen.push(req.method + " " + req.url); handler(req, res); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  return { origin: `http://127.0.0.1:${server.address().port}`, seen };
}

// A chromium that is not the module the rig imported: a launch that returns a browser whose
// contexts record what prepareContext does to them. Stands in for a browser an app loaded by
// another road (a path, the fleet's shared copy), where the rig's guarded import found nothing.
function standInChromium() {
  const contexts = [];
  const browser = {
    async newContext() {
      const calls = { initScripts: [], routes: [], listeners: [] };
      const context = {
        calls,
        async addInitScript(fn, arg) { calls.initScripts.push(arg); },
        async route(pattern, handler) { calls.routes.push(String(pattern)); },
        on(event, cb) { calls.listeners.push(event); },
        async newPage() { return { context }; },
      };
      contexts.push(context);
      return context;
    },
  };
  return { chromium: { launch: async () => browser }, contexts };
}

function bareContext() {
  const calls = { initScripts: [], routes: [], listeners: [] };
  return {
    calls,
    async addInitScript(fn, arg) { calls.initScripts.push(arg); },
    async route(pattern, handler) { calls.routes.push(String(pattern)); },
    on(event, cb) { calls.listeners.push(event); },
  };
}

test("wrapChromium puts a handed-over chromium under the rig (#177)", async () => {
  const { chromium, contexts } = standInChromium();
  assert.equal(rig.wrapChromium(chromium), chromium, "the same module comes back");
  assert.equal(chromium.__akTestRig, true, "the mark stands as the receipt that the wrap landed");
  const browser = await chromium.launch();
  const context = await browser.newContext();
  assert.equal(contexts.length, 1);
  assert.deepEqual(context.calls.initScripts, [rig.NO_SESSION_KEY], "the seed, through the handed-over launch");
  assert.equal(context.calls.routes.length, 1, "the sign-out stand-in");
  assert.ok(context.calls.routes[0].includes("sign-out"), context.calls.routes[0]);
  assert.deepEqual(context.calls.listeners, ["page"], "the fail-fast");
  const page = await browser.newPage();
  assert.equal(contexts.length, 2, "browser.newPage() is routed through a prepared context too");
  assert.deepEqual(contexts[1].calls.initScripts, [rig.NO_SESSION_KEY]);
  assert.equal(page.context, contexts[1]);
});

test("wrapChromium on a module already under the rig changes nothing, and the module's own import stands (#177)", async () => {
  const { chromium } = standInChromium();
  rig.wrapChromium(chromium);
  const launch = chromium.launch;
  assert.equal(rig.wrapChromium(chromium), chromium);
  assert.equal(chromium.launch, launch, "no second wrap is laid over the first");
  assert.equal(rig.wrapChromium(null), null, "nothing handed over, nothing wrapped");
  assert.equal(rig.wrapChromium(undefined), undefined);
  const own = await import("playwright-core");
  assert.equal(own.chromium.__akTestRig, true, "the guarded import still wraps the module it reaches, as before");
});

test("configureRig({ seedNoSession: false }) leaves the seed off in prepareContext; the word stands by default (#178)", async () => {
  rig.configureRig({ seedNoSession: false });
  try {
    const off = bareContext();
    await rig.prepareContext(off);
    assert.deepEqual(off.calls.initScripts, [], "no seed is laid");
    assert.equal(off.calls.routes.length, 1, "the sign-out stand-in still stands");
    assert.deepEqual(off.calls.listeners, ["page"], "the fail-fast still stands");
  } finally {
    rig.configureRig({ seedNoSession: true });
  }
  const on = bareContext();
  await rig.prepareContext(on);
  assert.deepEqual(on.calls.initScripts, [rig.NO_SESSION_KEY], "the seed is laid when the switch stands on");
});

test("a handed-over chromium honours the seed switch too (#177, #178)", async () => {
  const { chromium, contexts } = standInChromium();
  rig.wrapChromium(chromium);
  rig.configureRig({ seedNoSession: false });
  try {
    const browser = await chromium.launch();
    await browser.newContext();
    assert.deepEqual(contexts[0].calls.initScripts, [], "the wrap reads the same switch as prepareContext");
    assert.equal(contexts[0].calls.routes.length, 1);
    assert.deepEqual(contexts[0].calls.listeners, ["page"]);
  } finally {
    rig.configureRig({ seedNoSession: true });
  }
});

test("the launch wrap honours the seed switch on a real browser: stood down, a context holds no word (#178)", async (t) => {
  const browser = await launchBrowser();
  if (!browser) { t.skip("no Chromium on this machine"); return; }
  t.after(() => browser.close());
  const { origin } = await serve(t, (req, res) => { res.setHeader("content-type", "text/html"); res.end("<!doctype html><title>x</title><p>hi</p>"); });
  rig.configureRig({ seedNoSession: false });
  t.after(() => rig.configureRig({ seedNoSession: true }));
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(origin + "/");
  assert.equal(await page.evaluate((k) => sessionStorage.getItem(k), rig.NO_SESSION_KEY), null, "the arrival road is left to run: no word stands ahead of the walk");
  await context.close();
});
