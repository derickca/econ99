// Shared layer-by-layer HTML/SVG comic renderer and PNG strip exporter for Econ99 ("No Charge").
// Uses a two-pass unified SVG balloon+tail renderer so speech bubbles have ZERO intersection seam.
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

  // Draws unified two-pass SVG speech balloons (outline pass + fill pass) matching the exact
  // rendered HTML bubble boxes so tail + bubble fuse seamlessly with ZERO intersection line.
  function syncBubblesSvg(stage, frame, catalog, maxBeat) {
    const svg = stage && stage.querySelector('.comic-tails-svg');
    if (!svg) return;
    const svgNS = 'http://www.w3.org/2000/svg';
    const stageRect = stage.getBoundingClientRect();
    const sw = stageRect.width || 600;
    const sh = stageRect.height || 600;
    const limit = maxBeat == null ? 99 : maxBeat;

    svg.innerHTML = '';
    const bubbles = (Array.isArray(frame.bubbles) ? frame.bubbles : [])
      .filter(b => (b.beat == null ? 1 : b.beat) <= limit);

    for (const b of bubbles) {
      const sp = speakerAccent(catalog, b.speaker);
      const style = b.style || 'speech';
      const fill = style === 'caption' ? '#F3ECDA' : sp.fill;
      const boxEl = stage.querySelector(`.comic-bubble[data-bubble-id="${CSS.escape(b.id)}"]`);

      let x, y, w, h;
      if (boxEl && stageRect.width > 0) {
        const r = boxEl.getBoundingClientRect();
        x = ((r.left - stageRect.left) / sw) * 100;
        y = ((r.top - stageRect.top) / sh) * 100;
        w = (r.width / sw) * 100;
        h = (r.height / sh) * 100;
      } else {
        w = clamp(b.w == null ? 46 : b.w, 20, 88);
        h = 12;
        x = clamp(b.x, 5, 95) - w / 2;
        y = clamp(b.y, 4, 92) - h / 2;
      }
      const cx = x + w / 2;
      const cy = y + h / 2;
      const rx = style === 'caption' ? 1.4 : (style === 'thought' ? 4.8 : 3.2);

      // Compute tail triangle points if speech/whisper
      let tailPts = null;
      let thoughtDots = null;
      if (style !== 'caption' && b.tailX != null && b.tailY != null) {
        const tx = clamp(b.tailX, 2, 98);
        const ty = clamp(b.tailY, 2, 98);
        if (style === 'thought') {
          thoughtDots = [[0.48, 1.45], [0.72, 1.0], [0.90, 0.62]].map(([frac, rad]) => ({
            cx: cx + (tx - cx) * frac,
            cy: cy + (ty - cy) * frac,
            r: rad,
          }));
        } else {
          const dx = tx - cx;
          const dy = ty - cy;
          const len = Math.hypot(dx, dy) || 1;
          const px = (-dy / len) * 2.4;
          const py = (dx / len) * 2.4;
          tailPts = `${(cx + px).toFixed(2)},${(cy + py).toFixed(2)} ${(cx - px).toFixed(2)},${(cy - py).toFixed(2)} ${tx.toFixed(2)},${ty.toFixed(2)}`;
        }
      }

      const g = document.createElementNS(svgNS, 'g');
      const dash = style === 'whisper' ? '1.8 1.2' : null;

      // Pass 1: Outer ink stroke (double-width because Pass 2 fills over the inner half cleanly!)
      if (tailPts) {
        const p1 = document.createElementNS(svgNS, 'polygon');
        p1.setAttribute('points', tailPts);
        p1.setAttribute('fill', '#1F2925');
        p1.setAttribute('stroke', '#1F2925');
        p1.setAttribute('stroke-width', '1.15');
        p1.setAttribute('stroke-linejoin', 'round');
        if (dash) p1.setAttribute('stroke-dasharray', dash);
        g.appendChild(p1);
      }
      if (thoughtDots) {
        for (const d of thoughtDots) {
          const c = document.createElementNS(svgNS, 'circle');
          c.setAttribute('cx', d.cx.toFixed(2));
          c.setAttribute('cy', d.cy.toFixed(2));
          c.setAttribute('r', String(d.r));
          c.setAttribute('fill', fill);
          c.setAttribute('stroke', '#1F2925');
          c.setAttribute('stroke-width', '0.58');
          g.appendChild(c);
        }
      }

      const r1 = document.createElementNS(svgNS, 'rect');
      r1.setAttribute('x', x.toFixed(2));
      r1.setAttribute('y', y.toFixed(2));
      r1.setAttribute('width', w.toFixed(2));
      r1.setAttribute('height', h.toFixed(2));
      r1.setAttribute('rx', String(rx));
      r1.setAttribute('ry', String(rx));
      r1.setAttribute('fill', fill);
      r1.setAttribute('stroke', '#1F2925');
      r1.setAttribute('stroke-width', '1.15');
      if (dash) r1.setAttribute('stroke-dasharray', dash);
      g.appendChild(r1);

      // Pass 2: Seamless interior fill (covers the inner stroke seam where tail meets bubble!)
      if (tailPts) {
        const p2 = document.createElementNS(svgNS, 'polygon');
        p2.setAttribute('points', tailPts);
        p2.setAttribute('fill', fill);
        p2.setAttribute('stroke', 'none');
        g.appendChild(p2);
      }
      const r2 = document.createElementNS(svgNS, 'rect');
      r2.setAttribute('x', x.toFixed(2));
      r2.setAttribute('y', y.toFixed(2));
      r2.setAttribute('width', w.toFixed(2));
      r2.setAttribute('height', h.toFixed(2));
      r2.setAttribute('rx', String(rx));
      r2.setAttribute('ry', String(rx));
      r2.setAttribute('fill', fill);
      r2.setAttribute('stroke', 'none');
      g.appendChild(r2);

      svg.appendChild(g);
    }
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

    // 3. Seamless Unified SVG Speech Balloons + Tails overlay
    const bubbles = (Array.isArray(frame.bubbles) ? frame.bubbles : [])
      .filter(b => (b.beat == null ? 1 : b.beat) <= maxBeat);

    const svgNS = 'http://www.w3.org/2000/svg';
    const tailSvg = document.createElementNS(svgNS, 'svg');
    tailSvg.setAttribute('class', 'comic-tails-svg');
    tailSvg.setAttribute('viewBox', '0 0 100 100');
    tailSvg.setAttribute('preserveAspectRatio', 'none');
    tailSvg.setAttribute('aria-hidden', 'true');
    stage.appendChild(tailSvg);

    // 4. Accessible HTML Speech Text Layer (transparent box; SVG draws seamless balloon underneath!)
    const bubblesWrap = document.createElement('div');
    bubblesWrap.className = 'comic-bubbles';
    for (const b of bubbles) {
      const isSelected = interactive && options.selectedKind === 'bubble' && options.selectedId === b.id;
      const box = document.createElement('div');
      box.className = `comic-bubble style-${b.style || 'speech'}${isSelected ? ' is-selected' : ''}`;
      box.setAttribute('data-bubble-id', b.id);
      box.style.left = `${clamp(b.x, 5, 95)}%`;
      box.style.top = `${clamp(b.y, 4, 92)}%`;
      box.style.width = `${clamp(b.w == null ? 46 : b.w, 20, 88)}%`;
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

    if (options.frameNumber) {
      const num = document.createElement('span');
      num.className = 'comic-panel-num';
      num.setAttribute('aria-hidden', 'true');
      num.textContent = String(options.frameNumber);
      stage.appendChild(num);
    }

    containerEl.appendChild(stage);
    // Measure actual text boxes and draw seamless SVG balloons immediately (and again after fonts/layout settle)
    syncBubblesSvg(stage, frame, catalog, maxBeat);
    if (typeof window !== 'undefined' && window.requestAnimationFrame) {
      window.requestAnimationFrame(() => syncBubblesSvg(stage, frame, catalog, maxBeat));
    }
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

    ctx.fillStyle = '#FBF8F1';
    ctx.fillRect(ox, oy, size, size);

    // 1. Background scene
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

    // 3. Seamless Two-Pass Speech Bubbles (zero seam line where tail meets bubble!)
    const bubbles = Array.isArray(frame.bubbles) ? frame.bubbles : [];
    const fontPx = Math.round(size * 0.036);
    const lineH = Math.round(fontPx * 1.24);
    ctx.font = `700 ${fontPx}px "Plus Jakarta Sans", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (const b of bubbles) {
      const sp = speakerAccent(catalog, b.speaker);
      const style = b.style || 'speech';
      const fill = style === 'caption' ? '#F3ECDA' : sp.fill;
      const bx = ox + (clamp(b.x, 5, 95) / 100) * size;
      const by = oy + (clamp(b.y, 4, 92) / 100) * size;
      const maxW = (clamp(b.w == null ? 46 : b.w, 20, 88) / 100) * size;
      const padX = size * 0.026;
      const padY = size * 0.018;
      const lines = wrapLines(ctx, b.text, maxW - padX * 2);
      const boxH = lines.length * lineH + padY * 2;
      const boxX = bx - maxW / 2;
      const boxY = by - boxH / 2;
      const rad = style === 'caption' ? 8 : (style === 'thought' ? 24 : 16);
      const strokeW = Math.max(2.5, size * 0.005);

      let tail = null;
      if (style !== 'caption' && b.tailX != null && b.tailY != null) {
        const tx = ox + (clamp(b.tailX, 2, 98) / 100) * size;
        const ty = oy + (clamp(b.tailY, 2, 98) / 100) * size;
        if (style === 'thought') {
          for (const [frac, r] of [[0.48, size * 0.014], [0.72, size * 0.01], [0.90, size * 0.006]]) {
            ctx.beginPath();
            ctx.arc(bx + (tx - bx) * frac, by + (ty - by) * frac, r, 0, Math.PI * 2);
            ctx.fillStyle = fill;
            ctx.fill();
            ctx.lineWidth = strokeW;
            ctx.strokeStyle = '#1F2925';
            ctx.stroke();
          }
        } else {
          const dx = tx - bx;
          const dy = ty - by;
          const len = Math.hypot(dx, dy) || 1;
          tail = {
            ax: bx + (-dy / len) * size * 0.022,
            ay: by + (dx / len) * size * 0.022,
            bx: bx - (-dy / len) * size * 0.022,
            by: by - (dx / len) * size * 0.022,
            tx, ty,
          };
        }
      }

      // Pass 1: Stroke tail + bubble outline (double width so Pass 2 cleans the interior)
      ctx.save();
      ctx.strokeStyle = '#1F2925';
      ctx.lineWidth = strokeW * 2;
      ctx.lineJoin = 'round';
      if (style === 'whisper') ctx.setLineDash([8, 5]);
      if (tail) {
        ctx.beginPath();
        ctx.moveTo(tail.ax, tail.ay);
        ctx.lineTo(tail.bx, tail.by);
        ctx.lineTo(tail.tx, tail.ty);
        ctx.closePath();
        ctx.stroke();
      }
      drawRoundedRect(ctx, boxX, boxY, maxW, boxH, rad);
      ctx.stroke();
      ctx.restore();

      // Pass 2: Seamless interior fill (erases intersection seam!)
      ctx.fillStyle = fill;
      if (tail) {
        ctx.beginPath();
        ctx.moveTo(tail.ax, tail.ay);
        ctx.lineTo(tail.bx, tail.by);
        ctx.lineTo(tail.tx, tail.ty);
        ctx.closePath();
        ctx.fill();
      }
      drawRoundedRect(ctx, boxX, boxY, maxW, boxH, rad);
      ctx.fill();

      // Text
      ctx.fillStyle = '#1F2925';
      const startY = boxY + padY + lineH / 2;
      for (let li = 0; li < lines.length; li++) {
        ctx.fillText(lines[li], bx, startY + li * lineH);
      }
    }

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
    syncBubblesSvg,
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
