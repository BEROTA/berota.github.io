// Screen, controls and the reaction / particle card.
(() => {
  'use strict';
  const SM = window.SM, DEF = SM.DEF, S = SM.S;
  const $ = (id) => document.getElementById(id);
  const sym = (id) => DEF[id].sym;
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const TWO_PI = Math.PI * 2;

  const PARAMS = [
    { key: 'em', label: '電磁気力の強さ', min: 0, max: 5, step: 0.1, def: 1, slot: 'p-em', force: true },
    { key: 'weak', label: '弱い核力の強さ', min: 0, max: 5, step: 0.1, def: 1, slot: 'p-weak', force: true },
    { key: 'strong', label: '強い核力の強さ', min: 0, max: 5, step: 0.1, def: 1, slot: 'p-strong', force: true },
    { key: 'react', label: '衝突で反応する確率', min: 0, max: 1, step: 0.05, def: 1, slot: 'p-react' },
    { key: 'speed', label: '再生速度', min: 0.05, max: 4, def: 1, log: true, slot: 'p-speed' },
    { key: 'eMin', label: '隠す粒子のエネルギー', min: 0.01, max: 20, def: 1, log: true, slot: 'p-emin' },
  ];
  const P = { placeId: 'Z', bounce: false, tree: false };
  for (const d of PARAMS) P[d.key] = d.def;
  S.P = P;

  const TABLE = [['u', 'c', 't', 'g', 'H'], ['d', 's', 'b', 'gamma', null], ['e-', 'mu-', 'tau-', 'Z', null], ['nu_e', 'nu_mu', 'nu_tau', 'W+', null]];
  const SHORT = { u: 'アップ', c: 'チャーム', t: 'トップ', d: 'ダウン', s: 'ストレンジ', b: 'ボトム', 'e-': '電子', 'mu-': 'ミュー', 'tau-': 'タウ',
    nu_e: 'ニュートリノ', nu_mu: 'ニュートリノ', nu_tau: 'ニュートリノ', g: 'グルーオン', gamma: '光子', Z: 'Z ボソン', 'W+': 'W ボソン', H: 'ヒッグス' };
  const HADRONS = ['pi+', 'pi0', 'K+', 'K0S', 'K0L', 'eta', 'D0', 'D+', 'B-', 'B0~', 'p', 'n'];
  const PLACEABLE = new Set();
  for (const id of [...TABLE.flat(), ...HADRONS]) if (id) { PLACEABLE.add(id); PLACEABLE.add(DEF[id].anti); }

  const show = { label: true, nu: true, soft: false, pauseMain: false, anti: false };
  // hidden from view: neutrinos when switched off, and produced particles below the energy cut (placed ones always show)
  const hidden = (o) => (o.d.kind === 'nu' && !show.nu) || (show.soft && !o.placed && o.p[3] < P.eMin);
  let started = false, running = false, pausedByRx = false;

  // ---------- formatting ----------
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  function sci(v) { const e = Math.floor(Math.log10(v)), m = v / 10 ** e; return `${m.toFixed(1)}×10${String(e).replace(/./g, (c) => SUP[c])}`; }
  function fmtE(v) { return v < 1 ? `${(v * 1000).toPrecision(3)} MeV` : v < 100 ? `${v.toFixed(1)} GeV` : `${v.toFixed(0)} GeV`; }
  function fmtMass(m) { return m === 0 ? '0' : m < 1 ? `${(m * 1000).toPrecision(3)} MeV` : `${m.toPrecision(4)} GeV`; }
  function fmtQ(q) {
    const k = Math.round(q * 3);
    if (k === 0) return '0';
    const sg = k > 0 ? '+' : '−', a = Math.abs(k);
    return a % 3 === 0 ? `${sg}${a / 3}` : `${sg}${a}/3`;
  }
  function fmtParam(d, v) {
    if (d.force) return v === 0 ? 'なし' : `標準の ${v.toFixed(1)} 倍`;
    if (d.key === 'react') return `${Math.round(v * 100)}%`;
    if (d.key === 'eMin') return `${fmtE(v)} 未満`;
    return `${v.toFixed(2)} 倍`;
  }
  function kindName(d) {
    const k = { lepton: '荷電レプトン', nu: 'ニュートリノ', quark: 'クォーク', gluon: 'ゲージ粒子', photon: 'ゲージ粒子',
      boson: 'ゲージ粒子', higgs: 'ヒッグス粒子', meson: '中間子', baryon: 'バリオン' }[d.kind];
    return d.isAnti ? `${k}・反粒子` : k;
  }
  function forces(d) {
    switch (d.kind) {
      case 'quark': return '強い核力・電磁気力・弱い核力';
      case 'lepton': return '電磁気力・弱い核力';
      case 'nu': return '弱い核力';
      case 'meson': case 'baryon': return d.q !== 0 ? '強い核力・電磁気力・弱い核力' : '強い核力・弱い核力';
      case 'photon': return '電磁気力';
      case 'gluon': return '強い核力';
      case 'boson': return '弱い核力';
      default: return 'ほかの粒子に質量を与える';
    }
  }
  function fmtTau(d) {
    if (SM.isColored(d.id) && !d.decays) return P.strong > 0 ? 'すぐにハドロンになる' : 'ハドロンにならず単独で飛ぶ';
    if (!isFinite(d.tau)) return '安定';
    const tau = SM.tauNow(d);
    if (!isFinite(tau)) return P.tree && d.decays.every((m) => m.loop) ? 'tree レベルでは崩壊しない' : 'いまの設定では崩壊しない';
    let t = `${sci(tau)} 秒`;
    if (tau > 60) t += `　約 ${Math.round(tau / 60)} 分`;
    return t;
  }

  // ---------- canvas and view ----------
  const cv = $('sky'), ctx = cv.getContext('2d'), panel = $('panel'), card = $('card');
  let W = 0, H = 0, dpr = 1;
  const view = { zoom: 1, cx: 0, cy: 0 };
  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1); W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); cv.style.width = W + 'px'; cv.style.height = H + 'px';
    layout();
  }
  const narrow = () => W <= 760;
  function layout() { card.style.right = panel.classList.contains('hidden') || narrow() ? '0' : panel.offsetWidth + 'px'; }
  function viewRect() {
    const hidden = panel.classList.contains('hidden');
    const pw = hidden || narrow() ? 0 : panel.offsetWidth, ph = !hidden && narrow() ? panel.offsetHeight : 0;
    const ch = card.hidden || narrow() ? 0 : card.offsetHeight;
    return { x: 0, y: 0, w: W - pw, h: H - ph - ch };
  }
  let T = { ox: 0, oy: 0, sc: 1, r: { x: 0, y: 0, w: 1, h: 1 } };
  function setT() {
    const r = viewRect(), sc = Math.min(r.w, r.h) / 8 * view.zoom;
    T = { ox: r.x + r.w / 2 - view.cx * sc, oy: r.y + r.h / 2 + view.cy * sc, sc, r };
    const [x0, y1] = toWorld(r.x + 4, r.y + 4), [x1, y0] = toWorld(r.x + r.w - 4, r.y + r.h - 4);
    S.bounds = { x0, x1, y0, y1 };
    // particles are removed a little outside the default view (or the current view, if larger)
    const s0 = Math.min(r.w, r.h) / 8, hw = r.w / 2 / s0, hh = r.h / 2 / s0, M = 1.5;
    S.cull = { x0: Math.min(-hw, x0) - M, x1: Math.max(hw, x1) + M, y0: Math.min(-hh, y0) - M, y1: Math.max(hh, y1) + M };
  }
  const X = (x) => T.ox + x * T.sc, Y = (y) => T.oy - y * T.sc;
  const toWorld = (sx, sy) => [(sx - T.ox) / T.sc, (T.oy - sy) / T.sc];

  // ---------- drawing ----------
  const QCOL = ['#ff5a5a', '#5aff8a', '#5a8aff'], ACOL = ['#5affff', '#ff5aff', '#ffff5a'];
  function styleOf(o) {
    const d = o.d, id = o.id;
    switch (d.kind) {
      case 'lepton': return id[0] === 'e' ? ['#6ec8ff', 1.6, null] : id[0] === 'm' ? ['#ff5c5c', 2.2, null] : ['#c58bff', 2.2, null];
      case 'nu': return ['#5fd38d', 1.2, [2, 5]];
      case 'photon': return ['#ffe066', 1.3, [7, 5]];
      case 'gluon': return ['#ff6bcb', 3, null];
      case 'quark': return [(d.isAnti ? ACOL : QCOL)[o.col], 3, null];
      case 'boson': return ['#c58bff', 3.5, null];
      case 'higgs': return ['#5fd38d', 3.5, null];
      default: return d.q !== 0 ? ['#f2f0e6', 1.5, null] : ['#9aa0d0', 1.3, [3, 4]];
    }
  }
  function drawGrid() {
    const steps = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100];
    const g = steps.find((s) => s * T.sc >= 60) || 100, r = T.r;
    const [x0, y1] = toWorld(r.x, r.y), [x1, y0] = toWorld(r.x + r.w, r.y + r.h);
    ctx.strokeStyle = 'rgba(154,160,208,0.07)'; ctx.lineWidth = 1; ctx.setLineDash([]);
    ctx.beginPath();
    for (let x = Math.ceil(x0 / g) * g; x <= x1; x += g) { ctx.moveTo(Math.round(X(x)) + 0.5, r.y); ctx.lineTo(Math.round(X(x)) + 0.5, r.y + r.h); }
    for (let y = Math.ceil(y0 / g) * g; y <= y1; y += g) { ctx.moveTo(r.x, Math.round(Y(y)) + 0.5); ctx.lineTo(r.x + r.w, Math.round(Y(y)) + 0.5); }
    ctx.stroke();
    if (P.bounce) { ctx.strokeStyle = 'rgba(255,204,77,0.35)'; ctx.lineWidth = 2; ctx.strokeRect(r.x + 4, r.y + 4, r.w - 8, r.h - 8); }
  }
  function drawTrack(o, a, hl) {
    const [c, lw, dash] = styleOf(o), tr = o.tr;
    ctx.globalAlpha = a; ctx.strokeStyle = hl ? '#ffcc4d' : c; ctx.lineWidth = hl ? lw + 2.5 : lw; ctx.setLineDash(dash || []);
    ctx.beginPath(); ctx.moveTo(X(tr[0]), Y(tr[1]));
    for (let i = 2; i < tr.length; i += 2) ctx.lineTo(X(tr[i]), Y(tr[i + 1]));
    if (o.alive) ctx.lineTo(X(o.x), Y(o.y));
    ctx.stroke();
    if (o.alive) {
      ctx.setLineDash([]); ctx.fillStyle = hl ? '#ffcc4d' : c; ctx.beginPath();
      ctx.arc(X(o.x), Y(o.y), Math.max(2.5, lw + (o.m > 1 ? 2 : 0.5)), 0, TWO_PI); ctx.fill();
    }
  }
  function placeLabel(placed, x, y, t, color, size) {
    ctx.font = `${size || 12}px "DotGothic16", sans-serif`;
    const w = ctx.measureText(t).width;
    const hit = (yy) => placed.some((q) => Math.abs(q[0] - x) < (q[2] + w) / 2 + 4 && Math.abs(q[1] - yy) < 14);
    let yy = y;
    if (hit(yy)) { yy = y - 15; if (hit(yy)) { yy = y + 15; if (hit(yy)) return; } }
    placed.push([x, yy, w]);
    ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.fillText(t, x, yy);
  }
  function arrowHead(x, y, ang, c) {
    ctx.fillStyle = c; ctx.beginPath(); ctx.moveTo(x, y);
    ctx.lineTo(x - 12 * Math.cos(ang - 0.4), y - 12 * Math.sin(ang - 0.4)); ctx.lineTo(x - 12 * Math.cos(ang + 0.4), y - 12 * Math.sin(ang + 0.4)); ctx.fill();
  }
  function draw() {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalAlpha = 1; ctx.fillStyle = '#05060f'; ctx.fillRect(0, 0, W, H);
    setT();
    drawGrid();
    const sp = S.space, FADE = SM.FADE;
    for (const o of sp.parts) {
      if (hidden(o)) continue;
      const a = o.alive ? 1 : Math.max(0, 1 - (S.t - o.endAt) / FADE) * 0.75;
      if (a > 0) drawTrack(o, a, o === selected);
    }
    ctx.setLineDash([]);
    const placed = [];
    for (const r of sp.rx) {
      const age = S.t - r.t, isShown = shown && r.id === shown.id;
      if (r.imp < 2 && !isShown) continue;
      if (age < 1) {
        ctx.globalAlpha = 1 - age; ctx.strokeStyle = '#ffcc4d'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(X(r.x), Y(r.y), 4 + age * 26, 0, TWO_PI); ctx.stroke();
      }
      const a = Math.max(0, 1 - age / FADE);
      ctx.globalAlpha = a; ctx.strokeStyle = isShown ? '#ffcc4d' : 'rgba(242,240,230,0.8)'; ctx.lineWidth = isShown ? 2.5 : 1.2;
      ctx.beginPath(); ctx.arc(X(r.x), Y(r.y), isShown ? 6 : 3.5, 0, TWO_PI); ctx.stroke();
      if (show.label && (r.imp >= 3 || isShown)) placeLabel(placed, X(r.x) + 6, Y(r.y) - 12, r.title, isShown ? '#ffcc4d' : 'rgba(255,204,77,0.9)');
    }
    if (show.label && S.parts.length < 150) {
      ctx.globalAlpha = 0.9;
      for (const o of S.parts) {
        if (hidden(o)) continue;
        placeLabel(placed, X(o.x) + 12, Y(o.y) - 6, o.d.sym, styleOf(o)[0], 12);
      }
    }
    ctx.globalAlpha = 1;
    if (drag && drag.kind === 'throw' && drag.L > 6) {
      const c = '#ffcc4d', ang = Math.atan2(drag.y - drag.y0, drag.x - drag.x0);
      ctx.strokeStyle = c; ctx.lineWidth = 2; ctx.setLineDash([6, 4]);
      ctx.beginPath(); ctx.moveTo(drag.x0, drag.y0); ctx.lineTo(drag.x, drag.y); ctx.stroke(); ctx.setLineDash([]);
      arrowHead(drag.x, drag.y, ang, c);
      placeLabel([], drag.x + 14, drag.y - 12, `${sym(placeId())} 運動量 ${fmtE(throwP(drag.L))}`, c, 13);
    }
    ctx.font = '16px "DotGothic16", sans-serif'; ctx.fillStyle = '#ffcc4d'; ctx.textAlign = 'center';
    const cx = T.r.x + T.r.w / 2;
    if (!sp.parts.length && !drag) ctx.fillText(`クリックで ${sym(placeId())} を配置、粒子は表で選択`, cx, T.r.y + T.r.h * 0.4);
    else if (!running && S.parts.length) ctx.fillText(started ? '一時停止中　Space で再開' : '「開始」を押すと時間が進みます', cx, T.r.y + 70);
  }

  // ---------- placing ----------
  const placeId = () => (show.anti ? DEF[P.placeId].anti : P.placeId);
  const throwP = (L) => Math.pow(10, -2 + 4.4 * Math.min(L, 320) / 320);
  function selectPlace(id) {
    const base = DEF[id].isAnti ? DEF[id].anti : id;
    P.placeId = base; show.anti = base !== id; $('anti').checked = show.anti;
    document.querySelectorAll('#sm-table button, #had-table button').forEach((b) => b.classList.toggle('sel', b.dataset.id === base));
  }
  function put(id, x, y, px, py) { return SM.place(id, x, y, px, py); }
  const dir = (deg, p) => [p * Math.cos(deg * Math.PI / 180), p * Math.sin(deg * Math.PI / 180)];

  const PRESETS = [
    { name: '電子と陽電子を並べる', run: () => { put('e-', -1.5, 0); put('e+', 1.5, 0); } },
    { name: '電子と陽電子を 91 GeV でぶつける', run: () => { put('e-', -3, 0, 45.6, 0); put('e+', 3, 0, -45.6, 0); } },
    { name: '電子と陽電子を 250 GeV でぶつける', run: () => { put('e-', -3, 0, 125, 0); put('e+', 3, 0, -125, 0); } },
    { name: '光子どうしをぶつける', run: () => { put('gamma', -3, 0, 3, 0); put('gamma', 3, 0, -3, 0); } },
    { name: '粒子をばらまく', bounce: true, run: () => {
      const mix = ['e-', 'e+', 'mu-', 'mu+', 'pi+', 'pi-', 'K+', 'K-', 'gamma', 'gamma', 'p', 'n'], b = S.bounds;
      for (let i = 0; i < 120; i++) {
        const a = TWO_PI * Math.random(), pm = 0.3 + 2.7 * Math.random();
        put(mix[i % mix.length], b.x0 + (b.x1 - b.x0) * Math.random(), b.y0 + (b.y1 - b.y0) * Math.random(), Math.cos(a) * pm, Math.sin(a) * pm);
      }
    } },
    // 寿命の短い順に左から並べ、同じ並びを 3 段。止まったまま崩壊を待つ
    { name: '寿命の違う粒子を並べる', run: () => {
      const ids = ['tau-', 'D0', 'B-', 'K0S', 'K+', 'pi+', 'K0L', 'mu-', 'n'], b = S.bounds;
      const x0 = b.x0 + 0.8, dx = (b.x1 - b.x0 - 1.6) / (ids.length - 1);
      for (const y of [1.5, -0.7, -2.9]) ids.forEach((id, i) => put(id, x0 + i * dx, y));
    } },
    // 速さ 3 段階 × 2 本、左端から右へ。速いほど崩壊までに進む距離がのびる（左上の表示を避けて y = 1.5 から下へ）
    { name: '速さの違う π⁺ を飛ばす', run: () => {
      const b = S.bounds, x0 = b.x0 + 0.5;
      [0.1, 0.25, 0.6].forEach((p, k) => { for (let j = 0; j < 2; j++) put('pi+', x0, 1.5 - (2 * k + j), p, 0); });
    } },
    { name: 'クォークと反クォークを逆向きに飛ばす', run: () => {
      put('u', 0, 0, ...dir(30, 8)); put('u~', 0, 0, ...dir(210, 8));
    } },
    // 3 つを 1 本のひもでつなぐ（q – g – q̄）
    { name: 'クォーク・反クォーク・グルーオンを 3 方向に飛ばす', run: () => {
      const g3 = [put('u', 0, 0, ...dir(90, 8)), put('g', 0, 0, ...dir(210, 8)), put('u~', 0, 0, ...dir(330, 8))];
      for (const o of g3) o.grp = g3;
    } },
    // 止まった u u d がひもでつながって陽子になる
    { name: 'u u d から陽子を作る', run: () => {
      put('u', -0.8, -0.5); put('u', 0.8, -0.5); put('d', 0, 0.9);
    } },
    { name: 'トップと反トップを逆向きに飛ばす', run: () => {
      put('t', 0, 0, ...dir(20, 30)); put('t~', 0, 0, ...dir(200, 30));
    } },
    { name: 'ヒッグス粒子を 6 個置く', run: () => {
      for (const x of [-3, 0, 3]) for (const y of [1.5, -1.5]) put('H', x, y);
    } },
    // 円運動: p × (速さ C_W β) / 半径 = 電気の力 k d / (d² + SOFT²)^1.5
    { name: '電子と陽電子を周回させる', run: () => {
      const d = 2, m = DEF['e-'].m, c = SM.K_E * P.em * (d / 2) * d / ((d * d + SM.SOFT ** 2) ** 1.5 * SM.C_W);
      const p = Math.sqrt((c * c + Math.sqrt(c ** 4 + 4 * c * c * m * m)) / 2);
      put('e-', -d / 2, 0, 0, -p); put('e+', d / 2, 0, 0, p);
    } },
  ];

  // ---------- hit test ----------
  let selected = null;
  function hitTest(sx, sy) {
    let best = null, bd = 10 * 10;
    for (const o of S.parts) {
      if (hidden(o)) continue;
      const dx = X(o.x) - sx, dy = Y(o.y) - sy, d = dx * dx + dy * dy;
      if (d < bd) { bd = d; best = o; }
    }
    return best;
  }

  // ---------- card: reactions ----------
  let shown = null, pinned = false, rxDirty = false, chipsDirty = false;
  const chipMap = new Map();
  S.onReaction = (r) => {
    let c = chipMap.get(r.key);
    if (!c) { c = { r, n: 0 }; chipMap.set(r.key, c); if (chipMap.size > 40) chipMap.delete(chipMap.keys().next().value); }
    c.r = r; c.n++;
    chipsDirty = true;
    if (!pinned && (!shown || r.imp >= shown.imp || S.t - shown.t > 1.5)) { shown = r; rxDirty = true; }
    if (show.pauseMain && r.imp >= 3) { running = false; pausedByRx = true; shown = r; pinned = false; rxDirty = true; updateButtons(); }
  };
  function renderRx(r) {
    $('rx-title').textContent = r.title;
    $('rx-force').innerHTML = r.force ? `<span class="force ${r.force}">${SM.FORCE[r.force]}</span>` : '';
    $('rx-svg').innerHTML = SM.feyn(r.dia);
    $('rx-text').textContent = r.text;
  }
  function pin(r) { pinned = true; shown = r; renderRx(r); renderChips(); setTab('rx'); }
  function renderChips() {
    const box = $('rx-chips');
    box.innerHTML = '';
    for (const [k, c] of chipMap) {
      const b = document.createElement('button');
      b.textContent = c.n > 1 ? `${k} ×${c.n}` : c.r.title;
      if (shown && shown.key === k) b.className = 'sel';
      b.addEventListener('click', () => pin(c.r));
      box.appendChild(b);
    }
  }
  function setTab(t) {
    document.querySelectorAll('.tabs button').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    $('tab-rx').hidden = t !== 'rx'; $('tab-pt').hidden = t !== 'pt';
    setCard(true);
  }

  // ---------- card: particle ----------
  const END = { exit: '画面の外へ出た', decay: '崩壊した', hadron: 'ハドロンになった', react: 'ほかの粒子と反応した' };
  let lastPt = null;
  function showParticle(id, live, quiet) {
    const d = DEF[id];
    lastPt = { id, live };
    const row = (k, v) => `<tr><th>${k}</th><td>${v}</td></tr>`;
    const gauge = d.kind === 'photon' || d.kind === 'gluon' || d.kind === 'boson' || d.kind === 'higgs';
    let h = `<div><div class="pt-head"><span class="pt-sym">${esc(d.sym)}</span><span class="pt-name">${esc(d.name)}</span></div><table class="pt-table">`;
    h += row('分類', kindName(d)) + row('質量', fmtMass(d.m)) + row('電荷', fmtQ(d.q)) + row('スピン', d.spin);
    if (d.qc) h += row('中身', esc(d.qc));
    h += row(d.kind === 'higgs' ? 'はたらき' : gauge ? '伝える力' : '感じる力', forces(d));
    h += row('平均寿命', fmtTau(d));
    const Ts = SM.lifeShownRest(id);
    if (isFinite(Ts) && d.decays) h += row('画面での平均寿命', `静止時 ${Ts.toFixed(2)} 秒`);
    if (live) {
      const p = live.p, pm = Math.hypot(p[0], p[1], p[2]);
      h += row('運動量', fmtE(pm)) + row('速さ', `光速の ${(pm / p[3]).toFixed(3)} 倍`);
      h += row('いま', live.alive ? '飛んでいる' : (END[live.end] || ''));
    }
    h += '</table><div class="buttons">';
    if (live && live.from) h += '<button id="pt-from">生まれた反応の図</button>';
    if (live && live.decayRx) h += '<button id="pt-to">その後の反応の図</button>';
    if (PLACEABLE.has(id)) h += '<button id="pt-place">この粒子を置く</button>';
    h += '</div></div><div>';
    if (d.decays) {
      // branching ratios with the current force settings; modes that cannot happen now are grey
      const tot = d.decays.reduce((s, m) => s + SM.modeRate(m), 0);
      const ms = d.decays.map((m, i) => ({ m, i, br: tot > 0 ? SM.modeRate(m) / tot : 0 })).sort((a, b) => b.br - a.br || b.m.br - a.m.br).slice(0, 10);
      const anyOff = ms.some((x) => x.br === 0);
      h += '<p class="note">崩壊モード　押すと図を表示' + (anyOff ? '<br>灰色: いまの設定では起きない崩壊' : '') + '</p><div class="modes">';
      for (const { m, i, br } of ms) {
        const pct = br === 0 ? '0%' : br >= 0.01 ? (br * 100).toFixed(1) + '%' : (br * 100).toPrecision(2) + '%';
        const tag = P.tree && m.loop ? ' <small>ループ</small>' : '';
        h += `<button class="mode${br === 0 ? ' off' : ''}" data-i="${i}"><span>→ ${esc(m.out.map(sym).join(' '))}${tag}</span><span>${pct}</span><span class="bar" style="width:${Math.max(1, br * 100)}%"></span></button>`;
      }
      h += '</div>';
    }
    h += '</div>';
    const el = $('tab-pt');
    el.innerHTML = h;
    el.querySelectorAll('.mode').forEach((b) => b.addEventListener('click', () => pin(SM.describeMode(id, d.decays[+b.dataset.i]))));
    if (live && live.from) $('pt-from').addEventListener('click', () => pin(live.from));
    if (live && live.decayRx) $('pt-to').addEventListener('click', () => pin(live.decayRx));
    if (PLACEABLE.has(id)) $('pt-place').addEventListener('click', () => selectPlace(id));
    if (!quiet) setTab('pt');
  }

  // ---------- controls ----------
  const sliders = {};
  function buildSlider(d) {
    const wrap = document.createElement('label'); wrap.className = 'param';
    const span = document.createElement('span'); span.textContent = d.label;
    const out = document.createElement('output');
    const inp = document.createElement('input'); inp.type = 'range';
    if (d.log) { inp.min = 0; inp.max = 1000; inp.step = 1; } else { inp.min = d.min; inp.max = d.max; inp.step = d.step; }
    const toV = (x) => (d.log ? d.min * Math.pow(d.max / d.min, x / 1000) : +x);
    const toX = (v) => (d.log ? Math.round(1000 * Math.log(v / d.min) / Math.log(d.max / d.min)) : v);
    inp.value = toX(P[d.key]); out.textContent = fmtParam(d, P[d.key]);
    inp.addEventListener('input', () => {
      P[d.key] = toV(+inp.value); out.textContent = fmtParam(d, P[d.key]);
      if (d.force) { SM.retime(); if (lastPt) showParticle(lastPt.id, lastPt.live, true); }
    });
    wrap.append(span, out, inp);
    $(d.slot).appendChild(wrap);
    sliders[d.key] = inp;
  }
  function clearAll() {
    SM.reset();
    selected = null; shown = null; pinned = false; chipMap.clear(); chipsDirty = true; pausedByRx = false;
    $('rx-title').textContent = '反応のファインマン図をここに表示';
    $('rx-force').innerHTML = ''; $('rx-svg').innerHTML = ''; $('rx-text').textContent = '';
    hud();
  }
  function start() { started = true; running = true; pausedByRx = false; updateButtons(); }
  function updateButtons() { $('play').textContent = running ? '一時停止' : started ? '再開' : '開始'; }
  function togglePlay() { if (running) { running = false; updateButtons(); } else start(); }
  function setBounce(v) { P.bounce = v; $('bounce').checked = v; }
  function setTree(v) {
    P.tree = v; $('tree').checked = v;
    SM.retime();
    if (lastPt) showParticle(lastPt.id, lastPt.live, true);
  }

  function buildUI() {
    for (const d of PARAMS) buildSlider(d);
    const tb = $('sm-table');
    for (const row of TABLE) for (const id of row) {
      const b = document.createElement('button');
      if (!id) { b.className = 'cell empty'; tb.appendChild(b); continue; }
      b.className = 'cell ' + DEF[id].kind; b.dataset.id = id;
      b.innerHTML = `${esc(DEF[id].sym)}<small>${SHORT[id]}</small>`;
      b.addEventListener('click', () => { selectPlace(show.anti ? DEF[id].anti : id); showParticle(placeId()); });
      tb.appendChild(b);
    }
    for (const id of HADRONS) {
      const b = document.createElement('button'); b.textContent = DEF[id].sym; b.dataset.id = id;
      b.addEventListener('click', () => { selectPlace(show.anti ? DEF[id].anti : id); showParticle(placeId()); });
      $('had-table').appendChild(b);
    }
    for (const p of PRESETS) {
      const b = document.createElement('button'); b.textContent = p.name;
      b.addEventListener('click', () => { clearAll(); setBounce(!!p.bounce); setT(); p.run(); });   // keeps the play / pause state
      $('presets').appendChild(b);
    }
    $('anti').addEventListener('change', (e) => { show.anti = e.target.checked; showParticle(placeId()); });
    $('bounce').addEventListener('change', (e) => { P.bounce = e.target.checked; });
    $('play').addEventListener('click', togglePlay);
    $('clear').addEventListener('click', clearAll);
    $('hide').addEventListener('click', () => setPanel(false));
    $('show').addEventListener('click', () => setPanel(true));
    $('card-hide').addEventListener('click', () => setCard(false));
    $('card-show').addEventListener('click', () => setCard(true));
    document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => setTab(b.dataset.tab)));
    $('tree').addEventListener('change', (e) => setTree(e.target.checked));
    for (const [id, key] of [['show-label', 'label'], ['show-nu', 'nu'], ['hide-soft', 'soft'], ['pause-main', 'pauseMain']]) {
      $(id).addEventListener('change', (e) => { show[key] = e.target.checked; });
    }
    selectPlace(P.placeId);
  }
  function setPanel(v) { panel.classList.toggle('hidden', !v); $('show').hidden = v; layout(); }
  function setCard(v) { card.hidden = !v; $('card-show').hidden = v; }
  function toggleCheck(id, key) { show[key] = !show[key]; $(id).checked = show[key]; }

  window.addEventListener('keydown', (e) => {
    const tag = e.target.tagName;
    if (tag === 'INPUT' || tag === 'SELECT') return;
    switch (e.key) {
      case ' ': if (tag === 'BUTTON') return; e.preventDefault(); togglePlay(); break;
      case 'Delete': case 'Backspace': clearAll(); break;
      case 'h': case 'H': setPanel(panel.classList.contains('hidden')); break;
      case 'f': case 'F': setCard(card.hidden); break;
      case 'l': case 'L': toggleCheck('show-label', 'label'); break;
      case 'n': case 'N': toggleCheck('show-nu', 'nu'); break;
      case 'e': case 'E': toggleCheck('hide-soft', 'soft'); break;
      case 't': case 'T': setTree(!P.tree); break;
      case 'p': case 'P': toggleCheck('pause-main', 'pauseMain'); break;
      case 'a': case 'A': toggleCheck('anti', 'anti'); showParticle(placeId()); break;
      case 'b': case 'B': setBounce(!P.bounce); break;
      case '0': view.zoom = 1; view.cx = 0; view.cy = 0; break;
      default:
    }
  });

  // pointer: left click places (drag throws), right / middle drag pans, click on a flying particle shows it
  let drag = null;
  cv.addEventListener('contextmenu', (e) => e.preventDefault());
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    if (e.button === 0) {
      const o = hitTest(e.clientX, e.clientY);
      if (o) { selected = o; showParticle(o.id, o); drag = null; return; }
      drag = { kind: 'throw', x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, L: 0 };
    } else drag = { kind: 'pan', x0: e.clientX, y0: e.clientY, cx: view.cx, cy: view.cy };
  });
  cv.addEventListener('pointermove', (e) => {
    if (!drag) return;
    if (drag.kind === 'pan') { view.cx = drag.cx - (e.clientX - drag.x0) / T.sc; view.cy = drag.cy + (e.clientY - drag.y0) / T.sc; return; }
    drag.x = e.clientX; drag.y = e.clientY; drag.L = Math.hypot(drag.x - drag.x0, drag.y - drag.y0);
  });
  cv.addEventListener('pointerup', () => {
    if (!drag) return;
    const d = drag; drag = null;
    if (d.kind !== 'throw') return;
    const [wx, wy] = toWorld(d.x0, d.y0);
    selected = null;
    if (d.L <= 6) put(placeId(), wx, wy);
    else { const p = throwP(d.L), ux = (d.x - d.x0) / d.L, uy = -(d.y - d.y0) / d.L; put(placeId(), wx, wy, ux * p, uy * p); }
  });
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const [wx, wy] = toWorld(e.clientX, e.clientY);
    view.zoom = Math.min(40, Math.max(0.1, view.zoom * Math.exp(-e.deltaY * 0.0015)));
    setT();
    const [nx, ny] = toWorld(e.clientX, e.clientY);
    view.cx += wx - nx; view.cy += wy - ny;
  }, { passive: false });
  window.addEventListener('resize', resize);

  // ---------- HUD ----------
  let fps = 60;
  function hud() {
    const st = !started ? '開始前' : running ? '実行中' : pausedByRx ? '反応で一時停止中　Space で再開' : '一時停止中';
    const cnt = new Map();
    for (const o of S.parts) cnt.set(o.id, (cnt.get(o.id) || 0) + 1);
    const top = [...cnt].sort((a, b) => b[1] - a[1]).slice(0, 7).map(([id, n]) => `${esc(sym(id))} ${n}`).join('　');
    const L = [`<span class="state">${st}</span>`, `置く粒子 <b>${esc(DEF[placeId()].name.includes(sym(placeId())) ? DEF[placeId()].name : DEF[placeId()].name + ' ' + sym(placeId()))}</b>`,
      `空間の粒子 <b>${S.parts.length}</b> 個${top ? '　' + top : ''}`, `反応 <b>${S.nRx}</b> 回`];
    if (S.nuE > 0) L.push(`ニュートリノが持ち去ったエネルギー <b>${fmtE(S.nuE)}</b>`);
    L.push(`${fps.toFixed(0)} FPS`);
    $('hud').innerHTML = L.join('<br>');
  }

  // ---------- main loop ----------
  let last = performance.now(), hudT = 0;
  function frame(now) {
    const dtw = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (running) {
      const dts = dtw * P.speed, n = Math.max(1, Math.ceil(dts / 0.01));
      for (let i = 0; i < n && running; i++) SM.step(dts / n);
      if (dtw > 0) fps = fps * 0.95 + 0.05 / dtw;
    }
    if (rxDirty && shown) { rxDirty = false; renderRx(shown); }
    draw();
    if (now - hudT > 250) {
      hudT = now; hud();
      if (chipsDirty) { chipsDirty = false; renderChips(); }
    }
    requestAnimationFrame(frame);
  }

  if (/[?&]debug\b/.test(location.search)) window.__sm = { S, P, SM, draw, clearAll, start, put, show, PRESETS, setT, get shown() { return shown; } };
  SM.reset();
  resize();
  buildUI();
  requestAnimationFrame(frame);
})();
