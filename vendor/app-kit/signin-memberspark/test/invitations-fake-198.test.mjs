// app-kit #198: the fake stands in for the centre's
// invitation roads — the send records, the list answers in
// the centre's shape ({ invitations, next_cursor }, #1781),
// and an accept turns the invitation accepted and seats the
// accepting person as a member, the way the real centre
// commits it. Before this, the list fell through to the
// fake's 404 and the send answered a bare 202 recording
// nothing, so a product rig whose societies stand switched
// to the centre faulted ordinary pages that read a person's
// standing invitations (found from SocietySpark #260).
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

test("the list answers in the centre's shape, empty before any send", async () => {
  const fake = await rig();
  const res = await get(fake, "/api/v1/organizations/org-1/invitations?state=sent");
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.deepEqual(body.invitations, []);
  assert.equal(body.next_cursor, null);
});

test("a send records the invitations and the list names them as sent", async () => {
  const fake = await rig();
  const acting = await fake.mintFedcmToken({ clientId: "testproduct", sub: "person-1", nonce: "n-1" });
  const res = await post(fake, "/api/v1/organizations/org-1/invitations", { emails: ["second@example.test"], mail: false, acting_id_token: acting });
  assert.equal(res.status, 200);
  const sent = await res.json();
  assert.equal(sent.invitations.length, 1);
  assert.equal(sent.invitations[0].email, "second@example.test");
  assert.equal(sent.invitations[0].state, "sent");
  assert.ok(sent.invitations[0].id, "the recorded invitation carries its id");
  const list = await (await get(fake, "/api/v1/organizations/org-1/invitations?state=sent")).json();
  assert.deepEqual(list.invitations.map((i) => i.email), ["second@example.test"]);
  const accepted = await (await get(fake, "/api/v1/organizations/org-1/invitations?state=accepted")).json();
  assert.deepEqual(accepted.invitations, []);
});

test("an accept turns the invitation accepted and seats the accepting person", async () => {
  const fake = await rig();
  const actingSend = await fake.mintFedcmToken({ clientId: "testproduct", sub: "person-1", nonce: "n-1" });
  const sent = await (await post(fake, "/api/v1/organizations/org-1/invitations", { emails: ["second@example.test"], mail: false, acting_id_token: actingSend })).json();
  const id = sent.invitations[0].id;
  const actingAccept = await fake.mintFedcmToken({ clientId: "testproduct", sub: "person-2", nonce: "n-2" });
  const res = await post(fake, "/api/v1/invitations/" + encodeURIComponent(id) + "/accept", { acting_id_token: actingAccept });
  assert.equal(res.status, 200);
  assert.equal((await res.json()).state, "accepted");
  const stillSent = await (await get(fake, "/api/v1/organizations/org-1/invitations?state=sent")).json();
  assert.deepEqual(stillSent.invitations, []);
  const mine = await (await get(fake, "/api/v1/accounts/person-2/organizations")).json();
  assert.ok(mine.organizations.some((o) => o.id === "org-1"), "the accepting person stands as a member of the organization");
});

test("an accept whose acting token names nobody is refused, and the invitation stands", async () => {
  const fake = await rig();
  const actingSend = await fake.mintFedcmToken({ clientId: "testproduct", sub: "person-1", nonce: "n-1" });
  const sent = await (await post(fake, "/api/v1/organizations/org-1/invitations", { emails: ["second@example.test"], mail: false, acting_id_token: actingSend })).json();
  const id = sent.invitations[0].id;
  const res = await post(fake, "/api/v1/invitations/" + encodeURIComponent(id) + "/accept", { acting_id_token: "id-token" });
  assert.equal(res.status, 403);
  const list = await (await get(fake, "/api/v1/organizations/org-1/invitations?state=sent")).json();
  assert.deepEqual(list.invitations.map((i) => i.email), ["second@example.test"]);
});
