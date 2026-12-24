// app-kit #122: the served arrival check must survive the app's bundler.
// Wrangler bundles with esbuild keepNames, which writes __name(fn, "name")
// calls into every function body and defines __name once at the bundle's
// top. A script built from arrivalKit.toString() carried the calls but not
// the helper, so the page's import threw and no check ran. The script now
// ships as a string literal no bundler rewrites; these tests pin it to the
// unbundled source and replay keepNames' rewrite of Function.prototype.toString.
import test from "node:test";
import assert from "node:assert/strict";
import { arrivalKit, ARRIVAL_SCRIPT } from "../arrival.js";
import { ARRIVAL_SOURCE } from "../arrival-script.js";

test("the shipped source is arrivalKit's own, so the literal never drifts from the code the suite runs", () => {
  assert.equal(ARRIVAL_SOURCE, arrivalKit.toString(), "run node scripts/arrival-script.mjs to regenerate signin-memberspark/arrival-script.js");
});

test("a bundler that rewrites function bodies leaves the served script whole", async () => {
  const own = Function.prototype.toString;
  Function.prototype.toString = function () {
    const text = own.call(this);
    const open = text.indexOf("{");
    return open < 0 ? text : text.slice(0, open + 1) + ' __name(this, "kept");' + text.slice(open + 1);
  };
  let script;
  try {
    ({ ARRIVAL_SCRIPT: script } = await import("../arrival.js?bundled-122"));
  } finally {
    Function.prototype.toString = own;
  }
  assert.doesNotMatch(script, /__name/);
  const served = await import("data:text/javascript," + encodeURIComponent(script));
  assert.equal(typeof served.checkArrival, "function");
  assert.equal(script, ARRIVAL_SCRIPT);
});
