# Cloudflare meter budget

Written budget per `agents-policy/standards/engineering/cloudflare.html` (designed strictly inside free-plan limits).

| Meter | Expected daily / monthly spend | Free account limit | Notes |
| :--- | :--- | :--- | :--- |
| **Worker requests** | ~500–2,000 / day | 100,000 / day (account-wide) | Only `/c/c.js`, `/c/count`, and HTML page revalidation hit the Worker. CSS, JS, fonts, PNGs, ICO, SVG, `robots.txt`, and `sitemap.xml` are served purely from static assets at zero Worker cost. |
| **Worker CPU time** | < 1 ms / request | 10 ms / request | Worker does O(1) lookup in bundled `worker/etags.json` and streams `ASSETS` or `304`. |
| **Static asset requests** | Unlimited | Free and unlimited | Workers Caching stays off; `/assets/*` files are fingerprinted and immutable for 1 year. |
| **D1 databases / rows** | 0 databases, 0 reads, 0 writes | 10 DBs, 5M reads/day, 100k writes/day | Pure static site; no database required. |
| **R2 storage & ops** | 0 GB, 0 Class A, 0 Class B | 10 GB, 1M Class A, 10M Class B / mo | All ~125 static files fit well inside Workers static assets. |
| **Workers KV** | 0 reads, 0 writes | 100k reads, 1k writes / day | Unused. |
| **Cron triggers** | 1 / day (`29 9 * * *`) | 5 / account | Runs `log.planted()` once daily for central log monitoring. |
| **Workers Logs events** | 1 / day (quiet day) + errors | 200,000 / day | Healthy requests log nothing (`tests/logging.test.mjs`). |

## Crawler & cache posture

- `robots.txt` welcomes search and answer-engine crawlers and points directly to static `/sitemap.xml`.
- Zone HTML-rewriting features (Auto Minify, Email Obfuscation, Rocket Loader) must remain **off** on this hostname so weak ETags (`W/"..."`) survive edge compression (`EV-PAGE-46`).
- Managed `robots.txt` setting must be recorded when the Cloudflare zone is bound (`cloudflare.html`).
