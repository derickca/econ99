// Runs for counter, auth, Studio API, Feedback, and HTML page routes (see run_worker_first in wrangler.toml).
// Static assets under /assets/, /icons/, /og/, /sitemap.xml, and /robots.txt bypass this Worker completely.
// Pages receive pre-computed weak ETags from worker/etags.json so returning browsers revalidate cleanly (EV-PAGE-46).
import etags from './etags.json' with { type: 'json' };
import logging from '../logging.json' with { type: 'json' };
import { init } from '../vendor/app-kit/services/index.js';
import { withAgentReport } from '../vendor/app-kit/agent-report/agent-report.js';
import { handleStudioAndAuth } from './studio.js';

const COUNTER_PATHS = new Set(['/c/c.js', '/c/count']);
// Agent use is reported to the fleet counter (econ99 #3, MemberSpark #5750): the counter,
// auth, Studio API, and feedback roads group as api, every other road this Worker answers is a page.
const AGENT_ROUTES = [['/c/*', 'api'], ['/api/*', 'api'], ['/auth/*', 'api'], ['/feedback', 'api'], [/^\//, 'page']];
const PAGE_CACHE = 'max-age=0, must-revalidate, public';

const logFor = env => init({ product: 'econ99', log: { logging, queue: env.AUDIT } }).log;

async function counter(request, env, pathname, log) {
  const res = await env.COUNTER.fetch(request);
  if (res.status >= 500) {
    log.error({ signature: 'counter.failed', where: `fetch ${request.method} ${pathname}` });
  }
  return res;
}

const handlers = {
  async fetch(request, env, ctx) {
    const { pathname } = new URL(request.url);
    if (COUNTER_PATHS.has(pathname)) return counter(request, env, pathname, logFor(env));

    if (pathname.startsWith('/auth/memberspark') || pathname.startsWith('/api/studio') || pathname === '/feedback') {
      const handled = await handleStudioAndAuth(request, env, ctx);
      if (handled) return handled;
    }

    const etag = (request.method === 'GET' || request.method === 'HEAD') && Object.hasOwn(etags, pathname)
      ? etags[pathname]
      : null;
    if (!etag) return env.ASSETS.fetch(request);

    const inm = request.headers.get('if-none-match');
    if (inm && inm.split(',').some(t => t.trim() === etag)) {
      return new Response(null, { status: 304, headers: { etag, 'cache-control': PAGE_CACHE } });
    }

    const res = await env.ASSETS.fetch(request);
    if (res.status !== 200) return res;

    const body = await res.arrayBuffer();
    const headers = new Headers([...res.headers]);
    headers.set('etag', etag);
    headers.set('cache-control', PAGE_CACHE);
    headers.set('x-served-by', 'worker');
    return new Response(body, { status: res.status, statusText: res.statusText, headers });
  },
  scheduled: (event, env) => logFor(env).planted(),
};

export default {
  fetch: withAgentReport((request, env, ctx) => logFor(env).wrap(handlers).fetch(request, env, ctx), { routeMap: AGENT_ROUTES }),
  scheduled: (event, env, ctx) => logFor(env).wrap(handlers).scheduled(event, env, ctx),
};
