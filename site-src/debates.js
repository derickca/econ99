// Progressive enhancement on Debates (/debates/):
// Lets readers tap "Lean A", "Mix both", or "Lean B" on any debate and privately
// calculates which real-world economic families fit their instincts (100% client-side).
(function () {
  var dataEl = document.getElementById('debates-data');
  var summaryBox = document.getElementById('debate-summary');
  if (!dataEl || !summaryBox) return;

  var payload;
  try {
    payload = JSON.parse(dataEl.textContent);
  } catch (err) {
    console.error('debates-data parse failed:', err && err.name);
    return;
  }

  var famById = {};
  payload.families.forEach(function (f) { famById[f.id] = f; });

  // Each debate choice adds small affinity weights to relevant families
  var WEIGHTS = {
    'calculation-and-ai': {
      a: { 'democratic-planning': 3, 'open-collaboration': 2 },
      mix: { 'basic-services': 2, 'mission-firms': 2, 'worker-owned': 1 },
      b: { 'mission-firms': 3, 'land-wealth': 2, 'worker-owned': 2 },
    },
    'prosperity-without-growth': {
      a: { 'ecological-limits': 3, 'shared-commons': 2, 'care-centered': 2 },
      mix: { 'basic-services': 2, 'mission-firms': 2, 'land-wealth': 2 },
      b: { 'land-wealth': 3, 'mission-firms': 2, 'automated-dividends': 2 },
    },
    'why-coops-stay-small': {
      a: { 'worker-owned': 3, 'community-finance': 2 },
      mix: { 'mission-firms': 2, 'worker-owned': 2, 'basic-services': 1 },
      b: { 'mission-firms': 3, 'land-wealth': 2, 'basic-services': 2 },
    },
    'services-vs-cash': {
      a: { 'basic-services': 3, 'care-centered': 2 },
      mix: { 'basic-services': 2, 'land-wealth': 2, 'care-centered': 1 },
      b: { 'land-wealth': 3, 'automated-dividends': 3 },
    },
    'scaling-local-trust': {
      a: { 'shared-commons': 3, 'community-finance': 3, 'open-collaboration': 2 },
      mix: { 'worker-owned': 2, 'basic-services': 2, 'community-finance': 1 },
      b: { 'mission-firms': 2, 'land-wealth': 2, 'democratic-planning': 2 },
    },
    'automation-bargaining-power': {
      a: { 'automated-dividends': 3, 'open-collaboration': 2, 'land-wealth': 2 },
      mix: { 'worker-owned': 2, 'mission-firms': 2, 'automated-dividends': 1 },
      b: { 'worker-owned': 3, 'care-centered': 2, 'basic-services': 2 },
    },
  };

  var picks = {};
  var btns = Array.prototype.slice.call(document.querySelectorAll('[data-debate-pick]'));

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function render() {
    var answered = Object.keys(picks);
    btns.forEach(function (b) {
      var slug = b.getAttribute('data-debate-slug');
      var side = b.getAttribute('data-debate-pick');
      b.setAttribute('aria-pressed', picks[slug] === side ? 'true' : 'false');
    });

    if (!answered.length) {
      summaryBox.classList.add('hidden');
      summaryBox.innerHTML = '';
      return;
    }

    var scores = {};
    answered.forEach(function (slug) {
      var map = (WEIGHTS[slug] && WEIGHTS[slug][picks[slug]]) || {};
      Object.keys(map).forEach(function (fid) {
        scores[fid] = (scores[fid] || 0) + map[fid];
      });
    });

    var top = Object.keys(scores)
      .sort(function (a, b) { return scores[b] - scores[a]; })
      .slice(0, 2)
      .map(function (fid) { return famById[fid]; })
      .filter(Boolean);

    summaryBox.innerHTML =
      '<div class="debate-summary-head">' +
        '<div>' +
          '<p class="muted">Based on your choices (' + answered.length + ' of ' + payload.total + ' answered, stored only in this browser tab)</p>' +
          '<h2>Closest families to your instincts</h2>' +
        '</div>' +
        '<button type="button" class="btn" id="debate-reset">Reset choices</button>' +
      '</div>' +
      '<div class="grid-2">' +
        top.map(function (f) {
          return '<div class="fact-box">' +
            '<h3><a href="/family/' + esc(f.id) + '/">' + esc(f.title) + '</a></h3>' +
            '<p>' + esc(f.oneLine) + '</p>' +
            '<div class="action-row">' +
              '<a class="btn" href="/family/' + esc(f.id) + '/">Explore family →</a>' +
              '<a class="card-link" href="/map/?pick=' + esc(f.id) + '">Plot on Compare →</a>' +
            '</div>' +
          '</div>';
        }).join('') +
      '</div>';

    summaryBox.classList.remove('hidden');

    var resetBtn = document.getElementById('debate-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        picks = {};
        render();
      });
    }
  }

  btns.forEach(function (btn) {
    btn.addEventListener('click', function () {
      var slug = btn.getAttribute('data-debate-slug');
      var side = btn.getAttribute('data-debate-pick');
      if (picks[slug] === side) delete picks[slug];
      else picks[slug] = side;
      render();
    });
  });
})();
