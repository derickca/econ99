// app-kit #214 (agents-policy #257; EV-PAGE-55 and EV-PAGE-56): the live check flags two shapes in a
// page's head - a stylesheet standing on an origin the product does not control, and a font stylesheet
// address carrying display=swap with no preload of the font in the head. The fixtures are page strings,
// as the freshness live tests carry theirs; the flagged shape is the one verified standing in two
// products on 2026-12-09 (a fonts.googleapis.com css2 link with display=swap, no preload).
import test from "node:test";
import assert from "node:assert/strict";
import { headCheck } from "../freshness.mjs";

const PAGE = "https://app.example/";
const FONT_PLAIN = "https://fonts.googleapis.com/css2?family=Inter:wght@400;700";
const FONT_SWAP = "https://fonts.googleapis.com/css2?family=Inter:wght@400;700&display=swap";
const page = (head, body = "") => `<!doctype html><html><head><title>t</title>${head}</head><body>${body}</body></html>`;
const sheet = (href) => `<link rel="stylesheet" href="${href}">`;

test("a stylesheet in the head on an origin the product does not control is flagged, naming the origin (EV-PAGE-56)", () => {
  const w = headCheck(PAGE, page(sheet(FONT_PLAIN)));
  assert.equal(w.length, 1);
  assert.equal(w[0].url, FONT_PLAIN);
  assert.match(w[0].reason, /an origin the product does not control/);
  assert.match(w[0].reason, /EV-PAGE-56/);
});

test("display=swap with no preload of the font is flagged beside the origin flag (EV-PAGE-55)", () => {
  const w = headCheck(PAGE, page(sheet(FONT_SWAP)));
  assert.equal(w.length, 2);
  const swap = w.find((x) => /EV-PAGE-55/.test(x.reason));
  assert.ok(swap, "the swap flag stands");
  assert.equal(swap.url, FONT_SWAP);
  assert.match(swap.reason, /display=swap/);
  assert.match(swap.reason, /no preload of the font/);
});

test("the same page with the shape removed draws no flag", () => {
  const w = headCheck(PAGE, page(sheet("/styles.1a2b3c4d.css")));
  assert.deepEqual(w, []);
});

test("a first-party stylesheet, relative or absolute, is not flagged", () => {
  assert.deepEqual(headCheck(PAGE, page(sheet("/a.css"))), []);
  assert.deepEqual(headCheck(PAGE, page(sheet("https://app.example/a.css"))), []);
});

test("a swap address with a font preload standing in the head draws no swap flag; the origin flag still stands", () => {
  const head = sheet(FONT_SWAP) + `<link rel="preload" as="font" type="font/woff2" href="https://fonts.gstatic.com/s/inter/v13/font.woff2" crossorigin>`;
  const w = headCheck(PAGE, page(head));
  assert.equal(w.length, 1);
  assert.match(w[0].reason, /EV-PAGE-56/);
});

test("a stylesheet link outside the head is not flagged", () => {
  const w = headCheck(PAGE, page("", sheet(FONT_SWAP)));
  assert.deepEqual(w, []);
});

test("an origin the app declares as its own is not flagged", () => {
  const w = headCheck(PAGE, page(sheet(FONT_PLAIN)), { ownOrigins: ["https://fonts.googleapis.com"] });
  assert.deepEqual(w, []);
});

test("a swap address on the app's own origin with no preload is still flagged for swap", () => {
  const w = headCheck(PAGE, page(sheet("/fonts.css?display=swap")));
  assert.equal(w.length, 1);
  assert.match(w[0].reason, /EV-PAGE-55/);
});

test("the swap address as a server writes it, &amp; for &, is still flagged for swap", () => {
  const served = FONT_SWAP.replace(/&/g, "&amp;");
  const w = headCheck(PAGE, page(sheet(served)));
  assert.equal(w.length, 2);
  const swap = w.find((x) => /EV-PAGE-55/.test(x.reason));
  assert.ok(swap, "the swap flag stands on the served shape");
  assert.equal(swap.url, FONT_SWAP, "the flag names the address the browser requests, decoded");
});
