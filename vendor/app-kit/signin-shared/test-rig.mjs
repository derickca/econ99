// app-kit #172 (Testing reset M5): the one shared test-setup module for a suite that launches a real
// browser. An app imports it instead of copying it:
//
//   one line, before the suite launches its browser: import the app's copy of signin-shared/test-rig.mjs.
//
// Importing it is the whole act. It wraps playwright-core's chromium.launch (once per module), so
// every context a suite makes on a launched browser, whichever way it builds its pages, gets:
//
// 1. The live display stays out of the environment. A headless Chromium launched with DISPLAY or
//    WAYLAND_DISPLAY set can produce its first animation frame 30-100 s late, and Playwright waits
//    on frames (GallerySpark #1410).
//
// 2. The kit's no-session word. The rig has no MemberSpark centre and no session mark, so the
//    arrival head script (v1.8.0) bounces every first page through /auth/memberspark/arrive and
//    reloads it. Each context records the kit's own key in sessionStorage before any page script
//    (GallerySpark #1551). A test of the arrival check itself, where a returning person must be
//    signed in, does not import this module. A suite that models the arrival road itself - a fake
//    centre answering the silent ask, so the walk must make the ask and record the word as its
//    outcome - imports it and stands the seed alone down: configureRig({ seedNoSession: false })
//    (app-kit #178). The other stand-ins carry no switch: an answered sign-out road is left alone
//    by the stand-in's own rule, and the fail-fast matches the kit's error words only, so each is
//    inert in such a suite.
//
// 3. Sign out with no centre. The Account page posts to the kit's sign-out road; a rig holds no
//    MemberSpark client secret, so the road answers 500 and the session never ends. When the kit's
//    road fails with a 5xx, the context ends the session by the app's own road
//    (configureRig({ endSessionPath }), default better-auth's /api/auth/sign-out) and lands on the
//    home. An answered road (a suite with a fake centre of its own) is left alone.
//
// 4. Fail fast on the sign-in error page (GallerySpark #1556). A page whose title or h1 is "An
//    error has occurred" makes the suite's failure certain, and every wait after it runs out its
//    envelope. If the page still shows it after a short settle (AK_RIG_FAILFAST_SETTLE_MS, default
//    1500) the suite ends with exit 1 and the reason on stderr.
//
// Based on GallerySpark tests/e2e/browser/rig-browser.mjs (#1553). playwright-core is the app's own
// dev package; a suite that launches a browser has it. It is reached by a guarded import() (app-kit
// #75: no kit file imports a package outright), so an app that copies signin-shared and has no
// playwright-core can still run its other tests; with none there is no browser to set up. An app
// whose browser arrives by another road - no package of its own, the fleet's shared copy loaded by
// path (RoadmapSpark, app-kit #177) - hands the rig the chromium it loaded itself:
// wrapChromium(chromium) applies the same wrap to that module. The wrap marks the module
// (__akTestRig); the mark is the receipt that the wrap landed, where the guarded import would
// otherwise let a wrap that never arrived pass unseen.
let chromium = null;
try { ({ chromium } = await import("playwright-core")); } catch { /* no playwright-core here */ }

delete process.env.DISPLAY;
delete process.env.WAYLAND_DISPLAY;

// arrival.js's NO_SESSION_KEY; a test pins that the two stay the same.
export const NO_SESSION_KEY = "memberspark:arrival-no-session";

export const KIT_SIGN_OUT = /\/auth\/memberspark\/sign-out(\?|$)/;

const options = { endSessionPath: "/api/auth/sign-out", landing: "/", seedNoSession: true };

// The app's own road for ending a session, where the person lands after it, and whether the
// no-session word is seeded (it stands, unless a suite that models the arrival road itself says
// seedNoSession: false - app-kit #178).
export function configureRig(next = {}) {
  Object.assign(options, next);
  return { ...options };
}

export async function seedNoSession(context) {
  await context.addInitScript((key) => {
    try { window.sessionStorage.setItem(key, "1"); } catch (e) {}
  }, NO_SESSION_KEY);
  return context;
}

export async function standInForCentrelessSignOut(context) {
  await context.route(KIT_SIGN_OUT, async (route) => {
    const request = route.request();
    if (request.method() !== "POST") return route.continue();
    let res = null;
    try { res = await route.fetch({ maxRedirects: 0 }); } catch (e) { res = null; }
    if (res && res.status() < 500) return route.fulfill({ response: res });
    const origin = new URL(request.url()).origin;
    await context.request.post(origin + options.endSessionPath, { headers: { origin }, data: {} });
    return route.fulfill({ status: 303, headers: { location: origin + options.landing }, body: "" });
  });
  return context;
}

export const ERROR_PAGE_WORDS = "An error has occurred";

export function isErrorPage({ title = "", h1 = "" } = {}) {
  return title.trim() === ERROR_PAGE_WORDS || h1.trim() === ERROR_PAGE_WORDS;
}


const readHead = (page) =>
  page.evaluate(() => ({ title: document.title || "", h1: (document.querySelector("h1") || {}).textContent || "" })).catch(() => null);

export function failFastOnErrorPage(context) {
  const settle = Number(process.env.AK_RIG_FAILFAST_SETTLE_MS) || 1500;
  context.on("page", (page) => {
    page.on("domcontentloaded", async () => {
      if (page.parent && page.parent()) return;
      const url = page.url();
      const first = await readHead(page);
      if (!first || !isErrorPage(first)) return;
      await new Promise((r) => setTimeout(r, settle));
      if (page.url() !== url) return;
      const again = await readHead(page);
      if (!again || !isErrorPage(again)) return;
      process.stderr.write("RIG FAIL-FAST: " + url + " shows the error page \"" + ERROR_PAGE_WORDS + "\"; the suite cannot pass, so it ends now instead of waiting out its envelope.\n", () => process.exit(1));
    });
  });
  return context;
}

// Every context a launched browser makes gets the stand-ins and the fail-fast; the seed too,
// unless the suite stood it down (configureRig({ seedNoSession: false })).
export function prepareContext(context) {
  const seeded = options.seedNoSession ? seedNoSession(context) : Promise.resolve(context);
  return seeded.then(standInForCentrelessSignOut).then(failFastOnErrorPage);
}

// Put a chromium under the rig: every browser it launches makes its contexts through
// prepareContext. The module calls this on the playwright-core it imports itself, above; an app
// whose browser arrives by another road calls it with the chromium it loaded (app-kit #177).
// A module already under the rig - or nothing a launch could be wrapped on - is returned as it
// stands: the wrap is once per module, and the __akTestRig mark is the receipt that it landed.
export function wrapChromium(chromium) {
  if (!chromium || typeof chromium.launch !== "function" || chromium.__akTestRig) return chromium;
  const launch = chromium.launch.bind(chromium);
  chromium.launch = async (...args) => {
    const browser = await launch(...args);
    const newContext = browser.newContext.bind(browser);
    browser.newContext = async (...a) => prepareContext(await newContext(...a));
    // browser.newPage() makes a context of its own, past newContext on the instance: route it through.
    browser.newPage = async (...a) => (await browser.newContext(...a)).newPage();
    return browser;
  };
  chromium.__akTestRig = true;
  return chromium;
}

wrapChromium(chromium);
