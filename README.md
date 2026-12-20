# Econ99

A static-first reference site exploring how societies build an economy that works for everyone—cataloging 11 broad economic families, 46 distinct models, 54 verified real-world cases (covering working institutions, structural strains, repeals, and historical failures), and 6 unresolved debates alongside standard capitalism.

Live site: `https://econ99.certifiable.media`

## Architecture

- **Data source:** [`data/catalog.json`](data/catalog.json) holds all families, models, empirical cases, debates, rubric anchors, and the steel-manned capitalism baseline.
- **Static generator:** [`scripts/build.mjs`](scripts/build.mjs) pre-renders every page into `site/`, hashes CSS, JS, self-hosted `.woff2` fonts, icons, and manifest into `/assets/`, writes per-file immutable rules in `site/_headers`, updates per-page `site-src/lastmod.json` and `site/sitemap.xml`, and emits pre-computed weak ETags in `worker/etags.json`.
- **Cloudflare Worker:** [`worker/index.js`](worker/index.js) serves `/c/c.js`, `/c/count`, and HTML page ETag revalidation (`304 Not Modified`), while static assets bypass the Worker completely.
- **Shared fleet code:** Unedited `app-kit` `v1.15.0` (`services`, `freshness`, and `signin-shared/test-pin.mjs`) vendored under `vendor/app-kit/` and locked by `app-kit.pin.json`.

## Commands

```bash
npm run build       # Pre-render static site into site/ and refresh lastmod.json + worker/etags.json
npm test            # Run all data, standards, freshness, app-kit pin, logging, ETag, and writing checks
npm run check:pin   # Verify vendored app-kit copy matches app-kit.pin.json
npm run check:log   # Verify logging.json, wrangler.toml, and worker/index.js against app-kit rules
npm run smoke       # Read-back check against live production URL after deploy
```

## Policy records

- Editorial & readability rules: [`docs/editorial-rules.md`](docs/editorial-rules.md)
- Word list: [`docs/words.md`](docs/words.md)
- Testing and screenshot gate: [`docs/E2E.md`](docs/E2E.md)
- Cloudflare meter budget: [`docs/cloudflare-budget.md`](docs/cloudflare-budget.md)
- Live deploy checklist: [`docs/deploy-checklist.md`](docs/deploy-checklist.md)
