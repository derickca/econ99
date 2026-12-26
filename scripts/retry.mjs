// Production smoke fetch helper with retry and public-DNS fallback when a runner's
// local OS resolver (for example WSL) caches a stale NXDOMAIN for a new custom domain.
// Fallback connects over node:https with full TLS certificate + SNI verification.
import { Resolver } from 'node:dns/promises';
import https from 'node:https';

const DNS_CODES = new Set(['ENOTFOUND', 'EAI_AGAIN', 'EAI_NODATA']);
const cachedIps = new Map();

async function resolvePublicIp(hostname) {
  if (cachedIps.has(hostname)) return cachedIps.get(hostname);
  const resolver = new Resolver();
  resolver.setServers(['1.1.1.1', '1.0.0.1', '8.8.8.8']);
  try {
    const addrs = await resolver.resolve4(hostname);
    if (addrs.length > 0) {
      cachedIps.set(hostname, addrs[0]);
      return addrs[0];
    }
  } catch (err) {
    console.warn(`retry.dns_udp_fallback ${hostname}: ${err && err.code ? err.code : 'failed'}`);
  }
  const doh = await fetch(`https://1.1.1.1/dns-query?name=${encodeURIComponent(hostname)}&type=A`, {
    headers: { accept: 'application/dns-json' },
  });
  if (!doh.ok) throw new Error(`DoH query failed (${doh.status})`);
  const json = await doh.json();
  const aRecord = (json.Answer || []).find(r => r.type === 1 && typeof r.data === 'string');
  if (!aRecord) throw new Error(`No public A record found for ${hostname}`);
  cachedIps.set(hostname, aRecord.data);
  return aRecord.data;
}

function httpsFetchViaIp(urlStr, ip, opts = {}) {
  const u = new URL(urlStr);
  return new Promise((resolve, reject) => {
    const req = https.request({
      host: ip,
      port: u.port || 443,
      path: u.pathname + u.search,
      method: opts.method || 'GET',
      servername: u.hostname,
      rejectUnauthorized: true,
      headers: { host: u.hostname, ...(opts.headers || {}) },
    }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => {
        const body = Buffer.concat(chunks).toString('utf8');
        const headers = new Headers();
        for (const [k, v] of Object.entries(res.headers)) {
          if (Array.isArray(v)) v.forEach(item => headers.append(k, item));
          else if (typeof v === 'string') headers.set(k, v);
        }
        resolve({
          res: { status: res.statusCode || 0, headers },
          body,
        });
      });
    });
    req.on('error', reject);
    req.setTimeout(15000, () => req.destroy(new Error('https request timeout')));
    if (opts.body != null) req.write(opts.body);
    req.end();
  });
}

export async function retryFetch(url, opts = {}, attempts = 4) {
  let lastError = null;
  let loggedFallback = false;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { redirect: 'manual', ...opts });
      const body = await res.text();
      if (res.status < 500 || i + 1 === attempts) return { res, body };
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      const code = err && err.cause && err.cause.code ? err.cause.code : (err && err.code ? err.code : '');
      const isHttps = url.startsWith('https://');
      if (isHttps && (DNS_CODES.has(code) || (err && err.message === 'fetch failed'))) {
        try {
          const hostname = new URL(url).hostname;
          const ip = await resolvePublicIp(hostname);
          if (!loggedFallback) {
            console.log(`     dns fallback: OS resolver failed (${code || 'fetch failed'}); verified ${hostname} via 1.1.1.1 (${ip})`);
            loggedFallback = true;
          }
          const out = await httpsFetchViaIp(url, ip, opts);
          if (out.res.status < 500 || i + 1 === attempts) return out;
          lastError = new Error(`HTTP ${out.res.status}`);
        } catch (fallbackErr) {
          lastError = fallbackErr;
        }
      } else {
        lastError = err;
      }
    }
    if (i + 1 < attempts) await new Promise(r => setTimeout(r, 1000 * (i + 1)));
  }
  const reason = lastError && lastError.cause && lastError.cause.code
    ? `${lastError.message} (${lastError.cause.code})`
    : (lastError ? lastError.message : 'fetch failed');
  return { res: null, body: '', error: reason };
}
