// app-kit #193: the fake's orgs.mine answers in the real
// centre's shape — { organizations: [...] }, its rows carrying
// joined_at — and creating an organization seats its creator
// as a full member with owner standing, the way the real
// centre's create handler commits in one act (the
// organizations row, an organization_members row for the
// creator with state 'full', an organization_standing row
// naming the creator 'owner'; MemberSpark
// service/src/membership.js, confirmed 2026-12-02). Before
// this, mine answered a bare array with no joined_at and a
// creation seated nobody, so product suites hand-wrote
// doubles (SocietySpark's tests/membership-double.js) for a
// road the fake already stood in for.
//
// Run with node --test, like the rest of the kit's tests.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeMemberSpark } from "../fake.js";

const BASIC = "Basic " + Buffer.from("testproduct:test-secret").toString("base64");

async function rig() {
  const fake = await fakeMemberSpark();
  fake.seedClient({ clientId: "testproduct", clientSecret: "test-secret", redirectUri: "https://product.example.test/auth/callback" });
  fake.seedAccount({ sub: "person-1", name: "Test Person", email: "person@example.test" });
  fake.seedAccount({ sub: "person-2", name: "Second Person", email: "second@example.test" });
  fake.seedOrganization({
    id: "org-1", name: "Test Org",
    members: [{ sub: "person-1", role: "admin", status: "active", paid_up_until: null }],
  });
  return fake;
}

const get = (fake, path) => fake.fetch(new Request(fake.issuer + path, { headers: { authorization: BASIC } }));
const post = (fake, path, body) => fake.fetch(new Request(fake.issuer + path, {
  method: "POST",
  headers: { authorization: BASIC, "content-type": "application/json" },
  body: JSON.stringify(body),
}));

test("mine answers { organizations: [...] }, its rows carrying joined_at", async () => {
  const fake = await rig();
  const res = await get(fake, "/api/v1/accounts/person-1/organizations");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.ok(!Array.isArray(body), "the answer is an object, not a bare array");
  assert.ok(Array.isArray(body.organizations));
  const row = body.organizations.find((o) => o.id === "org-1");
  assert.ok(row, "the seeded organization stands in the list");
  assert.equal(row.name, "Test Org");
  assert.equal(row.state, "full");
  assert.equal(row.standing, "admin");
  assert.equal(typeof row.joined_at, "string");
  assert.ok(!Number.isNaN(Date.parse(row.joined_at)), "joined_at is a timestamp");
});

test("creating an organization seats its creator, and mine lists it", async () => {
  const fake = await rig();
  const acting = await fake.mintFedcmToken({ clientId: "testproduct", sub: "person-2", nonce: "n-1" });
  const res = await post(fake, "/api/v1/organizations", { name: "New Org", acting_id_token: acting });
  assert.equal(res.status, 201);
  const created = await res.json();
  const mine = await (await get(fake, "/api/v1/accounts/person-2/organizations")).json();
  const row = mine.organizations.find((o) => o.id === created.id);
  assert.ok(row, "the creator's mine lists the new organization");
  assert.equal(row.name, "New Org");
  assert.equal(row.standing, "owner");
  assert.equal(row.state, "full");
  assert.ok(!Number.isNaN(Date.parse(row.joined_at)), "the creator's row carries joined_at");
  const members = await (await get(fake, "/api/v1/organizations/" + created.id + "/members")).json();
  // (The list answers { members, next_cursor } since #204.)
  assert.deepEqual(members.members.map((r) => r.sub), ["person-2"]);
});

test("a creation whose acting token names nobody is refused", async () => {
  const fake = await rig();
  const res = await post(fake, "/api/v1/organizations", { name: "New Org", acting_id_token: "id-token" });
  assert.equal(res.status, 403);
});
