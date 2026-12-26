// Global MemberSpark header Account control hydration (MS-LOOK-9 / #141 / EV-SIGN-9).
// Keeps static pages fast with the standard Lucide sign-in arrow, then swaps in the
// MemberSpark initials avatar + accessible dropdown menu when signed in.
(function () {
  'use strict';

  const slot = document.getElementById('header-account-slot');
  if (!slot) return;

  // Preserve current page as returnTo on signed-out sign-in link (never loop back to /auth/memberspark/*)
  const outLink = slot.querySelector('[data-ak-account-signin]');
  if (outLink) {
    const isAuthPath = window.location.pathname.startsWith('/auth/memberspark');
    const ret = isAuthPath ? '/studio/' : (window.location.pathname + window.location.search);
    if (ret && ret.startsWith('/') && !ret.startsWith('//')) {
      outLink.href = `/auth/memberspark/sign-in?returnTo=${encodeURIComponent(ret)}`;
    }
  }

  function wireMenu(root) {
    const button = root.querySelector('[data-ak-account-button]');
    const menu = root.querySelector('[data-ak-account-menu]');
    if (!button || !menu) return;
    const isOpen = () => button.getAttribute('aria-expanded') === 'true';
    function set(open) {
      button.setAttribute('aria-expanded', open ? 'true' : 'false');
      menu.hidden = !open;
    }
    button.addEventListener('click', () => set(!isOpen()));
    root.addEventListener('keydown', e => {
      if (e.key === 'Escape' && isOpen()) {
        e.preventDefault();
        set(false);
        button.focus();
      }
    });
    root.addEventListener('focusout', e => {
      if (isOpen() && !root.contains(e.relatedTarget)) set(false);
    });
    document.addEventListener('click', e => {
      if (isOpen() && !root.contains(e.target)) set(false);
    });
  }

  async function hydrate() {
    try {
      const res = await fetch('/api/studio/me', { headers: { accept: 'application/json' } });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || !data.apiReady) return;

      // Broadcast auth info to /studio/ and /account/ so they don't duplicate logic
      window.__econ99Me = data;
      window.dispatchEvent(new CustomEvent('econ99:auth', { detail: data }));

      if (data.user && data.headerAccountHtml) {
        slot.innerHTML = data.headerAccountHtml;
        const menuRoot = slot.querySelector('[data-ak-account]');
        if (menuRoot) wireMenu(menuRoot);
      }

      // Hydrate /account/ page if present
      const acctRoot = document.getElementById('account-page-root');
      if (acctRoot) {
        if (data.user && data.accountPageHtml) {
          acctRoot.innerHTML = data.accountPageHtml;
        } else {
          acctRoot.innerHTML =
            '<div class="comic-companion">' +
            '<h2>Sign in to Econ99</h2>' +
            '<p>Sign in with your MemberSpark account to save cloud comic drafts, remix strips, and collaborate with AI agents.</p>' +
            '<a class="btn primary" href="/auth/memberspark/sign-in?returnTo=/studio/">Sign in with MemberSpark</a>' +
            '</div>';
        }
      }
    } catch (err) {
      console.info('Header auth running in static mode:', err && err.message ? err.message : err);
    }
  }

  hydrate();
})();
