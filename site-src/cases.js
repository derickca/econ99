// Progressive enhancement on Real World (/cases/):
// Filters by worst-to-best status, family, topic, region, and search;
// paginates 12 at a time (EV-PAGE-147), syncs URL query params, and adds Reset + Surprise me.
(function () {
  var cards = Array.prototype.slice.call(document.querySelectorAll('[data-case-card]'));
  var countEl = document.getElementById('cases-count');
  var emptyEl = document.getElementById('cases-empty');
  var searchEl = document.getElementById('cases-search');
  var familyEl = document.getElementById('cases-family');
  var regionEl = document.getElementById('cases-region');
  var topicEl = document.getElementById('cases-topic');
  var statusBtns = Array.prototype.slice.call(document.querySelectorAll('[data-filter-status]'));
  var resetBtns = Array.prototype.slice.call(document.querySelectorAll('[data-cases-reset]'));
  var moreWrap = document.getElementById('cases-more-wrap');
  var moreBtn = document.getElementById('cases-more');
  var allBtn = document.getElementById('cases-all');
  var surpriseBtn = document.getElementById('cases-surprise');
  if (!cards.length || !countEl) return;

  var PAGE_SIZE = 12;
  var limit = PAGE_SIZE;
  var activeStatus = 'all';

  // Restore filters from URL query parameters on load (so browser Back preserves state)
  var params = new URLSearchParams(window.location.search);
  if (params.get('status')) activeStatus = params.get('status');
  if (familyEl && params.get('family')) familyEl.value = params.get('family');
  if (topicEl && params.get('topic')) topicEl.value = params.get('topic');
  if (regionEl && params.get('region')) regionEl.value = params.get('region');
  if (searchEl && params.get('q')) searchEl.value = params.get('q');

  function syncUrl() {
    var next = new URLSearchParams();
    if (activeStatus !== 'all') next.set('status', activeStatus);
    if (familyEl && familyEl.value !== 'all') next.set('family', familyEl.value);
    if (topicEl && topicEl.value !== 'all') next.set('topic', topicEl.value);
    if (regionEl && regionEl.value !== 'all') next.set('region', regionEl.value);
    if (searchEl && searchEl.value.trim()) next.set('q', searchEl.value.trim());
    var qs = next.toString();
    var target = window.location.pathname + (qs ? '?' + qs : '');
    try {
      window.history.replaceState(null, '', target);
    } catch (err) {
      console.warn('cases.history_sync_failed', err && err.name);
    }
  }

  function syncStatusButtons() {
    statusBtns.forEach(function (b) {
      b.setAttribute('aria-pressed', b.getAttribute('data-filter-status') === activeStatus ? 'true' : 'false');
    });
  }

  function apply() {
    var q = searchEl ? searchEl.value.trim().toLowerCase() : '';
    var family = familyEl ? familyEl.value : 'all';
    var region = regionEl ? regionEl.value : 'all';
    var topic = topicEl ? topicEl.value : 'all';
    var matched = [];

    cards.forEach(function (card) {
      var ok = true;
      if (activeStatus !== 'all' && card.getAttribute('data-status') !== activeStatus) ok = false;
      if (family !== 'all' && (card.getAttribute('data-families') || '').split(',').indexOf(family) === -1) ok = false;
      if (region !== 'all' && card.getAttribute('data-region') !== region) ok = false;
      if (topic !== 'all' && card.getAttribute('data-topic') !== topic) ok = false;
      if (q && (card.getAttribute('data-haystack') || '').toLowerCase().indexOf(q) === -1) ok = false;
      if (ok) matched.push(card);
      card.classList.add('hidden');
    });

    var visibleCount = Math.min(matched.length, limit);
    for (var i = 0; i < visibleCount; i++) {
      matched[i].classList.remove('hidden');
    }

    if (matched.length > visibleCount) {
      countEl.textContent = 'Showing ' + visibleCount + ' of ' + matched.length + ' matching';
    } else {
      countEl.textContent = matched.length + ' of ' + cards.length + ' matching';
    }

    if (emptyEl) emptyEl.classList.toggle('hidden', matched.length > 0);
    if (moreWrap) moreWrap.classList.toggle('hidden', matched.length <= visibleCount);
    if (moreBtn) {
      var remaining = matched.length - visibleCount;
      moreBtn.textContent = 'Show ' + Math.min(PAGE_SIZE, remaining) + ' more';
    }
    syncUrl();
  }

  function resetAll() {
    activeStatus = 'all';
    limit = PAGE_SIZE;
    if (familyEl) familyEl.value = 'all';
    if (topicEl) topicEl.value = 'all';
    if (regionEl) regionEl.value = 'all';
    if (searchEl) searchEl.value = '';
    syncStatusButtons();
    apply();
  }

  statusBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      activeStatus = btn.getAttribute('data-filter-status');
      limit = PAGE_SIZE;
      syncStatusButtons();
      apply();
    });
  });

  if (searchEl) searchEl.addEventListener('input', function () { limit = PAGE_SIZE; apply(); });
  if (familyEl) familyEl.addEventListener('change', function () { limit = PAGE_SIZE; apply(); });
  if (regionEl) regionEl.addEventListener('change', function () { limit = PAGE_SIZE; apply(); });
  if (topicEl) topicEl.addEventListener('change', function () { limit = PAGE_SIZE; apply(); });

  resetBtns.forEach(function (btn) { btn.addEventListener('click', resetAll); });
  if (moreBtn) moreBtn.addEventListener('click', function () { limit += PAGE_SIZE; apply(); });
  if (allBtn) allBtn.addEventListener('click', function () { limit = cards.length; apply(); });

  if (surpriseBtn) {
    surpriseBtn.addEventListener('click', function () {
      var pick = cards[Math.floor(Math.random() * cards.length)];
      var href = pick ? pick.getAttribute('data-href') : null;
      if (href) window.location.href = href;
    });
  }

  syncStatusButtons();
  apply();
})();
