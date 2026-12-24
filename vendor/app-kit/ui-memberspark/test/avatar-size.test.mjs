// app-kit v1.12.0 (owner ruling 2026-12-02, agents-policy DECISIONS.md): the signed-in account
// control's initials disc is 26px across in every app, centred in its 44px tap box, beside 24px
// utility glyphs, set once in the kit as --ms-avatar-size. Real Chromium: a header row of 44px
// neighbour buttons holding 24px glyphs and the account control, signed in (plain link) and signed
// in with admin places, at 390 and 1280 px. The disc is 26 +/- 0.5px, its box 44px, its centre within
// 1px of the box's and of the neighbours' glyphs'. The initials scale with the disc. An app that
// sets --ms-avatar-size gets its size, with no kit rule overridden.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { readFileSync } from "node:fs";
import { UI_SHARED_CSS } from "../../ui-shared/index.js";
import { accountMenuHtml, UI_MEMBERSPARK_ACCOUNT_CSS, uiMembersparkInitialsCss, INITIALS_FONT_FILE } from "../index.js";
import { launchBrowser } from "../../ui-shared/test/browser.mjs";

const FONT = new URL("../fonts/" + INITIALS_FONT_FILE, import.meta.url);
const CSS = UI_SHARED_CSS + UI_MEMBERSPARK_ACCOUNT_CSS + uiMembersparkInitialsCss({ fontUrl: "/fonts/" + INITIALS_FONT_FILE });
const base = { id: "acct", letters: "TP", combo: "Lagoon Rings" };

const CASES = {
  "signed in": () => accountMenuHtml({ ...base, adminPlaces: [] }),
  "signed in with admin places": () => accountMenuHtml({ ...base, adminPlaces: [{ name: "Ops", href: "/ops" }] }),
};

const GLYPH = '<svg class="g" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>';
const page = (control, extra = "") => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${CSS}
body { margin: 0; font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: 16px; line-height: 1.375; } header { display: flex; align-items: center; justify-content: flex-end; gap: 4px; height: 64px; padding: 0 8px; }
header > button.nb { display: grid; place-items: center; width: 44px; height: 44px; padding: 0; } .slot { display: flex; } ${extra}</style></head><body>
<header><button class="nb" id="n1" type="button">${GLYPH}</button><button class="nb" id="n2" type="button">${GLYPH}</button><span class="slot">${control}</span></header></body></html>`;

export function discMeasure() {
  const r = (el) => { const b = el.getBoundingClientRect(); return { w: b.width, h: b.height, c: (b.top + b.bottom) / 2 }; };
  const slot = document.querySelector(".slot");
  const control = slot.firstElementChild;
  const box = control.matches(".ms-account") ? control : control.querySelector(".ms-account");
  const text = box.querySelector("svg > text");
  const label = text.getBoundingClientRect();
  return {
    g1: r(document.querySelector("#n1 .g")), g2: r(document.querySelector("#n2 .g")),
    box: r(box), disc: r(box.querySelector("svg")),
    fontPx: parseFloat(text.getAttribute("font-size")),
    labelW: label.width,
  };
}

test("the signed-in disc is 26px in its 44px box, centred beside 24px glyphs, signed in and with admin places (390/1280)", async (t) => {
  const browser = await launchBrowser();
  if (!browser) { t.skip("no Chromium on this machine"); return; }
  t.after(() => browser.close());
  let current = "", extra = "";
  const server = http.createServer((req, res) => {
    if (req.url === "/fonts/" + INITIALS_FONT_FILE) { res.setHeader("content-type", "font/woff2"); res.end(readFileSync(FONT)); return; }
    res.setHeader("content-type", "text/html"); res.end(page(current, extra));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  for (const [name, build] of Object.entries(CASES)) for (const width of [390, 1280]) {
    current = build();
    const p = await browser.newPage({ viewport: { width, height: 300 } });
    await p.goto(`http://127.0.0.1:${server.address().port}/`);
    await p.evaluate(() => document.fonts.load("800 34px 'Bricolage Grotesque'"));
    const m = await p.evaluate(discMeasure);
    await p.close();
    const tag = `${name} at ${width}`;
    assert.ok(Math.abs(m.disc.w - 26) <= 0.5 && Math.abs(m.disc.h - 26) <= 0.5, `${tag}: disc ${m.disc.w}x${m.disc.h}, wanted 26`);
    assert.equal(m.box.w, 44, `${tag}: box width`);
    assert.equal(m.box.h, 44, `${tag}: box height`);
    assert.ok(Math.abs(m.disc.c - m.box.c) <= 1, `${tag}: disc centre ${m.disc.c} vs its box ${m.box.c}`);
    assert.ok(Math.abs(m.disc.c - m.g1.c) <= 1 && Math.abs(m.disc.c - m.g2.c) <= 1, `${tag}: disc centre ${m.disc.c} vs 24px glyphs ${m.g1.c}, ${m.g2.c}`);
    assert.equal(m.g1.h, 24, `${tag}: neighbours are 24px glyphs`);
    // The letters live in the svg's 100-unit box, so they scale with the disc: font-size 36 to 45 of 100.
    assert.ok(m.fontPx / 100 >= 0.34 && m.fontPx / 100 <= 0.46, `${tag}: initials font-size ${m.fontPx} of 100, i.e. of the diameter`);
  }
});

test("--ms-avatar-size is the one knob: an app that sets it gets its size, and the kit's default is 26px", async (t) => {
  const browser = await launchBrowser();
  if (!browser) { t.skip("no Chromium on this machine"); return; }
  t.after(() => browser.close());
  let extra = "";
  const server = http.createServer((req, res) => { res.setHeader("content-type", "text/html"); res.end(page(CASES["signed in with admin places"](), extra)); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  const p = await browser.newPage({ viewport: { width: 390, height: 300 } });
  await p.goto(`http://127.0.0.1:${server.address().port}/`);
  assert.equal(await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--ms-avatar-size").trim()), "26px");
  extra = "header { --ms-avatar-size: 32px; }";
  await p.goto(`http://127.0.0.1:${server.address().port}/`);
  const m = await p.evaluate(discMeasure);
  assert.equal(m.disc.w, 32);
  assert.equal(m.disc.h, 32);
  assert.ok(Math.abs(m.disc.c - m.box.c) <= 1);
  await p.close();
});
