// Interactive Compare chart (/map/):
// - Bipolar spectrum tracks showing both pole labels (fixes backwards bar reading!)
// - Side-by-side "Compare with" picker (defaults to Standard capitalism)
// - Auto-swaps axes if X === Y, supports ?pick=<id>&preset=<id>, clickable table rows, and takeaway notes.
(function () {
  var dataNode = document.getElementById('map-data');
  var svg = document.getElementById('compare-svg');
  var inspector = document.getElementById('map-inspector');
  var takeawayEl = document.getElementById('map-takeaway');
  var xSel = document.getElementById('axis-x');
  var ySel = document.getElementById('axis-y');
  if (!dataNode || !svg || !inspector) return;

  var DATA = JSON.parse(dataNode.textContent);
  var AXES = DATA.axes;
  var ITEMS = [DATA.baseline].concat(DATA.families);
  var byId = function (arr, id) { return arr.find(function (item) { return item.id === id; }); };

  var PRESETS = {
    markets_owners: {
      x: 'markets',
      y: 'owners',
      note: 'Notice the wide middle ground: mission-locked firms, worker co-ops, and land-value capture keep everyday markets while changing who owns the business or land.',
    },
    local_proven: {
      x: 'local',
      y: 'proven',
      note: 'Notice what has lasted at scale: local commons, co-ops, and city housing have decades-to-centuries of track record, while whole-economy planning models are mostly untested or historical.',
    },
    growth_tech: {
      x: 'limits',
      y: 'tech',
      note: 'Notice two distinct bets on the future: ecological and commons systems rely on human agreements and material caps, while automated models lean heavily on software and matching math.',
    },
  };

  var params = new URLSearchParams(window.location.search);
  var initialPreset = PRESETS[params.get('preset')] ? params.get('preset') : 'markets_owners';
  var initialPick = byId(ITEMS, params.get('pick')) ? params.get('pick') : 'worker-owned';

  var state = {
    x: PRESETS[initialPreset].x,
    y: PRESETS[initialPreset].y,
    selected: initialPick,
    compareWith: initialPick === DATA.baseline.id ? 'worker-owned' : DATA.baseline.id,
    preset: initialPreset,
  };

  var pad = { l: 56, r: 30, t: 30, b: 56 };
  var W = 680, H = 440;
  var pw = W - pad.l - pad.r;
  var ph = H - pad.t - pad.b;
  var sx = function (v) { return pad.l + (v / 10) * pw; };
  var sy = function (v) { return pad.t + ph - (v / 10) * ph; };

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function renderTakeaway() {
    if (!takeawayEl) return;
    if (state.preset && PRESETS[state.preset]) {
      takeawayEl.textContent = PRESETS[state.preset].note;
    } else {
      var axX = byId(AXES, state.x);
      var axY = byId(AXES, state.y);
      takeawayEl.textContent = 'Comparing ' + axX.name + ' (horizontal) against ' + axY.name + ' (vertical). Select any dot or table row to compare side by side.';
    }
  }

  function renderInspector() {
    var item = byId(ITEMS, state.selected) || DATA.baseline;
    var other = byId(ITEMS, state.compareWith) || DATA.baseline;
    if (other.id === item.id) {
      other = item.id === DATA.baseline.id ? byId(ITEMS, 'worker-owned') : DATA.baseline;
      state.compareWith = other.id;
    }
    var isBase = item.id === DATA.baseline.id;

    var compareOpts = ITEMS.filter(function (it) { return it.id !== item.id; }).map(function (it) {
      return '<option value="' + esc(it.id) + '"' + (it.id === other.id ? ' selected' : '') + '>' + esc(it.title) + '</option>';
    }).join('');

    var spectraHtml = AXES.map(function (ax) {
      var v1 = item.scores[ax.id];
      var v2 = other.scores[ax.id];
      var isHighlighted = ax.id === state.x || ax.id === state.y;
      return '<div class="spectrum-row' + (isHighlighted ? ' is-axis' : '') + '">' +
        '<div class="spectrum-head">' +
          '<span>' + esc(ax.name) + '</span>' +
          '<span class="spectrum-vals"><strong class="val-a">' + v1 + '</strong> vs <strong class="val-b">' + v2 + '</strong></span>' +
        '</div>' +
        '<div class="spectrum-track" aria-hidden="true">' +
          '<span class="spectrum-dot dot-b" style="left:' + (v2 * 10) + '%"></span>' +
          '<span class="spectrum-dot dot-a" style="left:' + (v1 * 10) + '%"></span>' +
        '</div>' +
        '<div class="spectrum-poles"><span>' + esc(ax.low) + '</span><span>' + esc(ax.high) + '</span></div>' +
      '</div>';
    }).join('');

    var linkHtml = isBase
      ? '<a class="btn" href="/about/#capitalism-baseline">Read full capitalism baseline →</a>'
      : '<a class="btn primary" href="/family/' + esc(item.id) + '/">Open ' + esc(item.short) + ' →</a>';

    inspector.innerHTML =
      '<p class="muted">' + esc(isBase ? 'Reference baseline' : 'Selected family') + '</p>' +
      '<h2>' + esc(item.title) + '</h2>' +
      '<p>' + esc(item.oneLine) + '</p>' +
      '<p class="quote-bar">' + esc(isBase ? item.whyDominant : item.example) + '</p>' +
      '<div class="compare-picker">' +
        '<label for="compare-with" class="muted">Compare side by side with:</label>' +
        '<select id="compare-with" class="select">' + compareOpts + '</select>' +
      '</div>' +
      '<div class="spectrum-legend">' +
        '<span><span class="leg-dot dot-a" aria-hidden="true"></span> ' + esc(item.short) + '</span>' +
        '<span><span class="leg-dot dot-b" aria-hidden="true"></span> ' + esc(other.short) + '</span>' +
      '</div>' +
      '<div class="spectra">' + spectraHtml + '</div>' +
      (isBase ? '<p class="muted">' + esc(item.limits) + '</p>' : '') +
      '<p style="margin-top:1rem">' + linkHtml + '</p>';

    var cmpSel = document.getElementById('compare-with');
    if (cmpSel) {
      cmpSel.addEventListener('change', function () {
        state.compareWith = cmpSel.value;
        renderInspector();
      });
    }
  }

  function renderPositions() {
    var axX = byId(AXES, state.x);
    var axY = byId(AXES, state.y);
    document.getElementById('x-low').textContent = '← ' + axX.low;
    document.getElementById('x-high').textContent = axX.high + ' →';
    document.getElementById('y-high').textContent = '↑ ' + axY.high;
    document.getElementById('y-low').textContent = '↓ ' + axY.low;

    var buckets = {};
    var placed = [];
    var coords = ITEMS.map(function (item) {
      var k = item.scores[state.x] + '_' + item.scores[state.y];
      buckets[k] = (buckets[k] || 0) + 1;
      var n = buckets[k] - 1;
      var angle = n * 2.4;
      var r = n === 0 ? 0 : 18;
      return {
        item: item,
        x: sx(item.scores[state.x]) + Math.cos(angle) * r,
        y: sy(item.scores[state.y]) + Math.sin(angle) * r,
      };
    });

    coords.forEach(function (c) {
      var g = svg.querySelector('[data-point="' + c.item.id + '"]');
      if (!g) return;
      g.setAttribute('transform', 'translate(' + c.x.toFixed(1) + ',' + c.y.toFixed(1) + ')');
      g.classList.toggle('is-active', c.item.id === state.selected);

      var txt = g.querySelector('text');
      if (!txt) return;
      var label = txt.textContent || '';
      var lw = Math.max(52, label.length * 7.8);
      var lh = 16;
      var candidates = [
        { dx: 0, dy: -15, anchor: 'middle' },
        { dx: -14, dy: 4, anchor: 'end' },
        { dx: 0, dy: 24, anchor: 'middle' },
        { dx: 14, dy: 4, anchor: 'start' },
        { dx: -14, dy: -12, anchor: 'end' },
        { dx: 14, dy: -12, anchor: 'start' },
        { dx: -14, dy: 20, anchor: 'end' },
        { dx: 14, dy: 20, anchor: 'start' },
        { dx: 0, dy: -28, anchor: 'middle' },
        { dx: 0, dy: 36, anchor: 'middle' },
      ];
      var chosen = candidates[0];
      var bestBox = null;
      var bestScore = Infinity;
      for (var i = 0; i < candidates.length; i++) {
        var cand = candidates[i];
        var lx = cand.anchor === 'middle' ? c.x - lw / 2 : (cand.anchor === 'start' ? c.x + cand.dx : c.x + cand.dx - lw);
        var ly = c.y + cand.dy - lh;
        var box = { x1: lx - 4, y1: ly - 3, x2: lx + lw + 4, y2: ly + lh + 3 };
        var score = i * 0.01;
        if (box.x1 < pad.l - 12 || box.x2 > W - 6 || box.y1 < 8 || box.y2 > H - 22) score += 100;
        placed.forEach(function (b) {
          if (!(box.x2 < b.x1 || box.x1 > b.x2 || box.y2 < b.y1 || box.y1 > b.y2)) score += 20;
        });
        coords.forEach(function (o) {
          if (o.item.id !== c.item.id && o.x >= box.x1 - 10 && o.x <= box.x2 + 10 && o.y >= box.y1 - 10 && o.y <= box.y2 + 10) score += 15;
        });
        if (score < bestScore) {
          bestScore = score;
          chosen = cand;
          bestBox = box;
        }
        if (score < 1) break;
      }
      if (bestBox) placed.push(bestBox);
      txt.setAttribute('x', String(chosen.dx));
      txt.setAttribute('y', String(chosen.dy));
      txt.setAttribute('text-anchor', chosen.anchor);
    });

    // Highlight active row in score table
    Array.prototype.slice.call(document.querySelectorAll('table.data tbody tr[data-row-id]')).forEach(function (tr) {
      tr.classList.toggle('is-active-row', tr.getAttribute('data-row-id') === state.selected);
    });
  }

  function syncPresets() {
    Array.prototype.slice.call(document.querySelectorAll('[data-preset]')).forEach(function (btn) {
      btn.setAttribute('aria-pressed', btn.getAttribute('data-preset') === state.preset ? 'true' : 'false');
    });
  }

  Array.prototype.slice.call(svg.querySelectorAll('[data-point]')).forEach(function (g) {
    var select = function () {
      state.selected = g.getAttribute('data-point');
      renderPositions();
      renderInspector();
    };
    g.addEventListener('click', select);
    g.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); select(); }
    });
  });

  Array.prototype.slice.call(document.querySelectorAll('table.data tbody tr[data-row-id]')).forEach(function (tr) {
    tr.addEventListener('click', function (e) {
      if (e.target && e.target.closest('a')) return;
      state.selected = tr.getAttribute('data-row-id');
      renderPositions();
      renderInspector();
      svg.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    });
  });

  Array.prototype.slice.call(document.querySelectorAll('[data-preset]')).forEach(function (btn) {
    btn.addEventListener('click', function () {
      var id = btn.getAttribute('data-preset');
      if (!PRESETS[id]) return;
      state.preset = id;
      state.x = PRESETS[id].x;
      state.y = PRESETS[id].y;
      if (xSel) xSel.value = state.x;
      if (ySel) ySel.value = state.y;
      syncPresets();
      renderTakeaway();
      renderPositions();
      renderInspector();
    });
  });

  if (xSel) {
    xSel.value = state.x;
    xSel.addEventListener('change', function () {
      if (xSel.value === state.y) {
        state.y = state.x;
        if (ySel) ySel.value = state.y;
      }
      state.x = xSel.value;
      state.preset = null;
      syncPresets();
      renderTakeaway();
      renderPositions();
      renderInspector();
    });
  }

  if (ySel) {
    ySel.value = state.y;
    ySel.addEventListener('change', function () {
      if (ySel.value === state.x) {
        state.x = state.y;
        if (xSel) xSel.value = state.x;
      }
      state.y = ySel.value;
      state.preset = null;
      syncPresets();
      renderTakeaway();
      renderPositions();
      renderInspector();
    });
  }

  syncPresets();
  renderTakeaway();
  renderPositions();
  renderInspector();
})();
