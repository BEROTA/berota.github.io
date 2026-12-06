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
  function makeRules(seed, K, mat = true, meta = false) {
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
    return { seed, K, mat, A, bond, react, drain, maxdeg, eps, light, eat, spawn, every, life };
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

  // ---------- spatial grid (cell size >= 1 = interaction radius) ----------
  function buildGrid(S) {
    const { N, GW, GH, W, H, x, y, cellStart, cellOf, order } = S, sx = GW / W, sy = GH / H;
    cellStart.fill(0);
    for (let i = 0; i < N; i++) { const c = Math.min(GH - 1, (y[i] * sy) | 0) * GW + Math.min(GW - 1, (x[i] * sx) | 0); cellOf[i] = c; cellStart[c + 1]++; }
    for (let c = 0; c < GW * GH; c++) cellStart[c + 1] += cellStart[c];
    const fill = S._fill || (S._fill = new Int32Array(GW * GH));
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
    const dt = p.dt, hw = W / 2, hh = H / 2, sig = p.sigma, UH = p.UH, UMAX = p.UMAX, EN = p.energy, CH = p.chem, ME = p.meta;
    if (EN) updateLight(S);
    buildGrid(S);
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

    // 近くの粒子との相互作用（半径 1 以内）。各組を 1 回だけ調べ、両方の粒子に力を足す
    // マス (cx, cy) と、自分 + 右・左下・下・右下の 4 マスの組（周期境界は座標をずらして扱う）
    const { cellStart, order, GW, GH } = S, BX0 = S.bx, BY0 = S.by, A = R.A, Fc = p.Fc, F0 = p.F0, rC2 = p.rContact * p.rContact, w1 = 1 / (1 - sig);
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
            if (r2 >= 1 || r2 < 1e-10) continue;
            const r = Math.sqrt(r2), ex = dx / r, ey = dy / r;
            if (r < sig) { const f = Fc * (r / sig - 1); fx[i] += f * ex; fy[i] += f * ey; fx[j] -= f * ex; fy[j] -= f * ey; }   // 共通の反発
            else {
              const ti = t[i], tj = t[j], ki = A[ti][tj], kj = A[tj][ti];
              if (ki !== 0 || kj !== 0) {
                const sh = F0 * (1 - Math.abs(2 * r - 1 - sig) * w1);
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

  root.Life = { MB, EVERY, LIFE, DEFAULTS, mulberry32, makeRules, create, step, sweep, clusters, stored };
})(typeof window !== 'undefined' ? window : globalThis);
