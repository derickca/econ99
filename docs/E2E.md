# Testing, build, and visual gate (`docs/E2E.md`)

Testing record under `agents-policy/standards/engineering/test-build-release.html` (§1, §2, §9).

## Commands

## How the gate runs

For a change in flight, the gate runs only the tests for what changed — the named files for the surfaces the change touches, by their own commands — and the full suite once on the finished branch before it lands.

- **Build static site and refresh build records:**
  ```bash
  npm run build
  ```
- **Run full fast change-test suite (non-browser, <5 seconds):**
  ```bash
  npm test
  ```
- **Run a single test file:**
  ```bash
  node --test tests/standards.test.mjs
  node --test tests/writing.test.mjs
  node --test tests/freshness.test.mjs
  node --test tests/appkit.test.mjs
  node --test tests/logging.test.mjs
  node --test tests/etag.test.mjs
  node --test tests/data.test.mjs
  ```
- **Verify vendored `app-kit` copy (`AK-4`):**
  ```bash
  npm run check:pin
  ```
- **Verify central logging config (`AK-4`):**
  ```bash
  npm run check:log
  ```
- **Production read-back smoke check (runs in `.github/workflows/deploy.yml` after deploy):**
  ```bash
  node scripts/smoke.mjs https://econ99.certifiable.media
  ```

## Visual screenshot gate (`TBR-4`, `EV-PAGE-67`)

Any change affecting visible pages requires inspecting real-browser screenshots at **390px** (phone) and **1280px** (desktop) in both **light (Paper)** and **dark (Night chart)** themes before pushing.

1. Run `npm run build`.
2. Serve `site/` locally (for example `npx serve site` or `python3 -m http.server --directory site 4173`).
3. Capture `/` (Models), `/family/basic-services/`, `/cases/`, `/debates/`, `/map/`, and `/about/` at `390x844` and `1280x900` in both light and dark color schemes, then open and inspect every screenshot.
4. Shut down the local server when finished (`test-build-release.html §3`: a rig left running is a defect).
