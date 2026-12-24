// app-kit #163: the account menu has styles of its own in both looks: a small panel under the icon,
// right-aligned to it, on top of the page, no bullets, 44 px rows. Short rows only: Account, then
// each admin place; the kit ignores any longer label for the Account row, and shows no who line.
// Split by kit (#164, as admin-places-152 was in #154): this file imports ui-shared only. The ui-memberspark
// and ui-local halves live in ui-memberspark/test and ui-local/test, so each ui kit's copy runs alone.
import test from "node:test";
import assert from "node:assert/strict";
import { accountItems } from "../index.js";

const places = [{ name: "Ops", href: "/ops" }];
const LONG = "Account · someone@example.com";

test("accountItems: the Account row is always the word Account", () => {
  assert.equal(accountItems({ adminPlaces: places, accountLabel: LONG })[0].label, "Account");
});
