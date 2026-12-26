// Layer-by-Layer Visual HTML Comic Studio Workstation for Econ99 (/studio/).
// - Zero-scroll desktop split workstation: compact command bar, glued frame switcher,
//   single-row quickbar, and fixed-height scrollable inspector with pinned tabs
// - Silky 60fps in-place pointer drag-and-drop with alpha-aware click-through so
//   transparent PNG margins (like above the Repair Bench) never block layers behind
// - Smart non-overlapping spawns for characters, props, and speech bubbles
// - Strict Official Comic lock: only econ99 ops publishers can edit official strips;
//   everyone else gets a 1-click "Remix into my draft" fork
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

  // Tiny reusable 1x1 offscreen canvas for pixel-accurate alpha hit testing on drag
  const hitCanvas = document.createElement('canvas');
  hitCanvas.width = 1;
  hitCanvas.height = 1;
  const hitCtx = hitCanvas.getContext('2d', { willReadFrequently: true });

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

  function blankFrame(baseFrame) {
    const sceneId = (baseFrame && baseFrame.scene) || 'tea-lounge';
    const sc = engine.findScene(catalog, sceneId);
    const cam = (baseFrame && baseFrame.camera)
      ? deepClone(baseFrame.camera)
      : Object.assign({}, (sc && sc.defaultCamera) || { zoom: 1.0, panX: 50, panY: 52, flipX: false });
    return {
      id: uid('f'),
      scene: sceneId,
      camera: cam,
      layers: [],
      bubbles: [],
    };
  }

  function blankComic() {
    return {
      version: 1,
      id: 'draft-' + Date.now().toString(36),
      title: 'Untitled Comic',
      subtitle: '',
      author: 'Community Creator',
      status: 'draft',
      createdAt: new Date().toISOString().slice(0, 10),
      articleLink: '/explore/',
      articleNote: '',
      frames: [blankFrame(null)],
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

  // Non-overlapping smart spawn positions
  function nextCharacterX(frame) {
    const taken = (frame.layers || []).filter(l => l.kind === 'character').map(l => l.x);
    const slots = [32, 68, 50, 20, 80];
    for (const sx of slots) {
      if (!taken.some(tx => Math.abs(tx - sx) < 12)) return sx;
    }
    return 50;
  }

  function nextPropPos(frame) {
    const taken = (frame.layers || []).filter(l => l.kind === 'prop');
    const slots = [[50, 60], [34, 56], [66, 56], [42, 68], [58, 68]];
    for (const [sx, sy] of slots) {
      if (!taken.some(t => Math.abs(t.x - sx) < 10 && Math.abs(t.y - sy) < 10)) return { x: sx, y: sy };
    }
    return { x: 50, y: 60 };
  }

  function nextBubbleSlot(frame) {
    const taken = frame.bubbles || [];
    const slots = [
      { x: 32, y: 14, tailX: 33, tailY: 32 },
      { x: 68, y: 24, tailX: 67, tailY: 38 },
      { x: 50, y: 14, tailX: 50, tailY: 32 },
      { x: 32, y: 34, tailX: 33, tailY: 48 },
      { x: 68, y: 36, tailX: 67, tailY: 50 },
    ];
    for (const s of slots) {
      if (!taken.some(b => Math.abs(b.x - s.x) < 18 && Math.abs(b.y - s.y) < 10)) return s;
    }
    const n = taken.length;
    return { x: 30 + ((n * 17) % 44), y: 14 + ((n * 9) % 28), tailX: 50, tailY: 46 };
  }

  // Pixel-accurate alpha hit test: lets clicks through transparent PNG margins hit layers behind
  function isOpaquePixelOnLayer(layerEl, clientX, clientY) {
    const img = layerEl.querySelector('img.comic-sprite-img');
    if (!img) return false;
    const rect = img.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return false;
    if (!hitCtx || !img.complete || !img.naturalWidth || !img.naturalHeight) return true;
    let u = (clientX - rect.left) / rect.width;
    const v = (clientY - rect.top) / rect.height;
    const tr = (layerEl.style.transform || '') + ' ' + (img.style.transform || '');
    if (tr.includes('scaleX(-1)')) u = 1 - u;
    const sx = Math.max(0, Math.min(img.naturalWidth - 1, Math.floor(u * img.naturalWidth)));
    const sy = Math.max(0, Math.min(img.naturalHeight - 1, Math.floor(v * img.naturalHeight)));
    try {
      hitCtx.clearRect(0, 0, 1, 1);
      hitCtx.drawImage(img, sx, sy, 1, 1, 0, 0, 1, 1);
      return hitCtx.getImageData(0, 0, 1, 1).data[3] > 20;
    } catch {
      return true;
    }
  }

  function pickOpaqueLayerAt(stage, clientX, clientY) {
    const all = Array.from(stage.querySelectorAll('.comic-layer[data-layer-id]'));
    let fallback = null;
    for (let i = all.length - 1; i >= 0; i--) {
      const layerEl = all[i];
      const rect = layerEl.getBoundingClientRect();
      if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) continue;
      if (!fallback) fallback = layerEl;
      if (isOpaquePixelOnLayer(layerEl, clientX, clientY)) return layerEl;
    }
    return fallback;
  }

  let drafts = loadLocalDrafts();
  let cloudDrafts = [];
  let publicOfficialComics = [];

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
  let initialComicSnapshot = JSON.stringify(activeComic);

  const ui = {
    frameIdx: 0,
    tab: 'layers', // 'layers' (Cast & Props) | 'bubbles' | 'scene' | 'json'
    drawerMode: 'characters', // 'characters' | 'props' | 'stack'
    drawerChar: 'nora',
    drawerCat: 'all', // 'all' | 'talk' | 'react' | 'action'
    showDetails: false,
    focusBubbleText: false,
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

  // Deduplicated comic groups: live D1 official strips override static built-in copies by id.
  function mergedOfficialList() {
    const byId = new Map();
    const order = [];
    for (const s of officialSamples) {
      byId.set(s.id, s);
      order.push(s.id);
    }
    for (const c of publicOfficialComics) {
      if (!byId.has(c.id)) order.push(c.id);
      byId.set(c.id, c);
    }
    for (const c of cloudDrafts) {
      if (c.status === 'official') {
        if (!byId.has(c.id)) order.push(c.id);
        byId.set(c.id, c);
      }
    }
    return order.map(id => byId.get(id)).filter(Boolean);
  }

  function cloudDraftOnlyList() {
    return cloudDrafts.filter(c => c.status !== 'official');
  }

  function localOnlyDrafts() {
    const taken = new Set([
      ...cloudDrafts.map(c => c.id),
      ...mergedOfficialList().map(c => c.id),
    ]);
    return drafts.filter(d => !taken.has(d.id));
  }

  function syncActiveFromLatestCloud() {
    if (!activeComic || JSON.stringify(activeComic) !== initialComicSnapshot) return;
    const live = cloudDrafts.find(c => c.id === activeComic.id)
      || publicOfficialComics.find(c => c.id === activeComic.id);
    if (live) {
      activeComic = deepClone(live);
      initialComicSnapshot = JSON.stringify(activeComic);
    }
  }

  function currentFrame() {
    if (!activeComic.frames || !activeComic.frames.length) {
      activeComic.frames = [blankFrame(null)];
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

  function syncDraftSelectTitle() {
    const sel = document.getElementById('studio-draft-select');
    if (!sel) return;
    const opt = sel.options[sel.selectedIndex];
    if (!opt) return;
    const title = activeComic.title || 'Untitled Comic';
    if (opt.value.startsWith('current:')) opt.textContent = `${title} (Unsaved)`;
    else if (opt.value.startsWith('draft:')) opt.textContent = title;
    else if (opt.value.startsWith('official:')) opt.textContent = `${title} (Official)`;
    else if (opt.value.startsWith('cloud:')) opt.textContent = `[${activeComic.status || 'draft'}] ${title}`;
  }

  function persistCurrentDraft() {
    if (isReadOnly()) {
      setStatus('Official strips are read-only — click "Remix into my draft" first.');
      return false;
    }
    activeComic.updatedAt = new Date().toISOString();
    const idx = drafts.findIndex(d => d.id === activeComic.id);
    const copy = deepClone(activeComic);
    if (idx >= 0) drafts[idx] = copy;
    else drafts.unshift(copy);
    const ok = saveLocalDrafts(drafts);
    if (ok) {
      initialComicSnapshot = JSON.stringify(activeComic);
      setStatus(`Saved "${activeComic.title}" locally.`);
    } else {
      setStatus('Could not save to browser storage — download JSON for backup.');
    }
    return ok;
  }

  function pruneLocalDraft(id) {
    const before = drafts.length;
    drafts = drafts.filter(d => d.id !== id);
    if (drafts.length !== before) saveLocalDrafts(drafts);
  }

  async function loadPublicOfficial() {
    try {
      const res = await fetch('/api/studio/comics?scope=official', { headers: { accept: 'application/json' } });
      if (!res.ok) return;
      const data = await res.json();
      if (data && Array.isArray(data.comics)) {
        publicOfficialComics = data.comics;
        syncActiveFromLatestCloud();
        render();
      }
    } catch {
      // Static/offline mode — built-in officialSamples stay active
    }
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
          if (found) {
            activeComic = deepClone(found);
            initialComicSnapshot = JSON.stringify(activeComic);
          }
        } else {
          syncActiveFromLatestCloud();
        }
      }
    } catch (err) {
      console.warn('Could not load cloud drafts:', err);
    }
  }

  async function saveRemoteDraft() {
    if (!ui.remoteEnabled || !ui.authUser) return false;
    if (isReadOnly()) {
      setStatus('Official strips are locked — click "Remix into my draft" first.');
      return false;
    }
    setStatus(isOfficialComic(activeComic) ? 'Saving live official strip…' : 'Saving to cloud studio…');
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
        initialComicSnapshot = JSON.stringify(activeComic);
        const idx = cloudDrafts.findIndex(c => c.id === activeComic.id);
        if (idx >= 0) cloudDrafts[idx] = deepClone(activeComic);
        else cloudDrafts.unshift(deepClone(activeComic));
        if (activeComic.status === 'official') {
          const pIdx = publicOfficialComics.findIndex(c => c.id === activeComic.id);
          if (pIdx >= 0) publicOfficialComics[pIdx] = deepClone(activeComic);
          else publicOfficialComics.unshift(deepClone(activeComic));
        }
        pruneLocalDraft(activeComic.id);
      }
      setStatus(activeComic.status === 'official'
        ? `Saved & updated "${activeComic.title}" live on /comics/.`
        : `Saved "${activeComic.title}" to cloud studio.`);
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
        initialComicSnapshot = JSON.stringify(activeComic);
        const idx = cloudDrafts.findIndex(c => c.id === activeComic.id);
        if (idx >= 0) cloudDrafts[idx] = deepClone(activeComic);
        if (activeComic.status === 'official') {
          const pIdx = publicOfficialComics.findIndex(c => c.id === activeComic.id);
          if (pIdx >= 0) publicOfficialComics[pIdx] = deepClone(activeComic);
          else publicOfficialComics.unshift(deepClone(activeComic));
        } else {
          publicOfficialComics = publicOfficialComics.filter(c => c.id !== activeComic.id);
        }
      }
      setStatus(target === 'official'
        ? `Published "${activeComic.title}" to Official No Charge Comics!`
        : `Updated "${activeComic.title}" status to ${target}.`);
      render();
    } catch (err) {
      setStatus(`Publish error: ${err.message || err}`);
    }
  }

  // ---- Stage Render & Silky 60fps In-Place Drag-and-Drop ----
  function renderStageOnly() {
    const host = document.getElementById('studio-stage-host');
    if (!host) return;
    const frame = currentFrame();
    const locked = isReadOnly();
    const stage = engine.renderFrame(host, frame, catalog, {
      editor: !locked,
      selectedKind: locked ? null : ui.selectedKind,
      selectedId: locked ? null : ui.selectedId,
      maxBeat: 99,
      frameNumber: `${ui.frameIdx + 1}/${activeComic.frames.length}`,
    });
    if (!locked && (!frame.layers || !frame.layers.length) && (!frame.bubbles || !frame.bubbles.length)) {
      const empty = document.createElement('div');
      empty.className = 'studio-empty-hint';
      empty.textContent = 'Empty frame — tap a character in Cast & Props to start!';
      stage.appendChild(empty);
    }
    if (!locked) wireStageDragging(stage);
  }

  function wireStageDragging(stage) {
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

      // Alpha-aware click-through: picks the topmost opaque pixel so transparent margins never block characters behind
      const layerEl = pickOpaqueLayerAt(stage, e.clientX, e.clientY);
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
          ui.drawerMode = 'stack';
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

  // Single-row Quick-Action Bar directly below the stage
  function buildQuickBar(frame) {
    const bar = document.createElement('div');
    bar.className = 'studio-quickbar';
    if (isReadOnly()) {
      const note = document.createElement('span');
      note.className = 'studio-quick-label';
      note.textContent = 'Read-only official strip — click Remix above to edit.';
      bar.appendChild(note);
      return bar;
    }

    if (ui.selectedKind === 'layer') {
      const layers = frame.layers || [];
      const idx = layers.findIndex(l => l.id === ui.selectedId);
      if (idx >= 0) {
        const sel = layers[idx];
        const name = document.createElement('span');
        name.className = 'studio-quick-label';
        name.textContent = engine.resolveLayerMedia(sel, catalog).label;
        bar.appendChild(name);

        bar.appendChild(makeBtn('Flip', 'studio-qbtn', () => { sel.flipX = !sel.flipX; render(); }));

        const fwd = makeBtn('↑', 'studio-qbtn', () => {
          if (idx < layers.length - 1) {
            [layers[idx], layers[idx + 1]] = [layers[idx + 1], layers[idx]];
            render();
          }
        });
        fwd.title = 'Bring forward';
        fwd.setAttribute('aria-label', 'Bring layer forward');
        fwd.disabled = idx === layers.length - 1;
        bar.appendChild(fwd);

        const back = makeBtn('↓', 'studio-qbtn', () => {
          if (idx > 0) {
            [layers[idx], layers[idx - 1]] = [layers[idx - 1], layers[idx]];
            render();
          }
        });
        back.title = 'Send backward';
        back.setAttribute('aria-label', 'Send layer backward');
        back.disabled = idx === 0;
        bar.appendChild(back);

        const smaller = makeBtn('−', 'studio-qbtn', () => {
          sel.scale = engine.clamp(Math.round(((sel.scale == null ? 1 : sel.scale) - 0.1) * 100) / 100, 0.3, 2.0);
          render();
        });
        smaller.title = 'Smaller';
        smaller.setAttribute('aria-label', 'Shrink layer');
        bar.appendChild(smaller);

        const bigger = makeBtn('+', 'studio-qbtn', () => {
          sel.scale = engine.clamp(Math.round(((sel.scale == null ? 1 : sel.scale) + 0.1) * 100) / 100, 0.3, 2.0);
          render();
        });
        bigger.title = 'Larger';
        bigger.setAttribute('aria-label', 'Enlarge layer');
        bar.appendChild(bigger);

        const del = makeBtn('×', 'studio-qbtn is-danger', () => {
          layers.splice(idx, 1);
          ui.selectedKind = null;
          ui.selectedId = null;
          render();
        });
        del.title = 'Delete layer';
        del.setAttribute('aria-label', 'Delete layer');
        bar.appendChild(del);
        return bar;
      }
    }

    if (ui.selectedKind === 'bubble') {
      const bubbles = frame.bubbles || [];
      const idx = bubbles.findIndex(b => b.id === ui.selectedId);
      if (idx >= 0) {
        const sel = bubbles[idx];
        const name = document.createElement('span');
        name.className = 'studio-quick-label';
        name.textContent = 'Bubble · drag box or tail';
        bar.appendChild(name);

        const nar = makeBtn('−', 'studio-qbtn', () => {
          sel.w = engine.clamp((sel.w == null ? 46 : sel.w) - 6, 24, 84);
          render();
        });
        nar.title = 'Narrower bubble';
        nar.setAttribute('aria-label', 'Narrower bubble');
        const wid = makeBtn('+', 'studio-qbtn', () => {
          sel.w = engine.clamp((sel.w == null ? 46 : sel.w) + 6, 24, 84);
          render();
        });
        wid.title = 'Wider bubble';
        wid.setAttribute('aria-label', 'Wider bubble');
        const del = makeBtn('×', 'studio-qbtn is-danger', () => {
          bubbles.splice(idx, 1);
          ui.selectedKind = null;
          ui.selectedId = null;
          render();
        });
        del.title = 'Delete bubble';
        del.setAttribute('aria-label', 'Delete bubble');
        bar.appendChild(nar);
        bar.appendChild(wid);
        bar.appendChild(del);
        return bar;
      }
    }

    const tip = document.createElement('span');
    tip.id = 'studio-status-msg';
    tip.className = 'studio-quick-label';
    tip.textContent = ui.statusMsg || 'Drag any character, prop, or speech bubble directly on the frame.';
    bar.appendChild(tip);
    return bar;
  }

  function buildSceneTab(frame) {
    const box = document.createElement('div');
    box.className = 'studio-pane-body';
    const locked = isReadOnly();

    const h = document.createElement('h3');
    h.textContent = 'Room Set';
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
      cap.textContent = s.name.replace(/\s*\([^)]*\)/, '');
      card.appendChild(img);
      card.appendChild(cap);
      card.addEventListener('click', () => {
        if (frame.scene === s.id) return; // Don't wipe custom Zoom/Pan if already on this room!
        frame.scene = s.id;
        frame.camera = Object.assign({}, s.defaultCamera || { zoom: 1, panX: 50, panY: 50, flipX: false });
        render();
      });
      grid.appendChild(card);
    }
    box.appendChild(grid);

    const camH = document.createElement('h3');
    camH.textContent = 'Camera';
    box.appendChild(camH);

    const cam = engine.getCamera(frame, engine.findScene(catalog, frame.scene));
    frame.camera = cam;

    box.appendChild(makeRangeRow('Zoom', 1.0, 2.4, 0.05, cam.zoom, '×', v => {
      frame.camera.zoom = v;
      renderStageOnly();
    }));

    const panRow = document.createElement('div');
    panRow.className = 'studio-two-col';
    panRow.appendChild(makeRangeRow('Pan X', 0, 100, 1, cam.panX, '%', v => {
      frame.camera.panX = v;
      renderStageOnly();
    }));
    panRow.appendChild(makeRangeRow('Pan Y', 0, 100, 1, cam.panY, '%', v => {
      frame.camera.panY = v;
      renderStageOnly();
    }));
    box.appendChild(panRow);

    const camBtns = document.createElement('div');
    camBtns.className = 'studio-btn-row';
    const flipBtn = makeBtn(cam.flipX ? 'Room Flipped' : 'Flip Room', 'btn ghost', () => {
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

    // 3-Way Sub-Switch: Cast | Props | Layers (N) — keeps every view compact & zero-scroll!
    const modeBar = document.createElement('div');
    modeBar.className = 'studio-drawer-switch';
    modeBar.appendChild(makeBtn('Cast', 'studio-tab-btn' + (ui.drawerMode === 'characters' ? ' is-active' : ''), () => {
      ui.drawerMode = 'characters';
      render();
    }));
    modeBar.appendChild(makeBtn('Props', 'studio-tab-btn' + (ui.drawerMode === 'props' ? ' is-active' : ''), () => {
      ui.drawerMode = 'props';
      render();
    }));
    modeBar.appendChild(makeBtn(`Layers (${layers.length})`, 'studio-tab-btn' + (ui.drawerMode === 'stack' ? ' is-active' : ''), () => {
      ui.drawerMode = 'stack';
      render();
    }));
    box.appendChild(modeBar);

    if (ui.drawerMode === 'characters') {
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

      const catRow = document.createElement('div');
      catRow.className = 'studio-cat-chips';
      for (const [cid, label] of [['all', 'All'], ['talk', 'Talk'], ['react', 'React'], ['action', 'Hold']]) {
        catRow.appendChild(makeBtn(label, 'studio-cat-chip' + (ui.drawerCat === cid ? ' is-active' : ''), () => {
          ui.drawerCat = cid;
          render();
        }));
      }
      box.appendChild(catRow);

      const isSwapping = Boolean(sel && sel.kind === 'character' && sel.char === activeChar.id);
      const hintRow = document.createElement('div');
      hintRow.className = 'studio-drawer-hint';
      const hintText = document.createElement('span');
      hintText.textContent = isSwapping
        ? `Tap a pose to update ${activeChar.name}:`
        : `Tap a pose to add ${activeChar.name}:`;
      hintRow.appendChild(hintText);
      if (isSwapping) {
        const addNew = makeBtn(`+ Second ${activeChar.name}`, 'studio-qbtn', () => {
          const layer = {
            id: uid('l'),
            kind: 'character',
            char: activeChar.id,
            pose: activeChar.poses[0].id,
            x: nextCharacterX(frame),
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
            const xPos = nextCharacterX(frame);
            const layer = {
              id: uid('l'),
              kind: 'character',
              char: activeChar.id,
              pose: p.id,
              x: xPos,
              y: 90,
              scale: 1.0,
              flipX: xPos > 55, // Auto-face inward toward the center!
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
      return box;
    }

    if (ui.drawerMode === 'props') {
      const fgH = document.createElement('h3');
      fgH.textContent = 'Movable Furniture';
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
            y: f.defaultY || 94,
            scale: f.defaultScale || 0.9,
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
        thumb.appendChild(img);
        const cap = document.createElement('span');
        cap.textContent = p.name;
        card.appendChild(thumb);
        card.appendChild(cap);
        card.addEventListener('click', () => {
          const pos = nextPropPos(frame);
          const layer = {
            id: uid('l'),
            kind: 'prop',
            asset: p.id,
            x: pos.x,
            y: pos.y,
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
      return box;
    }

    // Sub-mode: 'stack' — Ordered Layer Stack + Selected Layer Fine Controls
    if (sel) {
      const insp = document.createElement('div');
      insp.className = 'studio-inspector-box';
      const ih = document.createElement('h4');
      ih.textContent = `Adjust: ${engine.resolveLayerMedia(sel, catalog).label}`;
      insp.appendChild(ih);

      const sliders = document.createElement('div');
      sliders.className = 'studio-two-col';
      sliders.appendChild(makeRangeRow('Scale', 0.3, 2.0, 0.05, sel.scale == null ? 1 : sel.scale, '×', v => {
        sel.scale = v;
        renderStageOnly();
      }));
      sliders.appendChild(makeRangeRow('Rotate', -45, 45, 1, sel.rotation || 0, '°', v => {
        sel.rotation = v;
        renderStageOnly();
      }));
      insp.appendChild(sliders);

      const toggles = document.createElement('div');
      toggles.className = 'studio-btn-row';
      const fl = makeBtn(sel.flipX ? 'Flipped' : 'Flip', 'btn ghost', () => {
        sel.flipX = !sel.flipX;
        render();
      });
      fl.disabled = locked;
      const sh = makeBtn(sel.shadow ? 'Shadow: On' : 'Shadow: Off', 'btn ghost', () => {
        sel.shadow = !sel.shadow;
        render();
      });
      sh.disabled = locked;
      toggles.appendChild(fl);
      toggles.appendChild(sh);
      if (sel.kind === 'character') {
        toggles.appendChild(makeBtn('Change Pose', 'btn ghost', () => {
          ui.drawerMode = 'characters';
          ui.drawerChar = sel.char;
          render();
        }));
      }
      insp.appendChild(toggles);
      box.appendChild(insp);
    }

    const stH = document.createElement('h3');
    stH.textContent = 'Order (top renders in front)';
    box.appendChild(stH);

    const stack = document.createElement('div');
    stack.className = 'studio-layer-list';
    if (!layers.length) {
      const p = document.createElement('p');
      p.textContent = 'No layers yet — switch to Cast or Props to add some.';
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
      const slot = nextBubbleSlot(frame);
      const b = {
        id: uid('b'),
        speaker: 'nora',
        style: 'speech',
        text: 'Type dialogue here...',
        x: slot.x,
        y: slot.y,
        w: 44,
        tailX: slot.tailX,
        tailY: slot.tailY,
        beat: (frame.bubbles.length || 0) + 1,
      };
      frame.bubbles.push(b);
      ui.selectedKind = 'bubble';
      ui.selectedId = b.id;
      ui.focusBubbleText = true;
      render();
    });
    addSp.disabled = locked;

    const addCap = makeBtn('+ Caption', 'btn ghost', () => {
      const b = {
        id: uid('b'),
        speaker: 'narrator',
        style: 'caption',
        text: 'Meanwhile, back in 2026...',
        x: 50,
        y: 9,
        w: 56,
        beat: 1,
      };
      frame.bubbles.push(b);
      ui.selectedKind = 'bubble';
      ui.selectedId = b.id;
      ui.focusBubbleText = true;
      render();
    });
    addCap.disabled = locked;
    addRow.appendChild(addSp);
    addRow.appendChild(addCap);
    box.appendChild(addRow);

    const list = document.createElement('div');
    list.className = 'studio-layer-list';
    if (!(frame.bubbles || []).length) {
      const p = document.createElement('p');
      p.textContent = 'No speech bubbles in this frame yet.';
      list.appendChild(p);
    }
    (frame.bubbles || []).forEach((b, idx) => {
      const row = document.createElement('div');
      row.className = 'studio-layer-row' + (ui.selectedKind === 'bubble' && ui.selectedId === b.id ? ' is-active' : '');
      const pick = makeBtn(`B${b.beat || 1}: ${(b.text || '').slice(0, 30)}`, 'studio-layer-pick', () => {
        ui.selectedKind = 'bubble';
        ui.selectedId = b.id;
        render();
      });
      pick.setAttribute('data-bubble-row', b.id);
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

      const taLabel = document.createElement('label');
      taLabel.className = 'studio-field';
      taLabel.textContent = 'Dialogue text';
      const ta = document.createElement('textarea');
      ta.id = 'studio-bubble-textarea';
      ta.rows = 2;
      ta.className = 'studio-input';
      ta.disabled = locked;
      ta.value = sel.text || '';
      ta.addEventListener('input', () => {
        sel.text = ta.value;
        const rowBtn = list.querySelector(`[data-bubble-row="${CSS.escape(sel.id)}"]`);
        if (rowBtn) rowBtn.textContent = `B${sel.beat || 1}: ${(sel.text || '').slice(0, 30)}`;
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

      const sliders = document.createElement('div');
      sliders.className = 'studio-two-col';
      sliders.appendChild(makeRangeRow('Width', 24, 84, 2, sel.w == null ? 46 : sel.w, '%', v => {
        sel.w = v;
        renderStageOnly();
      }));
      sliders.appendChild(makeRangeRow('Reveal Beat', 1, 4, 1, sel.beat == null ? 1 : sel.beat, '', v => {
        sel.beat = v;
      }));
      insp.appendChild(sliders);

      box.appendChild(insp);
    }

    return box;
  }

  function buildJsonTab() {
    const box = document.createElement('div');
    box.className = 'studio-pane-body';
    const locked = isReadOnly();

    const p = document.createElement('p');
    p.textContent = 'Open-source comic JSON for AI agents or backups. Paste JSON to load it onto the canvas.';
    box.appendChild(p);

    const ta = document.createElement('textarea');
    ta.rows = 12;
    ta.className = 'studio-input studio-mono';
    ta.readOnly = locked;
    ta.value = JSON.stringify(activeComic, null, 2);
    box.appendChild(ta);

    const btns = document.createElement('div');
    btns.className = 'studio-btn-row';
    const applyBtn = makeBtn('Apply JSON', 'btn primary', () => {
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
        setStatus(`Clipboard blocked — copy from the box above (${err.message}).`);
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

    // 1. Slim 1-Row Command Bar (Title + Strip Picker + Actions — keeps canvas immediately above the fold!)
    const topBar = document.createElement('div');
    topBar.className = 'studio-topbar';

    const leftGrp = document.createElement('div');
    leftGrp.className = 'studio-top-left';

    const h1 = document.createElement('h1');
    h1.className = 'studio-h1';
    h1.textContent = 'Comic Studio';
    leftGrp.appendChild(h1);

    const sel = document.createElement('select');
    sel.id = 'studio-draft-select';
    sel.className = 'studio-input studio-draft-select';
    sel.setAttribute('aria-label', 'Switch draft or official comic');

    const officialList = mergedOfficialList();
    const cloudOnlyList = cloudDraftOnlyList();
    const localDraftList = localOnlyDrafts();

    if (cloudOnlyList.length) {
      const optGroupCloud = document.createElement('optgroup');
      optGroupCloud.label = `Cloud Drafts (${cloudOnlyList.length})`;
      for (const c of cloudOnlyList) {
        const o = document.createElement('option');
        o.value = 'cloud:' + c.id;
        o.textContent = `[${c.status || 'draft'}] ${c.title || c.id}`;
        if (c.id === activeComic.id) o.selected = true;
        optGroupCloud.appendChild(o);
      }
      sel.appendChild(optGroupCloud);
    }

    if (localDraftList.length) {
      const optGroupDrafts = document.createElement('optgroup');
      optGroupDrafts.label = `Browser Drafts (${localDraftList.length})`;
      for (const d of localDraftList) {
        const o = document.createElement('option');
        o.value = 'draft:' + d.id;
        o.textContent = d.title || d.id;
        if (d.id === activeComic.id) o.selected = true;
        optGroupDrafts.appendChild(o);
      }
      sel.appendChild(optGroupDrafts);
    }

    const knownIds = new Set([
      ...cloudOnlyList.map(c => c.id),
      ...localDraftList.map(d => d.id),
      ...officialList.map(s => s.id),
    ]);
    if (!knownIds.has(activeComic.id)) {
      const o = document.createElement('option');
      o.value = 'current:' + activeComic.id;
      o.textContent = `${activeComic.title || 'Untitled Comic'} (Unsaved)`;
      o.selected = true;
      sel.appendChild(o);
    }

    if (officialList.length) {
      const optGroupOfficial = document.createElement('optgroup');
      optGroupOfficial.label = 'Official Strips';
      for (const s of officialList) {
        const o = document.createElement('option');
        o.value = 'official:' + s.id;
        o.textContent = `${s.title} (Official)`;
        if (s.id === activeComic.id) o.selected = true;
        optGroupOfficial.appendChild(o);
      }
      sel.appendChild(optGroupOfficial);
    }

    sel.addEventListener('change', () => {
      const val = sel.value;
      if (val.startsWith('cloud:')) {
        const found = cloudDrafts.find(c => c.id === val.slice(6));
        if (found) activeComic = deepClone(found);
      } else if (val.startsWith('draft:')) {
        const found = drafts.find(d => d.id === val.slice(6));
        if (found) activeComic = deepClone(found);
      } else if (val.startsWith('official:')) {
        const found = mergedOfficialList().find(s => s.id === val.slice(9));
        if (found) activeComic = deepClone(found);
      }
      initialComicSnapshot = JSON.stringify(activeComic);
      ui.frameIdx = 0;
      ui.selectedKind = null;
      ui.selectedId = null;
      render();
    });
    leftGrp.appendChild(sel);

    leftGrp.appendChild(makeBtn('+ New', 'btn ghost', () => {
      activeComic = blankComic();
      initialComicSnapshot = JSON.stringify(activeComic);
      ui.frameIdx = 0;
      ui.selectedKind = null;
      ui.selectedId = null;
      ui.showDetails = true;
      ui.tab = 'layers';
      ui.drawerMode = 'characters';
      setStatus('New empty strip ready — add a character or bubble!');
      render();
    }));

    const detBtn = makeBtn(ui.showDetails ? 'Title ▴' : 'Title ▾', 'btn ghost', () => {
      ui.showDetails = !ui.showDetails;
      render();
    });
    detBtn.setAttribute('aria-expanded', ui.showDetails ? 'true' : 'false');
    leftGrp.appendChild(detBtn);

    topBar.appendChild(leftGrp);

    const rightGrp = document.createElement('div');
    rightGrp.className = 'studio-btn-row';

    rightGrp.appendChild(makeBtn(ui.previewMode ? 'Edit' : 'Preview', 'btn ghost', () => {
      ui.previewMode = !ui.previewMode;
      ui.previewFrameIdx = 0;
      render();
    }));

    if (!locked) {
      const editingLiveOfficial = Boolean(
        ui.remoteEnabled && ui.authUser && ui.authUser.isOfficialPublisher && isOfficialComic(activeComic)
      );
      rightGrp.appendChild(makeBtn(editingLiveOfficial ? 'Save Live' : 'Save', 'btn primary', () => {
        if (ui.remoteEnabled && ui.authUser) {
          saveRemoteDraft();
        } else {
          persistCurrentDraft();
          render();
        }
      }));
    }

    const pngBtn = makeBtn('PNG', 'btn ghost', async () => {
      pngBtn.disabled = true;
      pngBtn.textContent = '…';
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
        pngBtn.textContent = 'PNG';
      }
    });
    rightGrp.appendChild(pngBtn);

    if (ui.remoteEnabled && ui.authUser && !locked) {
      if (ui.authUser.isOfficialPublisher) {
        const pill = document.createElement('span');
        pill.className = 'studio-official-pill';
        pill.textContent = 'Official';
        rightGrp.appendChild(pill);
        if (activeComic.status !== 'official') {
          rightGrp.appendChild(makeBtn('Publish', 'btn primary', () => publishComic('official')));
        } else {
          rightGrp.appendChild(makeBtn('Unpublish', 'btn ghost', () => publishComic('draft')));
        }
      } else {
        rightGrp.appendChild(makeBtn('Submit', 'btn ghost', () => publishComic('submitted')));
      }
    }

    topBar.appendChild(rightGrp);
    root.appendChild(topBar);

    // 2. Slim 1-Row Official Read-Only Lock Banner (only when viewing an official strip as non-publisher)
    if (locked) {
      const banner = document.createElement('div');
      banner.className = 'studio-lock-banner';
      const txt = document.createElement('p');
      txt.innerHTML = '<strong>Official strip (read-only).</strong> Remix it to create your own editable draft.';
      const remixBtn = makeBtn('Remix into my draft', 'btn primary', () => {
        activeComic = forkAsRemix(activeComic);
        ui.frameIdx = 0;
        ui.selectedKind = null;
        ui.selectedId = null;
        setStatus(`Editing remix "${activeComic.title}".`);
        render();
      });
      banner.appendChild(txt);
      banner.appendChild(remixBtn);
      root.appendChild(banner);
    }

    // 3. Optional Collapsible Title & Subtitle Drawer (hidden by default so canvas sits high above the fold!)
    if (ui.showDetails) {
      const meta = document.createElement('div');
      meta.className = 'studio-meta-drawer';

      const tInput = document.createElement('input');
      tInput.type = 'text';
      tInput.className = 'studio-input';
      tInput.placeholder = 'Comic title';
      tInput.setAttribute('aria-label', 'Comic title');
      tInput.readOnly = locked;
      tInput.value = activeComic.title || '';
      tInput.addEventListener('input', () => {
        activeComic.title = tInput.value;
        syncDraftSelectTitle();
      });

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
    }

    // Compact Preview Player (fits 100% inside 1280x800 without scrolling)
    if (ui.previewMode) {
      const deck = document.createElement('div');
      deck.className = 'comic-player-deck';
      const f = activeComic.frames[ui.previewFrameIdx] || activeComic.frames[0];
      const vp = document.createElement('div');
      vp.className = 'studio-preview-viewport';
      engine.renderFrame(vp, f, catalog, {
        maxBeat: 99,
        frameNumber: `${ui.previewFrameIdx + 1}/${activeComic.frames.length}`,
      });
      deck.appendChild(vp);

      const nav = document.createElement('div');
      nav.className = 'comic-player-nav';
      const prev = makeBtn('← Prev', 'btn ghost', () => {
        if (ui.previewFrameIdx > 0) { ui.previewFrameIdx--; render(); }
      });
      prev.disabled = ui.previewFrameIdx === 0;
      const counter = document.createElement('span');
      counter.className = 'studio-status-toast';
      counter.textContent = `Frame ${ui.previewFrameIdx + 1} of ${activeComic.frames.length}`;
      const next = makeBtn('Next →', 'btn primary', () => {
        if (ui.previewFrameIdx < activeComic.frames.length - 1) { ui.previewFrameIdx++; render(); }
        else { ui.previewFrameIdx = 0; render(); }
      });
      nav.appendChild(prev);
      nav.appendChild(counter);
      nav.appendChild(next);
      deck.appendChild(nav);
      root.appendChild(deck);
      return;
    }

    // 4. Viewport-Fitting Split Workstation
    const work = document.createElement('div');
    work.className = 'studio-workspace';

    // Left Column: Glued Frame Bar + Square Stage + Single-Row Quick Bar
    const stageCol = document.createElement('div');
    stageCol.className = 'studio-stage-col';

    const frameBar = document.createElement('div');
    frameBar.className = 'studio-frame-bar';
    activeComic.frames.forEach((f, idx) => {
      const pill = makeBtn(String(idx + 1), 'studio-frame-pill' + (idx === ui.frameIdx ? ' is-active' : ''), () => {
        ui.frameIdx = idx;
        ui.selectedKind = null;
        ui.selectedId = null;
        render();
      });
      pill.setAttribute('aria-label', `Frame ${idx + 1}`);
      frameBar.appendChild(pill);
    });
    if (!locked) {
      const fActs = document.createElement('div');
      fActs.className = 'studio-frame-actions';
      fActs.appendChild(makeBtn('+ Frame', 'studio-qbtn', () => {
        activeComic.frames.push(blankFrame(frame));
        ui.frameIdx = activeComic.frames.length - 1;
        ui.selectedKind = null;
        ui.selectedId = null;
        setStatus(`Added empty Frame ${activeComic.frames.length}.`);
        render();
      }));
      fActs.appendChild(makeBtn('Dup', 'studio-qbtn', () => {
        const clone = deepClone(frame);
        clone.id = uid('f');
        activeComic.frames.splice(ui.frameIdx + 1, 0, clone);
        ui.frameIdx += 1;
        setStatus(`Duplicated into Frame ${ui.frameIdx + 1}.`);
        render();
      }));
      if (activeComic.frames.length > 1) {
        const delF = makeBtn('×', 'studio-qbtn is-danger', () => {
          activeComic.frames.splice(ui.frameIdx, 1);
          ui.frameIdx = Math.max(0, ui.frameIdx - 1);
          ui.selectedKind = null;
          ui.selectedId = null;
          render();
        });
        delF.title = 'Delete current frame';
        delF.setAttribute('aria-label', 'Delete frame');
        fActs.appendChild(delF);
      }
      frameBar.appendChild(fActs);
    }
    stageCol.appendChild(frameBar);

    const stageHost = document.createElement('div');
    stageHost.id = 'studio-stage-host';
    stageHost.className = 'studio-stage-box';
    stageCol.appendChild(stageHost);
    stageCol.appendChild(buildQuickBar(frame));
    work.appendChild(stageCol);

    // Right Column: Fixed-Height Independent-Scroll Inspector with Pinned Tabs
    const panel = document.createElement('div');
    panel.className = 'studio-inspector-col';

    const tabs = document.createElement('div');
    tabs.className = 'studio-tabs';
    for (const [tid, label] of [['layers', 'Cast & Props'], ['bubbles', 'Bubbles'], ['scene', 'Scene'], ['json', 'JSON']]) {
      tabs.appendChild(makeBtn(label, 'studio-tab-btn' + (ui.tab === tid ? ' is-active' : ''), () => {
        ui.tab = tid;
        render();
      }));
    }
    panel.appendChild(tabs);

    const scrollBody = document.createElement('div');
    scrollBody.className = 'studio-pane-scroll';
    if (ui.tab === 'scene') scrollBody.appendChild(buildSceneTab(frame));
    else if (ui.tab === 'layers') scrollBody.appendChild(buildLayersTab(frame));
    else if (ui.tab === 'bubbles') scrollBody.appendChild(buildBubblesTab(frame));
    else scrollBody.appendChild(buildJsonTab());
    panel.appendChild(scrollBody);

    work.appendChild(panel);
    root.appendChild(work);

    renderStageOnly();

    if (ui.focusBubbleText) {
      ui.focusBubbleText = false;
      const ta = document.getElementById('studio-bubble-textarea');
      if (ta) {
        ta.focus();
        ta.select();
      }
    }
  }

  window.addEventListener('econ99:auth', e => applyAuthPayload(e.detail));
  render();
  loadPublicOfficial();
  if (window.__econ99Me) applyAuthPayload(window.__econ99Me);
})();
