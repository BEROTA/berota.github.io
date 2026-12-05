// 惑星の気候モデル（ゲーム用の簡略版）。緯度経度 2° の格子で、1 層のエネルギー収支と水蒸気を時間発展させる。
//  気温: 日射 − 宇宙への放射（温室効果は大気密度と水蒸気で決まる）、風と海流による移流、大気の渦による拡散、蒸発と降水の潜熱
//  気流: 自転速度で幅が決まる循環セルの気圧帯 + 気温差による気圧（暖かい所が低気圧）→ 摩擦とコリオリ力の釣り合い
//  海流: 風の応力の回転からスベルドラップ輸送 → 西岸で閉じる環流 + 風に流される表層（エクマン）+ 湧昇
//  降水: 上昇気流（収束・山の風上）で飽和しやすく、下降気流で乾く。陸は土壌水分から蒸発する
// 単位: SI（時間は秒、降水は mm）。T は海面高度に換算した気温、陸の地表気温は気温減率 6.5 K/km で下げる。
(function (root) {
  'use strict';
  const { NX, NY, N, LAT, LON } = root.Terrain;
  const RAD = 6.371e6, SIG = 5.670e-8, S0 = 1361, AU = 1.496e11, GRAV = 6.674e-11, MSUN = 1.989e30, DAY = 86400;
  const OMEGA_E = 2 * Math.PI / 86164;
  const DLAM = 2 * Math.PI / NX, DPHI = Math.PI / NY, DY = RAD * DPHI;
  const C_ATM = 1.0e7, C_OCEAN = 2.1e8, C_GROUND = 3.0e6, LAPSE = 6.5e-3;
  const LAND_MIX = 0.4;   // 陸の上は地表付近の空気が混ざりにくい（冬の内陸が冷えこむ）
  const C_GW = 50, L_MAX = 1.5e6;   // 大気の重力波の速さ (m/s) と、気圧の偏差が広がる距離の上限 (m)
  const ONES = new Float64Array(N).fill(1);
  const SINP = new Float64Array(NY), COSP = new Float64Array(NY), DX = new Float64Array(NY), AREA = new Float64Array(NY);
  const CX = new Float64Array(NY), CN = new Float64Array(NY), CS = new Float64Array(NY);
  const SINL = new Float64Array(NX), COSL = new Float64Array(NX);
  for (let j = 0; j < NY; j++) {
    SINP[j] = Math.sin(LAT[j]); COSP[j] = Math.cos(LAT[j]);
    const pn = LAT[j] + DPHI / 2, ps = LAT[j] - DPHI / 2;
    DX[j] = RAD * COSP[j] * DLAM;
    AREA[j] = RAD * RAD * DLAM * (Math.sin(pn) - Math.sin(ps));
    CX[j] = RAD * DPHI / (DX[j] * AREA[j]);
    CN[j] = j === 0 ? 0 : RAD * Math.cos(pn) * DLAM / (DY * AREA[j]);
    CS[j] = j === NY - 1 ? 0 : RAD * Math.cos(ps) * DLAM / (DY * AREA[j]);
  }
  for (let i = 0; i < NX; i++) { SINL[i] = Math.sin(LON[i]); COSL[i] = Math.cos(LON[i]); }
  let AREA_SUM = 0; for (let j = 0; j < NY; j++) AREA_SUM += AREA[j] * NX;

  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const wsat = (T) => Math.min(400, 25 * Math.exp(0.07 * (T - 288)));   // 飽和したときの可降水量 (mm)
  const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  // 公転・自転から決まる量
  function derived(P) {
    const aM = P.aAU * AU, yearS = 2 * Math.PI * aM / (P.vOrb * 1000);
    const rotS = P.locked ? yearS : P.rotH * 3600;
    const wsol = 2 * Math.PI * (1 / rotS - 1 / yearS);
    const solS = Math.abs(wsol) > 1e-15 ? 2 * Math.PI / Math.abs(wsol) : Infinity;
    const explicit = solS >= yearS / 30;               // 1 年に 30 日未満なら昼夜を時間で追う
    const steps = explicit ? clamp(Math.ceil(16 * yearS / solS), 120, 600) : 120;
    return { yearS, rotS, omega: 2 * Math.PI / rotS, wsol, solS, explicit, steps, S: S0 / (P.aAU * P.aAU),
      mstar: (P.vOrb * 1000) ** 2 * aM / GRAV / MSUN };
  }

  // ---------- tridiagonal solvers (Thomas, cyclic by Sherman–Morrison) ----------
  const TA = new Float64Array(NX), TB = new Float64Array(NX), TC = new Float64Array(NX), TR = new Float64Array(NX), TX = new Float64Array(NX),
    TU = new Float64Array(NX), TZ = new Float64Array(NX), TG = new Float64Array(NX), BB = new Float64Array(NX);
  function tridag(a, b, c, r, x, n) {
    let bet = b[0]; x[0] = r[0] / bet;
    for (let i = 1; i < n; i++) { TG[i] = c[i - 1] / bet; bet = b[i] - a[i] * TG[i]; x[i] = (r[i] - a[i] * x[i - 1]) / bet; }
    for (let i = n - 2; i >= 0; i--) x[i] -= TG[i + 1] * x[i + 1];
  }
  function cyclic(a, b, c, alpha, beta, r, x, n) {
    const gamma = -b[0];
    for (let i = 0; i < n; i++) BB[i] = b[i];
    BB[0] = b[0] - gamma; BB[n - 1] = b[n - 1] - alpha * beta / gamma;
    tridag(a, BB, c, r, x, n);
    TU.fill(0); TU[0] = gamma; TU[n - 1] = alpha;
    tridag(a, BB, c, TU, TZ, n);
    const fact = (x[0] + beta * x[n - 1] / gamma) / (1 + TZ[0] + beta * TZ[n - 1] / gamma);
    for (let i = 0; i < n; i++) x[i] -= fact * TZ[i];
  }
  // implicit diffusion, split into a zonal and a meridional sweep: (1/inv) dF/dt = div(K grad F)
  // K[j] = diffusivity on the boundary north of row j (j = 0 … NY); fc = per-cell factor (a face uses the geometric mean)
  function diffuse(F, K, inv, dt, fc) {
    const g = (a, b) => (fc ? Math.sqrt(fc[a] * fc[b]) : 1);
    for (let j = 0; j < NY; j++) {
      const o = j * NX, kr = 0.5 * (K[j] + K[j + 1]);
      for (let i = 0; i < NX; i++) {
        const k = o + i, b = dt * kr * CX[j] * inv[k];
        const w = b * g(k, o + (i + NX - 1) % NX), e = b * g(k, o + (i + 1) % NX);
        TA[i] = -w; TC[i] = -e; TB[i] = 1 + w + e; TR[i] = F[k];
      }
      cyclic(TA, TB, TC, TC[NX - 1], TA[0], TR, TX, NX);
      for (let i = 0; i < NX; i++) F[o + i] = TX[i];
    }
    for (let i = 0; i < NX; i++) {
      for (let j = 0; j < NY; j++) {
        const k = j * NX + i;
        const bn = j > 0 ? dt * K[j] * CN[j] * inv[k] * g(k, k - NX) : 0, bs = j < NY - 1 ? dt * K[j + 1] * CS[j] * inv[k] * g(k, k + NX) : 0;
        TA[j] = -bn; TC[j] = -bs; TB[j] = 1 + bn + bs; TR[j] = F[k];
      }
      tridag(TA, TB, TC, TR, TX, NY);
      for (let j = 0; j < NY; j++) F[j * NX + i] = TX[j];
    }
  }

  // ---------- semi-Lagrangian advection on the sphere ----------
  function sample(F, phi, lam) {
    let fj = (Math.PI / 2 - phi) / DPHI - 0.5, fi = (lam + Math.PI) / DLAM - 0.5;
    fj = clamp(fj, 0, NY - 1.0001);
    const j0 = Math.floor(fj), tj = fj - j0;
    const i0f = Math.floor(fi), ti = fi - i0f, i0 = ((i0f % NX) + NX) % NX, i1 = (i0 + 1) % NX;
    const a = F[j0 * NX + i0], b = F[j0 * NX + i1], c = F[(j0 + 1) * NX + i0], d = F[(j0 + 1) * NX + i1];
    return (a * (1 - ti) + b * ti) * (1 - tj) + (c * (1 - ti) + d * ti) * tj;
  }
  function advect(F, U, V, dt, out) {
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, s = Math.hypot(U[k], V[k]);
      if (s < 1e-6) { out[k] = F[k]; continue; }
      const th = Math.min(0.3, s * dt / RAD), ue = U[k] / s, vn = V[k] / s;
      const sp = SINP[j], cp = COSP[j], sl = SINL[i], cl = COSL[i];
      const rx = cp * cl, ry = cp * sl, rz = sp;
      const dx = -ue * sl - vn * sp * cl, dy = ue * cl - vn * sp * sl, dz = vn * cp;
      const c = Math.cos(th), sn = Math.sin(th);
      const x = rx * c - dx * sn, y = ry * c - dy * sn, z = rz * c - dz * sn;
      out[k] = sample(F, Math.asin(clamp(z, -1, 1)), Math.atan2(y, x));
    }
    F.set(out);
  }

  // box blur: zonal width grows toward the poles so the smoothing length stays about the same
  function blur(F, out, tmp, r) {
    for (let j = 0; j < NY; j++) {
      const w = Math.min(NX / 2 - 1, Math.ceil(r / Math.max(COSP[j], 0.02))), o = j * NX;
      let s = 0; for (let d = -w; d <= w; d++) s += F[o + ((d % NX) + NX) % NX];
      for (let i = 0; i < NX; i++) { tmp[o + i] = s / (2 * w + 1); s += F[o + (i + w + 1) % NX] - F[o + ((i - w) % NX + NX) % NX]; }
    }
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      let s = 0, n = 0;
      for (let d = -r; d <= r; d++) { const jj = j + d; if (jj < 0 || jj >= NY) continue; s += tmp[jj * NX + i]; n++; }
      out[j * NX + i] = s / n;
    }
  }

  function create(elev, params) {
    const F = () => new Float64Array(N);
    const M = {
      P: params, elev, d: null, t: 0, s: 0, year: 0, itcz: 0,
      T: F(), W: F(), soil: F(), u: F(), v: F(), uo: F(), vo: F(), ug: F(), vg: F(), ur: F(), vr: F(), dec: 0, p: F(), prec: F(), evap: F(), Ts: F(), alb: F(), Q: F(),
      inv: F(), ueff: F(), veff: F(), div: F(), divo: F(), psi: F(), tmp: F(), tmp2: F(), tmp3: F(), ocean: new Uint8Array(N), kf: F(),
      Tsum: new Float64Array(12 * N), Psum: new Float64Array(12 * N), cnt: new Float64Array(12),
      Tclim: new Float64Array(12 * N), Pclim: new Float64Array(12 * N), haveClim: false, koppen: new Int16Array(N).fill(-1),
      Tann: F(), Pann: F(), olr: F(), KH: new Float64Array(NY + 1), KW: new Float64Array(NY + 1), KP: new Float64Array(NY + 1), phiH: Math.PI / 6, meanT: 288, landFrac: 0, oceanDirty: true,
    };
    for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i; M.T[k] = 303 - 45 * SINP[j] * SINP[j]; M.W[k] = 0.6 * wsat(M.T[k]); M.soil[k] = 60;
    }
    update(M);
    for (let k = 0; k < N; k++) M.Ts[k] = M.ocean[k] ? M.T[k] : M.T[k] - LAPSE * Math.max(0, elev[k] - params.seaLevel);
    return M;
  }
  // call after changing parameters or terrain
  function update(M) {
    M.d = derived(M.P);
    if (M.s >= M.d.steps) M.s = 0;
    let land = 0;
    for (let k = 0; k < N; k++) { M.ocean[k] = M.elev[k] < M.P.seaLevel ? 1 : 0; M.kf[k] = M.ocean[k] ? 1 : LAND_MIX; if (!M.ocean[k]) land += AREA[(k / NX) | 0]; }
    M.landFrac = land / AREA_SUM;
    M.oceanDirty = true;
  }

  // ---------- winds ----------
  function winds(M) {
    const { P, d, T, u, v, p, tmp, tmp2, tmp3 } = M;
    const rho = P.rho, rhoA = 1.2 * Math.max(rho, 0.02);
    const Tzm = new Float64Array(NY);
    for (let j = 0; j < NY; j++) { let s = 0; for (let i = 0; i < NX; i++) s += T[j * NX + i]; Tzm[j] = s / NX; }
    // 熱帯収束帯 (ITCZ): 太陽の真下の緯度の半分を、約 1 か月遅れで追いかける
    const target = clamp(0.5 * M.dec, -20 * Math.PI / 180, 20 * Math.PI / 180);
    M.itcz += (target - M.itcz) * Math.min(1, M.dt / (30 * DAY));
    const phiH = clamp(30 * Math.PI / 180 * Math.pow(OMEGA_E / d.omega, 0.6) * Math.pow(rho, 0.1), 8 * Math.PI / 180, Math.PI / 2);
    M.phiH = phiH;
    const P0 = 350 * Math.sqrt(Math.max(rho, 0.02)), kth = 70 * Math.sqrt(Math.max(rho, 0.02));
    for (let k = 0; k < N; k++) tmp[k] = T[k] - Tzm[(k / NX) | 0];
    blur(tmp, tmp3, tmp2, 2);
    for (let k = 0; k < N; k++) tmp3[k] *= -kth;
    // 質量保存: 風が集まると空気がたまって低気圧が埋まる。定常状態では気圧の偏差が変形半径 L = c / √(f² + cβ) まで広がる
    // (1 − ∇·L²∇) p = p_thermal。これがないと赤道付近 (f ≈ 0) で暖かい点へ風が吸いこまれ続ける
    const KP = M.KP;
    for (let j = 0; j <= NY; j++) {
      const ph = Math.PI / 2 - j * DPHI, f = 2 * d.omega * Math.sin(ph), beta = 2 * d.omega * Math.cos(ph) / RAD;
      KP[j] = Math.min(C_GW * C_GW / (f * f + C_GW * beta + 1e-30), L_MAX * L_MAX);
    }
    diffuse(tmp3, KP, ONES, 1, null);
    for (let j = 0; j < NY; j++) {
      const ph = LAT[j] - M.itcz * COSP[j] * COSP[j], pd = -P0 * Math.cos(Math.PI * ph / phiH);
      for (let i = 0; i < NX; i++) { const k = j * NX + i; p[k] = pd + tmp3[k]; }
    }
    for (let j = 0; j < NY; j++) {
      const r = (1 + 3 * Math.exp(-((LAT[j] / (12 * Math.PI / 180)) ** 2))) / (1.5 * DAY);   // 赤道付近は摩擦を強く
      const f = 2 * d.omega * SINP[j], det = r * r + f * f, jn = Math.max(0, j - 1), js = Math.min(NY - 1, j + 1);
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        const gx = -(p[j * NX + (i + 1) % NX] - p[j * NX + (i + NX - 1) % NX]) / (2 * Math.max(DX[j], DY * 0.25) * rhoA);
        const gy = -(p[jn * NX + i] - p[js * NX + i]) / ((js - jn) * DY * rhoA);
        let uu = (r * gx + f * gy) / det, vv = (r * gy - f * gx) / det;
        const s = Math.hypot(uu, vv); if (s > 15) { uu *= 15 / s; vv *= 15 / s; }
        u[k] = uu; v[k] = vv;
        M.ur[k] = f * gy / det * (s > 15 ? 15 / s : 1); M.vr[k] = -f * gx / det * (s > 15 ? 15 / s : 1);   // 等圧線に沿う成分（収束しない）
      }
    }
    divergence(u, v, M.div, null);
  }
  function divergence(U, V, out, ocean) {
    for (let j = 0; j < NY; j++) {
      const jn = Math.max(0, j - 1), js = Math.min(NY - 1, j + 1);
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        const ke = j * NX + (i + 1) % NX, kw = j * NX + (i + NX - 1) % NX, kn = jn * NX + i, ks = js * NX + i;
        const g = (q) => (ocean && !ocean[q] ? 0 : 1);
        out[k] = (U[ke] * g(ke) - U[kw] * g(kw)) / (2 * Math.max(DX[j], DY * 0.25)) +
          (V[kn] * g(kn) * COSP[jn] - V[ks] * g(ks) * COSP[js]) / ((js - jn) * DY * Math.max(COSP[j], 0.05));
      }
    }
  }

  // ---------- ocean currents ----------
  function currents(M) {
    const { P, d, u, v, uo, vo, psi, ocean, tmp, tmp2 } = M;
    const rhoA = 1.2 * Math.max(P.rho, 0.02), CD = 1.3e-3, H = 600, WB = 3;
    for (let k = 0; k < N; k++) { const s = Math.hypot(u[k], v[k]); tmp[k] = rhoA * CD * s * u[k]; tmp2[k] = rhoA * CD * s * v[k]; }
    const Vs = M.tmp3;
    for (let j = 0; j < NY; j++) {
      const jn = Math.max(0, j - 1), js = Math.min(NY - 1, j + 1), beta = Math.max(2 * d.omega * COSP[j] / RAD, 2e-13);
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        const curl = ((tmp2[j * NX + (i + 1) % NX] - tmp2[j * NX + (i + NX - 1) % NX]) / (2 * DLAM) -
          (tmp[jn * NX + i] * COSP[jn] - tmp[js * NX + i] * COSP[js]) / ((js - jn) * DPHI)) / (RAD * Math.max(COSP[j], 0.05));
        Vs[k] = clamp(curl / (1025 * beta), -40, 40);
      }
    }
    psi.fill(0);
    for (let j = 0; j < NY; j++) {
      const o = j * NX;
      let l0 = -1; for (let i = 0; i < NX; i++) if (!ocean[o + i]) { l0 = i; break; }
      if (l0 < 0) continue;                                       // 陸のない緯度: 環流は閉じない
      let run = [];
      for (let q = 1; q <= NX; q++) {
        const i = (l0 + q) % NX;
        if (ocean[o + i]) { run.push(i); continue; }
        if (run.length) {
          let acc = 0;
          for (let r = run.length - 1; r >= 0; r--) { acc -= Vs[o + run[r]] * DX[j]; psi[o + run[r]] = acc; }
          for (let r = 0; r < Math.min(WB, run.length); r++) psi[o + run[r]] *= (r + 1) / (WB + 1);
          run = [];
        }
      }
    }
    for (let j = 0; j < NY; j++) {
      const jn = Math.max(0, j - 1), js = Math.min(NY - 1, j + 1), ph = LAT[j] * 180 / Math.PI;
      const th = (45 * Math.PI / 180) * Math.sign(ph) * Math.min(1, Math.abs(ph) / 12), ct = Math.cos(th), st = Math.sin(th);
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        if (!ocean[k]) { uo[k] = 0; vo[k] = 0; M.ug[k] = 0; M.vg[k] = 0; M.tmp[k] = 0; M.tmp2[k] = 0; continue; }
        const vg = (psi[j * NX + (i + 1) % NX] - psi[j * NX + (i + NX - 1) % NX]) / (2 * Math.max(DX[j], DY * 0.25) * H);
        const ug = -(psi[jn * NX + i] - psi[js * NX + i]) / ((js - jn) * DY * H);
        const ud = 0.025 * (u[k] * ct + v[k] * st), vd = 0.025 * (-u[k] * st + v[k] * ct);
        M.tmp[k] = ud; M.tmp2[k] = vd;
        let a = ug + ud, b = vg + vd;
        const s = Math.hypot(a, b); if (s > 1.2) { a *= 1.2 / s; b *= 1.2 / s; }
        if ((a > 0 && !ocean[j * NX + (i + 1) % NX]) || (a < 0 && !ocean[j * NX + (i + NX - 1) % NX])) a = 0;
        if ((b > 0 && !ocean[jn * NX + i]) || (b < 0 && !ocean[js * NX + i])) b = 0;
        uo[k] = a; vo[k] = b; M.ug[k] = ug; M.vg[k] = vg;
      }
    }
    divergence(M.tmp, M.tmp2, M.divo, ocean);
    M.oceanDirty = false;
  }

  // ---------- one time step ----------
  function step(M) {
    const { P, d, T, W, soil, ocean, elev, Ts, Q, alb, inv, prec, evap } = M;
    const dt = d.yearS / d.steps; M.dt = dt;
    const rho = Math.max(P.rho, 0.001), Ca = C_ATM * rho;
    const phase = M.s / d.steps, dec = Math.asin(Math.sin(P.obl * Math.PI / 180) * Math.sin(2 * Math.PI * phase));
    const sd = Math.sin(dec), cd = Math.cos(dec), lamS = -d.wsol * M.t;
    M.dec = dec;
    for (let k = 0; k < N; k++) Ts[k] = ocean[k] ? T[k] : T[k] - LAPSE * Math.max(0, elev[k] - P.seaLevel);
    winds(M);
    if (M.oceanDirty || M.s % 4 === 0) currents(M);

    // insolation, albedo, radiation
    const tauDry = 0.34 * Math.pow(rho, 0.75), rho2 = Math.pow(rho, 0.2);
    let upE = 0, downA = 0;
    for (let j = 0; j < NY; j++) {
      const sp = SINP[j], cp = COSP[j];
      let qMean = 0;
      if (!d.explicit) {
        const ch = clamp(-sp / cp * sd / cd, -1, 1), h0 = Math.acos(ch);
        qMean = d.S / Math.PI * (h0 * sp * sd + cp * cd * Math.sin(h0));
      }
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i;
        Q[k] = d.explicit ? d.S * Math.max(0, sp * sd + cp * cd * Math.cos(LON[i] - lamS)) : qMean;
        const tc = Ts[k] - 273.15, rh = Math.min(1, W[k] / wsat(Ts[k]));
        const cloud = clamp(0.4 + 0.5 * (rh - 0.65), 0.2, 0.6);
        let as;
        if (ocean[k]) as = 0.07 + 0.5 * smoothstep(-1, -6, tc);
        else as = 0.17 + 0.12 * clamp(1 - soil[k] / 60, 0, 1) + (0.62 - 0.2) * smoothstep(1, -9, tc);
        alb[k] = 1 - (1 - as) * (1 - 0.35 * cloud);
        const tau = tauDry + 0.25 * Math.sqrt(W[k] / 25) * rho2 + 0.5 * cloud;
        const eps = 1 / (1 + 0.75 * tau), t3 = Ts[k] ** 3;
        const C = ocean[k] ? C_OCEAN + Ca : Ca + C_GROUND;
        inv[k] = 1 / C;
        M.olr[k] = eps * SIG * t3 * Ts[k];
        T[k] += dt * (Q[k] * (1 - alb[k]) - M.olr[k]) / (C + dt * 4 * eps * SIG * t3);
        if (ocean[k] && M.divo[k] > 0 && T[k] > 284) {          // 湧昇: 深い冷たい水が上がる
          const t1 = 284 + (T[k] - 284) * Math.exp(-Math.min(M.divo[k], 2e-6) * 0.015 * dt);
          upE += (T[k] - t1) * C * AREA[j]; T[k] = t1;
        }
        if (ocean[k] && M.divo[k] < 0) downA += -M.divo[k] * C_OCEAN * AREA[j];
      }
    }
    // 湧昇で深海へ移った熱は、沈み込む海域へ戻す（全体の熱は保存）
    if (upE > 0 && downA > 0) for (let k = 0; k < N; k++) if (ocean[k] && M.divo[k] < 0) T[k] += upE * (-M.divo[k]) * C_OCEAN * inv[k] / downA;

    // heat transport: advection (air over land, currents over sea) and eddy diffusion
    const { ueff, veff, u, v, uo, vo } = M;
    for (let k = 0; k < N; k++) {
      const Co = ocean[k] ? C_OCEAN : 0, C = 1 / inv[k];
      // 空気が運ぶ熱は等圧線に沿う成分だけ（収束して上昇する分は潜熱と拡散で表す）。海の環流は深い層まで動くので表層だけより多くの熱を運ぶ
      ueff[k] = (0.35 * Ca * M.ur[k] + 4 * Co * M.ug[k]) / C; veff[k] = (0.35 * Ca * M.vr[k] + 4 * Co * M.vg[k]) / C;   // 地表風が運ぶのは境界層の熱だけ
    }
    {
      // 地表の風は収束・発散するので移流だけでは熱が保存しない → 全体の熱を保つよう一様に補正
      let e0 = 0, e1 = 0, ca = 0;
      for (let k = 0; k < N; k++) { const a = AREA[(k / NX) | 0] / inv[k]; e0 += T[k] * a; ca += a; }
      advect(T, ueff, veff, dt, M.tmp);
      for (let k = 0; k < N; k++) e1 += T[k] * AREA[(k / NX) | 0] / inv[k];
      const sh = (e0 - e1) / ca; for (let k = 0; k < N; k++) T[k] += sh;
    }
    // 大気の渦による熱の拡散: 循環セルの外側（温帯低気圧の通り道）で強く、熱帯でもハドレー循環の分を足す
    const Da = 1.0e6 * clamp(Math.sqrt(OMEGA_E / d.omega), 0.3, 4) * Math.pow(rho, 0.3);
    const phiS = M.phiH + 12 * Math.PI / 180, KH = M.KH, KW = M.KW;
    for (let j = 0; j <= NY; j++) {
      const ph = Math.abs(Math.PI / 2 - j * DPHI), g = 0.4 + 1.4 * Math.exp(-(((ph - phiS) / (20 * Math.PI / 180)) ** 2)) + 0.8 * Math.exp(-((ph / M.phiH) ** 2));
      KH[j] = Ca * Da * g; KW[j] = 2 * Da * g;
    }
    diffuse(T, KH, inv, dt, M.kf);

    // water: evaporation, precipitation, soil bucket, transport
    for (let k = 0; k < N; k++) Ts[k] = ocean[k] ? T[k] : T[k] - LAPSE * Math.max(0, elev[k] - P.seaLevel);
    for (let j = 0; j < NY; j++) {
      const jn = Math.max(0, j - 1), js = Math.min(NY - 1, j + 1);
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i, ws = wsat(Ts[k]), sp = Math.hypot(u[k], v[k]);
        let kE = 0.22 * (1 + sp / 6) / DAY;
        if (ocean[k]) { if (Ts[k] < 271) kE *= 0.2; } else kE *= clamp(soil[k] / 120, 0, 1);
        let e = Math.max(0, ws - W[k]) * (1 - Math.exp(-kE * dt));
        if (!ocean[k]) { e = Math.min(e, soil[k]); soil[k] -= e; }
        W[k] += e; evap[k] = e;
        let lift = 0;
        if (!ocean[k]) {
          const h = (q) => (ocean[q] ? 0 : elev[q] - P.seaLevel);
          const hx = (h(j * NX + (i + 1) % NX) - h(j * NX + (i + NX - 1) % NX)) / (2 * Math.max(DX[j], DY * 0.25));
          const hy = (h(jn * NX + i) - h(js * NX + i)) / ((js - jn) * DY);
          lift = clamp((u[k] * hx + v[k] * hy) / 0.03, -1, 2);
        }
        const conv = clamp(-M.div[k] / 4e-6, -1.5, 2);
        const gT = Math.abs(T[jn * NX + i] - T[js * NX + i]) / ((js - jn) * DY), storm = clamp(gT / 8e-6, 0, 1.5);   // 南北の気温差が大きい所 = 温帯低気圧の通り道
        const rhc = clamp(0.80 - 0.22 * conv - 0.30 * lift - 0.12 * storm, 0.45, 1.05);
        const pr = Math.max(0, W[k] - rhc * ws) * (1 - Math.exp(-dt / (0.6 * DAY))) + W[k] * (1 - Math.exp(-dt / (60 * DAY)));
        W[k] -= pr; prec[k] = pr / dt * DAY;
        T[k] += 2.5e6 * (pr - e) * inv[k];   // 蒸発で冷え、雨になる所で潜熱が放出される
        if (!ocean[k]) soil[k] = Math.min(150, soil[k] + pr);
      }
    }
    let w0 = 0, w1 = 0;
    for (let k = 0; k < N; k++) w0 += W[k] * AREA[(k / NX) | 0];
    advect(W, u, v, dt, M.tmp);
    // 風の収束で水蒸気が集まり、発散域（亜熱帯高圧帯）は乾く
    for (let k = 0; k < N; k++) W[k] *= Math.exp(-clamp(M.div[k] * dt, -0.3, 0.3));
    for (let k = 0; k < N; k++) w1 += W[k] * AREA[(k / NX) | 0];
    if (w1 > 0) for (let k = 0; k < N; k++) W[k] *= w0 / w1;
    M.tmp2.fill(1);
    diffuse(W, KW, M.tmp2, dt);
    for (let k = 0; k < N; k++) if (W[k] < 0) W[k] = 0;

    // monthly statistics → climate classes once a year
    const m = month(M);
    for (let k = 0; k < N; k++) { M.Tsum[m * N + k] += Ts[k] - 273.15; M.Psum[m * N + k] += prec[k] * dt / DAY; }
    M.cnt[m]++;
    for (let k = 0; k < N; k++) { if (!(T[k] > 150)) T[k] = 150; else if (T[k] > 450) T[k] = 450; if (!(W[k] >= 0)) W[k] = 0; }   // 極端な設定でも壊れないように
    M.t += dt; M.s++;
    if (M.s >= d.steps) { M.s = 0; M.year++; finishYear(M); }
    let s = 0; for (let k = 0; k < N; k++) s += Ts[k] * AREA[(k / NX) | 0]; M.meanT = s / AREA_SUM;
  }

  // 時間を進めずに風と海流だけ計算する（開始前や一時停止中の表示用）
  function diagnose(M) {
    const dt = M.dt; M.dt = 0;
    for (let k = 0; k < N; k++) M.Ts[k] = M.ocean[k] ? M.T[k] : M.T[k] - LAPSE * Math.max(0, M.elev[k] - M.P.seaLevel);
    winds(M); currents(M);
    M.dt = dt;
  }

  // 暦の月 (0 = 1 月)。年の始まり (phase 0) は北半球の春分 = 3 月 20 日ごろ
  function month(M) { return Math.min(11, Math.floor(((M.s / M.d.steps + 79 / 365) % 1) * 12)); }

  function finishYear(M) {
    const w = M.haveClim ? 0.5 : 1, T12 = new Float64Array(12), P12 = new Float64Array(12);
    for (let m = 0; m < 12; m++) {
      const c = Math.max(1, M.cnt[m]);
      for (let k = 0; k < N; k++) {
        const o = m * N + k;
        M.Tclim[o] = (1 - w) * M.Tclim[o] + w * M.Tsum[o] / c;
        M.Pclim[o] = (1 - w) * M.Pclim[o] + w * M.Psum[o];
      }
    }
    M.Tsum.fill(0); M.Psum.fill(0); M.cnt.fill(0); M.haveClim = true;
    classifyAll(M, T12, P12);
  }
  function classifyAll(M) {
    const T12 = new Float64Array(12), P12 = new Float64Array(12), idx = {};
    root.Koppen.CODES.forEach((c, i) => { idx[c] = i; });
    for (let k = 0; k < N; k++) {
      let ta = 0, pa = 0;
      for (let m = 0; m < 12; m++) { T12[m] = M.Tclim[m * N + k]; P12[m] = M.Pclim[m * N + k]; ta += T12[m] / 12; pa += P12[m]; }
      M.Tann[k] = ta; M.Pann[k] = pa;
      M.koppen[k] = M.ocean[k] || !M.haveClim ? -1 : idx[root.Koppen.classify(T12, P12)];
    }
  }

  root.Climate = { create, update, step, diagnose, derived, classifyAll, month, wsat, NX, NY, N, LAT, LON, AREA, DAY };
})(typeof window !== 'undefined' ? window : globalThis);
