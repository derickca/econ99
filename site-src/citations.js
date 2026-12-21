// Progressive enhancement on Citations (/citations/):
// Search, Evidence badge chips (Observed / Debated / Theory / Fiction),
// 8-category topic filter, URL query sync, and Show more pagination.
(function () {
  var searchEl = document.getElementById('citations-search');
  var catEl = document.getElementById('citations-cat');
  var resetBtn = document.getElementById('citations-reset');
  var statusEl = document.getElementById('citations-status');
  var moreBtn = document.getElementById('citations-more');
  var emptyEl = document.getElementById('citations-empty');
  var chips = Array.prototype.slice.call(document.querySelectorAll('[data-ev-filter]'));
  var cards = Array.prototype.slice.call(document.querySelectorAll('[data-cit-card]'));

  if (!cards.length) return;

  var PAGE_SIZE = 12;
  var params = new URLSearchParams(window.location.search);
  var activeEv = params.get('evidence') || 'All';
  var activeCat = params.get('category') || '';
  var activeQuery = params.get('q') || '';
  var visibleLimit = PAGE_SIZE;

  var validEvs = ['All', 'Observed', 'Debated', 'Theory', 'Fiction'];
  if (validEvs.indexOf(activeEv) === -1) activeEv = 'All';

  if (searchEl && activeQuery) searchEl.value = activeQuery;
  if (catEl && activeCat) catEl.value = activeCat;

  function syncUrl() {
    if (!window.history || !window.history.replaceState) return;
    var url = new URL(window.location.href);
    if (activeQuery) url.searchParams.set('q', activeQuery);
    else url.searchParams.delete('q');
    if (activeEv && activeEv !== 'All') url.searchParams.set('evidence', activeEv);
    else url.searchParams.delete('evidence');
    if (activeCat) url.searchParams.set('category', activeCat);
    else url.searchParams.delete('category');
    var qs = url.searchParams.toString();
    window.history.replaceState({}, '', url.pathname + (qs ? '?' + qs : ''));
  }

  function apply() {
    var q = activeQuery.trim().toLowerCase();
    var matched = [];

    cards.forEach(function (card) {
      var ev = card.getAttribute('data-ev') || '';
      var cats = (card.getAttribute('data-cats') || '').split('|').filter(Boolean);
      var hay = (card.getAttribute('data-haystack') || '').toLowerCase();

      var okEv = activeEv === 'All' || ev === activeEv;
      var okCat = !activeCat || cats.indexOf(activeCat) !== -1;
      var okQ = !q || hay.indexOf(q) !== -1;

      if (okEv && okCat && okQ) {
        matched.push(card);
      } else {
        card.classList.add('hidden');
      }
    });

    var shown = 0;
    matched.forEach(function (card, idx) {
      if (idx < visibleLimit) {
        card.classList.remove('hidden');
        shown++;
      } else {
        card.classList.add('hidden');
      }
    });

    chips.forEach(function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-ev-filter') === activeEv ? 'true' : 'false');
    });

    if (statusEl) {
      if (matched.length === cards.length && !q && activeEv === 'All' && !activeCat) {
        statusEl.textContent = 'Showing ' + shown + ' of ' + cards.length + ' citations';
      } else {
        statusEl.textContent = matched.length === 1
          ? '1 matching citation'
          : 'Showing ' + shown + ' of ' + matched.length + ' matching citations';
      }
    }

    if (moreBtn) {
      var remaining = matched.length - shown;
      if (remaining > 0) {
        moreBtn.classList.remove('hidden');
        moreBtn.textContent = 'Show more (' + remaining + ' left)';
      } else {
        moreBtn.classList.add('hidden');
      }
    }

    if (emptyEl) {
      emptyEl.classList.toggle('hidden', matched.length > 0);
    }
  }

  chips.forEach(function (btn) {
    btn.addEventListener('click', function () {
      activeEv = btn.getAttribute('data-ev-filter') || 'All';
      visibleLimit = PAGE_SIZE;
      syncUrl();
      apply();
    });
  });

  if (searchEl) {
    searchEl.addEventListener('input', function () {
      activeQuery = searchEl.value;
      visibleLimit = PAGE_SIZE;
      syncUrl();
      apply();
    });
  }

  if (catEl) {
    catEl.addEventListener('change', function () {
      activeCat = catEl.value;
      visibleLimit = PAGE_SIZE;
      syncUrl();
      apply();
    });
  }

  if (resetBtn) {
    resetBtn.addEventListener('click', function () {
      activeEv = 'All';
      activeCat = '';
      activeQuery = '';
      visibleLimit = PAGE_SIZE;
      if (searchEl) searchEl.value = '';
      if (catEl) catEl.value = '';
      syncUrl();
      apply();
    });
  }

  if (moreBtn) {
    moreBtn.addEventListener('click', function () {
      visibleLimit += PAGE_SIZE;
      apply();
    });
  }

  apply();
})();
