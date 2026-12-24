// app-kit #204: the fake stands in for the centre's four
// membership roads the product door suites exercise, in the
// shapes the kit's own membership client calls. Before this,
// the members list answered a bare array with no state filter
// (the client and the facades read { members, next_cursor },
// paged by state), member remove had no road at all (the
// centre's last_owner word is what a removal is judged on),
// the join-request list did not stand, and the ask road
// answered a bare 202 and recorded nothing, so neither the
// list nor the approve/refuse decisions could be read back.
// The suites also lean on two affordances the fake lacked:
// an armed one-shot refusal on the next centre read, and
// field-level seeding (a membership's joined_at, an
// invitation's expires_at, an ask's asked_at). Two shapes
// more stood between the last two suites and the fake: an
// approved join request did not seat the asker, where the
// real centre seats them in the same act, and the fake kept
// no record of the writes it carried out, where the suites
// read their double's writes log — act, id, acting person,
// and the invitation send's mail flag. SocietySpark's
// door suites hand-wrote a membership double for all of it
// (SocietySpark #276); these are the roads it modelled, read
// from the kit's client and the centre's own answers as the
// real-centre test pins them (membership/test/
// real-centre-1761.test.mjs).
//
// Run with node --test, like the rest of the kit's tests.
import test from "node:test";
import assert from "node:assert/strict";
import { fakeMemberSpark } from "../fake.js";
import { createMemberSparkKit } from "../memberspark.js";
import { createMembership } from "../../membership/membership.js";

const REDIRECT = "https://product.example.test/auth/callback";

async function rig() {
  const fake = await fakeMemberSpark();
  fake.seedClient({ clientId: "testproduct", clientSecret: "test-secret", redirectUri: REDIRECT });
  fake.seedAccount({ sub: "person-1", name: "Test Person", email: "person@example.test" });
  fake.seedAccount({ sub: "person-2", name: "Second Person", email: "second@example.test" });
  fake.seedAccount({ sub: "person-3", name: "Third Person", email: "third@example.test" });
  const discovery = await (await fake.fetch(new Request(fake.issuer + "/.well-known/openid-configuration"))).json();
  const kit = createMemberSparkKit({
    clientId: "testproduct",
    clientSecret: "test-secret",
    redirectUri: REDIRECT,
    issuer: discovery.issuer,
    fetch: (url, opts = {}) => fake.fetch(new Request(url, opts)),
  });
  const ms = createMembership(kit);
  const acting = (sub) => fake.mintFedcmToken({ clientId: "testproduct", sub, nonce: "n-" + sub });
  return { fake, kit, ms, acting };
}

test("the members list answers { members, next_cursor }, filtered by state", async () => {
  const { fake, ms } = await rig();
  fake.seedOrganization({
    id: "org-1", name: "Test Org",
    members: [
      { sub: "person-1", role: "owner", status: "active", joined_at: "2026-10-01T09:00:00.000Z" },
      { sub: "person-2", role: "member", status: "active" },
      { sub: "person-3", role: "member", status: "lapsed" },
    ],
  });
  const page = await ms.members.list("org-1");
  assert.ok(!Array.isArray(page), "the answer is an object, not a bare array");
  assert.ok(Array.isArray(page.members));
  assert.equal(page.next_cursor, null);
  const bySub = Object.fromEntries(page.members.map((r) => [r.sub, r]));
  assert.equal(bySub["person-1"].state, "full");
  assert.equal(bySub["person-1"].standing, "owner");
  assert.equal(bySub["person-1"].joined_at, "2026-10-01T09:00:00.000Z");
  assert.equal(bySub["person-2"].state, "full");
  assert.equal(bySub["person-2"].standing, null);
  assert.equal(bySub["person-3"].state, "lapsed");
  const full = await ms.members.list("org-1", { state: "full" });
  assert.deepEqual(full.members.map((r) => r.sub), ["person-1", "person-2"]);
  const lapsed = await ms.members.list("org-1", { state: "lapsed" });
  assert.deepEqual(lapsed.members.map((r) => r.sub), ["person-3"]);
  // The Spec 2 call reads the same road and the same envelope.
  assert.equal((await ms.members.members("org-1")).members.length, 3);
});

test("the members list pages by cursor, 200 a page", async () => {
  const { fake, ms } = await rig();
  const members = Array.from({ length: 205 }, (_, i) => ({ sub: "bulk-" + i, role: "member", status: "active" }));
  fake.seedOrganization({ id: "org-2", name: "Big Org", members });
  const page1 = await ms.members.list("org-2");
  assert.equal(page1.members.length, 200);
  assert.ok(page1.next_cursor, "a full page names the next cursor");
  const page2 = await ms.members.list("org-2", { cursor: page1.next_cursor });
  assert.equal(page2.members.length, 5);
  assert.equal(page2.next_cursor, null);
  const subs = new Set([...page1.members, ...page2.members].map((r) => r.sub));
  assert.equal(subs.size, 205);
});

test("a removal ends the membership and answers { ended_reason: 'removed' }", async () => {
  const { fake, ms, acting } = await rig();
  fake.seedOrganization({
    id: "org-1", name: "Test Org",
    members: [
      { sub: "person-1", role: "owner", status: "active" },
      { sub: "person-2", role: "member", status: "active" },
    ],
  });
  const out = await ms.members.remove("org-1", "person-2", await acting("person-1"));
  assert.equal(out.ended_reason, "removed");
  const full = await ms.members.list("org-1", { state: "full" });
  assert.deepEqual(full.members.map((r) => r.sub), ["person-1"]);
  const ended = await ms.members.list("org-1", { state: "ended" });
  assert.deepEqual(ended.members.map((r) => r.sub), ["person-2"]);
  assert.deepEqual((await ms.orgs.mine("person-2")).organizations, [], "an ended membership is not belonging");
});

test("removing the last owner is refused with the centre's last_owner word", async () => {
  const { fake, ms, acting } = await rig();
  fake.seedOrganization({
    id: "org-1", name: "Test Org",
    members: [
      { sub: "person-1", role: "owner", status: "active" },
      { sub: "person-2", role: "member", status: "active" },
    ],
  });
  await assert.rejects(
    ms.members.remove("org-1", "person-1", await acting("person-1")),
    (e) => e.code === "last_owner",
  );
  const full = await ms.members.list("org-1", { state: "full" });
  assert.deepEqual(full.members.map((r) => r.sub), ["person-1", "person-2"], "the refused removal changed nothing");
  // With a second owner standing, the removal is allowed.
  fake.seedMembership("org-1", "person-2", { role: "owner" });
  const out = await ms.members.remove("org-1", "person-1", await acting("person-2"));
  assert.equal(out.ended_reason, "removed");
});

test("a removal of nobody standing is refused not_found; a token naming nobody is refused", async () => {
  const { fake, ms, acting } = await rig();
  fake.seedOrganization({
    id: "org-1", name: "Test Org",
    members: [{ sub: "person-2", role: "member", status: "active" }],
  });
  await assert.rejects(
    ms.members.remove("org-1", "person-3", await acting("person-1")),
    (e) => e.code === "not_found",
  );
  await assert.rejects(
    ms.members.remove("org-1", "person-2", "id-token"),
    (e) => e.status === 403,
  );
  const full = await ms.members.list("org-1", { state: "full" });
  assert.deepEqual(full.members.map((r) => r.sub), ["person-2"], "the refused removals changed nothing");
});

test("join requests: an ask records, the list reads it back, approve and refuse record their decisions", async () => {
  const { fake, ms, acting } = await rig();
  fake.seedOrganization({
    id: "org-1", name: "Test Org",
    members: [{ sub: "person-1", role: "owner", status: "active" }],
  });
  const ask = await ms.joinRequests.ask("org-1", await acting("person-2"));
  assert.equal(ask.state, "asked");
  assert.ok(ask.id, "the recorded ask carries its id");
  assert.equal(ask.sub, "person-2");
  assert.equal(ask.account_id, "person-2");
  assert.ok(!Number.isNaN(Date.parse(ask.asked_at)), "the ask carries asked_at");
  const open = await ms.joinRequests.list("org-1", { state: "asked" }, await acting("person-1"));
  assert.deepEqual(open.join_requests.map((r) => r.id), [ask.id]);
  assert.equal(open.next_cursor, null);
  const approved = await ms.joinRequests.approve(ask.id, await acting("person-1"));
  assert.equal(approved.state, "approved");
  assert.deepEqual((await ms.joinRequests.list("org-1", { state: "asked" }, await acting("person-1"))).join_requests, []);
  const decided = await ms.joinRequests.list("org-1", { state: "approved" }, await acting("person-1"));
  assert.deepEqual(decided.join_requests.map((r) => r.id), [ask.id], "the decision reads back on the list");
  const ask3 = await ms.joinRequests.ask("org-1", await acting("person-3"));
  const refused = await ms.joinRequests.refuse(ask3.id, await acting("person-1"));
  assert.equal(refused.state, "refused");
  const all = await ms.joinRequests.list("org-1", {}, await acting("person-1"));
  assert.deepEqual(Object.fromEntries(all.join_requests.map((r) => [r.id, r.state])), { [ask.id]: "approved", [ask3.id]: "refused" });
  await assert.rejects(
    ms.joinRequests.approve("jr_missing", await acting("person-1")),
    (e) => e.code === "not_found",
  );
  await assert.rejects(
    ms.joinRequests.refuse(ask3.id, "id-token"),
    (e) => e.status === 403,
  );
});

test("the join-request list pages by cursor, and a seeded ask carries its asked_at", async () => {
  const { fake, ms, acting } = await rig();
  fake.seedOrganization({ id: "org-9", name: "Big Org", members: [] });
  for (let i = 0; i < 205; i++) {
    fake.seedJoinRequest({ organization_id: "org-9", sub: "bulk-" + i, asked_at: "2026-11-26T00:00:00.000Z" });
  }
  const page1 = await ms.joinRequests.list("org-9", {}, await acting("person-1"));
  assert.equal(page1.join_requests.length, 200);
  assert.ok(page1.next_cursor, "a full page names the next cursor");
  assert.equal(page1.join_requests[0].asked_at, "2026-11-26T00:00:00.000Z", "the seeded asked_at stands on the row");
  const page2 = await ms.joinRequests.list("org-9", { cursor: page1.next_cursor }, await acting("person-1"));
  assert.equal(page2.join_requests.length, 5);
  assert.equal(page2.next_cursor, null);
});

test("an armed refusal fires on the next matching read only, once", async () => {
  const { fake, ms, acting } = await rig();
  fake.seedOrganization({
    id: "org-1", name: "Test Org",
    members: [{ sub: "person-1", role: "owner", status: "active" }],
  });
  fake.refuseNext(/\/members$/);
  await assert.rejects(ms.members.list("org-1"), (e) => e.status === 500);
  const after = await ms.members.list("org-1");
  assert.equal(after.members.length, 1, "the refusal stood down after firing once");
  // A read the pattern does not name does not spend the refusal.
  fake.refuseNext(/join-requests/);
  const members = await ms.members.list("org-1");
  assert.equal(members.members.length, 1, "an unmatched read answers and the refusal stands");
  await assert.rejects(
    ms.joinRequests.list("org-1", {}, await acting("person-1")),
    (e) => e.status === 500,
  );
  const asks = await ms.joinRequests.list("org-1", {}, await acting("person-1"));
  assert.deepEqual(asks.join_requests, [], "the refusal stood down after firing once");
});

test("field-level seeding: a membership's joined_at on a road-created organization, an invitation's expires_at", async () => {
  const { fake, ms, acting } = await rig();
  const created = await ms.orgs.create("Seeded Org", {}, await acting("person-1"));
  fake.seedMembership(created.id, "person-2", { joined_at: "2020-05-05T00:00:00.000Z" });
  const page = await ms.members.list(created.id);
  const row = page.members.find((r) => r.sub === "person-2");
  assert.ok(row, "the seeded membership stands in the list");
  assert.equal(row.joined_at, "2020-05-05T00:00:00.000Z");
  assert.equal(row.state, "full");
  const inv = fake.seedInvitation({ organization_id: created.id, email: "invited@example.test", expires_at: "2030-01-01T00:00:00.000Z" });
  const listed = await ms.invitations.list(created.id, { state: "sent" }, await acting("person-1"));
  const invRow = listed.invitations.find((i) => i.id === inv.id);
  assert.ok(invRow, "the seeded invitation stands in the list");
  assert.equal(invRow.expires_at, "2030-01-01T00:00:00.000Z");
  // An invitation the send road records carries the field too.
  await ms.invitations.send(created.id, ["fresh@example.test"], await acting("person-1"), { mail: false });
  const sent = await ms.invitations.list(created.id, { state: "sent" }, await acting("person-1"));
  const sentRow = sent.invitations.find((i) => i.email === "fresh@example.test");
  assert.ok(sentRow && "expires_at" in sentRow, "a sent invitation's row carries expires_at");
});

test("an approved join request seats the asker as a plain member; a refused one seats nobody", async () => {
  const { fake, ms, acting } = await rig();
  fake.seedOrganization({
    id: "org-1", name: "Test Org",
    members: [{ sub: "person-1", role: "owner", status: "active" }],
  });
  const ask = await ms.joinRequests.ask("org-1", await acting("person-2"));
  await ms.joinRequests.approve(ask.id, await acting("person-1"));
  const mine = await ms.orgs.mine("person-2");
  assert.deepEqual(mine.organizations.map((r) => [r.id, r.state, r.standing]), [["org-1", "full", null]],
    "the approved asker belongs, as a plain member");
  const page = await ms.members.list("org-1", { state: "full" });
  const row = page.members.find((r) => r.sub === "person-2");
  assert.ok(row, "the asker stands in the members list");
  assert.equal(row.standing, null);
  assert.equal(row.paid_through, null);
  assert.ok(!Number.isNaN(Date.parse(row.joined_at)), "the seat carries joined_at");
  const ask3 = await ms.joinRequests.ask("org-1", await acting("person-3"));
  await ms.joinRequests.refuse(ask3.id, await acting("person-1"));
  assert.deepEqual((await ms.orgs.mine("person-3")).organizations, [], "a refused ask seats nobody");
});

test("the call record: every membership write stands in it with its act, its id and its person", async () => {
  const { fake, ms, acting } = await rig();
  fake.seedOrganization({
    id: "org-1", name: "Test Org",
    members: [{ sub: "person-1", role: "owner", status: "active" }],
  });
  await ms.invitations.send("org-1", ["invited@example.test"], await acting("person-1"), { mail: false });
  const ask = await ms.joinRequests.ask("org-1", await acting("person-2"));
  await ms.joinRequests.approve(ask.id, await acting("person-1"));
  const ask3 = await ms.joinRequests.ask("org-1", await acting("person-3"));
  await ms.joinRequests.refuse(ask3.id, await acting("person-1"));
  const sent = await ms.invitations.list("org-1", { state: "sent" }, await acting("person-1"));
  await ms.invitations.accept(sent.invitations[0].id, await acting("person-2"));
  assert.deepEqual(fake.writes, [
    { act: "send", id: "org-1", by: "person-1", emails: ["invited@example.test"], mail: false },
    { act: "ask", id: "org-1", by: "person-2" },
    { act: "approve", id: ask.id, by: "person-1" },
    { act: "ask", id: "org-1", by: "person-3" },
    { act: "refuse", id: ask3.id, by: "person-1" },
    { act: "accept", id: sent.invitations[0].id, by: "person-2" },
  ]);
  // A refused call is no write: a decision under a token
  // naming nobody stands in the record not at all.
  await assert.rejects(ms.joinRequests.approve(ask.id, "id-token"));
  assert.equal(fake.writes.length, 6, "the refused decision added nothing");
});
