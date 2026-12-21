// Progressive enhancement on Stories (/cases/):
// Reuses the two-tap model picker from Explore to show curated real-world wins
// and struggles for one chosen economic model at a time (no 60-card wall).
(function () {
  var dataEl = document.getElementById('stories-data');
  var picker = document.getElementById('stories-model');
  var taglineEl = document.getElementById('stories-tagline');
  var exploreLink = document.getElementById('stories-explore-link');
  var goodWrap = document.getElementById('stories-good');
  var hardWrap = document.getElementById('stories-hard');
  var toggleAllBtn = document.getElementById('stories-toggle-all');
  var allPanel = document.getElementById('stories-all-panel');
  var allSearch = document.getElementById('stories-all-search');
  var allCards = Array.prototype.slice.call(document.querySelectorAll('[data-archive-card]'));
  var allStatus = document.getElementById('stories-all-status');

  if (!dataEl || !picker || !goodWrap || !hardWrap) return;

  var payload;
  try {
    payload = JSON.parse(dataEl.textContent);
  } catch (err) {
    console.error('stories-data parse failed:', err && err.name);
    return;
  }

  var presetById = {};
  payload.presets.forEach(function (p) { presetById[p.id] = p; });
  var caseBySlug = {};
  payload.cases.forEach(function (c) { caseBySlug[c.slug] = c; });

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function renderCard(c) {
    return '<article class="card">' +
      '<div>' +
        '<p class="meta-line">' + esc(c.where) + ' · ' + esc(c.years) + '</p>' +
        '<p><span class="status ' + esc(c.status) + '">' + esc(c.statusNote) + '</span></p>' +
        '<h3><a class="card-heading-link" href="/case/' + esc(c.slug) + '/">' + esc(c.title) + '</a></h3>' +
        '<p>' + esc(c.summary) + '</p>' +
      '</div>' +
      '<div class="card-foot"><a class="card-link" href="/case/' + esc(c.slug) + '/">Read full story →</a></div>' +
    '</article>';
  }

  function renderModel(id, pushUrl) {
    var model = presetById[id] || presetById[payload.defaultModel];
    if (!model) return;
    picker.value = model.id;

    if (taglineEl) taglineEl.textContent = model.tagline;
    if (exploreLink) {
      if (model.id === 'capitalism') {
        exploreLink.href = '/explore/?left=capitalism&right=democratic-socialism';
        exploreLink.textContent = 'Compare Capitalism in Explore →';
      } else {
        exploreLink.href = '/explore/?left=capitalism&right=' + encodeURIComponent(model.id);
        exploreLink.textContent = 'Compare ' + model.short + ' vs. Capitalism →';
      }
    }

    var goodItems = (model.goodStories || []).map(function (s) { return caseBySlug[s]; }).filter(Boolean);
    var hardItems = (model.hardStories || []).map(function (s) { return caseBySlug[s]; }).filter(Boolean);

    goodWrap.innerHTML = goodItems.map(renderCard).join('');
    hardWrap.innerHTML = hardItems.map(renderCard).join('');

    if (pushUrl && window.history && window.history.replaceState) {
      var url = new URL(window.location.href);
      url.searchParams.set('model', model.id);
      window.history.replaceState({}, '', url.pathname + url.search);
    }
  }

  // Allow deep-linking via ?model=<id> or legacy ?family=<id>
  var params = new URLSearchParams(window.location.search);
  var requested = params.get('model') || params.get('family') || payload.defaultModel;
  if (!presetById[requested]) {
    if (requested === 'basic-services') requested = 'nordic-mixed';
    else if (requested === 'open-collaboration' || requested === 'community-finance') requested = 'shared-commons';
    else requested = payload.defaultModel;
  }

  picker.addEventListener('change', function () {
    renderModel(picker.value, true);
  });

  if (toggleAllBtn && allPanel) {
    toggleAllBtn.addEventListener('click', function () {
      var open = allPanel.classList.contains('hidden');
      allPanel.classList.toggle('hidden', !open);
      toggleAllBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
      toggleAllBtn.textContent = open ? 'Hide full archive' : 'Browse all stories (' + allCards.length + ')';
    });
  }

  if (allSearch) {
    allSearch.addEventListener('input', function () {
      var q = allSearch.value.trim().toLowerCase();
      var shown = 0;
      allCards.forEach(function (card) {
        var hay = (card.getAttribute('data-haystack') || '').toLowerCase();
        var match = !q || hay.indexOf(q) !== -1;
        card.classList.toggle('hidden', !match);
        if (match) shown++;
      });
      if (allStatus) allStatus.textContent = q ? (shown + ' of ' + allCards.length + ' matching') : '';
    });
  }

  renderModel(requested, false);
})();
