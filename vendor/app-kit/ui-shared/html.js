// app-kit ui-shared: the account control's markup, the shape
// account-control.js wires. The look (ui-memberspark or ui-local)
// supplies the class and what the button shows.

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// The Lucide house (agents-policy DECISIONS.md 2026-12-02): the Home row's only drawing, 20px, in
// currentColor, hidden from readers (the word Home names the row).
const HOME_GLYPH = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8"/><path d="M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>';

// One row of the menu: { href, label, home?, current? }. `home` puts the house before the word;
// `current` marks the row aria-current="page" (the stylesheet draws the visible mark from it).
export function accountItemHtml(it) {
  const cur = it.current ? ' aria-current="page"' : "";
  return `<li><a href="${escapeHtml(it.href)}"${cur}>${it.home ? HOME_GLYPH : ""}${escapeHtml(it.label)}</a></li>`;
}

// `button` is HTML the look itself made (a mark, the initials) and is
// put in as it is; every other value is escaped. `label` is the
// button's accessible name.
// The menu holds short words only (#163): no line for who is signed in.
export function accountControlHtml({ id, label, button = "", items = [], className = "" }) {
  if (typeof id !== "string" || !/^[A-Za-z][\w-]*$/.test(id)) throw new Error("accountControlHtml needs an id: a letter, then letters, digits, - or _");
  if (typeof label !== "string" || !label.trim()) throw new Error("accountControlHtml needs a label, the button's accessible name");
  const cls = className ? ` class="${escapeHtml(className)}"` : "";
  const menuId = `${id}-menu`;
  return `<div${cls} data-ak-ui data-ak-account>` +
    `<button type="button" data-ak-account-button aria-haspopup="true" aria-expanded="false" aria-controls="${menuId}" aria-label="${escapeHtml(label)}">${button}</button>` +
    `<ul id="${menuId}" data-ak-account-menu hidden>` +
    items.map(accountItemHtml).join("") +
    "</ul></div>";
}

// app-kit #152 (owner ruling 2026-11-30, AK-1a): the rows of the account
// control. The app passes `adminPlaces`, a list of { name, href } it chose
// from the person's roles (the kit decides no roles). Account comes first,
// then each place by name in the order given. An empty or missing list is
// Account alone, which the looks draw as the plain link. Sign out is never a
// row (EV-SIGN-9). The Account row is always the word Account (#163): an app's
// longer label (an email, a name) is never shown.
const SIGN_OUT_LABEL = /\b(sign|log)[\s-]*(out|off)\b/i;
const SIGN_OUT_HREF = /(sign|log)[-_]?(out|off)/i;

// Owner ruling 2026-12-02: on an admin surface (Ops, Admin, Outreach and the like) the menu leads
// back to the app: Home first (to `homeHref`, "/" unless the app says), then Account, then each
// place, the place the person is on marked `current`. The app says it is an admin surface with
// `adminSurface: true`, or passes `currentPath` and the kit derives it: the surface is admin when
// the path is one of the places' paths or under one. `adminSurface: false` is the app's word that
// it is not, and wins. On the regular app the rows are unchanged: no Home, no mark.
function pathOf(href) { return String(href).split(/[?#]/)[0]; }
function placeUnder(path, href) {
  const h = pathOf(href).replace(/\/+$/, "");
  return h !== "" && (path === h || path === h + "/" || path.startsWith(h + "/"));
}

export function accountItems({ adminPlaces = [], accountHref = "/account", adminSurface, currentPath, homeHref = "/" } = {}) {
  if (!Array.isArray(adminPlaces)) throw new Error("adminPlaces must be a list of { name, href }");
  const items = [{ href: accountHref, label: "Account" }];
  for (const p of adminPlaces) {
    if (!p || typeof p.name !== "string" || !p.name.trim()) throw new Error("an admin place needs a name");
    if (typeof p.href !== "string" || !p.href.trim()) throw new Error(`the admin place "${p.name}" needs an href`);
    if (SIGN_OUT_LABEL.test(p.name) || SIGN_OUT_HREF.test(p.href)) {
      throw new Error(`Sign out stands at the foot of the account page, never in the header (EV-SIGN-9); the place "${p.name}" (${p.href}) is a sign-out`);
    }
    items.push({ href: p.href, label: p.name });
  }
  const path = typeof currentPath === "string" ? pathOf(currentPath) : null;
  // The place the person is on: the longest place path the current path is, or is under.
  let here = null;
  if (path !== null) {
    for (const it of items.slice(1)) {
      if (placeUnder(path, it.href) && (!here || pathOf(it.href).length > pathOf(here.href).length)) here = it;
    }
  }
  const onAdmin = adminSurface === undefined ? here !== null : adminSurface === true;
  if (!onAdmin) return items;
  if (typeof homeHref !== "string" || !homeHref.trim()) throw new Error("homeHref must be the path of the app's home");
  if (here) here.current = true;
  return [{ href: homeHref, label: "Home", home: true }, ...items];
}
