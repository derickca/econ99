// app-kit #171 (GallerySpark #1462): the kit side of a pre-approved join. An organization's admin
// pre-approves the people on an import list (invitations.preApprove); when one of them later signs
// in, the product claims the pre-approval on that person's own fresh sign-in
// (invitations.claimPreApproved) and the person is a member with no second approval. The centre road
// is specified in docs/centre-roads/pre-approved-join-171.md; MemberSpark does not serve it yet, so
// the centre is a stub that answers as the spec says. Invented people only.
import test from "node:test";
import assert from "node:assert/strict";
import { createMemberSparkKit } from "../../signin-memberspark/memberspark.js";
import { createMembership } from "../membership.js";
import { fakeMemberSpark } from "../../signin-memberspark/fake.js";

const REDIRECT = "https://product.example.test/auth/callback";

async function rig(answer) {
  const fake = await fakeMemberSpark();
  fake.seedClient({ clientId: "testproduct", clientSecret: "test-secret", redirectUri: REDIRECT });
  const discovery = await (await fake.fetch(new Request(fake.issuer + "/.well-known/openid-configuration"))).json();
  const calls = [];
  const kit = createMemberSparkKit({
    clientId: "testproduct", clientSecret: "test-secret", redirectUri: REDIRECT, issuer: discovery.issuer,
    fetch: async (url, opts = {}) => {
      const u = new URL(url);
      if (!u.pathname.startsWith("/api/v1/")) return fake.fetch(new Request(url, opts));
      const call = { method: opts.method || "GET", path: u.pathname.replace(/^\/api\/v1/, ""), body: opts.body ? JSON.parse(opts.body) : null, auth: new Headers(opts.headers).get("authorization") };
      calls.push(call);
      return answer(call);
    },
  });
  return { calls, ms: createMembership(kit) };
}

test("preApprove: an admin's fresh sign-in sends the import list's emails to the organization's pre-approvals road", async () => {
  const { calls, ms } = await rig(() => Response.json({ pre_approvals: [{ id: "inv_1", email: "a@example.test", state: "sent" }] }, { status: 202 }));
  const out = await ms.invitations.preApprove("org_1", ["a@example.test"], "admin-id-token");
  assert.deepEqual(out, { pre_approvals: [{ id: "inv_1", email: "a@example.test", state: "sent" }] });
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].path, "/organizations/org_1/pre-approvals");
  assert.deepEqual(calls[0].body, { emails: ["a@example.test"], acting_id_token: "admin-id-token" });
  assert.match(calls[0].auth, /^Basic /, "the product's own client credential rides it");
});

test("preApprove: an empty list, a non-list, a group target or no acting token is refused before the centre is asked", async () => {
  const { calls, ms } = await rig(() => Response.json({}));
  await assert.rejects(ms.invitations.preApprove("org_1", [], "t"), /emails/);
  await assert.rejects(ms.invitations.preApprove("org_1", "a@example.test", "t"), /emails/);
  await assert.rejects(ms.invitations.preApprove("grp_1", ["a@example.test"], "t"), /organization/);
  await assert.rejects(ms.invitations.preApprove("org_1", ["a@example.test"]), /acting/);
  assert.equal(calls.length, 0);
});

test("preApprove: the centre's failure word rides the error, unchanged", async () => {
  const { ms } = await rig(() => Response.json({ error: "not_allowed" }, { status: 403 }));
  await assert.rejects(ms.invitations.preApprove("org_1", ["a@example.test"], "t"), (e) => e.code === "not_allowed" && e.status === 403);
});

test("claimPreApproved: the person's own fresh sign-in claims the pre-approval and joins", async () => {
  const { calls, ms } = await rig(() => Response.json({ organization_id: "org_1", sub: "person-1", state: "accepted" }));
  const out = await ms.invitations.claimPreApproved("org_1", "person-id-token");
  assert.deepEqual(out, { organization_id: "org_1", sub: "person-1", state: "accepted" });
  assert.equal(calls[0].method, "POST");
  assert.equal(calls[0].path, "/organizations/org_1/pre-approvals/claim");
  assert.deepEqual(calls[0].body, { acting_id_token: "person-id-token" });
});

test("claimPreApproved: no pre-approval standing for the person answers null, so the product asks as before", async () => {
  const { ms } = await rig(() => Response.json({ error: "not_found" }, { status: 404 }));
  assert.equal(await ms.invitations.claimPreApproved("org_1", "person-id-token"), null);
});

test("claimPreApproved: every other failure word is thrown with its code, never read as 'none stands'", async () => {
  for (const [word, status] of [["already_member", 409], ["needs_fresh_sign_in", 403], ["not_allowed", 403], ["not_connected", 403], ["account_suspended", 403]]) {
    const { ms } = await rig(() => Response.json({ error: word }, { status }));
    await assert.rejects(ms.invitations.claimPreApproved("org_1", "t"), (e) => e.code === word && e.status === status, word);
  }
  // A 404 with no centre word (a centre that does not serve the road yet) is a failure, not "none stands".
  const { ms } = await rig(() => new Response("not found", { status: 404 }));
  await assert.rejects(ms.invitations.claimPreApproved("org_1", "t"), (e) => e.status === 404 && e.code === null);
});

test("claimPreApproved: a claim that joins drops the held member reads, so the next read is fresh", async () => {
  let reads = 0;
  const { ms } = await rig((call) => {
    if (call.path === "/changes") return Response.json({ changes: [], cursor: null });
    if (call.method === "GET") { reads++; return Response.json({ organization_id: "org_1", members: reads }); }
    return Response.json({ organization_id: "org_1", sub: "person-1", state: "accepted" });
  });
  assert.equal((await ms.members.members("org_1")).members, 1);
  assert.equal((await ms.members.members("org_1")).members, 1, "held");
  await ms.invitations.claimPreApproved("org_1", "t");
  assert.equal((await ms.members.members("org_1")).members, 2, "dropped by the claim");
});

test("claimPreApproved: refused without an organization id or an acting token", async () => {
  const { calls, ms } = await rig(() => Response.json({}));
  await assert.rejects(ms.invitations.claimPreApproved("", "t"), /organization/);
  await assert.rejects(ms.invitations.claimPreApproved("org_1"), /acting/);
  assert.equal(calls.length, 0);
});

test("the sign-in kit carries the same two calls, as it carries every invitations call", async () => {
  const { ms } = await rig(() => Response.json({}));
  assert.equal(typeof ms.invitations.preApprove, "function");
  assert.equal(typeof ms.invitations.claimPreApproved, "function");
});
