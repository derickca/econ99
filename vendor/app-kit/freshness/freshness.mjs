// The shared freshness check (agents-policy standards/product/everything/pages.html, EV-PAGE-45, 47 and 48).
//
//   EV-PAGE-45  A returning visitor sees a change on the next ordinary visit.
//   EV-PAGE-47  Only a fingerprinted address earns a long life. CSS, JS and images may carry a long
//               max-age with immutable only when the address changes when the bytes change: a content
//               hash in the filename, or a version pin the build assigns to every page at once.
//   EV-PAGE-48  Never immutable on a stable name.
//
// The case that made it (GallerySpark, 2026-11-30 to 12-01): styles.css was served immutable for a week
// under a ?v= stamp that moved only when one script ran. Seven stylesheet changes shipped under one
// address; phones kept the old sheet. The fix there was in the build; this module is the check that
// would have failed it, for every app.
//
// App-agnostic: it reads a built output folder, the app's cache rules and the pages, and imports nothing
// outside this folder (so a copy of freshness/ alone runs, tests included).
//
//   checkFreshness({ dist, headers, rules, pages, against })
//       dist     the built output folder (what is uploaded)
//       headers  a Cloudflare Pages/Workers `_headers` file: a path, or its text. Default: dist/_headers.
//       rules    extra header rules for what the Worker sets: [{ match, cacheControl, replace? }].
//                match is a `_headers`-style pattern ("/assets/*", "/:lang/app.js"), a RegExp or a
//                function(pathname). A rule is merged with `_headers` like `_headers` rules merge with
//                one another (the values are joined, and the longest life counts); replace: true makes
//                it the whole Cache-Control for the paths it matches, as a Worker that sets the header does.
//       pages    the pages, as paths inside dist. Default: every .html in dist.
//       against  a second build of the same app, made after one byte of one asset was changed (see
//                rebuildCheck). It is the proof for a ?v= pin: the same address must not carry
//                different bytes in the two builds.
//   -> { ok, failures, warnings, assets, references }
//       assets       every asset a page references (directly, or through a stylesheet's @import/url() or
//                    a script's import) that has a long max-age (over 1 day) or immutable, each with
//                    { url, file, cacheControl, maxAge, immutable, fingerprint, verified, pages }.
//       failures     [{ file, url, reason }]: the file is named, dist-relative.
//       warnings     [{ file, url, reason }]: not a failure (a fingerprint one build cannot prove).
//
//   rebuildCheck({ build, ...options })
//       build(outDir, { perturb }) builds the app into outDir; perturb: true means the build must be
//       made after one byte of one first-party asset's source was changed. Runs it twice (into new
//       temp folders) and compares: checkFreshness on the first with the second as `against`.
//
//   parseHeaders(text), cacheControlFor(url, headerBlocks, extraRules), parseCacheControl(value),
//   fingerprintOf(url, bytes), liveCheck(pageUrl, html, { fetch }), headCheck(pageUrl, html, { ownOrigins })
//   - the parts, exported for the apps' tests.
//
// CLI (exit 1 on any failure, 0 otherwise; warnings print and do not change the exit):
//   node freshness/freshness.mjs --dist <dir> [--headers <file>] [--rules <rules.json>]
//        [--page <file> ...] [--against <dir2>] [--json]
//
// What it does not do: read inline script that builds addresses at run time, or an address a Worker
// rewrites per request; an asset referenced only that way is not listed. Names it takes for a
// fingerprint: a token of 8+ hex digits (or a base64url token that is a prefix of the file's own
// digest) in the path; or any non-empty query value. Only the content digest and the two-build
// comparison prove a fingerprint follows the bytes; the rest is named "unverified".
import { createHash } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DAY = 86400;
const ORIGIN = "https://app.invalid";

// ---------------------------------------------------------------------------------------------
// Cache rules

// Cloudflare `_headers`: a line with no indent is a URL pattern; the indented lines under it are
// `Name: value` (set; the same name from several matching blocks is joined with ", ") or `! Name`
// (detach what earlier blocks set). `#` starts a comment line.
export function parseHeaders(text) {
  const blocks = [];
  let cur = null;
  for (const raw of String(text || "").split(/\r?\n/)) {
    if (!raw.trim() || /^\s*#/.test(raw)) continue;
    if (!/^\s/.test(raw)) { cur = { pattern: raw.trim(), set: [], unset: [] }; blocks.push(cur); continue; }
    if (!cur) continue;
    const line = raw.trim();
    if (line.startsWith("!")) { cur.unset.push(line.slice(1).trim().toLowerCase()); continue; }
    const i = line.indexOf(":");
    if (i > 0) cur.set.push([line.slice(0, i).trim().toLowerCase(), line.slice(i + 1).trim()]);
  }
  return blocks;
}

function patternRegExp(pattern) {
  const esc = (s) => s.replace(/[.+?^${}()|[\]\\]/g, "\\$&");
  let src = "";
  for (let i = 0; i < pattern.length; i++) {
    const c = pattern[i];
    if (c === "*") src += "(.*)";
    else if (c === ":" && /[A-Za-z_]/.test(pattern[i + 1] || "")) { while (/\w/.test(pattern[i + 1] || "")) i++; src += "([^/]+)"; }
    else src += esc(c);
  }
  return new RegExp("^" + src + "$");
}

function matches(match, pathname) {
  if (typeof match === "function") return !!match(pathname);
  if (match instanceof RegExp) return match.test(pathname);
  // A pattern for another host (https://example.pages.dev/*) is a preview-host rule, not the site's.
  if (/^https?:\/\//i.test(match)) return false;
  return patternRegExp(match).test(pathname);
}

// The Cache-Control a path is served with: every matching `_headers` block in file order, then the
// extra rules. Values are joined (a Pages `_headers` rule does not override an earlier one); `!` and
// `replace: true` drop what stood before.
export function cacheControlFor(pathname, blocks = [], extraRules = []) {
  let values = [];
  for (const b of blocks) {
    if (!matches(b.pattern, pathname)) continue;
    if (b.unset.includes("cache-control")) values = [];
    for (const [name, value] of b.set) if (name === "cache-control") values.push(value);
  }
  for (const r of extraRules) {
    if (!matches(r.match, pathname)) continue;
    if (r.replace) values = [];
    values.push(r.cacheControl);
  }
  return values.length ? values.join(", ") : null;
}

// A joined value may carry several max-age: the longest counts, so a long life is never missed.
export function parseCacheControl(value) {
  const out = { maxAge: null, immutable: false, noStore: false, noCache: false, long: false };
  if (!value) return out;
  for (const part of String(value).split(",")) {
    const [k, v] = part.trim().toLowerCase().split("=");
    if (k === "max-age") { const n = Number(String(v).replace(/"/g, "")); if (Number.isFinite(n) && (out.maxAge === null || n > out.maxAge)) out.maxAge = n; }
    else if (k === "immutable") out.immutable = true;
    else if (k === "no-store") out.noStore = true;
    else if (k === "no-cache") out.noCache = true;
  }
  out.long = !out.noStore && !out.noCache && (out.immutable || (out.maxAge !== null && out.maxAge > DAY));
  return out;
}

// ---------------------------------------------------------------------------------------------
// Fingerprints

const digests = (bytes) => ["sha256", "sha1", "md5", "sha512"].map((algo) => {
  const h = createHash(algo).update(bytes);
  const raw = h.digest();
  return { algo, hex: raw.toString("hex"), b64url: raw.toString("base64url"), b64: raw.toString("base64") };
});

const HEX_TOKEN = /^[0-9a-f]{8,}$/i;
// A non-hex token is taken for a build's hash only when it has a digit and a letter and is not a word
// with a version on its end ("bootstrap5", "jquery3"); a digest match is the proof either way.
function looksLikeHash(t) {
  if (HEX_TOKEN.test(t)) return true;
  return /^[A-Za-z0-9]{8,32}$/.test(t) && /\d/.test(t) && /[A-Za-z]/.test(t) && !/^[A-Za-z]+\d{1,3}$/.test(t);
}

function tokensOf(pathname) {
  return pathname.split("/").flatMap((seg) => seg.split(/[.\-_~@]/)).filter(Boolean);
}

// -> { kind: "filename" | "query" | "none", token, verified: "digest" | null, scheme }
// Checked in the path first, then the query. `bytes` is null when the file is not in the folder.
export function fingerprintOf(url, bytes) {
  const u = new URL(url, ORIGIN);
  const ds = bytes ? digests(bytes) : [];
  const proof = (token) => {
    for (const d of ds) {
      for (const enc of ["hex", "b64url", "b64"]) {
        const full = d[enc];
        const t = enc === "hex" ? token.toLowerCase() : token;
        if (token.length >= 8 && full.startsWith(t)) return `${d.algo}:${enc}:${token.length}`;
      }
    }
    return null;
  };
  const named = tokensOf(decodeURIComponent(u.pathname)).filter(looksLikeHash);
  if (named.length) {
    for (const t of named) { const scheme = proof(t); if (scheme) return { kind: "filename", token: t, verified: "digest", scheme }; }
    return { kind: "filename", token: named[0], verified: null, scheme: null };
  }
  const values = [...u.searchParams.values()].filter((v) => v !== "");
  if (values.length) {
    for (const v of values) { const scheme = proof(v); if (scheme) return { kind: "query", token: v, verified: "digest", scheme }; }
    return { kind: "query", token: values[0], verified: null, scheme: null };
  }
  return { kind: "none", token: null, verified: null, scheme: null };
}

// ---------------------------------------------------------------------------------------------
// References

const stripComments = (s) => s.replace(/<!--[\s\S]*?-->/g, "");
function attrsOf(tag) {
  const out = {};
  for (const m of tag.matchAll(/([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
    out[m[1].toLowerCase()] ??= m[2] ?? m[3] ?? m[4] ?? "";
  }
  return out;
}
const srcsetUrls = (v) => v.split(",").map((s) => s.trim().split(/\s+/)[0]).filter(Boolean);

const CSS_REF = /@import\s+(?:url\(\s*)?["']?([^"')\s;]+)["']?|url\(\s*["']?([^"')]+?)["']?\s*\)/g;
const JS_REF = /(?:\bfrom\s*|\bimport\s*\(?\s*)["']([^"']+)["']/g;

function cssRefs(text) { return [...text.matchAll(CSS_REF)].map((m) => m[1] || m[2]).filter(Boolean); }
function jsRefs(text) { return [...text.matchAll(JS_REF)].map((m) => m[1]).filter((s) => /^(\.{1,2}\/|\/)/.test(s)); }

export function htmlRefs(html) {
  const refs = [];
  const src = stripComments(html);
  for (const m of src.matchAll(/<(link|script|img|source|video|audio|embed|input|iframe)\b([^>]*)>/gi)) {
    const tag = m[1].toLowerCase();
    const a = attrsOf(m[2]);
    if (tag === "link") {
      if (a.href && /\b(stylesheet|icon|apple-touch-icon|preload|modulepreload|prefetch|manifest|mask-icon)\b/i.test(a.rel || "")) refs.push(a.href);
    } else {
      if (a.src) refs.push(a.src);
      if (a.srcset) refs.push(...srcsetUrls(a.srcset));
      if (a.poster) refs.push(a.poster);
    }
  }
  for (const m of src.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)) refs.push(...cssRefs(m[1]));
  for (const m of src.matchAll(/<script\b(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi)) refs.push(...jsRefs(m[1]));
  return refs;
}

function walkHtml(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".git")) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...walkHtml(p));
    else if (/\.html?$/i.test(e.name)) out.push(p);
  }
  return out.sort();
}

function pageUrl(rel) {
  const r = rel.split(path.sep).join("/");
  return "/" + (r === "index.html" ? "" : r.endsWith("/index.html") ? r.slice(0, -"index.html".length) : r);
}

function fileFor(dist, pathname) {
  let p;
  try { p = decodeURIComponent(pathname); } catch { return null; }
  const abs = path.resolve(dist, "." + p);
  if (path.relative(dist, abs).startsWith("..")) return null;
  try { return statSync(abs).isFile() ? abs : null; } catch { return null; }
}

// Every same-origin address the pages reference, directly or through a stylesheet or a script.
// -> Map(address -> { url, pathname, file, pages:Set })
function collect(dist, pageRels) {
  const found = new Map();
  const queue = [];
  const add = (ref, base, via) => {
    if (!ref || /^(data:|blob:|mailto:|tel:|javascript:|#)/i.test(ref.trim())) return;
    let u;
    try { u = new URL(ref.trim(), ORIGIN + base); } catch { return; }
    if (u.origin !== ORIGIN) return;
    const address = u.pathname + u.search;
    let e = found.get(address);
    if (!e) {
      e = { url: address, pathname: u.pathname, file: fileFor(dist, u.pathname), pages: new Set() };
      found.set(address, e);
      if (e.file && /\.(css|m?js)$/i.test(e.file)) queue.push(e);
    }
    e.pages.add(via);
  };
  for (const rel of pageRels) {
    const abs = path.resolve(dist, rel);
    const html = readFileSync(abs, "utf8");
    const url = pageUrl(path.relative(dist, abs));
    for (const ref of htmlRefs(html)) add(ref, url, rel);
  }
  while (queue.length) {
    const e = queue.shift();
    const text = readFileSync(e.file, "utf8");
    const refs = /\.css$/i.test(e.file) ? cssRefs(text) : jsRefs(text);
    for (const ref of refs) for (const p of e.pages) add(ref, e.pathname, p);
  }
  return found;
}

// ---------------------------------------------------------------------------------------------
// The check

const rel = (dist, file) => (file ? path.relative(dist, file).split(path.sep).join("/") : null);
const sha = (bytes) => createHash("sha256").update(bytes).digest("hex");
const basePath = (url) => url.split("?")[0];

function load(options) {
  const dist = path.resolve(options.dist);
  // Pages reads `_headers` from the output folder: that is the default.
  const given = options.headers ?? (existsSync(path.join(dist, "_headers")) ? path.join(dist, "_headers") : "");
  const text = /\n/.test(given) || !existsSync(given) ? String(given) : readFileSync(given, "utf8");
  const blocks = parseHeaders(text);
  const pageRels = (options.pages && options.pages.length ? options.pages : walkHtml(dist).map((p) => path.relative(dist, p)));
  const refs = collect(dist, pageRels);
  const longLived = [];
  for (const e of refs.values()) {
    const cacheControl = cacheControlFor(e.pathname, blocks, options.rules || []);
    const cc = parseCacheControl(cacheControl);
    if (!cc.long) continue;
    const bytes = e.file ? readFileSync(e.file) : null;
    longLived.push({ ...e, pages: [...e.pages].sort(), cacheControl, maxAge: cc.maxAge, immutable: cc.immutable, bytes, fingerprint: fingerprintOf(e.url, bytes) });
  }
  return { dist, refs, longLived };
}

export function checkFreshness(options) {
  if (!options || !options.dist) throw new Error("checkFreshness needs { dist }");
  const { dist, refs, longLived } = load(options);
  const failures = [];
  const warnings = [];
  const where = (a) => rel(dist, a.file) || a.pathname.replace(/^\//, "");
  const life = (a) => `Cache-Control: ${a.cacheControl}`;

  // The schemes the site's own verified fingerprints use: a file whose name carries a token built the
  // same way, that matches nothing, did not follow its bytes.
  const schemes = new Set(longLived.filter((a) => a.fingerprint.verified).map((a) => a.fingerprint.scheme));
  const shape = (s) => s.split(":").slice(1).join(":");
  const shapes = new Set([...schemes].map(shape));

  for (const a of longLived) {
    const f = a.fingerprint;
    if (f.kind === "none") {
      failures.push({ file: where(a), url: a.url, reason: `${a.immutable ? "immutable" : "long max-age"} on a stable name: ${life(a)}, and the address carries no fingerprint (no content hash in the name, no version pin). Give it a content hash in the filename or a build-assigned pin, or a short life (EV-PAGE-47/48)` });
      continue;
    }
    if (a.bytes && !f.verified && f.kind === "filename" && /^[0-9a-f]{8,}$/i.test(f.token) && shapes.has(`hex:${f.token.length}`)) {
      failures.push({ file: where(a), url: a.url, reason: `its name carries the hash ${f.token}, which is not the hash of its bytes, though other files here are named by the same scheme: the bytes changed under the name (${life(a)})` });
      continue;
    }
    if (!a.bytes) {
      warnings.push({ file: where(a), url: a.url, reason: `referenced with ${life(a)} but not in ${path.basename(dist)}: its fingerprint (${f.kind}) cannot be checked against bytes` });
    } else if (!f.verified && !options.against) {
      warnings.push({ file: where(a), url: a.url, reason: `${f.kind === "query" ? "version pin" : "name fingerprint"} ${f.token} is not a digest of its bytes, so one build cannot prove it follows them; run the two-build check (--against / rebuildCheck)` });
    }
  }

  // One asset, one pin: the same file referenced with two stamps is a pin bumped page by page.
  const byPath = new Map();
  for (const a of longLived) {
    if (a.fingerprint.kind !== "query") continue;
    const k = basePath(a.url);
    byPath.set(k, [...(byPath.get(k) || []), a]);
  }
  for (const [p, list] of byPath) {
    if (list.length > 1) failures.push({ file: where(list[0]), url: p, reason: `referenced under ${list.length} different pins (${list.map((a) => a.url.slice(p.length)).join(", ")}): a pin the build assigns is one value on every page` });
  }

  let compared = null;
  if (options.against) {
    const other = load({ ...options, dist: options.against });
    const mine = new Map(longLived.filter((a) => a.bytes).map((a) => [a.url, a]));
    const theirs = new Map(other.longLived.filter((a) => a.bytes).map((a) => [a.url, a]));
    for (const [url, a] of mine) {
      const b = theirs.get(url);
      if (b && sha(a.bytes) !== sha(b.bytes)) {
        failures.push({ file: where(a), url, reason: `the address is the same in two builds and the bytes differ: ${url} did not change when its bytes changed, and it is served with ${life(a)}. A browser that has the old copy keeps it` });
      }
    }
    const setA = new Set([...mine.values()].map((a) => sha(a.bytes)));
    const setB = new Set([...theirs.values()].map((a) => sha(a.bytes)));
    const differs = [...setA].some((h) => !setB.has(h)) || [...setB].some((h) => !setA.has(h));
    compared = { builds: 2, longLivedA: mine.size, longLivedB: theirs.size, differs };
    if (!differs && mine.size) failures.push({ file: "(both builds)", url: "", reason: "no long-cached asset differs between the two builds, so nothing was changed and nothing is proven: change one byte of one asset's source before the second build" });
  }

  const assets = longLived.map(({ bytes, ...a }) => ({ ...a, fingerprint: a.fingerprint.kind, verified: a.fingerprint.verified ? "digest" : options.against ? "two-builds" : null, token: a.fingerprint.token }));
  return { ok: failures.length === 0, failures, warnings, assets, references: refs.size, compared };
}

// Two builds of the app, the second made after one byte of one first-party asset's source changed.
export async function rebuildCheck({ build, ...options }) {
  if (typeof build !== "function") throw new Error("rebuildCheck needs { build(outDir, { perturb }) }");
  const a = mkdtempSync(path.join(tmpdir(), "freshness-a-"));
  const b = mkdtempSync(path.join(tmpdir(), "freshness-b-"));
  try {
    await build(a, { perturb: false });
    await build(b, { perturb: true });
    return checkFreshness({ ...options, dist: a, against: b });
  } finally {
    // Two whole site builds; left behind they fill a RAM-backed /tmp (litfish#595).
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------------------------
// Live: a deployed page's long-cached stylesheets and scripts. A warning list, never a failure
// (the owner's ruling of 2026-12-02: the deploy is not failed by it).
// `fetchImpl` answers like fetch (the real one by default).
export async function liveCheck(pageUrlString, html, { fetch: fetchImpl = globalThis.fetch } = {}) {
  const page = new URL(pageUrlString);
  const warnings = [];
  const seen = new Set();
  for (const ref of htmlRefs(html)) {
    let u;
    try { u = new URL(ref, page); } catch { continue; }
    if (u.origin !== page.origin || seen.has(u.pathname + u.search)) continue;
    if (!/\.(css|m?js)$/i.test(u.pathname)) continue;
    seen.add(u.pathname + u.search);
    let cc;
    try {
      const res = await fetchImpl(u.href, { method: "GET", redirect: "follow" });
      cc = parseCacheControl(res.headers.get("cache-control"));
      if (res.body && res.body.cancel) await res.body.cancel().catch(() => {});
    } catch (e) { warnings.push({ url: u.href, reason: `could not fetch it (${String(e.message || e).slice(0, 80)})` }); continue; }
    if (!cc.long) continue;
    const f = fingerprintOf(u.pathname + u.search, null);
    if (f.kind === "none") {
      warnings.push({ url: u.href, reason: `${cc.immutable ? "immutable" : "long max-age"} on a stable name (max-age=${cc.maxAge ?? "none"}${cc.immutable ? ", immutable" : ""}), the address carries no fingerprint (EV-PAGE-47/48)` });
    }
  }
  return warnings;
}

// ---------------------------------------------------------------------------------------------
// Live: a deployed page's head, and the two shapes the first paint waits on (app-kit #214;
// agents-policy #257). Both are warnings, never a failure, as with liveCheck above (the owner's
// ruling of 2026-12-02):
//   - a stylesheet in the head standing on an origin the product does not control (EV-PAGE-56:
//     the stylesheet the page waits on stands inline or rides a versioned long life; a
//     third-party origin is neither, and the paint waits on that origin on every wake and reload);
//   - a font stylesheet address carrying display=swap with no preload of the font standing in
//     the same head (EV-PAGE-55: swap with no preload guarantees the flicker - the text paints in
//     a fallback face, then swaps when the font lands).
// The case: on 2026-12-09 two products at once carried a render-blocking
// <link rel="stylesheet" href="https://fonts.googleapis.com/css2?...&display=swap"> in the head,
// no preload, and no automated check named it.
// `ownOrigins` names any further origins the product controls (its declared asset origins, as
// the live check's app table declares them); the page's own origin always counts as its own.
// Pure over the page's HTML: no fetch is made, so the flag stands on the served head alone.
export function headCheck(pageUrlString, html, { ownOrigins = [] } = {}) {
  const page = new URL(pageUrlString);
  const own = new Set([page.origin, ...ownOrigins]);
  const src = stripComments(String(html || ""));
  const lower = src.toLowerCase();
  let end = lower.indexOf("</head>");
  if (end < 0) end = lower.indexOf("<body");
  const head = end < 0 ? src : src.slice(0, end);
  const links = [];
  for (const m of head.matchAll(/<link\b([^>]*)>/gi)) {
    const a = attrsOf(m[1]);
    // A served page writes & in an address as &amp;; the browser decodes it before the
    // request, so the check reads the address the browser would.
    if (a.href) a.href = a.href.replace(/&amp;/gi, "&").replace(/&#0*38;/g, "&").replace(/&#x0*26;/gi, "&");
    links.push(a);
  }
  const fontPreloaded = links.some((a) => /\bpreload\b/i.test(a.rel || "") && /^font$/i.test(a.as || ""));
  const warnings = [];
  const seen = new Set();
  for (const a of links) {
    if (!a.href || !/\bstylesheet\b/i.test(a.rel || "")) continue;
    let u;
    try { u = new URL(a.href, page); } catch { continue; }
    if (seen.has(u.href)) continue;
    seen.add(u.href);
    if (!own.has(u.origin)) {
      warnings.push({ url: u.href, reason: `a stylesheet in the head stands on ${u.origin}, an origin the product does not control: the first paint waits on it (EV-PAGE-56)` });
    }
    if (u.searchParams.get("display") === "swap" && !fontPreloaded) {
      warnings.push({ url: u.href, reason: "the font stylesheet address carries display=swap and no preload of the font stands in the head: the text paints in a fallback face and swaps when the font lands (EV-PAGE-55)" });
    }
  }
  return warnings;
}

// ---------------------------------------------------------------------------------------------
// CLI

function cli(argv) {
  const o = { pages: [] };
  let json = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--dist") o.dist = argv[++i];
    else if (a === "--headers") o.headers = argv[++i];
    else if (a === "--rules") o.rules = JSON.parse(readFileSync(argv[++i], "utf8")).map((r) => ({ ...r, match: typeof r.match === "string" && r.match.startsWith("re:") ? new RegExp(r.match.slice(3)) : r.match }));
    else if (a === "--page") o.pages.push(argv[++i]);
    else if (a === "--against") o.against = argv[++i];
    else if (a === "--json") json = true;
    else { console.error(`freshness: unknown argument ${a}`); return 2; }
  }
  if (!o.dist) { console.error("usage: node freshness/freshness.mjs --dist <dir> [--headers <file>] [--rules <rules.json>] [--page <file> ...] [--against <dir2>] [--json]"); return 2; }
  const r = checkFreshness(o);
  if (json) { console.log(JSON.stringify(r, null, 2)); return r.ok ? 0 : 1; }
  console.log(`freshness: ${r.references} addresses referenced, ${r.assets.length} with a long life`);
  for (const a of r.assets) console.log(`  long: ${a.url}  ${a.cacheControl}  [${a.fingerprint}${a.verified ? ", " + a.verified : ""}]`);
  for (const w of r.warnings) console.log(`  warn: ${w.file}: ${w.reason}`);
  for (const f of r.failures) console.log(`  FAIL: ${f.file}: ${f.reason}`);
  console.log(r.ok ? "freshness: ok" : `freshness: FAIL (${r.failures.length})`);
  return r.ok ? 0 : 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = cli(process.argv.slice(2));
