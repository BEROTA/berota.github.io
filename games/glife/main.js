// 一般化 Particle Life の画面: 離散と連続の切り替え、相互作用の表と式、図、ID、描画
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id), GL = GLife;
  const DENSITY = 1.5;   // 面積 1 あたりの粒子数
  const G0 = 'max(0,1-abs(r-0.65)/0.35)';   // 普通の Particle Life の減衰（r = 0.3〜1 の三角形）
  // スライダーは段階の番号で持つ（ID に入れるため）
  const Q = {
    k: { n: 200, v: (i) => i / 100 },                     // 強さ 0〜2
    rq: { n: 35, v: (i) => (5 + i) / 10 },                // r_max 0.5〜4
    mu: { n: 100, v: (i) => 1.5 * Math.pow(2, i / 25) },  // 摩擦 1.5〜24、6 が 50
    T: { n: 50, v: (i) => i * 0.001 },
  };
  const rqOf = (v) => Math.round(v * 10) - 5;
  const NMAX = 8, DMAX = 10;   // 種類の数の上限、表の値の上限
  // 離散のプリセット: A[a][b] = 種類 a が種類 b から受ける力（正 = 斥力）。r_max = 2
  const G2 = 'max(0,1-abs(r-1.15)/0.85)';   // r = 0.3〜2 の三角形の減衰
  // 種類を輪に並べた表: d[q] = 種類 a が、q つ先の種類から受ける力
  const ring = (d) => d.map((_, a) => d.map((_, b) => d[(b - a + d.length) % d.length]));
  const DISC = [
    // 同じ種類は離れ、違う種類は近づく。赤と青が交互に並んだ列が輪になる
    { label: '輪', A: [[0.6, -0.8], [-0.8, 0.6]], k: 35 },
    // 膜と芯のある粒が並ぶ
    { label: '細胞', A: [[0.3, -0.9, -0.6], [0, 0.4, -0.3], [-0.5, -0.1, -0.3]], k: 50 },
    // 次の種類を追い、前の種類から逃げる
    { label: '三すくみ', A: ring([-0.5, -1, 0.5]), k: 35 },
    { label: '追いかけ', A: ring([-0.5, -1, -0.1, 0.9, 0.6]), k: 35 },
    // 同じ種類で集まり、次の種類に少し引かれる。塊が色の順に並んで回る
    { label: '風車', A: ring([-1, -0.3, 0, 0, 0, 0]), k: 35 },
    // 次の種類のうしろに付いて走る
    { label: '列車', A: ring([-0.8, -0.5, 0, 0.2, 0.2, 0.2, 0, 0.1]), k: 35 },
  ];
  // 連続のプリセット: F = 式、k = 強さ（1/100）、rm = r_max
  const CONT = [
    // 相手のスコアだけで決まる。白い粒子が芯になって逃げ、青と赤が追う
    { label: 'クラゲ', F: 'cos(2pi s)/r', k: 15 },
    // 大きい塊が小さい塊を食べる。r = 1 より遠いと引力と斥力が逆になる
    { label: '魚', F: '(cos(2pi s)+0.5cos(2pi x))(1-r)', k: 17, rm: 3 },
    // 自分よりスコアが 1/8 ずれた相手との間で力が一番強い。追う向きが決まり、尾を引く
    { label: '彗星', F: 'cos(2pi(x-s-0.125))cos(2r)', k: 100, rm: 1.5 },
    // 青と白の三日月が、赤い群れの間を進む
    { label: '蛇', F: 'sin(2pi(x-2s))sin(2r)', k: 50, rm: 1.5 },
    // 間隔を保った小さな塊が、まとまって動く
    { label: '群れ', F: '(x-0.5-4(s-0.5)^2)sin(4r)', k: 67, rm: 2 },
    { label: '三角', F: '(cos(4pi s)+0.5cos(2pi x))cos(2r)', k: 20, rm: 1.5 },
    { label: '細胞', F: 'cos(2pi x s)sin(pi r)', k: 25, rm: 2 },
    // スコアが正反対の粒子が隣に並び、2 本の列になる
    { label: '鎖', F: 'cos(2pi(x-s))cos(2r)', k: 100, rm: 1.5 },
  ];

  // ---------- state ----------
  // F = B + 減衰 × Σ c_kl cos(k pi x) cos(l pi s)。係数 c は表 D（n0 × n0）から決まる
  //  B  = 利用者が書いた式（空もある）。D = 相互作用の表のうち、式 B にないぶん。g = 減衰
  // S = 連続のスコアの分布の式。L = 離散のスコアのリスト、P = 表 D を作ったときのリスト（どちらも空なら等間隔）
  const zero = (n) => Array.from({ length: n }, () => new Array(n).fill(0));
  const newSeed = () => 1 + ((Math.random() * 1e9) | 0);
  const base = (disc, n) => ({ disc, n, S: '1', L: '', P: '', B: '', n0: n, D: zero(n), g: G0, rmin: 0.3, k: 100, rq: rqOf(1), mu: 50, T: 6 });
  let st = base(true, 3);
  let N = 3000, speed = 3, running = true, seed = newSeed(), S = null, rule = null, score = null, pick = -1, panelShown = true;
  let sel = null;                     // 図で見ている { x, s, r }。null = 力がいちばん強い組
  const hasD = (o) => o.D.some((r) => r.some((v) => v !== 0));
  const fin = (v) => (Number.isFinite(v) ? v : 0);
  const round2 = (v) => Math.max(-DMAX, Math.min(DMAX, Math.round(v * 100) / 100)) || 0;

  // ---------- スコア ----------
  const listText = (n) => `[${GL.levels(n).map((_, a) => frac(a, n)).join(', ')}]`;
  // リスト → スコア xs（小さい順）、同じ数が並ぶ回数 w、書いた文字 names
  function readList(text) {
    const m = new Map();
    for (const t of text.trim().replace(/^\[|\]$/g, '').split(',').map((v) => v.trim())) {
      if (!t) throw new Error('リストに空の所があります。数を入れてください');
      const v = GL.evaluate(GL.compile(t, []), [0], [0], [0])[0], x = Math.round(v * 1e9) / 1e9;
      if (!(x >= 0 && x <= 1)) throw new Error(`リストの数は 0〜1 にしてください。今は ${t}`);
      if (m.has(x)) m.get(x).w++; else m.set(x, { x, w: 1, name: t.length > 5 ? String(+x.toFixed(3)) : t });
    }
    if (m.size < 2 || m.size > NMAX) throw new Error(`スコアは 2〜${NMAX} 通りにしてください。今は ${m.size} 通り`);
    const e = [...m.values()].sort((a, b) => a.x - b.x);
    return { xs: e.map((q) => q.x), w: e.map((q) => q.w), names: e.map((q) => q.name) };
  }
  // 連続: 101 段階のスコアごとに S(x)。負の値と計算できない値は 0
  function readDist(text) {
    const xs = GL.levels(GL.KC), d = Array.from(GL.evaluate(GL.compile(text, ['x']), xs, [0], [0]), fin), max = Math.max(...d);
    if (!(max > 0)) throw new Error(`x = 0〜1 のどこかで正になる式にしてください。今の最大は ${+max.toFixed(3)}`);
    return { xs, w: d.map((v) => Math.max(0, v)), names: xs.map((x) => x.toFixed(2)) };
  }
  const readS = (o) => (o.disc ? readList(o.L || listText(o.n)) : readDist(o.S));
  const near = (u) => score.xs.reduce((b, x, q) => (Math.abs(x - u) < Math.abs(score.xs[b] - u) ? q : b), 0);

  // ---------- 式 ----------
  // 減衰がいちばん大きい距離 r と、そこでの値 v。相互作用の値はこの距離での F
  function peakOf(g, rmin, rmax) {
    const f = GL.compile(g, ['r']), lo = Math.min(Math.max(rmin, 0.3), 0.9 * rmax), at = (rs) => GL.evaluate(f, [0], [0], rs);
    const rs = Array.from({ length: 257 }, (_, i) => lo + (rmax - lo) * i / 256), d = at(rs);
    let b = -1;
    for (let i = 0; i < d.length; i++) if (Number.isFinite(d[i]) && (b < 0 || Math.abs(d[i]) > Math.abs(d[b]))) b = i;
    if (b < 0 || Math.abs(d[b]) < 1e-6) throw new Error(`r = ${+lo.toFixed(2)}〜${rmax} で 0 でない式にしてください。今はどこでも 0`);
    const r = Math.max(lo, Math.min(rmax, Math.round(rs[b] * 100) / 100)), v = at([r])[0];
    return Math.abs(v) > 1e-6 && Number.isFinite(v) ? { r, v } : { r: rs[b], v: d[b] };
  }
  const peak = (o = st) => peakOf(o.g, o.rmin, Q.rq.v(o.rq));
  // かけ算の前にかっこが要る式（いちばん外側に + か - がある）だけ、かっこを付ける
  function wrap(t) {
    let d = 0;
    for (const c of t) { if (c === '(') d++; else if (c === ')') d--; else if (d === 0 && (c === '+' || c === '-')) return `(${t})`; }
    return t;
  }
  function textF(o = st) {
    const c = hasD(o) ? GL.cosText(o.D, readList(o.P || listText(o.n0)).xs, 1 / peak(o).v) : '', p = c ? `${wrap(c)}*${wrap(o.g)}` : '';
    return (o.B && p ? `${o.B}+${p}` : o.B || p) || '0';
  }
  // 今の式での相互作用の表（種類 a が種類 b から受ける力）
  function table() {
    const { xs } = score, n = xs.length, d = GL.evaluate(rule.f, xs, xs, [peak().r]);
    return zero(n).map((row, a) => row.map((_, b) => fin(d[a * n + b])));
  }

  // ---------- 法則の更新 ----------
  // again: 粒子を初期位置に戻す。from: 入力の途中の欄（その欄は書き直さない）
  function apply(again, from) {
    const K0 = rule && rule.K;
    score = readS(st);
    rule = GL.makeForce(textF(), score.xs, score.w, Q.k.v(st.k), st.rmin, Q.rq.v(st.rq));
    pal = score.xs.map(color);
    if (again || !S || rule.K !== K0) start(); else S.rule = rule;
    Object.assign(S.p, simP());
    refresh(from);
  }
  function refresh(from) {
    document.body.classList.toggle('disc', st.disc);
    for (const b of $('modes').children) b.classList.toggle('on', !!b.dataset.disc === st.disc);
    if (from !== 'S') $('f-S').value = st.disc ? st.L || listText(st.n) : st.S;
    if (from !== 'F') $('f-F').value = textF();
    if (from !== 'g') $('f-g').value = st.g;
    if (from !== 'rmin') $('f-rmin').value = st.rmin;
    for (const k of ['S', 'F', 'g', 'rmin']) $('f-' + k).classList.remove('bad');
    message('', false, 's-msg');
    message(rule.max === 0 ? '式がどこでも 0 なので、力はありません' : rule.bad ? `計算できない値（0 で割るなど）が ${Math.max(0.1, rule.bad * 100).toFixed(1)}% あり、0 にしました` : '', rule.max === 0 || rule.bad > 0);
    for (const s of sliders) s.sync();
    if (from !== 'cell') drawMatrix();
    drawPlots(); showID(); markPreset();
  }
  function setMode(disc) {
    if (disc === st.disc) return;
    st.disc = disc; sel = null; buildPresets(); apply(true);
  }
  // 表 D を今のスコアで作り直す
  function setD(D = zero(st.n)) { st.D = D; st.n0 = st.n; st.P = st.L; }
  // 入力のたびに S(x)、式、減衰、r_min を読む。読めないものは赤枠と理由
  let timer = 0;
  function typed(what) {
    const sx = $('f-S').value, F = $('f-F').value, g = $('f-g').value, rs = $('f-rmin').value.trim(), rmin = rs === '' ? NaN : +rs, rmax = Q.rq.v(st.rq);
    let err = '', where = '', sc = null;
    const check = (k, name, fn) => { if (err) return; try { fn(); } catch (e) { err = `${name}：${e.message}`; where = k; } };
    check('S', 'S(x)', () => { sc = (st.disc ? readList : readDist)(sx); });
    check('rmin', 'r_min', () => { if (!(Number.isFinite(rmin) && rmin >= 0)) throw new Error(`0 以上の数を入れてください。${rs === '' ? '今は空です' : `今は ${rs}`}`); });
    check('g', '減衰', () => peakOf(g, rmin, rmax));
    check('F', '力の式', () => GL.compile(F, ['x', 's', 'r']));
    for (const k of ['S', 'F', 'g', 'rmin']) $('f-' + k).classList.toggle('bad', k === where);
    if (err) { message(err, true, where === 'S' ? 's-msg' : 'f-msg'); return; }
    if (what === 'S') {
      if (st.disc) { st.n = sc.xs.length; st.L = sc.w.every((w) => w === 1) && sc.xs.every((x, a) => Math.abs(x - a / (st.n - 1)) < 1e-6) ? '' : sx; } else st.S = sx;
      sel = null; apply(true, what); return;
    }
    if (what === 'F') { st.B = F; setD(); }
    if (what === 'g') {   // 減衰を書き直すと、今の相互作用と新しい減衰から式を作り直す
      if (st.B) { setD(table().map((r) => r.map(round2))); st.B = ''; }
      st.g = g;
    }
    st.rmin = rmin;
    apply(false, what);
  }
  function message(text, bad, id = 'f-msg') { const m = $(id); m.textContent = text; m.classList.toggle('err', !!bad); }

  // ---------- 相互作用の表 ----------
  function frac(a, n) {
    if (a === 0 || a === n - 1) return a ? '1' : '0';
    const g = (p, q) => (q ? g(q, p % q) : p), d = g(a, n - 1);
    return `${a / d}/${(n - 1) / d}`;
  }
  const cellColor = (v) => { const w = 0.15 + 0.75 * Math.min(1, Math.abs(v)); return v > 0.005 ? `rgba(255,90,90,${w})` : v < -0.005 ? `rgba(95,211,141,${w})` : '#14162c'; };
  function drawMatrix() {
    const el = $('matrix'); el.innerHTML = '';
    if (!st.disc) return;
    const n = st.n, A = table();
    const head = (a) => { const h = document.createElement('div'); h.className = 'h'; h.innerHTML = `<span class="chip" style="background:${pal[a]}"></span>${score.names[a]}`; return h; };
    el.style.gridTemplateColumns = `auto repeat(${n}, 1fr)`; el.style.fontSize = n > 6 ? '10px' : '';
    el.appendChild(document.createElement('div'));
    for (let b = 0; b < n; b++) el.appendChild(head(b));
    for (let a = 0; a < n; a++) {
      el.appendChild(head(a));
      for (let b = 0; b < n; b++) {
        const c = document.createElement('input'); c.type = 'number'; c.step = 0.1; c.min = -DMAX; c.max = DMAX;
        c.value = round2(A[a][b]); c.style.background = cellColor(A[a][b]);
        c.addEventListener('focus', () => { sel = { x: score.xs[a], s: score.xs[b], r: sel ? sel.r : peak().r }; drawPlots(); });
        c.addEventListener('input', () => {
          const v = c.value === '' ? NaN : round2(+c.value), ok = Number.isFinite(v);
          c.classList.toggle('bad', !ok);
          if (ok) { setCell(a, b, v); c.style.background = cellColor(v); }
        });
        c.addEventListener('blur', () => setTimeout(() => { if (!el.contains(document.activeElement)) drawMatrix(); }, 0));   // 表から出たときだけ作り直す
        el.appendChild(c);
      }
    }
  }
  function setCell(a, b, v) {
    const n = st.n, now = table()[a][b];
    if (st.n0 !== n || st.P !== st.L) { if (hasD(st)) st.B = textF(); setD(); }   // スコアが変わっていたら、今までの式を B にまとめる
    st.D[a][b] = round2(st.D[a][b] + v - now);
    apply(false, 'cell');
  }
  function random() {
    const n = st.n;
    if (st.B) st.k = 100;
    st.B = ''; setD(zero(n).map((r) => r.map(() => Math.round((Math.random() * 2 - 1) * 10) / 10 || 0)));
    sel = null; apply(true);
  }

  // ---------- 図: 左 = 距離 r での F（縦 x、横 s、左上が 0）、右 = x と s の組の、距離ごとの F ----------
  const mc = document.createElement('canvas'); mc.width = mc.height = GL.KC;
  function fit(el) {
    const dpr = devicePixelRatio || 1, W = el.clientWidth, H = el.clientHeight;
    if (W < 20) return null;
    if (el.width !== Math.round(W * dpr)) { el.width = Math.round(W * dpr); el.height = Math.round(H * dpr); }
    const g = el.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    return { g, W, H };
  }
  function drawPlots() {
    const K = GL.KC, lv = GL.levels(K), rmax = rule.rmax, r0 = Math.min(rule.rmin, rmax), at = (r) => GL.evaluate(rule.f, lv, lv, [r || 1e-3]);
    let d = null;
    if (!sel) {
      const r = st.disc || !st.B ? peak().r : Math.min(rmax, Math.max(r0, 0.3)), id = (x) => Math.round(x * (K - 1));
      let m = -1; d = at(r);
      for (const x of score.xs) for (const s of score.xs) { const v = Math.abs(fin(d[id(x) * K + id(s)])); if (v > m + 1e-6) { m = v; sel = { x, s, r }; } }
    }
    const r = Math.max(r0, Math.min(rmax, sel.r)), sc = (v) => score.names[near(v)];
    $('cap-map').textContent = `r = ${r.toFixed(2)}`;
    $('cap-r').textContent = `x = ${sc(sel.x)}　s = ${sc(sel.s)}`;
    const a = fit($('fmap')), b = fit($('fcurve'));
    if (!a || !b) return;
    d = d || at(r);
    let max = 1;
    for (const v of d) max = Math.max(max, Math.abs(fin(v)));
    const c = mc.getContext('2d'), img = c.createImageData(K, K);
    for (let o = 0; o < K * K; o++) {
      const v = fin(d[o]) / max, w = Math.abs(v), q = v >= 0 ? [255, 90, 90] : [95, 211, 141];
      img.data[o * 4] = 20 + (q[0] - 20) * w; img.data[o * 4 + 1] = 22 + (q[1] - 22) * w; img.data[o * 4 + 2] = 44 + (q[2] - 44) * w; img.data[o * 4 + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    const px = (v, L) => (v * (K - 1) + 0.5) / K * L;
    a.g.drawImage(mc, 0, 0, a.W, a.H);
    if (st.disc) {
      a.g.fillStyle = 'rgba(10,11,26,0.75)';
      for (const x of score.xs) for (const s of score.xs) { a.g.beginPath(); a.g.arc(px(s, a.W), px(x, a.H), 2, 0, 2 * Math.PI); a.g.fill(); }
    }
    a.g.strokeStyle = '#ffd23f'; a.g.lineWidth = 1.5; a.g.strokeRect(px(sel.s, a.W) - 4, px(sel.x, a.H) - 4, 8, 8);
    // 右の図: 灰色 = 共通の反発だけが働く範囲（r < r_min）
    const g = b.g, W = b.W, H = b.H, X = (v) => 4 + (W - 8) * v / rmax, n = 160, rs = Array.from({ length: n + 1 }, (_, i) => r0 + (rmax - r0) * i / n || 1e-3);
    const y = GL.evaluate(rule.f, [sel.x], [sel.s], rs).map(fin);
    let ym = 1;
    for (const v of y) ym = Math.max(ym, Math.min(10, Math.abs(v)));
    const Y = (v) => H / 2 - (H / 2 - 6) * v / ym;
    g.fillStyle = '#1b1d36'; g.fillRect(X(0), 0, X(r0) - X(0), H);
    g.lineWidth = 1; g.strokeStyle = '#2c3052'; g.beginPath(); g.moveTo(X(0), H / 2); g.lineTo(X(rmax), H / 2); g.stroke();
    g.strokeStyle = '#8f95b8'; g.beginPath(); g.moveTo(X(r), 0); g.lineTo(X(r), H); g.stroke();
    g.strokeStyle = '#ffd23f'; g.lineWidth = 1.5; g.beginPath();
    if (r0 < rmax) y.forEach((v, i) => { if (i) g.lineTo(X(rs[i]), Y(v)); else g.moveTo(X(rs[i]), Y(v)); });
    g.stroke();
    g.fillStyle = '#8f95b8'; g.font = '10px sans-serif'; g.textBaseline = 'bottom';
    g.textAlign = 'left'; g.fillText('0', X(0) + 1, H - 1); g.textAlign = 'center'; if (X(r0) - X(0) > 14 && X(rmax) - X(r0) > 20) g.fillText(String(r0), X(r0), H - 1);
    g.textAlign = 'right'; g.fillText(String(rmax), X(rmax), H - 1);
  }
  function bindPlots() {
    const on = (id, set) => {
      const el = $(id), u = (v) => Math.max(0, Math.min(1, v));
      const go = (e) => { const b = el.getBoundingClientRect(); if (!sel) return; set(u((e.clientX - b.left) / b.width), u((e.clientY - b.top) / b.height), b.width); drawPlots(); };
      el.addEventListener('pointerdown', (e) => { el.setPointerCapture(e.pointerId); go(e); });
      el.addEventListener('pointermove', (e) => { if (e.buttons & 1) go(e); });
    };
    on('fmap', (u, v) => { sel.s = score.xs[near(u)]; sel.x = score.xs[near(v)]; });
    on('fcurve', (u, v, w) => { sel.r = Math.max(0, Math.min(rule.rmax, (u * w - 4) / (w - 8) * rule.rmax)); });
  }

  // ---------- ID: 設定と式を 1 つの整数にまとめる ----------
  // 版 1: 離散か連続、種類の数、摩擦、温度、強さ、r_max、表 D（0 でなければ）、式 B、減衰、r_min（文字は空白〜~ の 95 字）。末尾に印
  // S(x) が初めの値でなければ、S、L、P も入れて印を変える
  const TAG = 8181, TAG_S = 8282, FCH = 96, FLEN = 4001, DV = 2 * DMAX * 100 + 1;
  const fmtID = (X) => { X = X * 100n + X % 97n; return X.toString().replace(/\B(?=(\d{4})+$)/g, ' '); };
  function encodeID(o = st) {
    let X = 0n;
    const push = (v, r) => { X = X * BigInt(r) + BigInt(v); }, d = hasD(o);
    push(1, 10); push(o.disc ? 1 : 0, 2); push(o.n - 2, NMAX - 1); push(o.mu, Q.mu.n + 1); push(o.T, Q.T.n + 1); push(o.k, Q.k.n + 1); push(o.rq, Q.rq.n + 1);
    if (d) { for (const r of o.D) for (const v of r) push(Math.round((v + DMAX) * 100), DV); push(o.n0 - 2, NMAX - 1); }
    push(d ? 1 : 0, 2);
    const extra = o.S !== '1' || o.L || o.P;
    for (const t of [o.B, o.g, String(o.rmin), ...(extra ? [o.S, o.L, o.P] : [])]) {
      const s = t.slice(0, FLEN - 1);
      for (const ch of s) { const c = ch.charCodeAt(0); push(c >= 32 && c < 127 ? c - 31 : 1, FCH); }
      push(s.length, FLEN);
    }
    push(extra ? TAG_S : TAG, 10000);
    return fmtID(X);
  }
  function popper(X) {
    const pop = (r) => { const v = Number(X % BigInt(r)); X /= BigInt(r); return v; };
    pop.str = (len) => { const n = pop(len); let t = ''; for (let q = 0; q < n; q++) { const c = pop(FCH); if (c < 1) throw new Error('bad char'); t = String.fromCharCode(c + 31) + t; } return t; };
    pop.end = () => X === 0n;
    return pop;
  }
  function decodeID(str) {
    const digits = String(str).replace(/\D/g, '');
    if (digits.length < 10) return null;
    let X = BigInt(digits);
    const c = X % 100n; X /= 100n;
    if (X % 97n !== c) return null;
    const pop = popper(X), tag = pop(10000);
    try {
      const ex = tag === TAG_S ? { P: pop.str(FLEN), L: pop.str(FLEN), S: pop.str(FLEN) } : {};
      const o = tag === TAG || tag === TAG_S ? Object.assign(decode1(pop) || {}, ex) : OLD[tag] ? decodeOld(pop, OLD[tag]) : null;
      if (!o || !(o.rmin >= 0)) return null;
      GL.compile(textF(o), ['x', 's', 'r']); peak(o); readDist(o.S);
      if (readS({ ...o, disc: true }).xs.length !== o.n || (o.P && readList(o.P).xs.length !== o.n0)) return null;
      return o;
    } catch (e) { return null; }
  }
  function decode1(pop) {
    const o = base(true, 2);
    o.rmin = +pop.str(FLEN); o.g = pop.str(FLEN); o.B = pop.str(FLEN);
    const d = pop(2);
    if (d) { o.n0 = pop(NMAX - 1) + 2; o.D = zero(o.n0); for (let a = o.n0 - 1; a >= 0; a--) for (let b = o.n0 - 1; b >= 0; b--) o.D[a][b] = (pop(DV) - DMAX * 100) / 100; }
    o.rq = pop(Q.rq.n + 1); o.k = pop(Q.k.n + 1); o.T = pop(Q.T.n + 1); o.mu = pop(Q.mu.n + 1); o.n = pop(NMAX - 1) + 2; o.disc = !!pop(2);
    if (!d) { o.n0 = o.n; o.D = zero(o.n); }
    return pop(10) === 1 && pop.end() ? o : null;
  }
  // Particle Life 人工生命シミュレーターにあった「スコア」の ID（版 5〜7）: 力と減衰の 2 本の式を 1 本にする
  const OLD = { 5353: 5, 6363: 6, 7373: 7 };
  function decodeOld(pop, ver) {
    const o = base(false, 5), f = {}, L = ver === 5 ? 81 : 201;
    for (const k of { 5: ['dec', 'rep', 'att'], 6: ['dec', 'a', 'A'], 7: ['rmin', 'dec', 'f'] }[ver]) f[k] = pop.str(L);
    if (ver === 5) f.A = f.a = `${f.rep}-${wrap(f.att)}`;
    if (ver === 7) o.rmin = +f.rmin; else f.f = toXS(f.A, f.a);
    if (ver !== 5) o.rq = pop(Q.rq.n + 1);
    const k = pop(41) * 0.05;
    o.T = pop(Q.T.n + 1); o.mu = pop(Q.mu.n + 1);
    if (pop(10) !== ver || !pop.end()) return null;
    // 前の版は、力と減衰の最大を 1 にそろえてから強さをかけていた
    const max = (d) => d.reduce((m, v) => Math.max(m, Math.abs(fin(v))), 0), lv = GL.levels(101), rs = Array.from({ length: 513 }, (_, q) => (q + 0.5) / 512 * Q.rq.v(o.rq)).filter((r) => r >= 0.3);
    const m = max(GL.evaluate(GL.compile(f.f, ['x', 's']), lv, lv, [0])) * max(GL.evaluate(GL.compile(f.dec, ['r']), [0], [0], rs));
    o.k = Math.max(0, Math.min(Q.k.n, Math.round(100 * k / (m || 1))));
    o.B = f.dec.trim() === '1/r' ? `${wrap(f.f)}/r` : `${wrap(f.f)}*${wrap(f.dec)}`;
    return o;
  }
  // A（大きい方のスコア）と a（小さい方）の式 → x と s の式
  function toXS(A, a) {
    const sub = (t, u, v) => t.replace(/(?<![A-Za-z_])[Aa](?![A-Za-z_])/g, (c) => (c === 'A' ? u : v)), p = sub(A, 'x', 's'), q = sub(a, 's', 'x'), lv = GL.levels(21);
    const [d, e] = [p, q].map((t) => GL.evaluate(GL.compile(t, ['x', 's']), lv, lv, [0]));
    if (d.every((v, i) => !(Math.abs(v - e[i]) > 1e-9))) return p;
    return A === a ? sub(A, 'max(x,s)', 'min(x,s)') : `(1+sign(x-s))/2*(${p})+(1-sign(x-s))/2*(${q})`;
  }
  function showID() { $('rid').value = encodeID(); $('rid').classList.remove('bad'); }
  function loadID(str) {
    const o = decodeID(str);
    if (!o) { $('rid').classList.add('bad'); return false; }
    st = o; sel = null; buildPresets(); apply(true);
    return true;
  }

  // ---------- プリセット ----------
  function presetState(pr) {
    const o = base(!!pr.A, pr.A ? pr.A.length : 5);
    o.S = st.S;
    if (pr.A) { o.D = pr.A.map((r) => r.slice()); o.g = G2; o.rq = rqOf(2); } else o.B = pr.F;
    if (pr.k !== undefined) o.k = pr.k;
    if (pr.rm) o.rq = rqOf(pr.rm);
    return o;
  }
  const list = () => (st.disc ? DISC : CONT);
  function loadPreset(pr) { st = presetState(pr); sel = null; running = true; apply(true); updatePlay(); }
  function buildPresets() {
    $('presets').innerHTML = '';
    for (const pr of list()) {
      const b = document.createElement('button'); b.textContent = pr.label;
      b.addEventListener('click', () => loadPreset(pr));
      $('presets').appendChild(b);
    }
  }
  function markPreset() { const id = encodeID(); list().forEach((pr, q) => $('presets').children[q].classList.toggle('on', encodeID(presetState(pr)) === id)); }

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
    S = GL.create({ N, W, H, rule, seed, p: simP() });
    pick = -1; $('pick').hidden = true; zoom = 1; layout(); hud();
  }

  // ---------- drawing ----------
  const GC = [[60, 120, 255], [236, 236, 244], [255, 70, 70]];   // スコア 0 青、0.5 白、1 赤
  function color(x) { const h = x < 0.5 ? 0 : 1, f = x < 0.5 ? x * 2 : x * 2 - 1, a = GC[h], b = GC[h + 1]; return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * f)).join(',')})`; }
  let pal = [];
  function draw() {
    const { s, x: ox, y: oy } = view, a = area(), { x, y, t, N: n } = S, K = rule.K;
    ctx.fillStyle = '#05060f'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.save();
    ctx.beginPath(); ctx.rect(0, 0, a.w, a.h); ctx.clip();
    ctx.fillStyle = '#090a18'; ctx.fillRect(ox, oy, S.W * s, S.H * s);
    const x0 = -ox / s - 1, x1 = (a.w - ox) / s + 1, y0 = -oy / s - 1, y1 = (a.h - oy) / s + 1, rc = Math.max(1.5, 0.15 * s);
    const by = Array.from({ length: K }, () => []);
    for (let i = 0; i < n; i++) if (x[i] > x0 && x[i] < x1 && y[i] > y0 && y[i] < y1) by[t[i]].push(i);
    for (let q = 0; q < K; q++) {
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
    if (pick >= 0) $('pick').innerHTML = `<span class="chip" style="background:${pal[S.t[pick]]}"></span> スコア <b>${score.names[S.t[pick]]}</b>`;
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
  function setPanel(v) { panelShown = v; $('panel').hidden = !v; document.body.classList.toggle('nopanel', !v); $('show').hidden = v; layout(); if (rule) drawPlots(); }
  function again() { seed = newSeed(); start(); }

  function buildUI() {
    for (const b of $('modes').children) b.addEventListener('click', () => setMode(!!b.dataset.disc));
    slider({ label: '種類の数', min: 2, max: NMAX, fmt: (v) => `${v} 種類`, done: () => { sel = null; apply(true); } }, 'p-n', () => st.n, (v) => { st.n = v; st.L = ''; });
    slider({ label: '強さ', min: 0, max: Q.k.n, fmt: (i) => Q.k.v(i).toFixed(2) }, 'p-k', () => st.k, (v) => { st.k = v; rule.k = Q.k.v(v); showID(); markPreset(); });
    slider({ label: 'r_max', min: 0, max: Q.rq.n, fmt: (i) => Q.rq.v(i).toFixed(1) }, 'p-rm', () => st.rq, (v) => { const q = st.rq; st.rq = v; try { peak(); } catch (e) { st.rq = q; return; } apply(false); });
    const setP = (k) => (v) => { st[k] = v; Object.assign(S.p, simP()); showID(); markPreset(); };
    slider({ label: '摩擦', min: 0, max: Q.mu.n, fmt: (i) => Q.mu.v(i).toFixed(1) }, 'p-mu', () => st.mu, setP('mu'));
    slider({ label: '温度', min: 0, max: Q.T.n, fmt: (i) => Q.T.v(i).toFixed(3) }, 'p-T', () => st.T, setP('T'));
    slider({ label: '粒子の数', min: 5, max: 60, fmt: (v) => `${v * 100} 個`, done: start }, 'p-N', () => N / 100, (v) => { N = v * 100; });
    slider({ label: '再生速度', min: 1, max: 8, fmt: (v) => `${v} 倍` }, 'p-speed', () => speed, (v) => { speed = v; });
    for (const k of ['S', 'F', 'g', 'rmin']) $('f-' + k).addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(() => typed(k), 300); });
    $('random').addEventListener('click', random);
    $('rid').addEventListener('change', (e) => loadID(e.target.value));
    $('play').addEventListener('click', () => { running = !running; updatePlay(); });
    $('restart').addEventListener('click', again);
    $('hide').addEventListener('click', () => setPanel(false));
    $('show').addEventListener('click', () => setPanel(true));
    for (const b of document.querySelectorAll('.tabs button')) b.addEventListener('click', () => {
      for (const o of document.querySelectorAll('.tabs button')) o.classList.toggle('on', o === b);
      $('tab-set').hidden = b.dataset.tab !== 'set'; $('tab-words').hidden = b.dataset.tab !== 'words';
      drawPlots();
    });
    addEventListener('resize', () => { layout(); drawPlots(); });
    bindPlots();
    addEventListener('keydown', (e) => {
      if (e.target.matches('textarea, input:not([type=range])')) return;
      if (e.code === 'Space') { e.preventDefault(); running = !running; updatePlay(); }
      else if (e.key === 'r' || e.key === 'R') again();
      else if ((e.key === 'n' || e.key === 'N') && st.disc) random();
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
      for (let k = 0; k < speed; k++) { GL.step(S); if (performance.now() - t0 > 12) break; }
    }
    draw();
    if (++frame % 10 === 0) hud();
    requestAnimationFrame(loop);
  }

  const url = new URLSearchParams(location.search);
  buildUI();
  setPanel(innerWidth > 760);
  if (!url.has('id') || !loadID(url.get('id'))) { buildPresets(); if (DISC.length) loadPreset(DISC[0]); else random(); }
  if (url.has('debug')) window.__gl = { get st() { return st; }, get S() { return S; }, get rule() { return rule; }, textF, table, encodeID, decodeID, loadID, loadPreset, setMode, random, apply };
  requestAnimationFrame(loop);
})();
