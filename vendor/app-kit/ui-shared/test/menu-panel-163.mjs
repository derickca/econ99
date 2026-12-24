// app-kit #163 / #164: the open-menu panel checks, shared by each ui kit's own copy of the test so a
// ui kit can run it alone (an app pinning only ui-memberspark has no ui-local, and the reverse).
// Not a test file: ui-memberspark/test/menu-styles-163.test.mjs and ui-local/test/menu-styles-163.test.mjs
// call it. It imports ui-shared only.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync, mkdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { UI_SHARED_CSS } from "../index.js";
import { launchBrowser } from "./browser.mjs";

export const MENU_PLACES = [{ name: "Ops", href: "/ops" }];
export const MENU_LONG_LABEL = "Account · someone@example.com";

const CONTROL_JS = readFileSync(new URL("../account-control.js", import.meta.url), "utf8");

// look: "local" or "memberspark" (names the tests and the screenshots).
// control(): the look's signed-in account control html, built with MENU_PLACES and MENU_LONG_LABEL.
// extraCss: the kit's own css, if its menu needs any beyond UI_SHARED_CSS.
export function menuPanelTests({ look, control, extraCss = "" }) {
  const page = () => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="color-scheme" content="light dark"><style>${UI_SHARED_CSS}${extraCss} body { margin: 0; font: 16px sans-serif; } header { display: flex; align-items: center; justify-content: space-between; padding: 0 8px; height: 56px; } nav a { margin-right: 12px; } [data-ak-account-button] { width: 44px; height: 44px; }</style></head><body>
<header><nav><a href="/">Home</a><a href="/about">About</a><a href="/blog">Blog</a></nav>${control()}</header><main><p>Page text under the header.</p></main>
<script type="module">import { wireAccountControls } from "/account-control.js"; wireAccountControls(document);</script></body></html>`;

  test(`${look}: open menu sits under the icon, on screen, no bullets, 44 px rows, clear of header links (390/1280, light/dark)`, async (t) => {
    const browser = await launchBrowser();
    if (!browser) { t.skip("no Chromium on this machine"); return; }
    const server = http.createServer((req, res) => {
      if (req.url === "/account-control.js") { res.setHeader("content-type", "text/javascript"); res.end(CONTROL_JS); return; }
      res.setHeader("content-type", "text/html"); res.end(page());
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    t.after(async () => { await browser.close(); server.close(); });
    const shots = path.join(os.tmpdir(), "app-kit-163");
    mkdirSync(shots, { recursive: true });
    for (const width of [390, 1280]) for (const scheme of ["light", "dark"]) {
      const p = await browser.newPage({ viewport: { width, height: 500 }, colorScheme: scheme });
      await p.goto(`http://127.0.0.1:${server.address().port}/`);
      await p.click("[data-ak-account-button]");
      const m = await p.evaluate(() => {
        const r = (el) => { const b = el.getBoundingClientRect(); return { l: b.left, r: b.right, t: b.top, b: b.bottom, h: b.height }; };
        const menu = document.querySelector("[data-ak-account-menu]");
        const cs = getComputedStyle(menu);
        return { icon: r(document.querySelector("[data-ak-account-button]")), menu: r(menu), rows: [...menu.querySelectorAll("a")].map((a) => r(a).h), links: [...document.querySelectorAll("nav a")].map(r),
          bullets: cs.listStyleType, position: cs.position, z: cs.zIndex, bg: cs.backgroundColor, fg: cs.color, texts: [...menu.querySelectorAll("li")].map((li) => li.textContent),
          top: document.elementFromPoint((r(menu).l + r(menu).r) / 2, r(menu).t + 22)?.closest("[data-ak-account-menu]") !== null };
      });
      const tag = `${look} ${width} ${scheme}`;
      assert.ok(m.menu.t >= m.icon.b - 0.5, `${tag}: top edge below icon: ${m.menu.t} vs ${m.icon.b}`);
      assert.ok(m.menu.r <= width && m.menu.l >= 0, `${tag}: within viewport: ${m.menu.l}..${m.menu.r}`);
      assert.ok(Math.abs(m.menu.r - m.icon.r) <= 8, `${tag}: right-aligned to the icon: ${m.menu.r} vs ${m.icon.r}`);
      assert.equal(m.bullets, "none", tag);
      assert.notEqual(m.position, "static", tag);
      assert.notEqual(m.z, "auto", tag);
      assert.ok(m.rows.every((h) => h >= 44), `${tag}: 44 px rows: ${m.rows}`);
      assert.ok(m.top, `${tag}: panel is on top of the page`);
      assert.deepEqual(m.texts, ["Account", "Ops"], tag);
      assert.notEqual(m.bg, "rgba(0, 0, 0, 0)", `${tag}: panel has a surface`);
      for (const l of m.links) assert.ok(l.r <= m.menu.l || l.l >= m.menu.r || l.b <= m.menu.t || l.t >= m.menu.b, `${tag}: no overlap with header link`);
      await p.screenshot({ path: path.join(shots, `${look}-${width}-${scheme}.png`) });
      await p.close();
    }
  });

  test(`${look}: the panel follows the page's light or dark scheme where the app defines no --surface and no color-scheme`, async (t) => {
    const browser = await launchBrowser();
    if (!browser) { t.skip("no Chromium on this machine"); return; }
    const server = http.createServer((req, res) => {
      if (req.url === "/account-control.js") { res.setHeader("content-type", "text/javascript"); res.end(CONTROL_JS); return; }
      res.setHeader("content-type", "text/html");
      res.end(page().replace('<meta name="color-scheme" content="light dark">', "").replace("</style>", " @media (prefers-color-scheme: dark) { body { background: #111; color: #eee; } } </style>"));
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    t.after(async () => { await browser.close(); server.close(); });
    const shots = path.join(os.tmpdir(), "app-kit-163");
    mkdirSync(shots, { recursive: true });
    for (const scheme of ["light", "dark"]) {
      const p = await browser.newPage({ viewport: { width: 390, height: 500 }, colorScheme: scheme });
      await p.goto(`http://127.0.0.1:${server.address().port}/`);
      await p.click("[data-ak-account-button]");
      const lum = await p.evaluate(() => {
        const [r, g, b] = getComputedStyle(document.querySelector("[data-ak-account-menu]")).backgroundColor.match(/\d+/g).map(Number);
        return (r + g + b) / 3;
      });
      if (scheme === "dark") assert.ok(lum < 80, `${look} dark: panel is dark, got ${lum}`); else assert.ok(lum > 175, `${look} light: panel is light, got ${lum}`);
      await p.screenshot({ path: path.join(shots, `${look}-390-${scheme}-noscheme.png`) });
      await p.close();
    }
  });
}
