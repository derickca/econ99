// app-kit ui-memberspark: the signed-out Account control's styles
// (MS-LOOK-9, -11, -12). Put after ui-shared's UI_SHARED_CSS, which
// stops the nudge under reduced motion. The
// family tokens are used where the page has them.
export const UI_MEMBERSPARK_ACCOUNT_CSS = `.ms-account {
  position: relative;
  display: inline-grid;
  place-items: center;
  width: 44px;
  height: 44px;
  color: inherit;
}
.ms-account > svg {
  display: block;
  width: 20px;
  height: 20px;
}
/* v1.12.0 (owner 2026-12-02): the signed-in disc is 26px across in every app, centred in the 44px
   box, beside 24px utility glyphs. One custom property, so an app that must differ sets
   --ms-avatar-size and hard-codes no size. The initials are drawn in the svg's own 100-unit box,
   so they scale with it (about 45% of the diameter). The signed-out arrow keeps its glyph size. */
:root { --ms-avatar-size: 26px; }
.ms-account--in > svg {
  width: var(--ms-avatar-size, 26px);
  height: var(--ms-avatar-size, 26px);
}
/* app-kit #141: signed in, the initials are the menu's button, and the
   menu holds the app's rows and the one Sign out. */
button.ms-account {
  border: 0;
  padding: 0;
  background: none;
  font: inherit;
  cursor: pointer;
}
/* v1.11.1: the wrapper is the button's own 44px box. As an inline-block the button sat on
   a text baseline inside it, and a disc drawn at the full 44px left the line's descent
   under it: the wrapper stood 49px tall and the disc rode about 2.5px above its
   neighbours' centre line (MS-LOOK-9; TaskSparkle b1b45e4). */
.ms-account-menu {
  position: relative;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  vertical-align: middle;
}
.ms-account-menu > [data-ak-account-menu] {
  position: absolute;
  top: 100%;
  right: 0;
  z-index: 10;
  min-width: 14rem;
  max-width: calc(100vw - 16px);
  margin: 4px 0 0;
  padding: 4px 0;
  list-style: none;
  color-scheme: light dark;
  background: var(--surface, Canvas);
  color: var(--text, CanvasText);
  border: 1px solid var(--border, currentColor);
  border-radius: 8px;
}
.ms-account-menu li > a,
.ms-account-menu li > form > button {
  display: flex;
  align-items: center;
  gap: 8px;
  width: 100%;
  min-height: 44px;
  padding: 0 16px;
  box-sizing: border-box;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  text-align: start;
  text-decoration: none;
  cursor: pointer;
}
.ms-account-menu li > form { margin: 0; }
[data-ms-sign-out] button {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  min-height: 44px;
  min-width: 44px;
  padding: 0 16px;
  box-sizing: border-box;
  font: inherit;
  cursor: pointer;
}
@keyframes ms-account-nudge {
  0%, 100% { transform: translateX(0) rotate(0deg); }
  20% { transform: translateX(-2px) rotate(-4deg); }
  45% { transform: translateX(2px) rotate(3deg); }
  70% { transform: translateX(-1px) rotate(-2deg); }
}
.ms-account--nudge {
  animation: ms-account-nudge 0.55s ease-in-out 2;
}
`;
