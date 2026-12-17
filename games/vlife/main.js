// Vector Particle Life の画面: 式の入力、プリセット、分布の図、描画と操作
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), GL = GLife, VL = VLife;
  const DENSITY = 1.5;   // 面積 1 あたりの粒子数
  const TRI = 'max(0,1-abs(r-1.15)/0.85)';   // r = 0.3〜2 の三角形
  // スライダーは段階の番号で持つ
  const Q = {
    k: { n: 200, v: (i) => i / 100 },                                          // 強さ 0〜2
    rq: { n: 35, v: (i) => (5 + i) / 10 },                                     // r_max 0.5〜4
    tau: { n: 70, v: (i) => (i >= 70 ? Infinity : 0.1 * Math.pow(10, i / 20)) },   // 記憶の時間 0.1〜282 秒、70 は ∞
    mu: { n: 100, v: (i) => 1.5 * Math.pow(2, i / 25) },                       // 摩擦 1.5〜24、6 が 50
    T: { n: 50, v: (i) => i * 0.001 },
  };
  const rqOf = (v) => Math.round(v * 10) - 5, tauOf = (v) => (v === Infinity ? Q.tau.n : Math.round(20 * Math.log10(v / 0.1)));
  const PRESETS = [
    // 相手の記憶 t の符号で、引き合うか離れるかが決まる。y が近くの種類に染まり、赤と青が交互に並ぶ鎖の網になる
    { label: '鎖', h: 'sign(x) sign(t)', u: 's', g: TRI, k: 150, tau: 10 },
    // 同じ式で記憶が変わらない。同じ種類の塊が、まわりに弧を付けて動き続ける
    { label: '細胞', h: 'sign(x) sign(t)', u: 's', g: TRI, k: 150, tau: Infinity },
    // 同じ式で記憶がゆっくり変わる。初めは細胞ができ、y が染まるにつれて鎖に変わる
    { label: '細胞→鎖', h: 'sign(x) sign(t)', u: 's', g: TRI, k: 150, tau: 100 },
    // 記憶は変わらない。(x, y) が似た粒子どうしが引き合い、ひもになる
    { label: 'ひも', h: '(x s + y t)/2', u: 's', g: `-${TRI}`, k: 100, tau: Infinity },
    // ひもの式で、y が近くの種類に染まる。小さな粒にまとまる
    { label: '粒', h: '(x s + y t)/2', u: 's', g: `-${TRI}`, k: 100, tau: 1 },
    // h(x, y, s, t) = −h(s, t, x, y)。片方が引き、片方が離れる。赤と青の混ざった塊が育つ
    { label: '塊', h: 'x t - y s', u: 's', g: TRI, k: 150, tau: 3 },
  ];

  // ---------- state ----------
  const newSeed = () => 1 + ((Math.random() * 1e9) | 0);
  const base = () => ({ u: 's', h: 'sign(x) sign(t)', g: TRI, rmin: 0.3, k: 150, rq: rqOf(2), tau: tauOf(Infinity), mu: 50, T: 6 });
  let st = base(), show = 0;   // show = 色に使う量（0 = x、1 = y）
  let N = 3000, speed = 3, running = true, seed = newSeed(), S = null, rule = null, pick = -1, panelShown = true;

  // ---------- 法則の更新 ----------
  const ruleOf = (o = st) => VL.makeRule({ k: Q.k.v(o.k), rmin: o.rmin, rmax: Q.rq.v(o.rq), tau: Q.tau.v(o.tau), u: o.u, h: o.h, g: o.g });
  // again: 粒子を初期位置に戻す。from: 入力の途中の欄（その欄は書き直さない）
  function apply(again, from) {
    rule = ruleOf();
    if (again || !S) start(); else S.rule = rule;
    Object.assign(S.p, simP());
    refresh(from);
  }
  function refresh(from) {
    for (const k of INPUTS) { if (from !== k) $('f-' + k).value = st[k]; $('f-' + k).classList.remove('bad'); }
    const pct = (v) => Math.max(0.1, v * 100).toFixed(1);
    message(rule.maxG === 0 ? 'g(r) がどこでも 0 なので、力はありません' : rule.badG > 0 ? `g(r) に計算できない値（0 で割るなど）が ${pct(rule.badG)}% あり、0 にしました` : '', rule.maxG === 0 || rule.badG > 0, 'g-msg');
    message(rule.badU > 0 ? `u に計算できない値が ${pct(rule.badU)}% あり、0 にしました` : '', rule.badU > 0, 'u-msg');
    message(rule.maxH === 0 ? 'h がどこでも 0 なので、力はありません' : rule.badH > 0 ? `h に計算できない値が ${pct(rule.badH)}% あり、0 にしました` : '', rule.maxH === 0 || rule.badH > 0, 'h-msg');
    for (const s of sliders) s.sync();
    markShow(); markPreset();
  }
  // 入力のたびに式と r_min を読む。読めないものは赤枠と理由
  const INPUTS = ['u', 'h', 'g', 'rmin'], MSG = { u: 'u-msg', h: 'h-msg', g: 'g-msg', rmin: 'g-msg' };
  let timer = 0;
  function typed(what) {
    const u = $('f-u').value, h = $('f-h').value, g = $('f-g').value, rs = $('f-rmin').value.trim(), rmin = rs === '' ? NaN : +rs;
    let err = '', where = '';
    const check = (k, name, fn) => { if (err) return; try { fn(); } catch (e) { err = `${name}：${e.message}`; where = k; } };
    check('u', 'u の式', () => GL.compile(u, VL.U_VARS));
    check('h', 'h の式', () => GL.compile(h, VL.H_VARS));
    check('rmin', 'r_min', () => { if (!(Number.isFinite(rmin) && rmin >= 0)) throw new Error(`0 以上の数を入れてください。${rs === '' ? '今は空です' : `今は ${rs}`}`); });
    check('g', 'g(r)', () => GL.compile(g, ['r']));
    for (const k of INPUTS) $('f-' + k).classList.toggle('bad', k === where);
    if (err) { message(err, true, MSG[where]); return; }
    st.u = u; st.h = h; st.g = g; st.rmin = rmin;
    apply(false, what);
  }
  function message(text, bad, id) { const m = $(id); m.textContent = text; m.classList.toggle('err', !!bad); }

  // ---------- 色に使う量 ----------
  const shown = () => (show ? S.qy : S.qx);
  function markShow() { [...$('comps').children].forEach((b, m) => b.classList.toggle('on', m === show)); }

  // ---------- 図: 色に使う量の、粒子の数（0.1 きざみ、点は各区間の中心）----------
  function fit(el) {
    const dpr = devicePixelRatio || 1, W = el.clientWidth, H = el.clientHeight;
    if (W < 20) return null;
    if (el.width !== Math.round(W * dpr)) { el.width = Math.round(W * dpr); el.height = Math.round(H * dpr); }
    const g = el.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    return { g, W, H };
  }
  function drawDist() {
    const a = fit($('fdist'));
    if (!a || !S) return;
    const { g, W, H } = a, n = new Array(20).fill(0), A = shown();
    for (let i = 0; i < S.N; i++) n[Math.max(0, Math.min(19, Math.floor((A[i] + 1) * 10)))]++;
    const max = Math.max(1, ...n), X = (v) => 6 + (W - 12) * (v + 1) / 2, Y = (v) => H - 14 - (H - 20) * v / max;
    $('cap-dist').textContent = `${show ? 'y' : 'x'} の粒子の数　最大 ${max}`;
    g.lineWidth = 1; g.strokeStyle = '#2c3052'; g.beginPath(); g.moveTo(X(-1), Y(0)); g.lineTo(X(1), Y(0)); g.stroke();
    const c = g.createLinearGradient(X(-1), 0, X(1), 0);
    for (const x of [0, 0.5, 1]) c.addColorStop(x, color(2 * x - 1));
    g.lineWidth = 1.5; g.lineJoin = 'round'; g.strokeStyle = c; g.beginPath(); n.forEach((v, q) => g.lineTo(X(-0.95 + q / 10), Y(v))); g.stroke();
    g.fillStyle = '#8f95b8'; g.font = '10px sans-serif'; g.textBaseline = 'bottom';
    for (const [x, al] of [[-1, 'left'], [0, 'center'], [1, 'right']]) { g.textAlign = al; g.fillText(String(x), X(x), H - 1); }
  }

  // ---------- プリセット ----------
  function presetState(pr) { return Object.assign(base(), { u: pr.u, h: pr.h, g: pr.g, k: pr.k, tau: tauOf(pr.tau) }); }
  const same = (a, b) => Object.keys(a).every((k) => a[k] === b[k]);
  function loadPreset(pr) { st = presetState(pr); show = pr.show || 0; running = true; apply(true); updatePlay(); }
  function buildPresets() {
    $('presets').innerHTML = '';
    for (const pr of PRESETS) {
      const b = document.createElement('button'); b.textContent = pr.label;
      b.addEventListener('click', () => loadPreset(pr));
      $('presets').appendChild(b);
    }
  }
  function markPreset() { PRESETS.forEach((pr, q) => $('presets').children[q].classList.toggle('on', same(presetState(pr), st))); }

  // ---------- layout and view (拡大・移動) ----------
  const cv = $('view'), ctx = cv.getContext('2d');
  let view = { x: 0, y: 0, s: 10 }, zoom = 1, cxw = 0, cyw = 0;
  function area(shown = panelShown) {
    const narrow = innerWidth <= 760;
    const w = innerWidth - (shown && !narrow ? 344 : 0), h = narrow && shown ? Math.round(innerHeight * 0.55) : innerHeight;
    return { w: Math.max(100, w), h: Math.max(100, h) };
  }
  function layout() {
    cv.width = innerWidth; cv.height = innerHeight;
    if (!S) return;
    const a = area(), s = Math.min(a.w / S.W, a.h / S.H) * zoom, hw = a.w / 2 / s, hh = a.h / 2 / s;
    cxw = S.W * s <= a.w ? S.W / 2 : Math.max(hw, Math.min(S.W - hw, cxw));
    cyw = S.H * s <= a.h ? S.H / 2 : Math.max(hh, Math.min(S.H - hh, cyw));
    view = { s, x: a.w / 2 - cxw * s, y: a.h / 2 - cyw * s };
  }
  function zoomAt(px, py, f) {
    const wx = (px - view.x) / view.s, wy = (py - view.y) / view.s;
    zoom = Math.max(1, Math.min(12, zoom * f));
    const a = area(), s = Math.min(a.w / S.W, a.h / S.H) * zoom;
    cxw = wx - (px - a.w / 2) / s; cyw = wy - (py - a.h / 2) / s;
    layout();
  }
  const simP = () => ({ mu: Q.mu.v(st.mu), T: Q.T.v(st.T) });
  // 粒子を初期位置に置く（seed が同じなら同じ位置）
  function start() {
    const a = area(innerWidth <= 760 || panelShown), asp = a.w / a.h, A = N / DENSITY, W = Math.max(10, Math.sqrt(A * asp)), H = Math.max(8, A / W);
    S = VL.create({ N, W, H, rule, seed, p: simP() });
    pick = -1; $('pick').hidden = true; zoom = 1; layout(); hud(); drawDist();
  }

  // ---------- drawing ----------
  const GC = [[60, 120, 255], [236, 236, 244], [255, 70, 70]];   // −1 青、0 白、1 赤
  function color(v) { const x = (Math.max(-1, Math.min(1, v)) + 1) / 2, h = x < 0.5 ? 0 : 1, f = x < 0.5 ? x * 2 : x * 2 - 1, a = GC[h], b = GC[h + 1]; return `rgb(${a.map((c, i) => Math.round(c + (b[i] - c) * f)).join(',')})`; }
  const PL = 41, pal = Array.from({ length: PL }, (_, q) => color(-1 + 2 * q / (PL - 1)));   // 色は 41 段階にまとめて描く
  function draw() {
    const { s, x: ox, y: oy } = view, a = area(), { x, y, N: n } = S, A = shown();
    ctx.fillStyle = '#05060f'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, a.w, a.h); ctx.clip();
    ctx.fillStyle = '#090a18'; ctx.fillRect(ox, oy, S.W * s, S.H * s);
    const x0 = -ox / s - 1, x1 = (a.w - ox) / s + 1, y0 = -oy / s - 1, y1 = (a.h - oy) / s + 1, rc = Math.max(1.5, 0.15 * s);
    const by = Array.from({ length: PL }, () => []);
    for (let i = 0; i < n; i++) if (x[i] > x0 && x[i] < x1 && y[i] > y0 && y[i] < y1) by[Math.round((Math.max(-1, Math.min(1, A[i])) + 1) * (PL - 1) / 2)].push(i);
    for (let q = 0; q < PL; q++) {
      if (!by[q].length) continue;
      ctx.fillStyle = pal[q]; ctx.beginPath();
      for (const i of by[q]) { const px = ox + x[i] * s, py = oy + y[i] * s; ctx.moveTo(px + rc, py); ctx.arc(px, py, rc, 0, 2 * Math.PI); }
      ctx.fill();
    }
    if (pick >= 0) { ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(ox + x[pick] * s, oy + y[pick] * s, Math.max(4, 0.3 * s), 0, 2 * Math.PI); ctx.stroke(); }
    ctx.restore();
  }
  function hud() { $('hud').innerHTML = `${running ? '<span class="state">進行中</span>' : '一時停止'}　時間 <b>${S.time.toFixed(0)}</b> 秒`; }
  function showPick() {
    $('pick').hidden = pick < 0;
    if (pick < 0) return;
    const one = (name, z) => `${name} = <span class="chip" style="background:${color(z)}"></span><b>${z.toFixed(2)}</b>`;
    $('pick').innerHTML = one('x', S.qx[pick]) + '　' + one('y', S.qy[pick]);
  }

  // ---------- controls ----------
  const sliders = [];
  function slider(d, slot, get, set) {
    const el = document.createElement('label'); el.className = 'param';
    const span = document.createElement('span'); span.textContent = d.label;
    const out = document.createElement('output'), inp = document.createElement('input'); inp.type = 'range'; inp.min = d.min; inp.max = d.max; inp.step = 1;
    const sync = () => { inp.value = get(); out.textContent = d.fmt(get()); };
    inp.addEventListener('input', () => { set(+inp.value); out.textContent = d.fmt(get()); });
    inp.addEventListener('change', () => d.done && d.done());
    el.append(span, out, inp); $(slot).appendChild(el);
    sliders.push({ sync });
  }
  function updatePlay() { $('play').textContent = running ? '一時停止' : '再開'; hud(); }
  function setPanel(v) { panelShown = v; $('panel').hidden = !v; document.body.classList.toggle('nopanel', !v); $('show').hidden = v; layout(); drawDist(); }
  function again() { seed = newSeed(); start(); }
  const setRule = (k) => (v) => { st[k] = v; rule = ruleOf(); S.rule = rule; markPreset(); };
  const secs = (i) => { const v = Q.tau.v(i); return v === Infinity ? '∞' : `${v < 10 ? v.toFixed(1) : Math.round(v)} 秒`; };

  function buildUI() {
    for (const [m, name] of ['x', 'y'].entries()) {
      const b = document.createElement('button'); b.textContent = name;
      b.addEventListener('click', () => { show = m; markShow(); drawDist(); });
      $('comps').appendChild(b);
    }
    slider({ label: '記憶の時間 τ', min: 0, max: Q.tau.n, fmt: secs }, 'p-tau', () => st.tau, setRule('tau'));
    slider({ label: '強さ', min: 0, max: Q.k.n, fmt: (i) => Q.k.v(i).toFixed(2) }, 'p-k', () => st.k, setRule('k'));
    slider({ label: 'r_max', min: 0, max: Q.rq.n, fmt: (i) => Q.rq.v(i).toFixed(1) }, 'p-rm', () => st.rq, setRule('rq'));
    const setP = (k) => (v) => { st[k] = v; Object.assign(S.p, simP()); markPreset(); };
    slider({ label: '摩擦', min: 0, max: Q.mu.n, fmt: (i) => Q.mu.v(i).toFixed(1) }, 'p-mu', () => st.mu, setP('mu'));
    slider({ label: '温度', min: 0, max: Q.T.n, fmt: (i) => Q.T.v(i).toFixed(3) }, 'p-T', () => st.T, setP('T'));
    slider({ label: '粒子の数', min: 5, max: 60, fmt: (v) => `${v * 100} 個`, done: start }, 'p-N', () => N / 100, (v) => { N = v * 100; });
    slider({ label: '再生速度', min: 1, max: 8, fmt: (v) => `${v} 倍` }, 'p-speed', () => speed, (v) => { speed = v; });
    for (const k of INPUTS) $('f-' + k).addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => typed(k), 300); });
    $('play').addEventListener('click', () => { running = !running; updatePlay(); });
    $('restart').addEventListener('click', again);
    $('hide').addEventListener('click', () => setPanel(false));
    $('show').addEventListener('click', () => setPanel(true));
    for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => {
      for (const o of document.querySelectorAll('.tabs button')) o.classList.toggle('on', o === b);
      $('tab-set').hidden = b.dataset.tab !== 'set'; $('tab-words').hidden = b.dataset.tab !== 'words';
      drawDist();
    });
    addEventListener('resize', () => { layout(); drawDist(); });
    addEventListener('keydown', (e) => {
      if (e.target.matches('textarea, input:not([type=range])')) return;
      if (e.code === 'Space') { e.preventDefault(); running = !running; updatePlay(); }
      else if (e.key === 'r' || e.key === 'R') again();
      else if (e.key === 'h' || e.key === 'H') setPanel(!panelShown);
    });

    // pointer: 左ドラッグでかき混ぜる、クリックで調べる、右ドラッグで移動、ホイールで拡大・縮小
    let drag = null;
    const world = (e) => [(e.clientX - view.x) / view.s, (e.clientY - view.y) / view.s];
    cv.addEventListener('contextmenu', (e) => e.preventDefault());
    cv.addEventListener('wheel', (e) => { e.preventDefault(); zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
    cv.addEventListener('pointerdown', (e) => {
      cv.setPointerCapture(e.pointerId);
      const [wx, wy] = world(e);
      drag = { pan: e.button === 1 || e.button === 2, x: wx, y: wy, t: performance.now(), sx: e.clientX, sy: e.clientY, px: e.clientX, py: e.clientY, moved: false };
    });
    cv.addEventListener('pointermove', (e) => {
      if (!drag) return;
      if (Math.abs(e.clientX - drag.sx) + Math.abs(e.clientY - drag.sy) > 5) drag.moved = true;
      if (drag.pan) { cxw -= (e.clientX - drag.px) / view.s; cyw -= (e.clientY - drag.py) / view.s; drag.px = e.clientX; drag.py = e.clientY; layout(); return; }
      const [wx, wy] = world(e), t = performance.now(), dt = Math.max(1, t - drag.t) / 1000;
      if (drag.moved) S.push = { x: wx, y: wy, vx: (wx - drag.x) / dt, vy: (wy - drag.y) / dt, r: 3 };
      drag.x = wx; drag.y = wy; drag.t = t;
    });
    cv.addEventListener('pointerup', (e) => {
      S.push = null;
      if (drag && !drag.pan && !drag.moved) {
        const [wx, wy] = world(e); let best = -1, bd = 0.8 * 0.8;
        for (let i = 0; i < S.N; i++) { const d = (S.x[i] - wx) ** 2 + (S.y[i] - wy) ** 2; if (d < bd) { bd = d; best = i; } }
        pick = best; showPick();
      }
      drag = null;
    });
  }

  // 1 フレームの計算は 12 ms まで（重い場面でも画面と操作が止まらない）
  let frame = 0;
  function loop() {
    if (running) {
      const t0 = performance.now();
      for (let k = 0; k < speed; k++) { VL.step(S); if (performance.now() - t0 > 12) break; }
    }
    draw();
    if (++frame % 10 === 0) { hud(); drawDist(); if (pick >= 0) showPick(); }
    requestAnimationFrame(loop);
  }

  buildUI();
  buildPresets();
  setPanel(innerWidth > 760);
  loadPreset(PRESETS[0]);
  if (new URLSearchParams(location.search).has('debug')) window.__vl = { get st() { return st; }, get S() { return S; }, get rule() { return rule; }, loadPreset, apply };
  requestAnimationFrame(loop);
})();
