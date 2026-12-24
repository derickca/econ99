// Shared layer-by-layer HTML/SVG comic renderer and PNG strip exporter for Econ99 ("No Charge").
// Used by both the public Frame-by-Frame Player (/comics/) and the Visual Studio Editor (/studio/).
(function () {
  'use strict';

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function clamp(v, lo, hi) {
    const n = Number(v);
    if (!Number.isFinite(n)) return lo;
    return Math.min(hi, Math.max(lo, n));
  }

  function findScene(catalog, sceneId) {
    return (catalog.scenes || []).find(s => s.id === sceneId) || (catalog.scenes || [])[0] || null;
  }

  function findCharacter(catalog, charId) {
    return (catalog.characters || []).find(c => c.id === charId) || null;
  }

  function findPose(charObj, poseId) {
    if (!charObj) return null;
    return (charObj.poses || []).find(p => p.id === poseId) || (charObj.poses || [])[0] || null;
  }

  function findForeground(catalog, assetId) {
    return (catalog.foregrounds || []).find(f => f.id === assetId) || null;
  }

  function findProp(catalog, assetId) {
    return (catalog.props || []).find(p => p.id === assetId) || null;
  }

  function resolveLayerMedia(layer, catalog) {
    if (layer.kind === 'character') {
      const ch = findCharacter(catalog, layer.char);
      const pose = findPose(ch, layer.pose);
      return {
        url: pose ? pose.url : '',
        label: ch ? `${ch.name} (${pose ? pose.label : layer.pose})` : layer.char,
        baseHeightPct: ch ? ch.defaultHeightPct : 58,
        anchor: 'bottom',
      };
    }
    if (layer.kind === 'foreground') {
      const fg = findForeground(catalog, layer.asset);
      return {
        url: fg ? fg.url : '',
        label: fg ? fg.name : layer.asset,
        baseWidthPct: 100,
        anchor: 'bottom',
      };
    }
    const prop = findProp(catalog, layer.asset);
    return {
      url: prop ? prop.url : '',
      label: prop ? prop.name : layer.asset,
      baseHeightPct: prop ? prop.defaultHeightPct : 16,
      anchor: 'center',
    };
  }

  function speakerAccent(catalog, speakerId) {
    const ch = findCharacter(catalog, speakerId);
    return ch ? { fill: ch.bubbleColor || '#FFFDF9', accent: ch.accent || '#1F2925', name: ch.name } : { fill: '#FFFDF9', accent: '#1F2925', name: '' };
  }

  function wrapLines(ctx, text, maxWidth) {
    const words = String(text || '').trim().split(/\s+/).filter(Boolean);
    if (!words.length) return [''];
    const lines = [];
    let cur = words[0];
    for (let i = 1; i < words.length; i++) {
      const test = cur + ' ' + words[i];
      if (ctx.measureText(test).width <= maxWidth) {
        cur = test;
      } else {
        lines.push(cur);
        cur = words[i];
      }
    }
    lines.push(cur);
    return lines;
  }

  function getCamera(frame, scene) {
    const def = (scene && scene.defaultCamera) || { zoom: 1, panX: 50, panY: 50, flipX: false };
    const cam = frame.camera || {};
    return {
      zoom: clamp(cam.zoom == null ? def.zoom : cam.zoom, 1.0, 2.5),
      panX: clamp(cam.panX == null ? def.panX : cam.panX, 0, 100),
      panY: clamp(cam.panY == null ? def.panY : cam.panY, 0, 100),
      flipX: Boolean(cam.flipX),
    };
  }

  // Renders one layered comic frame into containerEl.
  // opts: { maxBeat, selectedId, selectedKind, interactive, frameNumber }
  function renderFrame(containerEl, frame, catalog, opts) {
    const options = opts || {};
    const maxBeat = options.maxBeat == null ? 99 : options.maxBeat;
    const interactive = Boolean(options.interactive);
    const scene = findScene(catalog, frame.scene);
    const cam = getCamera(frame, scene);

    containerEl.innerHTML = '';
    const stage = document.createElement('div');
    stage.className = 'comic-stage' + (interactive ? ' is-editor-stage' : '');
    stage.setAttribute('data-frame-id', frame.id || '');

    // 1. Background Scene Plate with smooth pan/zoom/flip
    const bgWrap = document.createElement('div');
    bgWrap.className = 'comic-bg-wrap';
    if (scene && scene.url) {
      const bgImg = document.createElement('img');
      bgImg.className = 'comic-bg-img';
      bgImg.src = scene.url;
      bgImg.alt = scene.name || 'Comic scene background';
      bgImg.draggable = false;
      bgImg.style.objectPosition = `${cam.panX}% ${cam.panY}%`;
      const tx = cam.flipX ? -1 : 1;
      bgImg.style.transformOrigin = `${cam.panX}% ${cam.panY}%`;
      bgImg.style.transform = `scale(${(cam.zoom * tx).toFixed(3)}, ${cam.zoom.toFixed(3)})`;
      bgWrap.appendChild(bgImg);
    }
    stage.appendChild(bgWrap);

    // 2. Ordered Entity Layers (characters, foreground furniture overlays, props)
    const layersWrap = document.createElement('div');
    layersWrap.className = 'comic-layers';
    const layers = Array.isArray(frame.layers) ? frame.layers : [];
    for (let i = 0; i < layers.length; i++) {
      const layer = layers[i];
      const media = resolveLayerMedia(layer, catalog);
      if (!media.url) continue;

      const el = document.createElement('div');
      const isSelected = interactive && options.selectedKind === 'layer' && options.selectedId === layer.id;
      el.className = `comic-layer kind-${layer.kind}${isSelected ? ' is-selected' : ''}`;
      el.setAttribute('data-layer-id', layer.id);
      el.setAttribute('data-layer-kind', layer.kind);
      el.style.zIndex = String(10 + i);
      el.style.left = `${clamp(layer.x, -20, 120)}%`;
      el.style.top = `${clamp(layer.y, -10, 125)}%`;

      const sc = clamp(layer.scale == null ? 1 : layer.scale, 0.2, 2.5);
      const rot = Number(layer.rotation || 0);
      const flip = layer.flipX ? -1 : 1;

      if (media.anchor === 'bottom') {
        if (layer.kind === 'foreground') {
          el.style.width = `${(media.baseWidthPct * sc).toFixed(2)}%`;
          el.style.transform = `translate(-50%, -100%) rotate(${rot}deg)`;
        } else {
          el.style.height = `${(media.baseHeightPct * sc).toFixed(2)}%`;
          el.style.transform = `translate(-50%, -100%) rotate(${rot}deg)`;
        }
      } else {
        el.style.height = `${(media.baseHeightPct * sc).toFixed(2)}%`;
        el.style.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
      }

      if (layer.shadow) {
        const sh = document.createElement('div');
        sh.className = 'comic-ground-shadow';
        el.appendChild(sh);
      }

      const img = document.createElement('img');
      img.className = 'comic-sprite-img';
      img.src = media.url;
      img.alt = media.label;
      img.draggable = false;
      if (flip < 0) img.style.transform = 'scaleX(-1)';
      el.appendChild(img);

      layersWrap.appendChild(el);
    }
    stage.appendChild(layersWrap);

    // 3. Vector Speech Tails SVG overlay (100x100 viewBox matching percentage coordinates)
    const bubbles = (Array.isArray(frame.bubbles) ? frame.bubbles : [])
      .filter(b => (b.beat == null ? 1 : b.beat) <= maxBeat);

    const svgNS = 'http://www.w3.org/2000/svg';
    const tailSvg = document.createElementNS(svgNS, 'svg');
    tailSvg.setAttribute('class', 'comic-tails-svg');
    tailSvg.setAttribute('viewBox', '0 0 100 100');
    tailSvg.setAttribute('preserveAspectRatio', 'none');
    tailSvg.setAttribute('aria-hidden', 'true');

    for (const b of bubbles) {
      if (b.style === 'caption' || b.tailX == null || b.tailY == null) continue;
      const bx = clamp(b.x, 5, 95);
      const by = clamp(b.y, 4, 92);
      const tx = clamp(b.tailX, 2, 98);
      const ty = clamp(b.tailY, 2, 98);
      const sp = speakerAccent(catalog, b.speaker);

      if (b.style === 'thought') {
        for (const [frac, r] of [[0.42, 1.5], [0.68, 1.05], [0.88, 0.65]]) {
          const c = document.createElementNS(svgNS, 'circle');
          c.setAttribute('cx', (bx + (tx - bx) * frac).toFixed(2));
          c.setAttribute('cy', (by + (ty - by) * frac).toFixed(2));
          c.setAttribute('r', String(r));
          c.setAttribute('fill', sp.fill);
          c.setAttribute('stroke', '#1F2925');
          c.setAttribute('stroke-width', '0.55');
          tailSvg.appendChild(c);
        }
      } else {
        const dx = tx - bx;
        const dy = ty - by;
        const len = Math.hypot(dx, dy) || 1;
        const px = (-dy / len) * 2.2;
        const py = (dx / len) * 2.2;
        const baseX = bx + (dx / len) * 2;
        const baseY = by + (dy / len) * 2;
        const poly = document.createElementNS(svgNS, 'polygon');
        poly.setAttribute(
          'points',
          `${(baseX + px).toFixed(2)},${(baseY + py).toFixed(2)} ${(baseX - px).toFixed(2)},${(baseY - py).toFixed(2)} ${tx.toFixed(2)},${ty.toFixed(2)}`
        );
        poly.setAttribute('fill', sp.fill);
        poly.setAttribute('stroke', '#1F2925');
        poly.setAttribute('stroke-width', '0.65');
        poly.setAttribute('stroke-linejoin', 'round');
        tailSvg.appendChild(poly);
      }
    }
    stage.appendChild(tailSvg);

    // 4. Crisp HTML Speech Bubbles (accessible text, zero pixelation)
    const bubblesWrap = document.createElement('div');
    bubblesWrap.className = 'comic-bubbles';
    for (const b of bubbles) {
      const sp = speakerAccent(catalog, b.speaker);
      const isSelected = interactive && options.selectedKind === 'bubble' && options.selectedId === b.id;
      const box = document.createElement('div');
      box.className = `comic-bubble style-${b.style || 'speech'}${isSelected ? ' is-selected' : ''}`;
      box.setAttribute('data-bubble-id', b.id);
      box.style.left = `${clamp(b.x, 5, 95)}%`;
      box.style.top = `${clamp(b.y, 4, 92)}%`;
      box.style.width = `${clamp(b.w == null ? 46 : b.w, 20, 88)}%`;
      if (b.style !== 'caption') {
        box.style.backgroundColor = sp.fill;
      }
      box.innerHTML = `<span class="comic-bubble-text">${escHtml(b.text)}</span>`;
      bubblesWrap.appendChild(box);

      if (interactive && isSelected && b.style !== 'caption' && b.tailX != null && b.tailY != null) {
        const handle = document.createElement('button');
        handle.type = 'button';
        handle.className = 'comic-tail-handle';
        handle.setAttribute('data-tail-for', b.id);
        handle.setAttribute('aria-label', 'Drag speech bubble tail pointer');
        handle.style.left = `${clamp(b.tailX, 2, 98)}%`;
        handle.style.top = `${clamp(b.tailY, 2, 98)}%`;
        bubblesWrap.appendChild(handle);
      }
    }
    stage.appendChild(bubblesWrap);

    // Optional subtle panel badge
    if (options.frameNumber) {
      const num = document.createElement('span');
      num.className = 'comic-panel-num';
      num.setAttribute('aria-hidden', 'true');
      num.textContent = String(options.frameNumber);
      stage.appendChild(num);
    }

    containerEl.appendChild(stage);
    return stage;
  }

  function loadImage(url) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => reject(new Error(`Failed to load comic asset: ${url}`));
      img.src = url;
    });
  }

  function drawRoundedRect(ctx, x, y, w, h, r) {
    const rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  async function drawFrameToCanvas(ctx, frame, catalog, ox, oy, size) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(ox, oy, size, size);
    ctx.clip();

    // Base warm paper fill
    ctx.fillStyle = '#FBF8F1';
    ctx.fillRect(ox, oy, size, size);

    // 1. Background scene with pan/zoom/flip (object-fit: cover math)
    const scene = findScene(catalog, frame.scene);
    const cam = getCamera(frame, scene);
    if (scene && scene.url) {
      const bgImg = await loadImage(scene.url);
      const coverScale = Math.max(size / bgImg.naturalWidth, size / bgImg.naturalHeight);
      const drawW = bgImg.naturalWidth * coverScale;
      const drawH = bgImg.naturalHeight * coverScale;
      const baseLeft = -(drawW - size) * (cam.panX / 100);
      const baseTop = -(drawH - size) * (cam.panY / 100);

      ctx.save();
      const pivotX = ox + (cam.panX / 100) * size;
      const pivotY = oy + (cam.panY / 100) * size;
      ctx.translate(pivotX, pivotY);
      ctx.scale(cam.zoom * (cam.flipX ? -1 : 1), cam.zoom);
      ctx.translate(-pivotX, -pivotY);
      ctx.drawImage(bgImg, ox + baseLeft, oy + baseTop, drawW, drawH);
      ctx.restore();
    }

    // 2. Layers
    const layers = Array.isArray(frame.layers) ? frame.layers : [];
    for (const layer of layers) {
      const media = resolveLayerMedia(layer, catalog);
      if (!media.url) continue;
      const img = await loadImage(media.url);
      const sc = clamp(layer.scale == null ? 1 : layer.scale, 0.2, 2.5);
      const rot = (Number(layer.rotation || 0) * Math.PI) / 180;
      const cx = ox + (clamp(layer.x, -20, 120) / 100) * size;
      const cy = oy + (clamp(layer.y, -10, 125) / 100) * size;

      let w, h;
      if (layer.kind === 'foreground') {
        w = (media.baseWidthPct / 100) * size * sc;
        h = (img.naturalHeight / img.naturalWidth) * w;
      } else {
        h = (media.baseHeightPct / 100) * size * sc;
        w = (img.naturalWidth / img.naturalHeight) * h;
      }

      if (layer.shadow) {
        ctx.save();
        ctx.fillStyle = 'rgba(31, 41, 37, 0.16)';
        ctx.beginPath();
        ctx.ellipse(cx, cy - h * 0.02, w * 0.36, Math.max(4, size * 0.012), 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      ctx.save();
      ctx.translate(cx, media.anchor === 'bottom' ? cy - h / 2 : cy);
      if (rot) ctx.rotate(rot);
      if (layer.flipX) ctx.scale(-1, 1);
      ctx.drawImage(img, -w / 2, -h / 2, w, h);
      ctx.restore();
    }

    // 3. Speech Bubbles
    const bubbles = Array.isArray(frame.bubbles) ? frame.bubbles : [];
    const fontPx = Math.round(size * 0.036);
    const lineH = Math.round(fontPx * 1.24);
    ctx.font = `700 ${fontPx}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const b of bubbles) {
      const sp = speakerAccent(catalog, b.speaker);
      const bx = ox + (clamp(b.x, 5, 95) / 100) * size;
      const by = oy + (clamp(b.y, 4, 92) / 100) * size;
      const maxW = (clamp(b.w == null ? 46 : b.w, 20, 88) / 100) * size;
      const padX = size * 0.026;
      const padY = size * 0.018;
      const lines = wrapLines(ctx, b.text, maxW - padX * 2);
      const boxH = lines.length * lineH + padY * 2;
      const boxX = bx - maxW / 2;
      const boxY = by - boxH / 2;

      if (b.style !== 'caption' && b.tailX != null && b.tailY != null) {
        const tx = ox + (clamp(b.tailX, 2, 98) / 100) * size;
        const ty = oy + (clamp(b.tailY, 2, 98) / 100) * size;
        if (b.style === 'thought') {
          for (const [frac, r] of [[0.42, size * 0.014], [0.68, size * 0.01], [0.88, size * 0.006]]) {
            ctx.beginPath();
            ctx.arc(bx + (tx - bx) * frac, by + (ty - by) * frac, r, 0, Math.PI * 2);
            ctx.fillStyle = sp.fill;
            ctx.fill();
            ctx.lineWidth = Math.max(2, size * 0.004);
            ctx.strokeStyle = '#1F2925';
            ctx.stroke();
          }
        } else {
          const dx = tx - bx;
          const dy = ty - by;
          const len = Math.hypot(dx, dy) || 1;
          const px = (-dy / len) * size * 0.02;
          const py = (dx / len) * size * 0.02;
          ctx.beginPath();
          ctx.moveTo(bx + px, by + py);
          ctx.lineTo(bx - px, by - py);
          ctx.lineTo(tx, ty);
          ctx.closePath();
          ctx.fillStyle = sp.fill;
          ctx.fill();
          ctx.lineWidth = Math.max(2, size * 0.0045);
          ctx.strokeStyle = '#1F2925';
          ctx.stroke();
        }
      }

      drawRoundedRect(ctx, boxX, boxY, maxW, boxH, b.style === 'caption' ? 8 : 16);
      ctx.fillStyle = b.style === 'caption' ? '#F3ECDA' : sp.fill;
      ctx.fill();
      ctx.lineWidth = Math.max(2, size * 0.0045);
      ctx.strokeStyle = '#1F2925';
      ctx.stroke();

      ctx.fillStyle = '#1F2925';
      const startY = boxY + padY + lineH / 2;
      for (let li = 0; li < lines.length; li++) {
        ctx.fillText(lines[li], bx, startY + li * lineH);
      }
    }

    // Crisp panel border
    ctx.strokeStyle = '#1F2925';
    ctx.lineWidth = Math.max(3, size * 0.006);
    ctx.strokeRect(ox + 1.5, oy + 1.5, size - 3, size - 3);
    ctx.restore();
  }

  async function exportStripPng(comic, catalog, opts) {
    const frames = Array.isArray(comic.frames) ? comic.frames : [];
    if (!frames.length) throw new Error('Comic has no frames to export.');
    const layout = (opts && opts.layout) || (frames.length <= 4 ? 'row' : 'grid');
    const panelSize = 560;
    const gap = 18;
    const pad = 26;
    const headerH = 56;
    const footerH = 34;

    const cols = layout === 'row' ? frames.length : Math.min(2, frames.length);
    const rows = Math.ceil(frames.length / cols);
    const width = pad * 2 + cols * panelSize + (cols - 1) * gap;
    const height = pad * 2 + headerH + rows * panelSize + (rows - 1) * gap + footerH;

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#FBF8F1';
    ctx.fillRect(0, 0, width, height);

    // Header
    ctx.fillStyle = '#1F2925';
    ctx.font = '700 26px Fraunces, Georgia, serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(`NO CHARGE — ${comic.title || 'Untitled'}`, pad, pad + 20);

    ctx.fillStyle = '#4E5C64';
    ctx.font = '600 16px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('econ99.certifiable.media/comics', width - pad, pad + 20);

    for (let i = 0; i < frames.length; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      const ox = pad + c * (panelSize + gap);
      const oy = pad + headerH + r * (panelSize + gap);
      await drawFrameToCanvas(ctx, frames[i], catalog, ox, oy, panelSize);
    }

    ctx.fillStyle = '#4E5C64';
    ctx.font = '600 15px "Plus Jakarta Sans", system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Open Source Comic · By ${comic.author || 'No Charge Studio'}`, pad, height - pad + 4);

    return new Promise((resolve, reject) => {
      canvas.toBlob(blob => {
        if (!blob) return reject(new Error('Could not encode PNG blob.'));
        resolve(blob);
      }, 'image/png');
    });
  }

  window.Econ99ComicEngine = {
    renderFrame,
    exportStripPng,
    findScene,
    findCharacter,
    findPose,
    findForeground,
    findProp,
    resolveLayerMedia,
    getCamera,
    clamp,
  };
})();
