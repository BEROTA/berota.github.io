// Particle Life + エネルギーと化学。2 次元の周期境界の箱で、粒子は半径 1 以内の相手とだけ相互作用する。
//  ・粒子の数は代謝モード以外では保存。変わるのは種類・結合・内部エネルギーだけ
//  ・力: 近すぎると反発（全粒子共通、作用反作用あり）+ 種類ごとの引力・斥力（非対称）+ 結合のばね（作用反作用あり）
//  ・モード: p.energy = 光と内部エネルギーを使う、p.chem = 種類が変わる反応と材料を使う、p.meta = 代謝
//    energy: 光を吸う種類に内部エネルギーがたまり、引力・斥力で動く仕事と結合にそれを使う。結合を通して分け合う
//            散逸 = 摩擦（Langevin）、代謝、結合が切れる・種類が崩れるときの発熱
//    chem:   種類 0 は材料。触れた相手（触媒）で種類が変わり、ときどき材料に崩れる（energy では飢えるほど崩れやすい）
//    meta:   触れた相手を消す（食べる）、触れた相手で種類が変わる、決まった間隔で別の粒子を生む、寿命で消える。
//            寿命は最後に食べてからの時間。粒子の数は S.N（上限 S.cap）。消える粒子は最後の粒子と入れ替えて詰める
(function (root) {
  'use strict';
  const MB = 3;   // 1 粒子あたりの結合の最大数（配列の幅）
  const STX = [0, 1, -1, 0, 1], STY = [0, 0, 1, 1, 1];   // 半分の近傍: 自分、右、左下、下、右下

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // 法則（種類どうしの関係）を乱数の種から作る。mat = 種類 0 を材料にする（反応のあるモード）
  // 材料: 化学エネルギー 0、結合しない。ほかの種類は材料を作り変えてできる
  // mat = true の乱数の引き方は以前の版と同じ（プリセットの法則を保つ）
  // 代謝: 生む間隔と寿命の段階（秒）。寿命 0 = なし
  const EVERY = [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20], LIFE = [0, 3, 4, 5, 6, 8, 10, 15, 20, 30, 60];
  // G > 1: 種類を G 個の系に分ける（systems を参照）。tpl = 系ごとの型の番号（省略で乱数）
  function makeRules(seed, K, mat = true, meta = false, G = 1, tpl = null) {
    const r = mulberry32(seed * 7919 + 13);
    const pick = (p) => r() < p;
    const f0 = mat ? 1 : 0;
    const A = [], bond = [], react = [], drain = [], eat = [];
    const spawn = new Array(K).fill(-1), every = new Array(K).fill(5), life = new Array(K).fill(0);
    for (let a = 0; a < K; a++) { A.push([]); bond.push(new Array(K).fill(false)); react.push([]); drain.push([]); eat.push(new Array(K).fill(false)); }
    for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) { A[a][b] = Math.round((r() * 2 - 1) * 10) / 10; react[a][b] = -1; drain[a][b] = false; }
    const maxdeg = mat ? [0] : [], eps = mat ? [0] : [], light = mat ? [0.2] : [];
    for (let a = f0; a < K; a++) {
      maxdeg.push([1, 2, 2, 3][Math.floor(r() * 4)]);
      eps.push(Math.round((0.3 + r() * 0.7) * 10) / 10);
      light.push(pick(0.4) ? 1 : 0);
    }
    // 光を吸う種類は 2 つ以上
    for (let need = Math.min(2, K - f0); light.slice(f0).filter((l) => l >= 1).length < need;) {
      const a = f0 + Math.floor(r() * (K - f0)); light[a] = 1;
    }
    for (let a = f0; a < K; a++) for (let b = a; b < K; b++) { const v = pick(0.45); bond[a][b] = v; bond[b][a] = v; }
    if (mat) {
      for (let c = 1; c < K; c++) if (pick(0.7)) react[0][c] = c;                       // 材料に触れて、自分と同じ種類に作り変える
      for (let a = 1; a < K; a++) for (let c = 1; c < K; c++) if (pick(0.08)) { let s = Math.floor(r() * K); if (s === a) s = 0; react[a][c] = s; }
    }
    for (let a = f0; a < K; a++) for (let b = f0; b < K; b++) if (a !== b && pick(0.1)) drain[a][b] = true;
    if (meta) {
      // 生む・消す・変える・寿命。生まれる種類には寿命を付けやすくする（増えすぎない）
      for (let a = 0; a < K; a++) if (pick(0.4)) { spawn[a] = Math.floor(r() * K); every[a] = [3, 5, 8, 12][Math.floor(r() * 4)]; }
      if (spawn.every((s) => s < 0)) { const a = Math.floor(r() * K); spawn[a] = (a + 1) % K; every[a] = 5; }
      for (let a = 0; a < K; a++) for (let b = 0; b < K; b++) if (a !== b && pick(0.15)) eat[a][b] = true;
      if (!eat.some((row) => row.some(Boolean))) { const a = Math.floor(r() * K); eat[a][(a + 1) % K] = true; }
      for (let a = 0; a < K; a++) for (let c = 0; c < K; c++) if (pick(0.06)) { let s = Math.floor(r() * K); if (s === a) s = (s + 1) % K; react[a][c] = s; }
      for (let a = 0; a < K; a++) if (spawn.includes(a) ? pick(0.8) : pick(0.3)) life[a] = [10, 20, 30, 60][Math.floor(r() * 4)];
    }
    const R = { seed, K, mat, A, bond, react, drain, maxdeg, eps, light, eat, spawn, every, life, G: 1, grp: new Array(K).fill(0), tpl: [] };
    if (mat) R.grp[0] = -1;
    if (G > 1) systems(R, G, tpl, meta);
    return R;
  }

  // ---------- グラデーション: 種類は 0〜1 の連続量（101 段階、t = 0..100）。結合なし ----------
  // ピーク k は位置 m/100、幅 SIG[s] のガウス分布。種類 t の粒子はピーク k の要素を割合 w_k(t)（合計 1）で持つ
  // 種類 a が種類 b から受ける引力・斥力: A[a][b] = Σ_k Σ_l w_k(a) P[k][l] w_l(b)。P = ピークどうしの引力・斥力
  const GQ = 101, NSIG = 60;
  const SIG = Array.from({ length: NSIG }, (_, i) => 0.01 * Math.pow(50, i / (NSIG - 1)));   // 幅 0.01〜0.5（対数で等間隔）
  function sigIndex(v) { let b = 0; for (let i = 1; i < NSIG; i++) if (Math.abs(Math.log(SIG[i] / v)) < Math.abs(Math.log(SIG[b] / v))) b = i; return b; }
  function makeGradRules(seed, np) {
    const r = mulberry32(seed * 7919 + 29), K = GQ, peaks = [], P = [];
    for (let k = 0; k < np; k++) peaks.push({ m: Math.round(100 * (k + 0.15 + 0.7 * r()) / np), s: sigIndex((0.25 + 0.35 * r()) / np) });   // 軸を np 等分した区間に 1 つずつ
    for (let k = 0; k < np; k++) { P.push([]); for (let l = 0; l < np; l++) P[k][l] = Math.round((r() * 2 - 1) * 10) / 10; }
    const R = {
      seed, K, grad: true, mat: false, peaks, P, A: [], bond: [], react: [], drain: [], eat: [],
      maxdeg: new Array(K).fill(0), eps: new Array(K).fill(0), light: new Array(K).fill(0),
      spawn: new Array(K).fill(-1), every: new Array(K).fill(5), life: new Array(K).fill(0), G: 1, grp: new Array(K).fill(0), tpl: [],
    };
    for (let a = 0; a < K; a++) { R.A.push(new Float32Array(K)); R.bond.push(new Array(K).fill(false)); R.react.push(new Array(K).fill(-1)); R.drain.push(new Array(K).fill(false)); R.eat.push(new Array(K).fill(false)); }
    gradTable(R);
    return R;
  }
  // ピークか P を変えたあとに、割合 R.w と表 R.A を作り直す。指数の最大を引いてから割る（どのピークからも遠い種類でも 0 で割らない）
  function gradTable(R) {
    const K = R.K, np = R.peaks.length, w = [];
    for (let t = 0; t < K; t++) {
      const x = t / (K - 1), e = R.peaks.map((p) => { const d = x - p.m / 100, s = SIG[p.s]; return -d * d / (2 * s * s); });
      const mx = Math.max(...e), g = e.map((v) => Math.exp(v - mx)), z = g.reduce((a, b) => a + b, 0);
      w.push(g.map((v) => v / z));
    }
    for (let b = 0; b < K; b++) {
      const v = new Array(np).fill(0);
      for (let k = 0; k < np; k++) for (let l = 0; l < np; l++) v[k] += R.P[k][l] * w[b][l];
      for (let a = 0; a < K; a++) { let f = 0; for (let k = 0; k < np; k++) f += w[a][k] * v[k]; R.A[a][b] = Math.abs(f) < 1e-3 ? 0 : f; }
    }
    R.w = w;
  }

  // ---------- 式: 利用者が書いた式を読む（eval は使わない。ID から読んだ式でも安全）----------
  // 使えるもの: 数、vars の名前（大文字と小文字は別）、+ - * / ^、かっこ、pi、e、FUN の関数。かけ算の * は省略可（2A、2pi r）
  const FUN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, log: Math.log, sqrt: Math.sqrt, abs: Math.abs, tanh: Math.tanh, min: Math.min, max: Math.max, pow: Math.pow, sign: Math.sign };
  function compile(src, vars) {
    // 字句: 数、名前、記号。空白は区切りだけ（2pi r = 2 × pi × r）
    const str = String(src), tk = [];
    const fail = (m) => { throw new Error(m); };
    for (let p = 0; p < str.length;) {
      const c = str[p];
      if (/\s/.test(c)) { p++; continue; }
      const num = /^(\d+\.?\d*|\.\d+)/.exec(str.slice(p)), id = /^[A-Za-z_]+/.exec(str.slice(p));
      if (num) { tk.push({ k: 'n', v: +num[0], p }); p += num[0].length; }
      else if (id) { tk.push({ k: 'i', v: id[0], p }); p += id[0].length; }
      else if ('+-*/^(),'.includes(c)) { tk.push({ k: c, p }); p++; }
      else fail(`${p + 1} 文字目の「${c}」は使えません`);
    }
    if (!tk.length) fail('式が空です');
    let i = 0;
    const kind = () => (tk[i] ? tk[i].k : '');
    const bad = () => fail(tk[i] ? `${tk[i].p + 1} 文字目の「${tk[i].k === 'i' ? tk[i].v : tk[i].k === 'n' ? tk[i].v : tk[i].k}」は使えません` : '式が途中で終わっています');
    function expr() {
      let f = term();
      while (kind() === '+' || kind() === '-') { const op = tk[i++].k, a = f, b = term(); f = op === '+' ? (v) => a(v) + b(v) : (v) => a(v) - b(v); }
      return f;
    }
    function term() {
      let f = unary();
      for (;;) {
        const c = kind();
        if (c === '*' || c === '/') { i++; const a = f, b = unary(); f = c === '*' ? (v) => a(v) * b(v) : (v) => a(v) / b(v); }
        else if (c === 'n' || c === 'i' || c === '(') { const a = f, b = unary(); f = (v) => a(v) * b(v); }   // 2A、2(A+a)、2pi r
        else return f;
      }
    }
    function unary() {
      if (kind() === '-') { i++; const g = unary(); return (v) => -g(v); }
      if (kind() === '+') { i++; return unary(); }
      const b = atom();
      if (kind() === '^') { i++; const x = unary(); return (v) => Math.pow(b(v), x(v)); }
      return b;
    }
    function close() { if (kind() !== ')') { if (!tk[i]) fail('かっこが閉じていません'); bad(); } i++; }
    function atom() {
      const t = tk[i];
      if (!t) fail('式が途中で終わっています');
      if (t.k === '(') { i++; const f = expr(); close(); return f; }
      if (t.k === 'n') { i++; const x = t.v; return () => x; }
      if (t.k !== 'i') bad();
      const name = t.v; i++;
      if (vars.includes(name)) return (v) => v[name];
      if (name === 'pi') return () => Math.PI;
      if (name === 'e') return () => Math.E;
      if (FUN[name]) {
        if (kind() !== '(') fail(`${name} のあとに ( を書いてください`);
        i++; const args = [expr()];
        while (kind() === ',') { i++; args.push(expr()); }
        close();
        const fn = FUN[name];
        return args.length === 1 ? (v) => fn(args[0](v)) : (v) => fn(...args.map((g) => g(v)));
      }
      fail(`「${name}」は使えません。使える名前: ${vars.join('、')}、pi、e、${Object.keys(FUN).join(' ')}。かけ算は ${vars[0]}*${vars[vars.length - 1]} か ${vars[0]} ${vars[vars.length - 1]} と書く`);
    }
    const f = expr();
    if (i < tk.length) bad();
    return f;
  }

  // ---------- スコア: 粒子ごとに 0〜1 のスコア（101 段階、t = 0..100）。結合なし ----------
  // 粒子が相手から受ける力 = 式 f.f（x = 自分のスコア、s = 相手のスコア。正 = 斥力、負 = 引力）× 減衰 f.dec（r = 距離）
  // r_min より近いと共通の反発だけ、r_max より遠いと力はない
  // 力の表は最大の絶対値を 1、減衰は r = 0.3〜r_max での最大の絶対値を 1 にそろえ（r_min を変えてもほかの距離の力は同じ）、強さ k をかける
  // r < 0.3 の減衰は ±GCAP まで（1/r などが r = 0 で無限大になるため）
  const NGT = 512, GCAP = 10;
  function makeScoreRules(f, k, rmax = 1, rmin = DEFAULTS.sigma) {
    const K = GQ;
    const R = {
      seed: 1, K, score: true, mat: false, f: Object.assign({}, f), k, rmax, rmin, A: [], gtab: new Float32Array(NGT + 1), bad: 0, bond: [], react: [], drain: [], eat: [],
      maxdeg: new Array(K).fill(0), eps: new Array(K).fill(0), light: new Array(K).fill(0),
      spawn: new Array(K).fill(-1), every: new Array(K).fill(5), life: new Array(K).fill(0), G: 1, grp: new Array(K).fill(0), tpl: [],
    };
    for (let a = 0; a < K; a++) { R.A.push(new Float32Array(K)); R.bond.push(new Array(K).fill(false)); R.react.push(new Array(K).fill(-1)); R.drain.push(new Array(K).fill(false)); R.eat.push(new Array(K).fill(false)); }
    scoreTable(R);
    return R;
  }
  // 式から表を作り直す。式が読めなければ例外。計算できない値（0 で割るなど）は 0 にして R.bad に数える
  function scoreTable(R) {
    const fs = compile(R.f.f, ['x', 's']), dec = compile(R.f.dec, ['r']);
    const K = R.K, F = R.A, rm = R.rmax; let mx = 0, bad = 0;
    // F[i][j] = スコア i の粒子がスコア j の粒子へ近づく強さ（step の向き。式の正 = 斥力なので符号を反対にする）
    for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) {
      let v = fs({ x: i / (K - 1), s: j / (K - 1) });
      if (!Number.isFinite(v)) { v = 0; bad++; }
      F[i][j] = -v; mx = Math.max(mx, Math.abs(v));
    }
    const G = R.gtab; let gm = 0;
    for (let q = 0; q <= NGT; q++) {
      const r = (q + 0.5) / NGT * rm;
      let g = r < Math.min(R.rmin, DEFAULTS.sigma) ? 0 : dec({ r });
      if (!Number.isFinite(g)) { g = 0; bad++; }
      G[q] = g; if (r >= DEFAULTS.sigma) gm = Math.max(gm, Math.abs(g));
    }
    const s = mx > 0 ? R.k / mx : 0;
    for (let i = 0; i < K; i++) for (let j = 0; j < K; j++) F[i][j] *= s;
    if (gm > 0) for (let q = 0; q <= NGT; q++) G[q] = Math.max(-GCAP, Math.min(GCAP, G[q] / gm));
    R.bad = bad; R.fmax = mx;
  }

  // ---------- 系: 種類のまとまり。系ごとに体のつくりの型を 1 つ持つ ----------
  // 同じ系の種類どうしだけが結合する（1 つの系 = 1 種類の生き物）。系どうしの引力・斥力は系の組ごとに 1 つの値。
  // 反応・生む は系の中だけ、エネルギーを奪う・消す は系の間だけ。材料（mat の種類 0）はどの系にも属さない
  const TPL = ['細胞', '鎖', '群れ', 'はしご', '枝'];
  // 型: m = その系の種類の番号（2 個以上）、v(lo, hi) = 0.1 刻みの乱数。結合・結合数・系の中の引力と斥力を決める
  const BODY = [
    // 細胞: 核（m[0]、結合数 2）がほかの種類に引かれて中へ入り、ほかの種類（m[1] 以降）は核から少し離れて結合し、核を囲む
    (R, m, v) => {
      const mem = m[0], core = m.slice(1);   // mem = 核、core = 囲む種類
      R.bond[mem][mem] = true; R.maxdeg[mem] = 2; R.A[mem][mem] = v(-0.3, 0);
      for (const c of core) {
        R.A[mem][c] = v(0.3, 0.6); R.A[c][mem] = v(-0.4, -0.2); R.maxdeg[c] = 3;
        for (const d of core) {
          R.bond[c][d] = true;
          if (d === c) R.A[c][c] = v(0.2, 0.5);
          else if (d > c) { R.A[c][d] = v(0.2, 0.5); R.A[d][c] = Math.max(0.1, Math.min(0.6, Math.round((R.A[c][d] + v(-0.2, 0.2)) * 10) / 10)); }
        }
      }
    },
    // 鎖: m[0] → m[1] → … → m[0] の順で隣の種類と結合（全部 結合数 2）。隣の種類に引かれ、同じ種類どうしは離れる
    (R, m, v) => {
      const n = m.length;
      for (const a of m) for (const b of m) R.A[a][b] = v(-0.3, 0);
      for (let i = 0; i < n; i++) {
        const a = m[i], b = m[(i + 1) % n];
        R.maxdeg[a] = 2; R.bond[a][b] = R.bond[b][a] = true;
        R.A[a][b] = v(0.1, 0.4); R.A[b][a] = v(0.1, 0.4); R.A[a][a] = v(-0.6, -0.3);
      }
    },
    // 群れ: 頭（m[0], m[2], …）と尾（その次）が 1 本で組になる。頭は尾を追い、尾は頭から逃げるので組が泳ぐ。頭どうしは集まる
    (R, m, v) => {
      const heads = m.filter((_, i) => i % 2 === 0);
      for (const a of heads) for (const b of heads) R.A[a][b] = v(0.2, 0.5);
      for (let i = 0; i + 1 < m.length; i += 2) {
        const h = m[i], t = m[i + 1];
        R.bond[h][t] = R.bond[t][h] = true;
        R.A[h][t] = v(0.8, 1); R.A[t][h] = v(-0.5, -0.2); R.A[t][t] = v(-0.3, 0);
      }
    },
    // はしご: 偶数番目と奇数番目の種類が交互に結合（結合数 3）。同じ組どうしは離れるので 2 本の列が並ぶ帯になる
    (R, m, v) => {
      m.forEach((a, i) => { R.maxdeg[a] = 3; m.forEach((b, j) => {
        if ((i + j) % 2) { R.bond[a][b] = true; R.A[a][b] = v(0.5, 0.9); } else R.A[a][b] = v(-0.6, -0.2);
      }); });
    },
    // 枝: 節（偶数番目、結合数 3）と糸（奇数番目、結合数 2）が結合。節どうし・糸どうしは離れるので枝分かれする
    (R, m, v) => {
      m.forEach((a, i) => { R.maxdeg[a] = i % 2 ? 2 : 3; m.forEach((b, j) => {
        if ((i + j) % 2) { R.bond[a][b] = true; R.A[a][b] = v(0.2, 0.6); } else R.A[a][b] = v(-0.4, -0.1);
      }); });
    },
  ];
  function shuffle(a, r) { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  function systems(R, G, tplIn, meta) {
    const K = R.K, f0 = R.mat ? 1 : 0, M = K - f0;
    G = Math.max(1, Math.min(G, Math.floor(M / 2)));
    if (G < 2) return;
    const r = mulberry32(R.seed * 104729 + K * 977 + G * 31 + 7);
    const val = (rr) => (lo, hi) => Math.round((lo + rr() * (hi - lo)) * 10) / 10;
    const mem = Array.from({ length: G }, () => []);
    for (let q = 0; q < M; q++) { const g = Math.floor(q * G / M); R.grp[f0 + q] = g; mem[g].push(f0 + q); }
    const pool = shuffle(TPL.map((_, k) => k), r);            // 系ごとに違う型（足りなければくり返す）
    R.G = G;
    R.tpl = mem.map((_, g) => (tplIn && tplIn[g] >= 0 && tplIn[g] < TPL.length ? tplIn[g] : pool[g % pool.length]));
    // 系の間: 系の組ごとの値 + 種類ごとの小さなずれ。結合しない
    const gv = Array.from({ length: G }, () => new Array(G).fill(0));
    for (let a = 0; a < G; a++) for (let b = a + 1; b < G; b++) gv[a][b] = gv[b][a] = [-0.4, -0.3, -0.2, -0.1, 0.1][Math.floor(r() * 5)];   // 系の組で同じ値（追いかけ合わない）
    const vr = val(r);
    for (let a = f0; a < K; a++) for (let b = f0; b < K; b++) {
      const ga = R.grp[a], gb = R.grp[b];
      if (ga === gb) { R.A[a][b] = 0; R.bond[a][b] = false; continue; }
      R.A[a][b] = Math.max(-1, Math.min(1, Math.round((gv[ga][gb] + vr(-0.1, 0.1)) * 10) / 10));
      R.bond[a][b] = false;
    }
    // 系の中: 型ごと（系の番号・型・種類の数だけで決まる乱数。ほかの系の型を変えても変わらない）
    mem.forEach((m, g) => {
      for (const a of m) R.maxdeg[a] = 1;
      BODY[R.tpl[g]](R, m, val(mulberry32(R.seed * 7907 + g * 131 + R.tpl[g] * 17 + m.length)));
    });
    for (const m of mem) if (!m.some((a) => R.light[a] >= 1)) R.light[m[Math.floor(r() * m.length)]] = 1;   // 各系に光を吸う種類
    for (let a = 0; a < K; a++) for (let c = 0; c < K; c++) {
      const s = R.react[a][c];
      if (R.mat && a === 0) continue;                                   // 材料は触れた相手の種類になる
      if (s >= 0 && !(R.mat && s === 0) && (R.grp[s] !== R.grp[a] || R.grp[c] !== R.grp[a])) R.react[a][c] = -1;
      if (R.grp[a] === R.grp[c]) R.drain[a][c] = false;
    }
    if (meta) for (let a = f0; a < K; a++) {
      const m = mem[R.grp[a]];
      if (R.spawn[a] >= 0 && R.grp[R.spawn[a]] !== R.grp[a]) R.spawn[a] = m[Math.floor(r() * m.length)];
      for (const b of m) R.eat[a][b] = false;
    }
  }

  const DEFAULTS = {
    dt: 0.02, mu: 6, T: 0.006, F0: 12, Fc: 12, sigma: 0.3,
    kb: 30, L0: 0.4, Lbreak: 1.0, rContact: 0.5,
    Ea: 0.6, kOff: 0.01, kStarve: 0.4, kappa: 2, kDrain: 1.5, kReact: 0.6, kDecay: 0.03,
    gamma: 0.15, cW: 0.05, UMAX: 4, UH: 0.3,
    light: 1, lightMode: 'spots', energy: true, chem: true,
    meta: false, kEat: 1, kMeta: 0.3,
  };

  function create(opts) {
    const N = opts.N, C = Math.max(N, opts.cap || N), W = opts.W, H = opts.H, rules = opts.rules, rnd = mulberry32(opts.seed || 1);
    const GW = Math.floor(W), GH = Math.floor(H);
    const S = {
      N, cap: C, W, H, GW, GH, rules, rnd, p: Object.assign({}, DEFAULTS, opts.p || {}), time: 0,
      x: new Float32Array(C), y: new Float32Array(C), vx: new Float32Array(C), vy: new Float32Array(C),
      fx: new Float32Array(C), fy: new Float32Array(C), bx: new Float32Array(C), by: new Float32Array(C), t: new Uint8Array(C), u: new Float32Array(C),
      age: new Float32Array(C), clk: new Float32Array(C), dead: new Uint8Array(C), kills: [], births: [],
      bonds: new Int32Array(C * MB).fill(-1), deg: new Uint8Array(C),
      cellStart: new Int32Array(GW * GH + 1), cellOf: new Int32Array(C), order: new Int32Array(C),
      lightGrid: new Float32Array(GW * GH), spots: [],
      flow: { light: 0, heat: 0 }, events: { bond: 0, unbond: 0, react: 0, decay: 0, eat: 0, born: 0, died: 0 },
      push: null,
    };
    for (let i = 0; i < N; i++) {
      const q = Math.floor(rnd() * rules.K);
      S.x[i] = rnd() * W; S.y[i] = rnd() * H; S.t[i] = q; S.u[i] = 0.5 + rnd();
      if (!S.p.energy) S.u[i] = 1;
      S.age[i] = rnd() * rules.life[q]; S.clk[i] = rnd() * rules.every[q];   // 寿命と生む時刻をずらす
    }
    for (let q = 0; q < 3; q++) S.spots.push({ x: rnd() * W, y: rnd() * H, a: rnd() * 2 * Math.PI, s: 0.25 + 0.2 * rnd() });
    return S;
  }

  // ---------- light: 外からのエネルギー ----------
  function updateLight(S) {
    const { GW, GH, W, H, p } = S, L = S.lightGrid, I0 = p.light;
    if (p.lightMode !== 'random') S._lightKey = null;
    if (p.lightMode === 'uniform') { L.fill(0.6 * I0); return; }
    if (p.lightMode === 'daynight') { L.fill(I0 * Math.max(0, Math.sin(2 * Math.PI * S.time / 60)) * 1.2); return; }
    // random: 止まった明るい場所が 6 つ（大きさはばらばら、最初からで変わる）。spots: 3 つの明るい場所がゆっくり動く
    const fixed = p.lightMode === 'random';
    if (fixed && S._lightKey === I0) return;
    if (fixed) S._lightKey = I0;
    if (fixed && !S.rspots) {
      S.rspots = [];
      for (let q = 0; q < 6; q++) S.rspots.push({ x: S.rnd() * W, y: S.rnd() * H, k: 0.1 + 0.18 * S.rnd() });
    }
    const list = fixed ? S.rspots : S.spots, base = Math.min(W, H);
    if (!fixed) for (const s of S.spots) {
      s.a += (S.rnd() - 0.5) * 0.02;
      s.x = (s.x + Math.cos(s.a) * s.s * p.dt + W) % W; s.y = (s.y + Math.sin(s.a) * s.s * p.dt + H) % H;
    }
    // 明るい場所は縁の幅 0.6 の円。半径は √2σ（ガウス分布 σ と同じ全光量）
    for (const s of list) s.R = Math.SQRT2 * base * (s.k || 0.22);
    for (let gy = 0; gy < GH; gy++) for (let gx = 0; gx < GW; gx++) {
      let v = 0.08;
      for (const s of list) {
        let dx = Math.abs(gx + 0.5 - s.x), dy = Math.abs(gy + 0.5 - s.y);
        if (dx > W / 2) dx = W - dx; if (dy > H / 2) dy = H - dy;
        v += 1 / (1 + Math.exp((Math.sqrt(dx * dx + dy * dy) - s.R) / 0.6));
      }
      L[gy * GW + gx] = I0 * Math.min(1.2, v);
    }
  }
  const lightAt = (S, x, y) => S.lightGrid[Math.min(S.GH - 1, y | 0) * S.GW + Math.min(S.GW - 1, x | 0)];

  // ---------- spatial grid (cell size >= 相互作用の半径 rc。GW × GH は rc = 1 のときのマスの数で、光の表にも使う) ----------
  function buildGrid(S, GW, GH) {
    const { N, W, H, x, y, cellStart, cellOf, order } = S, sx = GW / W, sy = GH / H;
    cellStart.fill(0);
    for (let i = 0; i < N; i++) { const c = Math.min(GH - 1, (y[i] * sy) | 0) * GW + Math.min(GW - 1, (x[i] * sx) | 0); cellOf[i] = c; cellStart[c + 1]++; }
    for (let c = 0; c < GW * GH; c++) cellStart[c + 1] += cellStart[c];
    const fill = S._fill && S._fill.length >= GW * GH ? S._fill : (S._fill = new Int32Array(GW * GH));
    fill.set(cellStart.subarray(0, GW * GH));
    for (let i = 0; i < N; i++) order[fill[cellOf[i]]++] = i;
  }

  // ---------- bonds ----------
  function bonded(S, i, j) { const b = S.bonds, o = i * MB; return b[o] === j || b[o + 1] === j || b[o + 2] === j; }
  function addBond(S, i, j) {
    const b = S.bonds;
    for (let q = 0; q < MB; q++) if (b[i * MB + q] < 0) { b[i * MB + q] = j; break; }
    for (let q = 0; q < MB; q++) if (b[j * MB + q] < 0) { b[j * MB + q] = i; break; }
    S.deg[i]++; S.deg[j]++; S.events.bond++;
  }
  function removeBond(S, i, j) {
    const b = S.bonds;
    for (let q = 0; q < MB; q++) if (b[i * MB + q] === j) { b[i * MB + q] = -1; break; }
    for (let q = 0; q < MB; q++) if (b[j * MB + q] === i) { b[j * MB + q] = -1; break; }
    S.deg[i]--; S.deg[j]--; S.events.unbond++;
    if (S.p.energy) S.flow.heat += S.p.Ea;                   // 結合にためたエネルギーは熱になる
  }
  function setType(S, i, s) {
    const R = S.rules;
    S.t[i] = s;
    if (S.p.meta) { S.age[i] = 0; S.clk[i] = R.every[s]; }   // 新しい種類として生まれ直す
    for (let q = 0; q < MB && S.deg[i] > R.maxdeg[s]; q++) { const j = S.bonds[i * MB + q]; if (j >= 0) removeBond(S, i, j); }
    for (let q = 0; q < MB; q++) { const j = S.bonds[i * MB + q]; if (j >= 0 && !R.bond[s][S.t[j]]) removeBond(S, i, j); }
  }
  // 法則を書き換えたあと: 許されなくなった結合と、結合数を超えた結合を切る
  function sweep(S) {
    const R = S.rules, b = S.bonds, t = S.t;
    for (let i = 0; i < S.N; i++) {
      for (let q = 0; q < MB; q++) { const j = b[i * MB + q]; if (j >= 0 && !R.bond[t[i]][t[j]]) removeBond(S, i, j); }
      for (let q = 0; q < MB && S.deg[i] > R.maxdeg[t[i]]; q++) { const j = b[i * MB + q]; if (j >= 0) removeBond(S, i, j); }
    }
  }

  // ---------- 代謝: 生まれる・消える ----------
  function die(S, i) { if (!S.dead[i]) { S.dead[i] = 1; S.kills.push(i); } }
  // i を消し、最後の粒子を i に移して詰める（結合の相手の番号も書き換える）
  function removeParticle(S, i) {
    const b = S.bonds;
    for (let q = 0; q < MB; q++) { const j = b[i * MB + q]; if (j >= 0) removeBond(S, i, j); }
    const last = --S.N;
    if (i !== last) {
      S.x[i] = S.x[last]; S.y[i] = S.y[last]; S.vx[i] = S.vx[last]; S.vy[i] = S.vy[last];
      S.t[i] = S.t[last]; S.u[i] = S.u[last]; S.age[i] = S.age[last]; S.clk[i] = S.clk[last]; S.deg[i] = S.deg[last];
      for (let q = 0; q < MB; q++) {
        const j = b[last * MB + q]; b[i * MB + q] = j; b[last * MB + q] = -1;
        if (j >= 0) for (let r = 0; r < MB; r++) if (b[j * MB + r] === last) { b[j * MB + r] = i; break; }
      }
    }
    S.deg[last] = 0; S.dead[i] = 0; S.dead[last] = 0;
    S.events.died++;
  }
  function addParticle(S, from, s) {
    if (S.N >= S.cap) return;
    const j = S.N++, a = S.rnd() * 2 * Math.PI, d = 0.55 + 0.2 * S.rnd();   // 親に触れない距離
    S.x[j] = (S.x[from] + d * Math.cos(a) + S.W) % S.W; S.y[j] = (S.y[from] + d * Math.sin(a) + S.H) % S.H;
    S.vx[j] = S.vx[from]; S.vy[j] = S.vy[from]; S.t[j] = s; S.u[j] = 1;
    S.age[j] = 0; S.clk[j] = S.rules.every[s]; S.deg[j] = 0; S.dead[j] = 0;
    for (let q = 0; q < MB; q++) S.bonds[j * MB + q] = -1;
    S.events.born++;
  }
  // 1 ステップの最後に: 先に生まれる粒子を末尾に足し、消える粒子を番号の大きい順に詰める
  function settle(S) {
    const B = S.births;
    for (let q = 0; q < B.length; q += 2) addParticle(S, B[q], B[q + 1]);
    B.length = 0;
    if (S.kills.length) { S.kills.sort((a, b) => b - a); for (const i of S.kills) removeParticle(S, i); S.kills.length = 0; }
  }

  // ---------- one time step ----------
  function step(S) {
    const { N, W, H, x, y, vx, vy, fx, fy, t, u, bonds, p, rnd } = S, R = S.rules;
    const dt = p.dt, hw = W / 2, hh = H / 2, sig = R.score ? R.rmin : p.sigma, UH = p.UH, UMAX = p.UMAX, EN = p.energy, CH = p.chem, ME = p.meta;
    if (EN) updateLight(S);
    // 相互作用の半径: スコアは r_max と r_min の大きい方（周期境界で同じ組を 2 回数えないよう、短い辺の 1/3 まで）、ほかは 1
    const rc = R.score ? Math.min(Math.max(R.rmax, R.rmin), W / 3, H / 3) : 1, cs = Math.max(1, rc), GW = Math.floor(W / cs), GH = Math.floor(H / cs);
    buildGrid(S, GW, GH);
    fx.fill(0); fy.fill(0);
    let heat = 0, gain = 0;

    // 光の吸収、代謝、材料への崩壊
    if (EN || CH) for (let i = 0; i < N; i++) {
      if (EN) {
        const g = Math.min(R.light[t[i]] * lightAt(S, x[i], y[i]) * dt, UMAX - u[i]);
        if (g > 0) { u[i] += g; gain += g; }
        const m = p.gamma * u[i] * dt; u[i] -= m; heat += m;
        if (u[i] < 1e-9) { heat += u[i]; u[i] = 0; }            // 非正規化数で計算が遅くなるのを防ぐ
      }
      if (CH && t[i] !== 0 && rnd() < p.kDecay * dt * (EN ? UH / (u[i] + UH) : 0.5)) {
        if (EN) heat += R.eps[t[i]];
        setType(S, i, 0); S.events.decay++;
      }
    }

    // 代謝: 寿命で消える、決まった間隔で生む（実際に足し引きするのはステップの最後）
    if (ME) {
      const age = S.age, clk = S.clk;
      for (let i = 0; i < N; i++) {
        const q = t[i], L = R.life[q];
        age[i] += dt;
        if (L > 0 && age[i] > L) { die(S, i); continue; }
        if (R.spawn[q] >= 0 && (clk[i] -= dt) <= 0) { clk[i] = Math.max(clk[i] + R.every[q], 0.5 * R.every[q]); S.births.push(i, R.spawn[q]); }
      }
    }

    // 近くの粒子との相互作用（半径 rc 以内）。各組を 1 回だけ調べ、両方の粒子に力を足す
    // マス (cx, cy) と、自分 + 右・左下・下・右下の 4 マスの組（周期境界は座標をずらして扱う）
    const { cellStart, order } = S, BX0 = S.bx, BY0 = S.by, A = R.A, Fc = p.Fc, F0 = p.F0, rC2 = p.rContact * p.rContact, w1 = 1 / (1 - sig), rc2 = rc * rc;
    const GT = R.gtab || null, NG = GT ? (GT.length - 1) / R.rmax : 0;   // スコア: 距離の形は表（減衰の式、r = 0〜r_max）、ほかは三角形
    const act = S._act && S._act.length >= N ? S._act : (S._act = new Float32Array(S.cap));
    for (let i = 0; i < N; i++) act[i] = EN ? u[i] / (u[i] + UH) : 1;
    BX0.fill(0); BY0.fill(0);
    for (let cy = 0; cy < GH; cy++) for (let cx = 0; cx < GW; cx++) {
      const c0 = cy * GW + cx, s0 = cellStart[c0], e0 = cellStart[c0 + 1];
      if (s0 === e0) continue;
      for (let k = 0; k < 5; k++) {
        let nx = cx + STX[k], ny = cy + STY[k], sx = 0, sy = 0;
        if (nx >= GW) { nx -= GW; sx = W; } else if (nx < 0) { nx += GW; sx = -W; }
        if (ny >= GH) { ny -= GH; sy = H; }
        const c1 = ny * GW + nx, e1 = cellStart[c1 + 1];
        for (let q = s0; q < e0; q++) {
          const i = order[q], xi = x[i] - sx, yi = y[i] - sy;
          for (let q2 = k === 0 ? q + 1 : cellStart[c1]; q2 < e1; q2++) {
            const j = order[q2];
            const dx = x[j] - xi, dy = y[j] - yi, r2 = dx * dx + dy * dy;
            if (r2 >= rc2 || r2 < 1e-10) continue;
            const r = Math.sqrt(r2), ex = dx / r, ey = dy / r;
            if (r < sig) { const f = Fc * (r / sig - 1); fx[i] += f * ex; fy[i] += f * ey; fx[j] -= f * ex; fy[j] -= f * ey; }   // 共通の反発
            else {
              const ti = t[i], tj = t[j], ki = A[ti][tj], kj = A[tj][ti];
              if (ki !== 0 || kj !== 0) {
                const sh = GT ? F0 * GT[(r * NG) | 0] : F0 * (1 - Math.abs(2 * r - 1 - sig) * w1);
                if (ki !== 0) { const f = act[i] * ki * sh; BX0[i] += f * ex; BY0[i] += f * ey; }
                if (kj !== 0) { const f = act[j] * kj * sh; BX0[j] -= f * ex; BY0[j] -= f * ey; }
              }
            }
            if (r2 < rC2) contact(S, i, j, dt);
          }
        }
      }
    }

    // 結合: ばね、エネルギーの分け合い、切断
    const kFree = p.kOff + 0.25 * p.kStarve;                     // energy なし: 内部エネルギーが平均的なときと同じ切れやすさ
    for (let i = 0; i < N; i++) {
      for (let q = 0; q < MB; q++) {
        const j = bonds[i * MB + q]; if (j < i) continue;
        let dx = x[j] - x[i], dy = y[j] - y[i];
        if (dx > hw) dx -= W; else if (dx < -hw) dx += W;
        if (dy > hh) dy -= H; else if (dy < -hh) dy += H;
        const r = Math.sqrt(dx * dx + dy * dy) || 1e-6;
        const kOff = EN ? p.kOff + p.kStarve * (1 - 0.5 * (u[i] / (u[i] + UH) + u[j] / (u[j] + UH))) : kFree;
        if (r > p.Lbreak || rnd() < kOff * dt) { removeBond(S, i, j); continue; }
        const f = p.kb * (r - p.L0), ex = dx / r, ey = dy / r;
        fx[i] += f * ex; fy[i] += f * ey; fx[j] -= f * ex; fy[j] -= f * ey;
        if (EN) { const du = p.kappa * (u[j] - u[i]) * dt * 0.5; u[i] += du; u[j] -= du; }
      }
    }

    // 外からかき混ぜる力（マウス）
    if (S.push) {
      const P = S.push;
      for (let i = 0; i < N; i++) {
        let dx = x[i] - P.x, dy = y[i] - P.y;
        if (dx > hw) dx -= W; else if (dx < -hw) dx += W;
        if (dy > hh) dy -= H; else if (dy < -hh) dy += H;
        const d2 = dx * dx + dy * dy; if (d2 > P.r * P.r) continue;
        const w = 1 - Math.sqrt(d2) / P.r; fx[i] += P.vx * w * 6; fy[i] += P.vy * w * 6;
      }
    }

    // 運動: 力 → 摩擦と熱ゆらぎ（Ornstein–Uhlenbeck の厳密解）
    // energy: 能動的な力の仕事（運動エネルギーの増加分）は内部エネルギーから払う。cW = 仕事 1 あたりの内部エネルギー。
    // 足りなければ力が弱まる。動きに逆らう向きの力はブレーキで、運動エネルギーが熱になる
    const damp = Math.exp(-p.mu * dt), ns = Math.sqrt(p.T * (1 - damp * damp)), BX = S.bx, BY = S.by;
    for (let i = 0; i < N; i++) {
      let bx = BX[i], by = BY[i];
      let a = vx[i] + (fx[i] + bx) * dt, b = vy[i] + (fy[i] + by) * dt;
      if (EN) {
        let w = (bx * (vx[i] + a) + by * (vy[i] + b)) * 0.5 * dt * p.cW;
        if (w > u[i]) {
          const s = u[i] / w; bx *= s; by *= s;
          a = vx[i] + (fx[i] + bx) * dt; b = vy[i] + (fy[i] + by) * dt;
          w = (bx * (vx[i] + a) + by * (vy[i] + b)) * 0.5 * dt * p.cW;
        }
        if (w > 0) u[i] = Math.max(0, u[i] - w); else heat -= w;
        const k0 = a * a + b * b;
        a = a * damp + ns * gauss(rnd); b = b * damp + ns * gauss(rnd);
        heat += 0.5 * (k0 - (a * a + b * b)) * p.cW;   // 摩擦で熱になった運動エネルギー
      } else {
        a = a * damp + ns * gauss(rnd); b = b * damp + ns * gauss(rnd);
      }
      if (a < 1e-20 && a > -1e-20) a = 0;              // 温度 0 で速度が非正規化数になるのを防ぐ
      if (b < 1e-20 && b > -1e-20) b = 0;
      vx[i] = a; vy[i] = b;
      let nx = x[i] + a * dt, ny = y[i] + b * dt;
      if (nx < 0) nx += W; else if (nx >= W) nx -= W;
      if (ny < 0) ny += H; else if (ny >= H) ny -= H;
      x[i] = nx; y[i] = ny;
    }
    S.flow.light += gain; S.flow.heat += heat;
    if (ME) settle(S);
    S.time += dt;
  }
  function gauss(rnd) { let s = 0; for (let k = 0; k < 4; k++) s += rnd(); return (s - 2) * 1.7320508; }

  // 触れ合った 2 粒子（距離 < rContact）: エネルギーを奪う、触媒で種類が変わる、結合する
  function contact(S, i, j, dt) {
    const R = S.rules, p = S.p, t = S.t, u = S.u;
    const ti = t[i], tj = t[j];
    if (p.meta) {
      // 食べる: 触れた相手を消し、食べた側の寿命は始めから
      if (S.dead[i] || S.dead[j]) return;
      if (R.eat[ti][tj] && S.rnd() < p.kEat * dt) { die(S, j); S.age[i] = 0; S.events.eat++; return; }
      if (R.eat[tj][ti] && S.rnd() < p.kEat * dt) { die(S, i); S.age[j] = 0; S.events.eat++; return; }
    }
    if (p.energy) {
      if (R.drain[ti][tj] && u[j] > 0) { const d = Math.min(u[j], p.kDrain * dt, p.UMAX - u[i]); u[j] -= d; u[i] += d; }
      if (R.drain[tj][ti] && u[i] > 0) { const d = Math.min(u[i], p.kDrain * dt, p.UMAX - u[j]); u[i] -= d; u[j] += d; }
    }
    if (p.chem || p.meta) { react(S, i, j, ti, tj, dt); react(S, j, i, tj, ti, dt); }
    const a = t[i], b = t[j];
    if (R.bond[a][b] && S.deg[i] < R.maxdeg[a] && S.deg[j] < R.maxdeg[b] && !bonded(S, i, j)) {
      if (!p.energy) addBond(S, i, j);
      else if (u[i] + u[j] >= p.Ea) { const f = p.Ea / (u[i] + u[j]); u[i] -= u[i] * f; u[j] -= u[j] * f; addBond(S, i, j); }
    }
  }
  // i が触媒 c に触れて種類 s に変わる。energy: 化学エネルギーが上がる分は 2 粒子の内部エネルギーから払い、下がる分は i が受け取る
  function react(S, i, c, ti, tc, dt) {
    const R = S.rules, s = R.react[ti][tc], u = S.u;
    if (s < 0 || S.t[i] !== ti || S.rnd() >= (S.p.meta ? S.p.kMeta : S.p.kReact) * dt) return;
    if (S.p.energy) {
      const dE = R.eps[s] - R.eps[ti];
      if (dE > 0) { const tot = u[i] + u[c]; if (tot < dE) return; const f = dE / tot; u[i] -= u[i] * f; u[c] -= u[c] * f; }
      else { const g = Math.min(-dE, S.p.UMAX - u[i]); u[i] += g; S.flow.heat += -dE - g; }
    }
    setType(S, i, s); S.events.react++;
  }

  // つながった粒子のかたまり（結合でつながる成分）
  function clusters(S) {
    const { N, bonds } = S, par = S._par && S._par.length >= N ? S._par : (S._par = new Int32Array(S.cap));
    for (let i = 0; i < N; i++) par[i] = i;
    const find = (a) => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (let i = 0; i < N; i++) for (let q = 0; q < MB; q++) { const j = bonds[i * MB + q]; if (j > i) { const a = find(i), b = find(j); if (a !== b) par[a] = b; } }
    const size = new Int32Array(N), root = new Int32Array(N);
    for (let i = 0; i < N; i++) { root[i] = find(i); size[root[i]]++; }
    return { root, size };
  }

  // 保存量の確認用: 全エネルギー（内部 + 化学 + 結合）
  function stored(S) {
    let e = 0, nb = 0;
    for (let i = 0; i < S.N; i++) { e += S.u[i] + S.rules.eps[S.t[i]]; nb += S.deg[i]; }
    return e + 0.5 * nb * S.p.Ea;
  }

  root.Life = { MB, EVERY, LIFE, DEFAULTS, TPL, SIG, sigIndex, FUN, mulberry32, makeRules, makeGradRules, gradTable, compile, makeScoreRules, scoreTable, create, step, sweep, clusters, stored };
})(typeof window !== 'undefined' ? window : globalThis);
