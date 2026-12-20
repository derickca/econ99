# Live deploy checklist

Everything in this repository is built, tested, and verified locally. Five short owner steps remain before pushing to production:

1. **Choose the production domain and repo name:**
   - Current placeholder hostname: `economic-alternatives.certifiable.media` (set in `wrangler.toml`, `scripts/build.mjs`, `scripts/smoke.mjs`, and `.github/workflows/deploy.yml`).
   - Update that hostname once decided, run `npm run build && npm test`, and commit `site-src/lastmod.json` and `worker/etags.json`.
2. **Create the GitHub repository and push:**
   - Create the repo under `derickca/` (for example `derickca/economic-alternatives`) and push `main`.
   - Add repo Actions secrets: `CLOUDFLARE_API_TOKEN` (scoped to this Worker, its custom domain route, and its audit queue) and `CLOUDFLARE_ACCOUNT_ID`.
3. **Provision Cloudflare resources once:**
   - Create queue `audit-economic-alternatives` (bound as `AUDIT` in `wrangler.toml`).
   - Confirm zone HTML-rewriting features (Email Obfuscation, Rocket Loader) are off so weak ETags survive compression (`EV-PAGE-46`), and record the zone's managed `robots.txt` setting.
4. **Register the site in MemberSpark Admin:**
   - Add the hostname to MemberSpark's counter so `/c/c.js` and `/c/count` record visits (`EV-PAGE-40`).
5. **Attach the self-hosted runner on Certifiable99 and deploy:**
   - Register the repo's self-hosted runner with labels `[self-hosted, linux, economic-alternatives]` (per `standards/engineering/self-hosted-runners.html`), then trigger `.github/workflows/deploy.yml`.
   - Confirm `node scripts/smoke.mjs` prints `ok` on every route and freshness header.
