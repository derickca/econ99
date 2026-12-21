// Progressive enhancement on Explore (/explore/):
// Head-to-head economic model comparison with two-tap switching on both sides,
// live 6-block customization, and localStorage persistence for saved custom models.
(function () {
  var dataEl = document.getElementById('explore-data');
  var root = document.getElementById('explore-app');
  if (!dataEl || !root) return;

  var payload;
  try {
    payload = JSON.parse(dataEl.textContent);
  } catch (err) {
    console.error('explore-data parse failed:', err && err.name);
    return;
  }

  var STORAGE_KEY = 'econ99_custom_models_v1';
  var presetById = {};
  payload.presets.forEach(function (p) { presetById[p.id] = p; });

  var blockById = {};
  var optByBlock = {};
  payload.blocks.forEach(function (b) {
    blockById[b.id] = b;
    optByBlock[b.id] = {};
    b.options.forEach(function (o) { optByBlock[b.id][o.id] = o; });
  });

  function esc(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function cloneBlocks(b) {
    var out = {};
    payload.blocks.forEach(function (blk) {
      out[blk.id] = (b && b[blk.id]) || blk.options[0].id;
    });
    return out;
  }

  function loadCustomModels() {
    try {
      var raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      var list = JSON.parse(raw);
      return Array.isArray(list) ? list.filter(function (m) { return m && m.id && m.title && m.blocks; }) : [];
    } catch (err) {
      console.error('loadCustomModels failed:', err && err.name);
      return [];
    }
  }

  function persistCustomModels(list) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    } catch (err) {
      console.error('persistCustomModels failed:', err && err.name);
    }
  }

  var customModels = loadCustomModels();

  function getModelById(id) {
    if (presetById[id]) return presetById[id];
    for (var i = 0; i < customModels.length; i++) {
      if (customModels[i].id === id) return customModels[i];
    }
    return null;
  }

  function makeSide(id) {
    var m = getModelById(id) || presetById[payload.defaultLeft];
    return {
      sourceId: m.id,
      title: m.title,
      tagline: m.tagline || '',
      blocks: cloneBlocks(m.blocks),
      dirty: false,
      editing: false,
      saving: false,
    };
  }

  var params = new URLSearchParams(window.location.search);
  var initLeft = getModelById(params.get('left')) ? params.get('left') : payload.defaultLeft;
  var initRight = getModelById(params.get('right')) ? params.get('right') : payload.defaultRight;
  if (initLeft === initRight && initRight === payload.defaultLeft) {
    initRight = payload.defaultRight;
  }

  var state = {
    left: makeSide(initLeft),
    right: makeSide(initRight),
  };

  function syncUrl() {
    if (!window.history || !window.history.replaceState) return;
    if (presetById[state.left.sourceId] && presetById[state.right.sourceId] && !state.left.dirty && !state.right.dirty) {
      var url = new URL(window.location.href);
      url.searchParams.set('left', state.left.sourceId);
      url.searchParams.set('right', state.right.sourceId);
      window.history.replaceState({}, '', url.pathname + url.search);
    }
  }

  function computeProsCons(side) {
    var preset = !side.dirty && presetById[side.sourceId];
    if (preset && preset.wins && preset.risks) {
      return { wins: preset.wins, risks: preset.risks };
    }
    var wins = [];
    var risks = [];
    payload.blocks.forEach(function (blk) {
      var opt = optByBlock[blk.id][side.blocks[blk.id]];
      if (opt) {
        if (wins.length < 4 && wins.indexOf(opt.win) === -1) wins.push(opt.win);
        if (risks.length < 4 && risks.indexOf(opt.risk) === -1) risks.push(opt.risk);
      }
    });
    return { wins: wins, risks: risks };
  }

  function buildPickerOptions(selectedId) {
    var builtIn = '<optgroup label="Built-in models">' + payload.presets.map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (p.id === selectedId ? ' selected' : '') + '>' + esc(p.title) + '</option>';
    }).join('') + '</optgroup>';

    var saved = '';
    if (customModels.length) {
      saved = '<optgroup label="Your saved models">' + customModels.map(function (c) {
        return '<option value="' + esc(c.id) + '"' + (c.id === selectedId ? ' selected' : '') + '>' + esc(c.title) + ' (Saved)</option>';
      }).join('') + '</optgroup>';
    }
    return builtIn + saved;
  }

  function renderSide(key, side, other) {
    var isCustomSaved = !presetById[side.sourceId] && Boolean(getModelById(side.sourceId));
    var pc = computeProsCons(side);
    var storiesHref = presetById[side.sourceId] ? '/cases/?model=' + encodeURIComponent(side.sourceId) : '/cases/';

    var blocksHtml = payload.blocks.map(function (blk) {
      var val = side.blocks[blk.id];
      var otherVal = other.blocks[blk.id];
      var isDiff = val !== otherVal;
      var opt = optByBlock[blk.id][val] || blk.options[0];

      var controlHtml = side.editing
        ? '<select class="select block-select" data-block-edit="' + key + ':' + esc(blk.id) + '" aria-label="' + esc(blk.label) + ' for ' + esc(side.title) + '">' +
            blk.options.map(function (o) {
              return '<option value="' + esc(o.id) + '"' + (o.id === val ? ' selected' : '') + '>' + esc(o.label) + '</option>';
            }).join('') +
          '</select>'
        : '<div class="block-val">' + esc(opt.label) + '</div>';

      return '<div class="block-row' + (isDiff ? ' is-diff' : '') + '">' +
        '<div class="block-head">' +
          '<span class="block-name">' + esc(blk.label) + '</span>' +
          (isDiff ? '<span class="diff-pill">Different</span>' : '<span class="same-pill">Same</span>') +
        '</div>' +
        controlHtml +
        '<p class="muted block-desc">' + esc(opt.summary) + '</p>' +
      '</div>';
    }).join('');

    var saveFormHtml = '';
    if (side.saving) {
      var defaultName = side.dirty ? ('My ' + side.title) : side.title;
      var defaultTag = side.tagline || 'Custom mix built on Econ99.';
      saveFormHtml =
        '<form class="save-drawer" data-save-form="' + key + '">' +
          '<label class="fact-label" for="save-name-' + key + '">Name your custom model</label>' +
          '<input class="input" id="save-name-' + key + '" name="title" type="text" maxlength="40" value="' + esc(defaultName) + '" required>' +
          '<label class="fact-label" for="save-tag-' + key + '" style="margin-top:0.5rem">One-line tagline</label>' +
          '<input class="input" id="save-tag-' + key + '" name="tagline" type="text" maxlength="110" value="' + esc(defaultTag) + '">' +
          '<div class="action-row">' +
            '<button type="submit" class="btn primary">Save in this browser</button>' +
            '<button type="button" class="btn" data-cancel-save="' + key + '">Cancel</button>' +
          '</div>' +
        '</form>';
    }

    var badge = side.dirty
      ? '<span class="status mixed">Edited</span>'
      : (isCustomSaved ? '<span class="status active">Saved locally</span>' : '');

    return '<section class="model-col" aria-label="' + (key === 'left' ? 'Left model' : 'Right model') + '">' +
      '<div class="model-col-head">' +
        '<div class="model-pick-row">' +
          '<label class="sr" for="pick-' + key + '">Choose ' + key + ' model</label>' +
          '<select class="select model-select" id="pick-' + key + '" data-side-pick="' + key + '">' +
            buildPickerOptions(side.sourceId) +
          '</select>' +
          badge +
        '</div>' +
        '<p class="model-tagline">' + esc(side.dirty ? 'Custom mix—edit any block below to see how pros and cons shift.' : side.tagline) + '</p>' +
        '<div class="action-row">' +
          '<button type="button" class="btn' + (side.editing ? ' primary' : '') + '" data-toggle-edit="' + key + '" aria-pressed="' + (side.editing ? 'true' : 'false') + '">' +
            (side.editing ? 'Done editing' : 'Edit blocks') +
          '</button>' +
          (side.dirty || side.editing ? '<button type="button" class="btn" data-open-save="' + key + '">Save custom</button>' : '') +
          (side.dirty ? '<button type="button" class="btn" data-reset-side="' + key + '">Reset</button>' : '') +
          (isCustomSaved && !side.dirty ? '<button type="button" class="btn" data-delete-custom="' + key + '">Delete saved</button>' : '') +
          '<a class="card-link" href="' + storiesHref + '">Stories →</a>' +
        '</div>' +
        saveFormHtml +
      '</div>' +
      '<div class="blocks-list">' + blocksHtml + '</div>' +
      '<div class="procon-grid">' +
        '<div class="procon-box is-pro">' +
          '<h3>What works well</h3>' +
          '<ul>' + pc.wins.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul>' +
        '</div>' +
        '<div class="procon-box is-con">' +
          '<h3>What can go wrong</h3>' +
          '<ul>' + pc.risks.map(function (r) { return '<li>' + esc(r) + '</li>'; }).join('') + '</ul>' +
        '</div>' +
      '</div>' +
    '</section>';
  }

  function render() {
    var diffCount = 0;
    payload.blocks.forEach(function (blk) {
      if (state.left.blocks[blk.id] !== state.right.blocks[blk.id]) diffCount++;
    });

    root.innerHTML =
      '<div class="explore-toolbar">' +
        '<span class="muted">' + diffCount + ' of ' + payload.blocks.length + ' building blocks differ</span>' +
        '<div class="action-row" style="margin:0">' +
          '<button type="button" class="btn" id="explore-swap">⇄ Swap sides</button>' +
          '<button type="button" class="btn" id="explore-reset">Reset default</button>' +
        '</div>' +
      '</div>' +
      '<div class="explore-grid">' +
        renderSide('left', state.left, state.right) +
        renderSide('right', state.right, state.left) +
      '</div>';

    bindEvents();
  }

  function bindEvents() {
    Array.prototype.slice.call(root.querySelectorAll('[data-side-pick]')).forEach(function (sel) {
      sel.addEventListener('change', function () {
        var key = sel.getAttribute('data-side-pick');
        state[key] = makeSide(sel.value);
        syncUrl();
        render();
      });
    });

    Array.prototype.slice.call(root.querySelectorAll('[data-toggle-edit]')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-toggle-edit');
        state[key].editing = !state[key].editing;
        if (!state[key].editing) state[key].saving = false;
        render();
      });
    });

    Array.prototype.slice.call(root.querySelectorAll('[data-block-edit]')).forEach(function (sel) {
      sel.addEventListener('change', function () {
        var parts = sel.getAttribute('data-block-edit').split(':');
        var key = parts[0];
        var bid = parts[1];
        state[key].blocks[bid] = sel.value;
        state[key].dirty = true;
        render();
      });
    });

    Array.prototype.slice.call(root.querySelectorAll('[data-reset-side]')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-reset-side');
        state[key] = makeSide(state[key].sourceId);
        render();
      });
    });

    Array.prototype.slice.call(root.querySelectorAll('[data-open-save]')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-open-save');
        state[key].saving = !state[key].saving;
        render();
      });
    });

    Array.prototype.slice.call(root.querySelectorAll('[data-cancel-save]')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-cancel-save');
        state[key].saving = false;
        render();
      });
    });

    Array.prototype.slice.call(root.querySelectorAll('[data-save-form]')).forEach(function (form) {
      form.addEventListener('submit', function (e) {
        e.preventDefault();
        var key = form.getAttribute('data-save-form');
        var titleInput = form.querySelector('input[name="title"]');
        var tagInput = form.querySelector('input[name="tagline"]');
        var title = (titleInput && titleInput.value.trim()) || 'My Custom Model';
        var tagline = (tagInput && tagInput.value.trim()) || 'Custom economic model saved in this browser.';
        var newId = 'custom-' + Date.now();
        var item = {
          id: newId,
          title: title,
          tagline: tagline,
          blocks: cloneBlocks(state[key].blocks),
        };
        customModels.push(item);
        persistCustomModels(customModels);
        state[key] = makeSide(newId);
        render();
      });
    });

    Array.prototype.slice.call(root.querySelectorAll('[data-delete-custom]')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-delete-custom');
        var delId = state[key].sourceId;
        customModels = customModels.filter(function (m) { return m.id !== delId; });
        persistCustomModels(customModels);
        state[key] = makeSide(key === 'left' ? payload.defaultLeft : payload.defaultRight);
        if (state.left.sourceId === delId) state.left = makeSide(payload.defaultLeft);
        if (state.right.sourceId === delId) state.right = makeSide(payload.defaultRight);
        render();
      });
    });

    var swapBtn = document.getElementById('explore-swap');
    if (swapBtn) {
      swapBtn.addEventListener('click', function () {
        var tmp = state.left;
        state.left = state.right;
        state.right = tmp;
        syncUrl();
        render();
      });
    }

    var resetBtn = document.getElementById('explore-reset');
    if (resetBtn) {
      resetBtn.addEventListener('click', function () {
        state.left = makeSide(payload.defaultLeft);
        state.right = makeSide(payload.defaultRight);
        syncUrl();
        render();
      });
    }
  }

  render();
})();
