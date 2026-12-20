// Interactive 2D comparison map on /map/ with clickable Standard capitalism baseline and axis switching.
(function () {
  var dataNode = document.getElementById('map-data');
  var svg = document.getElementById('compare-svg');
  var inspector = document.getElementById('map-inspector');
  var xSel = document.getElementById('axis-x');
  var ySel = document.getElementById('axis-y');
  if (!dataNode || !svg || !inspector) return;

  var DATA = JSON.parse(dataNode.textContent);
  var AXES = DATA.axes;
  var ITEMS = [DATA.baseline].concat(DATA.families);
  var byId = function (arr, id) { return arr.find(function (item) { return item.id === id; }); };

  var state = {
    x: 'markets',
    y: 'owners',
    selected: 'worker-owned'
  };

  var pad = { l: 56, r: 30, t: 30, b: 56 };
  var W = 680, H = 440;
  var pw = W - pad.l - pad.r;
  var ph = H - pad.t - pad.b;
  var sx = function (v) { return pad.l + (v / 10) * pw; };
  var sy = function (v) { return pad.t + ph - (v / 10) * ph; };

  function renderInspector() {
    var item = byId(ITEMS, state.selected) || DATA.baseline;
    var axX = byId(AXES, state.x);
    var axY = byId(AXES, state.y);
    var isBase = item.id === DATA.baseline.id;

    inspector.textContent = '';

    var kicker = document.createElement('p');
    kicker.className = 'muted';
    kicker.textContent = isBase ? 'Reference baseline' : 'Selected family · ' + item.modelCount + ' models';
    inspector.appendChild(kicker);

    var h = document.createElement('h2');
    h.textContent = item.title;
    inspector.appendChild(h);

    var lead = document.createElement('p');
    lead.textContent = item.oneLine;
    inspector.appendChild(lead);

    var note = document.createElement('p');
    note.className = 'quote-bar';
    note.textContent = isBase ? item.whyDominant : item.example;
    inspector.appendChild(note);

    [axX, axY].forEach(function (ax) {
      var wrap = document.createElement('div');
      wrap.style.marginBottom = '0.75rem';
      var row = document.createElement('div');
      row.style.display = 'flex';
      row.style.justifyContent = 'space-between';
      var lbl = document.createElement('span');
      lbl.textContent = ax.name;
      var val = document.createElement('span');
      val.style.fontFamily = 'var(--mono)';
      val.textContent = item.scores[ax.id] + ' / 10';
      row.appendChild(lbl);
      row.appendChild(val);
      var track = document.createElement('div');
      track.className = 'bar-track';
      var fill = document.createElement('div');
      fill.className = 'bar-fill';
      fill.style.width = (item.scores[ax.id] * 10) + '%';
      track.appendChild(fill);
      wrap.appendChild(row);
      wrap.appendChild(track);
      inspector.appendChild(wrap);
    });

    if (isBase) {
      var lim = document.createElement('p');
      lim.className = 'muted';
      lim.textContent = item.limits;
      inspector.appendChild(lim);

      var link = document.createElement('a');
      link.href = '/about/#capitalism-baseline';
      link.className = 'btn';
      link.textContent = 'Read capitalism baseline on About';
      inspector.appendChild(link);
    } else {
      var link2 = document.createElement('a');
      link2.href = '/family/' + item.id + '/';
      link2.className = 'btn primary';
      link2.textContent = 'Open ' + item.title;
      inspector.appendChild(link2);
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
        y: sy(item.scores[state.y]) + Math.sin(angle) * r
      };
    });

    function overlaps(b) {
      if (b.x1 < 6 || b.x2 > W - 6 || b.y1 < 14 || b.y2 > H - 28) return true;
      return placed.some(function (p) {
        return !(b.x2 < p.x1 || b.x1 > p.x2 || b.y2 < p.y1 || b.y1 > p.y2);
      });
    }

    coords.forEach(function (entry) {
      var item = entry.item;
      var g = svg.querySelector('[data-pid="' + item.id + '"]');
      if (!g) return;
      g.style.transform = 'translate(' + entry.x + 'px, ' + entry.y + 'px)';
      g.classList.toggle('is-active', item.id === state.selected);

      var lbl = g.querySelector('.pt-lbl');
      if (!lbl) return;
      var text = lbl.textContent || '';
      var estW = Math.max(48, text.length * 7.2);
      var h = 16;
      var candidates = [
        { dx: 0, dy: -14, anchor: 'middle', x1: entry.x - estW / 2, x2: entry.x + estW / 2, y1: entry.y - 14 - h, y2: entry.y - 12 },
        { dx: 0, dy: 23, anchor: 'middle', x1: entry.x - estW / 2, x2: entry.x + estW / 2, y1: entry.y + 9, y2: entry.y + 25 },
        { dx: 13, dy: 4, anchor: 'start', x1: entry.x + 12, x2: entry.x + 14 + estW, y1: entry.y - 10, y2: entry.y + 8 },
        { dx: -13, dy: 4, anchor: 'end', x1: entry.x - 14 - estW, x2: entry.x - 12, y1: entry.y - 10, y2: entry.y + 8 },
        { dx: 0, dy: -28, anchor: 'middle', x1: entry.x - estW / 2, x2: entry.x + estW / 2, y1: entry.y - 28 - h, y2: entry.y - 26 },
        { dx: 0, dy: 37, anchor: 'middle', x1: entry.x - estW / 2, x2: entry.x + estW / 2, y1: entry.y + 23, y2: entry.y + 39 }
      ];
      var chosen = candidates.find(function (c) { return !overlaps(c); }) || candidates[0];
      lbl.setAttribute('x', String(chosen.dx));
      lbl.setAttribute('y', String(chosen.dy));
      lbl.setAttribute('text-anchor', chosen.anchor);
      placed.push({ x1: chosen.x1 - 3, x2: chosen.x2 + 3, y1: chosen.y1 - 2, y2: chosen.y2 + 2 });
    });

    var presets = {
      markets_owners: ['markets', 'owners'],
      local_proven: ['local', 'proven'],
      growth_tech: ['limits', 'tech']
    };
    document.querySelectorAll('[data-preset]').forEach(function (btn) {
      var pair = presets[btn.getAttribute('data-preset')];
      var on = pair && pair[0] === state.x && pair[1] === state.y;
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
    });

    renderInspector();
  }

  svg.querySelectorAll('[data-pid]').forEach(function (el) {
    function pick() {
      state.selected = el.getAttribute('data-pid');
      renderPositions();
    }
    el.addEventListener('click', pick);
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        pick();
      }
    });
  });

  document.querySelectorAll('[data-preset]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var presets = {
        markets_owners: ['markets', 'owners'],
        local_proven: ['local', 'proven'],
        growth_tech: ['limits', 'tech']
      };
      var pair = presets[btn.getAttribute('data-preset')];
      if (!pair) return;
      state.x = pair[0];
      state.y = pair[1];
      if (xSel) xSel.value = state.x;
      if (ySel) ySel.value = state.y;
      renderPositions();
    });
  });

  if (xSel) xSel.addEventListener('change', function () { state.x = xSel.value; renderPositions(); });
  if (ySel) ySel.addEventListener('change', function () { state.y = ySel.value; renderPositions(); });

  renderPositions();
})();
