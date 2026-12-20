// Progressive enhancement on /cases/: filters empirical cases by worst-to-best status, topic, region, and search.
(function () {
  var cards = Array.prototype.slice.call(document.querySelectorAll('[data-case-card]'));
  var countEl = document.getElementById('cases-count');
  var emptyEl = document.getElementById('cases-empty');
  var searchEl = document.getElementById('cases-search');
  var regionEl = document.getElementById('cases-region');
  var topicEl = document.getElementById('cases-topic');
  var statusBtns = Array.prototype.slice.call(document.querySelectorAll('[data-filter-status]'));
  if (!cards.length || !countEl) return;

  var activeStatus = 'all';

  function apply() {
    var q = searchEl ? searchEl.value.trim().toLowerCase() : '';
    var region = regionEl ? regionEl.value : 'all';
    var topic = topicEl ? topicEl.value : 'all';
    var shown = 0;

    cards.forEach(function (card) {
      var ok = true;
      if (activeStatus !== 'all' && card.getAttribute('data-status') !== activeStatus) ok = false;
      if (region !== 'all' && card.getAttribute('data-region') !== region) ok = false;
      if (topic !== 'all' && card.getAttribute('data-topic') !== topic) ok = false;
      if (q && (card.getAttribute('data-haystack') || '').toLowerCase().indexOf(q) === -1) ok = false;
      card.classList.toggle('hidden', !ok);
      if (ok) shown++;
    });

    countEl.textContent = shown + ' of ' + cards.length + ' cases';
    if (emptyEl) emptyEl.classList.toggle('hidden', shown > 0);
  }

  statusBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      activeStatus = btn.getAttribute('data-filter-status');
      statusBtns.forEach(function (b) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      apply();
    });
  });

  if (searchEl) searchEl.addEventListener('input', apply);
  if (regionEl) regionEl.addEventListener('change', apply);
  if (topicEl) topicEl.addEventListener('change', apply);
})();
