// Layer-by-Layer Visual HTML Comic Studio Editor for Econ99 (/studio/).
// - Silky 60fps in-place pointer drag-and-drop for characters, foregrounds, props, bubbles & tail pointers
// - Floating quick-action bar directly under the canvas (Flip, Front/Back, Scale, Delete)
// - Strict Official Comic lock: only accounts with econ99 ops standing can edit official strips;
//   everyone else gets a 1-click "Remix into my draft" fork
// - Syncs auth cleanly with the global MemberSpark header Account control
(function () {
  'use strict';

  const bootEl = document.getElementById('studio-bootstrap');
  const root = document.getElementById('comic-studio-root');
  if (!bootEl || !root || !window.Econ99ComicEngine) return;

  const engine = window.Econ99ComicEngine;
  const boot = JSON.parse(bootEl.textContent);
  const catalog = boot.catalog;
  const officialSamples = Array.isArray(boot.comics) ? boot.comics : [];
  const STORAGE_KEY = 'econ99_studio_drafts_v1';
  const reservedOfficialIds = new Set(officialSamples.map(c => c.id));

  function deepClone(obj) {
    return JSON.parse(JSON.stringify(obj));
  }

  function uid(prefix) {
    return prefix + '_' + Math.random().toString(36).slice(2, 8);
  }

  function slugify(s) {
    return String(s || 'untitled')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'untitled-comic';
  }

  function loadLocalDrafts() {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (err) {
      console.warn('Could not load local drafts:', err);
      return [];
    }
  }

  function saveLocalDrafts(list) {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
      return true;
    } catch (err) {
      console.error('Could not save local drafts:', err);
      return false;
    }
  }

  function blankFrame() {
    return {
      id: uid('f'),
      scene: 'repair-bench',
      camera: { zoom: 1.1, panX: 50, panY: 52, flipX: false },
      layers: [
        { id: uid('l'), kind: 'character', char: 'nora', pose: 'front', x: 34, y: 90, scale: 1.0, flipX: false, rotation: 0, shadow: true },
        { id: uid('l'), kind: 'character', char: 'zora', pose: 'tea-smirk', x: 68, y: 90, scale: 1.0, flipX: true, rotation: 0, shadow: true },
      ],
      bubbles: [
        { id: uid('b'), speaker: 'nora', style: 'speech', text: 'Wait until you see what I found from 2026.', x: 46, y: 15, w: 56, tailX: 35, tailY: 32, beat: 1 },
      ],
    };
  }

  function blankComic() {
    return {
      version: 1,
      id: 'draft-' + Date.now().toString(36),
      title: 'Untitled No Charge Strip',
      subtitle: 'Work in progress',
      author: 'Community Creator',
      status: 'draft',
      createdAt: new Date().toISOString().slice(0, 10),
      articleLink: '/explore/',
      articleNote: '',
      frames: [blankFrame()],
    };
  }

  function forkAsRemix(src) {
    const copy = deepClone(src);
    copy.parentId = src.id;
    copy.id = slugify(src.title) + '-remix-' + Date.now().toString(36).slice(-4);
    copy.title = `${src.title} (Remix)`;
    copy.status = 'draft';
    delete copy.publishedAt;
    return copy;
  }

  let drafts = loadLocalDrafts();
  let cloudDrafts = [];

  const params = new URLSearchParams(window.location.search);
  const remixId = params.get('remix');
  const draftId = params.get('draft');
  let activeComic = null;

  if (remixId) {
    const src = officialSamples.find(c => c.id === remixId) || drafts.find(c => c.id === remixId);
    if (src) activeComic = forkAsRemix(src);
  } else if (draftId) {
    const found = drafts.find(c => c.id === draftId);
    if (found) activeComic = deepClone(found);
  }
  if (!activeComic) {
    if (drafts.length) activeComic = deepClone(drafts[0]);
    else if (officialSamples.length) activeComic = deepClone(officialSamples[0]);
    else activeComic = blankComic();
  }

  const ui = {
    frameIdx: 0,
    tab: 'layers', // 'scene' | 'layers' | 'bubbles' | 'json'
    drawerMode: 'characters', // 'characters' | 'props'
    drawerChar: 'nora',
    drawerCat: 'all', // 'all' | 'talk' | 'react' | 'action'
    selectedKind: null, // 'layer' | 'bubble' | null
    selectedId: null,
    previewMode: false,
    previewFrameIdx: 0,
    statusMsg: '',
    authUser: null,
    remoteEnabled: false,
  };

  function isOfficialComic(comic) {
    if (!comic) return false;
    return comic.status === 'official' || reservedOfficialIds.has(comic.id);
  }

  function isReadOnly() {
    return isOfficialComic(activeComic) && !(ui.authUser && ui.authUser.isOfficialPublisher);
  }

  function currentFrame() {
    if (!activeComic.frames || !activeComic.frames.length) {
      activeComic.frames = [blankFrame()];
    }
    if (ui.frameIdx >= activeComic.frames.length) ui.frameIdx = activeComic.frames.length - 1;
    if (ui.frameIdx < 0) ui.frameIdx = 0;
    return activeComic.frames[ui.frameIdx];
  }

  function setStatus(msg) {
    ui.statusMsg = msg;
    const el = document.getElementById('studio-status-msg');
    if (el) el.textContent = msg;
  }

  function persistCurrentDraft() {
    if (isReadOnly()) {
      setStatus('Official strips are read-only — click "Remix into my draft" to save your own copy.');
      return false;
    }
    activeComic.updatedAt = new Date().toISOString();
    const idx = drafts.findIndex(d => d.id === activeComic.id);
    const copy = deepClone(activeComic);
    if (idx >= 0) drafts[idx] = copy;
    else drafts.unshift(copy);
    const ok = saveLocalDrafts(drafts);
    if (ok) setStatus(`Saved "${activeComic.title}" locally (${drafts.length} saved).`);
    else setStatus('Could not save to browser storage — copy JSON to keep a backup.');
    return ok;
  }

  async function applyAuthPayload(info) {
    if (!info || !info.apiReady) return;
    ui.remoteEnabled = true;
    ui.authUser = info.user || null;
    if (Array.isArray(info.reservedOfficialIds)) {
      for (const id of info.reservedOfficialIds) reservedOfficialIds.add(id);
    }
    if (ui.authUser) await loadCloudDrafts();
    render();
  }

  async function loadCloudDrafts() {
    if (!ui.remoteEnabled || !ui.authUser) return;
    try {
      const scope = ui.authUser.isOfficialPublisher ? 'all-drafts' : 'mine';
      const res = await fetch(`/api/studio/comics?scope=${scope}`, { headers: { accept: 'application/json' } });
      if (!res.ok) return;
      const data = await res.json();
      if (data && Array.isArray(data.comics)) {
        cloudDrafts = data.comics;
        if (draftId) {
          const found = cloudDrafts.find(c => c.id === draftId);
          if (found) activeComic = deepClone(found);
        }
      }
    } catch (err) {
      console.warn('Could not load cloud drafts:', err);
    }
  }

  async function saveRemoteDraft() {
    if (!ui.remoteEnabled || !ui.authUser) return false;
    if (isReadOnly()) {
      setStatus('Official strips are locked. Click "Remix into my draft" to create your own editable version.');
      return false;
    }
    setStatus('Saving to cloud studio…');
    try {
      const res = await fetch('/api/studio/comics', {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify(activeComic),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus(`Cloud save failed (${res.status}): ${data.reason || data.error || 'error'}`);
        return false;
      }
      if (data.comic) {
        activeComic = deepClone(data.comic);
        const idx = cloudDrafts.findIndex(c => c.id === activeComic.id);
        if (idx >= 0) cloudDrafts[idx] = deepClone(activeComic);
        else cloudDrafts.unshift(deepClone(activeComic));
      }
      setStatus(`Saved "${activeComic.title}" to cloud studio (${cloudDrafts.length} cloud drafts).`);
      render();
      return true;
    } catch (err) {
      setStatus(`Cloud save error: ${err.message || err}`);
      return false;
    }
  }

  async function publishComic(target) {
    if (!ui.remoteEnabled || !ui.authUser) return;
    const saved = await saveRemoteDraft();
    if (!saved) return;
    setStatus(`Updating status to "${target}"…`);
    try {
      const res = await fetch(`/api/studio/comics/${encodeURIComponent(activeComic.id)}/publish`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({ target }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setStatus(`Publish failed (${res.status}): ${data.reason || data.error || 'error'}`);
        return;
      }
      if (data.comic) {
        activeComic = deepClone(data.comic);
        const idx = cloudDrafts.findIndex(c => c.id === activeComic.id);
        if (idx >= 0) cloudDrafts[idx] = deepClone(activeComic);
      }
      if (target === 'official') setStatus(`Published "${activeComic.title}" live to /comics/!`);
      else if (target === 'submitted') setStatus(`Submitted "${activeComic.title}" for official review.`);
      else setStatus(`Moved "${activeComic.title}" to "${target}".`);
      render();
    } catch (err) {
      setStatus(`Publish error: ${err.message || err}`);
    }
  }

  // Re-render the stage cleanly when switching frames/scenes/poses, and attach smooth 60fps drag handlers
  function renderStageOnly() {
    const stageHost = document.getElementById('studio-stage-host');
    if (!stageHost) return;
    const frame = currentFrame();
    const locked = isReadOnly();
    engine.renderFrame(stageHost, frame, catalog, {
      maxBeat: 99,
      interactive: !locked,
      selectedKind: locked ? null : ui.selectedKind,
      selectedId: locked ? null : ui.selectedId,
      frameNumber: `${ui.frameIdx + 1}/${activeComic.frames.length}`,
    });
    if (!locked) attachCanvasDrag(stageHost);
  }

  // Smooth 60fps in-place pointer drag — NEVER destroys the DOM during pointermove!
  function attachCanvasDrag(stageHost) {
    const stage = stageHost.querySelector('.comic-stage');
    if (!stage) return;

    let drag = null;

    function pctFromEvent(e) {
      const rect = stage.getBoundingClientRect();
      const x = ((e.clientX - rect.left) / rect.width) * 100;
      const y = ((e.clientY - rect.top) / rect.height) * 100;
      return { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 };
    }

    function highlightInPlace(kind, id) {
      stage.querySelectorAll('.is-selected').forEach(n => n.classList.remove('is-selected'));
      const selector = kind === 'bubble'
        ? `.comic-bubble[data-bubble-id="${CSS.escape(id)}"]`
        : `.comic-layer[data-layer-id="${CSS.escape(id)}"]`;
      const target = stage.querySelector(selector);
      if (target) target.classList.add('is-selected');
    }

    stage.addEventListener('pointerdown', e => {
      if (isReadOnly()) return;
      const frame = currentFrame();

      const tailBtn = e.target.closest('[data-tail-for]');
      if (tailBtn) {
        const bid = tailBtn.getAttribute('data-tail-for');
        const b = (frame.bubbles || []).find(item => item.id === bid);
        if (!b) return;
        e.preventDefault();
        stage.setPointerCapture(e.pointerId);
        drag = { mode: 'tail', item: b, el: tailBtn, moved: false };
        return;
      }

      const bubbleEl = e.target.closest('[data-bubble-id]');
      if (bubbleEl) {
        const bid = bubbleEl.getAttribute('data-bubble-id');
        const b = (frame.bubbles || []).find(item => item.id === bid);
        if (!b) return;
        e.preventDefault();
        const pt = pctFromEvent(e);
        ui.selectedKind = 'bubble';
        ui.selectedId = bid;
        ui.tab = 'bubbles';
        highlightInPlace('bubble', bid);
        stage.setPointerCapture(e.pointerId);
        bubbleEl.classList.add('is-dragging');
        drag = { mode: 'bubble', item: b, el: bubbleEl, dx: b.x - pt.x, dy: b.y - pt.y, moved: false };
        return;
      }

      const layerEl = e.target.closest('[data-layer-id]');
      if (layerEl) {
        const lid = layerEl.getAttribute('data-layer-id');
        const l = (frame.layers || []).find(item => item.id === lid);
        if (!l) return;
        e.preventDefault();
        const pt = pctFromEvent(e);
        ui.selectedKind = 'layer';
        ui.selectedId = lid;
        ui.tab = 'layers';
        if (l.kind === 'character' && l.char) {
          ui.drawerMode = 'characters';
          ui.drawerChar = l.char;
        } else {
          ui.drawerMode = 'props';
        }
        highlightInPlace('layer', lid);
        stage.setPointerCapture(e.pointerId);
        layerEl.classList.add('is-dragging');
        drag = { mode: 'layer', item: l, el: layerEl, dx: l.x - pt.x, dy: l.y - pt.y, moved: false };
      }
    });

    stage.addEventListener('pointermove', e => {
      if (!drag) return;
      const frame = currentFrame();
      const pt = pctFromEvent(e);
      drag.moved = true;

      if (drag.mode === 'tail') {
        drag.item.tailX = engine.clamp(pt.x, 2, 98);
        drag.item.tailY = engine.clamp(pt.y, 2, 98);
        drag.el.style.left = `${drag.item.tailX}%`;
        drag.el.style.top = `${drag.item.tailY}%`;
        engine.syncBubblesSvg(stage, frame, catalog, 99);
      } else if (drag.mode === 'bubble') {
        drag.item.x = engine.clamp(Math.round((pt.x + drag.dx) * 10) / 10, 6, 94);
        drag.item.y = engine.clamp(Math.round((pt.y + drag.dy) * 10) / 10, 5, 92);
        drag.el.style.left = `${drag.item.x}%`;
        drag.el.style.top = `${drag.item.y}%`;
        engine.syncBubblesSvg(stage, frame, catalog, 99);
      } else if (drag.mode === 'layer') {
        drag.item.x = engine.clamp(Math.round((pt.x + drag.dx) * 10) / 10, -10, 110);
        drag.item.y = engine.clamp(Math.round((pt.y + drag.dy) * 10) / 10, 5, 118);
        drag.el.style.left = `${drag.item.x}%`;
        drag.el.style.top = `${drag.item.y}%`;
      }
    });

    const endDrag = () => {
      if (!drag) return;
      if (drag.el) drag.el.classList.remove('is-dragging');
      drag = null;
      // Sync inspector & quick bar cleanly once drag ends
      render();
    };
    stage.addEventListener('pointerup', endDrag);
    stage.addEventListener('pointercancel', endDrag);
  }

  function makeBtn(label, cls, onClick) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = cls || 'btn ghost';
    b.textContent = label;
    b.addEventListener('click', onClick);
    return b;
  }

  function makeRangeRow(label, min, max, step, value, unit, onInput) {
    const wrap = document.createElement('label');
    wrap.className = 'studio-field';
    const top = document.createElement('span');
    top.className = 'studio-field-head';
    const valSpan = document.createElement('strong');
    valSpan.textContent = `${value}${unit || ''}`;
    top.appendChild(document.createTextNode(label));
    top.appendChild(valSpan);
    const inp = document.createElement('input');
    inp.type = 'range';
    inp.min = String(min);
    inp.max = String(max);
    inp.step = String(step);
    inp.value = String(value);
    inp.disabled = isReadOnly();
    inp.addEventListener('input', () => {
      const n = Number(inp.value);
      valSpan.textContent = `${n}${unit || ''}`;
      onInput(n);
    });
    wrap.appendChild(top);
    wrap.appendChild(inp);
    return wrap;
  }

  // Quick-action bar directly below the stage for fast 1-click editing of the selected item
  function buildQuickBar(frame) {
    const bar = document.createElement('div');
    bar.className = 'studio-quickbar';
    if (isReadOnly()) return bar;

    if (ui.selectedKind === 'layer') {
      const layers = frame.layers || [];
      const idx = layers.findIndex(l => l.id === ui.selectedId);
      if (idx < 0) return bar;
      const sel = layers[idx];
      const name = document.createElement('span');
      name.className = 'studio-quick-label';
      name.textContent = engine.resolveLayerMedia(sel, catalog).label;
      bar.appendChild(name);

      bar.appendChild(makeBtn('Flip', 'btn ghost', () => { sel.flipX = !sel.flipX; render(); }));
      const fwd = makeBtn('Forward ↑', 'btn ghost', () => {
        if (idx < layers.length - 1) {
          [layers[idx], layers[idx + 1]] = [layers[idx + 1], layers[idx]];
          render();
        }
      });
      fwd.disabled = idx === layers.length - 1;
      bar.appendChild(fwd);

      const back = makeBtn('Back ↓', 'btn ghost', () => {
        if (idx > 0) {
          [layers[idx], layers[idx - 1]] = [layers[idx - 1], layers[idx]];
          render();
        }
      });
      back.disabled = idx === 0;
      bar.appendChild(back);

      bar.appendChild(makeBtn('− Size', 'btn ghost', () => {
        sel.scale = engine.clamp(Math.round(((sel.scale == null ? 1 : sel.scale) - 0.1) * 100) / 100, 0.3, 2.0);
        render();
      }));
      bar.appendChild(makeBtn('+ Size', 'btn ghost', () => {
        sel.scale = engine.clamp(Math.round(((sel.scale == null ? 1 : sel.scale) + 0.1) * 100) / 100, 0.3, 2.0);
        render();
      }));
      bar.appendChild(makeBtn('Delete', 'btn ghost', () => {
        layers.splice(idx, 1);
        ui.selectedKind = null;
        ui.selectedId = null;
        render();
      }));
      return bar;
    }

    if (ui.selectedKind === 'bubble') {
      const bubbles = frame.bubbles || [];
      const idx = bubbles.findIndex(b => b.id === ui.selectedId);
      if (idx < 0) return bar;
      const sel = bubbles[idx];
      const name = document.createElement('span');
      name.className = 'studio-quick-label';
      name.textContent = 'Selected Bubble (drag bubble or orange tail dot)';
      bar.appendChild(name);
      bar.appendChild(makeBtn('− Narrower', 'btn ghost', () => {
        sel.w = engine.clamp((sel.w == null ? 46 : sel.w) - 6, 24, 84);
        render();
      }));
      bar.appendChild(makeBtn('+ Wider', 'btn ghost', () => {
        sel.w = engine.clamp((sel.w == null ? 46 : sel.w) + 6, 24, 84);
        render();
      }));
      bar.appendChild(makeBtn('Delete', 'btn ghost', () => {
        bubbles.splice(idx, 1);
        ui.selectedKind = null;
        ui.selectedId = null;
        render();
      }));
      return bar;
    }

    const tip = document.createElement('span');
    tip.className = 'studio-quick-label';
    tip.textContent = 'Click & drag any character, prop, or speech bubble on the frame to move it.';
    bar.appendChild(tip);
    return bar;
  }

  function buildSceneTab(frame) {
    const box = document.createElement('div');
    box.className = 'studio-pane-body';
    const locked = isReadOnly();

    const h = document.createElement('h3');
    h.textContent = '1. Pick a locked room set';
    box.appendChild(h);

    const grid = document.createElement('div');
    grid.className = 'studio-thumb-grid';
    for (const s of catalog.scenes) {
      const card = document.createElement('button');
      card.type = 'button';
      card.disabled = locked;
      card.className = 'studio-scene-card' + (frame.scene === s.id ? ' is-active' : '');
      const img = document.createElement('img');
      img.src = s.url;
      img.alt = s.name;
      const cap = document.createElement('span');
      cap.textContent = s.name;
      card.appendChild(img);
      card.appendChild(cap);
      card.addEventListener('click', () => {
        frame.scene = s.id;
        frame.camera = Object.assign({}, s.defaultCamera || { zoom: 1, panX: 50, panY: 50, flipX: false });
        render();
      });
      grid.appendChild(card);
    }
    box.appendChild(grid);

    const camH = document.createElement('h3');
    camH.textContent = '2. Camera zoom, pan & orientation';
    box.appendChild(camH);

    const cam = engine.getCamera(frame, engine.findScene(catalog, frame.scene));
    frame.camera = cam;

    box.appendChild(makeRangeRow('Zoom', 1.0, 2.4, 0.05, cam.zoom, '×', v => {
      frame.camera.zoom = v;
      renderStageOnly();
    }));
    box.appendChild(makeRangeRow('Pan Left / Right', 0, 100, 1, cam.panX, '%', v => {
      frame.camera.panX = v;
      renderStageOnly();
    }));
    box.appendChild(makeRangeRow('Pan Up / Down', 0, 100, 1, cam.panY, '%', v => {
      frame.camera.panY = v;
      renderStageOnly();
    }));

    const camBtns = document.createElement('div');
    camBtns.className = 'studio-btn-row';
    const flipBtn = makeBtn(cam.flipX ? 'Background Flipped: On' : 'Flip Background', 'btn ghost', () => {
      frame.camera.flipX = !frame.camera.flipX;
      render();
    });
    flipBtn.disabled = locked;
    const resetBtn = makeBtn('Reset Camera', 'btn ghost', () => {
      const sc = engine.findScene(catalog, frame.scene);
      frame.camera = Object.assign({}, (sc && sc.defaultCamera) || { zoom: 1, panX: 50, panY: 50, flipX: false });
      render();
    });
    resetBtn.disabled = locked;
    camBtns.appendChild(flipBtn);
    camBtns.appendChild(resetBtn);
    box.appendChild(camBtns);
    return box;
  }

  function buildLayersTab(frame) {
    const box = document.createElement('div');
    box.className = 'studio-pane-body';
    const locked = isReadOnly();
    const layers = frame.layers || [];
    const sel = ui.selectedKind === 'layer' ? layers.find(l => l.id === ui.selectedId) : null;

    // 1. Visual Asset Drawer Mode Switch (Characters | Props & Furniture)
    const modeBar = document.createElement('div');
    modeBar.className = 'studio-drawer-switch';
    modeBar.appendChild(makeBtn('Characters & Poses', 'studio-tab-btn' + (ui.drawerMode === 'characters' ? ' is-active' : ''), () => {
      ui.drawerMode = 'characters';
      render();
    }));
    modeBar.appendChild(makeBtn('Props & Furniture', 'studio-tab-btn' + (ui.drawerMode === 'props' ? ' is-active' : ''), () => {
      ui.drawerMode = 'props';
      render();
    }));
    box.appendChild(modeBar);

    if (ui.drawerMode === 'characters') {
      // 4 Character Avatar Tabs
      const charTabs = document.createElement('div');
      charTabs.className = 'studio-char-tabs';
      for (const c of catalog.characters) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'studio-char-tab' + (ui.drawerChar === c.id ? ' is-active' : '');
        const av = document.createElement('span');
        av.className = 'studio-char-avatar';
        const img = document.createElement('img');
        img.src = (c.poses[0] && c.poses[0].url) || '';
        img.alt = '';
        av.appendChild(img);
        const lbl = document.createElement('span');
        lbl.textContent = c.name;
        btn.appendChild(av);
        btn.appendChild(lbl);
        btn.addEventListener('click', () => {
          ui.drawerChar = c.id;
          render();
        });
        charTabs.appendChild(btn);
      }
      box.appendChild(charTabs);

      const activeChar = engine.findCharacter(catalog, ui.drawerChar) || catalog.characters[0];

      // Category Filter Chips (All | Talk | React | Action)
      const cats = [
        ['all', 'All'],
        ['talk', 'Talk'],
        ['react', 'React'],
        ['action', 'Hold & Action'],
      ];
      const catRow = document.createElement('div');
      catRow.className = 'studio-cat-chips';
      for (const [cid, label] of cats) {
        const cb = makeBtn(label, 'studio-cat-chip' + (ui.drawerCat === cid ? ' is-active' : ''), () => {
          ui.drawerCat = cid;
          render();
        });
        catRow.appendChild(cb);
      }
      box.appendChild(catRow);

      // Context hint: swap selected character's pose OR add new character
      const isSwapping = Boolean(sel && sel.kind === 'character' && sel.char === activeChar.id);
      const hintRow = document.createElement('div');
      hintRow.className = 'studio-drawer-hint';
      const hintText = document.createElement('span');
      hintText.textContent = isSwapping
        ? `Tap any pose to update ${activeChar.name} on the frame:`
        : `Tap any pose to add ${activeChar.name} to the frame:`;
      hintRow.appendChild(hintText);
      if (isSwapping) {
        const addNew = makeBtn(`+ Add another ${activeChar.name}`, 'btn ghost', () => {
          const layer = {
            id: uid('l'),
            kind: 'character',
            char: activeChar.id,
            pose: activeChar.poses[0].id,
            x: 50,
            y: 90,
            scale: 1.0,
            flipX: false,
            rotation: 0,
            shadow: true,
          };
          frame.layers.push(layer);
          ui.selectedKind = 'layer';
          ui.selectedId = layer.id;
          render();
        });
        addNew.disabled = locked;
        hintRow.appendChild(addNew);
      }
      box.appendChild(hintRow);

      // 3-Column Visual Pose Thumbnail Grid
      const poses = activeChar.poses.filter(p => ui.drawerCat === 'all' || (p.category || 'talk') === ui.drawerCat);
      const grid = document.createElement('div');
      grid.className = 'studio-sprite-grid';
      for (const p of poses) {
        const card = document.createElement('button');
        card.type = 'button';
        card.disabled = locked;
        const isCurPose = isSwapping && sel.pose === p.id;
        card.className = 'studio-sprite-card' + (isCurPose ? ' is-active' : '');
        const thumb = document.createElement('span');
        thumb.className = 'studio-sprite-thumb';
        const img = document.createElement('img');
        img.src = p.url;
        img.alt = `${activeChar.name} — ${p.label}`;
        img.loading = 'lazy';
        thumb.appendChild(img);
        const cap = document.createElement('span');
        cap.textContent = p.label;
        card.appendChild(thumb);
        card.appendChild(cap);
        card.addEventListener('click', () => {
          if (isSwapping) {
            sel.pose = p.id;
            render();
          } else {
            const layer = {
              id: uid('l'),
              kind: 'character',
              char: activeChar.id,
              pose: p.id,
              x: 50,
              y: 90,
              scale: 1.0,
              flipX: false,
              rotation: 0,
              shadow: true,
            };
            frame.layers.push(layer);
            ui.selectedKind = 'layer';
            ui.selectedId = layer.id;
            render();
          }
        });
        grid.appendChild(card);
      }
      box.appendChild(grid);
    } else {
      // Props & Movable Foreground Furniture Visual Thumbnail Grid
      const fgH = document.createElement('h3');
      fgH.textContent = 'Movable Foreground Furniture';
      box.appendChild(fgH);
      const fgGrid = document.createElement('div');
      fgGrid.className = 'studio-sprite-grid';
      for (const f of catalog.foregrounds) {
        const card = document.createElement('button');
        card.type = 'button';
        card.disabled = locked;
        card.className = 'studio-sprite-card';
        const thumb = document.createElement('span');
        thumb.className = 'studio-sprite-thumb';
        const img = document.createElement('img');
        img.src = f.url;
        img.alt = f.name;
        img.loading = 'lazy';
        thumb.appendChild(img);
        const cap = document.createElement('span');
        cap.textContent = f.name;
        card.appendChild(thumb);
        card.appendChild(cap);
        card.addEventListener('click', () => {
          const layer = {
            id: uid('l'),
            kind: 'foreground',
            asset: f.id,
            x: f.defaultX || 50,
            y: f.defaultY || 92,
            scale: f.defaultScale || 0.85,
            flipX: false,
            rotation: 0,
            shadow: false,
          };
          frame.layers.push(layer);
          ui.selectedKind = 'layer';
          ui.selectedId = layer.id;
          render();
        });
        fgGrid.appendChild(card);
      }
      box.appendChild(fgGrid);

      const prH = document.createElement('h3');
      prH.textContent = 'Props & Floating Hands';
      box.appendChild(prH);
      const prGrid = document.createElement('div');
      prGrid.className = 'studio-sprite-grid';
      for (const p of catalog.props) {
        const card = document.createElement('button');
        card.type = 'button';
        card.disabled = locked;
        card.className = 'studio-sprite-card';
        const thumb = document.createElement('span');
        thumb.className = 'studio-sprite-thumb';
        const img = document.createElement('img');
        img.src = p.url;
        img.alt = p.name;
        img.loading = 'lazy';
        thumb.appendChild(img);
        const cap = document.createElement('span');
        cap.textContent = p.name;
        card.appendChild(thumb);
        card.appendChild(cap);
        card.addEventListener('click', () => {
          const layer = {
            id: uid('l'),
            kind: 'prop',
            asset: p.id,
            x: 50,
            y: 62,
            scale: 1.0,
            flipX: false,
            rotation: 0,
            shadow: false,
          };
          frame.layers.push(layer);
          ui.selectedKind = 'layer';
          ui.selectedId = layer.id;
          render();
        });
        prGrid.appendChild(card);
      }
      box.appendChild(prGrid);
    }

    // 2. Selected Layer Fine Controls (Scale, Rotate, Flip, Shadow)
    if (sel) {
      const insp = document.createElement('div');
      insp.className = 'studio-inspector-box';
      const ih = document.createElement('h4');
      ih.textContent = `Adjust: ${engine.resolveLayerMedia(sel, catalog).label}`;
      insp.appendChild(ih);

      insp.appendChild(makeRangeRow('Scale', 0.3, 2.0, 0.05, sel.scale == null ? 1 : sel.scale, '×', v => {
        sel.scale = v;
        renderStageOnly();
      }));
      insp.appendChild(makeRangeRow('Rotate', -45, 45, 1, sel.rotation || 0, '°', v => {
        sel.rotation = v;
        renderStageOnly();
      }));

      const toggles = document.createElement('div');
      toggles.className = 'studio-btn-row';
      const fl = makeBtn(sel.flipX ? 'Facing: Flipped' : 'Flip Horizontal', 'btn ghost', () => {
        sel.flipX = !sel.flipX;
        render();
      });
      fl.disabled = locked;
      const sh = makeBtn(sel.shadow ? 'Floor Shadow: On' : 'Floor Shadow: Off', 'btn ghost', () => {
        sel.shadow = !sel.shadow;
        render();
      });
      sh.disabled = locked;
      toggles.appendChild(fl);
      toggles.appendChild(sh);
      insp.appendChild(toggles);
      box.appendChild(insp);
    }

    // 3. Layer Stack (with mini sprite thumbnails)
    const stH = document.createElement('h3');
    stH.textContent = 'Layer Stack (top renders in front)';
    box.appendChild(stH);

    const stack = document.createElement('div');
    stack.className = 'studio-layer-list';
    if (!layers.length) {
      const p = document.createElement('p');
      p.textContent = 'No layers in this frame yet.';
      stack.appendChild(p);
    }
    for (let i = layers.length - 1; i >= 0; i--) {
      const l = layers[i];
      const media = engine.resolveLayerMedia(l, catalog);
      const row = document.createElement('div');
      row.className = 'studio-layer-row' + (ui.selectedKind === 'layer' && ui.selectedId === l.id ? ' is-active' : '');

      if (media.url) {
        const th = document.createElement('span');
        th.className = 'studio-layer-thumb';
        const img = document.createElement('img');
        img.src = media.url;
        img.alt = '';
        th.appendChild(img);
        row.appendChild(th);
      }

      const pick = makeBtn(media.label, 'studio-layer-pick', () => {
        ui.selectedKind = 'layer';
        ui.selectedId = l.id;
        if (l.kind === 'character' && l.char) {
          ui.drawerMode = 'characters';
          ui.drawerChar = l.char;
        }
        render();
      });
      row.appendChild(pick);

      const moveUp = makeBtn('↑', 'studio-mini-btn', () => {
        if (i < layers.length - 1) {
          [layers[i], layers[i + 1]] = [layers[i + 1], layers[i]];
          render();
        }
      });
      moveUp.title = 'Bring forward';
      moveUp.disabled = locked || i === layers.length - 1;

      const moveDown = makeBtn('↓', 'studio-mini-btn', () => {
        if (i > 0) {
          [layers[i], layers[i - 1]] = [layers[i - 1], layers[i]];
          render();
        }
      });
      moveDown.title = 'Send backward';
      moveDown.disabled = locked || i === 0;

      const del = makeBtn('×', 'studio-mini-btn', () => {
        layers.splice(i, 1);
        if (ui.selectedId === l.id) { ui.selectedKind = null; ui.selectedId = null; }
        render();
      });
      del.title = 'Remove layer';
      del.disabled = locked;

      row.appendChild(moveUp);
      row.appendChild(moveDown);
      row.appendChild(del);
      stack.appendChild(row);
    }
    box.appendChild(stack);

    return box;
  }

  function buildBubblesTab(frame) {
    const box = document.createElement('div');
    box.className = 'studio-pane-body';
    const locked = isReadOnly();

    const addRow = document.createElement('div');
    addRow.className = 'studio-btn-row';
    const addSp = makeBtn('+ Speech Bubble', 'btn primary', () => {
      const b = { id: uid('b'), speaker: 'nora', style: 'speech', text: 'New dialogue line.', x: 50, y: 18, w: 48, tailX: 42, tailY: 36, beat: (frame.bubbles.length || 0) + 1 };
      frame.bubbles.push(b);
      ui.selectedKind = 'bubble';
      ui.selectedId = b.id;
      render();
    });
    addSp.disabled = locked;
    const addCap = makeBtn('+ Caption Box', 'btn ghost', () => {
      const b = { id: uid('b'), speaker: 'narrator', style: 'caption', text: 'Meanwhile, back in 2026...', x: 50, y: 10, w: 56, beat: 1 };
      frame.bubbles.push(b);
      ui.selectedKind = 'bubble';
      ui.selectedId = b.id;
      render();
    });
    addCap.disabled = locked;
    addRow.appendChild(addSp);
    addRow.appendChild(addCap);
    box.appendChild(addRow);

    const list = document.createElement('div');
    list.className = 'studio-layer-list';
    (frame.bubbles || []).forEach((b, idx) => {
      const row = document.createElement('div');
      row.className = 'studio-layer-row' + (ui.selectedKind === 'bubble' && ui.selectedId === b.id ? ' is-active' : '');
      const pick = makeBtn(`B${b.beat || 1}: ${b.text.slice(0, 28)}`, 'studio-layer-pick', () => {
        ui.selectedKind = 'bubble';
        ui.selectedId = b.id;
        render();
      });
      const del = makeBtn('×', 'studio-mini-btn', () => {
        frame.bubbles.splice(idx, 1);
        if (ui.selectedId === b.id) { ui.selectedKind = null; ui.selectedId = null; }
        render();
      });
      del.disabled = locked;
      row.appendChild(pick);
      row.appendChild(del);
      list.appendChild(row);
    });
    box.appendChild(list);

    const sel = ui.selectedKind === 'bubble' ? (frame.bubbles || []).find(b => b.id === ui.selectedId) : null;
    if (sel) {
      const insp = document.createElement('div');
      insp.className = 'studio-inspector-box';
      const ih = document.createElement('h4');
      ih.textContent = 'Edit Speech Bubble';
      insp.appendChild(ih);

      const taLabel = document.createElement('label');
      taLabel.className = 'studio-field';
      taLabel.textContent = 'Bubble text';
      const ta = document.createElement('textarea');
      ta.rows = 2;
      ta.className = 'studio-input';
      ta.disabled = locked;
      ta.value = sel.text || '';
      ta.addEventListener('input', () => {
        sel.text = ta.value;
        const stage = document.querySelector('#studio-stage-host .comic-stage');
        const txt = stage && stage.querySelector(`.comic-bubble[data-bubble-id="${CSS.escape(sel.id)}"] .comic-bubble-text`);
        if (txt) {
          txt.textContent = sel.text;
          engine.syncBubblesSvg(stage, frame, catalog, 99);
        } else {
          renderStageOnly();
        }
      });
      taLabel.appendChild(ta);
      insp.appendChild(taLabel);

      const selRow = document.createElement('div');
      selRow.className = 'studio-two-col';

      const spLab = document.createElement('label');
      spLab.className = 'studio-field';
      spLab.textContent = 'Speaker';
      const spSel = document.createElement('select');
      spSel.className = 'studio-input';
      spSel.disabled = locked;
      for (const opt of [['nora', 'Nora'], ['zora', 'Zora'], ['bram', 'Bram'], ['biscuit', 'Biscuit'], ['narrator', 'Narrator']]) {
        const o = document.createElement('option');
        o.value = opt[0];
        o.textContent = opt[1];
        if (sel.speaker === opt[0]) o.selected = true;
        spSel.appendChild(o);
      }
      spSel.addEventListener('change', () => { sel.speaker = spSel.value; renderStageOnly(); });
      spLab.appendChild(spSel);

      const stLab = document.createElement('label');
      stLab.className = 'studio-field';
      stLab.textContent = 'Style';
      const stSel = document.createElement('select');
      stSel.className = 'studio-input';
      stSel.disabled = locked;
      for (const opt of [['speech', 'Speech'], ['thought', 'Thought'], ['caption', 'Caption'], ['whisper', 'Whisper']]) {
        const o = document.createElement('option');
        o.value = opt[0];
        o.textContent = opt[1];
        if ((sel.style || 'speech') === opt[0]) o.selected = true;
        stSel.appendChild(o);
      }
      stSel.addEventListener('change', () => {
        sel.style = stSel.value;
        if (sel.style !== 'caption' && (sel.tailX == null || sel.tailY == null)) {
          sel.tailX = sel.x;
          sel.tailY = Math.min(90, sel.y + 18);
        }
        render();
      });
      stLab.appendChild(stSel);

      selRow.appendChild(spLab);
      selRow.appendChild(stLab);
      insp.appendChild(selRow);

      insp.appendChild(makeRangeRow('Bubble Width', 24, 84, 2, sel.w == null ? 46 : sel.w, '%', v => {
        sel.w = v;
        renderStageOnly();
      }));
      insp.appendChild(makeRangeRow('Reveal Beat (for Frame Player)', 1, 4, 1, sel.beat == null ? 1 : sel.beat, '', v => {
        sel.beat = v;
      }));

      box.appendChild(insp);
    }

    return box;
  }

  function buildJsonTab() {
    const box = document.createElement('div');
    box.className = 'studio-pane-body';
    const locked = isReadOnly();

    const p = document.createElement('p');
    p.innerHTML = 'Copy this JSON to collaborate with an AI agent, or paste an AI-generated comic JSON here. Agents with a MemberSpark key can read <a href="/api/studio/directions">/api/studio/directions</a> and <a href="/api/studio/catalog">/api/studio/catalog</a>.';
    box.appendChild(p);

    const ta = document.createElement('textarea');
    ta.rows = 14;
    ta.className = 'studio-input studio-mono';
    ta.readOnly = locked;
    ta.value = JSON.stringify(activeComic, null, 2);
    box.appendChild(ta);

    const btns = document.createElement('div');
    btns.className = 'studio-btn-row';
    const applyBtn = makeBtn('Apply JSON to Canvas', 'btn primary', () => {
      try {
        const parsed = JSON.parse(ta.value);
        if (!parsed || !Array.isArray(parsed.frames) || !parsed.frames.length) {
          setStatus('JSON must contain a non-empty "frames" array.');
          return;
        }
        activeComic = parsed;
        ui.frameIdx = 0;
        ui.selectedKind = null;
        ui.selectedId = null;
        setStatus('Loaded comic JSON onto the canvas.');
        render();
      } catch (err) {
        setStatus(`Invalid JSON: ${err.message}`);
      }
    });
    applyBtn.disabled = locked;
    btns.appendChild(applyBtn);

    btns.appendChild(makeBtn('Copy JSON', 'btn ghost', async () => {
      try {
        await navigator.clipboard.writeText(JSON.stringify(activeComic, null, 2));
        setStatus('Copied comic JSON to clipboard.');
      } catch (err) {
        setStatus(`Clipboard blocked — select and copy from the box above (${err.message}).`);
      }
    }));
    btns.appendChild(makeBtn('Download .json', 'btn ghost', () => {
      const blob = new Blob([JSON.stringify(activeComic, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${slugify(activeComic.title)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
    }));
    box.appendChild(btns);
    return box;
  }

  function render() {
    const frame = currentFrame();
    const locked = isReadOnly();
    root.innerHTML = '';

    // 1. Official Comic Read-Only Lock Banner (for non-official accounts viewing official strips)
    if (locked) {
      const banner = document.createElement('div');
      banner.className = 'studio-lock-banner';
      const txt = document.createElement('p');
      txt.innerHTML = '<strong>Official No Charge strip (read-only).</strong> Only official publishers can edit published strips directly — remix it to make your own editable draft.';
      const remixBtn = makeBtn('Remix into my draft', 'btn primary', () => {
        activeComic = forkAsRemix(activeComic);
        ui.frameIdx = 0;
        ui.selectedKind = null;
        ui.selectedId = null;
        setStatus(`Created your editable remix "${activeComic.title}".`);
        render();
      });
      banner.appendChild(txt);
      banner.appendChild(remixBtn);
      root.appendChild(banner);
    }

    // 2. Top Toolbar: Draft Picker + Actions (auth lives cleanly in the global MemberSpark header!)
    const topBar = document.createElement('div');
    topBar.className = 'studio-topbar';

    const leftGrp = document.createElement('div');
    leftGrp.className = 'studio-btn-row';

    const sel = document.createElement('select');
    sel.className = 'studio-input studio-draft-select';
    sel.setAttribute('aria-label', 'Switch draft or official comic');

    if (cloudDrafts.length) {
      const optGroupCloud = document.createElement('optgroup');
      optGroupCloud.label = `Cloud Studio (${cloudDrafts.length})`;
      for (const c of cloudDrafts) {
        const o = document.createElement('option');
        o.value = 'cloud:' + c.id;
        o.textContent = `[${c.status || 'draft'}] ${c.title || c.id}`;
        if (c.id === activeComic.id) o.selected = true;
        optGroupCloud.appendChild(o);
      }
      sel.appendChild(optGroupCloud);
    }

    if (drafts.length) {
      const optGroupDrafts = document.createElement('optgroup');
      optGroupDrafts.label = `Browser Drafts (${drafts.length})`;
      for (const d of drafts) {
        const o = document.createElement('option');
        o.value = 'draft:' + d.id;
        o.textContent = d.title || d.id;
        if (d.id === activeComic.id) o.selected = true;
        optGroupDrafts.appendChild(o);
      }
      sel.appendChild(optGroupDrafts);
    }

    const knownIds = new Set([
      ...cloudDrafts.map(c => c.id),
      ...drafts.map(d => d.id),
      ...officialSamples.map(s => s.id),
    ]);
    if (!knownIds.has(activeComic.id)) {
      const o = document.createElement('option');
      o.value = 'current:' + activeComic.id;
      o.textContent = `${activeComic.title || 'Untitled'} (Unsaved)`;
      o.selected = true;
      sel.appendChild(o);
    }

    const optGroupSamples = document.createElement('optgroup');
    optGroupSamples.label = 'Official No Charge Strips';
    for (const s of officialSamples) {
      const o = document.createElement('option');
      o.value = 'sample:' + s.id;
      o.textContent = `${s.title} (Official)`;
      if (s.id === activeComic.id) o.selected = true;
      optGroupSamples.appendChild(o);
    }
    sel.appendChild(optGroupSamples);

    sel.addEventListener('change', () => {
      const val = sel.value;
      if (val.startsWith('cloud:')) {
        const found = cloudDrafts.find(c => c.id === val.slice(6));
        if (found) activeComic = deepClone(found);
      } else if (val.startsWith('draft:')) {
        const found = drafts.find(d => d.id === val.slice(6));
        if (found) activeComic = deepClone(found);
      } else if (val.startsWith('sample:')) {
        const found = officialSamples.find(s => s.id === val.slice(7));
        if (found) activeComic = deepClone(found);
      }
      ui.frameIdx = 0;
      ui.selectedKind = null;
      ui.selectedId = null;
      render();
    });
    leftGrp.appendChild(sel);

    leftGrp.appendChild(makeBtn('+ New Strip', 'btn ghost', () => {
      activeComic = blankComic();
      ui.frameIdx = 0;
      ui.selectedKind = null;
      ui.selectedId = null;
      setStatus('Started a new blank comic strip.');
      render();
    }));

    topBar.appendChild(leftGrp);

    const rightGrp = document.createElement('div');
    rightGrp.className = 'studio-btn-row';

    rightGrp.appendChild(makeBtn(ui.previewMode ? 'Back to Editor' : 'Preview Player', 'btn ghost', () => {
      ui.previewMode = !ui.previewMode;
      ui.previewFrameIdx = 0;
      render();
    }));

    if (!locked) {
      rightGrp.appendChild(makeBtn('Save Draft', 'btn primary', () => {
        persistCurrentDraft();
        if (ui.remoteEnabled && ui.authUser) saveRemoteDraft();
        else render();
      }));
    }

    const pngBtn = makeBtn('Download PNG', 'btn ghost', async () => {
      pngBtn.disabled = true;
      pngBtn.textContent = 'Rendering…';
      try {
        const blob = await engine.exportStripPng(activeComic, catalog, { layout: 'row' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${slugify(activeComic.title)}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        setStatus('Downloaded PNG strip.');
      } catch (err) {
        setStatus(`PNG export failed: ${err.message}`);
      } finally {
        pngBtn.disabled = false;
        pngBtn.textContent = 'Download PNG';
      }
    });
    rightGrp.appendChild(pngBtn);

    if (ui.remoteEnabled && ui.authUser && !locked) {
      if (ui.authUser.isOfficialPublisher) {
        const pill = document.createElement('span');
        pill.className = 'studio-official-pill';
        pill.textContent = 'Official Publisher';
        rightGrp.appendChild(pill);
        if (activeComic.status !== 'official') {
          rightGrp.appendChild(makeBtn('Publish to Official', 'btn primary', () => publishComic('official')));
        } else {
          rightGrp.appendChild(makeBtn('Unpublish to Draft', 'btn ghost', () => publishComic('draft')));
        }
      } else {
        rightGrp.appendChild(makeBtn('Submit for Official', 'btn ghost', () => publishComic('submitted')));
      }
    }

    topBar.appendChild(rightGrp);
    root.appendChild(topBar);

    const statusLine = document.createElement('p');
    statusLine.id = 'studio-status-msg';
    statusLine.className = 'studio-status';
    statusLine.textContent = ui.statusMsg || (locked
      ? 'Viewing an official strip in read-only mode.'
      : 'Click and drag characters, props, bubbles, or the orange tail pointer directly on the frame.');
    root.appendChild(statusLine);

    if (ui.previewMode) {
      const deck = document.createElement('div');
      deck.className = 'comic-player-deck';
      const f = activeComic.frames[ui.previewFrameIdx] || activeComic.frames[0];
      const vp = document.createElement('div');
      vp.className = 'comic-player-viewport';
      engine.renderFrame(vp, f, catalog, {
        maxBeat: 99,
        frameNumber: `${ui.previewFrameIdx + 1}/${activeComic.frames.length}`,
      });
      deck.appendChild(vp);

      const nav = document.createElement('div');
      nav.className = 'comic-player-nav';
      const prev = makeBtn('← Previous', 'btn ghost', () => {
        if (ui.previewFrameIdx > 0) { ui.previewFrameIdx--; render(); }
      });
      prev.disabled = ui.previewFrameIdx === 0;
      const next = makeBtn('Next Frame →', 'btn primary', () => {
        if (ui.previewFrameIdx < activeComic.frames.length - 1) { ui.previewFrameIdx++; render(); }
        else { ui.previewFrameIdx = 0; render(); }
      });
      nav.appendChild(prev);
      nav.appendChild(next);
      deck.appendChild(nav);
      root.appendChild(deck);
      return;
    }

    // 3. Comic Metadata Row
    const meta = document.createElement('div');
    meta.className = 'studio-meta-row';
    const tInput = document.createElement('input');
    tInput.type = 'text';
    tInput.className = 'studio-input';
    tInput.placeholder = 'Comic title';
    tInput.setAttribute('aria-label', 'Comic title');
    tInput.readOnly = locked;
    tInput.value = activeComic.title || '';
    tInput.addEventListener('input', () => { activeComic.title = tInput.value; });

    const sInput = document.createElement('input');
    sInput.type = 'text';
    sInput.className = 'studio-input';
    sInput.placeholder = 'Short subtitle or premise';
    sInput.setAttribute('aria-label', 'Comic subtitle');
    sInput.readOnly = locked;
    sInput.value = activeComic.subtitle || '';
    sInput.addEventListener('input', () => { activeComic.subtitle = sInput.value; });

    meta.appendChild(tInput);
    meta.appendChild(sInput);
    root.appendChild(meta);

    // 4. Frame Switcher Strip
    const frameBar = document.createElement('div');
    frameBar.className = 'studio-frame-bar';
    activeComic.frames.forEach((f, idx) => {
      const btn = makeBtn(`Frame ${idx + 1}`, 'comic-picker-pill' + (idx === ui.frameIdx ? ' is-active' : ''), () => {
        ui.frameIdx = idx;
        ui.selectedKind = null;
        ui.selectedId = null;
        render();
      });
      frameBar.appendChild(btn);
    });
    if (!locked) {
      frameBar.appendChild(makeBtn('+ Frame', 'btn ghost', () => {
        activeComic.frames.push(blankFrame());
        ui.frameIdx = activeComic.frames.length - 1;
        ui.selectedKind = null;
        ui.selectedId = null;
        render();
      }));
      frameBar.appendChild(makeBtn('Duplicate Frame', 'btn ghost', () => {
        const clone = deepClone(frame);
        clone.id = uid('f');
        activeComic.frames.splice(ui.frameIdx + 1, 0, clone);
        ui.frameIdx += 1;
        render();
      }));
      if (activeComic.frames.length > 1) {
        frameBar.appendChild(makeBtn('Delete Frame', 'btn ghost', () => {
          activeComic.frames.splice(ui.frameIdx, 1);
          ui.frameIdx = Math.max(0, ui.frameIdx - 1);
          ui.selectedKind = null;
          ui.selectedId = null;
          render();
        }));
      }
    }
    root.appendChild(frameBar);

    // 5. Main Split Workspace
    const work = document.createElement('div');
    work.className = 'studio-workspace';

    const stageCol = document.createElement('div');
    stageCol.className = 'studio-stage-col';
    const stageHost = document.createElement('div');
    stageHost.id = 'studio-stage-host';
    stageCol.appendChild(stageHost);
    stageCol.appendChild(buildQuickBar(frame));
    work.appendChild(stageCol);

    const panel = document.createElement('div');
    panel.className = 'studio-inspector-col';

    const tabs = document.createElement('div');
    tabs.className = 'studio-tabs';
    for (const [tid, label] of [['scene', 'Scene & Camera'], ['layers', 'Layers'], ['bubbles', 'Bubbles'], ['json', 'JSON / AI']]) {
      tabs.appendChild(makeBtn(label, 'studio-tab-btn' + (ui.tab === tid ? ' is-active' : ''), () => {
        ui.tab = tid;
        render();
      }));
    }
    panel.appendChild(tabs);

    if (ui.tab === 'scene') panel.appendChild(buildSceneTab(frame));
    else if (ui.tab === 'layers') panel.appendChild(buildLayersTab(frame));
    else if (ui.tab === 'bubbles') panel.appendChild(buildBubblesTab(frame));
    else panel.appendChild(buildJsonTab());

    work.appendChild(panel);
    root.appendChild(work);

    renderStageOnly();
  }

  window.addEventListener('econ99:auth', e => applyAuthPayload(e.detail));
  render();
  if (window.__econ99Me) applyAuthPayload(window.__econ99Me);
})();
