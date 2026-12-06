// Page logic of the matter simulator: settings, the event loop, the track view and the plots.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const panel = $('panel');
  const FONT = 'DotGothic16, system-ui, sans-serif';
  const { G, EM, EP, MUM, MUP, PIM, PIP, KM, KP, PR, PB, NE, AL } = MC;

  const PARTS = [[EM, 'e⁻'], [EP, 'e⁺'], [G, 'γ'], [MUM, 'μ⁻'], [MUP, 'μ⁺'], [PIM, 'π⁻'], [PIP, 'π⁺'], [KM, 'K⁻'], [KP, 'K⁺'], [PR, 'p'], [PB, 'p̄'], [NE, 'n'], [AL, 'α']];
  const COL = [];
  COL[G] = '#ffcc4d'; COL[EM] = '#ff6b6b'; COL[EP] = '#5fb8ff'; COL[MUM] = COL[MUP] = '#5fd38d';
  COL[PIM] = COL[PIP] = '#ff9f43'; COL[KM] = COL[KP] = '#c48bff'; COL[PR] = '#4de0e0'; COL[PB] = '#ff7ad9';
  COL[NE] = '#b0b4d8'; COL[AL] = '#f2f0e6'; COL[MC.PI0] = '#ff9f43'; COL[MC.NU] = '#666a88';
  const DASH = (t) => (t === G ? [4, 3] : t === NE ? [1.5, 3] : []);
  const LEG = [[G, 'γ'], [EM, 'e⁻'], [EP, 'e⁺'], [MUM, 'μ'], [PIP, 'π'], [KP, 'K'], [PR, 'p'], [PB, 'p̄'], [NE, 'n'], [AL, 'α']];
  const MATCOL = { air: '#1a2036', water: '#163056', scint: '#1d4646', si: '#363b58', lar: '#29274e', fe: '#4a3a33',
    cu: '#5a3a22', pb: '#3a3d4e', w: '#4a4a54', pbwo4: '#33473a', csi: '#383858', concrete: '#47432f' };
  const MAT = (id) => MATS.find((m) => m.id === id);

  const S = { type: EM, E: 1000, layout: 1, matA: 'pb', tA: 11.2, matB: 'scint', tB: 0.5, rep: 20, cut: 0.1,
    tracks: true, heat: false, anim: true, speed: 1 };

  const PRESETS = [
    { name: '鉛に 1 GeV 電子', type: EM, E: 1000, layout: 1, matA: 'pb', tA: 11.2 },
    { name: '水に 150 MeV 陽子', type: PR, E: 150, layout: 1, matA: 'water', tA: 20 },
    { name: '鉄にミュー粒子', type: MUM, E: 10000, layout: 1, matA: 'fe', tA: 100 },
    { name: '鉄に 50 GeV パイ中間子', type: PIP, E: 50000, layout: 1, matA: 'fe', tA: 200 },
    { name: '水に中性子', type: NE, E: 14, layout: 1, matA: 'water', tA: 50 },
    { name: '鉛に 10 MeV 光子', type: G, E: 10, layout: 1, matA: 'pb', tA: 5 },
    { name: 'ケイ素 0.3 mm に π⁺', type: PIP, E: 1000, layout: 1, matA: 'si', tA: 0.03 },
    { name: '鉛とシンチの層', type: EM, E: 1000, layout: 3, matA: 'pb', tA: 0.5, matB: 'scint', tB: 0.5, rep: 30 },
    { name: 'PbWO₄ に 10 GeV 電子', type: EM, E: 10000, layout: 1, matA: 'pbwo4', tA: 23 },
    { name: '空気に 5 MeV α', type: AL, E: 5, layout: 1, matA: 'air', tA: 5 },
  ];

  // ---------------------------------------------------------------- formatting
  function sig(v, n) {
    const a = Math.abs(v);
    if (a === 0) return '0';
    const d = Math.max(0, n - 1 - Math.floor(Math.log10(a)));
    return v.toFixed(Math.min(d, 6));
  }
  function fmtE(mev) {
    const a = Math.abs(mev);
    if (a >= 1e6) return sig(mev / 1e6, 3) + ' TeV';
    if (a >= 1e3) return sig(mev / 1e3, 3) + ' GeV';
    if (a >= 1) return sig(mev, 3) + ' MeV';
    if (a >= 1e-3) return sig(mev * 1e3, 3) + ' keV';
    return sig(mev * 1e6, 3) + ' eV';
  }
  function fmtL(cm) {
    if (cm >= 100) return sig(cm / 100, 3) + ' m';
    if (cm >= 1) return sig(cm, 3) + ' cm';
    if (cm >= 0.1) return sig(cm * 10, 3) + ' mm';
    return sig(cm * 1e4, 3) + ' μm';
  }

  // ---------------------------------------------------------------- settings panel
  function logSlider(id, outId, min, max, get, set, show, onChange) {
    const inp = $(id), out = $(outId);
    const toPos = (v) => Math.round(Math.log(v / min) / Math.log(max / min) * 1000);
    const fromPos = (q) => min * Math.pow(max / min, q / 1000);
    const sync = () => { inp.value = toPos(get()); out.textContent = show(get()); };
    inp.addEventListener('input', () => { set(fromPos(+inp.value)); out.textContent = show(get()); if (onChange) onChange(false); });
    inp.addEventListener('change', () => { if (onChange) onChange(true); inp.blur(); });
    return sync;
  }
  const nice = (v) => { const p = Math.pow(10, Math.floor(Math.log10(v)) - 2); return Math.round(v / p) * p; };
  const thickText = (id, t) => { const m = MAT(id); return fmtL(t) + ' · ' + sig(t / m.X0cm, 3) + ' X₀ · ' + sig(t / m.lamIcm, 2) + ' λ'; };

  const syncE = logSlider('energy', 'eOut', 1, 1e6, () => S.E, (v) => { S.E = nice(v); }, fmtE, (end) => { if (end) rebuild(); });
  const syncA = logSlider('thickA', 'tOutA', 1e-3, 1e3, () => S.tA, (v) => { S.tA = nice(v); }, (t) => thickText(S.matA, t), (end) => { if (end) rebuild(); });
  const syncB = logSlider('thickB', 'tOutB', 1e-3, 1e3, () => S.tB, (v) => { S.tB = nice(v); }, (t) => thickText(S.matB, t), (end) => { if (end) rebuild(); });
  const syncCut = logSlider('cut', 'cutOut', 0.01, 1, () => S.cut, (v) => { S.cut = nice(v); }, (c) => fmtL(c), (end) => { if (end) rebuild(); });
  const syncSp = logSlider('speed', 'spOut', 0.25, 4, () => S.speed, (v) => { S.speed = v; }, (v) => v.toFixed(v < 1 ? 2 : 1) + ' 倍', null);
  {
    const inp = $('rep');
    inp.addEventListener('input', () => { S.rep = +inp.value; $('repOut').textContent = S.rep + ' 回'; });
    inp.addEventListener('change', () => { rebuild(); inp.blur(); });
  }
  for (const id of ['matA', 'matB']) {
    const sel = $(id);
    for (const m of MATS) { const o = document.createElement('option'); o.value = m.id; o.textContent = m.name; sel.appendChild(o); }
    sel.addEventListener('change', () => { S[id] = sel.value; rebuild(); sel.blur(); });
  }
  const partBtns = PARTS.map(([t, lab]) => {
    const b = document.createElement('button');
    b.textContent = lab;
    b.addEventListener('click', () => { S.type = t; rebuild(); b.blur(); });
    $('particles').appendChild(b);
    return [t, b];
  });
  const LAYOUTS = [[1, '1 層'], [2, '2 層'], [3, '交互']];
  const layBtns = LAYOUTS.map(([k, lab]) => {
    const b = document.createElement('button');
    b.textContent = lab;
    b.addEventListener('click', () => { S.layout = k; rebuild(); b.blur(); });
    $('layout').appendChild(b);
    return [k, b];
  });
  const preBtns = PRESETS.map((p) => {
    const b = document.createElement('button');
    b.textContent = p.name;
    b.addEventListener('click', () => { loadPreset(p); b.blur(); });
    $('presets').appendChild(b);
    return [p, b];
  });
  function loadPreset(p) {
    Object.assign(S, { layout: 1, matB: 'scint', tB: 0.5, rep: 20 }, p);
    delete S.name;
    rebuild();
    for (const [q, b] of preBtns) b.classList.toggle('on', q === p);
    runEvents(1);
  }
  function syncPanel() {
    for (const [t, b] of partBtns) b.classList.toggle('on', t === S.type);
    for (const [k, b] of layBtns) b.classList.toggle('on', k === S.layout);
    $('matA').value = S.matA; $('matB').value = S.matB;
    $('layerB').hidden = S.layout === 1;
    $('repRow').hidden = S.layout !== 3;
    $('rep').value = S.rep; $('repOut').textContent = S.rep + ' 回';
    syncE(); syncA(); syncB(); syncCut(); syncSp();
    const info = (id) => {
      const m = MAT(id), P = MC.prepare(m, S.cut);
      return `<b>${m.name}</b>　ρ ${sig(m.rho, 3)} g/cm³　X₀ ${fmtL(m.X0cm)}　λ ${fmtL(m.lamIcm)}<br>E_c ${fmtE(m.Ec)}　R_M ${fmtL(m.RM)}　I ${sig(m.I, 3)} eV<br>カットのエネルギー e⁻ ${fmtE(P.ecut)}　γ ${fmtE(P.gcut)}`;
    };
    $('matInfo').innerHTML = info(S.matA) + (S.layout === 1 ? '' : '<br>' + info(S.matB));
    $('histTitle').textContent = S.layout === 3 ? '付与エネルギー（2 つめ）' : '付与エネルギー';
  }

  // ---------------------------------------------------------------- world
  let W = null, D = 1;
  const view = { zc: 0, xc: 0, k: 1 };
  const vcv = $('view');
  function viewSize() { const r = vcv.getBoundingClientRect(); return [Math.max(r.width, 50), Math.max(r.height, 50)]; }
  function defaultView() {
    const [w, h] = viewSize();
    view.k = w / (1.24 * D); view.zc = 0.5 * D; view.xc = 0;
    const xs = h / view.k;
    return { z0: -0.12 * D, z1: 1.12 * D, x0: -xs / 2, x1: xs / 2 };
  }
  function rmaxFor() {
    const m = MAT(S.matA), t = S.type;
    if (t === EM || t === EP || t === G) return Math.min(5 * m.RM, 100);
    if (t === MUM || t === MUP) return Math.min(3 * m.RM, 100);
    if ((t === PR || t === AL) && S.E < 1000) {
      const P = MC.prepare(m, S.cut);
      return Math.min(Math.max(0.12 * MC.csda(P, t === PR ? 3 : 4, S.E), 1e-3), 100);
    }
    return Math.min(m.lamIcm, 100);
  }
  function rebuild() {
    stop();
    const A = MAT(S.matA), B = MAT(S.matB);
    const layers = S.layout === 1 ? [{ mat: A, t: S.tA }] : [{ mat: A, t: S.tA, sens: S.layout === 2 }, { mat: B, t: S.tB }];
    const rep = S.layout === 3 ? S.rep : 1;
    D = (S.layout === 1 ? S.tA : S.tA + S.tB) * rep;
    const vb = defaultView(), ny = Math.max(20, Math.min(400, Math.round(320 * (vb.x1 - vb.x0) / (vb.z1 - vb.z0))));
    W = MC.world({ layers, repeat: rep, cut: S.cut, H: Math.max(100, D), nz: 120, nr: 60, rmax: rmaxFor(),
      heat: { z0: vb.z0, z1: vb.z1, x0: vb.x0, x1: vb.x1, nx: 320, ny } });
    MC.use(W);
    last = null; order = null; drawn = 0; anim = null;
    hist = []; hpos = -1; cur = null; updHist();
    syncPanel();
    clearTracks();
    heatDirty = true; plotsDirty = true; viewDirty = true;
  }

  // ---------------------------------------------------------------- running events
  let job = null, last = null, lastMs = 0;
  function runEvents(n) {
    const inf = n === Infinity;
    if (!job) job = { left: n, loop: inf, cur: false, t0: 0 };
    else if (inf) { job.loop = true; job.left = n; }
    else if (job.loop) { job.loop = false; job.left = n; }
    else job.left += n;
    updateButtons();
  }
  // the event in progress is dropped with the world it belongs to
  function stop() { job = null; updateButtons(); }
  const busy = () => !!job && (job.loop || job.left > 1);
  function updateButtons() {
    $('loop').textContent = busy() ? '一時停止' : '連続';
    $('loop').classList.toggle('on', busy());
    if (!job) $('progress').hidden = true;
  }

  // ---------------------------------------------------------------- the last recorded events
  const HMAX = 10, HSEG = 1500000;
  let hist = [], hpos = -1, cur = null;   // cur: the event on screen {seg, segT, n, ntr, ms}
  function keep(ev, now, animate) {
    const follow = hpos === hist.length - 1, n = W.nseg;
    hist.push({ seg: W.seg.slice(0, n * 6), segT: W.segT.slice(0, n), n, ntr: ev.ntr, ms: lastMs });
    let tot = 0;
    for (const h of hist) tot += h.n;
    while (hist.length > HMAX || (hist.length > 1 && tot > HSEG)) { tot -= hist.shift().n; hpos--; }
    if (follow || hpos < 0) { hpos = hist.length - 1; cur = hist[hpos]; newTracks(now, animate); }
    updHist();
  }
  function showHist(k) {
    if (!hist.length) return;
    k = Math.max(0, Math.min(hist.length - 1, k));
    if (k === hpos) return;
    hpos = k; cur = hist[k];
    newTracks(performance.now(), false);
  }
  function updHist() {
    $('histPos').textContent = hist.length ? (hpos + 1) + '/' + hist.length : '0/0';
    $('prev').disabled = hpos <= 0;
    $('next').disabled = hpos >= hist.length - 1;
  }
  function histGo(d) {
    if (busy()) toggleLoop();
    showHist(hpos + d);
    updHist();
  }
  function runJob(now) {
    const budget = 24, t0 = performance.now();
    while (job && performance.now() - t0 < budget) {
      if (!job.cur) {
        const record = job.left === 1 || job.loop;
        MC.begin(S.type, S.E, record);
        job.cur = true; job.rec = record; job.t0 = performance.now(); job.ms = 0;
      }
      const tt = performance.now();
      const done = MC.step(Math.max(2, budget - (performance.now() - t0)));
      job.ms += performance.now() - tt;
      if (!done) break;
      const ev = MC.finish();
      job.cur = false;
      lastMs = job.ms;
      plotsDirty = true; heatDirty = true;
      if (job.rec) { last = ev; keep(ev, now, !job.loop && S.anim); }
      if (!job.loop && --job.left <= 0) { job = null; updateButtons(); }
    }
    const pr = $('progress');
    if (job && !job.loop && job.left > 1) { pr.hidden = false; pr.textContent = '残り ' + job.left + ' 事象'; }
    else if (job && job.cur && performance.now() - job.t0 > 300) { pr.hidden = false; pr.textContent = '計算中'; }
    else pr.hidden = true;
    viewDirty = true;
  }

  // ---------------------------------------------------------------- tracks
  const trk = document.createElement('canvas');
  const NB = 1024;
  let order = null, binStart = null, drawn = 0, anim = null, userView = false;
  const X = (z, w) => w / 2 + (z - view.zc) * view.k;
  const Y = (x, h) => h / 2 - (x - view.xc) * view.k;
  function clearTracks() {
    trk.width = vcv.width || 1; trk.height = vcv.height || 1;
    drawn = 0;
  }
  function newTracks(now, animate) {
    const n = cur.n, s = cur.seg;
    const ta = Math.max(D / 29.98, 1e-4);
    let te = ta;
    for (let i = 0; i < n; i++) if (s[i * 6 + 5] > te) te = s[i * 6 + 5];
    const L = Math.log(1 + te / ta);
    const bin = new Uint16Array(n), cnt = new Uint32Array(NB + 1);
    for (let i = 0; i < n; i++) {
      let b = Math.floor(Math.log(1 + Math.max(s[i * 6 + 4], 0) / ta) / L * NB);
      if (b >= NB) b = NB - 1;
      bin[i] = b; cnt[b + 1]++;
    }
    for (let b = 0; b < NB; b++) cnt[b + 1] += cnt[b];
    binStart = cnt.slice();
    order = new Uint32Array(n);
    const pos = cnt.slice(0, NB);
    for (let i = 0; i < n; i++) order[pos[bin[i]]++] = i;
    clearTracks();
    if (animate) anim = { t0: now, dur: 2600 / S.speed };
    else { anim = null; drawTo(n); }
    viewDirty = true;
  }
  function drawTo(m) {
    if (!order || m <= drawn) return;
    const c = trk.getContext('2d'), dpr = window.devicePixelRatio || 1, s = cur.seg, T = cur.segT;
    const w = trk.width / dpr, h = trk.height / dpr;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.lineWidth = 1.2; c.lineCap = 'round'; c.globalAlpha = 0.9;
    const seen = new Uint8Array(16);
    for (let j = drawn; j < m; j++) seen[T[order[j]]] = 1;
    for (let t = 0; t < 16; t++) {
      if (!seen[t]) continue;
      c.strokeStyle = COL[t] || '#fff'; c.setLineDash(DASH(t));
      c.beginPath();
      for (let j = drawn; j < m; j++) {
        const i = order[j];
        if (T[i] !== t) continue;
        const k = i * 6, x0 = X(s[k + 1], w), y0 = Y(s[k], h), x1 = X(s[k + 3], w), y1 = Y(s[k + 2], h);
        if ((x0 < -5 && x1 < -5) || (x0 > w + 5 && x1 > w + 5) || (y0 < -5 && y1 < -5) || (y0 > h + 5 && y1 > h + 5)) continue;
        c.moveTo(x0, y0);
        c.lineTo(x1 === x0 && y1 === y0 ? x1 + 0.3 : x1, y1);
      }
      c.stroke();
    }
    drawn = m;
  }
  function redrawTracks() { const m = drawn; clearTracks(); drawTo(m); }

  // ---------------------------------------------------------------- side view
  function fit(cv) {
    const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const c = cv.getContext('2d');
    c.setTransform(d, 0, 0, d, 0, 0);
    return [c, r.width, r.height];
  }
  const hcv = document.createElement('canvas');
  let heatDirty = true, viewDirty = true, plotsDirty = true;
  function heatImage() {
    const h = W.hz, img = new ImageData(h.nx, h.ny), H = W.heat;
    let mx = 0;
    for (let i = 0; i < H.length; i++) if (H[i] > mx) mx = H[i];
    if (mx > 0) {
      for (let iy = 0; iy < h.ny; iy++) {
        for (let ix = 0; ix < h.nx; ix++) {
          const v = H[iy * h.nx + ix];
          if (!(v > 0)) continue;
          const f = Math.max(0, Math.min(1, (Math.log10(v / mx) + 4) / 4)), o = ((h.ny - 1 - iy) * h.nx + ix) * 4;
          img.data[o] = 255 * Math.min(1, 0.4 + f); img.data[o + 1] = 255 * f * f * 0.85 + 40 * f; img.data[o + 2] = 80 * f * f * f + 30 * (1 - f);
          img.data[o + 3] = 60 + 195 * f;
        }
      }
    }
    hcv.width = h.nx; hcv.height = h.ny;
    hcv.getContext('2d').putImageData(img, 0, 0);
    heatDirty = false;
  }
  const layerText = () => {
    const a = MAT(S.matA), b = MAT(S.matB), sa = a.short || a.name, sb = b.short || b.name;
    if (S.layout === 1) return a.name + ' ' + fmtL(S.tA);
    if (S.layout === 2) return sa + ' ' + fmtL(S.tA) + ' + ' + sb + ' ' + fmtL(S.tB);
    return '(' + sa + ' ' + fmtL(S.tA) + ' + ' + sb + ' ' + fmtL(S.tB) + ') × ' + S.rep;
  };
  function drawView() {
    const [c, w, h] = fit(vcv);
    if (trk.width !== vcv.width || trk.height !== vcv.height) redrawTracks();
    c.fillStyle = '#070814'; c.fillRect(0, 0, w, h);
    const yt = Math.max(Y(W.H, h), -10), yb = Math.min(Y(-W.H, h), h + 10);
    for (const L of W.layers) {
      const x0 = X(L.z0, w), x1 = X(L.z1, w);
      if (x1 < 0 || x0 > w) continue;
      c.fillStyle = MATCOL[L.P.m.id] || '#333';
      c.fillRect(x0, yt, Math.max(x1 - x0, 1), yb - yt);
    }
    if (W.layers.length < 40) {
      c.strokeStyle = 'rgba(154,160,208,0.35)'; c.lineWidth = 1;
      c.beginPath();
      for (const L of W.layers) { c.moveTo(Math.round(X(L.z0, w)) + 0.5, yt); c.lineTo(Math.round(X(L.z0, w)) + 0.5, yb); }
      c.moveTo(Math.round(X(D, w)) + 0.5, yt); c.lineTo(Math.round(X(D, w)) + 0.5, yb);
      c.stroke();
    }
    if (S.heat && W.n) {
      if (heatDirty) heatImage();
      const hz = W.hz;
      c.imageSmoothingEnabled = view.k * (hz.z1 - hz.z0) / hz.nx < 3;
      c.drawImage(hcv, X(hz.z0, w), Y(hz.x1, h), (hz.z1 - hz.z0) * view.k, (hz.x1 - hz.x0) * view.k);
      c.imageSmoothingEnabled = true;
    }
    if (S.tracks) c.drawImage(trk, 0, 0, w, h);
    // beam arrow
    const ya = Y(0, h), xa = X(0, w);
    c.strokeStyle = COL[S.type]; c.fillStyle = COL[S.type]; c.lineWidth = 2; c.setLineDash([]);
    c.beginPath(); c.moveTo(xa - 46, ya); c.lineTo(xa - 6, ya); c.stroke();
    c.beginPath(); c.moveTo(xa - 4, ya); c.lineTo(xa - 11, ya - 4); c.lineTo(xa - 11, ya + 4); c.closePath(); c.fill();
    c.font = '12px ' + FONT; c.textBaseline = 'bottom'; c.textAlign = 'right';
    c.fillText(PARTS.find((p) => p[0] === S.type)[1], xa - 14, ya - 4);
    // scale bar
    const target = w / 6 / view.k, p10 = Math.pow(10, Math.floor(Math.log10(target)));
    const len = [1, 2, 5, 10].map((f) => f * p10).filter((v) => v <= target).pop() || p10;
    const bx = w - 16 - len * view.k, by = h - 14;
    c.strokeStyle = '#f2f0e6'; c.fillStyle = '#f2f0e6'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(bx, by); c.lineTo(bx + len * view.k, by); c.moveTo(bx, by - 4); c.lineTo(bx, by + 4); c.moveTo(bx + len * view.k, by - 4); c.lineTo(bx + len * view.k, by + 4); c.stroke();
    c.textAlign = 'center'; c.textBaseline = 'bottom'; c.font = '12px ' + FONT;
    c.fillText(fmtL(len), bx + len * view.k / 2, by - 5);
  }
  function updHud() {
    const n = W.n, mean = n ? W.sumDep / n : 0, E0 = MC.eConv(S.type, S.E);
    const sym = PARTS.find((p) => p[0] === S.type)[1];
    let s = `<b>${sym} ${fmtE(S.E)}</b> → ${layerText()}<br>`;
    s += `事象 <b>${n}</b>`;
    if (n) s += `　付与の平均 <b>${fmtE(mean)}</b> <span class="dim">(${(100 * mean / E0).toFixed(1)}%)</span>`;
    if (cur) s += `<br>粒子 <b>${cur.ntr}</b>　計算 <b>${cur.ms < 10 ? cur.ms.toFixed(1) : Math.round(cur.ms)} ms</b>`;
    if (hpos >= 0 && hpos < hist.length - 1) s += `<br><span class="past">前の事象 ${hpos + 1}/${hist.length}</span>`;
    $('hud').innerHTML = s;
  }
  {
    const lg = $('legend');
    for (const [t, lab] of LEG) {
      const sp = document.createElement('span'), i = document.createElement('i');
      i.style.borderTopColor = COL[t];
      if (t === G) i.className = 'dash'; else if (t === NE) i.className = 'dot';
      sp.append(i, lab);
      lg.appendChild(sp);
    }
  }

  // ---------------------------------------------------------------- plots
  function ticks(lo, hi, n) {
    const span = hi - lo, raw = span / n, p = Math.pow(10, Math.floor(Math.log10(raw)));
    const st = [1, 2, 5, 10].map((f) => f * p).find((v) => v >= raw) || raw;
    const out = [];
    for (let v = Math.ceil(lo / st) * st; v <= hi + st * 1e-6; v += st) out.push(Math.abs(v) < st * 1e-9 ? 0 : v);
    return out;
  }
  const tickText = (v) => (Math.abs(v) >= 1e5 || (Math.abs(v) < 0.01 && v !== 0) ? v.toExponential(0).replace('e+', 'e') : String(+v.toPrecision(3)));
  // frame with axes; returns the mapping from data to pixels
  function frame2(c, w, h, x0, x1, y1, xl, yl, right) {
    const L = 40, Rm = right ? 30 : 8, T = 6, B = 26;
    const px = (x) => L + (x - x0) / (x1 - x0) * (w - L - Rm), py = (y) => h - B - y / y1 * (h - T - B);
    c.font = '10px ' + FONT; c.fillStyle = '#9aa0d0'; c.strokeStyle = 'rgba(154,160,208,0.25)'; c.lineWidth = 1;
    c.textAlign = 'center'; c.textBaseline = 'top';
    for (const v of ticks(x0, x1, Math.max(2, Math.floor((w - L - Rm) / 60)))) {
      const x = Math.round(px(v)) + 0.5;
      c.beginPath(); c.moveTo(x, T); c.lineTo(x, h - B); c.stroke();
      c.fillText(tickText(v), x, h - B + 2);
    }
    c.textAlign = 'right'; c.textBaseline = 'middle';
    for (const v of ticks(0, y1, Math.max(2, Math.floor((h - T - B) / 28)))) {
      const y = Math.round(py(v)) + 0.5;
      c.beginPath(); c.moveTo(L, y); c.lineTo(w - Rm, y); c.stroke();
      c.fillText(tickText(v), L - 3, y);
    }
    c.textAlign = 'right'; c.textBaseline = 'bottom'; c.fillText(xl, w - Rm, h - 1);
    c.textAlign = 'left'; c.textBaseline = 'top'; c.fillText(yl, L + 3, T);
    c.strokeStyle = '#3a3f7a'; c.strokeRect(L + 0.5, T + 0.5, w - L - Rm - 1, h - T - B - 1);
    return [px, py, L, Rm, T, B];
  }
  function empty(c, w, h) {
    c.font = '12px ' + FONT; c.fillStyle = '#9aa0d0'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText('事象なし', w / 2, h / 2);
  }
  let profUnit = 'cm';
  function zToX0(z) {   // depth in radiation lengths, summed over the layers
    let t = 0;
    for (const L of W.layers) {
      if (z <= L.z0) break;
      t += (Math.min(z, L.z1) - L.z0) / L.P.m.X0cm;
    }
    return t;
  }
  function drawLong() {
    const [c, w, h] = fit($('pLong'));
    c.clearRect(0, 0, w, h);
    if (!W.n) { empty(c, w, h); return; }
    const nz = W.nz, dz = D / nz, x0u = profUnit === 'cm';
    const edge = (i) => (x0u ? i * dz : zToX0(i * dz));
    const val = new Float64Array(nz);
    let mx = 0;
    for (let i = 0; i < nz; i++) { val[i] = W.prof[i] / W.n / (edge(i + 1) - edge(i)); if (val[i] > mx) mx = val[i]; }
    const xmax = edge(nz), sc = mx > 0 ? mx * 1.1 : 1;
    const xl = x0u ? '深さ ' + (D >= 100 ? 'm' : 'cm') : '深さ X₀', f = x0u && D >= 100 ? 0.01 : 1;
    const [px, py] = frame2(c, w, h, 0, xmax * f, sc, xl, x0u ? 'MeV/cm' : 'MeV/X₀', false);
    c.beginPath(); c.moveTo(px(0), py(0));
    for (let i = 0; i < nz; i++) { c.lineTo(px(edge(i) * f), py(val[i])); c.lineTo(px(edge(i + 1) * f), py(val[i])); }
    c.lineTo(px(xmax * f), py(0)); c.closePath();
    c.fillStyle = 'rgba(255,204,77,0.25)'; c.fill();
    c.strokeStyle = '#ffcc4d'; c.lineWidth = 1.5; c.stroke();
    if (S.layout === 2) {
      const xb = px((x0u ? S.tA : zToX0(S.tA)) * f);
      c.setLineDash([3, 3]); c.strokeStyle = '#9aa0d0'; c.beginPath(); c.moveTo(xb, 6); c.lineTo(xb, h - 26); c.stroke(); c.setLineDash([]);
    }
  }
  function drawLat() {
    const [c, w, h] = fit($('pLat'));
    c.clearRect(0, 0, w, h);
    if (!W.n) { empty(c, w, h); return; }
    const nr = W.nr, dr = W.rmax / nr, val = new Float64Array(nr);
    let mx = 0, tot = 0;
    for (let i = 0; i < nr; i++) { val[i] = W.lat[i] / W.n / dr; tot += W.lat[i]; if (val[i] > mx) mx = val[i]; }
    const u = W.rmax >= 100 ? 0.01 : W.rmax < 0.1 ? 1e4 : W.rmax < 1 ? 10 : 1, un = u === 0.01 ? 'm' : u === 1e4 ? 'μm' : u === 10 ? 'mm' : 'cm';
    const [px, py, L, Rm, T, B] = frame2(c, w, h, 0, W.rmax * u, mx > 0 ? mx * 1.1 : 1, '半径 ' + un, 'MeV/cm', true);
    c.fillStyle = 'rgba(255,204,77,0.55)';
    for (let i = 0; i < nr; i++) { const x = px(i * dr * u), x2 = px((i + 1) * dr * u); c.fillRect(x, py(val[i]), Math.max(x2 - x - 1, 1), py(0) - py(val[i])); }
    // containment line, right axis 0..100%
    const yp = (f) => h - B - f * (h - T - B);
    c.strokeStyle = '#5fd38d'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(px(0), yp(0));
    let cum = 0;
    for (let i = 0; i < nr; i++) { cum += W.lat[i]; c.lineTo(px((i + 1) * dr * u), yp(tot > 0 ? cum / tot : 0)); }
    c.stroke();
    c.fillStyle = '#5fd38d'; c.font = '10px ' + FONT; c.textAlign = 'left'; c.textBaseline = 'middle';
    for (const f of [0, 0.5, 0.9]) c.fillText(Math.round(f * 100) + '%', w - Rm + 3, yp(f));
    const RM = MAT(S.matA).RM;
    if (RM < W.rmax) {
      const x = px(RM * u);
      c.setLineDash([2, 3]); c.strokeStyle = '#f2f0e6'; c.beginPath(); c.moveTo(x, T); c.lineTo(x, h - B); c.stroke(); c.setLineDash([]);
      c.fillStyle = '#f2f0e6'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('R_M', x + 3, T + 0.45 * (h - T - B));
    }
  }
  function drawHist() {
    const [c, w, h] = fit($('pHist'));
    c.clearRect(0, 0, w, h);
    const arr = S.layout === 3 ? W.histS : W.hist, n = arr.length;
    if (!n) { empty(c, w, h); return; }
    let lo = Infinity, hi = -Infinity, s1 = 0, s2 = 0;
    for (const v of arr) { if (v < lo) lo = v; if (v > hi) hi = v; s1 += v; }
    const mean = s1 / n;
    for (const v of arr) s2 += (v - mean) * (v - mean);
    const sd = n > 1 ? Math.sqrt(s2 / (n - 1)) : 0;
    if (hi - lo < 1e-9 * Math.max(1, hi)) { lo -= 0.01 * Math.max(hi, 1e-3); hi += 0.01 * Math.max(hi, 1e-3); }
    const pad = (hi - lo) * 0.04; lo = Math.max(0, lo - pad); hi += pad;
    const nb = Math.max(10, Math.min(60, Math.round(2 * Math.sqrt(n)))), cnt = new Float64Array(nb);
    for (const v of arr) cnt[Math.min(nb - 1, Math.floor((v - lo) / (hi - lo) * nb))]++;
    let mx = 0;
    for (const v of cnt) if (v > mx) mx = v;
    const u = hi >= 2000 ? 1e-3 : hi < 1 ? 1e3 : 1, un = u === 1e-3 ? 'GeV' : u === 1e3 ? 'keV' : 'MeV';
    const [px, py] = frame2(c, w, h, lo * u, hi * u, mx * 1.25, un, '事象', false);
    c.fillStyle = 'rgba(95,211,141,0.7)';
    for (let i = 0; i < nb; i++) {
      const x = px((lo + i * (hi - lo) / nb) * u), x2 = px((lo + (i + 1) * (hi - lo) / nb) * u);
      if (cnt[i]) c.fillRect(x, py(cnt[i]), Math.max(x2 - x - 1, 1), py(0) - py(cnt[i]));
    }
    c.font = '10px ' + FONT; c.fillStyle = '#f2f0e6'; c.textAlign = 'right'; c.textBaseline = 'top';
    c.fillText('平均 ' + fmtE(mean), w - 10, 8);
    if (n > 1) { c.fillText('σ ' + fmtE(sd), w - 10, 21); c.fillText('σ/平均 ' + (mean > 0 ? (100 * sd / mean).toFixed(2) : '-') + '%', w - 10, 34); }
  }
  const ESC_ORDER = [G, EM, EP, MUM, MUP, PIM, PIP, KM, KP, PR, PB, NE, AL];
  function drawEsc() {
    const n = W.n;
    if (!n) { $('escTable').innerHTML = '<div class="sum">事象なし</div>'; return; }
    let rows = '';
    for (const t of ESC_ORDER) {
      const a = W.escN[t * 3], b = W.escN[t * 3 + 1], s = W.escN[t * 3 + 2];
      if (!(a + b + s)) continue;
      const e = (W.escE[t * 3] + W.escE[t * 3 + 1] + W.escE[t * 3 + 2]) / n;
      const f = (v) => (v / n >= 10 ? (v / n).toFixed(0) : (v / n).toFixed(2));
      rows += `<tr><td style="color:${COL[t]}">${MC.PT[t].sym}</td><td>${f(a + b + s)}</td><td>${f(a)}</td><td>${f(b)}</td><td>${f(s)}</td><td>${fmtE(e)}</td></tr>`;
    }
    const E0 = MC.eConv(S.type, S.E), pc = (v) => (100 * v / n / E0).toFixed(1) + '%';
    $('escTable').innerHTML = (rows ? `<table><tr><th>粒子</th><th>数</th><th>←</th><th>→</th><th>↕</th><th>エネルギー</th></tr>${rows}</table>` : '<div class="sum">なし</div>')
      + `<div class="sum">付与 <b>${pc(W.sumDep)}</b>　出た <b>${pc(W.sumEsc)}</b>　見えない <b>${pc(W.sumInv)}</b></div>`;
  }
  function drawPlots() { drawLong(); drawLat(); drawHist(); drawEsc(); }

  // ---------------------------------------------------------------- view interaction
  let drag = null;
  vcv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const r = vcv.getBoundingClientRect(), sx = e.clientX - r.left, sy = e.clientY - r.top;
    const zm = view.zc + (sx - r.width / 2) / view.k, xm = view.xc - (sy - r.height / 2) / view.k;
    view.k *= Math.exp(-e.deltaY * 0.0015);
    view.zc = zm - (sx - r.width / 2) / view.k; view.xc = xm + (sy - r.height / 2) / view.k;
    userView = true; redrawTracks(); viewDirty = true;
  }, { passive: false });
  vcv.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; vcv.setPointerCapture(e.pointerId); vcv.classList.add('drag'); });
  vcv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    view.zc -= (e.clientX - drag.x) / view.k; view.xc += (e.clientY - drag.y) / view.k;
    drag = { x: e.clientX, y: e.clientY };
    userView = true; redrawTracks(); viewDirty = true;
  });
  const endDrag = () => { drag = null; vcv.classList.remove('drag'); };
  vcv.addEventListener('pointerup', endDrag);
  vcv.addEventListener('pointercancel', endDrag);
  vcv.addEventListener('dblclick', () => { defaultView(); userView = false; redrawTracks(); viewDirty = true; });

  // ---------------------------------------------------------------- buttons, keys, loop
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
  // pause: the event being computed is finished and shown, nothing after it
  function toggleLoop() { if (busy()) { job.loop = false; job.left = job.cur ? 1 : 0; if (!job.left) job = null; updateButtons(); } else runEvents(Infinity); }
  click('one', () => runEvents(1));
  click('loop', toggleLoop);
  click('prev', () => histGo(-1));
  click('next', () => histGo(1));
  click('hundred', () => runEvents(100));
  click('clear', rebuild);
  click('hide', () => setPanel(false));
  click('show', () => setPanel(true));
  click('profUnit', () => { profUnit = profUnit === 'cm' ? 'X0' : 'cm'; $('profUnit').textContent = profUnit === 'cm' ? 'cm' : 'X₀'; plotsDirty = true; });
  const chk = (id, key, fn) => $(id).addEventListener('change', (e) => { S[key] = e.target.checked; if (fn) fn(); viewDirty = true; e.target.blur(); });
  chk('showTracks', 'tracks');
  chk('showHeat', 'heat', () => { heatDirty = true; });
  chk('animate', 'anim', () => { if (!S.anim && anim && order) { drawTo(order.length); anim = null; } });

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'SELECT' || (e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.type === 'range' && e.key.startsWith('Arrow')) return;
    switch (e.key) {
      case ' ': e.preventDefault(); runEvents(1); break;
      case 'ArrowLeft': e.preventDefault(); histGo(-1); break;
      case 'ArrowRight': e.preventDefault(); histGo(1); break;
      case 'c': case 'C': toggleLoop(); break;
      case 'x': case 'X': rebuild(); break;
      case 'h': case 'H': setPanel(panel.hidden); break;
      default: return;
    }
  });

  const ro = new ResizeObserver(() => {
    if (!userView && W) { defaultView(); }
    redrawTracks(); viewDirty = true; plotsDirty = true;
  });
  for (const el of [$('viewBox'), ...document.querySelectorAll('#plots .box')]) ro.observe(el);

  let lastPlot = 0;
  function loop(now) {
    if (job) runJob(now);
    if (anim && order) {
      const u = (now - anim.t0) / anim.dur;
      if (u >= 1) { drawTo(order.length); anim = null; }
      else drawTo(binStart[Math.min(NB, Math.floor(u * NB) + 1)]);
      viewDirty = true;
    }
    if (viewDirty) { viewDirty = false; drawView(); updHud(); }
    if (plotsDirty && now - lastPlot > 150) { plotsDirty = false; lastPlot = now; drawPlots(); }
    requestAnimationFrame(loop);
  }

  if (/[?&]debug\b/.test(location.search)) {
    window.__m = { S, get W() { return W; }, get job() { return job; }, get hist() { return hist; }, get hpos() { return hpos; }, rebuild, runEvents, loadPreset, PRESETS, histGo, toggleLoop };
  }

  loadPreset(PRESETS[0]);
  requestAnimationFrame(loop);
})();
