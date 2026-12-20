// Progressive enhancement on Systems (/models/):
// 1. Switch between "By family" and "All models" views.
// 2. Live search across families and models, revealing matching child model links inside family cards.
// 3. "Surprise me" jump to a random model.
(function () {
  var input = document.getElementById('home-search');
  var status = document.getElementById('home-search-status');
  var empty = document.getElementById('home-search-empty');
  var familyView = document.getElementById('view-families');
  var modelsView = document.getElementById('view-all-models');
  var viewBtns = Array.prototype.slice.call(document.querySelectorAll('[data-systems-view]'));
  var surpriseBtn = document.getElementById('systems-surprise');
  if (!input || !status || !familyView || !modelsView) return;

  var familyCards = Array.prototype.slice.call(familyView.querySelectorAll('[data-family-card]'));
  var groups = Array.prototype.slice.call(familyView.querySelectorAll('[data-group-block]'));
  var modelCards = Array.prototype.slice.call(modelsView.querySelectorAll('[data-model-card]'));
  var mode = 'families';

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function apply() {
    var q = input.value.trim().toLowerCase();

    if (mode === 'families') {
      familyView.classList.remove('hidden');
      modelsView.classList.add('hidden');
      var shown = 0;

      familyCards.forEach(function (card) {
        var hay = (card.getAttribute('data-haystack') || '').toLowerCase();
        var match = !q || hay.indexOf(q) !== -1;
        card.classList.toggle('hidden', !match);
        if (match) shown++;

        var matchBox = card.querySelector('[data-model-matches]');
        if (matchBox) {
          if (!q) {
            matchBox.classList.add('hidden');
            matchBox.innerHTML = '';
          } else {
            var models = [];
            try {
              models = JSON.parse(card.getAttribute('data-models') || '[]');
            } catch (err) {
              console.warn('models parse error:', err && err.name);
            }
            var hits = models.filter(function (m) {
              return (m.t + ' ' + m.h).toLowerCase().indexOf(q) !== -1;
            });
            if (hits.length) {
              matchBox.innerHTML =
                '<span class="muted">Matching models:</span> ' +
                hits.map(function (m) {
                  return '<a class="story-pill" href="/model/' + esc(m.s) + '/">' + esc(m.t) + '</a>';
                }).join(' ');
              matchBox.classList.remove('hidden');
            } else {
              matchBox.classList.add('hidden');
              matchBox.innerHTML = '';
            }
          }
        }
      });

      groups.forEach(function (g) {
        var any = g.querySelector('[data-family-card]:not(.hidden)');
        g.classList.toggle('hidden', !any);
      });

      status.textContent = q ? (shown + ' of ' + familyCards.length + ' families match') : '';
      if (empty) empty.classList.toggle('hidden', shown > 0);
    } else {
      familyView.classList.add('hidden');
      modelsView.classList.remove('hidden');
      var shownModels = 0;

      modelCards.forEach(function (card) {
        var hay = (card.getAttribute('data-haystack') || '').toLowerCase();
        var match = !q || hay.indexOf(q) !== -1;
        card.classList.toggle('hidden', !match);
        if (match) shownModels++;
      });

      status.textContent = shownModels + ' of ' + modelCards.length + ' models';
      if (empty) empty.classList.toggle('hidden', shownModels > 0);
    }
  }

  viewBtns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      mode = btn.getAttribute('data-systems-view');
      viewBtns.forEach(function (b) {
        b.setAttribute('aria-pressed', b === btn ? 'true' : 'false');
      });
      apply();
    });
  });

  if (surpriseBtn && modelCards.length) {
    surpriseBtn.addEventListener('click', function () {
      var pick = modelCards[Math.floor(Math.random() * modelCards.length)];
      var href = pick ? pick.getAttribute('data-href') : null;
      if (href) window.location.href = href;
    });
  }

  input.addEventListener('input', apply);
  apply();
})();
