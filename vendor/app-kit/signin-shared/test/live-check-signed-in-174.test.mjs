// app-kit #174 (the app-kit standard's AK-4): the signed-in live check,
// signin-shared/live-check-signed-in.mjs. First the pure parts - the
// session hand-over's shapes, and the pins that keep this file's copies of
// timing's selectors and the live check's app table from drifting - then
// the runner end to end against a local stub that stands the kit's own
// account menu up: all three judgements pass; a menu that does not open
// fails the second; a menu naming no admin place fails the third; a run
// handed no session file, or one whose cookie does not stand, fails
// naming that. The stub's session is an invented value for an invented
// cookie road: the runner never signs in, here or anywhere.
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  parseSessionCookies, SIGNED_IN_SELECTOR, SIGNED_OUT_SELECTOR, SESSION_FILE_ENV,
  JUDGE_CONTROL, JUDGE_MENU, JUDGE_PLACES, APPS,
} from "../live-check-signed-in.mjs";
import { SIGNED_IN_SELECTOR as TIMING_IN, SIGNED_OUT_SELECTOR as TIMING_OUT } from "../../timing/timing.mjs";
import { accountMenuHtml, accountSignedOutHtml, UI_MEMBERSPARK_ACCOUNT_CSS, uiMembersparkInitialsCss, INITIALS_FONT_FILE } from "../../ui-memberspark/index.js";
import { UI_SHARED_CSS } from "../../ui-shared/index.js";

test("the hand-over's shapes: a Cookie header value, and the three JSON shapes", () => {
  assert.deepEqual(parseSessionCookies("app_session=abc; other=1"), [{ name: "app_session", value: "abc" }, { name: "other", value: "1" }]);
  assert.deepEqual(parseSessionCookies('{"name":"app_session","value":"abc"}'), [{ name: "app_session", value: "abc" }]);
  assert.deepEqual(parseSessionCookies('{"cookies":[{"name":"app_session","value":"abc"}]}'), [{ name: "app_session", value: "abc" }]);
  assert.deepEqual(parseSessionCookies('[{"name":"app_session","value":"abc"}]'), [{ name: "app_session", value: "abc" }]);
});

test("the hand-over's faults are named, and no fault names a value the file holds", () => {
  for (const [text, fault] of [
    ["", /empty/],
    ['{"name":"app_session"}', /no name or no value/],
    ['{"cookies":[]}', /names no cookie/],
    ["no pairs here", /no name=value pair/],
  ]) {
    assert.throws(() => parseSessionCookies(text), fault, text);
  }
  assert.throws(
    () => parseSessionCookies('{"name":"app_session","value":""}'),
    (e) => !String(e.message).includes("app_session=sekret") && /no name or no value/.test(e.message)
  );
});

test("the copied selectors stay timing's, and the copied app table stays the live check's", () => {
  assert.equal(SIGNED_IN_SELECTOR, TIMING_IN);
  assert.equal(SIGNED_OUT_SELECTOR, TIMING_OUT);
  const liveCheck = readFileSync(new URL("../../scripts/live-check.mjs", import.meta.url), "utf8");
  for (const [name, app] of Object.entries(APPS)) {
    assert.ok(liveCheck.includes(`${name}: { url: "${app.url}"`), `${name}'s row stands in scripts/live-check.mjs's APPS`);
  }
});

// --- a local stub standing the kit's own account control up ----------------------------------------------------------
const CONTROL_JS = readFileSync(new URL("../../ui-shared/account-control.js", import.meta.url), "utf8");
const CSS = UI_SHARED_CSS + UI_MEMBERSPARK_ACCOUNT_CSS + uiMembersparkInitialsCss({ fontUrl: "/fonts/" + INITIALS_FONT_FILE });
const SESSION_VALUE = "test-session-1";
const PLACES = [{ name: "Ops", href: "/ops" }, { name: "Admin", href: "/admin" }];

function stub({ places = PLACES, wired = true } = {}) {
  const page = (signedIn) => `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><style>${CSS} body { margin: 0; } header { display: flex; justify-content: flex-end; }</style></head><body>\n<header>${signedIn ? accountMenuHtml({ id: "acct", letters: "TP", combo: "Lagoon Rings", adminPlaces: places }) : accountSignedOutHtml({})}</header><main><h1>Home</h1></main>\n${wired ? '<script type="module">import { wireAccountControls } from "/account-control.js"; wireAccountControls(document);</script>' : ""}</body></html>`;
  const server = http.createServer((req, res) => {
    const u = new URL(req.url, "http://x");
    const signedIn = new RegExp(`(?:^|; )app_session=${SESSION_VALUE}(?:;|$)`).test(req.headers.cookie || "");
    if (u.pathname === "/account-control.js") { res.writeHead(200, { "content-type": "text/javascript" }); return res.end(CONTROL_JS); }
    if (u.pathname === "/ops" || u.pathname === "/admin" || u.pathname === "/account") {
      if (!signedIn) { res.writeHead(404, { "content-type": "text/html" }); return res.end("<h1>The ordinary 404</h1>"); }
      res.writeHead(200, { "content-type": "text/html" }); return res.end(`<h1>${u.pathname}</h1>`);
    }
    if (u.pathname !== "/") { res.writeHead(404, { "content-type": "text/html" }); return res.end("<h1>The ordinary 404</h1>"); }
    res.writeHead(200, { "content-type": "text/html" });
    res.end(page(signedIn));
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ server, url: `http://127.0.0.1:${server.address().port}/` })));
}

let chromium = null;
try { ({ chromium } = await import("playwright-core")); } catch { /* the probe below answers null */ }
async function launch() {
  if (!chromium) return null;
  for (const opts of [{ channel: "chrome" }, {}]) { try { return await chromium.launch(opts); } catch { /* next */ } }
  return null;
}
const probe = await launch();
const have = !!probe;
if (probe) await probe.close();
const SKIP = !have && !process.env.AK_REQUIRE_CHROME ? "no Chromium on this machine" : false;
if (!have && process.env.AK_REQUIRE_CHROME) test("release step: a real Chromium is on this machine", () => assert.fail("AK_REQUIRE_CHROME is set and no Chromium was found"));

const RUNNER = fileURLToPath(new URL("../live-check-signed-in.mjs", import.meta.url));
const tmp = mkdtempSync(path.join(tmpdir(), "signed-in-check-"));
function sessionFile(name, content) {
  const f = path.join(tmp, name);
  writeFileSync(f, content);
  return f;
}
function runCheck(url, env) {
  return new Promise((ok) => {
    const child = spawn(process.execPath, [RUNNER, "--json", url], { env: { ...process.env, ...env } });
    let stdout = "", stderr = "";
    child.stdout.on("data", (d) => { stdout += d; });
    child.stderr.on("data", (d) => { stderr += d; });
    const timer = setTimeout(() => child.kill(), 120000);
    child.on("close", (status) => {
      clearTimeout(timer);
      let json = null;
      try { json = JSON.parse(stdout); } catch { /* reported by the asserts */ }
      ok({ status, json, out: stderr + stdout });
    });
  });
}
const linesByJudgement = (r, url) => Object.fromEntries(r.json.apps[url].lines.map((l) => [l.judgement, l]));

test("signed-in check: a standing session with a working menu and reachable places passes all three", { skip: SKIP }, async () => {
  const s = await stub();
  try {
    for (const [name, content] of [
      ["header shape", `app_session=${SESSION_VALUE}`],
      ["JSON shape", JSON.stringify({ cookies: [{ name: "app_session", value: SESSION_VALUE }] })],
    ]) {
      const r = await runCheck(s.url, { [SESSION_FILE_ENV]: sessionFile(name.replace(/\W/g, "-"), content) });
      assert.equal(r.status, 0, `${name}: ${r.out}`);
      const lines = linesByJudgement(r, s.url);
      assert.equal(lines[JUDGE_CONTROL].ok, true, `${name}: ${r.out}`);
      assert.equal(lines[JUDGE_MENU].ok, true, `${name}: ${r.out}`);
      assert.equal(lines[JUDGE_PLACES].ok, true, `${name}: ${r.out}`);
      assert.match(lines[JUDGE_PLACES].detail, /Ops 200/);
      assert.match(r.out, /ok \(signed in\)/);
    }
  } finally { s.server.close(); }
});

test("signed-in check: a menu that does not open fails the second judgement", { skip: SKIP }, async () => {
  const s = await stub({ wired: false });
  try {
    const r = await runCheck(s.url, { [SESSION_FILE_ENV]: sessionFile("good", `app_session=${SESSION_VALUE}`) });
    assert.equal(r.status, 1, r.out);
    const lines = linesByJudgement(r, s.url);
    assert.equal(lines[JUDGE_CONTROL].ok, true, r.out);
    assert.equal(lines[JUDGE_MENU].ok, false, r.out);
    assert.match(lines[JUDGE_MENU].detail, /aria-expanded/);
  } finally { s.server.close(); }
});

test("signed-in check: a menu naming no admin place fails the third judgement", { skip: SKIP }, async () => {
  const s = await stub({ places: [] });
  try {
    const r = await runCheck(s.url, { [SESSION_FILE_ENV]: sessionFile("good", `app_session=${SESSION_VALUE}`) });
    assert.equal(r.status, 1, r.out);
    const lines = linesByJudgement(r, s.url);
    assert.equal(lines[JUDGE_PLACES].ok, false, r.out);
    assert.match(lines[JUDGE_PLACES].detail, /names no admin place/);
  } finally { s.server.close(); }
});

test("signed-in check: a place the holder cannot reach fails the third judgement", { skip: SKIP }, async () => {
  const s = await stub({ places: [{ name: "Ops", href: "/ops" }, { name: "Gone", href: "/gone" }] });
  try {
    const r = await runCheck(s.url, { [SESSION_FILE_ENV]: sessionFile("good", `app_session=${SESSION_VALUE}`) });
    assert.equal(r.status, 1, r.out);
    const lines = linesByJudgement(r, s.url);
    assert.equal(lines[JUDGE_PLACES].ok, false, r.out);
    assert.match(lines[JUDGE_PLACES].detail, /Gone \(answers 404\)/);
  } finally { s.server.close(); }
});

test("signed-in check: no session file handed over fails with the absence named, before any browser", async () => {
  const r = await runCheck("https://example.invalid/", { [SESSION_FILE_ENV]: "" });
  assert.equal(r.status, 1, r.out);
  assert.match(r.out, new RegExp(`${SESSION_FILE_ENV} is not set`));
});

test("signed-in check: a cookie that does not stand fails the first judgement, naming that", { skip: SKIP }, async () => {
  const s = await stub();
  try {
    const r = await runCheck(s.url, { [SESSION_FILE_ENV]: sessionFile("stale", "app_session=some-other-session") });
    assert.equal(r.status, 1, r.out);
    const lines = linesByJudgement(r, s.url);
    assert.equal(lines[JUDGE_CONTROL].ok, false, r.out);
    assert.match(lines[JUDGE_CONTROL].detail, /does not stand on this origin/);
  } finally { s.server.close(); }
});
