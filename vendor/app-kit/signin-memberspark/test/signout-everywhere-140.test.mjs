// app-kit #140 (owner ruling 2026-11-29, EV-SIGN-9): there is no per-app
// sign-out. handle()'s sign-out ends the MemberSpark session, and the
// centre's back-channel logout ends every other app's session under it,
// in one act with no confirmation page. Two apps on two origins, one
// person, one centre session. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { createMemberSparkKit, ROUTES } from "../memberspark.js";
import { fakeMemberSpark } from "../fake.js";
import { handle, currentSession } from "../handle.js";
import { d1 } from "../../signin-shared/test/d1-stand-in.mjs";

const MIGRATIONS = new URL("../../signin-shared/migrations/", import.meta.url);
const SEAL = crypto.randomUUID() + crypto.randomUUID();

async function twoApps() {
  const apps = new Map();
  // The centre's back-channel push reaches the app's own handle().
  const fake = await fakeMemberSpark({
    deliver: async (url, init) => {
      const app = apps.get(new URL(url).origin);
      if (!app) return new Response(null, { status: 502 });
      return (await app.call(new Request(url, init))) ?? new Response(null, { status: 404 });
    },
  });
  fake.seedAccount({ sub: "person-1", name: "Test Person", email: "person@example.test", sid: "centre-session-1" });
  async function app(name) {
    const origin = `https://${name}.example.test`;
    const clientId = `app-${name}`;
    fake.seedClient({ clientId, clientSecret: "test-secret", redirectUri: origin + ROUTES.callback, backchannelLogoutUri: origin + ROUTES.backchannelLogout });
    const kit = createMemberSparkKit({
      clientId, clientSecret: "test-secret", redirectUri: origin + ROUTES.callback, issuer: fake.issuer,
      fetch: (url, opts) => fake.fetch(new Request(url, opts)),
    });
    const db = d1();
    for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith(".sql")).sort()) await db.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
    const hooks = { account: async (identity) => (identity.sub === "person-1" ? "acct-1" : null) };
    const options = { kit, db, secret: SEAL };
    const jar = new Map();
    const keep = (res) => {
      if (!res) return res;
      for (const line of res.headers.getSetCookie()) {
        const [pair, ...attrs] = line.split(";");
        const i = pair.indexOf("=");
        const n = pair.slice(0, i).trim();
        const v = pair.slice(i + 1).trim();
        if (v === "" || attrs.some((a) => /max-age=0\b/i.test(a.trim()))) jar.delete(n);
        else jar.set(n, v);
      }
      return res;
    };
    const cookie = () => [...jar].map(([n, v]) => `${n}=${v}`).join("; ");
    const call = (request) => handle(request, {}, { waitUntil() {} }, hooks, options);
    const a = { origin, jar, call, signedIn: async () => !!(await currentSession(new Request(origin + "/", { headers: { cookie: cookie() } }), options, {})) };
    // The browser's road from one of this app's addresses: its own hops
    // carry its cookies; the centre's are the fake's, signed in as person-1.
    a.ride = async (path, init = {}) => {
      const hops = [];
      let res = keep(await call(new Request(origin + path, { ...init, headers: { cookie: cookie(), ...(init.headers || {}) } })));
      for (let i = 0; i < 10 && res && res.status >= 300 && res.status < 400; i++) {
        const to = new URL(res.headers.get("location"), origin);
        hops.push(to);
        if (to.origin === origin) { res = keep(await call(new Request(to, { headers: { cookie: cookie() } }))); continue; }
        to.searchParams.set("fake_sub", "person-1");
        res = await fake.fetch(new Request(to.toString()));
      }
      return { hops, res };
    };
    apps.set(origin, a);
    return a;
  }
  return { fake, A: await app("a"), B: await app("b") };
}

const signOut = (app) => app.ride(ROUTES.signOut ?? "/auth/memberspark/sign-out", { method: "POST", headers: { origin: app.origin } });

test("signing out in app A ends app B's session too, with no click and no MemberSpark page between", async () => {
  const { A, B } = await twoApps();
  await A.ride("/auth/memberspark/sign-in?returnTo=/a-page");
  await B.ride("/auth/memberspark/sign-in?returnTo=/b-page");
  assert.equal(await A.signedIn(), true);
  assert.equal(await B.signedIn(), true);

  const { hops, res } = await signOut(A);
  assert.equal(hops[0].pathname, "/oauth2/logout");
  assert.equal(hops[0].searchParams.get("logout_hint"), "centre-session-1", "the sign-out names the centre session");
  const last = hops.at(-1);
  assert.equal(last.origin + last.pathname, A.origin + "/auth/memberspark/signed-out", "MemberSpark sends the person straight back, no confirmation page");
  assert.equal(res, null, "the signed-out page is the app's own");

  assert.equal(await A.signedIn(), false, "app A signed out");
  assert.equal(await B.signedIn(), false, "app B reads signed out, with no click in it");
});

test("the centre's push reaches every app signed in under that centre session, and no other", async () => {
  const { fake, A, B } = await twoApps();
  await A.ride("/auth/memberspark/sign-in");
  await B.ride("/auth/memberspark/sign-in");
  await signOut(B);
  const pushes = fake.sentTo.filter((s) => s.kind === "logout").map((s) => new URL(s.url).origin).sort();
  assert.deepEqual(pushes, [A.origin, B.origin]);
});

test("a sign-out naming no live centre session ends only this app's session and pushes nothing", async () => {
  const { fake, A, B } = await twoApps();
  await A.ride("/auth/memberspark/sign-in");
  await B.ride("/auth/memberspark/sign-in");
  const res = await fake.fetch(new Request(`${fake.issuer}/oauth2/logout?client_id=app-a&logout_hint=not-a-session`));
  assert.equal(res.status, 200, "the centre asks the person instead");
  assert.equal(fake.sentTo.filter((s) => s.kind === "logout").length, 0);
  assert.equal(await B.signedIn(), true);
});
