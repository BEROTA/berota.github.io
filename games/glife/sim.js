// 一般化 Particle Life の計算。2 次元の周期境界の箱で、粒子 i が粒子 j から受ける力は 1 本の式 F(x, s, r) で決まる
//  x = i のスコア、s = j のスコア（0〜1、変わらない）、r = 距離。正 = 斥力、負 = 引力
//  スコアの値 xs と、その粒子の多さ w は呼ぶ側が決める（離散は n 通り、連続は 101 段階）
(function (root) {
  'use strict';
  const STX = [0, 1, -1, 0, 1], STY = [0, 0, 1, 1, 1];   // 半分の近傍: 自分、右、左下、下、右下

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // ---------- 式の計算: x、s、r の格子の上でまとめて計算する ----------
  // 値 = { m: どの変数で変わるか（1 = x、2 = s、4 = r の和）, d: 変わる変数だけの表（x、s、r の順）}。n = 格子の大きさ [x, s, r]
  function bin(op, a, b, n) {
    const m = a.m | b.m, X = m & 1 ? n[0] : 1, Y = m & 2 ? n[1] : 1, Z = m & 4 ? n[2] : 1, d = new Float64Array(X * Y * Z), p = a.d, q = b.d;
    const st = (v) => { const z = v.m & 4 ? 1 : 0, y = v.m & 2 ? (v.m & 4 ? n[2] : 1) : 0, x = v.m & 1 ? (v.m & 2 ? n[1] : 1) * (v.m & 4 ? n[2] : 1) : 0; return [x, y, z]; };
    const [ax, ay, az] = st(a), [bx, by, bz] = st(b);
    let c = 0;
    for (let i = 0; i < X; i++) for (let j = 0; j < Y; j++) {
      let u = i * ax + j * ay, w = i * bx + j * by;
      for (let k = 0; k < Z; k++, u += az, w += bz) d[c++] = op(p[u], q[w]);
    }
    return { m, d };
  }
  const ADD = (a, b) => a + b, SUB = (a, b) => a - b, MUL = (a, b) => a * b, DIV = (a, b) => a / b;
  const num = (v) => ({ m: 0, d: Float64Array.of(v) });

  // ---------- 式を読む（eval は使わない。ID から読んだ式でも安全）----------
  // 使えるもの: 数、vars の名前、+ - * / ^、かっこ、pi、e、FUN の関数。かけ算の * は省略可（2x、2pi r）
  // 返り値: 変数の値の表 v（v.n = 格子の大きさ、v.x などが値）を受け取り、式の値を返す関数
  // mode = 'scalar': 1 組ずつ計算する関数。v は数の列で、v[q] = vars[q] の値
  // mode = 'js': 'scalar' と同じ関数を JavaScript の関数として作る（速い）。中身は読んだ字句だけ（数、v[番号]、Math.関数名（FUN の名前だけ）、+ - * /。sign は分岐の少ない S）。作れない環境では 'scalar'
  const FUN = { sin: Math.sin, cos: Math.cos, tan: Math.tan, exp: Math.exp, log: Math.log, sqrt: Math.sqrt, abs: Math.abs, tanh: Math.tanh, min: Math.min, max: Math.max, pow: Math.pow, sign: Math.sign };
  const NEG = (z) => -z, SYM = new Map([[ADD, '+'], [SUB, '-'], [MUL, '*'], [DIV, '/']]), FNAME = (fn) => Object.keys(FUN).find((k) => FUN[k] === fn);
  function compile(src, vars, mode) {
    const scalar = !!mode, js = mode === 'js';
    const str = String(src), tk = [];
    const fail = (m) => { throw new Error(m); };
    for (let p = 0; p < str.length;) {
      const c = str[p];
      if (/\s/.test(c)) { p++; continue; }
      const nm = /^(\d+\.?\d*|\.\d+)/.exec(str.slice(p, p + 40)), id = /^[A-Za-z_]+/.exec(str.slice(p, p + 40));
      if (nm) { tk.push({ k: 'n', v: +nm[0], p }); p += nm[0].length; }
      else if (id) {
        // 数字で終わる名前（a1、b2）は、vars にその形の名前があるときだけ 1 つの名前。ほかは文字の後ろの数字はかけ算（x2 = x × 2）
        let w = id[0]; const dg = /^\d+/.exec(str.slice(p + w.length, p + w.length + 9));
        if (dg && vars.some((v) => v.startsWith(w) && /^\d+$/.test(v.slice(w.length)))) w += dg[0];
        tk.push({ k: 'i', v: w, p }); p += w.length;
      }
      else if ('+-*/^(),'.includes(c)) { tk.push({ k: c, p }); p++; }
      else fail(`${p + 1} 文字目の「${c}」は使えません`);
    }
    if (!tk.length) fail('式が空です');
    let i = 0;
    const kind = () => (tk[i] ? tk[i].k : '');
    const bad = () => fail(tk[i] ? `${tk[i].p + 1} 文字目の「${tk[i].k === 'i' || tk[i].k === 'n' ? tk[i].v : tk[i].k}」は使えません` : '式が途中で終わっています');
    const two = js ? (op, a, b) => (SYM.has(op) ? `(${a}${SYM.get(op)}${b})` : `Math.${FNAME(op)}(${a},${b})`)
      : scalar ? (op, a, b) => (op === ADD ? (v) => a(v) + b(v) : op === SUB ? (v) => a(v) - b(v) : op === MUL ? (v) => a(v) * b(v) : op === DIV ? (v) => a(v) / b(v) : (v) => op(a(v), b(v)))
      : (op, a, b) => (v) => bin(op, a(v), b(v), v.n);
    const one = js ? (fn, a) => (fn === NEG ? `(-${a})` : fn === Math.sign ? `S(${a})` : `Math.${FNAME(fn)}(${a})`) : scalar ? (fn, a) => (v) => fn(a(v)) : (fn, a) => (v) => { const q = a(v); return { m: q.m, d: q.d.map((z) => fn(z)) }; };
    const cst = (z) => { if (js) return `(${z})`; const x = scalar ? z : num(z); return () => x; };
    function expr() {
      let f = term();
      while (kind() === '+' || kind() === '-') { const op = tk[i++].k === '+' ? ADD : SUB; f = two(op, f, term()); }
      return f;
    }
    function term() {
      let f = unary();
      for (;;) {
        const c = kind();
        if (c === '*' || c === '/') { i++; f = two(c === '*' ? MUL : DIV, f, unary()); }
        else if (c === 'n' || c === 'i' || c === '(') f = two(MUL, f, unary());   // 2x、2(x+s)、2pi r
        else return f;
      }
    }
    function unary() {
      if (kind() === '-') { i++; return one(NEG, unary()); }
      if (kind() === '+') { i++; return unary(); }
      const b = atom();
      if (kind() === '^') { i++; return two(Math.pow, b, unary()); }
      return b;
    }
    function close() { if (kind() !== ')') { if (!tk[i]) fail('かっこが閉じていません'); bad(); } i++; }
    function atom() {
      const t = tk[i];
      if (!t) fail('式が途中で終わっています');
      if (t.k === '(') { i++; const f = expr(); close(); return f; }
      if (t.k === 'n') { i++; return cst(t.v); }
      if (t.k !== 'i') bad();
      const name = t.v, q = vars.indexOf(name); i++;
      if (q >= 0) return js ? `v[${q}]` : scalar ? (v) => v[q] : (v) => v[name];
      if (name === 'pi') return cst(Math.PI);
      if (name === 'e') return cst(Math.E);
      if (FUN[name]) {
        if (kind() !== '(') fail(`${name} のあとに ( を書いてください`);
        i++; const args = [expr()];
        while (kind() === ',') { i++; args.push(expr()); }
        close();
        const fn = FUN[name];
        return args.length === 1 ? one(fn, args[0]) : args.reduce((a, b) => two(fn, a, b));
      }
      fail(`「${name}」は使えません。使える名前: ${[...vars, 'pi', 'e'].join('、')}、${Object.keys(FUN).join(' ')}` + (vars.length > 1 ? `。かけ算は ${vars[0]}*${vars[1]} か ${vars[0]} ${vars[1]} と書く` : ''));
    }
    const f = expr();
    if (i < tk.length) bad();
    if (js) { try { return new Function(`'use strict'; const S = (x) => (x !== x ? x : (x > 0) - (x < 0)); return function (v) { return ${f}; };`)(); } catch (e) { return compile(src, vars, 'scalar'); } }
    return f;
  }
  // 読んだ式 f を xs × ss × rs の全部の組で計算し、(x, s, r) の順の 1 列の表で返す
  function evaluate(f, xs, ss, rs) {
    const n = [xs.length, ss.length, rs.length], v = f({ n, x: { m: 1, d: Float64Array.from(xs) }, s: { m: 2, d: Float64Array.from(ss) }, r: { m: 4, d: Float64Array.from(rs) } });
    return v.m === 7 ? v.d : bin((a) => a, v, { m: 7, d: new Float64Array(n[0] * n[1] * n[2]) }, n).d;
  }

  // ---------- 相互作用の表 → 式（cos の級数）----------
  // A[a][b] = 種類 a が種類 b から受ける力、xs[a] = 種類 a のスコア
  // Σ c[k][l] cos(k pi x) cos(l pi s) が、x = xs[a]、s = xs[b] で A[a][b] になる係数 c = D A D^T。D は V[a][k] = cos(k pi xs[a]) の逆行列
  const levels = (n) => Array.from({ length: n }, (_, a) => a / (n - 1));
  function inverse(V) {   // Gauss-Jordan
    const n = V.length, M = V.map((r, a) => [...r, ...r.map((_, b) => +(a === b))]);
    for (let q = 0; q < n; q++) {
      let p = q; for (let a = q + 1; a < n; a++) if (Math.abs(M[a][q]) > Math.abs(M[p][q])) p = a;
      [M[q], M[p]] = [M[p], M[q]];
      const d = M[q][q]; M[q] = M[q].map((v) => v / d);
      for (let a = 0; a < n; a++) { const u = M[a][q]; if (a !== q) M[a] = M[a].map((v, b) => v - u * M[q][b]); }
    }
    return M.map((r) => r.slice(n));
  }
  function cosCoef(A, xs) {
    const n = A.length, D = inverse(xs.map((x) => Array.from({ length: n }, (_, k) => Math.cos(Math.PI * k * x))));
    return D.map((dk) => D.map((dl) => { let v = 0; for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) v += dk[a] * A[a][b] * dl[b]; return v; }));
  }
  // 式の文字。scale 倍する。全部 0 なら空
  function cosText(A, xs, scale = 1) {
    const c = cosCoef(A, xs), wave = (k, v) => (k === 0 ? '' : `cos(${k === 1 ? '' : k}pi ${v})`);
    let t = '';
    c.forEach((row, k) => row.forEach((v, l) => {
      const q = +(v * scale).toFixed(4); if (!q) return;
      const w = wave(k, 'x') + wave(l, 's'), a = Math.abs(q);
      t += (q < 0 ? '-' : t ? '+' : '') + (w && a === 1 ? '' : a) + w;
    }));
    return t;
  }

  // ---------- 力の表: スコア xs（K 個）の組 × 距離。w = スコアごとの粒子の多さ ----------
  // T[(i * K + j) * NP + q] = スコア i の粒子がスコア j の粒子へ近づく強さ（F の符号を反対にしたもの、±FCAP まで）
  // 距離は r_min〜r_max を NR 等分した点で、間は直線でつなぐ。計算できない値は 0 にして、その割合を bad に入れる
  const NR = 128, NP = NR + 2, FCAP = 10, KC = 101;
  function makeForce(text, xs, w, k, rmin, rmax) {
    const K = xs.length, f = compile(text, ['x', 's', 'r']), r0 = Math.min(rmin, 0.9 * rmax), h = (rmax - r0) / NR;
    const rs = Array.from({ length: NP }, (_, q) => r0 + h * Math.min(q, NR) || h / 4);   // r = 0 の点は h/4 で代用
    const d = evaluate(f, xs, xs, rs), T = new Float32Array(d.length);
    let bad = 0, max = 0;
    for (let c = 0; c < d.length; c++) {
      const v = d[c];
      if (!Number.isFinite(v)) { bad++; continue; }
      if (v > max) max = v; else if (-v > max) max = -v;
      T[c] = v > FCAP ? -FCAP : v < -FCAP ? FCAP : -v;
    }
    const sum = w.reduce((a, b) => a + b, 0);
    let c = 0;
    const cum = w.map((v) => (c += v) / sum);   // スコアを乱数で選ぶための累積
    return { f, xs, cum, K, k, rmin, rmax, r0, T, bad: bad / d.length, max };
  }

  // ---------- 粒子 ----------
  const P0 = { dt: 0.02, mu: 6, T: 0.006, F0: 12, Fc: 12 };
  // 同じ seed・N・W・H なら、スコアの段階 K が変わっても初期位置は同じ
  function create(o) {
    const { N, W, H, rule } = o, rnd = mulberry32(o.seed || 1), A = () => new Float32Array(N);
    const S = { N, W, H, rule, rnd, p: Object.assign({}, P0, o.p || {}), time: 0, x: A(), y: A(), vx: A(), vy: A(), fx: A(), fy: A(), t: new Uint8Array(N), push: null,
      cellOf: new Int32Array(N), order: new Int32Array(N), cell: new Int32Array(1), fill: new Int32Array(1) };
    for (let i = 0; i < N; i++) { const u = rnd(), q = rule.cum.findIndex((v) => u < v); S.t[i] = q < 0 ? rule.K - 1 : q; S.x[i] = rnd() * W; S.y[i] = rnd() * H; }
    return S;
  }
  function buildGrid(S, GW, GH) {
    const { N, W, H, x, y, cellOf, order } = S, sx = GW / W, sy = GH / H, M = GW * GH;
    if (S.cell.length < M + 1) { S.cell = new Int32Array(M + 1); S.fill = new Int32Array(M); }
    const cell = S.cell.fill(0), fill = S.fill;
    for (let i = 0; i < N; i++) { const c = Math.min(GH - 1, (y[i] * sy) | 0) * GW + Math.min(GW - 1, (x[i] * sx) | 0); cellOf[i] = c; cell[c + 1]++; }
    for (let c = 0; c < M; c++) { cell[c + 1] += cell[c]; fill[c] = cell[c]; }
    for (let i = 0; i < N; i++) order[fill[cellOf[i]]++] = i;
  }
  function gauss(rnd) { let s = 0; for (let k = 0; k < 4; k++) s += rnd(); return (s - 2) * 1.7320508; }

  function step(S) {
    const { N, W, H, x, y, vx, vy, fx, fy, t, p, rnd, rule: R, order } = S, dt = p.dt, hw = W / 2, hh = H / 2;
    const { K, T, r0, rmin } = R, NG = NR / (R.rmax - r0), FS = p.F0 * R.k, Fc = p.Fc;
    // 相互作用の半径: r_max と r_min の大きい方（周期境界で同じ組を 2 回数えないよう、短い辺の 1/3 まで）
    const rc = Math.min(Math.max(R.rmax, rmin), W / 3, H / 3), rc2 = rc * rc, cs = Math.max(1, rc), GW = Math.floor(W / cs), GH = Math.floor(H / cs);
    buildGrid(S, GW, GH);
    const cell = S.cell;
    fx.fill(0); fy.fill(0);
    // 各組を 1 回だけ調べ、両方の粒子に力を足す。マスと、自分 + 右・左下・下・右下の 4 マスの組
    for (let cy = 0; cy < GH; cy++) for (let cx = 0; cx < GW; cx++) {
      const c0 = cy * GW + cx, s0 = cell[c0], e0 = cell[c0 + 1];
      if (s0 === e0) continue;
      for (let k = 0; k < 5; k++) {
        let nx = cx + STX[k], ny = cy + STY[k], sx = 0, sy = 0;
        if (nx >= GW) { nx -= GW; sx = W; } else if (nx < 0) { nx += GW; sx = -W; }
        if (ny >= GH) { ny -= GH; sy = H; }
        const c1 = ny * GW + nx, e1 = cell[c1 + 1];
        for (let q = s0; q < e0; q++) {
          const i = order[q], xi = x[i] - sx, yi = y[i] - sy, ti = t[i];
          for (let q2 = k === 0 ? q + 1 : cell[c1]; q2 < e1; q2++) {
            const j = order[q2], dx = x[j] - xi, dy = y[j] - yi, r2 = dx * dx + dy * dy;
            if (r2 >= rc2 || r2 < 1e-10) continue;
            const r = Math.sqrt(r2), ex = dx / r, ey = dy / r;
            if (r < rmin) { const f = Fc * (r / rmin - 1); fx[i] += f * ex; fy[i] += f * ey; fx[j] -= f * ex; fy[j] -= f * ey; }   // 共通の反発
            else {
              const g = (r - r0) * NG, m = g | 0, w = g - m, a = (ti * K + t[j]) * NP + m, b = (t[j] * K + ti) * NP + m;
              const f = FS * (T[a] + (T[a + 1] - T[a]) * w), h = FS * (T[b] + (T[b + 1] - T[b]) * w);
              fx[i] += f * ex; fy[i] += f * ey; fx[j] -= h * ex; fy[j] -= h * ey;
            }
          }
        }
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
    const damp = Math.exp(-p.mu * dt), ns = Math.sqrt(p.T * (1 - damp * damp));
    for (let i = 0; i < N; i++) {
      let a = (vx[i] + fx[i] * dt) * damp, b = (vy[i] + fy[i] * dt) * damp;
      if (ns > 0) { a += ns * gauss(rnd); b += ns * gauss(rnd); }
      if (a < 1e-20 && a > -1e-20) a = 0;              // 温度 0 で速度が非正規化数になるのを防ぐ
      if (b < 1e-20 && b > -1e-20) b = 0;
      vx[i] = a; vy[i] = b;
      let nx = x[i] + a * dt, ny = y[i] + b * dt;
      if (nx < 0) nx += W; else if (nx >= W) nx -= W;
      if (ny < 0) ny += H; else if (ny >= H) ny -= H;
      x[i] = nx; y[i] = ny;
    }
    S.time += dt;
  }

  root.GLife = { FUN, NR, NP, KC, compile, evaluate, levels, cosCoef, cosText, makeForce, create, step };
})(typeof window !== 'undefined' ? window : globalThis);
