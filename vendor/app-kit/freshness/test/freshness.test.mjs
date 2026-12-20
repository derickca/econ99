// The shared freshness check (EV-PAGE-45, 47, 48): fixtures for a good hashed site, a stable-name immutable
// sheet, a ?v= pin that does not follow the bytes, and a short-cache stable name; then the parts.
import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { checkFreshness, rebuildCheck, parseHeaders, cacheControlFor, parseCacheControl, fingerprintOf, liveCheck } from "../freshness.mjs";

const FIX = fileURLToPath(new URL("./fixtures/", import.meta.url));
const CLI = fileURLToPath(new URL("../freshness.mjs", import.meta.url));
const fx = (name) => path.join(FIX, name);
const run = (name, extra = {}) => checkFreshness({ dist: fx(name), headers: path.join(fx(name), "_headers"), ...extra });
const copy = (name) => { const d = mkdtempSync(path.join(tmpdir(), "fresh-test-")); cpSync(fx(name), d, { recursive: true }); return d; };

test("a good hashed site passes: every long-lived asset is named by the hash of its bytes, the import chain too", () => {
  const r = run("good-hashed");
  assert.deepEqual(r.failures, []);
  assert.equal(r.ok, true);
  const urls = r.assets.map((a) => a.url);
  assert.equal(urls.length, 4, `css, its imported theme, the script and the image: ${urls}`);
  assert.ok(urls.some((u) => /theme\.[0-9a-f]{10}\.css$/.test(u)), "a sheet reached only through @import is listed");
  for (const a of r.assets) { assert.equal(a.fingerprint, "filename"); assert.equal(a.verified, "digest"); assert.equal(a.immutable, true); }
  assert.deepEqual(r.warnings, []);
});

test("a stable-name immutable sheet fails, naming the file", () => {
  const r = run("stable-immutable");
  assert.equal(r.ok, false);
  assert.equal(r.failures.length, 1, "only the sheet: the script has a short life");
  assert.equal(r.failures[0].file, "styles.css");
  assert.match(r.failures[0].reason, /immutable on a stable name/);
  assert.deepEqual(r.assets.map((a) => a.url), ["/styles.css"]);
});

test("a ?v= pin that does not follow the bytes fails in the two-build comparison, naming the file", () => {
  const r = run("stamp-stale", { against: fx("stamp-stale-changed") });
  assert.equal(r.ok, false);
  assert.equal(r.failures.length, 1);
  assert.equal(r.failures[0].file, "styles.css");
  assert.match(r.failures[0].reason, /same in two builds and the bytes differ/);
});

test("alone, that pin is named as unproven, not passed silently", () => {
  const r = run("stamp-stale");
  assert.equal(r.ok, true);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0].reason, /cannot prove it follows them/);
});

test("a pin the build derives from the bytes passes the two-build comparison", () => {
  const r = run("stamp-follows", { against: fx("stamp-follows-changed") });
  assert.deepEqual(r.failures, []);
  assert.equal(r.compared.differs, true);
});

test("two identical builds prove nothing: the comparison fails when no asset changed", () => {
  const r = run("stamp-follows", { against: fx("stamp-follows") });
  assert.equal(r.ok, false);
  assert.match(r.failures[0].reason, /nothing is proven/);
});

test("a short-cache stable name passes, icons at one day included", () => {
  const r = run("short-stable");
  assert.equal(r.ok, true);
  assert.deepEqual(r.assets, [], "1 hour with stale-while-revalidate, and one day for the icon, are not long lives");
});

test("rebuildCheck runs the app's build twice, the second with one byte changed", async () => {
  const good = (out, { perturb }) => cpSync(fx(perturb ? "stamp-follows-changed" : "stamp-follows"), out, { recursive: true });
  const bad = (out, { perturb }) => cpSync(fx(perturb ? "stamp-stale-changed" : "stamp-stale"), out, { recursive: true });
  assert.equal((await rebuildCheck({ build: good })).ok, true, "dist/_headers is read by default");
  assert.equal((await rebuildCheck({ build: good, headers: "/*.css\n  Cache-Control: max-age=60" })).assets.length, 0, "a short life earns no check");
  const r = await rebuildCheck({ build: bad });
  assert.equal(r.ok, false);
  assert.equal(r.failures[0].file, "styles.css");
});

test("rebuildCheck removes both build folders afterwards, and when the build throws (litfish#595)", async () => {
  const seen = [];
  const good = (out, { perturb }) => { seen.push(out); cpSync(fx(perturb ? "stamp-follows-changed" : "stamp-follows"), out, { recursive: true }); };
  await rebuildCheck({ build: good });
  assert.equal(seen.length, 2);
  for (const d of seen) assert.equal(existsSync(d), false, d + " is left behind");
  const thrown = [];
  const boom = (out, { perturb }) => { thrown.push(out); if (perturb) throw new Error("build failed"); cpSync(fx("stamp-follows"), out, { recursive: true }); };
  await assert.rejects(rebuildCheck({ build: boom }), /build failed/);
  for (const d of thrown) assert.equal(existsSync(d), false, d + " is left behind after a throw");
});

test("a hashed name whose bytes changed under it fails when the site's other files are named by the same scheme", () => {
  const d = copy("good-hashed");
  const f = readFileSync(path.join(d, "assets", "main.b40dedde60.js"), "utf8");
  writeFileSync(path.join(d, "assets", "main.b40dedde60.js"), f + "export const y = 2;\n");
  const r = checkFreshness({ dist: d, headers: path.join(d, "_headers") });
  assert.equal(r.ok, false);
  assert.equal(r.failures.length, 1);
  assert.equal(r.failures[0].file, "assets/main.b40dedde60.js");
  assert.match(r.failures[0].reason, /not the hash of its bytes/);
});

test("the same file under two pins on two pages is a pin bumped page by page", () => {
  const d = copy("stamp-follows");
  writeFileSync(path.join(d, "about.html"), `<!doctype html><html><head><link rel="stylesheet" href="/styles.css?v=111111111"></head><body></body></html>`);
  const r = checkFreshness({ dist: d, headers: path.join(d, "_headers") });
  assert.equal(r.ok, false);
  assert.match(r.failures[0].reason, /2 different pins/);
});

test("relative references resolve against the page, and an asset not in the folder is named, not hidden", () => {
  const d = copy("stable-immutable");
  writeFileSync(path.join(d, "index.html"), `<!doctype html><html><head><link rel="stylesheet" href="styles.css?v=20260101"><script src="https://cdn.example/x.js"></script><script src="/gone.js?v=3"></script></head></html>`);
  writeFileSync(path.join(d, "_headers"), "/*\n  Cache-Control: public, max-age=31536000, immutable\n");
  const r = checkFreshness({ dist: d, headers: path.join(d, "_headers") });
  assert.deepEqual(r.assets.map((a) => a.url).sort(), ["/gone.js?v=3", "/styles.css?v=20260101"], "the other origin is not ours");
  assert.ok(r.warnings.some((w) => w.url === "/gone.js?v=3" && /not in /.test(w.reason)));
});

test("_headers: blocks join, `!` detaches, :placeholders and * match, other hosts are skipped; extra rules join or replace", () => {
  const blocks = parseHeaders([
    "# comment",
    "/*",
    "  X-Content-Type-Options: nosniff",
    "/assets/*",
    "  Cache-Control: public, max-age=31536000, immutable",
    "/assets/sw.js",
    "  ! Cache-Control",
    "  Cache-Control: max-age=0",
    "/:lang/app.js",
    "  Cache-Control: max-age=999999",
    "https://x.pages.dev/*",
    "  Cache-Control: max-age=1",
  ].join("\n"));
  assert.equal(cacheControlFor("/assets/a.js", blocks), "public, max-age=31536000, immutable");
  assert.equal(cacheControlFor("/assets/sw.js", blocks), "max-age=0");
  assert.equal(cacheControlFor("/en/app.js", blocks), "max-age=999999");
  assert.equal(cacheControlFor("/en/x/app.js", blocks), null);
  assert.equal(cacheControlFor("/a.js", blocks, [{ match: /\.js$/, cacheControl: "max-age=5" }]), "max-age=5");
  assert.equal(cacheControlFor("/assets/a.js", blocks, [{ match: "/assets/*", cacheControl: "max-age=60", replace: true }]), "max-age=60");
  assert.equal(parseCacheControl("max-age=0, max-age=604800").long, true, "the longest of a joined value counts");
  assert.equal(parseCacheControl("public, max-age=86400").long, false, "one day is not over one day");
  assert.equal(parseCacheControl("immutable").long, true);
  assert.equal(parseCacheControl("no-store, max-age=31536000").long, false);
});

test("extra rules from the Worker count: a sheet the Worker makes immutable fails though _headers says nothing", () => {
  const r = checkFreshness({ dist: fx("short-stable"), rules: [{ match: "/styles.css", cacheControl: "public, max-age=31536000, immutable" }] });
  assert.equal(r.ok, false);
  assert.equal(r.failures[0].file, "styles.css");
});

test("fingerprints: a digest prefix is proven, a word with a version is not a hash", () => {
  const bytes = Buffer.from("hello");
  const sha = "2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824";
  assert.deepEqual(fingerprintOf(`/a.${sha.slice(0, 12)}.js`, bytes).verified, "digest");
  assert.equal(fingerprintOf("/bootstrap5.css", bytes).kind, "none");
  assert.equal(fingerprintOf("/lib/jquery-3.6.0.min.js", bytes).kind, "none");
  assert.equal(fingerprintOf("/a.js?v=4", bytes).kind, "query");
  assert.equal(fingerprintOf("/a.js?v=", bytes).kind, "none");
  assert.equal(fingerprintOf(`/a.js?v=${sha.slice(0, 16)}`, bytes).verified, "digest");
});

test("the CLI exits 0 on a good site and 1 on a stable-name immutable sheet, and names the file", () => {
  const ok = spawnSync(process.execPath, [CLI, "--dist", fx("good-hashed"), "--headers", path.join(fx("good-hashed"), "_headers")], { encoding: "utf8" });
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const bad = spawnSync(process.execPath, [CLI, "--dist", fx("stable-immutable"), "--headers", path.join(fx("stable-immutable"), "_headers")], { encoding: "utf8" });
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /FAIL: styles\.css:/);
  const pair = spawnSync(process.execPath, [CLI, "--dist", fx("stamp-stale"), "--headers", path.join(fx("stamp-stale"), "_headers"), "--against", fx("stamp-stale-changed"), "--json"], { encoding: "utf8" });
  assert.equal(pair.status, 1);
  assert.equal(JSON.parse(pair.stdout).failures[0].file, "styles.css");
  assert.equal(spawnSync(process.execPath, [CLI], { encoding: "utf8" }).status, 2);
});

// Live: the deployed page's own stylesheets and scripts, as a warning list.
const stubFetch = (table) => async (url) => {
  const cc = table[new URL(url).pathname];
  return { headers: new Headers(cc ? { "cache-control": cc } : {}), body: null };
};
test("liveCheck warns on an immutable asset on a stable name, and on nothing fingerprinted or short", async () => {
  const html = `<link rel="stylesheet" href="/styles.css"><link rel="stylesheet" href="/app.4f9a2c7e1b.css"><link rel="stylesheet" href="/pin.css?v=17958"><script src="/app.js"></script><script src="/short.js"></script><script src="https://cdn.example/lib.js"></script><img src="/logo.png">`;
  const w = await liveCheck("https://example.test/", html, { fetch: stubFetch({
    "/styles.css": "public, max-age=604800, immutable", "/app.4f9a2c7e1b.css": "public, max-age=31536000, immutable",
    "/pin.css": "public, max-age=604800, immutable", "/app.js": "public, max-age=2592000", "/short.js": "public, max-age=3600",
  }) });
  assert.deepEqual(w.map((x) => new URL(x.url).pathname).sort(), ["/app.js", "/styles.css"]);
  assert.match(w.find((x) => x.url.endsWith("/styles.css")).reason, /immutable on a stable name/);
  assert.match(w.find((x) => x.url.endsWith("/app.js")).reason, /long max-age on a stable name/);
});

test("liveCheck names a fetch it could not make, and does not throw", async () => {
  const w = await liveCheck("https://example.test/", `<script src="/a.js"></script>`, { fetch: async () => { throw new Error("offline"); } });
  assert.equal(w.length, 1);
  assert.match(w[0].reason, /could not fetch/);
});
