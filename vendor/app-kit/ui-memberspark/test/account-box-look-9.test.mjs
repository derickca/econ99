// app-kit v1.11.1 (found in TaskSparkle, fixed there as b1b45e4): MS-LOOK-9, the account control
// sits in the same box as its neighbours, centred. With admin places the signed-in control is a
// .ms-account-menu wrapper around the 44px menu button; as an inline-block on a text baseline the
// wrapper was 49px tall and the disc rode about 2.5px above its neighbours' centre line.
// Real Chromium: a header row of 44px neighbour buttons and the account control, signed out, signed
// in (plain link) and signed in with admin places, at 390 and 1280 px. The slot, the control's own outer
// element (the menu wrapper, when there is one) and the disc must match the neighbours' height and vertical centre
// within 1px. ui-local's half is in ui-local/test/account-box-look-9.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { UI_SHARED_CSS } from "../../ui-shared/index.js";
import { accountSignedOutHtml, accountMenuHtml, UI_MEMBERSPARK_ACCOUNT_CSS, uiMembersparkInitialsCss, INITIALS_FONT_FILE } from "../index.js";
import { launchBrowser } from "../../ui-shared/test/browser.mjs";

const CSS = UI_SHARED_CSS + UI_MEMBERSPARK_ACCOUNT_CSS + uiMembersparkInitialsCss({ fontUrl: "/fonts/" + INITIALS_FONT_FILE });
const base = { id: "acct", letters: "TP", combo: "Lagoon Rings" };
const places = [{ name: "Ops", href: "/ops" }];

const CASES = {
  "signed out": () => accountSignedOutHtml({ href: "/account" }),
  "signed in": () => accountMenuHtml({ ...base, adminPlaces: [] }),
  "signed in with admin places": () => accountMenuHtml({ ...base, adminPlaces: places }),
};

// The app's own header: a row, centred, 44px neighbour buttons beside the account slot (a flex box, as
// TaskSparkle's is). The app draws the signed-in disc at the full 44px (TaskSparkle #527, owner
// 2026-11-30), the kit's own svg rule overridden; that is what puts the button's text baseline at its
// bottom edge, so an inline-block wrapper grows by the line's descent. The page is in standards mode.
const page = (control) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${CSS}
body { margin: 0; font-family: -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: 16px; line-height: 1.375; } header { display: flex; align-items: center; justify-content: flex-end; gap: 4px; height: 64px; padding: 0 8px; }
header > button.nb { width: 44px; height: 44px; padding: 0; } .slot { display: flex; } .ms-account--in > svg { width: 44px; height: 44px; }</style></head><body>
<header><button class="nb" id="n1" type="button">A</button><button class="nb" id="n2" type="button">B</button><span class="slot">${control}</span></header></body></html>`;

export function boxMeasure() {
  const r = (el) => { const b = el.getBoundingClientRect(); return { h: b.height, c: (b.top + b.bottom) / 2 }; };
  const header = document.querySelector("header");
  const slot = header.querySelector(".slot");
  const control = slot.firstElementChild;
  const disc = control.matches(".ms-account") ? control : control.querySelector(".ms-account");
  return { n1: r(document.getElementById("n1")), n2: r(document.getElementById("n2")), slot: r(slot), wrapper: r(control), disc: r(disc) };
}

test("MS-LOOK-9 in Chromium: the account slot and disc match their neighbours' height and centre, signed out, in, and in with admin places (390/1280)", async (t) => {
  const browser = await launchBrowser();
  if (!browser) { t.skip("no Chromium on this machine"); return; }
  t.after(() => browser.close());
  let current = "";
  const server = http.createServer((req, res) => { res.setHeader("content-type", "text/html"); res.end(page(current)); });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  t.after(() => server.close());
  for (const [name, build] of Object.entries(CASES)) for (const width of [390, 1280]) {
    current = build();
    const p = await browser.newPage({ viewport: { width, height: 300 } });
    await p.goto(`http://127.0.0.1:${server.address().port}/`);
    const m = await p.evaluate(boxMeasure);
    await p.close();
    const tag = `${name} at ${width}`;
    for (const part of ["slot", "wrapper", "disc"]) {
      assert.ok(Math.abs(m[part].h - m.n1.h) <= 1, `${tag}: ${part} height ${m[part].h} vs neighbour ${m.n1.h}`);
      assert.ok(Math.abs(m[part].c - m.n1.c) <= 1, `${tag}: ${part} centre ${m[part].c} vs neighbour ${m.n1.c}`);
      assert.ok(Math.abs(m[part].c - m.n2.c) <= 1, `${tag}: ${part} centre ${m[part].c} vs neighbour 2 ${m.n2.c}`);
    }
  }
});
