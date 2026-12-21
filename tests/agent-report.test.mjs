// econ99 #3 (MemberSpark #5750): the site Worker's fetch is wrapped by app-kit's
// agent reporter. Proves the behaviours the rollout names: an agent's request is
// reported once to the counter through the MEMBERSPARK service binding with the
// site's route group, a browser's is not, the response returns while a report
// hangs, and with no key nothing is sent and the response stands. The kit
// module's own behaviour is proven by its own suite (vendor/app-kit/agent-report/test/).
import { test } from 'node:test';
import assert from 'node:assert/strict';

const { default: worker } = await import('../worker/index.js');

const KEY = 'md_' + 'a'.repeat(32);
const BROWSER = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36';

function rig(bindingFetch) {
  const calls = [];
  const waited = [];
  const env = {
    ASSETS: { fetch: async () => new Response('the page', { status: 200, headers: { 'Content-Type': 'text/html' } }) },
    COUNTER: { fetch: async () => new Response('c') },
    AUDIT: { send: async () => {} },
    MEMBERSPARK: { fetch: (u, o) => { calls.push({ u, o }); return bindingFetch(u, o); } },
    AGENT_COUNTER_KEY: KEY,
  };
  const ctx = { waitUntil: (p) => { waited.push(p); }, passThroughOnException: () => {} };
  return { calls, waited, env, ctx };
}
const settle = async (waited) => { await Promise.allSettled(waited); await new Promise((r) => setTimeout(r, 10)); };
const req = (path, ua) => new Request('https://econ99.certifiable.media' + path, { headers: { 'User-Agent': ua } });

test("an agent's request is reported once, to the counter's agent road, with the page group", async () => {
  const { calls, waited, env, ctx } = rig(() => Promise.resolve(new Response(null, { status: 204 })));
  const res = await worker.fetch(req('/', 'ClaudeBot/1.0'), env, ctx);
  assert.equal(res.status, 200);
  await settle(waited);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].u, 'https://econ99.certifiable.media/c/agent');
  assert.equal(calls[0].o.headers.Authorization, 'Bearer ' + KEY);
  const body = JSON.parse(calls[0].o.body);
  assert.equal(body.p, '/');
  assert.equal(body.g, 'page');
  assert.equal(body.u, 'ClaudeBot/1.0');
});

test('the counter roads are reported with the api group', async () => {
  const { calls, waited, env, ctx } = rig(() => Promise.resolve(new Response(null, { status: 204 })));
  await worker.fetch(req('/c/count', 'curl/8.4.0'), env, ctx);
  await settle(waited);
  assert.equal(calls.length, 1);
  assert.equal(JSON.parse(calls[0].o.body).g, 'api');
});

test("a browser's request is not reported", async () => {
  const { calls, waited, env, ctx } = rig(() => Promise.resolve(new Response(null, { status: 204 })));
  const res = await worker.fetch(req('/', BROWSER), env, ctx);
  assert.equal(res.status, 200);
  await settle(waited);
  assert.equal(calls.length, 0);
});

test('the response returns while a report hangs, and the report rides waitUntil', async () => {
  const { waited, env, ctx } = rig(() => new Promise(() => {}));
  const started = Date.now();
  const res = await worker.fetch(req('/', 'curl/8.4.0'), env, ctx);
  assert.equal(res.status, 200);
  assert.ok(Date.now() - started < 1500, 'the response was not delayed by the hanging report');
  assert.ok(waited.length >= 1, 'the report was handed to waitUntil');
});

test('with no key, nothing is sent and the response stands', async () => {
  const { calls, waited, env, ctx } = rig(() => Promise.resolve(new Response(null, { status: 204 })));
  delete env.AGENT_COUNTER_KEY;
  const res = await worker.fetch(req('/', 'ClaudeBot/1.0'), env, ctx);
  assert.equal(res.status, 200);
  await settle(waited);
  assert.equal(calls.length, 0);
});
