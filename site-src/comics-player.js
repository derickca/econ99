// Interactive Frame-by-Frame Comic Player for Econ99 (/comics/).
// Supports frame-by-frame playback, beat-by-beat bubble pacing, keyboard/swipe controls,
// full-strip grid toggle, local draft preview, and 1-click PNG strip download.
(function () {
  'use strict';

  const bootEl = document.getElementById('comics-bootstrap');
  const root = document.getElementById('comic-player-root');
  if (!bootEl || !root || !window.Econ99ComicEngine) return;

  const engine = window.Econ99ComicEngine;
  const boot = JSON.parse(bootEl.textContent);
  const catalog = boot.catalog;
  let comics = Array.isArray(boot.comics) ? boot.comics.slice() : [];

  // Also include any locally saved drafts from the Studio so users can play their own comics here
  try {
    const localRaw = window.localStorage.getItem('econ99_studio_drafts_v1');
    if (localRaw) {
      const localList = JSON.parse(localRaw);
      if (Array.isArray(localList)) {
        for (const c of localList) {
          if (c && c.id && Array.isArray(c.frames) && c.frames.length && !comics.some(x => x.id === c.id)) {
            comics.push(Object.assign({}, c, { isLocalDraft: true }));
          }
        }
      }
    }
  } catch (err) {
    console.warn('Could not read local studio drafts:', err);
  }

  const state = {
    comicIdx: 0,
    frameIdx: 0,
    beatStep: 99,
    pacing: false,
    view: 'player', // 'player' | 'grid'
  };

  // Pick initial strip from ?strip=<id>
  const params = new URLSearchParams(window.location.search);
  const requested = params.get('strip');
  if (requested) {
    const foundIdx = comics.findIndex(c => c.id === requested);
    if (foundIdx >= 0) state.comicIdx = foundIdx;
  }

  function currentComic() {
    return comics[state.comicIdx] || comics[0];
  }

  function maxBeatForFrame(frame) {
    const beats = (frame.bubbles || []).map(b => (b.beat == null ? 1 : b.beat));
    return beats.length ? Math.max(...beats) : 1;
  }

  function resetFramePacing() {
    state.beatStep = state.pacing ? 1 : 99;
  }

  function stepNext() {
    const comic = currentComic();
    const frame = comic.frames[state.frameIdx];
    const maxB = maxBeatForFrame(frame);
    if (state.pacing && state.beatStep < maxB) {
      state.beatStep += 1;
      render();
      return;
    }
    if (state.frameIdx < comic.frames.length - 1) {
      state.frameIdx += 1;
      resetFramePacing();
      render();
    }
  }

  function stepPrev() {
    if (state.frameIdx > 0) {
      state.frameIdx -= 1;
      state.beatStep = 99;
      render();
    }
  }

  function selectComic(idx) {
    state.comicIdx = idx;
    state.frameIdx = 0;
    resetFramePacing();
    const comic = currentComic();
    if (comic && window.history && window.history.replaceState) {
      const nextUrl = new URL(window.location.href);
      nextUrl.searchParams.set('strip', comic.id);
      window.history.replaceState(null, '', nextUrl.toString());
    }
    render();
  }

  function render() {
    const comic = currentComic();
    if (!comic) {
      root.innerHTML = '<p>No comics loaded yet.</p>';
      return;
    }
    const frames = comic.frames || [];
    const frame = frames[state.frameIdx] || frames[0];
    const total = frames.length;
    const isLast = state.frameIdx >= total - 1 && (!state.pacing || state.beatStep >= maxBeatForFrame(frame));

    root.innerHTML = '';

    // 1. Strip Selector Bar
    const picker = document.createElement('div');
    picker.className = 'comic-strip-picker';
    picker.setAttribute('role', 'tablist');
    picker.setAttribute('aria-label', 'Choose a comic strip');
    comics.forEach((c, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'comic-picker-pill' + (idx === state.comicIdx ? ' is-active' : '');
      btn.setAttribute('role', 'tab');
      btn.setAttribute('aria-selected', idx === state.comicIdx ? 'true' : 'false');
      btn.textContent = c.isLocalDraft ? `${c.title} (My Draft)` : c.title;
      btn.addEventListener('click', () => selectComic(idx));
      picker.appendChild(btn);
    });
    root.appendChild(picker);

    // 2. Strip Title & Mode Toolbar
    const head = document.createElement('div');
    head.className = 'comic-head';

    const titleWrap = document.createElement('div');
    const h2 = document.createElement('h2');
    h2.className = 'comic-title';
    h2.textContent = comic.title;
    const sub = document.createElement('p');
    sub.className = 'comic-sub';
    sub.textContent = comic.subtitle || '';
    titleWrap.appendChild(h2);
    if (comic.subtitle) titleWrap.appendChild(sub);
    head.appendChild(titleWrap);

    const actions = document.createElement('div');
    actions.className = 'comic-actions';

    const modeBtn = document.createElement('button');
    modeBtn.type = 'button';
    modeBtn.className = 'btn ghost';
    modeBtn.textContent = state.view === 'player' ? 'Full strip view' : 'Frame player';
    modeBtn.addEventListener('click', () => {
      state.view = state.view === 'player' ? 'grid' : 'player';
      render();
    });
    actions.appendChild(modeBtn);

    if (state.view === 'player') {
      const paceBtn = document.createElement('button');
      paceBtn.type = 'button';
      paceBtn.className = 'btn ghost';
      paceBtn.setAttribute('aria-pressed', state.pacing ? 'true' : 'false');
      paceBtn.textContent = state.pacing ? 'Beat reveal: On' : 'Beat reveal: Off';
      paceBtn.addEventListener('click', () => {
        state.pacing = !state.pacing;
        resetFramePacing();
        render();
      });
      actions.appendChild(paceBtn);
    }

    const remixLink = document.createElement('a');
    remixLink.className = 'btn ghost';
    remixLink.href = `/studio/?remix=${encodeURIComponent(comic.id)}`;
    remixLink.textContent = 'Remix in Studio';
    actions.appendChild(remixLink);

    const exportBtn = document.createElement('button');
    exportBtn.type = 'button';
    exportBtn.className = 'btn primary';
    exportBtn.textContent = 'Download PNG';
    exportBtn.addEventListener('click', async () => {
      exportBtn.disabled = true;
      exportBtn.textContent = 'Rendering PNG…';
      try {
        const blob = await engine.exportStripPng(comic, catalog, { layout: 'row' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${comic.id || 'no-charge-comic'}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        exportBtn.textContent = 'Download PNG';
      } catch (err) {
        exportBtn.textContent = 'Export failed — retry';
        console.error(err);
      } finally {
        exportBtn.disabled = false;
      }
    });
    actions.appendChild(exportBtn);

    head.appendChild(actions);
    root.appendChild(head);

    // 3. Stage View: Player OR Full Strip Grid
    if (state.view === 'player') {
      const deck = document.createElement('div');
      deck.className = 'comic-player-deck';

      const stageWrap = document.createElement('div');
      stageWrap.className = 'comic-player-viewport';
      stageWrap.setAttribute('tabindex', '0');
      stageWrap.setAttribute('aria-label', `Panel ${state.frameIdx + 1} of ${total}. Click or press Right Arrow for next panel.`);
      engine.renderFrame(stageWrap, frame, catalog, {
        maxBeat: state.pacing ? state.beatStep : 99,
        frameNumber: `${state.frameIdx + 1}/${total}`,
      });

      // Click/tap advances to next frame (or wraps if restarted)
      stageWrap.addEventListener('click', () => {
        if (!isLast) stepNext();
      });

      // Touch swipe left/right
      let touchStartX = null;
      stageWrap.addEventListener('touchstart', e => {
        if (e.touches && e.touches.length === 1) touchStartX = e.touches[0].clientX;
      }, { passive: true });
      stageWrap.addEventListener('touchend', e => {
        if (touchStartX == null || !e.changedTouches || !e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        touchStartX = null;
        if (dx < -40) stepNext();
        else if (dx > 40) stepPrev();
      }, { passive: true });

      deck.appendChild(stageWrap);

      // Controls bar
      const nav = document.createElement('div');
      nav.className = 'comic-player-nav';

      const prevBtn = document.createElement('button');
      prevBtn.type = 'button';
      prevBtn.className = 'btn ghost';
      prevBtn.textContent = '← Previous';
      prevBtn.disabled = state.frameIdx === 0;
      prevBtn.addEventListener('click', stepPrev);

      const dots = document.createElement('div');
      dots.className = 'comic-frame-dots';
      frames.forEach((f, idx) => {
        const d = document.createElement('button');
        d.type = 'button';
        d.className = 'comic-dot' + (idx === state.frameIdx ? ' is-current' : '');
        d.setAttribute('aria-label', `Go to frame ${idx + 1}`);
        d.textContent = String(idx + 1);
        d.addEventListener('click', () => {
          state.frameIdx = idx;
          resetFramePacing();
          render();
        });
        dots.appendChild(d);
      });

      const nextBtn = document.createElement('button');
      nextBtn.type = 'button';
      nextBtn.className = 'btn primary';
      if (isLast) {
        nextBtn.textContent = 'Replay from Frame 1';
        nextBtn.addEventListener('click', () => {
          state.frameIdx = 0;
          resetFramePacing();
          render();
        });
      } else {
        nextBtn.textContent = 'Next frame →';
        nextBtn.addEventListener('click', stepNext);
      }

      nav.appendChild(prevBtn);
      nav.appendChild(dots);
      nav.appendChild(nextBtn);
      deck.appendChild(nav);
      root.appendChild(deck);
    } else {
      const grid = document.createElement('div');
      grid.className = 'comic-strip-grid';
      frames.forEach((f, idx) => {
        const cell = document.createElement('div');
        cell.className = 'comic-grid-cell';
        engine.renderFrame(cell, f, catalog, { maxBeat: 99, frameNumber: String(idx + 1) });
        grid.appendChild(cell);
      });
      root.appendChild(grid);
    }

    // 4. Companion Takeaway Note below strip
    if (comic.articleNote) {
      const note = document.createElement('section');
      note.className = 'comic-companion';
      const nh = document.createElement('h3');
      nh.textContent = 'The real-world idea behind this strip';
      const np = document.createElement('p');
      np.textContent = comic.articleNote;
      note.appendChild(nh);
      note.appendChild(np);
      if (comic.articleLink) {
        const link = document.createElement('a');
        link.className = 'btn ghost';
        link.href = comic.articleLink;
        link.textContent = 'Explore alternative models →';
        note.appendChild(link);
      }
      root.appendChild(note);
    }
  }

  // Keyboard navigation
  window.addEventListener('keydown', e => {
    if (state.view !== 'player') return;
    if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    if (e.key === 'ArrowRight' || e.key === ' ') {
      e.preventDefault();
      stepNext();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      stepPrev();
    }
  });

  // Merge newly published Official strips from D1 live without requiring a rebuild
  async function loadOfficialFromApi() {
    try {
      const res = await fetch('/api/studio/comics?scope=official', { headers: { accept: 'application/json' } });
      if (!res.ok) return;
      const data = await res.json();
      if (!data || !Array.isArray(data.comics) || !data.comics.length) return;
      let added = false;
      for (const c of data.comics) {
        if (!c || !c.id || !Array.isArray(c.frames) || !c.frames.length) continue;
        const existingIdx = comics.findIndex(x => x.id === c.id);
        if (existingIdx >= 0) {
          comics[existingIdx] = c;
          added = true;
        } else {
          comics.unshift(c);
          added = true;
        }
      }
      if (added) {
        if (requested) {
          const foundIdx = comics.findIndex(c => c.id === requested);
          if (foundIdx >= 0) state.comicIdx = foundIdx;
        }
        render();
      }
    } catch (err) {
      console.info('Official comics API not active locally:', err && err.message ? err.message : err);
    }
  }

  // Wire Certifiable Media Reader Feedback form (/feedback)
  const fbForm = document.getElementById('comic-feedback-form');
  const fbOpened = document.getElementById('feedback-opened-at');
  const fbStatus = document.getElementById('comic-feedback-status');
  if (fbOpened) fbOpened.value = String(Date.now());
  if (params.get('feedback') === 'sent' && fbStatus) {
    fbStatus.textContent = 'Thanks for sending your note!';
  }
  if (fbForm) {
    fbForm.addEventListener('submit', async e => {
      e.preventDefault();
      const btn = fbForm.querySelector('button[type="submit"]');
      if (btn) btn.disabled = true;
      if (fbStatus) fbStatus.textContent = 'Sending…';
      try {
        const comic = currentComic();
        const actionUrl = `/feedback?page=${encodeURIComponent('/comics/?strip=' + (comic ? comic.id : ''))}`;
        const fd = new FormData(fbForm);
        const res = await fetch(actionUrl, {
          method: 'POST',
          headers: { accept: 'application/json' },
          body: fd,
        });
        const data = await res.json().catch(() => ({ ok: false }));
        if (res.ok && data.ok) {
          fbForm.reset();
          if (fbOpened) fbOpened.value = String(Date.now());
          if (fbStatus) fbStatus.textContent = 'Thanks — your note has been sent!';
        } else {
          if (fbStatus) fbStatus.textContent = 'Could not send right now. Please try again shortly.';
        }
      } catch (err) {
        console.error('Feedback submit failed:', err);
        if (fbStatus) fbStatus.textContent = 'Network error sending feedback. Please try again.';
      } finally {
        if (btn) btn.disabled = false;
      }
    });
  }

  render();
  loadOfficialFromApi();
})();
