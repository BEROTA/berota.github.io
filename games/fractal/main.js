// Fractal viewer: WebGL2 (float32) while the pixel size allows it, CPU workers (float64) for deeper zoom.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const cv = $('view'), ctx = cv.getContext('2d', { alpha: false });
  const box = $('viewBox'), hud = $('hud'), panel = $('panel');
  const DPR = Math.min(2, window.devicePixelRatio || 1);
  const H0 = 3;                          // view height counted as ×1
  const MHOME = [-0.65, 0, 3];
  const JHOME = [0, 0, 3];
  const GPU_MIN = 4e-7;                 // smallest pixel size (relative to |center|) drawn in float32
  const CPU_MIN = 4e-15;                 // smallest pixel size (relative to |center|) drawn in float64
  const NW = Math.min(8, Math.max(2, navigator.hardwareConcurrency || 4));

  const PRESETS = [
    { label: 'マンデルブロー', f: 'z^2 + c', z0: '0', v: MHOME },
    { label: '3 乗', f: 'z^3 + c', z0: '0', v: [0, 0, 3] },
    { label: 'トリコーン', f: 'conj(z)^2 + c', z0: '0', v: [-0.3, 0, 3.6] },
    { label: 'バーニングシップ', f: '(abs(re(z)) + i*abs(im(z)))^2 + c', z0: '0', v: [-0.45, -0.5, 3.4] },
    { label: 'ロジスティック', f: 'c*z*(1 - z)', z0: '0.5', v: [1, 0, 3.6] },
    { label: 'sin', f: 'c*sin(z)', z0: 'pi/2', v: [0, 0, 7] },
    { label: 'exp', f: 'exp(z) + c', z0: '0', v: [0.6, 0, 5] },
    { label: 'マグネット', f: '((z^2 + c - 1)/(2z + c - 2))^2', z0: '0', v: [1.6, 0, 6] },
    { label: 'ジュリア（ウサギ）', f: 'z^2 + c', z0: '0', j: [-0.123, 0.745], v: JHOME },
    { label: 'ジュリア（デンドライト）', f: 'z^2 + c', z0: '0', j: [0, 1], v: JHOME },
    { label: 'ジュリア（渦）', f: 'z^2 + c', z0: '0', j: [-0.8, 0.156], v: JHOME },
  ];

  const PALS = [
    { label: '青と金', stops: [[0, '#000764'], [0.16, '#206bcb'], [0.42, '#edffff'], [0.6425, '#ffaa00'], [0.8575, '#000200'], [1, '#000764']] },
    { label: '炎', stops: [[0, '#0a0000'], [0.25, '#8a1000'], [0.5, '#ff6a00'], [0.7, '#ffd23f'], [0.85, '#fff6d0'], [1, '#0a0000']] },
    { label: '海', stops: [[0, '#00101e'], [0.3, '#00506e'], [0.55, '#2ec4c4'], [0.75, '#e0fff8'], [1, '#00101e']] },
    { label: '虹', hue: true },
    { label: '白黒', stops: [[0, '#000000'], [0.5, '#ffffff'], [1, '#000000']] },
  ];

  const S = { f: 'z^2 + c', z0: '0', julia: false, k: [-0.8, 0.156], x: MHOME[0], y: MHOME[1], h: MHOME[2], max: 300, pal: 0, per: 40, off: 0 };
  let homeM = MHOME.slice(), savedM = null;
  let compiled = null, atLimit = false, hover = null, mode = '';

  // ---------------------------------------------------------------- WebGL2
  let gl = null, glc = null, glProg = null, U = null, palTex = null;
  try {
    glc = document.createElement('canvas');
    gl = glc.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: false, powerPreference: 'high-performance' });
  } catch (e) { gl = null; }
  if (gl) {
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    palTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, palTex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    glc.addEventListener('webglcontextlost', (e) => { e.preventDefault(); gl = null; glProg = null; requestRender(); });
  }
  const VS = '#version 300 es\nlayout(location = 0) in vec2 p;\nvoid main() { gl_Position = vec4(p, 0.0, 1.0); }';
  function glBuild(frag) {
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(log); }
      return s;
    };
    const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, frag);
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const log = gl.getProgramInfoLog(p); gl.deleteProgram(p); throw new Error(log); }
    const u = {};
    for (const n of ['uC', 'uS', 'uR', 'uMax', 'uJ', 'uK', 'uDeg', 'uPer', 'uOff', 'uPal']) u[n] = gl.getUniformLocation(p, n);
    return { p, u };
  }
  function drawGPU(w, h, s) {
    gl.viewport(0, 0, w, h);
    gl.useProgram(glProg);
    gl.uniform2f(U.uC, S.x, S.y);
    gl.uniform1f(U.uS, s);
    gl.uniform2f(U.uR, w, h);
    gl.uniform1i(U.uMax, S.max);
    gl.uniform1i(U.uJ, S.julia ? 1 : 0);
    gl.uniform2f(U.uK, S.k[0], S.k[1]);
    gl.uniform1f(U.uDeg, compiled.deg);
    gl.uniform1f(U.uPer, S.per);
    gl.uniform1f(U.uOff, S.off);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, palTex);
    gl.uniform1i(U.uPal, 0);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    ctx.drawImage(glc, 0, 0);
  }

  // ---------------------------------------------------------------- palette
  const LUT = new Uint8Array(256 * 4);
  const hex = (c) => { const n = parseInt(c.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
  function hsl(hd, s, l) {
    const f = (n) => { const k = (n + hd / 30) % 12; return 255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))); };
    return [f(0), f(8), f(4)];
  }
  function buildLUT() {
    const p = PALS[S.pal];
    for (let i = 0; i < 256; i++) {
      const t = i / 256;
      let rgb;
      if (p.hue) rgb = hsl(t * 360, 0.85, 0.55);
      else {
        let k = 0;
        while (k < p.stops.length - 2 && p.stops[k + 1][0] <= t) k++;
        const [t0, c0] = p.stops[k], [t1, c1] = p.stops[k + 1];
        const u = (t - t0) / (t1 - t0), a = hex(c0), b = hex(c1);
        rgb = a.map((v, j) => v + (b[j] - v) * u);
      }
      LUT[i * 4] = rgb[0]; LUT[i * 4 + 1] = rgb[1]; LUT[i * 4 + 2] = rgb[2]; LUT[i * 4 + 3] = 255;
    }
    if (gl) {
      gl.bindTexture(gl.TEXTURE_2D, palTex);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, LUT);
    }
  }
  // same lookup as the GPU texture (linear, repeating, texel centres at (i + 0.5) / 256)
  function colorize(mu, data) {
    const per = S.per, off = S.off;
    for (let i = 0, j = 0; i < mu.length; i++, j += 4) {
      const m = mu[i];
      if (m < 0) { data[j] = data[j + 1] = data[j + 2] = 0; data[j + 3] = 255; continue; }
      let t = (m / per + off) * 256 - 0.5;
      t -= Math.floor(t / 256) * 256;
      const a = t | 0, fr = t - a, A = a * 4, B = ((a + 1) & 255) * 4;
      data[j] = LUT[A] + (LUT[B] - LUT[A]) * fr;
      data[j + 1] = LUT[A + 1] + (LUT[B + 1] - LUT[A + 1]) * fr;
      data[j + 2] = LUT[A + 2] + (LUT[B + 2] - LUT[A + 2]) * fr;
      data[j + 3] = 255;
    }
  }

  // ---------------------------------------------------------------- CPU workers
  let workers = null, job = null, gen = 0, cpuTimer = 0;
  const lowCv = document.createElement('canvas'), lowCtx = lowCv.getContext('2d');
  function ensureWorkers() {
    if (workers) return;
    workers = [];
    for (let i = 0; i < NW; i++) {
      const wk = new Worker('worker.js?v=1');
      wk.busy = false;
      wk.onmessage = (e) => onResult(wk, e.data);
      wk.onerror = (e) => { console.error(e.message); wk.busy = false; };
      workers.push(wk);
    }
  }
  function stopCPU() { job = null; clearTimeout(cpuTimer); }
  function startCPU() {
    ensureWorkers();
    const w = cv.width, h = cv.height, s = S.h / h, f = 4;
    const lw = Math.ceil(w / f), lh = Math.ceil(h / f);
    job = {
      gen: ++gen, w, h, s, x: S.x, y: S.y, src: compiled.js, deg: compiled.deg, julia: S.julia, kr: S.k[0], ki: S.k[1], max: S.max,
      f, lw, lh, low: new Float32Array(lw * lh), lowLeft: 0, full: new Float32Array(w * h), done: new Uint8Array(h), rowsDone: 0,
      img: null, queue: [], t0: performance.now(), t1: 0, doneAll: false,
    };
    const x0 = S.x + (f / 2 - w / 2) * s, y0 = S.y + (h / 2 - f / 2) * s;
    const step = Math.ceil(lh / NW);
    for (let r = 0; r < lh; r += step) job.queue.push({ pass: 1, row: r, h: Math.min(step, lh - r), w: lw, x0, y0: y0 - r * f * s, s: f * s });
    job.lowLeft = job.queue.length;
    pump();
    updHud();
  }
  function queuePass2() {
    const { w, h, s } = job;
    const x0 = job.x + (0.5 - w / 2) * s, y0 = job.y + (h / 2 - 0.5) * s;
    const step = Math.max(2, Math.ceil(h / (NW * 8)));
    for (let r = 0; r < h; r += step) job.queue.push({ pass: 2, row: r, h: Math.min(step, h - r), w, x0, y0: y0 - r * s, s });
  }
  function pump() {
    if (!job) return;
    for (const wk of workers) {
      if (wk.busy || !job.queue.length) continue;
      const q = job.queue.shift();
      wk.busy = true;
      wk.postMessage({ gen: job.gen, src: job.src, deg: job.deg, julia: job.julia, kr: job.kr, ki: job.ki, max: job.max, ...q });
    }
  }
  function onResult(wk, d) {
    wk.busy = false;
    if (job && d.gen === job.gen) {
      if (d.pass === 1) {
        job.low.set(d.out, d.row * job.lw);
        if (--job.lowLeft === 0) { paintLow(); queuePass2(); }
      } else {
        job.full.set(d.out, d.row * job.w);
        job.done.fill(1, d.row, d.row + d.h);
        paintRows(d.row, d.h);
        job.rowsDone += d.h;
        if (job.rowsDone >= job.h) {
          job.doneAll = true;
          job.t1 = performance.now();
          shown = { x: job.x, y: job.y, s: job.s, w: job.w, h: job.h };
          displayGood = true;
        }
      }
      updHud();
    }
    pump();
  }
  function paintLow() {
    const { lw, lh, f } = job;
    lowCv.width = lw; lowCv.height = lh;
    const im = lowCtx.createImageData(lw, lh);
    colorize(job.low, im.data);
    lowCtx.putImageData(im, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(lowCv, 0, 0, lw * f, lh * f);
  }
  function paintRows(row, n) {
    const w = job.w;
    if (!job.img) job.img = ctx.createImageData(w, job.h);
    colorize(job.full.subarray(row * w, (row + n) * w), job.img.data.subarray(row * w * 4, (row + n) * w * 4));
    ctx.putImageData(job.img, 0, 0, 0, row, w, n);
  }
  function repaintCPU() {
    if (job.lowLeft === 0) paintLow();
    for (let r = 0; r < job.h;) {
      if (!job.done[r]) { r++; continue; }
      let e = r;
      while (e < job.h && job.done[e]) e++;
      paintRows(r, e - r);
      r = e;
    }
  }

  // ---------------------------------------------------------------- drawing
  const snap = document.createElement('canvas'), snapCtx = snap.getContext('2d');
  let shown = null, displayGood = false, snapView = null, raf = 0;
  // the last finished picture, moved and scaled to the new view, until the CPU result arrives
  function preview() {
    const w = cv.width, h = cv.height, s = S.h / h;
    if (displayGood && shown) {
      snap.width = shown.w; snap.height = shown.h;
      snapCtx.drawImage(cv, 0, 0);
      snapView = shown;
      displayGood = false;
    }
    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, w, h);
    if (snapView) {
      const k = snapView.s / s;
      if (k > 1e-4 && k < 1e4) {
        const dx = (snapView.x - S.x) / s + w / 2 - (snapView.w / 2) * k;
        const dy = -(snapView.y - S.y) / s + h / 2 - (snapView.h / 2) * k;
        ctx.imageSmoothingEnabled = k < 1;
        ctx.drawImage(snap, dx, dy, snapView.w * k, snapView.h * k);
      }
    }
    shown = { x: S.x, y: S.y, s, w, h };
  }
  const useGPU = (s) => gl && glProg && s > GPU_MIN * Math.max(1, Math.abs(S.x), Math.abs(S.y));
  function requestRender() { if (!raf) raf = requestAnimationFrame(render); saveHashSoon(); }
  function render() {
    raf = 0;
    if (!compiled || !cv.width) return;
    const w = cv.width, h = cv.height, s = S.h / h;
    stopCPU();
    if (useGPU(s)) {
      drawGPU(w, h, s);
      shown = { x: S.x, y: S.y, s, w, h };
      displayGood = true;
      mode = 'gpu';
    } else {
      preview();
      mode = 'cpu';
      cpuTimer = setTimeout(startCPU, 60);
    }
    updHud();
  }
  function recolor() { if (mode === 'cpu' && job) repaintCPU(); else requestRender(); saveHashSoon(); }

  function resize() {
    const w = Math.max(1, Math.round(box.clientWidth * DPR)), h = Math.max(1, Math.round(box.clientHeight * DPR));
    if (w === cv.width && h === cv.height) return;
    cv.width = w; cv.height = h;
    if (glc) { glc.width = w; glc.height = h; }
    displayGood = false; shown = null;
    S.h = clampH(S.h);
    requestRender();
  }
  new ResizeObserver(resize).observe(box);

  // ---------------------------------------------------------------- HUD
  const fmtC = (x, y, d) => `${x.toFixed(d)} ${y < 0 ? '−' : '+'} ${Math.abs(y).toFixed(d)}i`;
  const fmtM = (m) => (m < 1e4 ? (m >= 100 ? m.toFixed(0) : m.toPrecision(3)) : m.toExponential(1).replace('e+', 'e'));
  const fmtT = (ms) => (ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} 秒`);
  function updHud() {
    const s = S.h / (cv.height || 1);
    const d = Math.min(16, Math.max(3, Math.ceil(-Math.log10(s)) + 1));
    let calc;
    if (mode === 'gpu') calc = 'GPU（32 bit）';
    else {
      calc = 'CPU（64 bit）';
      if (!job) calc += '　…';
      else calc += job.doneAll ? '　' + fmtT(job.t1 - job.t0) : `　${Math.floor((100 * job.rowsDone) / job.h)}%`;
    }
    hud.innerHTML = `倍率 <b>×${fmtM(H0 / S.h)}</b>${atLimit ? '（上限）' : ''}<br>中心 <b>${fmtC(S.x, S.y, d)}</b>` +
      (S.julia ? `<br>c <b>${fmtC(S.k[0], S.k[1], 4)}</b>` : '') +
      (hover ? `<br>カーソル <b>${fmtC(hover[0], hover[1], d)}</b>` : '') +
      `<br>計算 <b>${calc}</b>`;
  }

  // ---------------------------------------------------------------- view
  function clampH(h) {
    const lim = CPU_MIN * Math.max(1, Math.abs(S.x), Math.abs(S.y)) * (cv.height || 1);
    atLimit = h <= lim * 1.0001;
    return Math.min(40, Math.max(lim, h));
  }
  function setView(v) { S.x = v[0]; S.y = v[1]; S.h = clampH(v[2]); }
  const devXY = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * DPR, (e.clientY - r.top) * DPR]; };
  function toWorld(px, py) { const s = S.h / cv.height; return [S.x + (px - cv.width / 2) * s, S.y - (py - cv.height / 2) * s]; }
  // scale the view height by f, keeping the point under (px, py) fixed; then move that point to (qx, qy)
  function zoomAt(px, py, f, qx = px, qy = py) {
    const [wx, wy] = toWorld(px, py);
    S.h = clampH(S.h * f);
    const s = S.h / cv.height;
    S.x = wx - (qx - cv.width / 2) * s;
    S.y = wy + (qy - cv.height / 2) * s;
    requestRender();
  }
  function pan(dx, dy) { const s = S.h / cv.height; S.x -= dx * s; S.y += dy * s; S.h = clampH(S.h); requestRender(); }
  function goHome() { setView(S.julia ? JHOME : homeM); requestRender(); }

  const ptrs = new Map();
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    ptrs.set(e.pointerId, devXY(e));
    cv.classList.add('drag');
  });
  cv.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    const q = devXY(e);
    if (!p) {
      if (e.pointerType === 'mouse') { hover = toWorld(q[0], q[1]); updHud(); }
      return;
    }
    if (ptrs.size === 1) pan(q[0] - p[0], q[1] - p[1]);
    else if (ptrs.size === 2) {
      const o = [...ptrs.values()].find((v) => v !== p);
      const m0 = [(p[0] + o[0]) / 2, (p[1] + o[1]) / 2], m1 = [(q[0] + o[0]) / 2, (q[1] + o[1]) / 2];
      const d0 = Math.hypot(p[0] - o[0], p[1] - o[1]), d1 = Math.hypot(q[0] - o[0], q[1] - o[1]);
      if (d0 > 0 && d1 > 0) zoomAt(m0[0], m0[1], d0 / d1, m1[0], m1[1]);
    }
    p[0] = q[0]; p[1] = q[1];
  });
  const endPtr = (e) => { ptrs.delete(e.pointerId); if (!ptrs.size) cv.classList.remove('drag'); };
  cv.addEventListener('pointerup', endPtr);
  cv.addEventListener('pointercancel', endPtr);
  cv.addEventListener('pointerleave', () => { if (hover) { hover = null; updHud(); } });
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    const [px, py] = devXY(e);
    zoomAt(px, py, Math.exp(Math.max(-300, Math.min(300, dy)) * 0.002));
  }, { passive: false });
  cv.addEventListener('dblclick', (e) => { const [px, py] = devXY(e); zoomAt(px, py, e.shiftKey ? 2 : 0.5); });

  // ---------------------------------------------------------------- formula
  const fIn = $('f'), z0In = $('z0'), errEl = $('err');
  function applyFormula() {
    let c;
    try { c = Formula.compile(fIn.value, z0In.value); } catch (e) {
      if (!e.user) throw e;
      errEl.textContent = e.message;
      errEl.hidden = false;
      fIn.classList.toggle('bad', e.field === 'f');
      z0In.classList.toggle('bad', e.field === 'z0');
      return false;
    }
    errEl.hidden = true;
    fIn.classList.remove('bad');
    z0In.classList.remove('bad');
    if (gl) {
      if (glProg) gl.deleteProgram(glProg);
      glProg = null;
      try { const b = glBuild(c.frag); glProg = b.p; U = b.u; } catch (e) { console.warn('GPU shader:', e.message); }
    }
    compiled = c;
    S.f = fIn.value; S.z0 = z0In.value;
    markPreset();
    requestRender();
    return true;
  }
  let fTimer = 0;
  for (const el of [fIn, z0In]) {
    el.addEventListener('input', () => { clearTimeout(fTimer); fTimer = setTimeout(applyFormula, 300); });
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(fTimer); applyFormula(); } });
  }

  function markPreset() {
    const i = PRESETS.findIndex((p) => p.f === S.f && p.z0 === S.z0 && !!p.j === S.julia && (!p.j || (p.j[0] === S.k[0] && p.j[1] === S.k[1])));
    [...$('presets').children].forEach((b, k) => b.classList.toggle('on', k === i));
  }
  function loadPreset(p) {
    fIn.value = p.f; z0In.value = p.z0;
    homeM = (p.j ? MHOME : p.v).slice();
    savedM = null;
    S.julia = !!p.j;
    if (p.j) S.k = p.j.slice();
    setView(p.v);
    syncMode();
    applyFormula();
  }
  PRESETS.forEach((p) => {
    const b = document.createElement('button');
    b.textContent = p.label;
    b.addEventListener('click', () => { loadPreset(p); b.blur(); });
    $('presets').appendChild(b);
  });

  // ---------------------------------------------------------------- Mandelbrot / Julia
  function setMode(j) {
    if (j === S.julia) return;
    if (j) { savedM = [S.x, S.y, S.h]; S.k = [S.x, S.y]; S.julia = true; setView(JHOME); }
    else { S.julia = false; setView(savedM || homeM); }
    syncMode();
    markPreset();
    requestRender();
  }
  function syncMode() {
    for (const b of document.querySelectorAll('#modes button')) b.classList.toggle('on', (b.dataset.m === '1') === S.julia);
    $('z0row').hidden = S.julia;
    $('krow').hidden = !S.julia;
    $('mnote').hidden = S.julia;
    $('cross').hidden = S.julia;
    $('kr').value = S.k[0];
    $('ki').value = S.k[1];
  }
  for (const b of document.querySelectorAll('#modes button')) b.addEventListener('click', () => { setMode(b.dataset.m === '1'); b.blur(); });
  for (const [id, k] of [['kr', 0], ['ki', 1]]) {
    $(id).addEventListener('input', (e) => {
      const v = parseFloat(e.target.value);
      if (!Number.isFinite(v)) return;
      S.k[k] = v;
      markPreset();
      requestRender();
    });
  }

  // ---------------------------------------------------------------- sliders, palettes
  const logMap = (v, a, b) => a * Math.pow(b / a, v / 1000);
  const logInv = (x, a, b) => Math.round((1000 * Math.log(x / a)) / Math.log(b / a));
  const sig2 = (x) => { const p = Math.pow(10, Math.floor(Math.log10(x)) - 1); return Math.round(x / p) * p; };
  function syncSliders() {
    $('iter').value = logInv(S.max, 20, 5000); $('nOut').textContent = S.max;
    $('period').value = logInv(S.per, 2, 500); $('perOut').textContent = S.per < 10 ? S.per.toFixed(1) : Math.round(S.per);
    $('offset').value = Math.round(S.off * 1000); $('offOut').textContent = S.off.toFixed(2);
    [...$('pals').children].forEach((b, k) => b.classList.toggle('on', k === S.pal));
  }
  $('iter').addEventListener('input', (e) => { S.max = Math.round(sig2(logMap(+e.target.value, 20, 5000))); syncSliders(); requestRender(); });
  $('period').addEventListener('input', (e) => { S.per = logMap(+e.target.value, 2, 500); syncSliders(); recolor(); });
  $('offset').addEventListener('input', (e) => { S.off = +e.target.value / 1000; syncSliders(); recolor(); });
  PALS.forEach((p, k) => {
    const b = document.createElement('button');
    b.textContent = p.label;
    b.addEventListener('click', () => { S.pal = k; buildLUT(); syncSliders(); recolor(); b.blur(); });
    $('pals').appendChild(b);
  });

  // ---------------------------------------------------------------- state in the URL (#f=...&x=...)
  let hashTimer = 0;
  function saveHashSoon() {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => {
      const q = new URLSearchParams({ f: S.f, z0: S.z0, x: S.x, y: S.y, h: S.h, n: S.max, p: S.pal, w: +S.per.toFixed(3), o: S.off });
      if (S.julia) q.set('j', S.k.join(','));
      history.replaceState(null, '', '#' + q.toString());
    }, 400);
  }
  function loadHash() {
    if (location.hash.length < 2) return false;
    const q = new URLSearchParams(location.hash.slice(1));
    const num = (k, d) => { const v = parseFloat(q.get(k)); return Number.isFinite(v) ? v : d; };
    if (!q.get('f')) return false;
    fIn.value = q.get('f'); z0In.value = q.get('z0') || '0';
    const j = (q.get('j') || '').split(',').map(parseFloat);
    S.julia = j.length === 2 && j.every(Number.isFinite);
    if (S.julia) S.k = j;
    const pr = PRESETS.find((p) => p.f === fIn.value && !p.j);
    if (pr) homeM = pr.v.slice();
    S.x = num('x', S.x); S.y = num('y', S.y); S.h = Math.max(1e-300, num('h', S.h));
    S.max = Math.min(5000, Math.max(20, Math.round(num('n', S.max))));
    S.pal = Math.min(PALS.length - 1, Math.max(0, Math.round(num('p', 0))));
    S.per = Math.min(500, Math.max(2, num('w', S.per)));
    S.off = Math.min(1, Math.max(0, num('o', 0)));
    return true;
  }

  // ---------------------------------------------------------------- buttons, keys
  for (const b of document.querySelectorAll('.tabs button')) {
    b.addEventListener('click', () => {
      for (const o of document.querySelectorAll('.tabs button')) o.classList.toggle('on', o === b);
      $('tab-set').hidden = b.dataset.tab !== 'set';
      $('tab-words').hidden = b.dataset.tab !== 'words';
      b.blur();
    });
  }
  function setPanel(on) {
    panel.hidden = !on;
    $('show').hidden = on;
    document.body.classList.toggle('nopanel', !on);
  }
  const click = (id, fn) => $(id).addEventListener('click', (e) => { fn(); e.currentTarget.blur(); });
  click('zin', () => zoomAt(cv.width / 2, cv.height / 2, 0.5));
  click('zout', () => zoomAt(cv.width / 2, cv.height / 2, 2));
  click('home', goHome);
  click('hide', () => setPanel(false));
  click('show', () => setPanel(true));
  click('save', () => {
    cv.toBlob((b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = 'fractal.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'range') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.type === 'range' && e.key.startsWith('Arrow')) return;
    const w = cv.width, h = cv.height;
    switch (e.key) {
      case '+': case '=': case ';': zoomAt(w / 2, h / 2, 0.5); break;
      case '-': case '_': zoomAt(w / 2, h / 2, 2); break;
      case 'ArrowLeft': pan(0.1 * w, 0); break;
      case 'ArrowRight': pan(-0.1 * w, 0); break;
      case 'ArrowUp': pan(0, 0.1 * h); break;
      case 'ArrowDown': pan(0, -0.1 * h); break;
      case '0': goHome(); break;
      case 'j': case 'J': setMode(!S.julia); break;
      case 'h': case 'H': setPanel(panel.hidden); break;
      default: return;
    }
    e.preventDefault();
  });

  // ---------------------------------------------------------------- start
  if (!loadHash()) { fIn.value = PRESETS[0].f; z0In.value = PRESETS[0].z0; }
  buildLUT();
  syncSliders();
  syncMode();
  applyFormula();
  resize();
})();
