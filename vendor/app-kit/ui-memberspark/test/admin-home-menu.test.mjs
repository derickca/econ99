// Owner ruling 2026-12-02: the admin account menu leads back Home from admin places (agents-policy
// DECISIONS.md). The ui-memberspark half; its rows must be ui-shared's rows (it writes them out, since
// initials.js loads alone), so this compares the two. ui-shared/test/admin-home-menu.test.mjs holds the look.
import test from "node:test";
import assert from "node:assert/strict";
import { accountMenuHtml } from "../index.js";
import { accountItems, accountControlHtml } from "../../ui-shared/index.js";

const places = [{ name: "Ops", href: "/ops" }, { name: "Admin <more>", href: "/admin" }];
const base = { id: "acct", letters: "TP", combo: "Lagoon Rings" };
const list = (html) => html.match(/<ul [^>]*>.*<\/ul>/)[0];
const text = (html) => [...list(html).matchAll(/<li><a [^>]*>(.*?)<\/a><\/li>/g)].map((m) => m[1].replace(/<[^>]*>/g, ""));

test("ui-memberspark: on an admin surface the menu is Home, Account, the places, the current one aria-current", () => {
  const html = accountMenuHtml({ ...base, adminPlaces: places, adminSurface: true, currentPath: "/admin" });
  assert.deepEqual(text(html), ["Home", "Account", "Ops", "Admin &lt;more&gt;"]);
  assert.match(html, /<li><a href="\/"><svg [^>]*aria-hidden="true">.*<\/svg>Home<\/a><\/li><li><a href="\/account">Account<\/a><\/li><li><a href="\/ops">Ops<\/a><\/li><li><a href="\/admin" aria-current="page">Admin &lt;more&gt;<\/a><\/li><\/ul>/);
  assert.equal((html.match(/aria-current/g) || []).length, 1);
});

test("ui-memberspark: Home's href is '/' and configurable; the surface may be derived from the path", () => {
  assert.match(accountMenuHtml({ ...base, adminPlaces: places, adminSurface: true }), /<li><a href="\/"><svg/);
  assert.match(accountMenuHtml({ ...base, adminPlaces: places, adminSurface: true, homeHref: "/app" }), /<li><a href="\/app"><svg/);
  assert.deepEqual(text(accountMenuHtml({ ...base, adminPlaces: places, currentPath: "/ops/people?x=1" })), ["Home", "Account", "Ops", "Admin &lt;more&gt;"]);
});

test("ui-memberspark: a regular page has no Home and no mark", () => {
  for (const extra of [{}, { currentPath: "/tasks" }, { adminSurface: false, currentPath: "/ops" }]) {
    const html = accountMenuHtml({ ...base, adminPlaces: places, ...extra });
    assert.deepEqual(text(html), ["Account", "Ops", "Admin &lt;more&gt;"]);
    assert.doesNotMatch(html, /aria-current|<li><a [^>]*><svg/);
  }
});

test("ui-memberspark: its rows are ui-shared's rows, for the same words", () => {
  for (const extra of [{ adminSurface: true, currentPath: "/admin" }, { currentPath: "/ops" }, { adminSurface: true, homeHref: "/app" }, {}, { currentPath: "/other" }]) {
    const mine = list(accountMenuHtml({ ...base, adminPlaces: places, ...extra }));
    const shared = list(accountControlHtml({ id: "acct", label: "Account", items: accountItems({ adminPlaces: places, ...extra }) }));
    assert.equal(mine, shared, JSON.stringify(extra));
  }
});
