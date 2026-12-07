// 4D regular polytopes: rotate in the six planes, project to 3D (perspective or parallel) or cut at w = h, draw on a 2D canvas.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const cv = $('view'), ctx = cv.getContext('2d'), box = $('viewBox'), hud = $('hud'), panel = $('panel');
  const DPR = Math.min(2, window.devicePixelRatio || 1);

  const INFO = {
    5: { name: '正五胞体', cell: '正四面体', sym: '{3,3,3}', F: 10 },
    8: { name: '正八胞体（超立方体）', cell: '立方体', sym: '{4,3,3}', F: 24 },
    16: { name: '正十六胞体', cell: '正四面体', sym: '{3,3,4}', F: 32 },
    24: { name: '正二十四胞体', cell: '正八面体', sym: '{3,4,3}', F: 96 },
    120: { name: '正百二十胞体', cell: '正十二面体', sym: '{5,3,3}', F: 720 },
    600: { name: '正六百胞体', cell: '正四面体', sym: '{3,3,5}', F: 1200 },
  };
  const cache = {};
  const poly = () => cache[S.p] || (cache[S.p] = Poly.build(S.p));

  // rotation planes: [key, axis i, axis j]
  const PLANES = [['xw', 0, 3], ['yw', 1, 3], ['zw', 2, 3], ['xy', 0, 1], ['xz', 0, 2], ['yz', 1, 2]];
  const SP_PRESETS = {
    one: { xw: 0.4 },
    double: { xw: 0.4, yz: 0.4 },
    three: { xz: 0.35, yz: 0.12 },
    zero: {},
  };
  const S = {
    p: 8, view: 'proj', proj: 'persp', D: 2.2, h: 0, sweep: false, ghost: true, wcol: true, dots: true, cell: false, ci: 0,
    sp: { xw: 0.35, yw: 0, zw: 0, xy: 0, xz: 0, yz: 0.12 }, drag: 3, zoom: 1, run: true,
  };

  // ---------------------------------------------------------------- colours
  const hex = (c) => { const v = parseInt(c.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  const WRAMP = ['#3a9fd6', '#8a8ca0', '#c99426'].map(hex);
  const wRGB = (t) => {
    t = Math.min(1, Math.max(0, t));
    const k = t < 0.5 ? 0 : 1, u = t < 0.5 ? t * 2 : t * 2 - 1;
    return WRAMP[k].map((v, j) => Math.round(v + (WRAMP[k + 1][j] - v) * u));
  };
  const HI = '#5fd38d';

  // ---------------------------------------------------------------- rotation (R maps body coordinates to view coordinates)
  let R = null;
  function rotL(i, j, a) {
    const c = Math.cos(a), s = Math.sin(a);
    for (let k = 0; k < 4; k++) {
      const ri = R[i * 4 + k], rj = R[j * 4 + k];
      R[i * 4 + k] = c * ri - s * rj;
      R[j * 4 + k] = s * ri + c * rj;
    }
  }
  function resetR() {
    R = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
    rotL(0, 2, -0.55); rotL(1, 2, 0.4);
  }
  function orthonormalize() {
    for (let i = 0; i < 4; i++) {
      for (let j = 0; j < i; j++) {
        let d = 0;
        for (let k = 0; k < 4; k++) d += R[i * 4 + k] * R[j * 4 + k];
        for (let k = 0; k < 4; k++) R[i * 4 + k] -= d * R[j * 4 + k];
      }
      let n = 0;
      for (let k = 0; k < 4; k++) n += R[i * 4 + k] ** 2;
      n = Math.sqrt(n);
      for (let k = 0; k < 4; k++) R[i * 4 + k] /= n;
    }
  }
  resetR();

  // ---------------------------------------------------------------- projection
  const C3 = 4; // 3D camera distance (circumradius 1)
  let M4 = 1;   // largest projected radius for the current 4D perspective, keeps the size steady while rotating
  function updM4() {
    M4 = 1;
    if (S.proj !== 'persp') return;
    M4 = 0;
    for (let k = 0; k <= 400; k++) {
      const w = -1 + k / 200;
      M4 = Math.max(M4, (Math.sqrt(Math.max(0, 1 - w * w)) * S.D) / (S.D - w));
    }
  }
  let P = [], Q = []; // P: view 4D coordinates; Q: screen [x, y, depth]
  function transform() {
    const { V } = poly();
    const persp = S.view === 'proj' && S.proj === 'persp';
    const W = cv.width, H = cv.height, sc = (0.46 * Math.min(W, H) * S.zoom) / (C3 / (C3 - 1));
    P.length = V.length; Q.length = V.length;
    for (let n = 0; n < V.length; n++) {
      const v = V[n], p = P[n] || (P[n] = [0, 0, 0, 0]), q = Q[n] || (Q[n] = [0, 0, 0]);
      for (let i = 0; i < 4; i++) p[i] = R[i * 4] * v[0] + R[i * 4 + 1] * v[1] + R[i * 4 + 2] * v[2] + R[i * 4 + 3] * v[3];
      const k4 = persp ? S.D / (S.D - p[3]) / M4 : 1;
      to2d(p[0] * k4, p[1] * k4, p[2] * k4, q, W, H, sc);
    }
    return sc;
  }
  function to2d(x, y, z, q, W, H, sc) {
    const f = C3 / (C3 - z);
    q[0] = W / 2 + x * f * sc;
    q[1] = H / 2 - y * f * sc;
    q[2] = z;
  }

  // ---------------------------------------------------------------- cross-section at w = h
  let sect = null;
  function section() {
    const { E, C } = poly(), h = S.h;
    const at = new Map(), keyIdx = new Map(), pts = [];
    E.forEach(([a, b], k) => {
      const wa = P[a][3] - h, wb = P[b][3] - h;
      if (wa < 0 === wb < 0) return;
      const t = wa / (wa - wb), pa = P[a], pb = P[b];
      const x = pa[0] + (pb[0] - pa[0]) * t, y = pa[1] + (pb[1] - pa[1]) * t, z = pa[2] + (pb[2] - pa[2]) * t;
      const key = `${Math.round(x * 1e7)},${Math.round(y * 1e7)},${Math.round(z * 1e7)}`;
      let id = keyIdx.get(key);
      if (id === undefined) { id = pts.length; keyIdx.set(key, id); pts.push([x, y, z]); }
      at.set(k, id);
    });
    const faces = [];
    for (const c of C) {
      const ids = [...new Set(c.e.map((k) => at.get(k)).filter((i) => i !== undefined))];
      if (ids.length < 3) continue;
      const cen = [0, 1, 2].map((j) => ids.reduce((s, i) => s + pts[i][j], 0) / ids.length);
      const a = sub(pts[ids[0]], cen);
      let N = [0, 0, 0], best = 0;
      for (const i of ids) { const n = cross(a, sub(pts[i], cen)), l = len(n); if (l > best) { best = l; N = n; } }
      if (best < 1e-12) continue;
      const b = cross(N, a);
      ids.sort((i, j) => { const di = sub(pts[i], cen), dj = sub(pts[j], cen); return Math.atan2(dt(di, b), dt(di, a)) - Math.atan2(dt(dj, b), dt(dj, a)); });
      faces.push({ ids, cen, N });
    }
    const all = [0, 1, 2].map((j) => (pts.length ? pts.reduce((s, p) => s + p[j], 0) / pts.length : 0));
    const used = new Set(), edges = new Set();
    for (const f of faces) {
      if (dt(f.N, sub(f.cen, all)) < 0) f.N = f.N.map((v) => -v);
      const l = len(f.N); f.N = f.N.map((v) => v / l);
      f.ids.forEach((i, k) => { used.add(i); const j = f.ids[(k + 1) % f.ids.length]; edges.add(i < j ? `${i},${j}` : `${j},${i}`); });
    }
    sect = { pts, faces, edges: [...edges].map((s) => s.split(',').map(Number)), nv: used.size };
  }
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const dt = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const len = (a) => Math.hypot(a[0], a[1], a[2]);

  // ---------------------------------------------------------------- drawing
  const LIGHT = (() => { const l = [-0.45, 0.6, 0.66], n = len(l); return l.map((v) => v / n); })();
  // marks are grouped by depth level (far first) and colour level, one path per group
  const DL = 8, CL = 24;
  const buckets = Array.from({ length: DL * CL }, () => []);
  const depthLevel = (z) => Math.min(DL - 1, Math.max(0, Math.floor(((z + 1) / 2) * DL)));
  const colorLevel = (w) => (S.wcol ? Math.min(CL - 1, Math.max(0, Math.round(((w + 1) / 2) * (CL - 1)))) : 0);
  const levelCss = (c) => (S.wcol ? `rgb(${wRGB(c / (CL - 1))})` : '#d8dcf5');
  function drawEdges(alphaMul, widthMul) {
    const { E } = poly();
    for (const b of buckets) b.length = 0;
    for (let k = 0; k < E.length; k++) {
      const [a, b] = E[k];
      buckets[depthLevel((Q[a][2] + Q[b][2]) / 2) * CL + colorLevel((P[a][3] + P[b][3]) / 2)].push(k);
    }
    const base = (E.length > 500 ? 0.8 : E.length > 200 ? 1.1 : 1.6) * DPR * widthMul;
    ctx.lineCap = 'butt'; // round caps on overlapping translucent strokes cost ~3x
    for (let d = 0; d < DL; d++) {
      const t = (d + 0.5) / DL;
      ctx.globalAlpha = alphaMul * (0.3 + 0.7 * t);
      ctx.lineWidth = base * (0.7 + 0.8 * t);
      for (let c = 0; c < CL; c++) {
        const list = buckets[d * CL + c];
        if (!list.length) continue;
        ctx.strokeStyle = levelCss(c);
        ctx.beginPath();
        for (const k of list) { const [a, b] = E[k]; ctx.moveTo(Q[a][0], Q[a][1]); ctx.lineTo(Q[b][0], Q[b][1]); }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }
  function drawDots() {
    const { V } = poly();
    const r0 = (V.length > 300 ? 1.1 : V.length > 60 ? 1.8 : 3) * DPR;
    for (const b of buckets) b.length = 0;
    for (let n = 0; n < V.length; n++) buckets[depthLevel(Q[n][2]) * CL + colorLevel(P[n][3])].push(n);
    for (let d = 0; d < DL; d++) {
      const t = (d + 0.5) / DL, r = r0 * (0.7 + 0.6 * t);
      ctx.globalAlpha = 0.4 + 0.6 * t;
      for (let c = 0; c < CL; c++) {
        const list = buckets[d * CL + c];
        if (!list.length) continue;
        ctx.fillStyle = levelCss(c);
        ctx.beginPath();
        for (const n of list) { ctx.moveTo(Q[n][0] + r, Q[n][1]); ctx.arc(Q[n][0], Q[n][1], r, 0, 2 * Math.PI); }
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  }
  function drawCell() {
    const { E, C } = poly(), c = C[S.ci % C.length];
    ctx.strokeStyle = HI; ctx.lineWidth = 2.6 * DPR; ctx.lineCap = 'round';
    ctx.beginPath();
    for (const k of c.e) { const [a, b] = E[k]; ctx.moveTo(Q[a][0], Q[a][1]); ctx.lineTo(Q[b][0], Q[b][1]); }
    ctx.stroke();
    ctx.fillStyle = HI;
    for (const n of c.v) { ctx.beginPath(); ctx.arc(Q[n][0], Q[n][1], 2.6 * DPR, 0, 2 * Math.PI); ctx.fill(); }
  }
  function drawSection(sc) {
    const W = cv.width, H = cv.height, { pts, faces, edges } = sect;
    const q = pts.map((p) => { const o = [0, 0, 0]; to2d(p[0], p[1], p[2], o, W, H, sc); return o; });
    const base = [201, 148, 38];
    faces.sort((a, b) => a.cen[2] - b.cen[2]);
    ctx.lineJoin = 'round';
    for (const f of faces) {
      const l = 0.35 + 0.65 * Math.max(0, dt(f.N, LIGHT));
      ctx.fillStyle = `rgba(${base.map((v) => Math.round(v * l)).join(',')},0.72)`;
      ctx.beginPath();
      f.ids.forEach((i, k) => (k ? ctx.lineTo(q[i][0], q[i][1]) : ctx.moveTo(q[i][0], q[i][1])));
      ctx.closePath(); ctx.fill();
    }
    ctx.strokeStyle = '#f2f0e6'; ctx.lineWidth = 1.4 * DPR; ctx.globalAlpha = 0.9;
    ctx.beginPath();
    for (const [i, j] of edges) { ctx.moveTo(q[i][0], q[i][1]); ctx.lineTo(q[j][0], q[j][1]); }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  function draw() {
    const W = cv.width, H = cv.height;
    ctx.fillStyle = '#090a18';
    ctx.fillRect(0, 0, W, H);
    const sc = transform();
    if (S.view === 'proj') {
      drawEdges(1, 1);
      if (S.dots) drawDots();
      if (S.cell) drawCell();
    } else {
      section();
      if (S.ghost) drawEdges(0.22, 0.8);
      if (S.cell) drawCell();
      drawSection(sc);
    }
    updHud();
  }

  // ---------------------------------------------------------------- HUD and panel
  const fmt = (n) => n.toLocaleString('en-US');
  function updHud() {
    const { V, E, C } = poly(), I = INFO[S.p];
    let t = `<b>${I.name}</b>`;
    if (S.view === 'proj') t += `<br>頂点 ${fmt(V.length)}・辺 ${fmt(E.length)}・面 ${fmt(I.F)}・胞 ${fmt(C.length)}`;
    else if (sect.faces.length) t += `<br>w = ${S.h.toFixed(2)} の断面<br>頂点 ${sect.nv}・辺 ${sect.edges.length}・面 ${sect.faces.length}`;
    else t += `<br>w = ${S.h.toFixed(2)} の断面<br>切り口なし`;
    if (S.cell) t += `<br><span style="color:${HI}">胞 ${(S.ci % C.length) + 1} / ${C.length}（${I.cell}）</span>`;
    if (hud.innerHTML !== t) hud.innerHTML = t;
  }
  const sliders = {};
  (function buildSpeeds() {
    const host = $('speeds');
    for (const [k] of PLANES) {
      const d = document.createElement('div');
      d.className = 'param';
      d.innerHTML = `<span>${k.toUpperCase()} 面</span><output></output><input type="range" min="-1" max="1" step="0.01">`;
      const inp = d.querySelector('input'), out = d.querySelector('output');
      inp.addEventListener('input', () => { S.sp[k] = +inp.value; out.textContent = fmtSp(S.sp[k]); saveHashSoon(); kick(); });
      sliders[k] = { inp, out };
      host.appendChild(d);
    }
  })();
  const fmtSp = (v) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2);
  function updPanel() {
    const on = (sel, attr, val) => { for (const b of document.querySelectorAll(sel)) b.classList.toggle('on', b.dataset[attr] === String(val)); };
    on('#polys button', 'p', S.p);
    on('#views button', 'v', S.view);
    on('#projs button', 'q', S.proj);
    on('#drags button', 'd', S.drag);
    $('projBox').hidden = S.view !== 'proj';
    $('cutBox').hidden = S.view !== 'cut';
    $('distRow').hidden = S.proj !== 'persp';
    $('dist').value = S.D; $('dOut').textContent = S.D.toFixed(2);
    $('cut').value = S.h; $('hOut').textContent = S.h.toFixed(2);
    $('sweep').checked = S.sweep; $('ghost').checked = S.ghost;
    $('wcol').checked = S.wcol; $('dots').checked = S.dots; $('cell').checked = S.cell;
    $('dots').parentElement.hidden = S.view !== 'proj';
    $('nextCell').hidden = !S.cell;
    $('keyW').hidden = !S.wcol;
    $('pause').textContent = S.run ? '止める' : '動かす';
    for (const [k] of PLANES) { sliders[k].inp.value = S.sp[k]; sliders[k].out.textContent = fmtSp(S.sp[k]); }
    const { V, E, C } = poly(), I = INFO[S.p];
    $('stats').innerHTML = `<dt>頂点</dt><dd>${fmt(V.length)}</dd><dt>辺</dt><dd>${fmt(E.length)}</dd><dt>面</dt><dd>${fmt(I.F)}</dd>` +
      `<dt>胞</dt><dd>${fmt(C.length)}</dd><dt>胞の形</dt><dd>${I.cell}</dd><dt>シュレーフリ記号</dt><dd>${I.sym}</dd>`;
  }
  $('ramp').style.background = `linear-gradient(90deg, ${WRAMP.map((c) => `rgb(${c})`).join(', ')})`;

  // ---------------------------------------------------------------- animation loop
  let last = 0, raf = 0, dirty = true, sweepT = 0;
  const moving = () => S.run && (PLANES.some(([k]) => S.sp[k] !== 0) || (S.view === 'cut' && S.sweep));
  function frame(t) {
    raf = 0;
    const dtS = last ? Math.min(0.05, (t - last) / 1000) : 0;
    last = t;
    if (S.run) {
      for (const [k, i, j] of PLANES) if (S.sp[k]) rotL(i, j, S.sp[k] * dtS);
      if (S.view === 'cut' && S.sweep) {
        sweepT += dtS * 0.5;
        S.h = 0.98 * Math.sin(sweepT);
        $('cut').value = S.h; $('hOut').textContent = S.h.toFixed(2);
      }
      orthonormalize();
    }
    draw();
    dirty = false;
    if (moving()) raf = requestAnimationFrame(frame);
    else last = 0;
  }
  function kick() { if (!raf) raf = requestAnimationFrame(frame); }

  function resize() {
    const w = Math.max(1, Math.round(box.clientWidth * DPR)), h = Math.max(1, Math.round(box.clientHeight * DPR));
    if (w === cv.width && h === cv.height) return;
    cv.width = w; cv.height = h;
    kick();
  }
  new ResizeObserver(resize).observe(box);

  // ---------------------------------------------------------------- input
  const ptrs = new Map();
  cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, [e.clientX, e.clientY]); cv.classList.add('drag'); });
  cv.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) return;
    const q = [e.clientX, e.clientY];
    if (ptrs.size === 1) {
      const k = 0.01, dx = q[0] - p[0], dy = q[1] - p[1];
      const four = (S.drag === 4) !== e.shiftKey;
      rotL(0, four ? 3 : 2, -dx * k);
      rotL(1, four ? 3 : 2, dy * k);
      kick();
    } else if (ptrs.size === 2) {
      const o = [...ptrs.values()].find((v) => v !== p);
      const d0 = Math.hypot(p[0] - o[0], p[1] - o[1]), d1 = Math.hypot(q[0] - o[0], q[1] - o[1]);
      if (d0 > 0 && d1 > 0) setZoom(S.zoom * (d1 / d0));
    }
    p[0] = q[0]; p[1] = q[1];
  });
  const endPtr = (e) => { ptrs.delete(e.pointerId); if (!ptrs.size) cv.classList.remove('drag'); };
  cv.addEventListener('pointerup', endPtr);
  cv.addEventListener('pointercancel', endPtr);
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    setZoom(S.zoom * Math.exp(-Math.max(-300, Math.min(300, dy)) * 0.0015));
  }, { passive: false });
  function setZoom(z) { S.zoom = Math.min(6, Math.max(0.25, z)); kick(); }

  const click = (id, fn) => $(id).addEventListener('click', (e) => { fn(); e.currentTarget.blur(); });
  const change = () => { updPanel(); saveHashSoon(); kick(); };
  for (const b of document.querySelectorAll('#polys button')) b.addEventListener('click', () => { S.p = +b.dataset.p; S.ci = 0; change(); b.blur(); });
  for (const b of document.querySelectorAll('#views button')) b.addEventListener('click', () => { S.view = b.dataset.v; updM4(); change(); b.blur(); });
  for (const b of document.querySelectorAll('#projs button')) b.addEventListener('click', () => { S.proj = b.dataset.q; updM4(); change(); b.blur(); });
  for (const b of document.querySelectorAll('#drags button')) b.addEventListener('click', () => { S.drag = +b.dataset.d; change(); b.blur(); });
  for (const b of document.querySelectorAll('#spPresets button')) {
    b.addEventListener('click', () => {
      const p = SP_PRESETS[b.dataset.s];
      for (const [k] of PLANES) S.sp[k] = p[k] || 0;
      if (b.dataset.s !== 'zero') S.run = true;
      change(); b.blur();
    });
  }
  $('dist').addEventListener('input', (e) => { S.D = +e.target.value; $('dOut').textContent = S.D.toFixed(2); updM4(); saveHashSoon(); kick(); });
  $('cut').addEventListener('input', (e) => { S.h = +e.target.value; S.sweep = false; $('sweep').checked = false; $('hOut').textContent = S.h.toFixed(2); saveHashSoon(); kick(); });
  $('sweep').addEventListener('change', (e) => { S.sweep = e.target.checked; if (S.sweep) { sweepT = Math.asin(Math.max(-1, Math.min(1, S.h / 0.98))); S.run = true; } change(); e.target.blur(); });
  for (const id of ['ghost', 'wcol', 'dots', 'cell']) $(id).addEventListener('change', (e) => { S[id] = e.target.checked; change(); e.target.blur(); });
  click('nextCell', () => { S.ci = (S.ci + 1) % poly().C.length; kick(); });
  click('pause', () => { S.run = !S.run; updPanel(); kick(); });
  click('reset', () => { resetR(); S.zoom = 1; kick(); });
  function setPanel(on) { panel.hidden = !on; $('show').hidden = on; document.body.classList.toggle('nopanel', !on); }
  click('hide', () => setPanel(false));
  click('show', () => setPanel(true));
  click('save', () => {
    draw();
    cv.toBlob((b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = '4d.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  });
  for (const b of document.querySelectorAll('.tabs button')) {
    b.addEventListener('click', () => {
      for (const o of document.querySelectorAll('.tabs button')) o.classList.toggle('on', o === b);
      $('tab-set').hidden = b.dataset.tab !== 'set';
      $('tab-words').hidden = b.dataset.tab !== 'words';
      b.blur();
    });
  }
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type === 'text') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.type === 'range' && e.key.startsWith('Arrow')) return;
    switch (e.key) {
      case ' ': S.run = !S.run; updPanel(); kick(); break;
      case '0': resetR(); S.zoom = 1; kick(); break;
      case '+': case '=': case ';': setZoom(S.zoom * 1.25); break;
      case '-': case '_': setZoom(S.zoom / 1.25); break;
      case 'h': case 'H': setPanel(panel.hidden); break;
      default: return;
    }
    e.preventDefault();
  });

  // ---------------------------------------------------------------- state in the URL
  let hashTimer = 0;
  function saveHashSoon() {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => {
      const q = { p: S.p, v: S.view, q: S.proj, d: S.D, h: +S.h.toFixed(3), s: PLANES.map(([k]) => S.sp[k]).join('_') };
      if (S.view === 'cut') q.a = S.sweep ? 1 : 0;
      history.replaceState(null, '', '#' + new URLSearchParams(q).toString());
    }, 400);
  }
  (function loadHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (!q.get('p')) return;
    const num = (k, d, a, b) => { const v = parseFloat(q.get(k)); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
    if (INFO[q.get('p')]) S.p = +q.get('p');
    if (['proj', 'cut'].includes(q.get('v'))) S.view = q.get('v');
    if (['persp', 'ortho'].includes(q.get('q'))) S.proj = q.get('q');
    S.D = num('d', S.D, 1.2, 6);
    S.h = num('h', 0, -1, 1);
    S.sweep = q.get('a') === '1';
    const sp = (q.get('s') || '').split('_').map(parseFloat);
    if (sp.length === 6 && sp.every(Number.isFinite)) PLANES.forEach(([k], i) => { S.sp[k] = Math.min(1, Math.max(-1, sp[i])); });
  })();

  updM4();
  updPanel();
  resize();
  kick();
})();
