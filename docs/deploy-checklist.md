# Live deploy checklist

Everything in `derickca/econ99` is built, tested, and verified locally for production at `https://econ99.certifiable.media`. Four one-time infrastructure steps bring the site live:

1. **Provision Cloudflare queue and confirm zone settings:**
   - Create queue `audit-econ99` (bound as `AUDIT` in `wrangler.toml`, used by the daily `29 9 * * *` `watch.planted` cron).
   - Confirm zone HTML-rewriting features (Email Obfuscation, Rocket Loader) stay off on `certifiable.media` so weak ETags survive compression (`EV-PAGE-46`), and confirm the zone's managed `robots.txt` setting is recorded.
2. **Register the hostname in MemberSpark Admin:**
   - Add `econ99.certifiable.media` to MemberSpark so `/c/c.js` and `/c/count` (bound via `COUNTER` → `memberspark` service binding) record visits (`EV-PAGE-40`).
3. **Add GitHub Actions secrets on `derickca/econ99`:**
   - `CLOUDFLARE_API_TOKEN` (scoped to Worker `econ99-site`, custom-domain route `econ99.certifiable.media`, and queue `audit-econ99`).
   - `CLOUDFLARE_ACCOUNT_ID`.
   - Worker secret `AGENT_COUNTER_KEY` (set on the `econ99-site` Worker in Cloudflare's secret store, not an Actions secret): the site's own key for the app-kit agent reporter, which sends agent-use counts to the MemberSpark counter (econ99 #3, MemberSpark #5750).
4. **Attach the self-hosted runner on Certifiable99 and trigger deploy:**
   - Register a runner on `derickca/econ99` with labels `[self-hosted, linux, econ99]` (per `agents-policy/standards/engineering/self-hosted-runners.html`).
   - Trigger `.github/workflows/deploy.yml` (which builds, runs all 185 tests, verifies `check:pin` and `check:log`, deploys `econ99-site` via `npx wrangler deploy`, and runs `node scripts/smoke.mjs` read-back against `https://econ99.certifiable.media`).
