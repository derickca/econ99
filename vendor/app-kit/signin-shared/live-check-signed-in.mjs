// Live check, signed in (agents-policy, the app-kit standard's AK-4;
// app-kit #174). The signed-in sibling of scripts/live-check.mjs.
//
// Runs right after a deploy, against the live site, in a real Chrome, at
// phone width, signed in - where the live check is signed out. It judges
// correctness only, exactly AK-4's three points:
//   1. the account control is visible on the signed-in home;
//   2. its menu opens on a real click;
//   3. the admin places the menu names are reachable.
// Timing is not judged here: the signed-in measures belong to the Login
// Review round and its budgets (timing/timing.mjs), and a slow page never
// fails a deploy (the owner's ruling of 2026-12-02). There are no warnings
// in this check: each judgement passes or fails, and any failure exits 1.
//
// THE SESSION HAND-OVER. This script never signs anyone in, by any road -
// the same line the live check draws for itself. A deploy job hands it a
// session that already stands, through one environment variable:
//
//   AK_LIVE_CHECK_SESSION_FILE - the path of a file holding the session
//   cookie for the app being checked. The file holds either a Cookie
//   header value ("app_session=...; other=..."), or JSON: one
//   {"name": "...", "value": "..."}, a {"cookies": [...]} of those, or a
//   bare list of those. Only the name and value of each cookie are read,
//   and every cookie is set on the app's own origin. The value is never
//   logged, printed or written anywhere: the file is read once, and no
//   output of this script carries it.
//
// Which road fills the file is not this script's to choose (app-kit #174
// names the candidates: Login Review's passkey road extended to deploys,
// an app minting a session for a standing test account, the centre issuing
// a short-lived one). Until a road is ruled, the file is filled by
// whatever road the app's deploy already lawfully holds; the check judges
// the same whichever fills it. One app per run is the shape a deploy uses:
// the file names one app's session, so the run names its one app.
//
// A run handed no file, an unreadable file, or a file whose cookie does
// not stand - the loaded home reads signed out, or carries no account
// control at all - fails with that named plainly, before any judgement is
// passed on the surface. The session's person must hold admin places: the
// third judgement judges the places the menu names, and a person with
// none stands the plain account link, which fails it (below).
//
// THE MENU'S SHAPE (ui-memberspark's accountMenuHtml; agents-policy
// DECISIONS.md 2026-11-30 and 2026-12-02): the rows stand in one order -
// on an admin surface a Home row leads, then the Account row, then the
// person's admin places. The places judged here are every row after the
// Account row. Each is followed, and each must answer under 400: an Ops
// surface answers the ordinary 404 to a non-holder, so a 404 is the
// failure this judgement exists to catch - the cookie stood for the home
// but the place does not know its holder.
//
// The two selectors are timing/timing.mjs's SIGNED_IN_SELECTOR and
// SIGNED_OUT_SELECTOR, copied: this file stands in signin-shared/, which
// an app copies without timing/, and a test pins the copies equal
// (signin-shared/test/live-check-signed-in-174.test.mjs) - the shape
// test-rig.mjs keeps for NO_SESSION_KEY. The app table is
// scripts/live-check.mjs's APPS, copied for the same reason and pinned
// the same way.
//
// The live display stays out of the environment, the lesson test-rig.mjs
// records (GallerySpark #1410): a headless Chromium launched with DISPLAY
// or WAYLAND_DISPLAY set can produce its first frame tens of seconds late.
//
// Usage: AK_LIVE_CHECK_SESSION_FILE=<file> node signin-shared/live-check-signed-in.mjs [--json] <app-or-url>
//   --json   the result as one JSON object on stdout (the human lines go to stderr)
// A name that starts with http(s):// is taken as the app's origin; a named
// app is one of the table's. Exit 0 when the app passes all three
// judgements, 1 otherwise.
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The rig's lesson, above: the live display stays out of the environment.
delete process.env.DISPLAY;
delete process.env.WAYLAND_DISPLAY;

// playwright-core by guarded import, as test-rig.mjs reaches it (app-kit
// #75: no kit file imports a package outright): an app that copies
// signin-shared without the package gets the named failure at the launch
// step, not an import error it cannot read.
let chromium = null;
try { ({ chromium } = await import("playwright-core")); } catch { /* named at the launch step */ }

// timing/timing.mjs's selectors, copied; the test named in the header pins them equal.
export const SIGNED_IN_SELECTOR = "[data-ak-account-button], [data-ms-account-in]";
export const SIGNED_OUT_SELECTOR = "[data-ak-account-signin], [aria-label*=\"Sign in\" i]";

export const SESSION_FILE_ENV = "AK_LIVE_CHECK_SESSION_FILE";

// scripts/live-check.mjs's APPS, copied; the test named in the header pins the two tables.
export const APPS = {
  memberspark: { url: "https://memberspark.ca/", signIn: true },
  grabaspot: { url: "https://grabaspot.org/", signIn: true },
  galleryspark: { url: "https://galleryspark.ca/", signIn: true },
  societyspark: { url: "https://societyspark.ca/", signIn: true },
  roadmapspark: { url: "https://roadmap.memberspark.ca/", signIn: true },
  tasksparkle: { url: "https://tasksparkle.com/", signIn: true },
  certifiable: { url: "https://certifiable.media/", signIn: true, ownLook: true },
  litfish: { url: "https://lit.fish/", signIn: true, ownLook: true },
  actuallyfree: { url: "https://actually-free.com/", signIn: false, ownLook: true },
};

export const JUDGE_CONTROL = "the account control is visible on the signed-in home";
export const JUDGE_MENU = "the account menu opens on a real click";
export const JUDGE_PLACES = "the admin places the account menu names are reachable";
const JUDGEMENTS = [JUDGE_CONTROL, JUDGE_MENU, JUDGE_PLACES];

// The hand-over file's shapes, and nothing else: a Cookie header value, or
// JSON naming the cookies. Returns [{ name, value }]. A fault is an Error
// whose message names the shape's fault, never a value the file holds.
export function parseSessionCookies(text) {
  const raw = String(text).trim();
  if (!raw) throw new Error("the file is empty");
  if (raw.startsWith("{") || raw.startsWith("[")) {
    let data;
    try { data = JSON.parse(raw); } catch { throw new Error("the file opens as JSON and does not parse as JSON"); }
    const list = Array.isArray(data) ? data : (data && Array.isArray(data.cookies) ? data.cookies : [data]);
    const out = [];
    for (const c of list) {
      if (!c || typeof c.name !== "string" || !c.name || typeof c.value !== "string" || !c.value) {
        throw new Error("a cookie in the file carries no name or no value");
      }
      out.push({ name: c.name, value: c.value });
    }
    if (!out.length) throw new Error("the file names no cookie");
    return out;
  }
  const out = [];
  for (const part of raw.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const name = part.slice(0, eq).trim();
    const value = part.slice(eq + 1).trim();
    if (name && value) out.push({ name, value });
  }
  if (!out.length) throw new Error("the file holds no cookie: no name=value pair stands in it");
  return out;
}

async function launch() {
  for (const opts of [{ channel: "chrome" }, {}]) {
    try { return await chromium.launch(opts); } catch (e) { if (opts.channel !== "chrome") throw e; }
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const args = process.argv.slice(2);
  let json = false;
  const names = [];
  for (const a of args) {
    if (a === "--json") json = true;
    else names.push(a);
  }
  const log = json ? console.error : console.log;

  if (!names.length) {
    log(`live-check-signed-in: FAIL no app named: the run names its one app, the one the session file belongs to`);
    process.exit(1);
  }
  const file = process.env[SESSION_FILE_ENV];
  if (!file) {
    log(`live-check-signed-in: FAIL ${SESSION_FILE_ENV} is not set: no session is handed over, and this check never signs in itself`);
    process.exit(1);
  }
  let cookies = null;
  try {
    cookies = parseSessionCookies(readFileSync(file, "utf8"));
  } catch (e) {
    log(`live-check-signed-in: FAIL the session file handed over by ${SESSION_FILE_ENV} does not stand: ${String(e.message || e)}`);
    process.exit(1);
  }
  if (!chromium) {
    log(`live-check-signed-in: FAIL playwright-core is not on this machine: the check runs in a real Chrome, as the live check does`);
    process.exit(1);
  }

  const browser = await launch();
  let failed = 0;
  const result = { apps: {} };
  for (const name of names) {
    const isUrl = /^https?:\/\//.test(name);
    const app = isUrl ? { url: name, signIn: true } : APPS[name];
    if (!app) { log(`${name}: FAIL unknown app`); failed++; result.apps[name] = { ok: false, lines: [] }; continue; }
    if (!app.signIn) {
      log(`${name}: FAIL ${name} carries no sign-in by decision: the signed-in check does not apply`);
      failed++;
      result.apps[name] = { ok: false, lines: [] };
      continue;
    }
    const lines = [];
    const say = (ok, judgement, detail) => {
      lines.push({ judgement, ok, detail: detail || "" });
      log(`${name}: ${ok ? "PASS" : "FAIL"} ${judgement}${detail ? ` - ${detail}` : ""}`);
    };
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      await context.addCookies(cookies.map((c) => ({ name: c.name, value: c.value, url: app.url })));
      const page = await context.newPage();
      let homeStatus = null;
      let homeError = null;
      try {
        const res = await page.goto(app.url, { waitUntil: "load", timeout: 20000 });
        homeStatus = res ? res.status() : null;
      } catch (e) { homeError = String(e).split("\n")[0].slice(0, 140); }
      if (homeError || homeStatus === null || homeStatus >= 400) {
        const why = homeError || `the home answers ${homeStatus}`;
        say(false, JUDGE_CONTROL, `the home does not load: ${why}`);
        say(false, JUDGE_MENU, "not reached: the home does not load");
        say(false, JUDGE_PLACES, "not reached: the home does not load");
      } else {
        // The arrival road may take a moment to settle the account control
        // onto the page; wait for either control, signed in or out.
        await page.waitForFunction(
          (sels) => sels.some((s) => document.querySelector(s)),
          [SIGNED_IN_SELECTOR, SIGNED_OUT_SELECTOR],
          { timeout: 10000 }
        ).catch(() => {});
        const standing = await page.evaluate(
          (sels) => ({ signedIn: !!document.querySelector(sels[0]), signedOut: !!document.querySelector(sels[1]) }),
          [SIGNED_IN_SELECTOR, SIGNED_OUT_SELECTOR]
        );
        if (!standing.signedIn) {
          const why = standing.signedOut
            ? "the handed-over session does not stand on this origin: the home reads signed out, and this check never signs in itself"
            : "no account control stands on the home: the handed-over session does not stand, or the page carries no control";
          say(false, JUDGE_CONTROL, why);
          say(false, JUDGE_MENU, "not reached: the session does not stand");
          say(false, JUDGE_PLACES, "not reached: the session does not stand");
        } else {
          // 1. The control is visible.
          const visible = await page.locator(SIGNED_IN_SELECTOR).first().isVisible().catch(() => false);
          say(visible, JUDGE_CONTROL, visible ? "" : "the signed-in control stands in the page but is not visible");

          // 2. The menu opens on a real click.
          const button = page.locator("[data-ak-account-button]").first();
          const hasButton = (await button.count()) > 0;
          let menuOpen = false;
          if (!hasButton) {
            say(false, JUDGE_MENU, "the account control is the plain link: it has no menu (the session's person must hold admin places)");
          } else {
            let clickError = null;
            try { await button.click({ timeout: 5000 }); } catch (e) { clickError = String(e).split("\n")[0].slice(0, 140); }
            if (clickError) {
              say(false, JUDGE_MENU, `the click does not land: ${clickError}`);
            } else {
              await page.waitForTimeout(300);
              const expanded = await button.getAttribute("aria-expanded").catch(() => null);
              const menuVisible = await page.locator("[data-ak-account-menu]").first().isVisible().catch(() => false);
              menuOpen = expanded === "true" && menuVisible;
              say(menuOpen, JUDGE_MENU, menuOpen ? "" : `aria-expanded reads ${expanded === null ? "nothing" : expanded} and the menu is ${menuVisible ? "visible" : "not visible"} after the click`);
            }
          }

          // 3. The places the menu names are reachable. The rows stand in
          // the page whether or not the menu opened, so they are read from
          // it either way: the naming is the menu's, the reaching is a
          // following of each row's own address.
          const rows = await page.evaluate(() =>
            [...document.querySelectorAll("[data-ak-account-menu] a")].map((a) => ({ text: (a.textContent || "").trim(), href: a.href }))
          ).catch(() => []);
          let places = rows;
          if (places.length && places[0].text === "Home") places = places.slice(1);
          places = places.slice(1); // the Account row; what remains is the places
          if (!places.length) {
            say(false, JUDGE_PLACES, "the account menu names no admin place (the session's person must hold admin places)");
          } else {
            const bad = [];
            const good = [];
            for (const p of places) {
              let status = null;
              try {
                const r = await page.goto(p.href, { waitUntil: "load", timeout: 20000 });
                status = r ? r.status() : null;
              } catch { status = null; }
              if (status === null || status >= 400) bad.push(`${p.text || p.href} (${status === null ? "no answer" : `answers ${status}`})`);
              else good.push(`${p.text || p.href} ${status}`);
            }
            if (bad.length) say(false, JUDGE_PLACES, `not reachable: ${bad.join(", ")}`);
            else say(true, JUDGE_PLACES, good.join(", "));
          }
        }
      }
    } catch (e) {
      const why = String(e).split("\n")[0].slice(0, 140);
      for (const j of JUDGEMENTS) {
        if (!lines.some((l) => l.judgement === j)) say(false, j, `the check itself stopped: ${why}`);
      }
    }
    await context.close();
    const ok = lines.length === JUDGEMENTS.length && lines.every((l) => l.ok);
    if (!ok) failed++;
    log(ok ? `${name}: ok (signed in)` : `${name}: FAIL - ${lines.filter((l) => !l.ok).map((l) => l.judgement).join("; ")}`);
    result.apps[name] = { url: app.url, ok, lines };
  }
  await browser.close();
  result.failed = failed;
  if (json) console.log(JSON.stringify(result, null, 1));
  process.exit(failed ? 1 : 0);
}
