# freshness/

The shared freshness check for agents-policy EV-PAGE-45, 47 and 48: a returning visitor sees a change on the next ordinary visit, so only a fingerprinted address earns a long life, and nothing is immutable on a stable name. An app copies this folder (no dependencies, imports nothing outside it) and calls it from its change tests.

```js
import { checkFreshness, rebuildCheck } from "./freshness/freshness.mjs";

// One build: every long-cached asset has a fingerprint; a content hash in a name is checked against the bytes.
const r = checkFreshness({ dist: "dist", headers: "dist/_headers", rules: [{ match: "/assets/*", cacheControl: "public, max-age=31536000, immutable" }] });
assert.deepEqual(r.failures, []);   // each is { file, url, reason }

// Two builds, the second after one byte of one asset's source changed: the proof for a ?v= pin.
const p = await rebuildCheck({ build: async (outDir, { perturb }) => { /* build the app into outDir */ } });
assert.deepEqual(p.failures, []);
```

CLI: `node freshness/freshness.mjs --dist dist [--headers dist/_headers] [--rules rules.json] [--page index.html ...] [--against dist-after-one-byte-change] [--json]`. Exit 1 on a failure; warnings print and do not change it.

What counts as long: a max-age over 1 day, or `immutable` (not under `no-store`/`no-cache`). What counts as a fingerprint: a token of 8 or more hex digits (or a base64url token that is a prefix of the file's own digest) in the path, or a non-empty query value. Only a digest match and the two-build comparison prove it follows the bytes; anything else is a named warning. `_headers` blocks are merged as Cloudflare merges them (values joined, `! Cache-Control` detaches); extra rules join, or replace with `replace: true`.

The live half stands in `scripts/live-check.mjs` (`liveCheck`): warnings only, after a deploy. Its companion there is `headCheck` (app-kit #214; EV-PAGE-55 and 56): the same rendered head is read for a stylesheet standing on an origin the product does not control, and a font stylesheet address carrying `display=swap` with no preload of the font in the head — warnings only, and no fetch: the flag stands on the served head alone.
