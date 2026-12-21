// Progressive enhancement on Explore (/explore/):
// Paired row-by-row head-to-head comparison so Left and Right align horizontally
// across pickers, all 6 building blocks, Strengths, and Risks—with one-word
// category tags, verified citations, live editing, and localStorage custom saving.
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
  var CAT_ORDER = {};
  (payload.categories || []).forEach(function (c, i) { CAT_ORDER[c] = i; });

  var presetById = {};
  payload.presets.forEach(function (p) { presetById[p.id] = p; });

  var optByBlock = {};
  payload.blocks.forEach(function (b) {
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

  function encodeBlocks(b) {
    return payload.blocks.map(function (blk) {
      return (b && b[blk.id]) || blk.options[0].id;
    }).join('.');
  }

  function decodeBlocks(str) {
    if (!str) return null;
    var parts = String(str).split('.');
    if (parts.length !== payload.blocks.length) return null;
    var out = {};
    for (var i = 0; i < payload.blocks.length; i++) {
      var blk = payload.blocks[i];
      if (!optByBlock[blk.id][parts[i]]) return null;
      out[blk.id] = parts[i];
    }
    return out;
  }

  function makeSide(id, sharedBlocks, sharedTitle) {
    if (sharedBlocks) {
      return {
        sourceId: 'custom-shared',
        title: (sharedTitle && sharedTitle.trim().slice(0, 40)) || 'Shared Custom Mix',
        tagline: 'Custom blueprint shared by link—edit any block or save it locally.',
        blocks: sharedBlocks,
        dirty: true,
        shared: true,
        editing: false,
        saving: false,
      };
    }
    var m = getModelById(id) || presetById[payload.defaultLeft];
    return {
      sourceId: m.id,
      title: m.title,
      tagline: m.tagline || '',
      blocks: cloneBlocks(m.blocks),
      dirty: false,
      shared: false,
      editing: false,
      saving: false,
    };
  }

  var params = new URLSearchParams(window.location.search);
  var sharedLeftBlocks = params.get('left') === 'custom' ? decodeBlocks(params.get('lb')) : null;
  var sharedRightBlocks = params.get('right') === 'custom' ? decodeBlocks(params.get('rb')) : null;
  var initLeft = getModelById(params.get('left')) ? params.get('left') : payload.defaultLeft;
  var initRight = getModelById(params.get('right')) ? params.get('right') : payload.defaultRight;
  if (!sharedLeftBlocks && !sharedRightBlocks && initLeft === initRight && initRight === payload.defaultLeft) {
    initRight = payload.defaultRight;
  }

  var state = {
    left: makeSide(initLeft, sharedLeftBlocks, params.get('lt')),
    right: makeSide(initRight, sharedRightBlocks, params.get('rt')),
  };

  function buildShareUrl() {
    var url = new URL(window.location.href);
    url.search = '';
    function writeSide(prefix, side) {
      var isPreset = !side.dirty && Boolean(presetById[side.sourceId]);
      if (isPreset) {
        url.searchParams.set(prefix === 'l' ? 'left' : 'right', side.sourceId);
      } else {
        url.searchParams.set(prefix === 'l' ? 'left' : 'right', 'custom');
        url.searchParams.set(prefix + 'b', encodeBlocks(side.blocks));
        if (side.title) url.searchParams.set(prefix + 't', side.title.slice(0, 40));
      }
    }
    writeSide('l', state.left);
    writeSide('r', state.right);
    return url.toString();
  }

  function syncUrl() {
    if (!window.history || !window.history.replaceState) return;
    var share = new URL(buildShareUrl());
    window.history.replaceState({}, '', share.pathname + share.search);
  }

  function sortByCategory(items) {
    return items.slice().sort(function (a, b) {
      var ia = CAT_ORDER[a.category] !== undefined ? CAT_ORDER[a.category] : 99;
      var ib = CAT_ORDER[b.category] !== undefined ? CAT_ORDER[b.category] : 99;
      return ia - ib;
    });
  }

  function computeEvidence(side) {
    var preset = !side.dirty && presetById[side.sourceId];
    if (preset && preset.strengths && preset.risks) {
      return {
        strengths: sortByCategory(preset.strengths),
        risks: sortByCategory(preset.risks),
      };
    }
    var strengths = [];
    var risks = [];
    var seenS = {};
    var seenR = {};
    payload.blocks.forEach(function (blk) {
      var opt = optByBlock[blk.id][side.blocks[blk.id]];
      if (!opt) return;
      if (opt.strength && !seenS[opt.strength.text] && strengths.length < 4) {
        seenS[opt.strength.text] = true;
        strengths.push(opt.strength);
      }
      if (opt.risk && !seenR[opt.risk.text] && risks.length < 4) {
        seenR[opt.risk.text] = true;
        risks.push(opt.risk);
      }
    });
    return {
      strengths: sortByCategory(strengths),
      risks: sortByCategory(risks),
    };
  }

  function buildPickerOptions(selectedId, side) {
    var sharedHtml = '';
    if (side && side.shared && selectedId === 'custom-shared') {
      sharedHtml = '<optgroup label="Shared via link"><option value="custom-shared" selected>' + esc(side.title) + '</option></optgroup>';
    }

    var realPresets = payload.presets.filter(function (p) { return !p.fiction; });
    var fictionPresets = payload.presets.filter(function (p) { return Boolean(p.fiction); });

    var builtIn = '<optgroup label="Real-world &amp; proposed models">' + realPresets.map(function (p) {
      return '<option value="' + esc(p.id) + '"' + (p.id === selectedId ? ' selected' : '') + '>' + esc(p.title) + '</option>';
    }).join('') + '</optgroup>';

    var fictionHtml = '';
    if (fictionPresets.length) {
      fictionHtml = '<optgroup label="Imagined futures (Fiction)">' + fictionPresets.map(function (p) {
        return '<option value="' + esc(p.id) + '"' + (p.id === selectedId ? ' selected' : '') + '>' + esc(p.title) + '</option>';
      }).join('') + '</optgroup>';
    }

    var saved = '';
    if (customModels.length) {
      saved = '<optgroup label="Your saved models">' + customModels.map(function (c) {
        return '<option value="' + esc(c.id) + '"' + (c.id === selectedId ? ' selected' : '') + '>' + esc(c.title) + ' (Saved)</option>';
      }).join('') + '</optgroup>';
    }
    return sharedHtml + builtIn + fictionHtml + saved;
  }

  function renderEvidenceItem(item) {
    var evClass = String(item.evidence || 'Observed').toLowerCase();
    var citeHref = '/citation/' + esc(item.citationSlug) + '/';
    var citeHtml = '<a class="cite-link" href="' + citeHref + '">' + esc(item.citeLabel) + ' →</a>';

    return '<li class="ev-item">' +
      '<div class="ev-top">' +
        '<span class="ev-tags">' +
          '<span class="cat-tag">' + esc(item.category) + '</span>' +
          '<span class="ev-badge ' + evClass + '">' + esc(item.evidence || 'Observed') + '</span>' +
        '</span>' +
        citeHtml +
      '</div>' +
      '<p class="ev-text">' + esc(item.text) + '</p>' +
    '</li>';
  }

  function renderHeadCard(key, side) {
    var preset = presetById[side.sourceId];
    var isFiction = Boolean(preset && preset.fiction && !side.dirty);
    var isCustomSaved = !preset && !side.shared && Boolean(getModelById(side.sourceId));
    var storiesLinkHtml = isFiction
      ? '<a class="card-link" href="/citations/?evidence=Fiction">Fiction citations →</a>'
      : '<a class="card-link" href="' + (preset ? '/cases/?model=' + encodeURIComponent(side.sourceId) : '/cases/') + '">Stories →</a>';
    var badge = side.shared
      ? '<span class="status active">Shared link</span>'
      : (side.dirty
        ? '<span class="status mixed">Edited</span>'
        : (isFiction ? '<span class="ev-badge fiction">Fiction</span>' : (isCustomSaved ? '<span class="status active">Saved locally</span>' : '')));

    var saveFormHtml = '';
    if (side.saving) {
      var defaultName = side.shared ? side.title : (side.dirty ? ('My ' + side.title) : side.title);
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

    var assumesHtml = '';
    if (preset && Array.isArray(preset.assumptions) && preset.assumptions.length && !side.dirty) {
      assumesHtml =
        '<div class="assumes-box" aria-label="Starting assumptions">' +
          '<div class="assumes-label">Assumes</div>' +
          '<ul class="assumes-list">' +
            preset.assumptions.map(function (a) { return '<li>' + esc(a) + '</li>'; }).join('') +
          '</ul>' +
        '</div>';
    }

    return '<section class="model-head-card" aria-label="' + (key === 'left' ? 'Left model' : 'Right model') + '">' +
      '<div class="model-pick-row">' +
        '<label class="sr" for="pick-' + key + '">Choose ' + key + ' model</label>' +
        '<select class="select model-select" id="pick-' + key + '" data-side-pick="' + key + '">' +
          buildPickerOptions(side.sourceId, side) +
        '</select>' +
        badge +
      '</div>' +
      '<p class="model-tagline">' + esc(side.dirty && !side.shared ? 'Custom mix—edit any building block below to see how Strengths and Risks shift.' : side.tagline) + '</p>' +
      assumesHtml +
      '<div class="action-row">' +
        '<button type="button" class="btn' + (side.editing ? ' primary' : '') + '" data-toggle-edit="' + key + '" aria-pressed="' + (side.editing ? 'true' : 'false') + '">' +
          (side.editing ? 'Done editing' : 'Edit blocks') +
        '</button>' +
        (side.dirty || side.editing ? '<button type="button" class="btn" data-open-save="' + key + '">Save custom</button>' : '') +
        (side.dirty && !side.shared ? '<button type="button" class="btn" data-reset-side="' + key + '">Reset</button>' : '') +
        (isCustomSaved && !side.dirty ? '<button type="button" class="btn" data-delete-custom="' + key + '">Delete saved</button>' : '') +
        storiesLinkHtml +
      '</div>' +
      saveFormHtml +
    '</section>';
  }

  function renderBlockCell(key, side, blk, isDiff) {
    var val = side.blocks[blk.id];
    var opt = optByBlock[blk.id][val] || blk.options[0];
    var controlHtml = side.editing
      ? '<select class="select block-select" data-block-edit="' + key + ':' + esc(blk.id) + '" aria-label="' + esc(blk.label) + ' for ' + esc(side.title) + '">' +
          blk.options.map(function (o) {
            return '<option value="' + esc(o.id) + '"' + (o.id === val ? ' selected' : '') + '>' + esc(o.label) + '</option>';
          }).join('') +
        '</select>'
      : '<div class="block-val">' + esc(opt.label) + '</div>';

    return '<div class="block-row' + (isDiff ? ' is-diff' : '') + '">' +
      '<p class="side-kicker">' + esc(side.title) + '</p>' +
      controlHtml +
      '<p class="muted block-desc">' + esc(opt.summary) + '</p>' +
    '</div>';
  }

  function render() {
    var diffCount = 0;
    var blockRowsHtml = payload.blocks.map(function (blk) {
      var isDiff = state.left.blocks[blk.id] !== state.right.blocks[blk.id];
      if (isDiff) diffCount++;
      return '<div class="block-pair-group" data-block-row="' + esc(blk.id) + '">' +
        '<div class="block-pair-head">' +
          '<h2 class="block-pair-title">' + esc(blk.label) + ' <span class="block-pair-hint muted">' + esc(blk.hint) + '</span></h2>' +
          (isDiff ? '<span class="diff-pill">Different</span>' : '<span class="same-pill">Same</span>') +
        '</div>' +
        '<div class="explore-pair">' +
          renderBlockCell('left', state.left, blk, isDiff) +
          renderBlockCell('right', state.right, blk, isDiff) +
        '</div>' +
      '</div>';
    }).join('');

    var leftEv = computeEvidence(state.left);
    var rightEv = computeEvidence(state.right);

    root.innerHTML =
      '<div class="explore-toolbar">' +
        '<span class="muted">' + diffCount + ' of ' + payload.blocks.length + ' building blocks differ</span>' +
        '<div class="action-row" style="margin:0">' +
          '<button type="button" class="btn" id="explore-share">Copy share link</button>' +
          '<button type="button" class="btn" id="explore-swap">⇄ Swap sides</button>' +
          '<button type="button" class="btn" id="explore-reset">Reset default</button>' +
        '</div>' +
      '</div>' +

      '<div class="explore-pair is-heads">' +
        renderHeadCard('left', state.left) +
        renderHeadCard('right', state.right) +
      '</div>' +

      '<div class="block-pairs">' + blockRowsHtml + '</div>' +

      '<section class="ev-section" aria-label="Strengths">' +
        '<h2 class="ev-section-head is-pro">Strengths</h2>' +
        '<div class="explore-pair">' +
          '<div class="procon-box is-pro">' +
            '<p class="side-kicker-always">' + esc(state.left.title) + '</p>' +
            '<ul class="ev-list">' + leftEv.strengths.map(renderEvidenceItem).join('') + '</ul>' +
          '</div>' +
          '<div class="procon-box is-pro">' +
            '<p class="side-kicker-always">' + esc(state.right.title) + '</p>' +
            '<ul class="ev-list">' + rightEv.strengths.map(renderEvidenceItem).join('') + '</ul>' +
          '</div>' +
        '</div>' +
      '</section>' +

      '<section class="ev-section" aria-label="Risks">' +
        '<h2 class="ev-section-head is-con">Risks</h2>' +
        '<div class="explore-pair">' +
          '<div class="procon-box is-con">' +
            '<p class="side-kicker-always">' + esc(state.left.title) + '</p>' +
            '<ul class="ev-list">' + leftEv.risks.map(renderEvidenceItem).join('') + '</ul>' +
          '</div>' +
          '<div class="procon-box is-con">' +
            '<p class="side-kicker-always">' + esc(state.right.title) + '</p>' +
            '<ul class="ev-list">' + rightEv.risks.map(renderEvidenceItem).join('') + '</ul>' +
          '</div>' +
        '</div>' +
      '</section>';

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
        syncUrl();
        render();
      });
    });

    Array.prototype.slice.call(root.querySelectorAll('[data-reset-side]')).forEach(function (btn) {
      btn.addEventListener('click', function () {
        var key = btn.getAttribute('data-reset-side');
        state[key] = makeSide(state[key].sourceId);
        syncUrl();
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
        syncUrl();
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
        syncUrl();
        render();
      });
    });

    var shareBtn = document.getElementById('explore-share');
    if (shareBtn) {
      shareBtn.addEventListener('click', function () {
        var shareUrl = buildShareUrl();
        syncUrl();
        var flashLabel = function (label) {
          shareBtn.textContent = label;
          window.setTimeout(function () { shareBtn.textContent = 'Copy share link'; }, 2000);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(shareUrl).then(
            function () { flashLabel('Link copied!'); },
            function (err) {
              console.warn('clipboard write unavailable:', err && err.name);
              flashLabel('URL updated!');
            }
          );
        } else {
          flashLabel('URL updated!');
        }
      });
    }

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
