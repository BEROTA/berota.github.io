// Collider simulator page: controls, 3D event display, cross-section plot, histograms and the particle table.
(function () {
  'use strict';
  const CG = window.CG, $ = (id) => document.getElementById(id);
  const S = { beam: 'ee', rs: 91.1876, proc: 'auto', ev: null, an: null, n: 0, run: false, batch: 0, lastRun: 0,
    coll: 0, past: [], hpos: -1,
    yaw: 0.55, pitch: 0.32, zoom: 1, t0: 0, hist: 'nch', sigKey: '', sigTab: [], curve: null, dirty: true };
  const H = { nch: [], mll: [], mjj: [], pt: [] };
  const PRESETS = [['Belle II', 'ee', 10.58], ['LEP1', 'ee', 91.19], ['LEP2', 'ee', 209], ['ZH 250', 'ee', 250], ['tt̄ 365', 'ee', 365],
    ['HERA', 'ep', 318], ['Tevatron', 'ppb', 1960], ['LHC', 'pp', 13600], ['FCC-hh', 'pp', 100000], ['μ 3 TeV', 'mm', 3000], ['μ 10 TeV', 'mm', 10000]];
  const GC = { e: '#4fc3f7', mu: '#ff5d5d', pi: '#e8e6dc', K: '#ffb74d', p: '#c792ea', n: '#8a97a6', gam: '#ffd84d', nu: '#6a76a0', KL: '#b08d7e' };
  const GN = { e: 'e±', mu: 'μ±', pi: 'π±', K: 'K±', p: 'p p̄', n: 'n n̄', gam: 'γ', nu: 'ν', KL: 'K⁰L' };
  const PC = { qq: '#e8e6dc', tt: '#ff8a65', ll1: '#4fc3f7', ll2: '#ff5d5d', tautau: '#ba68c8', gg: '#ffd84d', res: '#f06292', WW: '#5fd38d',
    ZZ: '#26a69a', ZH: '#ffcc4d', vvH: '#ffab40', inel: '#9aa0d0', jj: '#e8e6dc', W: '#5fd38d', Z: '#4fc3f7', H: '#ffcc4d', HH: '#c792ea', NC: '#4fc3f7', CC: '#5fd38d' };
  const RMAX = 1e5;

  const fmtE = (v) => (v >= 1000 ? +(v / 1000).toPrecision(3) + ' TeV' : +v.toPrecision(4) + ' GeV');
  function fmtSig(pb) {
    if (!(pb > 1e-9)) return '0';   // below 1 zb: closed (below threshold)
    for (const [k, n] of [[1e9, 'mb'], [1e6, 'μb'], [1e3, 'nb'], [1, 'pb'], [1e-3, 'fb']]) if (pb >= k * 0.9995) return +(pb / k).toPrecision(3) + ' ' + n;
    return +(pb / 1e-6).toPrecision(3) + ' ab';
  }
  const fmtBig = (v) => (v < 1e4 ? String(Math.round(v)) : v < 1e8 ? +(v / 1e4).toPrecision(3) + ' 万' : v < 1e12 ? +(v / 1e8).toPrecision(3) + ' 億' : +(v / 1e12).toPrecision(3) + ' 兆');
  const fmtN = (v) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));

  // ---------------- canvases ----------------
  function fit(cv) {
    const r = cv.getBoundingClientRect(), d = window.devicePixelRatio || 1;
    const w = Math.max(1, Math.round(r.width * d)), h = Math.max(1, Math.round(r.height * d));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const c = cv.getContext('2d'); c.setTransform(d, 0, 0, d, 0, 0);
    return [c, r.width, r.height];
  }

  // ---------------- cross sections ----------------
  const B = () => CG.BEAMS[S.beam];
  function sigTable() {
    const key = S.beam + ':' + S.rs;
    if (S.sigKey !== key) { S.sigKey = key; S.sigTab = CG.procList(S.beam).map((p) => Object.assign({}, p, { sig: CG.sigma(S.beam, p.id, S.rs, 2000) })); }
    return S.sigTab;
  }
  function curveGrid() {
    const b = B(), xs = [], n = 150;
    for (let i = 0; i <= n; i++) xs.push(b.min * Math.pow(RMAX / b.min, i / n));
    if (b.lep) {
      for (const R of CG.resList(b.lep)) { const w = Math.max(R.G, CG.SPREAD[b.lep] * R.M); for (const k of [-8, -4, -2, -1, -0.5, 0, 0.5, 1, 2, 4, 8]) xs.push(R.M + k * w); }
      for (let k = -8; k <= 8; k++) xs.push(CG.mZ + k * CG.GZ / 2);
    }
    return xs.filter((x) => x >= b.min && x <= RMAX).sort((a, c) => a - c);
  }
  function curveStep(budget) {                           // fill the sigma(sqrt s) curves a few points per frame
    if (!S.curve || S.curve.beam !== S.beam) S.curve = { beam: S.beam, xs: curveGrid(), ys: {}, k: 0, ids: CG.procList(S.beam).map((p) => p.id) };
    const C = S.curve, t = performance.now();
    if (C.k >= C.xs.length) return false;
    while (C.k < C.xs.length && performance.now() - t < budget) {
      for (const id of C.ids) (C.ys[id] = C.ys[id] || [])[C.k] = CG.sigma(S.beam, id, C.xs[C.k], 1200);
      C.k++;
    }
    return true;
  }

  // ---------------- events ----------------
  function pickAuto(tab) {
    let s = 0; for (const p of tab) s += p.sig;
    let r = Math.random() * s;
    for (const p of tab) { r -= p.sig; if (r < 0) return p.id; }
    return tab[0].id;
  }
  function record(an) {
    H.nch.push(an.nch);
    if (an.mll) H.mll.push(an.mll);
    if (an.mjj) H.mjj.push(an.mjj);
    for (const v of an.cpt) { if (H.pt.length < 300000) H.pt.push(v); else H.pt[Math.floor(Math.random() * H.pt.length)] = v; }
  }
  // processes that make a W, Z, H or top
  const RARE = new Set(['tt', 'WW', 'ZZ', 'ZH', 'vvH', 'W', 'Z', 'H', 'HH']);
  const rareSig = (tab) => tab.reduce((a, p) => a + (RARE.has(p.id) ? p.sig : 0), 0);
  function genOne() {
    const tab = sigTable();
    let id = S.proc, k = 1;
    if (id === 'rare') {   // only rare processes; the collisions in between are counted, not generated
      const rows = tab.filter((p) => RARE.has(p.id) && p.sig > 0), f = rareSig(tab) / tab.reduce((a, p) => a + p.sig, 0);
      if (!rows.length) return false;
      id = pickAuto(rows);
      k = f >= 1 ? 1 : 1 + Math.floor(Math.log(1 - Math.random()) / Math.log1p(-f));
    } else {
      const row = tab.find((p) => p.id === id);
      if (id === 'auto' || !row || !(row.sig > 0)) id = pickAuto(tab);
    }
    const ev = CG.generate(S.beam, id, S.rs);
    if (!ev) return false;
    const an = CG.analyze(ev);
    record(an); S.n++; S.coll += k;
    S.ev = ev; S.an = an;
    return true;
  }
  // the last 10 events shown
  function show() {
    const P = S.past;
    if (S.ev && (!P.length || P[P.length - 1].ev !== S.ev)) { P.push({ ev: S.ev, an: S.an }); if (P.length > 10) P.shift(); }
    S.hpos = P.length - 1;
    redisplay();
  }
  function redisplay() { S.t0 = performance.now(); S.dirty = true; drawTable(); hud(); updPast(); }
  function updPast() {
    const P = S.past;
    $('histPos').textContent = P.length ? (S.hpos + 1) + '/' + P.length : '0/0';
    $('prev').disabled = S.hpos <= 0; $('next').disabled = S.hpos >= P.length - 1;
  }
  function pastGo(d) {
    pause();
    const P = S.past, k = Math.max(0, Math.min(P.length - 1, S.hpos + d));
    if (!P.length || k === S.hpos) return;
    S.hpos = k; S.ev = P[k].ev; S.an = P[k].an;
    redisplay();
  }
  function pause() { S.run = false; S.batch = 0; updRun(); }
  function updRun() { const on = S.run || S.batch > 0; $('run').textContent = on ? '一時停止' : '連続'; $('run').classList.toggle('on', on); }

  // ---------------- 3D event display ----------------
  const view = $('view');
  function proj(v, cx, cy, sc) {
    const ca = Math.cos(S.yaw), sa = Math.sin(S.yaw), cb = Math.cos(S.pitch), sb = Math.sin(S.pitch);
    const X = v[2] * ca - v[0] * sa, D = v[2] * sa + v[0] * ca, Y = v[1] * cb - D * sb, D2 = v[1] * sb + D * cb;
    const f = sc / (1 + D2 * 0.18);
    return [cx + X * f, cy - Y * f];
  }
  // polyline points of one particle in display units; the length grows with momentum and stops at the
  // detector surface (the dashed circle, radius 1, and the ends of the beam line, |z| = 1.25)
  const RD = 1, ZD = 1.25;
  const inside = (v) => Math.hypot(v[0], v[1]) <= RD && Math.abs(v[2]) <= ZD;
  function track(o, frac, pref) {
    const p = o.p, q = CG.SP[o.k].q, ptv = Math.hypot(p[1], p[2]), pa = Math.hypot(ptv, p[3]) || 1e-9;
    const L = (0.45 + 0.9 * Math.min(1, Math.log(1 + pa / 0.2) / Math.log(1 + pref / 0.2))) * frac;
    const sT = ptv / pa, cT = p[3] / pa;
    if (!q || !$('bfield').checked || ptv < 1e-6) {
      let s = L;
      if (sT > 1e-9) s = Math.min(s, RD / sT);
      if (Math.abs(cT) > 1e-9) s = Math.min(s, ZD / Math.abs(cT));
      return [[0, 0, 0], [p[1] / pa * s, p[2] / pa * s, p[3] / pa * s]];
    }
    const rr = 0.6 * ptv, f0 = Math.atan2(p[2], p[1]), w = -q / rr;
    const at = (s) => { const a = f0 + w * s * sT; return [(Math.sin(a) - Math.sin(f0)) / w, (Math.cos(f0) - Math.cos(a)) / w, s * cT]; };
    const n = Math.max(6, Math.min(90, Math.ceil(L * sT / rr / 0.12))), pts = [[0, 0, 0]];
    for (let i = 1; i <= n; i++) {
      const v = at(L * i / n);
      if (!inside(v)) {   // cut at the surface by bisection
        let a = L * (i - 1) / n, b = L * i / n;
        for (let k = 0; k < 12; k++) { const m = 0.5 * (a + b); if (inside(at(m))) a = m; else b = m; }
        pts.push(at(a));
        break;
      }
      pts.push(v);
    }
    return pts;
  }
  function drawView() {
    const [c, w, h] = fit(view), cx = w / 2, cy = h / 2, sc = Math.min(w * 0.42, h * 0.62) * S.zoom;
    c.clearRect(0, 0, w, h);
    const line = (a, b) => { const p = proj(a, cx, cy, sc), q = proj(b, cx, cy, sc); c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke(); };
    c.lineWidth = 1; c.strokeStyle = '#3a3f7a'; c.setLineDash([2, 4]);
    c.beginPath();
    for (let i = 0; i <= 48; i++) { const a = i / 48 * 2 * Math.PI, p = proj([Math.cos(a), Math.sin(a), 0], cx, cy, sc); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); }
    c.stroke(); c.setLineDash([]);
    c.strokeStyle = '#9aa0d0'; c.lineWidth = 2; line([0, 0, -1.25], [0, 0, 1.25]);
    const b = B(), la = proj([0, 0, -1.32], cx, cy, sc), lb = proj([0, 0, 1.32], cx, cy, sc);
    c.fillStyle = '#9aa0d0'; c.font = '12px DotGothic16, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.fillText(CG.SP[b.a].sym, la[0], la[1]); c.fillText(CG.SP[b.b].sym, lb[0], lb[1]);
    if (!S.ev) { c.fillStyle = '#9aa0d0'; c.fillText('「1 事象」で衝突', cx, cy - 30); return; }
    const t = Math.min(1, (performance.now() - S.t0) / 380), frac = 1 - (1 - t) ** 3, pref = Math.max(5, S.rs / 2), neu = $('neutral').checked;
    const list = S.ev.fin.slice().sort((a, b2) => (CG.SP[a.k].q ? 1 : 0) - (CG.SP[b2.k].q ? 1 : 0) || a.p[0] - b2.p[0]);
    c.lineWidth = 1.4;
    for (const o of list) {
      const sp = CG.SP[o.k], g = sp.grp || 'pi';
      if (!sp.q && !neu) continue;
      c.strokeStyle = GC[g] || '#e8e6dc';
      c.setLineDash(g === 'nu' ? [1, 3] : sp.q ? [] : [4, 3]);
      const pts = track(o, frac, pref);
      c.beginPath();
      pts.forEach((v, i) => { const p = proj(v, cx, cy, sc); i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1]); });
      c.stroke();
    }
    c.setLineDash([]);
    if (t < 1) S.dirty = true;
  }
  function legend() {
    $('legend').innerHTML = Object.keys(GN).map((g) => `<div><i class="${g === 'nu' ? 'dot' : ['gam', 'n', 'KL'].includes(g) ? 'dash' : ''}" style="border-color:${GC[g]}"></i>${GN[g]}</div>`).join('');
  }

  // ---------------- sigma(sqrt s) plot ----------------
  const sigCv = $('sig'), SM = { l: 50, r: 8, t: 8, b: 20 };
  function sigAxes(w, h) {
    const b = B(), C = S.curve;
    let ymax = 1;
    if (C) for (const id in C.ys) for (const v of C.ys[id]) if (v > ymax) ymax = v;
    const y1 = Math.log10(ymax * 5), y0 = Math.max(y1 - 13, -4.5), x0 = Math.log10(b.min), x1 = Math.log10(RMAX);
    const X = (x) => SM.l + (Math.log10(x) - x0) / (x1 - x0) * (w - SM.l - SM.r);
    const Y = (y) => SM.t + (y1 - Math.log10(Math.max(y, 1e-30))) / (y1 - y0) * (h - SM.t - SM.b);
    return { X, Y, x0, x1, y0, y1 };
  }
  function drawSig() {
    const [c, w, h] = fit(sigCv), A = sigAxes(w, h), C = S.curve;
    c.clearRect(0, 0, w, h);
    c.font = '10px DotGothic16, sans-serif'; c.fillStyle = '#9aa0d0'; c.strokeStyle = '#23264a'; c.lineWidth = 1;
    c.textAlign = 'center'; c.textBaseline = 'top';
    for (let e = Math.ceil(A.x0); e <= A.x1; e++) { const x = A.X(10 ** e); c.beginPath(); c.moveTo(x, SM.t); c.lineTo(x, h - SM.b); c.stroke(); c.textAlign = e === Math.floor(A.x1) && x > w - SM.r - 12 ? 'right' : 'center'; c.fillText(fmtE(10 ** e).replace(' GeV', ''), x, h - SM.b + 3); }
    c.textAlign = 'right'; c.textBaseline = 'middle';
    for (let e = Math.ceil(A.y0); e <= A.y1; e++) { const y = A.Y(10 ** e); c.beginPath(); c.moveTo(SM.l, y); c.lineTo(w - SM.r, y); c.stroke(); if (e % 3 === 0 || A.y1 - A.y0 < 7) c.fillText(fmtSig(10 ** e), SM.l - 4, y); }
    if (!C) return;
    c.save(); c.beginPath(); c.rect(SM.l, SM.t, w - SM.l - SM.r, h - SM.t - SM.b); c.clip();
    const n = C.k, tot = [];
    for (const id of C.ids) {
      const ys = C.ys[id]; if (!ys) continue;
      c.strokeStyle = PC[id] || '#fff'; c.lineWidth = 1.3; c.beginPath();
      let on = false;
      for (let i = 0; i < n; i++) {
        tot[i] = (tot[i] || 0) + ys[i];
        if (!(ys[i] > 0)) { on = false; continue; }
        const x = A.X(C.xs[i]), y = A.Y(ys[i]);
        on ? c.lineTo(x, y) : c.moveTo(x, y); on = true;
      }
      c.stroke();
    }
    c.strokeStyle = '#ffffff'; c.lineWidth = 2; c.beginPath();
    for (let i = 0; i < n; i++) { const x = A.X(C.xs[i]), y = A.Y(tot[i]); i ? c.lineTo(x, y) : c.moveTo(x, y); }
    c.stroke();
    const xm = A.X(S.rs);
    c.strokeStyle = '#ffcc4d'; c.setLineDash([4, 3]); c.lineWidth = 1; c.beginPath(); c.moveTo(xm, SM.t); c.lineTo(xm, h - SM.b); c.stroke(); c.setLineDash([]);
    for (const p of S.sigTab) if (p.sig > 0) { c.fillStyle = PC[p.id] || '#fff'; c.beginPath(); c.arc(xm, A.Y(p.sig), 3, 0, 2 * Math.PI); c.fill(); }
    c.restore();
  }
  sigCv.addEventListener('click', (e) => {
    const r = sigCv.getBoundingClientRect(), w = r.width, A = sigAxes(w, r.height), px = e.clientX - r.left;
    if (px < SM.l) return;
    let rs = 10 ** (A.x0 + (px - SM.l) / (w - SM.l - SM.r) * (A.x1 - A.x0));
    const b = B();
    const snaps = b.lep ? CG.resList(b.lep).map((R) => R.M).concat([CG.mZ]) : [];
    for (const m of snaps) if (Math.abs(A.X(m) - px) < 5) rs = m;
    setRs(rs);
  });

  // ---------------- histograms ----------------
  const histCv = $('hist');
  function quant(a, q) { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(q * s.length))]; }
  function drawHist() {
    const [c, w, h] = fit(histCv), m = { l: 34, r: 8, t: 8, b: 20 };
    c.clearRect(0, 0, w, h);
    c.font = '10px DotGothic16, sans-serif';
    const k = S.hist, series = k === 'nch' ? [[H.nch, '#e8e6dc', '']] : k === 'mass' ? [[H.mjj, '#e8e6dc', 'ジェット 2 本'], [H.mll, '#4fc3f7', 'ℓ⁺ℓ⁻']] : [[H.pt, '#ffb74d', '']];
    const all = [].concat(...series.map((s) => s[0]));
    if (!all.length) { c.fillStyle = '#9aa0d0'; c.textAlign = 'center'; c.fillText('事象がまだない', w / 2, h / 2); return; }
    let hi = k === 'nch' ? Math.max(...H.nch) + 1 : quant(all, k === 'pt' ? 0.995 : 0.99) * 1.15;
    if (!(hi > 0)) hi = 1;
    const nb = k === 'nch' ? Math.min(80, Math.ceil(hi)) : 60, bw = hi / nb, logy = k === 'pt';
    const hs = series.map(([a]) => { const b = new Float64Array(nb); for (const v of a) { const i = Math.floor(v / bw); if (i >= 0 && i < nb) b[i]++; } return b; });
    let ymax = 1; for (const b of hs) for (const v of b) ymax = Math.max(ymax, v);
    const X = (x) => m.l + x / hi * (w - m.l - m.r), Y = (y) => (logy ? h - m.b - Math.log10(1 + y) / Math.log10(1 + ymax) * (h - m.t - m.b) : h - m.b - y / ymax * (h - m.t - m.b));
    c.strokeStyle = '#3a3f7a'; c.beginPath(); c.moveTo(m.l, m.t); c.lineTo(m.l, h - m.b); c.lineTo(w - m.r, h - m.b); c.stroke();
    hs.forEach((b, j) => {
      c.fillStyle = series[j][1] + (j === 0 && series.length > 1 ? '55' : 'cc'); c.strokeStyle = series[j][1];
      for (let i = 0; i < nb; i++) if (b[i]) c.fillRect(X(i * bw) + 0.5, Y(b[i]), Math.max(1, X(bw) - m.l - 1), h - m.b - Y(b[i]));
    });
    c.fillStyle = '#9aa0d0'; c.textAlign = 'center'; c.textBaseline = 'top';
    const step = 10 ** Math.floor(Math.log10(hi / 4)), st = hi / step > 8 ? step * 2 : step;
    for (let v = 0; v <= hi; v += st) c.fillText(+v.toPrecision(3), X(v), h - m.b + 3);
    c.textAlign = 'right'; c.textBaseline = 'top';
    c.fillText((k === 'nch' ? '荷電粒子数' : k === 'mass' ? '不変質量 GeV' : '荷電粒子の pT GeV') + '　' + S.n + ' 事象', w - m.r, m.t);
    if (k === 'mass') series.forEach(([a, col, nm], j) => { c.fillStyle = col; c.fillText(nm + ' ' + a.length, w - m.r, m.t + 14 * (j + 1)); });
  }
  document.querySelectorAll('#histBox button').forEach((b) => b.addEventListener('click', () => {
    S.hist = b.dataset.h; document.querySelectorAll('#histBox button').forEach((x) => x.classList.toggle('on', x === b)); b.blur(); drawHist();
  }));

  // ---------------- table and HUD ----------------
  function drawTable() {
    const ev = S.ev;
    if (!ev) { $('table').innerHTML = ''; return; }
    const v3 = (p) => [p[0], Math.hypot(p[1], p[2]), CG.eta(p), CG.mass(p)];
    let html = `<div class="lab">${ev.label}</div>`;
    if (ev.decs.length) html += `<div class="dec">${ev.decs.join('　')}</div>`;
    html += '<table><tr><th>粒子</th><th>E</th><th>pT</th><th>η</th><th>m</th></tr>';
    for (const e of ev.hard.slice(0, 40)) {
      const [E, ptv, et, m] = v3(e.p);
      html += `<tr class="${e.lvl ? '' : 'in'}"><td>${'　'.repeat(Math.max(0, e.lvl - 1))}${e.s}</td><td>${fmtN(E)}</td><td>${fmtN(ptv)}</td><td>${Math.abs(et) > 20 ? '∞' : et.toFixed(2)}</td><td>${m > 0.01 ? fmtN(m) : '0'}</td></tr>`;
    }
    html += '</table>';
    const cnt = {};
    for (const o of ev.fin) { const s = CG.SP[o.k].sym.replace(/[⁺⁻]$/, '±').replace('p̄', 'p').replace('n̄', 'n'); cnt[s] = (cnt[s] || 0) + 1; }
    html += `<div class="cnt">終状態 ${ev.fin.length} 個（GeV）<br>${Object.entries(cnt).sort((a, b) => b[1] - a[1]).map(([k, n]) => k + ' ' + n).join('　')}</div>`;
    $('table').innerHTML = html;
  }
  function hud() {
    const tab = sigTable(), tot = tab.reduce((a, p) => a + p.sig, 0), row = tab.find((p) => p.id === S.proc);
    let s = `<b>${B().sym}</b>　√s = ${fmtE(S.rs)}<br>`;
    s += S.proc === 'auto' ? `自動　σ 合計 ${fmtSig(tot)}` : S.proc === 'rare' ? `レア事象　σ ${fmtSig(rareSig(tab))}` : `${row ? row.sym : ''}　σ ${fmtSig(row ? row.sig : 0)}`;
    s += S.coll > S.n ? `<br>衝突 ${fmtBig(S.coll)}　表示 ${S.n}` : `<br>事象 ${S.n}`;
    if (S.an) s += `　荷電 ${S.an.nch}　全 ${S.ev.fin.length}`;
    if (S.ev && RARE.has(S.ev.id)) s += `<br><span class="rare">${[S.ev.label.split('  ')[0]].concat(S.ev.decs.slice(0, 2)).join('　')}</span>`;
    if (S.hpos >= 0 && S.hpos < S.past.length - 1) s += `<br><span class="past">前の事象 ${S.hpos + 1}/${S.past.length}</span>`;
    $('hud').innerHTML = s;
  }

  // ---------------- controls ----------------
  const rsIn = $('rs');
  const toPos = (v) => Math.round(Math.log(v / B().min) / Math.log(RMAX / B().min) * 1000);
  const fromPos = (q) => B().min * Math.pow(RMAX / B().min, q / 1000);
  function setRs(v) {
    S.rs = Math.min(RMAX, Math.max(B().min, v));
    rsIn.value = toPos(S.rs); $('rsOut').textContent = fmtE(S.rs);
    updProcs(); markPresets(); hud(); S.dirty = true; S.sigDirty = true;
  }
  function setBeam(b, rs) {
    S.beam = b; S.proc = 'auto'; S.ev = null; S.an = null; clearHist();
    document.querySelectorAll('#beams button').forEach((x) => x.classList.toggle('on', x.dataset.b === b));
    buildProcs(); setRs(rs || S.rs); drawTable();
  }
  function clearHist() { for (const k in H) H[k].length = 0; S.n = 0; S.coll = 0; S.past = []; S.hpos = -1; updPast(); }
  function markPresets() { document.querySelectorAll('#presets button').forEach((x) => x.classList.toggle('on', x.dataset.b === S.beam && Math.abs(+x.dataset.rs - S.rs) < 1e-6 * S.rs)); }
  function buildProcs() {
    const el = $('procs');
    el.innerHTML = '';
    const mk = (id, sym, name) => {
      const b = document.createElement('button');
      b.dataset.id = id;
      b.innerHTML = `<i style="background:${id === 'auto' ? '#ffffff' : id === 'rare' ? 'linear-gradient(90deg, #5fd38d, #ffcc4d, #ff8a65)' : PC[id]}"></i><span>${sym}${name && name !== sym ? '　' + name : ''}</span><em></em>`;
      b.addEventListener('click', () => { S.proc = id; updProcs(); hud(); b.blur(); });
      el.appendChild(b);
    };
    mk('auto', '自動', '');
    mk('rare', 'レア事象', '');
    for (const p of CG.procList(S.beam)) mk(p.id, p.sym, p.name);
  }
  function updProcs() {
    const tab = sigTable(), tot = tab.reduce((a, p) => a + p.sig, 0);
    document.querySelectorAll('#procs button').forEach((b) => {
      const id = b.dataset.id, row = tab.find((p) => p.id === id), sig = id === 'auto' ? tot : id === 'rare' ? rareSig(tab) : row ? row.sig : 0;
      b.querySelector('em').textContent = fmtSig(sig);
      b.disabled = !(sig > 0);
      b.classList.toggle('on', id === S.proc);
    });
  }
  for (const [b, B0] of Object.entries(CG.BEAMS)) {
    const x = document.createElement('button'); x.textContent = B0.sym; x.dataset.b = b;
    x.addEventListener('click', () => { const pr = PRESETS.find((p) => p[1] === b); setBeam(b, pr ? pr[2] : S.rs); x.blur(); });
    $('beams').appendChild(x);
  }
  for (const [n, b, rs] of PRESETS) {
    const x = document.createElement('button'); x.textContent = n; x.dataset.b = b; x.dataset.rs = rs; x.title = CG.BEAMS[b].sym + ' ' + fmtE(rs);
    x.addEventListener('click', () => { if (b !== S.beam) setBeam(b, rs); else setRs(rs); x.blur(); });
    $('presets').appendChild(x);
  }
  rsIn.addEventListener('input', () => setRs(fromPos(+rsIn.value)));
  const click = (id, fn) => $(id).addEventListener('click', (e) => { fn(); e.currentTarget.blur(); });
  click('one', () => { if (genOne()) show(); });
  click('run', () => { if (S.run || S.batch > 0) pause(); else { S.run = true; updRun(); } });
  click('many', () => { S.batch = 1000; updRun(); });
  click('prev', () => pastGo(-1));
  click('next', () => pastGo(1));
  click('clear', () => { clearHist(); S.ev = null; S.an = null; drawTable(); hud(); S.dirty = true; });
  click('reset', () => { S.yaw = 0.55; S.pitch = 0.32; S.zoom = 1; S.dirty = true; });
  for (const id of ['bfield', 'neutral']) $(id).addEventListener('change', () => { S.dirty = true; });
  function setPanel(on) { $('panel').hidden = !on; $('show').hidden = on; document.body.classList.toggle('nopanel', !on); S.dirty = true; }
  click('hide', () => setPanel(false));
  click('show', () => setPanel(true));
  document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => {
    document.querySelectorAll('.tabs button').forEach((x) => x.classList.toggle('on', x === b));
    $('tab-set').hidden = b.dataset.tab !== 'set'; $('tab-words').hidden = b.dataset.tab !== 'words'; b.blur();
  }));
  document.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.type === 'range' && e.key.startsWith('Arrow')) return;
    const k = e.key.toLowerCase();
    if (k === ' ') { e.preventDefault(); if (genOne()) show(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); pastGo(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); pastGo(1); }
    else if (k === 'c') $('run').click();
    else if (k === 'r') $('reset').click();
    else if (k === 'h') setPanel($('panel').hidden);
  });
  let drag = null;
  view.addEventListener('pointerdown', (e) => { drag = [e.clientX, e.clientY]; view.setPointerCapture(e.pointerId); view.classList.add('drag'); });
  view.addEventListener('pointermove', (e) => {
    if (!drag) return;
    S.yaw += (e.clientX - drag[0]) * 0.01; S.pitch = Math.max(-1.5, Math.min(1.5, S.pitch + (e.clientY - drag[1]) * 0.01));
    drag = [e.clientX, e.clientY]; S.dirty = true;
  });
  const end = () => { drag = null; view.classList.remove('drag'); };
  view.addEventListener('pointerup', end); view.addEventListener('pointercancel', end);
  view.addEventListener('wheel', (e) => { e.preventDefault(); S.zoom = Math.max(0.4, Math.min(8, S.zoom * Math.exp(-e.deltaY * 0.0012))); S.dirty = true; }, { passive: false });
  new ResizeObserver(() => { S.dirty = true; drawSig(); drawHist(); }).observe($('main'));

  // ---------------- loop ----------------
  let lastSig = 0, lastHist = 0;
  function loop(now) {
    if (S.batch > 0) {
      const t = performance.now();
      while (S.batch > 0 && performance.now() - t < 28) { genOne(); S.batch--; }
      show();
      if (!S.batch) updRun();
    } else if (S.run && now - S.lastRun > 260) { S.lastRun = now; if (genOne()) show(); }
    const more = curveStep(S.batch > 0 ? 3 : 10);
    if ((more && now - lastSig > 150) || S.sigDirty) { drawSig(); lastSig = now; S.sigDirty = false; }
    if (S.n !== lastHist) { drawHist(); lastHist = S.n; }
    if ($('spin').checked) { S.yaw += 0.004; S.dirty = true; }
    if (S.dirty) { S.dirty = false; drawView(); }
    requestAnimationFrame(loop);
  }
  legend();
  setBeam('ee', 91.1876);
  requestAnimationFrame(loop);
  if (/[?&]debug\b/.test(location.search)) window.__c = { S, H, CG, genOne, show, setBeam, setRs, pastGo, track };
})();
