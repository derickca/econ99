// Progressive enhancement on the home page: filters the 11 families and all 46 models beneath them.
(function () {
  var input = document.getElementById('home-search');
  var status = document.getElementById('home-search-status');
  var empty = document.getElementById('home-search-empty');
  if (!input || !status) return;

  var cards = Array.prototype.slice.call(document.querySelectorAll('[data-family-card]'));
  var groups = Array.prototype.slice.call(document.querySelectorAll('[data-group-block]'));
  var total = cards.length;

  function apply() {
    var q = input.value.trim().toLowerCase();
    var shown = 0;
    cards.forEach(function (card) {
      var hay = (card.getAttribute('data-haystack') || '').toLowerCase();
      var match = !q || hay.indexOf(q) !== -1;
      card.classList.toggle('hidden', !match);
      if (match) shown++;
    });
    groups.forEach(function (g) {
      var any = g.querySelector('[data-family-card]:not(.hidden)');
      g.classList.toggle('hidden', !any);
    });
    if (q) {
      status.textContent = shown + ' of ' + total + ' families match.';
    } else {
      status.textContent = '';
    }
    if (empty) empty.classList.toggle('hidden', shown > 0);
  }

  input.addEventListener('input', apply);
})();
