// Owner ruling 2026-12-02 (agents-policy DECISIONS.md "the admin account menu leads back Home from
// admin places"): on an admin surface the account menu lists Home first (Lucide house + the word
// Home), then Account, then each admin place, the current place marked (aria-current="page" and a
// visible mark). Home leads to the app's home, "/" unless the app says otherwise. On the regular app
// the menu is unchanged. ui-shared's half; the ui kits' halves stand in their own test folders.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { accountItems, accountControlHtml, UI_SHARED_CSS } from "../index.js";
import { launchBrowser } from "./browser.mjs";

const places = [{ name: "Ops", href: "/ops" }, { name: "Admin", href: "/admin" }, { name: "Outreach", href: "/outreach" }];
const labels = (items) => items.map((i) => i.label);

test("accountItems: on an admin surface, Home then Account then the places, the current place marked", () => {
  const items = accountItems({ adminPlaces: places, adminSurface: true, currentPath: "/admin" });
  assert.deepEqual(labels(items), ["Home", "Account", "Ops", "Admin", "Outreach"]);
  assert.equal(items[0].href, "/");
  assert.equal(items[0].home, true);
  assert.deepEqual(items.filter((i) => i.current).map((i) => i.label), ["Admin"]);
});

test("accountItems: the app may tell the kit it is an admin surface, or the kit derives it from the current path", () => {
  assert.deepEqual(labels(accountItems({ adminPlaces: places, adminSurface: true })), ["Home", "Account", "Ops", "Admin", "Outreach"]);
  assert.equal(accountItems({ adminPlaces: places, adminSurface: true }).some((i) => i.current), false, "no path, no mark");
  assert.deepEqual(labels(accountItems({ adminPlaces: places, currentPath: "/ops" })), ["Home", "Account", "Ops", "Admin", "Outreach"], "derived");
  assert.deepEqual(labels(accountItems({ adminPlaces: places, currentPath: "/ops/people?x=1#top" })), ["Home", "Account", "Ops", "Admin", "Outreach"], "a page under the place, query and hash ignored");
  assert.equal(accountItems({ adminPlaces: places, currentPath: "/ops/people" }).find((i) => i.current).label, "Ops");
  assert.deepEqual(labels(accountItems({ adminPlaces: places, currentPath: "/opsy" })), ["Account", "Ops", "Admin", "Outreach"], "/opsy is not under /ops");
  assert.deepEqual(labels(accountItems({ adminPlaces: places, currentPath: "/ops", adminSurface: false })), ["Account", "Ops", "Admin", "Outreach"], "the app's word wins");
});

test("accountItems: a regular page has no Home and no mark; the menu is unchanged", () => {
  for (const opts of [{}, { currentPath: "/" }, { currentPath: "/tasks" }, { adminSurface: false }]) {
    const items = accountItems({ adminPlaces: places, ...opts });
    assert.deepEqual(items, [{ href: "/account", label: "Account" }, { href: "/ops", label: "Ops" }, { href: "/admin", label: "Admin" }, { href: "/outreach", label: "Outreach" }]);
  }
});

test("accountItems: Home's href is '/' by default and configurable", () => {
  assert.equal(accountItems({ adminPlaces: places, adminSurface: true })[0].href, "/");
  assert.equal(accountItems({ adminPlaces: places, adminSurface: true, homeHref: "/app" })[0].href, "/app");
  assert.throws(() => accountItems({ adminPlaces: places, adminSurface: true, homeHref: "" }), /homeHref/);
});

test("accountControlHtml: Home is the Lucide house and the word; the current row carries aria-current; other rows are as before", () => {
  const html = accountControlHtml({ id: "acct", label: "Account", button: "X", items: accountItems({ adminPlaces: places, adminSurface: true, currentPath: "/ops", homeHref: "/app?a&b" }) });
  assert.match(html, /<li><a href="\/app\?a&amp;b"><svg [^>]*aria-hidden="true">.*<\/svg>Home<\/a><\/li>/);
  assert.match(html, /<path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"\/><path d="M3 10a2 2 0 0 1 \.709-1\.528l7-6a2 2 0 0 1 2\.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"\/>/, "Lucide house");
  assert.match(html, /<li><a href="\/account">Account<\/a><\/li><li><a href="\/ops" aria-current="page">Ops<\/a><\/li><li><a href="\/admin">Admin<\/a><\/li>/);
  assert.equal((html.match(/aria-current/g) || []).length, 1);
  assert.ok(html.indexOf("Home") < html.indexOf(">Account<") && html.indexOf(">Account<") < html.indexOf(">Ops<"), "order");
  assert.doesNotMatch(html, /class=|style=/, "the kit's data attributes only");
});

const CONTROL_JS = readFileSync(new URL("../account-control.js", import.meta.url), "utf8");

test("in Chromium: rows stay 44px, Home leads the list, the current row is visibly marked (390 and 1280)", async (t) => {
  const browser = await launchBrowser();
  if (!browser) { t.skip("no Chromium on this machine"); return; }
  t.after(() => browser.close());
  const body = accountControlHtml({ id: "acct", label: "Account", button: "X", items: accountItems({ adminPlaces: places, adminSurface: true, currentPath: "/admin" }) });
  const server = http.createServer((req, res) => {
    if (req.url === "/account-control.js") { res.setHeader("content-type", "text/javascript"); res.end(CONTROL_JS); return; }
    res.setHeader("content-type", "text/html");
    res.end(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${UI_SHARED_CSS} body { margin: 0; font: 16px sans-serif; } header { display: flex; justify-content: flex-end; padding: 0 8px; height: 56px; }</style></head><body><header>${body}</header><script type="module">import { wireAccountControls } from "/account-control.js"; wireAccountControls(document);</script></body></html>`);
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  for (const width of [390, 1280]) {
    const p = await browser.newPage({ viewport: { width, height: 400 } });
    await p.goto(`http://127.0.0.1:${server.address().port}/`);
    await p.click("[data-ak-account-button]");
    const rows = await p.evaluate(() => [...document.querySelectorAll("[data-ak-account-menu] a")].map((a) => {
      const r = a.getBoundingClientRect(); const s = getComputedStyle(a);
      const svg = a.querySelector("svg"); const sr = svg && svg.getBoundingClientRect();
      return { text: a.textContent, h: r.height, current: a.getAttribute("aria-current"), weight: s.fontWeight, shadow: s.boxShadow, svg: svg ? [sr.width, sr.height, sr.left >= r.left, sr.right <= r.right] : null, left: r.left, right: r.right };
    }));
    assert.deepEqual(rows.map((r) => r.text), ["Home", "Account", "Ops", "Admin", "Outreach"]);
    for (const r of rows) { assert.equal(r.h, 44, `${r.text} is a 44px row at ${width}`); assert.ok(r.left >= 0 && r.right <= width); }
    assert.ok(rows[0].svg && rows[0].svg[0] === 20 && rows[0].svg[1] === 20 && rows[0].svg[2] && rows[0].svg[3], "the house is 20px and inside its row");
    assert.equal(rows.filter((r) => r.svg).length, 1, "only Home has a glyph");
    const cur = rows[3]; const other = rows[2];
    assert.equal(cur.current, "page");
    assert.notEqual(cur.shadow, "none", "a visible mark that is not colour alone");
    assert.equal(other.shadow, "none");
    assert.ok(Number(cur.weight) > Number(other.weight), "and heavier text");
    if (process.env.AK_SHOTS) await p.screenshot({ path: `${process.env.AK_SHOTS}/admin-home-${width}.png` });
  }
});
