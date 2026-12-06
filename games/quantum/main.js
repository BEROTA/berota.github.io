(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const TAU = Math.PI * 2;
  const MAXQ = 8, MAXC = 120, MINC = 8;
  const FONT = 'DotGothic16, system-ui, sans-serif';
  const KFONT = '"Cambria Math", "STIX Two Math", "Times New Roman", serif';   // kets: the pixel font draws | like l and ⟩ like )
  const LABEL = { H: 'H', X: 'X', Y: 'Y', Z: 'Z', S: 'S', s: 'S†', T: 'T', t: 'T†', C: '●', W: '×', M: 'M' };
  const NAME = { H: 'アダマール', X: 'NOT', Y: 'パウリ Y', Z: 'パウリ Z', S: '位相 90°', s: '位相 −90°', T: '位相 45°', t: '位相 −45°', C: '制御', W: '入れかえ', M: '測定' };
  const COLOR = { H: '#5fd38d', X: '#ff8a7a', Y: '#ff8a7a', Z: '#ff8a7a', S: '#7ab8ff', s: '#7ab8ff', T: '#7ab8ff', t: '#7ab8ff', M: '#c8cbe8' };
  const PAL = ['H', 'X', 'Y', 'Z', 'S', 's', 'T', 't', 'C', 'W', 'M'];
  const C0 = [74, 80, 144], C1 = [255, 204, 77];      // wire colour where P(1) = 0 and 1
  const MUTED = '#9aa0d0', EDGE = '#0b0c1a', GOLD = '#ffcc4d', PINK = '#ff9ad5', TEXT = '#f2f0e6';

  // ---- circuit and run state ----
  let circ = { n: 3, input: [0, 0, 0], cols: [], io: null };
  let traj = null, D = null;
  let p = 0;                    // columns applied in the state on show
  let anim = null, playing = false, holdUntil = 0, speed = 1;
  let seed = newSeed(), presetOn = -1, tool = null, dirty = true;
  let compiled = null;          // { algo, name, tip } while a circuit from the classical -> quantum section is unedited
  let c2qAlgo = 'eval', c2qMsg = null;   // last algorithm pressed; line under its buttons { text, err }
  const undoStack = [];
  let shotsList = [], lastShot = -1, ampHover = -1;
  let shown = null;             // basis states drawn when n > 6: those the run ever reaches

  function newSeed() { return Math.floor(Math.random() * 4294967296); }
  const lab = (i) => i.toString(2).padStart(circ.n, '0');
  const displayCols = () => Math.min(MAXC, Math.max(MINC, circ.cols.length + 2));
  const nonEmpty = (col) => col.some(Boolean);

  function trim() { while (circ.cols.length && !nonEmpty(circ.cols[circ.cols.length - 1])) circ.cols.pop(); }

  function recompute() {
    traj = Q.run(circ, Q.rng(seed));
    traj.p1 = traj.states.map(([re, im]) => Array.from({ length: circ.n }, (_, q) => Q.prob1(re, im, circ.n, q)));
    D = Q.dist(circ);
    shown = circ.n > 6 ? support() : null;
    shotsList = []; lastShot = -1; ampHover = -1;
    p = Math.min(p, circ.cols.length);
    $('qn').textContent = circ.n;
    renderTable();
    layout();
    dirty = true;
  }

  // states with probability at any step; a column of H can also light states between its two ends
  function support() {
    const n = circ.n, N = 1 << n, on = new Uint8Array(N);
    const live = (st, i) => st[0][i] * st[0][i] + st[1][i] * st[1][i] > 1e-9;
    for (const st of traj.states) for (let i = 0; i < N; i++) if (live(st, i)) on[i] = 1;
    circ.cols.forEach((col, j) => {
      let T = 0;
      for (let q = 0; q < n; q++) if (col[q] === 'H') T |= Q.bitOf(n, q);
      if (!T) return;
      const subs = [];
      for (let s = T; ; s = (s - 1) & T) { subs.push(s); if (!s) break; }
      const st = traj.states[j];
      for (let i = 0; i < N; i++) if (live(st, i)) for (const s of subs) on[i ^ s] = 1;
    });
    const list = [];
    for (let i = 0; i < N; i++) if (on[i]) list.push(i);
    return list;
  }

  // every change of gates goes through here: undo point, recompute, show the result
  function edit(fn) {
    undoStack.push(JSON.stringify(circ));
    if (undoStack.length > 60) undoStack.shift();
    fn();
    trim();
    presetOn = -1;
    compiled = null; c2qMsg = null;
    renderPresets();
    stop();
    recompute();
    p = circ.cols.length;
  }

  function undo() {
    const s = undoStack.pop();
    if (!s) return;
    circ = JSON.parse(s);
    presetOn = -1;
    compiled = null; c2qMsg = null;
    renderPresets();
    stop();
    recompute();
    p = circ.cols.length;
  }

  function ensureCols(c) { while (circ.cols.length <= c) circ.cols.push(new Array(circ.n).fill(null)); }
  function place(c, q, code) { if (c < MAXC) edit(() => { ensureCols(c); circ.cols[c][q] = code; }); }
  function removeAt(c, q) { if (circ.cols[c] && circ.cols[c][q]) edit(() => { circ.cols[c][q] = null; }); }
  function moveGate(c0, q0, c1, q1) {
    if (c0 === c1 && q0 === q1) return;
    const code = circ.cols[c0][q0];
    edit(() => { circ.cols[c0][q0] = null; ensureCols(c1); circ.cols[c1][q1] = code; });
  }

  function setInput(bits) {
    for (const [q, v] of bits) circ.input[q] = v;
    stop();
    recompute();
    p = circ.cols.length;
  }

  function setN(n) {
    if (n < 1 || n > MAXQ || n === circ.n) return;
    edit(() => {
      const old = circ.n;
      circ.n = n;
      circ.input = Array.from({ length: n }, (_, q) => circ.input[q] || 0);
      circ.cols = circ.cols.map((col) => Array.from({ length: n }, (_, q) => (q < old ? col[q] : null)));
      circ.io = null;
      circ.labels = null;
    });
  }

  function loadCircuit(c, preset, meta) {
    undoStack.push(JSON.stringify(circ));
    circ = c;
    presetOn = preset;
    compiled = meta;
    if (!meta) c2qMsg = null;
    renderPresets();
    seed = newSeed();
    stop();
    p = 0;
    circWrap.scrollLeft = 0;
    recompute();
    playing = true;
    holdUntil = performance.now() + 500;
    updateButtons();
  }
  function loadPreset(k) {
    const pr = QP[k];
    loadCircuit({ n: pr.n, input: [...pr.input].map(Number), cols: pr.cols.map((s) => [...s].map((ch) => (ch === '-' ? null : ch))), io: pr.io || null }, k, null);
  }

  // ---- stepping ----
  function stops() { const s = [0]; circ.cols.forEach((col, j) => { if (nonEmpty(col)) s.push(j + 1); }); return s; }
  function nextK(k) { const s = stops().find((v) => v > k); return s === undefined ? k : s; }
  function prevK(k) { const s = stops().reverse().find((v) => v < k); return s === undefined ? 0 : s; }

  function stepTo(k, now) {
    if (k === p) return false;
    const fwd = k > p, j = fwd ? k - 1 : nextK(k) - 1;
    anim = { j, dir: fwd ? 1 : -1, t0: now, dur: 450 / speed };
    p = k;
    dirty = true;
    return true;
  }
  function step(d) { stop(); stepTo(d > 0 ? nextK(p) : prevK(p), performance.now()); }
  function stop() { playing = false; anim = null; updateButtons(); }
  function togglePlay() {
    if (playing) { stop(); return; }
    if (nextK(p) === p) p = 0;
    playing = true;
    holdUntil = performance.now() + 150;
    updateButtons();
    dirty = true;
  }
  function reset() { stop(); seed = newSeed(); p = 0; recompute(); }

  const ease = (u) => u * u * (3 - 2 * u);
  // the state on show, and the playhead position in columns (fractional during an animation)
  function view(now) {
    if (anim) {
      const u = Math.min(1, (now - anim.t0) / anim.dur), e = ease(u), uu = anim.dir > 0 ? e : 1 - e;
      return { st: Q.partial(traj.states[anim.j], traj.states[anim.j + 1], circ.n, circ.cols[anim.j], uu), k: anim.j + uu };
    }
    return { st: traj.states[p], k: p };
  }

  // ---- layout ----
  const circWrap = $('circWrap'), circC = $('circ'), blochC = $('bloch'), ampC = $('amp'), histC = $('hist');
  const L = {};
  function layout() {
    $('circRow').style.minHeight = (circ.n * 26 + 34) + 'px';   // every wire stays visible; the page scrolls on small screens
    for (let pass = 0; pass < 2; pass++) {
      const ww = circWrap.clientWidth, h = circWrap.clientHeight, n = circ.n, nc = displayCols();
      const narrow = ww < 420, lw = circ.labels ? Math.max(2, ...circ.labels.map((t) => t.length)) : 2;
      L.left = narrow ? 54 + (lw - 2) * 7 : 70;
      L.rh = Math.max(26, Math.min(64, (h - 30) / n));
      L.cw = Math.max(narrow ? 30 : 34, Math.min(58, L.rh * 1.05, (ww - L.left - 12) / nc));
      L.g = Math.min(L.cw, L.rh) * 0.74;
      L.nc = nc;
      L.top = 24 + Math.max(0, (h - 30 - L.rh * n) / 2);
      L.end = L.left + nc * L.cw;
      circC.style.width = Math.max(ww, Math.ceil(L.end + 12)) + 'px';
      circC.style.height = h + 'px';
      if (circWrap.clientHeight === h) break;
    }
    dirty = true;
  }
  const colX = (c) => L.left + (c + 0.5) * L.cw;
  const gapX = (k) => L.left + k * L.cw;
  const wireY = (q) => L.top + (q + 0.5) * L.rh;

  function fit(cv) {
    const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const c = cv.getContext('2d');
    c.setTransform(d, 0, 0, d, 0, 0);
    return [c, r.width, r.height];
  }

  const wireColor = (p1, a) => `rgba(${C0.map((v, k) => Math.round(v + (C1[k] - v) * p1)).join(',')},${a})`;
  const phaseColor = (ph) => `hsl(${(45 + ph * 180 / Math.PI + 360) % 360},80%,62%)`;

  // ---- drawing: circuit ----
  function drawCirc(V) {
    const [ctx, w, h] = fit(circC);
    ctx.clearRect(0, 0, w, h);
    const n = circ.n, len = circ.cols.length, g = L.g;
    const clAt = (k) => (k === 0 || !len ? 0 : traj.classical[Math.min(k, len) - 1]);
    const p1At = (k) => traj.p1[Math.min(k, len)];

    ctx.font = `11px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(154,160,208,0.6)';
    for (let c = 0; c < L.nc; c++) ctx.fillText(String(c + 1), colX(c), L.top - 8);

    // wires: each column's left half shows the state before it, the right half the state after it
    for (let q = 0; q < n; q++) {
      const y = wireY(q);
      const seg = (x0, x1, k) => {
        const cl = (clAt(k) >> q) & 1;
        ctx.strokeStyle = wireColor(p1At(k)[q], 1);
        if (cl) {
          ctx.lineWidth = 1.5;
          ctx.beginPath(); ctx.moveTo(x0, y - 2.5); ctx.lineTo(x1, y - 2.5); ctx.moveTo(x0, y + 2.5); ctx.lineTo(x1, y + 2.5); ctx.stroke();
        } else {
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
        }
      };
      seg(L.left - 6, gapX(0), 0);
      for (let c = 0; c < L.nc; c++) { seg(gapX(c), colX(c), c); seg(colX(c), gapX(c + 1), c + 1); }
    }

    // gates
    for (let c = 0; c < len; c++) {
      const col = circ.cols[c], P = Q.parse(n, col), x = colX(c);
      const ctrl = []; for (let q = 0; q < n; q++) if (col[q] === 'C') ctrl.push(q);
      const linked = ctrl.length && (P.g.length || P.sw) ? ctrl.concat(P.g, P.sw || []) : P.sw || [];
      if (linked.length > 1) {
        ctx.strokeStyle = '#e8e6f0'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x, wireY(Math.min(...linked))); ctx.lineTo(x, wireY(Math.max(...linked))); ctx.stroke();
      }
      for (let q = 0; q < n; q++) {
        const code = col[q];
        if (!code) continue;
        const y = wireY(q);
        if (code === 'C') {
          ctx.fillStyle = '#e8e6f0';
          ctx.beginPath(); ctx.arc(x, y, Math.max(4, g * 0.15), 0, TAU); ctx.fill();
        } else if (code === 'W') {
          const s = g * 0.22;
          ctx.strokeStyle = P.sw ? '#e8e6f0' : '#ff6b6b'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.moveTo(x - s, y - s); ctx.lineTo(x + s, y + s); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s, y + s); ctx.stroke();
        } else if (code === 'X' && P.cm) {
          const r = g * 0.3;
          ctx.fillStyle = '#05060f';
          ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#e8e6f0'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(x, y, r, 0, TAU); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); ctx.moveTo(x, y - r); ctx.lineTo(x, y + r); ctx.stroke();
        } else {
          box(ctx, x, y, g, code);
          if (code === 'M' && c < V.k - 0.5 && traj.outs[c][q] !== undefined) {
            ctx.font = `${Math.round(g * 0.36)}px ${FONT}`;
            ctx.fillStyle = GOLD; ctx.textAlign = 'left';
            ctx.fillText(String(traj.outs[c][q]), x + g / 2 + 2, y - g / 2 + 4);
          }
        }
      }
    }

    // the part not yet computed is dimmed; the playhead sits between columns
    const px = gapX(V.k);
    ctx.fillStyle = 'rgba(5,6,15,0.55)';
    ctx.fillRect(px, L.top - 2, w - px, n * L.rh + 4);
    ctx.strokeStyle = GOLD; ctx.lineWidth = 2;
    ctx.setLineDash([4, 4]);
    ctx.beginPath(); ctx.moveTo(px, L.top - 4); ctx.lineTo(px, L.top + n * L.rh); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = GOLD;
    ctx.beginPath(); ctx.moveTo(px - 6, L.top - 16); ctx.lineTo(px + 6, L.top - 16); ctx.lineTo(px, L.top - 6); ctx.fill();

    if (hover && (tool || drag)) {
      ctx.strokeStyle = GOLD; ctx.lineWidth = 2;
      ctx.strokeRect(gapX(hover.c) + 2, wireY(hover.q) - L.rh / 2 + 2, L.cw - 4, L.rh - 4);
    }

    // wire names and inputs stay at the left edge while a long circuit scrolls
    const sx = circWrap.scrollLeft;
    if (sx > 0) { ctx.fillStyle = '#05060f'; ctx.fillRect(sx, 0, L.left - 6, L.top + n * L.rh + 2); }
    for (let q = 0; q < n; q++) {
      const y = wireY(q);
      ctx.textAlign = 'left';
      ctx.font = `12px ${FONT}`;
      ctx.fillStyle = MUTED;
      ctx.fillText(circ.labels ? circ.labels[q] : 'q' + q, sx + 4, y + 4);
      const bx = sx + L.left - 34, on = circ.input[q];
      ctx.fillStyle = on ? GOLD : '#23264a';
      ctx.fillRect(bx, y - 10, 28, 20);
      ctx.strokeStyle = EDGE; ctx.lineWidth = 2; ctx.strokeRect(bx, y - 10, 28, 20);
      ctx.fillStyle = on ? EDGE : TEXT;
      ctx.textAlign = 'center';
      ctx.font = `15px ${KFONT}`;
      ctx.fillText(`|${on}⟩`, bx + 14, y + 5);
    }
  }

  // keep the playhead in view while it moves
  function follow(k) {
    const x = gapX(k), sl = circWrap.scrollLeft, w = circWrap.clientWidth;
    if (x < sl + L.left + 8 || x > sl + w - 24) circWrap.scrollLeft = Math.max(0, x - L.left - (w - L.left) * 0.25);
  }

  function box(ctx, x, y, g, code) {
    const s = g / 2;
    ctx.fillStyle = COLOR[code];
    ctx.fillRect(x - s, y - s, g, g);
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    ctx.fillRect(x - s, y - s, g, 2); ctx.fillRect(x - s, y - s, 2, g);
    ctx.strokeStyle = EDGE; ctx.lineWidth = 2;
    ctx.strokeRect(x - s, y - s, g, g);
    ctx.fillStyle = EDGE;
    if (code === 'M') {
      ctx.lineWidth = 1.6; ctx.strokeStyle = EDGE;
      ctx.beginPath(); ctx.arc(x, y + s * 0.45, s * 0.6, Math.PI * 1.15, Math.PI * 1.85); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(x, y + s * 0.45); ctx.lineTo(x + s * 0.4, y - s * 0.3); ctx.stroke();
      return;
    }
    ctx.font = `${Math.round(g * (LABEL[code].length > 1 ? 0.46 : 0.58))}px ${FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(LABEL[code], x, y + 1);
    ctx.textBaseline = 'alphabetic';
  }

  // ---- drawing: Bloch spheres beside the wires ----
  // orthographic view: x toward the viewer (down-left), y to the right, z up
  const ER = [-0.5, 0.866, 0], EU = [-0.296, -0.171, 0.94], ED = [0.814, 0.47, 0.342];
  const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  function drawBloch(V) {
    const [ctx, w, h] = fit(blochC);
    ctx.clearRect(0, 0, w, h);
    const n = circ.n, narrow = w < 100;
    for (let q = 0; q < n; q++) {
      const y = wireY(q), r = Math.max(9, Math.min(L.rh * 0.4, narrow ? 20 : 28)), cx = r + 6;
      const v = Q.bloch(V.st[0], V.st[1], n, q), len = Math.hypot(v[0], v[1], v[2]);
      const P = (a) => [cx + r * dot3(a, ER), y - r * dot3(a, EU)];
      ctx.strokeStyle = 'rgba(154,160,208,0.55)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.arc(cx, y, r, 0, TAU); ctx.stroke();
      for (const front of [false, true]) {
        ctx.strokeStyle = front ? 'rgba(154,160,208,0.6)' : 'rgba(154,160,208,0.22)';
        ctx.beginPath();
        let pen = false;
        for (let k = 0; k <= 48; k++) {
          const t = k / 48 * TAU, a = [Math.cos(t), Math.sin(t), 0], fr = dot3(a, ED) >= 0;
          if (fr !== front) { pen = false; continue; }
          const [sx, sy] = P(a);
          if (pen) ctx.lineTo(sx, sy); else { ctx.moveTo(sx, sy); pen = true; }
        }
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(154,160,208,0.3)';
      ctx.beginPath(); ctx.moveTo(...P([0, 0, 1])); ctx.lineTo(...P([0, 0, -1])); ctx.stroke();
      const ent = len < 0.97;
      const [tx, ty] = P(v);
      ctx.strokeStyle = ent ? PINK : GOLD; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(cx, y); ctx.lineTo(tx, ty); ctx.stroke();
      ctx.fillStyle = ent ? PINK : GOLD;
      ctx.beginPath(); ctx.arc(tx, ty, 3, 0, TAU); ctx.fill();
      ctx.font = `9px ${FONT}`; ctx.fillStyle = MUTED; ctx.textAlign = 'center';
      if (r >= 13) { ctx.fillText('0', cx, y - r - 2); ctx.fillText('1', cx, y + r + 9); }
      const p1 = Math.max(0, Math.min(1, (1 - v[2]) / 2));
      ctx.textAlign = 'left';
      ctx.font = `${narrow ? 11 : 13}px ${FONT}`;
      ctx.fillStyle = wireColor(p1, 1);
      const word = ent && L.rh >= 34;
      ctx.fillText(Math.round(p1 * 100) + '%', cx + r + 6, y + (word ? -1 : 4));
      if (word) { ctx.font = `${narrow ? 9 : 11}px ${FONT}`; ctx.fillStyle = PINK; ctx.fillText('もつれ', cx + r + 6, y + 13); }
    }
  }

  // ---- drawing: amplitudes ----
  let ampGrid = null;
  function drawAmp(V) {
    const [ctx, w, h] = fit(ampC);
    ctx.clearRect(0, 0, w, h);
    const n = circ.n, N = 1 << n;
    ctx.font = `13px ${FONT}`; ctx.fillStyle = '#5fd38d'; ctx.textAlign = 'left';
    ctx.fillText('状態', 8, 18);
    // phase legend: + gold on the right, - blue on the left
    const lx = w - 20, ly = 16;
    for (let k = 0; k < 24; k++) {
      ctx.strokeStyle = phaseColor(k / 24 * TAU); ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(lx, ly, 8, -(k + 1) / 24 * TAU, -k / 24 * TAU); ctx.stroke();
    }
    ctx.font = `10px ${FONT}`; ctx.fillStyle = MUTED; ctx.textAlign = 'right';
    ctx.fillText('位相', lx - 13, ly + 4);

    const x0 = 8, y0 = 28, W = w - 16, H = h - 34 - 14;
    const list = shown, cnt = list ? list.length : N;
    let best = 0, cols = 1;
    for (let c = 1; c <= cnt; c++) { const rows = Math.ceil(cnt / c), s = Math.min(W / c, H / rows); if (s > best) { best = s; cols = c; } }
    const cell = best, rows = Math.ceil(cnt / cols), ox = x0 + (W - cols * cell) / 2, oy = y0 + (H - rows * cell) / 2;
    ampGrid = { ox, oy, cell, cols, cnt, list };
    const R = cell * 0.36, fs = Math.min(13, cell * 0.95 / ((n + 2) * (n > 6 ? 0.55 : 0.62)));
    for (let j = 0; j < cnt; j++) {
      const i = list ? list[j] : j;
      const cx = ox + (j % cols + 0.5) * cell, cy = oy + (Math.floor(j / cols) + 0.42) * cell;
      const re = V.st[0][i], im = V.st[1][i], a = Math.hypot(re, im), ph = Math.atan2(im, re);
      ctx.strokeStyle = i === ampHover ? GOLD : 'rgba(154,160,208,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(cx, cy, R, 0, TAU); ctx.stroke();
      if (a > 1e-3) {
        ctx.fillStyle = phaseColor(ph);
        ctx.beginPath(); ctx.arc(cx, cy, R * a, 0, TAU); ctx.fill();
        ctx.strokeStyle = EDGE; ctx.lineWidth = Math.max(1.5, R * 0.08);
        ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + R * a * Math.cos(ph), cy - R * a * Math.sin(ph)); ctx.stroke();
      }
      if (fs >= 7) {
        ctx.font = `${(fs + 1).toFixed(1)}px ${KFONT}`; ctx.textAlign = 'center';
        ctx.fillStyle = a * a > 0.0005 ? TEXT : 'rgba(154,160,208,0.5)';
        ctx.fillText(`|${lab(i)}⟩`, cx, cy + R + fs + 1);
      }
    }
    // numbers of the circle under the mouse
    ctx.font = `12px ${FONT}`; ctx.textAlign = 'left'; ctx.fillStyle = MUTED;
    if (ampHover >= 0 && ampHover < N) {
      const re = V.st[0][ampHover], im = V.st[1][ampHover], pr = re * re + im * im;
      const deg = Math.round(Math.atan2(im, re) * 180 / Math.PI);
      ctx.fillText(`|${lab(ampHover)}⟩  振幅 ${coef(re, im, true)}  確率 ${(pr * 100).toFixed(1)}%  位相 ${pr > 1e-6 ? deg + '°' : '-'}`, 8, h - 6);
    }
  }

  // ---- drawing: measurement results ----
  function drawHist() {
    if (circ.io) return;
    const [ctx, w, h] = fit(histC);
    ctx.clearRect(0, 0, w, h);
    const n = circ.n, N = 1 << n, tot = shotsList.length, cnt = new Array(N).fill(0);
    for (const i of shotsList) cnt[i]++;
    const list = [];
    for (let i = 0; i < N; i++) if (n <= 6 || D[i] > 1e-9 || cnt[i]) list.push(i);
    const bw = Math.min((w - 16) / list.length, n > 6 ? 64 : Infinity), fs = Math.min(11, bw / (0.5 * (n + 2))), showLab = fs >= (n > 6 ? 7 : 8);
    const x0 = 8, y0 = 34, H = h - y0 - (showLab ? 18 : 8), xb = x0 + (w - 16 - bw * list.length) / 2;
    let top = 0;
    for (const i of list) top = Math.max(top, D[i], tot ? cnt[i] / tot : 0);
    top = Math.max(top * 1.1, 0.05);
    list.forEach((i, j) => {
      const x = xb + j * bw, f = tot ? cnt[i] / tot : 0;
      if (f > 0) { ctx.fillStyle = '#5fd38d'; ctx.fillRect(x + bw * 0.12, y0 + H * (1 - f / top), bw * 0.76, H * f / top); }
      if (D[i] > 1e-6) { ctx.fillStyle = GOLD; ctx.fillRect(x + bw * 0.04, y0 + H * (1 - D[i] / top) - 1, bw * 0.92, 2); }
      if (i === lastShot) { ctx.strokeStyle = GOLD; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y0, bw - 2, H); }
      if (showLab) {
        ctx.font = `${fs.toFixed(1)}px ${KFONT}`; ctx.fillStyle = MUTED; ctx.textAlign = 'center';
        ctx.fillText(`|${lab(i)}⟩`, x + bw / 2, h - 5);
      }
    });
    ctx.strokeStyle = 'rgba(154,160,208,0.35)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x0, y0 + H + 0.5); ctx.lineTo(w - 8, y0 + H + 0.5); ctx.stroke();
    ctx.textAlign = 'left'; ctx.font = `12px ${FONT}`;
    if (!tot) { ctx.fillStyle = MUTED; ctx.fillText('金の線 = 予想の確率', x0, 22); return; }
    ctx.fillStyle = MUTED;
    ctx.fillText(`${tot} 回`, x0, 22);
    if (lastShot >= 0) { ctx.fillStyle = GOLD; ctx.font = `17px ${KFONT}`; ctx.fillText(`結果 |${lab(lastShot)}⟩`, x0 + 64, 23); }
  }

  // ---- truth table for classical circuits ----
  function renderTable() {
    const io = circ.io, on = !!io && Math.max(...io.ins, ...io.outs.map((o) => o[0])) < circ.n;
    $('table').hidden = !on;
    histC.hidden = on;
    $('shot1').hidden = on; $('shot1000').hidden = on;
    $('outTitle').textContent = on ? '真理値表' : '測定結果';
    if (!on) return;
    const k = io.ins.length;
    let html = '<table><tr>' + io.ins.map((q, j) => `<th>${io.names ? io.names[j] : 'q' + q}</th>`).join('') + '<th class="sep">→</th>' + io.outs.map(([q, name]) => `<th>${name}</th>`).join('') + '</tr>';
    for (let m = 0; m < 1 << k; m++) {
      const bits = io.ins.map((q, j) => [q, (m >> (k - 1 - j)) & 1]);
      const c2 = { n: circ.n, input: circ.input.slice(), cols: circ.cols };
      for (const [q, v] of bits) c2.input[q] = v;
      const d = Q.dist(c2), i = d.findIndex((v) => v > 0.999), s = i < 0 ? null : i.toString(2).padStart(circ.n, '0');
      const cur = bits.every(([q, v]) => circ.input[q] === v);
      html += `<tr class="row${cur ? ' on' : ''}" data-m="${m}">` + bits.map(([, v]) => `<td>${v}</td>`).join('') + '<td class="sep">→</td>' +
        io.outs.map(([q]) => `<td class="out">${s ? s[q] : '?'}</td>`).join('') + '</tr>';
    }
    $('table').innerHTML = html + '</table>';
    for (const tr of $('table').querySelectorAll('tr.row')) {
      tr.addEventListener('click', () => { const m = +tr.dataset.m; setInput(io.ins.map((q, j) => [q, (m >> (k - 1 - j)) & 1])); });
    }
  }

  // ---- HUD ----
  const fmt = (v) => (v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
  function coef(re, im, always) {
    const zr = Math.abs(re) < 0.005, zi = Math.abs(im) < 0.005;
    if (zi) return always || Math.abs(re) < 0.995 ? fmt(re) : re < 0 ? '−' : '';
    if (zr) return (Math.abs(im) < 0.995 || always ? fmt(im) : im < 0 ? '−' : '') + 'i';
    return `(${fmt(re)}${im < 0 ? '−' : '+'}${Math.abs(im).toFixed(2)}i)`;
  }
  function ket(st) {
    const terms = [];
    for (let i = 0; i < st[0].length; i++) if (st[0][i] ** 2 + st[1][i] ** 2 > 1e-6) terms.push(i);
    // more than 4 terms: show the largest ones
    const amp2 = (i) => st[0][i] ** 2 + st[1][i] ** 2;
    const pick = terms.length > 4 ? terms.slice().sort((a, b) => amp2(b) - amp2(a) || a - b).slice(0, 3) : terms;
    let s = '';
    pick.forEach((i, k) => {
      let c = coef(st[0][i], st[1][i], false);
      const neg = c.startsWith('−') && k > 0;
      if (neg) c = c.slice(1);
      s += (k ? (neg ? ' − ' : ' + ') : '') + c + `|${lab(i)}⟩`;
    });
    return s + (terms.length > pick.length ? ' + …' : '');
  }
  function kind(st) {
    let mx = 0;
    for (let i = 0; i < st[0].length; i++) mx = Math.max(mx, st[0][i] ** 2 + st[1][i] ** 2);
    if (mx > 0.999) return '確定';
    for (let q = 0; q < circ.n; q++) { const v = Q.bloch(st[0], st[1], circ.n, q); if (Math.hypot(...v) < 0.97) return 'もつれ'; }
    return '重ね合わせ';
  }
  const hud = $('hud');
  let hudText = '';
  function updateHud() {
    const pr = presetOn >= 0 ? QP[presetOn] : null, st = traj.states[p], s = stops();
    const at = s.filter((v) => v <= p).length - 1;
    const name = pr ? pr.name : compiled ? compiled.name : '自分の回路', tip = pr ? pr.tip : compiled ? compiled.tip : '';
    const html = `<b>${name}</b>` + (tip ? `<br><span class="tip">${tip}</span>` : '') +
      `<br>ステップ ${at} / ${s.length - 1}　<span class="state">${kind(st)}</span><br><span class="ket">${ket(st)}</span>`;
    if (html !== hudText) { hud.innerHTML = html; hudText = html; }
  }

  function draw(now) {
    const V = view(now);
    if (playing || anim) follow(V.k);
    drawCirc(V);
    drawBloch(V);
    drawAmp(V);
    drawHist();
    updateHud();
  }

  // ---- palette and dragging ----
  const palette = $('palette');
  const tiles = {};
  for (const code of PAL) {
    const b = document.createElement('button');
    b.className = 'gate' + (COLOR[code] ? '' : ' dark');
    if (COLOR[code]) b.style.background = COLOR[code];
    b.textContent = LABEL[code];
    b.title = NAME[code];
    palette.appendChild(b);
    tiles[code] = b;
    b.addEventListener('pointerdown', (e) => startDrag(e, { code, from: null, el: b }));
  }
  function setTool(code) {
    tool = code;
    for (const [k, b] of Object.entries(tiles)) b.classList.toggle('on', k === code);
    dirty = true;
  }

  let drag = null, hover = null, ghost = null;
  function hit(cx, cy) {
    const r = circC.getBoundingClientRect(), x = cx - r.left, y = cy - r.top;
    const wr = circWrap.getBoundingClientRect();
    if (cx < wr.left || cx > wr.right || cy < wr.top || cy > wr.bottom) return { zone: 'out' };
    if (y < L.top - 2) return { zone: 'head', k: Math.max(0, Math.min(circ.cols.length, Math.round((x - L.left) / L.cw))) };
    const q = Math.floor((y - L.top) / L.rh), c = Math.floor((x - L.left) / L.cw);
    if (q < 0 || q >= circ.n) return { zone: 'none' };
    if (x - circWrap.scrollLeft < L.left) return { zone: 'input', q };
    if (c >= 0 && c < L.nc) return { zone: 'cell', c, q };
    return { zone: 'none' };
  }
  function startDrag(e, d) {
    drag = Object.assign(d, { x: e.clientX, y: e.clientY, moved: false, id: e.pointerId });
    e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  }
  function moveDrag(e) {
    if (!drag || e.pointerId !== drag.id) return;
    if (!drag.moved && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 6) {
      drag.moved = true;
      ghost = document.createElement('div');
      ghost.className = 'gate ghost' + (COLOR[drag.code] ? '' : ' dark');
      if (COLOR[drag.code]) ghost.style.background = COLOR[drag.code];
      ghost.style.display = 'grid'; ghost.style.placeItems = 'center';
      ghost.textContent = LABEL[drag.code];
      document.body.appendChild(ghost);
    }
    if (drag.moved) {
      ghost.style.left = e.clientX + 'px'; ghost.style.top = e.clientY + 'px';
      const h = hit(e.clientX, e.clientY);
      hover = h.zone === 'cell' ? h : null;
      dirty = true;
    }
  }
  function endDrag(e, cancel) {
    if (!drag || e.pointerId !== drag.id) return;
    const d = drag;
    drag = null;
    if (ghost) { ghost.remove(); ghost = null; }
    hover = null;
    dirty = true;
    if (cancel) return;
    const h = hit(e.clientX, e.clientY);
    if (!d.moved) {
      if (d.from) removeAt(d.from.c, d.from.q);
      else setTool(tool === d.code ? null : d.code);
      return;
    }
    if (h.zone === 'cell') { if (d.from) moveGate(d.from.c, d.from.q, h.c, h.q); else place(h.c, h.q, d.code); }
    else if (d.from) removeAt(d.from.c, d.from.q);
  }
  for (const el of [palette, circC]) {
    el.addEventListener('pointermove', moveDrag);
    el.addEventListener('pointerup', (e) => endDrag(e, false));
    el.addEventListener('pointercancel', (e) => endDrag(e, true));
  }

  let scrub = null;
  circC.addEventListener('pointerdown', (e) => {
    const h = hit(e.clientX, e.clientY);
    if (h.zone === 'head') {
      stop(); p = h.k; dirty = true;
      scrub = e.pointerId; circC.setPointerCapture(e.pointerId);
      return;
    }
    if (h.zone === 'input') { setInput([[h.q, circ.input[h.q] ^ 1]]); return; }
    if (h.zone !== 'cell') return;
    const code = circ.cols[h.c] && circ.cols[h.c][h.q];
    if (tool) { place(h.c, h.q, tool); return; }
    if (code) startDrag(e, { code, from: { c: h.c, q: h.q } });
  });
  circC.addEventListener('pointermove', (e) => {
    if (scrub === e.pointerId) {
      const r = circC.getBoundingClientRect();
      const k = Math.max(0, Math.min(circ.cols.length, Math.round((e.clientX - r.left - L.left) / L.cw)));
      if (k !== p) { p = k; dirty = true; }
      return;
    }
    if (tool && !drag && e.pointerType === 'mouse') {
      const h = hit(e.clientX, e.clientY), nh = h.zone === 'cell' ? h : null;
      if ((nh && (!hover || nh.c !== hover.c || nh.q !== hover.q)) || (!nh && hover)) { hover = nh; dirty = true; }
    }
  });
  const endScrub = (e) => { if (scrub === e.pointerId) scrub = null; };
  circC.addEventListener('pointerup', endScrub);
  circC.addEventListener('pointercancel', endScrub);
  circC.addEventListener('pointerleave', () => { if (!drag && hover) { hover = null; dirty = true; } });

  ampC.addEventListener('pointermove', (e) => {
    if (!ampGrid) return;
    const r = ampC.getBoundingClientRect(), x = e.clientX - r.left - ampGrid.ox, y = e.clientY - r.top - ampGrid.oy;
    const c = Math.floor(x / ampGrid.cell), row = Math.floor(y / ampGrid.cell), i = row * ampGrid.cols + c;
    const ni = c >= 0 && c < ampGrid.cols && row >= 0 && i < ampGrid.cnt ? (ampGrid.list ? ampGrid.list[i] : i) : -1;
    if (ni !== ampHover) { ampHover = ni; dirty = true; }
  });
  ampC.addEventListener('pointerleave', () => { if (ampHover >= 0) { ampHover = -1; dirty = true; } });

  // ---- panel ----
  const panel = $('panel'), playBtn = $('play'), play2 = $('play2');
  function updateButtons() {
    const w = playing ? '一時停止' : '再生';
    playBtn.textContent = w;
    play2.querySelector('.w').textContent = w;
    play2.querySelector('.i').textContent = playing ? '❚❚' : '▶';
    play2.title = w;
  }

  function renderPresets() {
    for (const group of ['classic', 'quantum']) {
      const boxEl = $('pre-' + group);
      boxEl.innerHTML = '';
      QP.forEach((pr, k) => {
        if (pr.group !== group) return;
        const b = document.createElement('button');
        b.textContent = pr.name;
        if (k === presetOn) b.className = 'on';
        b.addEventListener('click', () => { loadPreset(k); b.blur(); });
        boxEl.appendChild(b);
      });
    }
    renderC2Q();
  }

  // ---- classical -> quantum: formula, algorithm, compiled circuit ----
  const ALGO = [['eval', '計算'], ['par', '並列'], ['grover', 'グローバー'], ['dj', 'ドイチュ・ジョザ']];
  const fIn = $('c2qf'), infoEl = $('c2q-info');
  const squash = (t) => t.replace(/\s+/g, '');
  const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  function renderC2Q() {
    const fb = $('c2q-f'), ab = $('c2q-a'), cur = squash(fIn.value);
    fb.innerHTML = ''; ab.innerHTML = '';
    for (const [name, text] of QF) {
      const b = document.createElement('button');
      b.textContent = name;
      b.title = text;
      if (squash(text) === cur) b.className = 'on';
      b.addEventListener('click', () => { fIn.value = text; c2qMsg = null; renderC2Q(); b.blur(); });
      fb.appendChild(b);
    }
    for (const [key, name] of ALGO) {
      const b = document.createElement('button');
      b.textContent = name;
      if (key === c2qAlgo) b.className = 'on';
      b.addEventListener('click', () => { c2qAlgo = key; if (c2qMsg && c2qMsg.err) c2qMsg = null; renderC2Q(); b.blur(); });
      ab.appendChild(b);
    }
    const m = c2qMsg && (c2qMsg.err || compiled) ? c2qMsg : null;
    infoEl.textContent = m ? m.text : '';
    infoEl.classList.toggle('err', !!(m && m.err));
  }
  function runC2Q(algo) {
    c2qAlgo = algo;
    const r = C2Q.compile(fIn.value, algo, MAXQ, MAXC);
    if (r.error) { c2qMsg = { text: r.error, err: true }; renderC2Q(); return; }
    const I = r.info, pct = (v) => +(v * 100).toFixed(1) + '%';
    let t = `入力 ${I.k}${I.out ? '＋出力 1' : ''}＋補助 ${I.anc}　列 ${I.cols}`;
    if (I.note) t += `　${I.note}　成功 ${pct(I.success)}`;
    else if (I.quantum) t += `　古典 ${I.classical} 回 → 量子 ${I.quantum} 回` + (I.success !== undefined ? `　成功 ${pct(I.success)}` : '');
    c2qMsg = { text: t };
    const name = ALGO.find(([key]) => key === algo)[1];
    loadCircuit(r.circ, -1, { algo, name, tip: `f = <code>${esc(fIn.value.trim().replace(/\s+/g, ' '))}</code>` });
  }
  fIn.addEventListener('input', () => { if (c2qMsg && c2qMsg.err) c2qMsg = null; renderC2Q(); });
  fIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); fIn.blur(); runC2Q(c2qAlgo); } });

  // playback speed slider (log scale)
  {
    const d = { min: 0.25, max: 4, def: 1 };
    const box = document.createElement('div');
    box.className = 'param';
    const labEl = document.createElement('span'), out = document.createElement('output'), inp = document.createElement('input');
    labEl.textContent = '再生速度';
    inp.type = 'range'; inp.min = 0; inp.max = 1000; inp.step = 1;
    const toPos = (v) => Math.round(Math.log(v / d.min) / Math.log(d.max / d.min) * 1000);
    const fromPos = (q) => d.min * Math.pow(d.max / d.min, q / 1000);
    const show = (v) => { out.textContent = v.toFixed(v < 1 ? 2 : 1) + ' 倍'; };
    inp.value = toPos(d.def); show(d.def);
    inp.addEventListener('input', () => { speed = fromPos(+inp.value); show(speed); });
    inp.addEventListener('change', () => inp.blur());
    box.append(labEl, out, inp);
    $('view-params').appendChild(box);
  }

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
    layout();
  }
  const click = (id, fn) => $(id).addEventListener('click', (e) => { fn(); e.currentTarget.blur(); });
  click('play', togglePlay);
  click('play2', togglePlay);
  click('c2qRun', () => runC2Q(c2qAlgo));
  click('back', () => step(-1));
  click('fwd', () => step(1));
  click('reset', reset);
  click('undo', undo);
  click('clear', () => { if (circ.cols.length || circ.input.some(Boolean)) edit(() => { circ.cols = []; circ.input = circ.input.map(() => 0); circ.io = null; circ.labels = null; }); });
  click('hide', () => setPanel(false));
  click('show', () => setPanel(true));
  click('qminus', () => setN(circ.n - 1));
  click('qplus', () => setN(circ.n + 1));
  click('shot1', () => { const r = Q.shots(circ, 1, Math.random); shotsList.push(r[0]); lastShot = r[0]; dirty = true; });
  click('shot1000', () => { shotsList.push(...Q.shots(circ, 1000, Math.random)); lastShot = -1; dirty = true; });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
    if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); undo(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case ' ': e.preventDefault(); togglePlay(); break;
      case 'ArrowRight': e.preventDefault(); step(1); break;
      case 'ArrowLeft': e.preventDefault(); step(-1); break;
      case 'r': case 'R': reset(); break;
      case 'h': case 'H': setPanel(panel.hidden); break;
      case 'Escape': setTool(null); break;
      default: return;
    }
  });

  circWrap.addEventListener('scroll', () => { dirty = true; });
  const ro = new ResizeObserver(() => layout());
  for (const el of [circWrap, $('ampBox'), $('outBox')]) ro.observe(el);

  // ---- main loop ----
  function frame(now) {
    if (anim && now - anim.t0 >= anim.dur) { anim = null; holdUntil = now + 380 / speed; dirty = true; }
    if (playing && !anim && now >= holdUntil && !stepTo(nextK(p), now)) { playing = false; updateButtons(); }
    if (anim) dirty = true;
    if (dirty) { dirty = false; draw(now); }
    requestAnimationFrame(frame);
  }

  if (/[?&]debug\b/.test(location.search)) {
    window.__q = { get circ() { return circ; }, get p() { return p; }, get traj() { return traj; }, loadPreset, place, setN, step, togglePlay, runC2Q, get compiled() { return compiled; }, get shown() { return shown; }, get playing() { return playing; } };
  }

  renderPresets();
  loadPreset(QP.findIndex((x) => x.name === 'ベル状態'));
  playing = false;
  updateButtons();
  requestAnimationFrame(frame);
})();
