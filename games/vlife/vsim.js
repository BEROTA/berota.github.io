// Vector Particle Life の計算。2 次元の周期境界の箱で、粒子ごとに 2 つの量 (x, y) を持つ
//  x: 種類。−1〜1 で、変わらない
//  y: 記憶。−1〜1 で、近くの粒子から決まる目標へ、記憶の時間 τ で近づく
//  力: 粒子 i が粒子 j から受ける力 = h(x, y, s, t) × g(r)（s, t = j の x, y）。正 = 斥力。h は −1〜1 で切る
//  記憶: dy/dt = (ū − y) / τ。ū = r_max より近い粒子についての u(x, s, t, r) の平均。近くに粒子がなければ y はそのまま。τ = ∞ なら y は変わらない
//  式の読み取り（compile、evaluate）は ../glife/sim.js の GLife を使う
(function (root) {
  'use strict';
  const GL = root.GLife;
  const STX = [0, 1, -1, 0, 1], STY = [0, 0, 1, 1, 1];   // 半分の近傍: 自分、右、左下、下、右下
  const NR = 128, NP = NR + 2, FCAP = 10;   // g の点の数、g の上限
  const HS = 512, H_VARS = ['x', 'y', 's', 't'], U_VARS = ['x', 's', 't', 'r'];

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // g(r) の表（r_min〜r_max を NR 等分）。計算できない値は 0 にして、その割合を bad に入れる
  // h と u は式を直接計算。乱数の入力 HS 組で、計算できない値の割合と |h| の最大を調べる
  function makeRule(o) {
    const { k, rmin, rmax, tau } = o, r0 = Math.min(rmin, 0.9 * rmax), dr = (rmax - r0) / NR;
    const gf = GL.compile(o.g, ['r']), rs = Array.from({ length: NP }, (_, q) => r0 + dr * Math.min(q, NR) || dr / 4);
    const gd = GL.evaluate(gf, [0], [0], rs), G = new Float32Array(NP);
    let badG = 0, maxG = 0;
    gd.forEach((v, q) => { if (!Number.isFinite(v)) { badG++; return; } maxG = Math.max(maxG, Math.abs(v)); G[q] = Math.max(-FCAP, Math.min(FCAP, v)); });
    const hf = GL.compile(o.h, H_VARS, 'js'), uf = GL.compile(o.u, U_VARS, 'js'), V = new Float64Array(4), rnd = mulberry32(7);
    let badH = 0, badU = 0, maxH = 0;
    for (let q = 0; q < HS; q++) {
      for (let m = 0; m < 4; m++) V[m] = rnd() * 2 - 1;
      const v = hf(V);
      if (!Number.isFinite(v)) badH++; else maxH = Math.max(maxH, Math.abs(v));
      V[3] = rnd() * rmax;
      if (!Number.isFinite(uf(V))) badU++;
    }
    return { k, rmin, rmax, r0, tau, G, hf, uf, badG: badG / NP, badH: badH / HS, badU: badU / HS, maxG, maxH };
  }

  // ---------- 粒子 ----------
  const P0 = { dt: 0.02, mu: 6, T: 0.006, F0: 12, Fc: 12 };
  // x と y は −1〜1 の一様乱数（別々）。同じ seed・N・W・H なら初期状態は同じ
  function create(o) {
    const { N, W, H, rule } = o, rnd = mulberry32(o.seed || 1), F = () => new Float32Array(N);
    const S = { N, W, H, rule, rnd, p: Object.assign({}, P0, o.p || {}), time: 0, x: F(), y: F(), vx: F(), vy: F(), fx: F(), fy: F(),
      qx: F(), qy: F(), U: new Float64Array(N), C: new Int32Array(N), push: null, cellOf: new Int32Array(N), order: new Int32Array(N), cell: new Int32Array(1), fill: new Int32Array(1),
      V: new Float64Array(4) };
    for (let i = 0; i < N; i++) { S.x[i] = rnd() * W; S.y[i] = rnd() * H; }
    for (let i = 0; i < N; i++) { S.qx[i] = rnd() * 2 - 1; S.qy[i] = rnd() * 2 - 1; }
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
  const clip = (v) => (v > 1 ? 1 : v < -1 ? -1 : v === v ? v : 0);   // −1〜1 で切り、計算できない値は 0

  function step(S) {
    const { N, W, H, x, y, vx, vy, fx, fy, qx, qy, U, C, V, p, rnd, rule: R, order } = S, dt = p.dt, hw = W / 2, hh = H / 2;
    const { G, r0, rmin, rmax, hf, uf } = R, NG = NR / (rmax - r0), FH = p.F0 * R.k, Fc = p.Fc, rm2 = rmax * rmax, mem = R.tau > 0 && R.tau < Infinity;
    const rc = Math.min(Math.max(rmax, rmin), W / 3, H / 3), rc2 = rc * rc, cs = Math.max(1, rc), GW = Math.floor(W / cs), GH = Math.floor(H / cs);
    buildGrid(S, GW, GH);
    const cell = S.cell;
    fx.fill(0); fy.fill(0);
    if (mem) { U.fill(0); C.fill(0); }
    for (let cy = 0; cy < GH; cy++) for (let cx = 0; cx < GW; cx++) {
      const c0 = cy * GW + cx, s0 = cell[c0], e0 = cell[c0 + 1];
      if (s0 === e0) continue;
      for (let k = 0; k < 5; k++) {
        let nx = cx + STX[k], ny = cy + STY[k], sx = 0, sy = 0;
        if (nx >= GW) { nx -= GW; sx = W; } else if (nx < 0) { nx += GW; sx = -W; }
        if (ny >= GH) { ny -= GH; sy = H; }
        const c1 = ny * GW + nx, e1 = cell[c1 + 1];
        for (let q = s0; q < e0; q++) {
          const i = order[q], xi = x[i] - sx, yi = y[i] - sy;
          for (let q2 = k === 0 ? q + 1 : cell[c1]; q2 < e1; q2++) {
            const j = order[q2], dx = x[j] - xi, dy = y[j] - yi, r2 = dx * dx + dy * dy;
            if (r2 >= rc2 || r2 < 1e-10) continue;
            const r = Math.sqrt(r2), ex = dx / r, ey = dy / r;
            let f = 0, f2 = 0;   // f = i が受ける力、f2 = j が受ける力（正 = 斥力）
            if (r < rmin) f = f2 = Fc * (r / rmin - 1);   // 共通の反発
            else if (r < rmax) {
              const g = (r - r0) * NG, m = g | 0, gv = G[m] + (G[m + 1] - G[m]) * (g - m);
              V[0] = qx[i]; V[1] = qy[i]; V[2] = qx[j]; V[3] = qy[j]; f = -FH * clip(hf(V)) * gv;
              V[0] = qx[j]; V[1] = qy[j]; V[2] = qx[i]; V[3] = qy[i]; f2 = -FH * clip(hf(V)) * gv;
            }
            fx[i] += f * ex; fy[i] += f * ey; fx[j] -= f2 * ex; fy[j] -= f2 * ey;
            // 記憶の目標: V = (x, s, t, r)
            if (mem && r2 < rm2) {
              V[0] = qx[i]; V[1] = qx[j]; V[2] = qy[j]; V[3] = r; U[i] += clip(uf(V)); C[i]++;
              V[0] = qx[j]; V[1] = qx[i]; V[2] = qy[i]; U[j] += clip(uf(V)); C[j]++;
            }
          }
        }
      }
    }
    // 記憶: y を目標の平均へ近づける（1 − e^(−dt/τ) の割合）
    if (mem) {
      const w = 1 - Math.exp(-dt / R.tau);
      for (let i = 0; i < N; i++) if (C[i]) qy[i] += (U[i] / C[i] - qy[i]) * w;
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

  root.VLife = { NR, NP, makeRule, create, step, H_VARS, U_VARS };
})(typeof window !== 'undefined' ? window : globalThis);
