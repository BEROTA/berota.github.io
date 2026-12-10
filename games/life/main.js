// Particle Life 人工生命シミュレーターの画面: 描画、拡大と移動、設定パネル、法則の表、ID、かたまりの調査
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  // 反応のあるモードは種類 0 が材料（灰色）
  const COLF = ['#ff5a5a', '#5ac8ff', '#ffd23f', '#6ee06e', '#c77dff', '#ff9a3c', '#3fffd2', '#ff7ac8', '#b8f55a', '#6f7dff', '#c08a5a', '#e8e8f0'];
  const COLM = ['#8a8f9e', ...COLF.slice(0, 11)];
  const HUE = [355, 205, 120, 48];   // 系ごとの色相: 赤、青、緑、黄
  const DENSITY = 1.5;   // 面積 1（相互作用の半径の 2 乗）あたりの粒子数

  const MODES = [
    { label: 'シンプル', energy: false, chem: false, meta: false },
    { label: 'エネルギー', energy: true, chem: false, meta: false },
    { label: '化学反応', energy: false, chem: true, meta: false },
    { label: 'エネルギーと反応', energy: true, chem: true, meta: false },
    { label: '代謝', energy: false, chem: false, meta: true },
    { label: 'グラデーション', energy: false, chem: false, meta: false, grad: true },
    { label: 'スコア', energy: false, chem: false, meta: false, score: true },
  ];
  // スコアの強さと r_max の段階（力の式 f は x = 自分、s = 相手。正 = 斥力）
  const KS = { n: 40, v: (i) => i * 0.05, def: 10 };
  const RM = { n: 35, v: (i) => (5 + i) / 10, def: 5 }, rqOf = (v) => Math.round(v * 10) - 5;   // r_max 0.5〜4、既定 1
  const NM3 = 5;   // 版 2・3 の ID でのモードの数（グラデーションより前のモード）
  const PN = 'ABCDEFGHIJ', NPMAX = PN.length;   // ピークの名前と数の上限
  // グラデーションの色: 0 青、0.5 白、1 赤
  const GC = [[60, 120, 255], [236, 236, 244], [255, 70, 70]];
  function gradColor(x) { const h = x < 0.5 ? 0 : 1, f = x < 0.5 ? x * 2 : x * 2 - 1, a = GC[h], b = GC[h + 1]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * f)).join(',')})`; }
  // グラデーションのプリセット: pk = [[位置 0〜100, 幅]]、P = ピークどうしの引力・斥力（行 → 列）
  const gradSet = (pk, P) => (R) => { R.peaks = pk.map(([m, s]) => ({ m, s: Life.sigIndex(s) })); R.P = P.map((r) => r.slice()); };
  // 代謝のプリセット: 乱数で作った代謝の決まりを消してから、決まりを置く。種類 0 赤、1 青、2 黄、3 緑
  // o = { eat: [[行, 列]], react: [[行, 列, マス]], spawn: [[種類, 生む種類, 間隔]], life: [[種類, 寿命]], A: [[行, 列, 値]] }
  const metaSet = (o) => (R) => {
    for (let a = 0; a < R.K; a++) { R.spawn[a] = -1; R.every[a] = 5; R.life[a] = 0; for (let b = 0; b < R.K; b++) { R.eat[a][b] = false; R.react[a][b] = -1; } }
    for (const [a, b] of o.eat || []) R.eat[a][b] = true;
    for (const [a, c, s] of o.react || []) R.react[a][c] = s;
    for (const [a, s, e] of o.spawn || []) { R.spawn[a] = s; R.every[a] = e; }
    for (const [a, l] of o.life || []) R.life[a] = l;
    for (const [a, b, v] of o.A || []) R.A[a][b] = v;
  };
  const PRESETS = [
    [
      { label: '細胞', seed: 68, K: 5 },
      { label: '群れ', seed: 34, K: 5 },
      { label: '鎖', seed: 72, K: 5 },
      { label: 'かたまり', seed: 10, K: 5 },
      { label: '3 つの系', seed: 12, K: 9, G: 3, tpl: [0, 1, 3] },
    ],
    [
      { label: '細胞', seed: 35, K: 6 },
      { label: '群れ', seed: 63, K: 5 },
      { label: '鎖', seed: 90, K: 5 },
      { label: 'かたまり', seed: 5, K: 6 },
      { label: '3 つの系', seed: 12, K: 9, G: 3, tpl: [0, 1, 3] },
    ],
    [
      { label: '細胞', seed: 90, K: 5 },
      { label: '群れ', seed: 72, K: 5 },
      { label: '鎖', seed: 43, K: 6 },
      { label: 'かたまり', seed: 94, K: 5 },
      { label: '3 つの系', seed: 11, K: 10, G: 3, tpl: [0, 1, 3] },
    ],
    [
      { label: '細胞', seed: 50, K: 5 },
      { label: '群れ', seed: 48, K: 5 },
      { label: '細胞の集まり', seed: 65, K: 6 },
      { label: '網', seed: 17, K: 5 },
      { label: '鎖', seed: 14, K: 5 },
      { label: 'しま模様', seed: 72, K: 5 },
      { label: 'かたまり', seed: 57, K: 5 },
      { label: '3 つの系', seed: 11, K: 10, G: 3, tpl: [0, 1, 3] },
    ],
    [
      // 青が緑を生み、緑が黄を生む。緑は触れた黄を赤に変え、赤は黄を消す。赤は 5 秒食べないと消える
      { label: '食物連鎖', seed: 21, K: 4, set: metaSet({ eat: [[0, 2]], react: [[2, 3, 0]], spawn: [[1, 3, 20], [3, 2, 2]], life: [[0, 5], [3, 20], [2, 20]], A: [[0, 2, 1], [2, 0, -1], [3, 2, 0], [2, 3, -1]] }) },
      // 青が黄を生み、黄も増える。赤は黄を消して 6 秒生きのび、8 秒ごとに赤を生む（食べないと生めない）
      { label: '狩り', seed: 7, K: 3, set: metaSet({ eat: [[0, 2]], spawn: [[2, 2, 3], [0, 0, 8], [1, 2, 10]], life: [[0, 6], [2, 20]], A: [[0, 2, 0.5], [2, 0, -1]] }) },
    ],
    [
      // A=0.2、B=0.6、C=1。C は A に近づき、B から離れる
      { label: '3 つのピーク', seed: 1, K: 3, set: gradSet([[20, 0.15], [60, 0.15], [100, 0.15]], [[0.5, -0.3, 0], [0.2, 0.6, -0.4], [1, -1, 0.3]]) },
      // 同じピークどうしで集まり、ほかのピークから少し離れる。幅が広く、塊の中で色が並ぶ
      { label: '集まる', seed: 1, K: 3, set: gradSet([[17, 0.2], [50, 0.2], [83, 0.2]], [[1, -0.3, -0.3], [-0.3, 1, -0.3], [-0.3, -0.3, 1]]) },
      // A は B を、B は C を、C は A を追い、追われる側は逃げる
      { label: '追いかけ', seed: 1, K: 3, set: gradSet([[17, 0.12], [50, 0.12], [83, 0.12]], [[0.6, 1, -0.5], [-0.5, 0.6, 1], [1, -0.5, 0.6]]) },
      { label: 'ランダム', seed: 3, K: 4 },
    ],
    [
      // 相手のスコアだけで決まる。白い粒子が芯になって逃げ、青と赤が追う
      { label: 'クラゲ', f: { f: 'cos(2pi s)', dec: '1/r' } },
      // 大きい塊が小さい塊を食べる。r = 1 より遠いと引力と斥力が逆になる
      { label: '魚', f: { f: 'cos(2pi s)+0.5cos(2pi x)', dec: '1-r' }, rm: 3 },
      // 自分よりスコアが 1/8 ずれた相手との間で力が一番強い。追う向きが決まり、尾を引く
      { label: '彗星', f: { f: 'cos(2pi(x-s-0.125))', dec: 'cos(2r)' }, rm: 1.5, k: 20 },
      // 青と白の三日月が、赤い群れの間を進む
      { label: '蛇', f: { f: 'sin(2pi(x-2s))', dec: 'sin(2r)' }, rm: 1.5 },
      // 間隔を保った小さな塊が、まとまって動く
      { label: '群れ', f: { f: '(x-0.5)-4(s-0.5)^2', dec: 'sin(4r)' }, rm: 2, k: 20 },
      { label: '三角', f: { f: 'cos(4pi s)+0.5cos(2pi x)', dec: 'cos(2r)' }, rm: 1.5, k: 6 },
      { label: '細胞', f: { f: 'cos(2pi x s)', dec: 'sin(pi r)' }, rm: 2, k: 5 },
      // スコアが正反対の粒子が隣に並び、2 本の列になる
      { label: '鎖', f: { f: 'cos(2pi(x-s))', dec: 'cos(2r)' }, rm: 1.5, k: 20 },
    ],
  ];
  const LIGHT_MODES = [['uniform', '一様'], ['random', 'ランダム'], ['spots', '移動'], ['daynight', '昼と夜']];
  const LM = LIGHT_MODES.map((m) => m[0]);
  const TIMERS = [0, 10, 20, 30, 60, 120, 300];          // 法則が変わる間隔（秒）
  const LIGHTV = [0, 0.2, 0.5, 1];                        // 光の吸収の段階
  const AVALS = [-1, -0.5, 0, 0.5, 1];                    // 引力・斥力の段階
  // スライダーは段階の番号で持つ（ID に入れるため）
  const Q = {
    mu: { n: 100, v: (i) => 1.5 * Math.pow(2, i / 25), def: 50 },   // 1.5〜24、6 が 50
    T: { n: 50, v: (i) => i * 0.001, def: 6 },
    light: { n: 50, v: (i) => i * 0.05, def: 20 },
  };

  // ---------- state ----------
  let mode = 0, K = 5, G = 1, tpl = null, seed = 1, N = 3000, speed = 3, running = true, timerIdx = 0, nextChange = Infinity;
  const qi = { mu: Q.mu.def, T: Q.T.def, light: Q.light.def };
  let sf = Object.assign({}, PRESETS[MODES.findIndex((m) => m.score)][0].f), kq = KS.def, rq = RM.def, rmin = 0.3;   // スコアの式、強さと r_max の段階、r_min
  let lightMode = 'spots', rules = null, S = null, pick = -1, clus = null, panelShown = true;
  const stats = { t: 0, light: 0, heat: 0, inRate: 0, outRate: 0, nb: 0, nc: 0, swim: 0 };
  const M = () => MODES[mode];
  let pal = COLF;
  const col = (q) => pal[q];
  // 色: 系が 2 つ以上なら系ごとの色相、系の中で明るさを変える。材料は灰色
  function setPalette() {
    const R = rules;
    if (R.grad || R.score) { pal = Array.from({ length: R.K }, (_, q) => gradColor(q / (R.K - 1))); return; }
    if (R.G < 2) { pal = M().chem ? COLM : COLF; return; }
    const n = new Array(R.G).fill(0), j = R.grp.map((g) => (g < 0 ? 0 : n[g]++));
    pal = R.grp.map((g, a) => (g < 0 ? COLM[0] : `hsl(${HUE[g] + (j[a] - (n[g] - 1) / 2) * 6}, 90%, ${n[g] > 1 ? 80 - 42 * j[a] / (n[g] - 1) : 60}%)`));
  }
  const simP = () => ({ mu: Q.mu.v(qi.mu), T: Q.T.v(qi.T), light: Q.light.v(qi.light), lightMode, energy: M().energy, chem: M().chem, meta: M().meta });

  // ---------- layout and view (拡大・移動) ----------
  const cv = $('view'), ctx = cv.getContext('2d');
  const lcan = document.createElement('canvas'), lctx = lcan.getContext('2d');
  let view = { x: 0, y: 0, s: 10 }, zoom = 1, cxw = 0, cyw = 0, limg = null;
  function area(shown = panelShown) {
    const narrow = innerWidth <= 760;
    const w = innerWidth - (shown && !narrow ? 344 : 0), h = narrow && shown ? Math.round(innerHeight * 0.55) : innerHeight;
    return { w: Math.max(100, w), h: Math.max(100, h) };
  }
  function layout() {
    cv.width = innerWidth; cv.height = innerHeight;
    if (!S) return;
    const a = area(), s = Math.min(a.w / S.W, a.h / S.H) * zoom;
    const hw = a.w / 2 / s, hh = a.h / 2 / s;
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
  function restart() {
    const a = area(innerWidth <= 760 || panelShown), asp = a.w / a.h, A = N / DENSITY;
    const W = Math.max(10, Math.sqrt(A * asp)), H = Math.max(8, A / W);
    S = Life.create({ N, cap: M().meta ? 2 * N : N, W, H, rules, seed: (Math.random() * 1e9) | 0, p: simP() });   // 代謝: 上限は最初の 2 倍
    pick = -1; $('pick').hidden = true;
    stats.t = 0; stats.light = 0; stats.heat = 0; stats.inRate = stats.outRate = 0;
    nextChange = TIMERS[timerIdx] || Infinity;
    lcan.width = S.GW; lcan.height = S.GH; limg = null;
    zoom = 1; layout(); analyse(); hud();
  }

  // ---------- drawing: 粒子は円。「かたまり」表示では結合した粒子を種類ごとに円を重ねて塗り（重なりは 1 回だけ塗る）、
  // 低い解像度で描いて引き伸ばすことで、かたまりは境界のぼけた 1 つの薄い円に見える ----------
  const bcan = document.createElement('canvas'), bctx = bcan.getContext('2d');
  const bucket = { idx: null, key: null };
  function draw() {
    const { s, x: ox, y: oy } = view, a = area();
    ctx.globalAlpha = 1; ctx.fillStyle = '#05060f'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, a.w, a.h); ctx.clip();
    ctx.fillStyle = '#090a18'; ctx.fillRect(ox, oy, S.W * s, S.H * s);
    if (M().energy && $('show-light').checked) {
      if (!limg) limg = lctx.createImageData(S.GW, S.GH);
      const d = limg.data, L = S.lightGrid;
      for (let k = 0; k < L.length; k++) { const v = Math.min(1, L[k] / 1.2); d[k * 4] = 255; d[k * 4 + 1] = 210; d[k * 4 + 2] = 90; d[k * 4 + 3] = 60 * v; }
      lctx.putImageData(limg, 0, 0);
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(lcan, ox, oy, S.W * s, S.H * s);
    }
    const { x, y, t, u, deg, bonds, N: n, W, H } = S, EN = M().energy, CH = M().chem, K2 = rules.K;
    const x0 = -ox / s - 1, x1 = (a.w - ox) / s + 1, y0 = -oy / s - 1, y1 = (a.h - oy) / s + 1;
    // 種類 × 明るさ（内部エネルギー 3 段階）× 結合の有無 で粒子を分ける
    const LV = EN ? 3 : 1, LA = EN ? [0.4, 0.7, 1] : [1], NB = K2 * LV * 2;
    if (!bucket.idx || bucket.idx.length < n) { bucket.idx = new Int32Array(n); bucket.key = new Int32Array(n); }
    const cnt = new Int32Array(NB + 1), key = bucket.key;
    for (let i = 0; i < n; i++) {
      if (x[i] < x0 || x[i] > x1 || y[i] < y0 || y[i] > y1) { key[i] = -1; continue; }
      const l = EN ? Math.min(2, (u[i] / 0.7) | 0) : 0, k = ((t[i] * LV + l) << 1) | (deg[i] ? 1 : 0);
      key[i] = k; cnt[k + 1]++;
    }
    for (let k = 0; k < NB; k++) cnt[k + 1] += cnt[k];
    const pos = cnt.slice(0, NB), idx = bucket.idx;
    for (let i = 0; i < n; i++) if (key[i] >= 0) idx[pos[key[i]]++] = i;
    const alphaOf = (q, l) => LA[l] * (CH && q === 0 ? 0.55 : 1), blob = $('show-clus').checked;
    // 結合した粒子: 低解像度の層に半径 0.5 の円
    const kx = Math.max(2, 0.22 * s), bw = Math.ceil(a.w / kx) + 1, bh = Math.ceil(a.h / kx) + 1, br = 0.5 * s / kx;
    if (bcan.width !== bw || bcan.height !== bh) { bcan.width = bw; bcan.height = bh; } else bctx.clearRect(0, 0, bw, bh);
    if (blob) for (let q = 0; q < K2; q++) for (let l = 0; l < LV; l++) {
      const k = ((q * LV + l) << 1) | 1; if (cnt[k] === cnt[k + 1]) continue;
      bctx.globalAlpha = 0.5 * alphaOf(q, l); bctx.fillStyle = col(q); bctx.beginPath();
      for (let p = cnt[k]; p < cnt[k + 1]; p++) { const i = idx[p], px = (ox + x[i] * s) / kx, py = (oy + y[i] * s) / kx; bctx.moveTo(px + br, py); bctx.arc(px, py, br, 0, 2 * Math.PI); }
      bctx.fill();
    }
    if (blob) { ctx.imageSmoothingEnabled = true; ctx.drawImage(bcan, 0, 0, bw * kx, bh * kx); }
    if ($('show-bonds').checked) {
      ctx.strokeStyle = 'rgba(190,195,230,0.35)'; ctx.lineWidth = Math.max(1, s * 0.06); ctx.beginPath();
      for (let i = 0; i < n; i++) for (let q = 0; q < Life.MB; q++) {
        const j = bonds[i * Life.MB + q]; if (j <= i) continue;
        if (Math.abs(x[j] - x[i]) > W / 2 || Math.abs(y[j] - y[i]) > H / 2) continue;
        ctx.moveTo(ox + x[i] * s, oy + y[i] * s); ctx.lineTo(ox + x[j] * s, oy + y[j] * s);
      }
      ctx.stroke();
    }
    // 小さな円: 全粒子（「かたまり」表示では結合していない粒子だけ）
    const rc = Math.max(1.5, 0.15 * s);
    for (let q = 0; q < K2; q++) for (let l = 0; l < LV; l++) for (let b = 0; b < (blob ? 1 : 2); b++) {
      const k = ((q * LV + l) << 1) | b; if (cnt[k] === cnt[k + 1]) continue;
      ctx.globalAlpha = alphaOf(q, l); ctx.fillStyle = col(q); ctx.beginPath();
      for (let p = cnt[k]; p < cnt[k + 1]; p++) { const i = idx[p], px = ox + x[i] * s, py = oy + y[i] * s; ctx.moveTo(px + rc, py); ctx.arc(px, py, rc, 0, 2 * Math.PI); }
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (pick >= 0 && clus) {
      const r = clus.root[pick], rr = Math.max(2.5, 0.22 * s); ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.lineWidth = 1; ctx.beginPath();
      for (let i = 0; i < n; i++) if (clus.root[i] === r) { ctx.moveTo(ox + x[i] * s + rr, oy + y[i] * s); ctx.arc(ox + x[i] * s, oy + y[i] * s, rr, 0, 2 * Math.PI); }
      ctx.stroke();
    }
    ctx.restore();
  }

  // ---------- analysis: clusters, energy flow ----------
  function analyse() {
    clus = Life.clusters(S);
    const { N: n, vx, vy, deg } = S, cvx = new Float64Array(n), cvy = new Float64Array(n);
    for (let i = 0; i < n; i++) { cvx[clus.root[i]] += vx[i]; cvy[clus.root[i]] += vy[i]; }
    let nb = 0, nc = 0, swim = 0;
    for (let i = 0; i < n; i++) {
      nb += deg[i];
      if (clus.root[i] === i && clus.size[i] >= 4) { nc++; if (clus.size[i] >= 5 && Math.hypot(cvx[i], cvy[i]) / clus.size[i] > 0.2) swim++; }
    }
    stats.nb = nb / 2; stats.nc = nc; stats.swim = swim;
    const dt = S.time - stats.t;
    if (dt > 0.5) {
      const a = Math.min(1, dt / 3);
      stats.inRate += a * ((S.flow.light - stats.light) / dt - stats.inRate);
      stats.outRate += a * ((S.flow.heat - stats.heat) / dt - stats.outRate);
      stats.t = S.time; stats.light = S.flow.light; stats.heat = S.flow.heat;
    }
    if (pick >= 0) showPick();
  }
  function hud() {
    const st = running ? '<span class="state">進行中</span>' : '一時停止';
    const tm = TIMERS[timerIdx] ? `　次の法則まで <b>${Math.max(0, nextChange - S.time).toFixed(0)}</b> 秒` : '';
    let h = `${st}　時間 <b>${S.time.toFixed(0)}</b> 秒${tm}`;
    if (!rules.grad && !rules.score) h += `<br>結合 <b>${stats.nb}</b>　かたまり <b>${stats.nc}</b>　移動中 <b>${stats.swim}</b>`;
    if (M().energy) h += `<br>光の吸収 <b>${stats.inRate.toFixed(0)}</b>/秒　放熱 <b>${stats.outRate.toFixed(0)}</b>/秒　エネルギー <b>${Life.stored(S).toFixed(0)}</b>`;
    if (M().meta) {
      const c = new Array(rules.K).fill(0); for (let i = 0; i < S.N; i++) c[S.t[i]]++;
      h += `<br>粒子 <b>${S.N}</b>${S.N >= S.cap ? ' 上限' : ''}　` + c.map((v, q) => `${chip(q)}<b>${v}</b>`).join(' ');
    }
    $('hud').innerHTML = h;
  }
  const chip = (q) => `<span class="chip" style="background:${col(q)}"></span>`;
  function showPick() {
    if (pick >= S.N) { pick = -1; $('pick').hidden = true; return; }
    if (rules.score) { $('pick').hidden = false; $('pick').innerHTML = `${chip(S.t[pick])} スコア <b>${(S.t[pick] / 100).toFixed(2)}</b>`; return; }
    if (rules.grad) {   // 種類の値と、各ピークの要素の割合
      const q = S.t[pick], w = rules.w[q];
      $('pick').hidden = false;
      $('pick').innerHTML = `${chip(q)} 種類 <b>${(q / 100).toFixed(2)}</b><br>` + rules.peaks.map((p, k) => (w[k] >= 0.005 ? `${PN[k]} <b>${Math.round(w[k] * 100)}</b>%` : '')).filter(Boolean).join('　');
      return;
    }
    const r = clus.root[pick], cnt = new Array(rules.K).fill(0); let n = 0, e = 0, vx = 0, vy = 0;
    for (let i = 0; i < S.N; i++) if (clus.root[i] === r) { cnt[S.t[i]]++; n++; e += S.u[i]; vx += S.vx[i]; vy += S.vy[i]; }
    const en = M().energy;
    $('pick').hidden = false;
    $('pick').innerHTML = n === 1
      ? `${chip(S.t[pick])} 結合なし` + (en ? `　内部エネルギー <b>${S.u[pick].toFixed(2)}</b>` : '')
      : `かたまり <b>${n}</b> 粒子<br>` + cnt.map((c, q) => (c ? `${chip(q)} ${c}` : '')).filter(Boolean).join('　') +
        '<br>' + (en ? `内部エネルギー 平均 <b>${(e / n).toFixed(2)}</b>　` : '') + `速さ <b>${(Math.hypot(vx, vy) / n).toFixed(2)}</b>`;
  }

  // ---------- rules panel: 表はクリックで変更、右クリックで逆回り ----------
  function grid(el, k, cell, click, head = chip) {
    el.innerHTML = ''; el.style.gridTemplateColumns = `repeat(${k + 1}, 1fr)`;
    el.appendChild(document.createElement('div'));
    for (let b = 0; b < k; b++) { const h = document.createElement('div'); h.className = 'h'; h.innerHTML = head(b); el.appendChild(h); }
    for (let a = 0; a < k; a++) {
      const h = document.createElement('div'); h.className = 'h'; h.innerHTML = head(a); el.appendChild(h);
      for (let b = 0; b < k; b++) {
        const c = document.createElement('div'), d = cell(a, b);
        c.className = 'm' + (d.off ? ' off' : ''); c.style.background = d.bg || ''; c.innerHTML = d.html || ''; if (d.title) c.title = d.title;
        if (!d.off) {
          c.addEventListener('click', () => { click(a, b, 1); edited(); });
          c.addEventListener('contextmenu', (e) => { e.preventDefault(); click(a, b, -1); edited(); });
        }
        el.appendChild(c);
      }
    }
  }
  const cyc = (list, v, d) => { let q = list.indexOf(v); if (q < 0) { q = list.findIndex((x) => x >= v); if (q < 0) q = list.length - 1; else if (d < 0) q++; } return list[(q + d + list.length * 2) % list.length]; };
  function matrixColor(v) { return v > 0 ? `rgba(95,211,141,${0.15 + 0.85 * v})` : v < 0 ? `rgba(255,90,90,${0.15 + 0.85 * -v})` : '#14162c'; }
  function buildRulesUI() {
    const R = rules, k = R.K, mat = R.mat;
    if (R.score) { drawScore(); return; }
    if (R.grad) {   // 表はピークどうし。種類（101 段階）ごとの表は作らない
      grid($('matrix'), R.peaks.length, (a, b) => ({ bg: matrixColor(R.P[a][b]), title: String(R.P[a][b]) }), (a, b, d) => { R.P[a][b] = cyc(AVALS, R.P[a][b], d); },
        (q) => `<span class="pk" style="color:${col(R.peaks[q].m)}">${PN[q]}</span>`);
      drawPeaks();
      return;
    }
    grid($('matrix'), k, (a, b) => ({ bg: matrixColor(R.A[a][b]), title: String(R.A[a][b]) }), (a, b, d) => { R.A[a][b] = cyc(AVALS, R.A[a][b], d); });
    grid($('gbond'), k, (a, b) => ({ off: mat && (a === 0 || b === 0), html: R.bond[a][b] ? '<span class="dot"></span>' : '' }),
      (a, b) => { R.bond[a][b] = R.bond[b][a] = !R.bond[a][b]; });
    grid($('greact'), k, (a, b) => ({ html: R.react[a][b] >= 0 ? chip(R.react[a][b]) : '' }), (a, b, d) => {
      const opts = [-1]; for (let s = 0; s < k; s++) if (s !== a) opts.push(s);
      R.react[a][b] = cyc(opts, R.react[a][b], d);
    });
    grid($('gdrain'), k, (a, b) => ({ off: a === b || (mat && (a === 0 || b === 0)), html: R.drain[a][b] ? '<span class="dot"></span>' : '' }),
      (a, b) => { R.drain[a][b] = !R.drain[a][b]; });
    grid($('geat'), k, (a, b) => ({ off: a === b, html: R.eat[a][b] ? '<span class="dot"></span>' : '' }), (a, b) => { R.eat[a][b] = !R.eat[a][b]; });
    // 種類ごとの性質
    const en = M().energy, both = en && M().chem, me = M().meta;
    let h = '<table class="props"><tr><th></th><th>結合数</th>' + (both ? '<th>化学エネルギー</th>' : '') + (en ? '<th>光の吸収率</th>' : '') +
      (me ? '<th>生む</th><th>間隔</th><th>寿命</th>' : '') + '</tr>';
    for (let q = 0; q < k; q++) {
      const m0 = mat && q === 0, sp = R.spawn[q];
      h += `<tr><td>${chip(q)}</td><td class="${m0 ? '' : 'v'}" data-f="maxdeg" data-q="${q}">${m0 ? '0' : R.maxdeg[q]}</td>` +
        (both ? `<td class="${m0 ? '' : 'v'}" data-f="eps" data-q="${q}">${R.eps[q]}</td>` : '') +
        (en ? `<td class="v" data-f="light" data-q="${q}">${R.light[q]}</td>` : '') +
        (me ? `<td class="v" data-f="spawn" data-q="${q}">${sp >= 0 ? chip(sp) : 'なし'}</td>` +
          `<td class="${sp >= 0 ? 'v' : ''}" data-f="every" data-q="${q}">${sp >= 0 ? R.every[q] + ' 秒' : ''}</td>` +
          `<td class="v" data-f="life" data-q="${q}">${R.life[q] ? R.life[q] + ' 秒' : 'なし'}</td>` : '') + '</tr>';
    }
    $('props').innerHTML = h + '</table>';
    for (const td of $('props').querySelectorAll('td.v')) {
      const f = td.dataset.f, q = +td.dataset.q;
      const bump = (d) => {
        if (f === 'maxdeg') R.maxdeg[q] = cyc([1, 2, 3], R.maxdeg[q], d);
        else if (f === 'eps') R.eps[q] = cyc([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1], R.eps[q], d);
        else if (f === 'spawn') R.spawn[q] = cyc([-1, ...Array.from({ length: k }, (_, s) => s)], R.spawn[q], d);
        else if (f === 'every') R.every[q] = cyc(Life.EVERY, R.every[q], d);
        else if (f === 'life') R.life[q] = cyc(Life.LIFE, R.life[q], d);
        else R.light[q] = cyc(LIGHTV, R.light[q], d);
        edited();
      };
      td.addEventListener('click', () => bump(1));
      td.addEventListener('contextmenu', (e) => { e.preventDefault(); bump(-1); });
    }
    // 反応の一覧
    const re = [];
    for (let a = 0; a < k; a++) for (let c = 0; c < k; c++) if (R.react[a][c] >= 0) re.push(`<span class="rx">${chip(a)}+${chip(c)}→${chip(R.react[a][c])}</span>`);
    $('react-list').innerHTML = re.length ? re.join('') : 'なし';
  }
  function edited() { if (rules.grad) Life.gradTable(rules); if (S) Life.sweep(S); buildRulesUI(); showID(); markPreset(); }
  // 法則を作り直す。keep = 粒子はそのまま（時間で法則が変わるとき）。グラデーションでは newK = ピークの数
  function applyRules(newSeed, newK, keep, set) {
    seed = newSeed;
    if (M().score) {
      rules = Life.makeScoreRules(sf, KS.v(kq), RM.v(rq), rmin); tpl = null;
    } else if (M().grad) {
      rules = Life.makeGradRules(seed, newK);
      if (set) set(rules);
      Life.gradTable(rules); tpl = null;
    } else {
      K = newK; G = Math.max(1, Math.min(G, Math.floor((K - (M().chem ? 1 : 0)) / 2)));
      rules = Life.makeRules(seed, K, M().chem, M().meta, G, tpl);
      if (set) set(rules);
      tpl = rules.G > 1 ? rules.tpl.slice() : null;
    }
    setPalette();
    kindSlider.sync(); sysSlider.sync(); buildSystems();
    if (keep && S) { S.rules = rules; Life.sweep(S); } else restart();
    buildRulesUI(); showID(); markPreset();
  }
  const nextSeed = (s) => 1 + ((s * 7919 + 104729) % 999999);
  // 系ごとの行: 種類の色と型のボタン（クリックで次の型、右クリックで前の型）
  function buildSystems() {
    const el = $('systems'); el.innerHTML = ''; $('sys-box').hidden = rules.G < 2;
    for (let g = 0; g < rules.G; g++) {
      const row = document.createElement('div'); row.className = 'sys';
      const cs = document.createElement('span'); cs.innerHTML = rules.grp.map((x, q) => (x === g ? chip(q) : '')).join('');
      const b = document.createElement('button'); b.textContent = Life.TPL[rules.tpl[g]];
      const turn = (d) => { tpl[g] = (tpl[g] + d + Life.TPL.length) % Life.TPL.length; applyRules(seed, K, true); };
      b.addEventListener('click', () => turn(1));
      b.addEventListener('contextmenu', (e) => { e.preventDefault(); turn(-1); });
      row.append(cs, b); el.appendChild(row);
    }
  }

  // ---------- グラデーション: ピークの編集。横軸 = 種類 0〜1、頂点の高さ = 幅（高いほど細い）----------
  // 空いた所を押すとピークを追加してそのままつかむ。ドラッグの左右で位置、上下で幅。右クリックで削除
  const pc = $('peaks'), pctx = pc.getContext('2d');
  let pdrag = null, phot = -1;
  function peakGeom() {
    const w = pc.clientWidth, h = pc.clientHeight, x0 = 10, x1 = w - 10, top = 16, base = h - 30, low = base - 8, NS = Life.SIG.length;
    return {
      w, h, x0, x1, top, base,
      X: (m) => x0 + (x1 - x0) * m / 100, Y: (s) => top + (low - top) * s / (NS - 1),
      at: (x, y) => ({ m: Math.max(0, Math.min(100, Math.round((x - x0) / (x1 - x0) * 100))), s: Math.max(0, Math.min(NS - 1, Math.round((y - top) / (low - top) * (NS - 1)))) }),
    };
  }
  function drawPeaks() {
    if (!rules || !rules.grad) return;
    const g = peakGeom(), dpr = devicePixelRatio || 1;
    if (g.w < 40) return;   // 設定が隠れているとき
    const cw = Math.round(g.w * dpr), ch = Math.round(g.h * dpr);
    if (pc.width !== cw || pc.height !== ch) { pc.width = cw; pc.height = ch; }
    const c = pctx; c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, g.w, g.h);
    // 色の帯と目盛り
    const by = g.base + 4;
    for (let q = 0; q <= 100; q++) { const a = Math.max(g.x0, g.X(q - 0.5)), b = Math.min(g.x1, g.X(q + 0.5)); c.fillStyle = pal[q]; c.fillRect(a, by, b - a + 0.6, 8); }
    c.fillStyle = '#8f95b8'; c.font = '11px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
    for (const v of [0, 0.5, 1]) c.fillText(String(v), Math.max(g.x0 + 4, Math.min(g.x1 - 4, g.X(v * 100))), g.h - 4);
    c.strokeStyle = '#2c3052'; c.lineWidth = 1; c.beginPath(); c.moveTo(g.x0, g.base + 0.5); c.lineTo(g.x1, g.base + 0.5); c.stroke();
    // ピーク: ガウス分布の形。頂点がつかむ所
    rules.peaks.forEach((p, k) => {
      const cx = g.X(p.m), ay = g.Y(p.s), hg = g.base - ay, sp = Life.SIG[p.s] * (g.x1 - g.x0), cl = col(p.m), on = k === phot || (pdrag && pdrag.k === k);
      c.beginPath(); c.moveTo(g.x0, g.base);
      for (let x = g.x0; x <= g.x1 + 0.5; x += 1.5) c.lineTo(x, g.base - hg * Math.exp(-((x - cx) ** 2) / (2 * sp * sp)));
      c.lineTo(g.x1, g.base); c.closePath();
      c.globalAlpha = 0.16; c.fillStyle = cl; c.fill();
      c.globalAlpha = 1; c.strokeStyle = cl; c.lineWidth = on ? 2 : 1.2; c.stroke();
      c.beginPath(); c.arc(cx, ay, on ? 6 : 5, 0, 2 * Math.PI); c.fillStyle = cl; c.fill();
      c.strokeStyle = on ? '#ffffff' : '#05060f'; c.lineWidth = 1.5; c.stroke();
      c.fillStyle = '#e8eaf6'; c.font = 'bold 11px sans-serif'; c.textBaseline = 'bottom'; c.fillText(PN[k], cx, ay - 7);
    });
  }
  const pxy = (e) => { const b = pc.getBoundingClientRect(); return [e.clientX - b.left, e.clientY - b.top]; };
  function hitPeak(x, y) {
    const g = peakGeom(); let best = -1, bd = 13 * 13;
    rules.peaks.forEach((p, k) => { const d = (g.X(p.m) - x) ** 2 + (g.Y(p.s) - y) ** 2; if (d < bd) { bd = d; best = k; } });
    return best;
  }
  // 足したピークの行と列は乱数（ID には P がそのまま入る）
  function addPeak(p) {
    const R = rules, n = R.peaks.length, rv = () => Math.round((Math.random() * 2 - 1) * 10) / 10;
    R.peaks.push(p);
    for (const row of R.P) row.push(rv());
    R.P.push(Array.from({ length: n + 1 }, rv));
    Life.gradTable(R);
    return n;
  }
  function removePeak(k) {
    const R = rules;
    R.peaks.splice(k, 1); R.P.splice(k, 1); for (const row of R.P) row.splice(k, 1);
    phot = -1; edited();
  }
  function bindPeaks() {
    pc.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      const k = hitPeak(...pxy(e));
      if (k >= 0 && rules.peaks.length > 1) removePeak(k);
    });
    pc.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      const [x, y] = pxy(e), g = peakGeom();
      let k = hitPeak(x, y);
      if (k < 0) { if (rules.peaks.length >= NPMAX) return; k = addPeak(g.at(x, y)); }
      const p = rules.peaks[k];
      pc.setPointerCapture(e.pointerId);
      pdrag = { k, dx: g.X(p.m) - x, dy: g.Y(p.s) - y };   // つかんだ点と頂点のずれを保つ（押しただけで動かない）
      drawPeaks();
    });
    pc.addEventListener('pointermove', (e) => {
      const [x, y] = pxy(e);
      if (!pdrag) {
        const k = hitPeak(x, y);
        pc.style.cursor = k >= 0 ? 'grab' : 'crosshair';
        if (k !== phot) { phot = k; drawPeaks(); }
        return;
      }
      const q = peakGeom().at(x + pdrag.dx, y + pdrag.dy), p = rules.peaks[pdrag.k];
      if (q.m === p.m && q.s === p.s) return;
      p.m = q.m; p.s = q.s; Life.gradTable(rules); drawPeaks();
    });
    const end = () => { if (!pdrag) return; pdrag = null; edited(); };
    pc.addEventListener('pointerup', end);
    pc.addEventListener('pointercancel', end);
    pc.addEventListener('pointerleave', () => { if (!pdrag && phot >= 0) { phot = -1; drawPeaks(); } });
  }

  // ---------- スコア: 式の入力、力の表（ヒートマップ）、減衰のグラフ ----------
  let fmsgTimer = 0;
  function formulaInputs() { for (const k of FK) $('f-' + k).value = sf[k]; $('f-rmin').value = rmin; for (const k of [...FK, 'rmin']) $('f-' + k).classList.remove('bad'); }
  // 入力のたびに式と r_min を読む。読めたら粒子はそのままで法則を作り直す。読めないものは赤枠と理由
  function formulaChanged() {
    const nf = { f: $('f-f').value, dec: $('f-dec').value }, rs = $('f-rmin').value.trim(), nr = rs === '' ? NaN : +rs;
    let err = '';
    for (const k of FK) {
      try { Life.compile(nf[k], k === 'dec' ? ['r'] : ['x', 's']); $('f-' + k).classList.remove('bad'); }
      catch (e) { $('f-' + k).classList.add('bad'); if (!err) err = `${k === 'dec' ? '減衰' : '力'}：${e.message}`; }
    }
    const ok = Number.isFinite(nr) && nr >= 0;
    $('f-rmin').classList.toggle('bad', !ok);
    if (!ok && !err) err = `r_min：0 以上の数を入れてください。${rs === '' ? '今は空です' : `今は ${rs}`}`;
    if (err) { scoreMsg(err, true); return; }
    sf = nf; rmin = nr; applyRules(seed, 0, true);
  }
  function scoreMsg(text, bad) { const m = $('f-msg'); m.textContent = text; m.classList.toggle('err', !!bad); }
  function drawScore() {
    const R = rules;
    if (!R || !R.score) return;
    scoreMsg(R.fmax === 0 ? '力の式がどの組でも 0 なので、力はありません' : R.bad ? `計算できない値（0 で割るなど）が ${R.bad} 個あり、0 にしました` : '', R.bad > 0 || R.fmax === 0);
    // 受ける力の表: 縦 = 受ける粒子のスコア（下が 0）、横 = 相手のスコア。緑 = 近づく、赤 = 離れる
    const fm = $('fmap'), K = R.K, s = R.k > 0 ? 1 / R.k : 0;
    if (fm.width !== K) { fm.width = K; fm.height = K; }
    const c = fm.getContext('2d'), img = c.createImageData(K, K), d = img.data;
    for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) {
      const v = R.A[i][j] * s, o = ((K - 1 - i) * K + j) * 4, w = Math.min(1, Math.abs(v));
      const col = v >= 0 ? [95, 211, 141] : [255, 90, 90];
      d[o] = 20 + (col[0] - 20) * w; d[o + 1] = 22 + (col[1] - 22) * w; d[o + 2] = 44 + (col[2] - 44) * w; d[o + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    // 減衰: 横 = r（0〜r_max）、縦 = そろえた値（-1〜1）。灰色 = 共通の反発だけが働く範囲（r < r_min）
    const fd = $('fdec'), dpr = devicePixelRatio || 1, W = fd.clientWidth, H = fd.clientHeight;
    if (W < 20) return;
    if (fd.width !== Math.round(W * dpr)) { fd.width = Math.round(W * dpr); fd.height = Math.round(H * dpr); }
    const g = fd.getContext('2d'), G = R.gtab, NG = G.length - 1, rm = R.rmax, sig = Math.min(R.rmin, rm), X = (r) => 4 + (W - 8) * r / rm, Y = (v) => H / 2 - (H / 2 - 6) * v;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    g.fillStyle = '#1b1d36'; g.fillRect(X(0), 0, X(sig) - X(0), H);
    g.strokeStyle = '#2c3052'; g.lineWidth = 1; g.beginPath(); g.moveTo(X(0), Y(0) + 0.5); g.lineTo(X(rm), Y(0) + 0.5); g.stroke();
    g.strokeStyle = '#ffd23f'; g.lineWidth = 1.5; g.beginPath();
    const q0 = Math.ceil(sig / rm * NG - 0.5);   // 中心が r >= r_min の最初の区間
    for (let q = q0; q < NG; q++) { const x = X((q + 0.5) / NG * rm), y = Y(G[q]); if (q === q0) g.moveTo(x, y); else g.lineTo(x, y); }
    g.stroke();
    g.fillStyle = '#8f95b8'; g.font = '10px sans-serif'; g.textBaseline = 'bottom';
    g.textAlign = 'left'; g.fillText('0', X(0) + 1, H - 1); g.textAlign = 'center'; if (X(sig) - X(0) > 14 && X(rm) - X(sig) > 20) g.fillText(String(sig), X(sig), H - 1);
    g.textAlign = 'right'; g.fillText(String(rm), X(rm), H - 1);
  }

  // ---------- ID: モード、種類の数、系と型、法則の番号、摩擦、温度、光、法則の変化、表の変更点を 1 つの整数にまとめる ----------
  const LOC = 144, EDIT_R = 21 * LOC * 11;   // 1 つの変更点の大きさ: 値 21 × 場所 144（12 × 12）× 項目 11
  function diffRules(B, R) {
    const k = R.K, out = [], e = (f, i, v) => out.push((f * LOC + i) * 21 + v);
    for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) {
      if (R.A[a][b] !== B.A[a][b]) e(0, a * k + b, Math.round(R.A[a][b] * 10) + 10);
      if (b >= a && R.bond[a][b] !== B.bond[a][b]) e(1, a * k + b, +R.bond[a][b]);
      if (R.react[a][b] !== B.react[a][b]) e(2, a * k + b, R.react[a][b] + 1);
      if (R.drain[a][b] !== B.drain[a][b]) e(3, a * k + b, +R.drain[a][b]);
      if (R.eat[a][b] !== B.eat[a][b]) e(7, a * k + b, +R.eat[a][b]);
    }
    for (let a = 0; a < k; a++) {
      if (R.maxdeg[a] !== B.maxdeg[a]) e(4, a, R.maxdeg[a]);
      if (R.eps[a] !== B.eps[a]) e(5, a, Math.round(R.eps[a] * 10));
      if (R.light[a] !== B.light[a]) e(6, a, LIGHTV.indexOf(R.light[a]));
      if (R.spawn[a] !== B.spawn[a]) e(8, a, R.spawn[a] + 1);
      if (R.every[a] !== B.every[a]) e(9, a, Life.EVERY.indexOf(R.every[a]));
      if (R.life[a] !== B.life[a]) e(10, a, Life.LIFE.indexOf(R.life[a]));
    }
    return out.slice(0, 255);
  }
  function applyEdit(R, code, L) {
    const k = R.K, v = code % 21, i = Math.floor(code / 21) % L, f = Math.floor(code / 21 / L), a = Math.floor(i / k), b = i % k;
    if (f <= 3 || f === 7) {
      if (a >= k) return false;
      if (f === 0) R.A[a][b] = (v - 10) / 10;
      else if (f === 1) R.bond[a][b] = R.bond[b][a] = !!v;
      else if (f === 2) { if (v > k) return false; R.react[a][b] = v - 1; }
      else if (f === 3) R.drain[a][b] = !!v;
      else R.eat[a][b] = !!v;
      return true;
    }
    if (i >= k) return false;
    if (f === 4) R.maxdeg[i] = Math.min(3, v);
    else if (f === 5) R.eps[i] = v / 10;
    else if (f === 6 && v <= 3) R.light[i] = LIGHTV[v];
    else if (f === 8 && v <= k) R.spawn[i] = v - 1;
    else if (f === 9 && v < Life.EVERY.length) R.every[i] = Life.EVERY[v];
    else if (f === 10 && v < Life.LIFE.length) R.life[i] = Life.LIFE[v];
    else return false;
    return true;
  }
  const fmtID = (X) => { X = X * 100n + X % 97n; return X.toString().replace(/\B(?=(\d{4})+$)/g, ' '); };
  const GTAG = 4242;   // 版 4 の ID の末尾の印
  // 版 4（グラデーション）: 摩擦、温度、法則の変化、ピーク（位置 101 段階 × 幅）、P（21 段階）、ピークの数。法則の番号は入れない
  function encodeGrad(st) {
    let X = 0n;
    const push = (v, r) => { X = X * BigInt(r) + BigInt(v); }, R = st.rules;
    push(4, 10); push(st.qi.mu, Q.mu.n + 1); push(st.qi.T, Q.T.n + 1); push(st.timerIdx, TIMERS.length);
    for (const p of R.peaks) { push(p.m, 101); push(p.s, Life.SIG.length); }
    for (const row of R.P) for (const v of row) push(Math.max(0, Math.min(20, Math.round(v * 10) + 10)), 21);
    push(R.peaks.length - 1, NPMAX); push(GTAG, 10000);
    return fmtID(X);
  }
  function decodeGrad(X) {
    const pop = (r) => { const v = Number(X % BigInt(r)); X /= BigInt(r); return v; };
    if (pop(10000) !== GTAG) return null;   // 版 3 の ID をグラデーションと読み違えない
    const n = pop(NPMAX) + 1, P = Array.from({ length: n }, () => new Array(n)), peaks = new Array(n);
    for (let a = n - 1; a >= 0; a--) for (let b = n - 1; b >= 0; b--) P[a][b] = (pop(21) - 10) / 10;
    for (let k = n - 1; k >= 0; k--) { const s = pop(Life.SIG.length); peaks[k] = { m: pop(101), s }; }
    const o = { qi: {}, G: 1, tpl: null, seed: 1, K: n, lightMode: 'spots', mode: MODES.findIndex((m) => m.grad) };
    o.timerIdx = pop(TIMERS.length); o.qi.T = pop(Q.T.n + 1); o.qi.mu = pop(Q.mu.n + 1); o.qi.light = Q.light.def;
    if (pop(10) !== 4 || X !== 0n || peaks.some((p) => p.m > 100)) return null;
    o.rules = Life.makeGradRules(1, n); o.rules.peaks = peaks; o.rules.P = P; Life.gradTable(o.rules);
    return o;
  }
  // 版 7（スコア）: 摩擦、温度、強さ、r_max、力の式、減衰、r_min（文字は空白〜~ の 95 字、長さ 200 まで）。末尾に印
  // 版 6（A と a の式）、版 5（引力と斥力の式、r_max は 1）も読み、x と s の式に直す
  const STAGS = { 5353: 5, 6363: 6, 7373: 7 }, FCH = 96, FLEN = 201, FK = ['f', 'dec'], FKV = { 5: ['att', 'rep', 'dec'], 6: ['A', 'a', 'dec'], 7: ['f', 'dec', 'rmin'] };
  // A（大きい方）と a（小さい方）の式 → x（自分）と s（相手）の式。2 つの式が同じ形にならなければ sign で切り替える
  function toXS(A, a) {
    const sub = (t, u, v) => t.replace(/(?<![A-Za-z_])[Aa](?![A-Za-z_])/g, (c) => (c === 'A' ? u : v)), p = sub(A, 'x', 's'), q = sub(a, 's', 'x');
    const fp = Life.compile(p, ['x', 's']), fq = Life.compile(q, ['x', 's']);
    let same = true;
    for (let x = 0; x <= 1; x += 0.05) for (let s = 0; s <= 1; s += 0.05) { const d = Math.abs(fp({ x, s }) - fq({ x, s })); if (d > 1e-9) same = false; }
    if (same) return p;
    return A === a ? sub(A, 'max(x,s)', 'min(x,s)') : `(1+sign(x-s))/2*(${p})+(1-sign(x-s))/2*(${q})`;
  }
  function encodeScore(st) {
    let X = 0n;
    const push = (v, r) => { X = X * BigInt(r) + BigInt(v); }, R = st.rules, f0 = { f: R.f.f, dec: R.f.dec, rmin: String(R.rmin) };
    push(7, 10); push(st.qi.mu, Q.mu.n + 1); push(st.qi.T, Q.T.n + 1); push(Math.round(R.k / KS.v(1)), KS.n + 1); push(rqOf(R.rmax), RM.n + 1);
    for (const k of FKV[7]) {
      const t = f0[k].slice(0, FLEN - 1);
      for (const ch of t) { const c = ch.charCodeAt(0); push(c >= 32 && c < 127 ? c - 31 : 1, FCH); }
      push(t.length, FLEN);
    }
    push(7373, 10000);
    return fmtID(X);
  }
  function decodeScore(X) {
    const pop = (r) => { const v = Number(X % BigInt(r)); X /= BigInt(r); return v; };
    const ver = STAGS[pop(10000)];
    if (!ver) return null;
    const f0 = {}, L = ver === 5 ? 81 : FLEN;
    for (const k of FKV[ver].slice().reverse()) { const n = pop(L); let t = ''; for (let q = 0; q < n; q++) { const c = pop(FCH); if (c < 1) return null; t = String.fromCharCode(c + 31) + t; } f0[k] = t; }
    if (ver === 5) f0.A = f0.a = `${f0.rep}-${/[+-]/.test(f0.att) ? `(${f0.att})` : f0.att}`;   // 斥力は先頭なのでかっこ不要
    const rmin2 = ver === 7 ? +f0.rmin : 0.3, rq2 = ver === 5 ? RM.def : pop(RM.n + 1), kq2 = pop(KS.n + 1);
    const o = { qi: { light: Q.light.def }, G: 1, tpl: null, seed: 1, K: 5, lightMode: 'spots', timerIdx: 0, mode: MODES.findIndex((m) => m.score), kq: kq2, rq: rq2, rmin: rmin2 };
    o.qi.T = pop(Q.T.n + 1); o.qi.mu = pop(Q.mu.n + 1);
    if (pop(10) !== ver || X !== 0n || !(rmin2 >= 0)) return null;
    try { o.sf = { f: ver === 7 ? f0.f : toXS(f0.A, f0.a), dec: f0.dec }; o.rules = Life.makeScoreRules(o.sf, KS.v(kq2), RM.v(rq2), rmin2); } catch (e) { return null; }
    return o;
  }
  function encodeState(st) {
    if (MODES[st.mode].score) return encodeScore(st);
    if (MODES[st.mode].grad) return encodeGrad(st);
    const edits = diffRules(Life.makeRules(st.seed, st.K, MODES[st.mode].chem, MODES[st.mode].meta, st.G, st.tpl), st.rules);
    let X = 0n;
    const push = (v, r) => { X = X * BigInt(r) + BigInt(v); };
    push(3, 10); push(st.mode, NM3); push(st.K - 3, 10);
    if (st.G > 1) for (const k of st.tpl) push(k, Life.TPL.length);
    push(st.G - 1, 4); push(st.seed, 1000000);
    push(st.qi.mu, Q.mu.n + 1); push(st.qi.T, Q.T.n + 1); push(st.qi.light, Q.light.n + 1); push(Math.max(0, LM.indexOf(st.lightMode)), LM.length); push(st.timerIdx, TIMERS.length);
    for (const c of edits) push(c, EDIT_R);
    push(edits.length, 256);
    return fmtID(X);
  }
  const encodeID = () => encodeState({ mode, K, G: rules.G, tpl: rules.tpl, seed, qi, lightMode, timerIdx, rules });
  function decodeID(str) {
    const digits = String(str).replace(/\D/g, '');
    if (digits.length < 10) return null;
    let X = BigInt(digits);
    const c = X % 100n; X /= 100n;
    if (X % 97n !== c) return null;
    return decodeGrad(X) || decodeScore(X) || decodeAs(X, 3) || decodeAs(X, 2);
  }
  // 版 2: 種類 3〜8、系なし。版 3: 種類 3〜12、系と型
  function decodeAs(X, ver) {
    const L = ver === 3 ? LOC : 64, pop = (r) => { const v = Number(X % BigInt(r)); X /= BigInt(r); return v; };
    const n = pop(256), edits = [];
    for (let q = 0; q < n; q++) edits.unshift(pop(21 * L * 11));
    const o = { qi: {}, G: 1, tpl: null };
    o.timerIdx = pop(TIMERS.length); o.lightMode = LM[pop(LM.length)]; o.qi.light = pop(Q.light.n + 1); o.qi.T = pop(Q.T.n + 1); o.qi.mu = pop(Q.mu.n + 1);
    o.seed = pop(1000000);
    if (ver === 3) { o.G = pop(4) + 1; if (o.G > 1) { o.tpl = []; for (let g = 0; g < o.G; g++) o.tpl.unshift(pop(Life.TPL.length)); } }
    o.K = pop(ver === 3 ? 10 : 6) + 3; o.mode = pop(NM3);
    if (pop(10) !== ver || X !== 0n || o.seed < 1) return null;
    o.rules = Life.makeRules(o.seed, o.K, MODES[o.mode].chem, MODES[o.mode].meta, o.G, o.tpl);
    if (o.rules.G !== o.G) return null;
    for (const e of edits) if (!applyEdit(o.rules, e, L)) return null;
    return o;
  }
  function showID() { $('rid').value = encodeID(); $('rid').classList.remove('bad'); }
  function loadID(str) {
    const o = decodeID(str);
    if (!o) { $('rid').classList.add('bad'); return false; }
    mode = o.mode; timerIdx = o.timerIdx; lightMode = o.lightMode; Object.assign(qi, o.qi);
    seed = o.seed; K = o.K; rules = o.rules; G = rules.G; tpl = G > 1 ? rules.tpl.slice() : null;
    if (o.sf) { sf = o.sf; kq = o.kq; rq = o.rq; rmin = o.rmin; formulaInputs(); }
    setModeClass(); setPalette(); buildPresets(); syncParams(); kindSlider.sync(); sysSlider.sync(); buildSystems(); restart(); buildRulesUI(); showID(); markPreset();
    return true;
  }
  function presetState(pr, m) {
    if (MODES[m].score) return { mode: m, K: 5, seed: 1, qi: Object.assign({ mu: Q.mu.def, T: Q.T.def, light: Q.light.def }, pr.q || {}), lightMode: 'spots', timerIdx: 0, rules: Life.makeScoreRules(pr.f, KS.v(pr.k ?? KS.def), pr.rm || 1, pr.rmin ?? 0.3), G: 1, tpl: null };
    if (MODES[m].grad) {
      const R = Life.makeGradRules(pr.seed, pr.K);
      if (pr.set) pr.set(R);
      Life.gradTable(R);
      return { mode: m, K: pr.K, seed: pr.seed, qi: Object.assign({ mu: Q.mu.def, T: Q.T.def, light: Q.light.def }, pr.q || {}), lightMode: 'spots', timerIdx, rules: R, G: 1, tpl: null };
    }
    const st ={ mode: m, K: pr.K, seed: pr.seed, qi: Object.assign({ mu: Q.mu.def, T: Q.T.def, light: Q.light.def }, pr.q || {}), lightMode: pr.lm || 'spots', timerIdx, rules: Life.makeRules(pr.seed, pr.K, MODES[m].chem, MODES[m].meta, pr.G || 1, pr.tpl || null) };
    st.G = st.rules.G; st.tpl = st.rules.tpl;
    if (pr.set) pr.set(st.rules);
    return st;
  }
  function markPreset() {
    const id = encodeID();
    PRESETS[mode].forEach((pr, q) => { const b = $('presets').children[q]; if (b) b.classList.toggle('on', encodeState(presetState(pr, mode)) === id); });
  }

  // ---------- controls ----------
  function buildSlider(d, slot, get, set) {
    const wrap = document.createElement('label'); wrap.className = 'param';
    const span = document.createElement('span'); span.textContent = d.label;
    const out = document.createElement('output'), inp = document.createElement('input'); inp.type = 'range';
    inp.min = d.min; inp.max = d.max; inp.step = 1;
    const sync = () => { inp.value = get(); out.textContent = d.fmt(get()); };
    inp.addEventListener('input', () => { set(+inp.value); out.textContent = d.fmt(get()); });
    inp.addEventListener('change', () => d.done && d.done());
    wrap.append(span, out, inp); $(slot).appendChild(wrap); sync();
    return { sync };
  }
  let kindSlider, sysSlider;
  const sliders = [];
  function updatePlay() { $('play').textContent = running ? '一時停止' : '再開'; hud(); }
  function setPanel(v) { panelShown = v; $('panel').hidden = !v; document.body.classList.toggle('nopanel', !v); $('show').hidden = v; layout(); drawPeaks(); drawScore(); }
  function setModeClass() {
    document.body.classList.toggle('m-energy', M().energy); document.body.classList.toggle('m-chem', M().chem);
    document.body.classList.toggle('m-meta', M().meta); document.body.classList.toggle('m-react', M().chem || M().meta);
    document.body.classList.toggle('m-grad', !!M().grad); document.body.classList.toggle('m-score', !!M().score);
    for (const b of $('modes').children) b.classList.toggle('on', +b.dataset.m === mode);
  }
  function loadPreset(pr) {
    const st = presetState(pr, mode);
    Object.assign(qi, st.qi); lightMode = st.lightMode;
    G = pr.G || 1; tpl = pr.tpl || null;
    if (M().score) { sf = Object.assign({}, pr.f); kq = pr.k ?? KS.def; rq = rqOf(pr.rm || 1); rmin = pr.rmin ?? 0.3; formulaInputs(); }
    syncParams(); applyRules(pr.seed, pr.K, false, pr.set); running = true; updatePlay();
  }
  function buildPresets() {
    $('presets').innerHTML = '';
    for (const pr of PRESETS[mode]) {
      const b = document.createElement('button'); b.textContent = pr.label;
      b.addEventListener('click', () => loadPreset(pr));
      $('presets').appendChild(b);
    }
  }
  function setMode(m) { mode = m; if (M().score) { timerIdx = 0; nextChange = Infinity; } setModeClass(); buildPresets(); loadPreset(PRESETS[mode][0]); }
  function syncParams() {
    for (const s of sliders) s.sync();
    for (const b of $('light-modes').children) b.classList.toggle('on', b.dataset.mode === lightMode);
    if (S) Object.assign(S.p, simP());
  }
  const setQ = (k, v) => { qi[k] = v; if (S) Object.assign(S.p, simP()); showID(); markPreset(); };

  function buildUI() {
    MODES.forEach((m, q) => {
      const b = document.createElement('button'); b.textContent = m.label; b.dataset.m = q;
      b.addEventListener('click', () => setMode(q));
      $('modes').appendChild(b);
    });
    $('new-rules').addEventListener('click', () => { tpl = null; applyRules(1 + ((Math.random() * 999998) | 0), rules.grad ? rules.peaks.length : K); });
    $('rid').addEventListener('change', (e) => loadID(e.target.value));
    kindSlider = buildSlider({ label: '種類の数', min: 3, max: 12, fmt: (v) => `${v} 種類`, done: () => applyRules(seed, K) }, 'kinds', () => K, (v) => { K = v; });
    // 系の数: 1 系に 2 種類以上。足りなければ種類を増やす
    sysSlider = buildSlider({ label: '系の数', min: 1, max: 4, fmt: (v) => `${v}`, done: () => { K = Math.max(K, 2 * G + (M().chem ? 1 : 0)); tpl = null; applyRules(seed, K); } }, 'p-G', () => G, (v) => { G = v; });
    sliders.push(buildSlider({ label: '法則の変化', min: 0, max: TIMERS.length - 1, fmt: (v) => (TIMERS[v] ? `${TIMERS[v]} 秒ごと` : 'なし') }, 'p-timer',
      () => timerIdx, (v) => { timerIdx = v; nextChange = S && TIMERS[v] ? S.time + TIMERS[v] : Infinity; showID(); markPreset(); hud(); }));
    for (const [m, label] of LIGHT_MODES) {
      const b = document.createElement('button'); b.textContent = label; b.dataset.mode = m;
      b.addEventListener('click', () => { lightMode = m; syncParams(); showID(); markPreset(); });
      $('light-modes').appendChild(b);
    }
    sliders.push(buildSlider({ label: '強さ', min: 0, max: Q.light.n, fmt: (i) => Q.light.v(i).toFixed(2) }, 'p-light', () => qi.light, (v) => setQ('light', v)));
    sliders.push(buildSlider({ label: '摩擦', min: 0, max: Q.mu.n, fmt: (i) => Q.mu.v(i).toFixed(1) }, 'p-mu', () => qi.mu, (v) => setQ('mu', v)));
    sliders.push(buildSlider({ label: '温度', min: 0, max: Q.T.n, fmt: (i) => Q.T.v(i).toFixed(3) }, 'p-T', () => qi.T, (v) => setQ('T', v)));
    buildSlider({ label: '粒子の数', min: 5, max: 60, fmt: (v) => `${v * 100} 個`, done: restart }, 'p-N', () => N / 100, (v) => { N = v * 100; });
    buildSlider({ label: '再生速度', min: 1, max: 8, fmt: (v) => `${v} 倍` }, 'p-speed', () => speed, (v) => { speed = v; });
    $('play').addEventListener('click', () => { running = !running; updatePlay(); });
    $('restart').addEventListener('click', restart);
    $('hide').addEventListener('click', () => setPanel(false));
    $('show').addEventListener('click', () => setPanel(true));
    for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => {
      for (const o of document.querySelectorAll('.tabs button')) o.classList.toggle('on', o === b);
      $('tab-set').hidden = b.dataset.tab !== 'set'; $('tab-words').hidden = b.dataset.tab !== 'words';
      drawPeaks(); drawScore();
    });
    addEventListener('resize', () => { layout(); drawPeaks(); drawScore(); });
    bindPeaks();
    sliders.push(buildSlider({ label: '強さ', min: 0, max: KS.n, fmt: (i) => KS.v(i).toFixed(2) }, 'p-k', () => kq, (v) => { kq = v; if (rules && rules.score) applyRules(seed, 0, true); }));
    sliders.push(buildSlider({ label: 'r_max', min: 0, max: RM.n, fmt: (i) => RM.v(i).toFixed(1) }, 'p-rm', () => rq, (v) => { rq = v; if (rules && rules.score) applyRules(seed, 0, true); }));
    for (const k of [...FK, 'rmin']) $('f-' + k).addEventListener('input', () => { clearTimeout(fmsgTimer); fmsgTimer = setTimeout(formulaChanged, 250); });
    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' && e.target.type === 'text') return;
      if (e.code === 'Space') { e.preventDefault(); running = !running; updatePlay(); }
      else if (e.key === 'r' || e.key === 'R') restart();
      else if (e.key === 'n' || e.key === 'N') $('new-rules').click();
      else if (e.key === 'h' || e.key === 'H') setPanel(!panelShown);
      else if (e.key === 'b' || e.key === 'B') $('show-bonds').checked = !$('show-bonds').checked;
      else if (e.key === 'l' || e.key === 'L') $('show-light').checked = !$('show-light').checked;
      else if (e.key === 'k' || e.key === 'K') $('show-clus').checked = !$('show-clus').checked;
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
      if (drag.pan) {
        cxw -= (e.clientX - drag.px) / view.s; cyw -= (e.clientY - drag.py) / view.s; drag.px = e.clientX; drag.py = e.clientY; layout();
        return;
      }
      const [wx, wy] = world(e), t = performance.now(), dt = Math.max(1, t - drag.t) / 1000;
      if (drag.moved) S.push = { x: wx, y: wy, vx: (wx - drag.x) / dt, vy: (wy - drag.y) / dt, r: 3 };
      drag.x = wx; drag.y = wy; drag.t = t;
    });
    cv.addEventListener('pointerup', (e) => {
      S.push = null;
      if (drag && !drag.pan && !drag.moved) {
        const [wx, wy] = world(e); let best = -1, bd = 0.8 * 0.8;
        for (let i = 0; i < S.N; i++) { const d = (S.x[i] - wx) ** 2 + (S.y[i] - wy) ** 2; if (d < bd) { bd = d; best = i; } }
        pick = best; if (pick < 0) $('pick').hidden = true; else analyse();
      }
      drag = null;
    });
  }

  // 法則の変化: 決めた時間が来たら、粒子はそのままで次の法則へ
  function checkTimer() {
    if (!TIMERS[timerIdx] || S.time < nextChange) return;
    nextChange = S.time + TIMERS[timerIdx];
    applyRules(nextSeed(seed), rules.grad ? rules.peaks.length : K, true);
  }

  // ---------- main loop ----------
  // 1 フレームの計算は 12 ms まで（重い場面でも画面と操作が止まらない）
  let frame = 0;
  function loop() {
    if (running) {
      const t0 = performance.now();
      for (let k = 0; k < speed; k++) { Life.step(S); if (performance.now() - t0 > 12) break; }
      checkTimer();
    }
    draw();
    frame++;
    if (frame % 20 === 0) analyse();
    if (frame % 10 === 0) hud();
    requestAnimationFrame(loop);
  }

  buildUI();
  setPanel(innerWidth > 760);
  setModeClass();
  buildPresets();
  loadPreset(PRESETS[mode][0]);
  if (new URLSearchParams(location.search).has('debug')) window.__life = { get S() { return S; }, get rules() { return rules; }, applyRules, draw, analyse, restart, encodeID, decodeID, loadID, setMode, loadPreset, PRESETS, get view() { return view; }, zoomAt, edited, checkTimer };
  requestAnimationFrame(loop);
})();
