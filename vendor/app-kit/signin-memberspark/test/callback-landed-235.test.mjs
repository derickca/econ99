// app-kit #235: the callback road leaves word of the landing. Where a
// page journey's callback starts a session and lands the person on the
// page they asked for, the response also carries app_ms_landed - a
// short-lived, script-readable cookie naming that the arrival was just
// answered top-level. The page it lands on is a fresh tab's first
// document more often than not (the journey's hops are redirects, so
// the tab's sessionStorage stands empty, and the session cookie is
// HttpOnly): the arrival head script and check read the cookie and
// stand down, so the landing runs no bounce and no silent ask, and the
// only ask is the one the app's own deliberate road makes (the rig's
// grant sheet). A silent road's callback starts its session in place -
// no landing follows - and leaves no cookie. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createMemberSparkKit } from "../memberspark.js";
import { fakeMemberSpark } from "../fake.js";
import { handle } from "../handle.js";
import { d1 } from "../../signin-shared/test/d1-stand-in.mjs";
import { REFUSAL_CODES } from "../../signin-shared/refusals.js";

const PRODUCT = "https://product.example.test";
const CALLBACK = "/shop/owner-callback";
const SIGN_IN = "/shop/owner-signin";
const SILENT = "/auth/memberspark/silent";
const REDIRECT = PRODUCT + CALLBACK;
const SEAL = crypto.randomUUID() + crypto.randomUUID();
const MIGRATIONS = new URL("../../signin-shared/migrations/", import.meta.url);

async function rig() {
  const fake = await fakeMemberSpark();
  fake.seedClient({ clientId: "testproduct", clientSecret: "test-secret", redirectUri: REDIRECT });
  fake.seedAccount({ sub: "person-1", name: "Test Person", email: "person@example.test" });
  const kit = createMemberSparkKit({
    clientId: "testproduct", clientSecret: "test-secret", redirectUri: REDIRECT, issuer: fake.issuer,
    fetch: (url, opts) => fake.fetch(new Request(url, opts)),
  });
  const db = d1();
  for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith(".sql")).sort()) await db.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  const hooks = { account: async (identity) => (identity.sub === "person-1" ? "acct-1" : null), refused: async () => {},
    pages: { productName: "Test Product", refusals: Object.fromEntries(REFUSAL_CODES.map((c) => [c, { title: c, body: c }])) } };
  const options = { kit, db, secret: SEAL, signInPage: SIGN_IN, callbackPath: CALLBACK };
  const jar = new Map();
  const seen = []; // every response's set-cookie lines, with the path asked
  const keep = (path, res) => {
    const lines = res.headers.getSetCookie();
    if (lines.length) seen.push({ path, lines });
    for (const line of lines) {
      const [pair, ...attrs] = line.split(";");
      const i = pair.indexOf("=");
      const name = pair.slice(0, i).trim();
      const value = pair.slice(i + 1).trim();
      if (value === "" || attrs.some((a) => /max-age=0\b/i.test(a.trim()))) jar.delete(name);
      else jar.set(name, value);
    }
    return res;
  };
  const cookie = () => [...jar].map(([n, v]) => `${n}=${v}`).join("; ");
  const send = async (path, headers = {}) => {
    const res = await handle(new Request(PRODUCT + path, { headers: { cookie: cookie(), ...headers } }), {}, { waitUntil() {} }, hooks, options);
    return res && keep(path, res);
  };
  async function ride(path) {
    let res = await send(path);
    for (let i = 0; i < 10 && res && res.status >= 300 && res.status < 400; i++) {
      const to = new URL(res.headers.get("location"), PRODUCT);
      if (to.origin === PRODUCT) { res = await send(to.pathname + to.search); continue; }
      to.searchParams.set("fake_sub", "person-1");
      res = await fake.fetch(new Request(to.toString()));
      if (res) keep("centre", res);
    }
    return res;
  }
  return { send, ride, jar, seen };
}

const landedLines = (seen) => seen.flatMap((s) => s.lines).filter((l) => l.startsWith("app_ms_landed="));

test("a page journey's callback lands the session and the landed cookie together: script-readable, one minute", async () => {
  const { ride, jar, seen } = await rig();
  await ride(SIGN_IN + "?returnTo=/private");
  assert.ok(jar.has("app_session"), "the journey made the session");
  const lines = landedLines(seen);
  assert.equal(lines.length, 1, "exactly one landed line in the whole journey");
  const line = lines[0];
  assert.match(line, /^app_ms_landed=1; /, "the cookie stands with its word");
  assert.match(line, /Max-Age=60\b/, "it lives a minute: the landing follows within seconds, and no load long after may lean on it");
  assert.ok(!/HttpOnly/i.test(line), "it is script-readable: the head script and the check read document.cookie");
  const at = seen.find((s) => s.lines.some((l) => l.startsWith("app_ms_landed=")));
  assert.ok(at.path.startsWith(CALLBACK), "it is left by the callback road, the road that lands the journey: " + at.path);
});

test("a silent road's callback starts its session in place and leaves no landed cookie - no landing follows it", async () => {
  const { ride, jar, seen } = await rig();
  await ride(SILENT + "?returnTo=/boards");
  assert.ok(jar.has("app_session"), "the silent road made the session for a known person");
  assert.deepEqual(landedLines(seen), [], "no landed cookie on the silent road");
});
