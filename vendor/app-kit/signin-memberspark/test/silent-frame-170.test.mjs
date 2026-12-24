// app-kit #170: the silent road must answer inside the frame with the kit's
// word, never a landing on the product's own page (which a product that
// refuses framing blocks: "Framing '/' violates frame-ancestors 'none'").
// The start goes to the centre; every callback word - signed out, no flow
// (the cross-site hop withholds the Lax flow cookie), refused issuer - is
// a 200 word page told to the parent, with no Location, and the kit adds no
// header that forbids framing. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { handle, APP_ROUTES } from "../handle.js";
import { createMemberSparkKit, POPUP_FAILED_TYPE, SILENT_REQUIRED_TYPE } from "../memberspark.js";
import { fakeMemberSpark } from "../fake.js";
import { d1 } from "../../signin-shared/test/d1-stand-in.mjs";

const PRODUCT = "https://product.example.test";
const SEAL = crypto.randomUUID() + crypto.randomUUID();
const MIGRATIONS = new URL("../../signin-shared/migrations/", import.meta.url);

async function rig() {
  const fake = await fakeMemberSpark();
  fake.seedClient({ clientId: "testproduct", clientSecret: "test-secret", redirectUri: PRODUCT + "/auth/memberspark/callback" });
  const kit = createMemberSparkKit({
    clientId: "testproduct", clientSecret: "test-secret", redirectUri: PRODUCT + "/auth/memberspark/callback", issuer: fake.issuer,
    fetch: (url, opts) => fake.fetch(new Request(url, opts)),
  });
  const db = d1();
  for (const f of readdirSync(MIGRATIONS).filter((n) => n.endsWith(".sql")).sort()) await db.exec(readFileSync(new URL(f, MIGRATIONS), "utf8"));
  const options = { kit, db, secret: SEAL };
  const send = (path, headers = {}) => handle(new Request(PRODUCT + path, { headers: { "sec-fetch-dest": "iframe", ...headers } }), {}, { waitUntil() {} }, { account: async () => null }, options);
  return { fake, send };
}

function assertFramable(res) {
  assert.equal(res.headers.get("x-frame-options"), null);
  assert.ok(!/frame-ancestors/i.test(res.headers.get("content-security-policy") ?? ""), "the kit sets no frame-ancestors");
}

test("the silent start in a frame goes to the centre with prompt=none, not to the product's page", async () => {
  const { fake, send } = await rig();
  const res = await send(APP_ROUTES.silent + "?returnTo=%2F");
  assert.equal(res.status, 302);
  const to = new URL(res.headers.get("location"));
  assert.equal(to.origin, new URL(fake.issuer).origin);
  assert.equal(to.searchParams.get("prompt"), "none");
});

test("the whole silent chain ends in the kit's word page in the frame", async () => {
  const { fake, send } = await rig();
  const start = await send(APP_ROUTES.silent + "?returnTo=%2F");
  const cookie = start.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");
  const state = new URL(start.headers.get("location")).searchParams.get("state");
  const back = APP_ROUTES.callback + "?error=login_required&state=" + state + "&iss=" + encodeURIComponent(fake.issuer);
  const res = await send(back, { cookie });
  assert.equal(res.status, 200, `answered ${res.status} ${res.headers.get("location") ?? ""}`);
  assert.equal(res.headers.get("location"), null);
  const body = await res.text();
  assert.ok(body.includes(SILENT_REQUIRED_TYPE) && body.includes("parent"), body);
  assertFramable(res);
});

test("the cross-site hop that withholds the flow cookie still ends in a word page in the frame", async () => {
  const { fake, send } = await rig();
  const start = await send(APP_ROUTES.silent + "?returnTo=%2F");
  const state = new URL(start.headers.get("location")).searchParams.get("state");
  const back = APP_ROUTES.callback + "?error=login_required&state=" + state + "&iss=" + encodeURIComponent(fake.issuer);
  const res = await send(back);
  assert.equal(res.status, 200, `answered ${res.status} ${res.headers.get("location") ?? ""}`);
  assert.equal(res.headers.get("location"), null);
  assert.ok((await res.text()).includes(POPUP_FAILED_TYPE));
  assertFramable(res);
});
