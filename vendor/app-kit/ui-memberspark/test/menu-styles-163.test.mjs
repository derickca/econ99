// app-kit #163 / #164: the ui-memberspark half of the account-menu styles test. ui-shared/test holds
// accountItems, ui-local/test the ui-local half; this file needs ui-shared and ui-memberspark only.
import test from "node:test";
import assert from "node:assert/strict";
import { accountMenuHtml, UI_MEMBERSPARK_ACCOUNT_CSS } from "../index.js";
import { menuPanelTests, MENU_PLACES, MENU_LONG_LABEL } from "../../ui-shared/test/menu-panel-163.mjs";

test("accountMenuHtml: Account row is short whatever label is passed; no who line", () => {
  const ms = accountMenuHtml({ id: "a", letters: "T", adminPlaces: MENU_PLACES, label: MENU_LONG_LABEL });
  assert.match(ms, /<li><a href="\/account">Account<\/a><\/li><li><a href="\/ops">Ops<\/a><\/li>/);
  assert.doesNotMatch(ms.replace(/aria-label="[^"]*"/, ""), /@/);
});

menuPanelTests({
  look: "memberspark",
  control: () => accountMenuHtml({ id: "acct", letters: "TP", combo: "Lagoon Rings", adminPlaces: MENU_PLACES, label: MENU_LONG_LABEL }),
  extraCss: UI_MEMBERSPARK_ACCOUNT_CSS,
});

test("memberspark: no name line in the menu, even when a name is passed (#163 reopened)", () => {
  const ms = accountMenuHtml({ id: "a", letters: "T", name: "Test Person", adminPlaces: MENU_PLACES });
  assert.doesNotMatch(ms, /data-ms-account-name|Test Person/);
});
