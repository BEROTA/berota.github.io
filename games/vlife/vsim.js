// Vector Particle Life の計算。2 次元の周期境界の箱で、粒子ごとに n 成分のスコア a = (a_1, …, a_n)（−1〜1）を持つ
//  力: 粒子 i が粒子 j から受ける力 = (a_i · a_j / n) × g(r)。正 = 斥力。作用・反作用を満たす
//  伝搬: 粒子は 1 秒に rate 回、r_max より近い粒子 j を 1 つ選び、a を (a_1, f(a_1, b_1, r), …, f(a_n−1, b_n−1, r)) に置き換える（b = j のスコア）
//  式の読み取り（compile、evaluate）は ../glife/sim.js の GLife を使う
(function (root) {
  'use strict';
  const GL = root.GLife;
  const STX = [0, 1, -1, 0, 1], STY = [0, 0, 1, 1, 1];   // 半分の近傍: 自分、右、左下、下、右下
  const NR = 128, NP = NR + 2, FCAP = 10, M = 65, MR = 17;   // g の点の数、g の上限、f の表の x と s の点の数、r の点の数

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // g(r) の表（r_min〜r_max を NR 等分）と f(x, s, r) の表（x と s は −1〜1 を M 点、r は 0〜r_max を MR 点）
  // 計算できない値は 0 にして、その割合を bad に入れる
  function makeRule(o) {
    const { n, k, rmin, rmax, rate } = o, r0 = Math.min(rmin, 0.9 * rmax), h = (rmax - r0) / NR;
    const gf = GL.compile(o.g, ['r']), rs = Array.from({ length: NP }, (_, q) => r0 + h * Math.min(q, NR) || h / 4);
    const gd = GL.evaluate(gf, [0], [0], rs), G = new Float32Array(NP);
    let badG = 0, maxG = 0;
    gd.forEach((v, q) => { if (!Number.isFinite(v)) { badG++; return; } maxG = Math.max(maxG, Math.abs(v)); G[q] = Math.max(-FCAP, Math.min(FCAP, v)); });
    const ff = GL.compile(o.f, ['x', 's', 'r']), xs = Array.from({ length: M }, (_, q) => -1 + 2 * q / (M - 1)), fr = Array.from({ length: MR }, (_, q) => rmax * q / (MR - 1));
    const fd = GL.evaluate(ff, xs, xs, fr), Ft = new Float32Array(fd.length);
    let badF = 0;
    fd.forEach((v, q) => { if (!Number.isFinite(v)) { badF++; return; } Ft[q] = Math.max(-1, Math.min(1, v)); });
    return { n, k, rmin, rmax, r0, rate, G, Ft, badG: badG / NP, badF: badF / fd.length, maxG };
  }

  // f の表の補間（x、s、r の 3 方向に直線）
  function fAt(Ft, x, s, r, rmax) {
    const u = (x + 1) * 0.5 * (M - 1), v = (s + 1) * 0.5 * (M - 1), w = r / rmax * (MR - 1);
    const i = Math.min(M - 2, u | 0), j = Math.min(M - 2, v | 0), q = Math.min(MR - 2, w | 0), a = u - i, b = v - j, c = w - q;
    const p = (i * M + j) * MR + q, p2 = p + M * MR;
    const x0 = (Ft[p] + (Ft[p + 1] - Ft[p]) * c) * (1 - b) + (Ft[p + MR] + (Ft[p + MR + 1] - Ft[p + MR]) * c) * b;
    const x1 = (Ft[p2] + (Ft[p2 + 1] - Ft[p2]) * c) * (1 - b) + (Ft[p2 + MR] + (Ft[p2 + MR + 1] - Ft[p2 + MR]) * c) * b;
    return x0 + (x1 - x0) * a;
  }

  // ---------- 粒子 ----------
  const P0 = { dt: 0.02, mu: 6, T: 0.006, F0: 12, Fc: 12 };
  // 成分は −1〜1 の一様乱数。同じ seed・N・W・H なら初期位置は同じ
  function create(o) {
    const { N, W, H, rule } = o, n = rule.n, rnd = mulberry32(o.seed || 1), F = () => new Float32Array(N);
    const S = { N, W, H, n, rule, rnd, p: Object.assign({}, P0, o.p || {}), time: 0, x: F(), y: F(), vx: F(), vy: F(), fx: F(), fy: F(),
      a: new Float32Array(N * n), b: new Float32Array(N * n), due: new Uint8Array(N), cnt: new Int32Array(N), pj: new Int32Array(N), pr: F(), push: null, cellOf: new Int32Array(N), order: new Int32Array(N), cell: new Int32Array(1), fill: new Int32Array(1) };
    for (let i = 0; i < N; i++) { S.x[i] = rnd() * W; S.y[i] = rnd() * H; }
    for (let q = 0; q < N * n; q++) S.a[q] = rnd() * 2 - 1;
    return S;
  }
  function buildGrid(S, GW, GH) {
    const { N, W, H, x, y, cellOf, order } = S, sx = GW / W, sy = GH / H, Mc = GW * GH;
    if (S.cell.length < Mc + 1) { S.cell = new Int32Array(Mc + 1); S.fill = new Int32Array(Mc); }
    const cell = S.cell.fill(0), fill = S.fill;
    for (let i = 0; i < N; i++) { const c = Math.min(GH - 1, (y[i] * sy) | 0) * GW + Math.min(GW - 1, (x[i] * sx) | 0); cellOf[i] = c; cell[c + 1]++; }
    for (let c = 0; c < Mc; c++) { cell[c + 1] += cell[c]; fill[c] = cell[c]; }
    for (let i = 0; i < N; i++) order[fill[cellOf[i]]++] = i;
  }
  function gauss(rnd) { let s = 0; for (let k = 0; k < 4; k++) s += rnd(); return (s - 2) * 1.7320508; }

  function step(S) {
    const { N, W, H, n, x, y, vx, vy, fx, fy, a, due, cnt, pj, pr, p, rnd, rule: R, order } = S, dt = p.dt, hw = W / 2, hh = H / 2;
    const { G, Ft, r0, rmin, rmax } = R, NG = NR / (rmax - r0), FS = p.F0 * R.k / n, Fc = p.Fc, rm2 = rmax * rmax, prop = n > 1 && R.rate > 0;
    const rc = Math.min(Math.max(rmax, rmin), W / 3, H / 3), rc2 = rc * rc, cs = Math.max(1, rc), GW = Math.floor(W / cs), GH = Math.floor(H / cs);
    buildGrid(S, GW, GH);
    const cell = S.cell;
    fx.fill(0); fy.fill(0);
    // 今回の伝搬で相手を選ぶ粒子（確率 rate × dt）。相手は、r_max より近い粒子から等しい確率で 1 つ（reservoir sampling）
    if (prop) { const pu = R.rate * dt; for (let i = 0; i < N; i++) due[i] = rnd() < pu ? 1 : 0; cnt.fill(0); }
    for (let cy = 0; cy < GH; cy++) for (let cx = 0; cx < GW; cx++) {
      const c0 = cy * GW + cx, s0 = cell[c0], e0 = cell[c0 + 1];
      if (s0 === e0) continue;
      for (let k = 0; k < 5; k++) {
        let nx = cx + STX[k], ny = cy + STY[k], sx = 0, sy = 0;
        if (nx >= GW) { nx -= GW; sx = W; } else if (nx < 0) { nx += GW; sx = -W; }
        if (ny >= GH) { ny -= GH; sy = H; }
        const c1 = ny * GW + nx, e1 = cell[c1 + 1];
        for (let q = s0; q < e0; q++) {
          const i = order[q], xi = x[i] - sx, yi = y[i] - sy, ai = i * n;
          for (let q2 = k === 0 ? q + 1 : cell[c1]; q2 < e1; q2++) {
            const j = order[q2], dx = x[j] - xi, dy = y[j] - yi, r2 = dx * dx + dy * dy;
            if (r2 >= rc2 || r2 < 1e-10) continue;
            const r = Math.sqrt(r2), ex = dx / r, ey = dy / r, aj = j * n;
            let f;
            if (r < rmin) f = Fc * (r / rmin - 1);   // 共通の反発
            else if (r < rmax) {
              let d = 0;
              for (let m = 0; m < n; m++) d += a[ai + m] * a[aj + m];
              const g = (r - r0) * NG, m = g | 0;
              f = -FS * d * (G[m] + (G[m + 1] - G[m]) * (g - m));
            } else f = 0;
            fx[i] += f * ex; fy[i] += f * ey; fx[j] -= f * ex; fy[j] -= f * ey;
            if (prop && r2 < rm2) {
              if (due[i] && rnd() * ++cnt[i] < 1) { pj[i] = j; pr[i] = r; }
              if (due[j] && rnd() * ++cnt[j] < 1) { pj[j] = i; pr[j] = r; }
            }
          }
        }
      }
    }
    // 伝搬: 置き換える前の値 b から、選んだ粒子の新しい a を作る（同じ時刻の更新は互いに影響しない）
    if (prop) {
      const b = S.b; b.set(a);
      for (let i = 0; i < N; i++) {
        if (!due[i] || !cnt[i]) continue;
        const ai = i * n, aj = pj[i] * n;
        for (let m = 1; m < n; m++) a[ai + m] = fAt(Ft, b[ai + m - 1], b[aj + m - 1], pr[i], rmax);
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
      let u = (vx[i] + fx[i] * dt) * damp, v = (vy[i] + fy[i] * dt) * damp;
      if (ns > 0) { u += ns * gauss(rnd); v += ns * gauss(rnd); }
      if (u < 1e-20 && u > -1e-20) u = 0;
      if (v < 1e-20 && v > -1e-20) v = 0;
      vx[i] = u; vy[i] = v;
      let nx = x[i] + u * dt, ny = y[i] + v * dt;
      if (nx < 0) nx += W; else if (nx >= W) nx -= W;
      if (ny < 0) ny += H; else if (ny >= H) ny -= H;
      x[i] = nx; y[i] = ny;
    }
    S.time += dt;
  }

  root.VLife = { NR, NP, makeRule, create, step, fAt };
})(typeof window !== 'undefined' ? window : globalThis);
