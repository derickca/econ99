export async function retryFetch(url, opts = {}, attempts = 3) {
  let lastError = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, { redirect: 'manual', ...opts });
      const body = await res.text();
      return { res, body };
    } catch (err) {
      lastError = err;
      if (i + 1 < attempts) await new Promise(r => setTimeout(r, 400 * (i + 1)));
    }
  }
  return { res: null, body: '', error: lastError ? lastError.message : 'fetch failed' };
}
