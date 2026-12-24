// app-kit #63: an app whose MemberSpark client registered a callback of
// its own (certifiablemedia's /shop/owner-callback, from before the kit)
// names it in options.callbackPath, and handle() answers the callback
// there. Every sign-in restart the kit sends goes to the app's own
// signInPage, so no wrapper rewrites a path or a Location.
// Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createMemberSparkKit } from "../memberspark.js";
import { fakeMemberSpark } from "../fake.js";
import { handle, requireFresh } from "../handle.js";
import { d1 } from "../../signin-shared/test/d1-stand-in.mjs";
import { REFUSAL_CODES } from "../../signin-shared/refusals.js";

const PRODUCT = "https://product.example.test";
const CALLBACK = "/shop/owner-callback";
const SIGN_IN = "/shop/owner-signin";
const REDIRECT = PRODUCT + CALLBACK;
const SEAL = crypto.randomUUID() + crypto.randomUUID();
const MIGRATIONS = new URL("../../signin-shared/migrations/", import.meta.url);

async function rig(extra = {}) {
  const fake = await fakeMemberSpark();
  fake.seedClient({ clientId: "testproduct", clientSecret: "test-secret", redirectUri: REDIRECT });
  fake.seedAccount({ sub: "person-1", name: "Test Person", email: "person@example.test" });
  const kit = createMemberSparkKit({
    clientId: "testproduct", clientSecret: "test-secret", redirectUri: REDIRECT, issuer: fake.issuer,
    fetch: (url, opts) => fake.fetch(new Request(url, opts)),
  });
  const db = d1();
  for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith(".sql")).sort()) await db.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  const told = [];
  const hooks = { account: async (identity) => (identity.sub === "person-1" ? "acct-1" : null), refused: async (r) => { told.push(r); },
    pages: { productName: "Test Product", refusals: Object.fromEntries(REFUSAL_CODES.map((c) => [c, { title: c, body: c }])) } };
  const options = { kit, db, secret: SEAL, signInPage: SIGN_IN, callbackPath: CALLBACK, ...extra };
  const jar = new Map();
  const keep = (res) => {
    for (const line of res.headers.getSetCookie()) {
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
    return res && keep(res);
  };
  async function ride(path) {
    const hops = [];
    let res = await send(path);
    for (let i = 0; i < 10 && res && res.status >= 300 && res.status < 400; i++) {
      const to = new URL(res.headers.get("location"), PRODUCT);
      hops.push(to);
      if (to.origin === PRODUCT) { res = await send(to.pathname + to.search); continue; }
      to.searchParams.set("fake_sub", "person-1");
      res = await fake.fetch(new Request(to.toString()));
    }
    return { hops, res };
  }
  return { send, ride, jar, told, options, iss: encodeURIComponent(fake.issuer) };
}

test("callbackPath: the full-page road ends signed in through the app's own registered callback", async () => {
  const { ride, jar } = await rig();
  const { hops } = await ride(SIGN_IN + "?returnTo=/private");
  assert.ok(hops.some((u) => u.origin === PRODUCT && u.pathname === CALLBACK), "the centre answers at the registered callback");
  const last = hops.at(-1);
  assert.equal(last.origin + last.pathname, PRODUCT + "/private");
  assert.ok(jar.has("app_session"));
});

test("callbackPath: a callback with no flow restarts at the app's own sign-in address", async () => {
  const { send, told, iss } = await rig();
  const res = await send(`${CALLBACK}?code=x&state=y&iss=${iss}&returnTo=/private`);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), SIGN_IN + "?again=1&returnTo=%2Fprivate");
  assert.equal(told.at(-1).code, "no_flow");
});

test("callbackPath: the recover road's one restart goes to the app's sign-in, and its retry mark reaches the app's callback", async () => {
  const { send, iss } = await rig({ roads: { recover: true } });
  const res = await send(`${CALLBACK}?code=x&state=y&iss=${iss}`);
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), SIGN_IN + "?again=1");
  const retry = res.headers.getSetCookie().find((l) => l.startsWith("app_ms_retry=1"));
  assert.match(retry, new RegExp(`Path=${CALLBACK};`));
  const again = await send(`${CALLBACK}?code=x&state=y&iss=${iss}`);
  assert.equal(again.headers.get("x-refusal-code"), "failed");
  assert.ok(again.headers.getSetCookie().some((l) => l.startsWith("app_ms_retry=;") && l.includes(`Path=${CALLBACK};`)));
});

test("signInPage: requireFresh with no session sends the person to the app's own sign-in address", async () => {
  const { options } = await rig();
  const res = await requireFresh(new Request(PRODUCT + "/shop/orders?x=1"), "refund", options, {});
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), SIGN_IN + "?returnTo=%2Fshop%2Forders%3Fx%3D1");
});

test("callbackPath: the kit's own callback address still answers, so a second registration keeps working", async () => {
  const { send, iss } = await rig();
  const res = await send(`/auth/memberspark/callback?code=x&state=y&iss=${iss}`);
  assert.equal(res.status, 303);
});

test("callbackPath: must be a path of the app's own and not another kit road", async () => {
  for (const bad of ["shop/cb", "//evil.example/cb", "/auth/memberspark/sign-in", "/", 7]) {
    const { send } = await rig({ callbackPath: bad });
    await assert.rejects(send(CALLBACK), /options\.callbackPath must be a path of the product's own/);
  }
});
