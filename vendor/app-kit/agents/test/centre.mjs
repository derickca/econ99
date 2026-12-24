// A stand-in for the centre's one road the agents kit calls, POST
// /api/v1/ai-keys/check (app-kit #137), so agents/ runs its own suite
// from a copy with no sign-in kit beside it. It answers as the fake
// MemberSpark does: the key serves the calling product only when it
// stands in the key's list, at the key's level there; the Ops question
// answers admin standing, judged live. Every person is invented.
import { aiKeyCheck } from "../agents.js";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const randomText = (n) => Array.from(crypto.getRandomValues(new Uint8Array(n)), (b) => B32[b % 32]).join("");

export function fakeKeyCentre({ clientId = "testproduct" } = {}) {
  const aiKeys = new Map(); // full key -> { sub, key_id, key_name, access, valid, covers, levels, admin }

  async function mintAiKey({ clientId: home, sub, access, covers, levels, admin = false }) {
    const body = `msk_${home}_${randomText(16)}_${randomText(32)}`;
    const key = `${body}_${await aiKeyCheck(body)}`;
    aiKeys.set(key, {
      sub, key_id: key.split("_")[2], key_name: "Fake key", valid: true,
      access: levels ? levels[home] : access,
      covers: levels ? Object.keys(levels) : (covers || [home]),
      levels: levels || null, admin,
    });
    return key;
  }

  function check({ key, question }) {
    const found = aiKeys.get(key);
    if (question === "admin") {
      const yes = found && found.valid && found.admin && found.covers.includes(clientId);
      return yes ? { admin: true, sub: found.sub, key_id: found.key_id, key_name: found.key_name } : { admin: false };
    }
    if (!found || !found.valid || !found.covers.includes(clientId)) return { valid: false };
    const access = found.levels ? found.levels[clientId] : found.access;
    return { valid: true, sub: found.sub, key_id: found.key_id, key_name: found.key_name, access };
  }

  function keysForUser({ sub }) {
    const keys = [];
    for (const entry of aiKeys.values()) {
      if (!entry.valid || entry.sub !== sub || !entry.covers.includes(clientId)) continue;
      const access = entry.levels ? entry.levels[clientId] : entry.access;
      keys.push({ id: entry.key_id, name: entry.key_name, access, last_used_at: null });
    }
    return { has_key: keys.length > 0, keys };
  }

  // createAgents' apiFetch(path, init): the centre's API on the
  // product's own credential.
  async function apiFetch(path, opts = {}) {
    if ((opts.method ?? "GET") !== "POST") return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
    if (path === "/ai-keys/check") {
      return new Response(JSON.stringify(check(JSON.parse(opts.body))), { headers: { "content-type": "application/json" } });
    }
    if (path === "/ai-keys/for-user") {
      return new Response(JSON.stringify(keysForUser(JSON.parse(opts.body))), { headers: { "content-type": "application/json" } });
    }
    return new Response(JSON.stringify({ error: "not found" }), { status: 404 });
  }

  return { aiKeys, mintAiKey, apiFetch };
}
