// Physics tables and cross sections for the collider simulator. Units: GeV; cross sections in pb.
// Loads in the browser (window.CG) and in node (globalThis.CG); event.js adds the event generator.
(function (root) {
  'use strict';
  const PI = Math.PI, PB = 0.3893794e9;           // 1 GeV^-2 in pb
  const mZ = 91.1876, GZ = 2.4952, mW = 80.377, GW = 2.085, mH = 125.25, GH = 0.0041, mt = 172.5, Gt = 1.42;
  const SW2 = 0.2312, GF = 1.1663788e-5, ASMZ = 0.118;
  const ME = 0.000511, MMU = 0.10566, MTAU = 1.77686, MP = 0.93827;

  const alphaEM = (Q) => 1 / Math.min(137.036, 128.9 - 1.3 * Math.log(Math.max(Q, 1e-3) / mZ));
  const alphaS = (Q) => { Q = Math.max(Q, 1.2); return ASMZ / (1 + ASMZ * 23 / (12 * PI) * Math.log(Q * Q / (mZ * mZ))); };

  // charge, weak isospin, colours, mass used for the open-production threshold (lightest hadron pair for quarks)
  const FER = {
    e: [-1, -0.5, 1, ME], mu: [-1, -0.5, 1, MMU], tau: [-1, -0.5, 1, MTAU],
    u: [2 / 3, 0.5, 3, 0.14], d: [-1 / 3, -0.5, 3, 0.14], s: [-1 / 3, -0.5, 3, 0.495],
    c: [2 / 3, 0.5, 3, 1.865], b: [-1 / 3, -0.5, 3, 5.28], t: [2 / 3, 0.5, 3, mt],
  };
  const gv = (f) => FER[f][1] - 2 * FER[f][0] * SW2, ga = (f) => FER[f][1];

  function chi(s) {
    const k = 1 / (4 * SW2 * (1 - SW2)), d = (s - mZ * mZ) ** 2 + (mZ * GZ) ** 2;
    return [k * s * (s - mZ * mZ) / d, k * k * s * s / d];
  }

  // l+l- -> f fbar through gamma*/Z (Born, threshold factors, QCD factor for quarks).
  // afb: angular shape (1 + c^2) + afb * c, c = cos of the angle between f and the incoming lepton
  function llFF(s, f) {
    const [Qf, , Nc, m] = FER[f], r = 4 * m * m / s;
    if (r >= 1) return { sig: 0, afb: 0 };
    const b = Math.sqrt(1 - r), ve = gv('e'), ae = ga('e'), vf = gv(f), af = ga(f), [rc, c2] = chi(s), QQ = -Qf;
    const vec = QQ * QQ + 2 * QQ * ve * vf * rc + (ve * ve + ae * ae) * vf * vf * c2;
    const ax = (ve * ve + ae * ae) * af * af * c2;
    const C2 = 2 * QQ * ae * af * rc + 4 * ve * ae * vf * af * c2;
    const al = alphaEM(Math.sqrt(s));
    let sig = 4 * PI * al * al / (3 * s) * Nc * (b * (3 - b * b) / 2 * vec + b * b * b * ax);
    if (Nc === 3) sig *= 1 + alphaS(Math.sqrt(s)) / PI;
    return { sig: sig * PB, afb: 2 * C2 / (vec + ax) };
  }

  // same-flavour lepton pair (Bhabha-like): QED s+t channel inside |cos| < CMAX plus the Z resonant part
  const CMAX = 0.9;
  const bhabhaB = (c) => { const s2 = (1 - c) / 2, c2 = (1 + c) / 2; return (1 + c2 * c2) / (s2 * s2) - 2 * c2 * c2 / s2 + (1 + c * c) / 2; };
  let BHI = 0;
  for (let i = 0; i < 4000; i++) BHI += bhabhaB(-CMAX + (i + 0.5) * 2 * CMAX / 4000) * 2 * CMAX / 4000;
  function bhabha(s) {
    const al = alphaEM(Math.sqrt(s)), qed = PI * al * al / s * BHI * PB;
    const z = llFF(s, 'mu').sig - 4 * PI * al * al / (3 * s) * PB;
    return Math.max(0, qed + z * (CMAX + CMAX ** 3 / 3) / (4 / 3));
  }
  const GGI = 2 * Math.log((1 + CMAX) / (1 - CMAX)) - 2 * CMAX;
  const llGG = (s) => { const al = 1 / 137.036; return PI * al * al / s * GGI * PB; };

  const soft = (x, w) => (x / w > 40 ? x : w * Math.log1p(Math.exp(x / w)));
  // W and Z pairs: fits of the shape b * (ln(s/m^2) + c) / s to the LEP2 / ILC Born values
  const llWW = (s) => Math.max(0, 325500 * Math.sqrt(soft(1 - 4 * mW * mW / s, 0.01)) * (Math.log(s / (mW * mW)) + 1.687) / s);
  const llZZ = (s) => Math.max(0, 31400 * Math.sqrt(soft(1 - 4 * mZ * mZ / s, 0.01)) * (Math.log(s / (mZ * mZ)) + 1.47) / s);
  function llZH(s) {
    if (s <= (mZ + mH) ** 2) return 0;
    const l = (1 - (mH + mZ) ** 2 / s) * (1 - (mH - mZ) ** 2 / s), ve = -1 + 4 * SW2;
    return GF * GF * mZ ** 4 / (96 * PI * s) * (ve * ve + 1) * Math.sqrt(l) * (l + 12 * mZ * mZ / s) / (1 - mZ * mZ / s) ** 2 * PB;
  }
  // W-boson fusion to nu nubar H: effective-W approximation with a threshold correction
  function llVVH(s) {
    if (s <= mH * mH * 1.05) return 0;
    const r = mH * mH / s, ewa = GF ** 3 * mW ** 4 / (4 * Math.SQRT2 * PI ** 3) * ((1 + r) * Math.log(1 / r) - 2 * (1 - r));
    return Math.max(0, 0.85 * ewa * Math.pow(1 - Math.sqrt(r), 1.5)) * PB;
  }

  // vector resonances made in l+l- (Gll = partial width to one lepton pair), plus H for mu+mu- beams.
  // Each is a Breit-Wigner smeared by the beam energy spread (area-normalised pseudo-Voigt).
  const RES = [
    { key: 'phi', sym: 'φ', M: 1.019461, G: 4.249e-3, Gll: 1.27e-6 },
    { key: 'jpsi', sym: 'J/ψ', M: 3.0969, G: 92.6e-6, Gll: 5.53e-6 },
    { key: 'psi2', sym: 'ψ(2S)', M: 3.6861, G: 294e-6, Gll: 2.33e-6 },
    { key: 'psi3', sym: 'ψ(3770)', M: 3.7737, G: 27.2e-3, Gll: 0.262e-6 },
    { key: 'ups1', sym: 'Υ(1S)', M: 9.4603, G: 54.02e-6, Gll: 1.34e-6 },
    { key: 'ups2', sym: 'Υ(2S)', M: 10.02326, G: 31.98e-6, Gll: 0.612e-6 },
    { key: 'ups3', sym: 'Υ(3S)', M: 10.3552, G: 20.32e-6, Gll: 0.443e-6 },
    { key: 'ups4', sym: 'Υ(4S)', M: 10.5794, G: 20.5e-3, Gll: 0.272e-6 },
  ];
  const RES_H = { key: 'H', sym: 'H', M: mH, G: GH, Gll: 2.18e-4 * GH, spin0: true };
  function voigt(x, G, sg) {
    const fg = 2.35482 * sg, fl = G;
    const f = Math.pow(fg ** 5 + 2.69269 * fg ** 4 * fl + 2.42843 * fg ** 3 * fl ** 2 + 4.47163 * fg ** 2 * fl ** 3 + 0.07842 * fg * fl ** 4 + fl ** 5, 0.2);
    const q = fl / f, eta = 1.36603 * q - 0.47719 * q * q + 0.11116 * q ** 3;
    const L = (f / 2) / (PI * (x * x + f * f / 4)), Gs = Math.exp(-4 * Math.LN2 * x * x / (f * f)) * 2 * Math.sqrt(Math.LN2 / PI) / f;
    return eta * L + (1 - eta) * Gs;
  }
  const SPREAD = { e: 4e-4, mu: 3e-5 };            // sigma of sqrt(s) / sqrt(s)
  function resSig(R, rs, lep) {
    const A = (R.spin0 ? 2 : 6) * PI * PI * R.Gll / (R.M * R.M);
    return A * voigt(rs - R.M, R.G, SPREAD[lep] * rs) * PB;
  }
  const resList = (lep) => (lep === 'mu' ? RES.concat([RES_H]) : RES);

  // ---------------- proton parton densities (fixed scale Q = 100 GeV) ----------------
  // x f(x) = N x^a (1-x)^b. Flavour codes: 0 g, 1 d, 2 u, 3 s, 4 c, 5 b, negative = anti; array index = code + 5
  const LGC = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  function lgam(x) { let y = x, t = x + 5.5; t -= (x + 0.5) * Math.log(t); let s = 1.000000000190015; for (const c of LGC) s += c / ++y; return -t + Math.log(2.5066282746310005 * s / x); }
  const beta = (a, b) => Math.exp(lgam(a) + lgam(b) - lgam(a + b));
  const PAR = { uv: [0.47, 3.7], dv: [0.43, 4.8], sea: [-0.48, 6.9], g: [-0.55, 9.2], seaMom: 0.18, sFrac: [1, 1, 0.6, 0.25, 0.12] };
  const NX = 900, LX0 = Math.log(1e-9), DLX = -LX0 / (NX - 1), GRID = new Float64Array(NX * 13);
  const shape = (x, N, p) => N * Math.pow(x, p[0]) * Math.pow(1 - x, p[1]);
  function buildPDF(par) {
    Object.assign(PAR, par || {});
    const N_uv = 2 / beta(PAR.uv[0], PAR.uv[1] + 1), N_dv = 1 / beta(PAR.dv[0], PAR.dv[1] + 1);
    const momV = N_uv * beta(PAR.uv[0] + 1, PAR.uv[1] + 1) + N_dv * beta(PAR.dv[0] + 1, PAR.dv[1] + 1);
    const sfs = PAR.sFrac.reduce((a, b) => a + b, 0);
    const N_sea = PAR.seaMom / (2 * sfs) / beta(PAR.sea[0] + 1, PAR.sea[1] + 1);
    const N_g = (1 - momV - PAR.seaMom) / beta(PAR.g[0] + 1, PAR.g[1] + 1);
    for (let k = 0; k < NX; k++) {
      const x = Math.min(Math.exp(LX0 + k * DLX), 1 - 1e-12), sea = shape(x, N_sea, PAR.sea), o = k * 13;
      const uv = shape(x, N_uv, PAR.uv), dv = shape(x, N_dv, PAR.dv);
      GRID[o + 5] = shape(x, N_g, PAR.g);
      for (let f = 1; f <= 5; f++) { const q = sea * PAR.sFrac[f - 1]; GRID[o + 5 + f] = q; GRID[o + 5 - f] = q; }
      GRID[o + 6] += dv; GRID[o + 7] += uv; GRID[o + 11] = uv; GRID[o + 12] = dv;   // 11, 12: valence u, d alone
    }
    return { momV, momG: 1 - momV - PAR.seaMom };
  }
  buildPDF();
  // fill out[0..12] with x f(x) (index code+5; 11 = u valence, 12 = d valence); anti: antiproton
  function xf(x, out, anti) {
    if (x >= 1) { out.fill(0); return out; }
    let t = (Math.log(x) - LX0) / DLX; if (t < 0) t = 0;
    const k = Math.min(NX - 2, Math.floor(t)), w = t - k, a = k * 13, b = a + 13;
    for (let i = 0; i < 13; i++) out[i] = GRID[a + i] * (1 - w) + GRID[b + i] * w;
    if (anti) { for (let f = 1; f <= 5; f++) { const q = out[5 + f]; out[5 + f] = out[5 - f]; out[5 - f] = q; } }
    return out;
  }

  // ---------------- hadron collider processes ----------------
  // 2 -> 1: list of [code from beam 1, code from beam 2, coupling]; sigma = pref * int dy sum c xf1 xf2
  const Vud = 0.9494, Vus = 0.0506;
  const PAIRS = { W: [], Z: [], H: [[0, 0, 1]] };
  for (const [q, a, c] of [[2, 1, Vud], [2, 3, Vus], [4, 3, Vud], [4, 1, Vus]]) {
    PAIRS.W.push([q, -a, c], [-a, q, c], [a, -q, c], [-q, a, c]);
  }
  for (let q = 1; q <= 5; q++) { const f = ['', 'd', 'u', 's', 'c', 'b'][q], c = gv(f) ** 2 + ga(f) ** 2; PAIRS.Z.push([q, -q, c], [-q, q, c]); }
  // K factors: one number per process fixed to measured cross sections (shape of the PDF fitted to their energy dependence)
  const K = { W: 1.68, Z: 1.70, H: 2.74, tt: 1.28, HH: 6.48e-12, jj: 1, NC: 1, CC: 1 };
  const PREF = {
    W: () => Math.SQRT2 * PI / 3 * GF * (0.1071 + 0.1063) * K.W,              // W -> e nu, mu nu
    Z: () => Math.SQRT2 * PI / 3 * GF * (0.03363 + 0.03366) * 0.968 * K.Z,  // Z -> ee, mumu in 66-116 GeV
    H: () => GF * alphaS(mH) ** 2 / (288 * Math.SQRT2 * PI) * K.H,
  };
  const MASS1 = { W: mW, Z: mZ, H: mH };
  const _a = new Float64Array(13), _b = new Float64Array(13);
  function pairSum(pairs, f1, f2) { let s = 0; for (const [i, j, c] of pairs) s += c * f1[i + 5] * f2[j + 5]; return s; }
  function sig1(proc, s, pbar, M) {
    M = M || MASS1[proc];
    const tau = M * M / s; if (tau >= 1) return 0;
    const Y = -0.5 * Math.log(tau), n = 64, h = 2 * Y / n, rt = Math.sqrt(tau);
    let sum = 0;
    for (let k = 0; k <= n; k++) {
      const y = -Y + k * h, w = k === 0 || k === n ? 1 : k % 2 ? 4 : 2;
      sum += w * pairSum(PAIRS[proc], xf(rt * Math.exp(y), _a, false), xf(rt * Math.exp(-y), _b, pbar));
    }
    return PREF[proc]() * sum * h / 3 * PB;
  }

  // 2 -> 2: d sigma / (dy3 dy4 dpT^2) = sum x1 f1 x2 f2 dsigma/dt (massless dijets, massive t tbar, H H)
  const PTJ = 20;                                       // jet pT threshold for the dijet process
  const ME2 = {                                         // |M|^2 / g^4, averaged (Combridge et al.)
    A: (s, t, u) => 4 / 9 * (s * s + u * u) / (t * t),
    B: (s, t, u) => 4 / 9 * ((s * s + u * u) / (t * t) + (s * s + t * t) / (u * u)) - 8 / 27 * s * s / (t * u),
    C: (s, t, u) => 4 / 9 * (t * t + u * u) / (s * s),
    D: (s, t, u) => 4 / 9 * ((s * s + u * u) / (t * t) + (t * t + u * u) / (s * s)) - 8 / 27 * u * u / (s * t),
    E: (s, t, u) => 32 / 27 * (t * t + u * u) / (t * u) - 8 / 3 * (t * t + u * u) / (s * s),
    F: (s, t, u) => 1 / 6 * (t * t + u * u) / (t * u) - 3 / 8 * (t * t + u * u) / (s * s),
    G: (s, t, u) => -4 / 9 * (s * s + u * u) / (s * u) + (u * u + s * s) / (t * t),
    H: (s, t, u) => 9 / 2 * (3 - t * u / (s * s) - s * u / (t * t) - s * t / (u * u)),
  };
  // channels at one phase-space point: push [weight, code1, code2, code3, code4] (code3 sits at y3)
  function chanJJ(f1, f2, s, t, u, out) {
    const g1 = f1[5], g2 = f2[5];
    out.push([0.5 * ME2.H(s, t, u) * g1 * g2, 0, 0, 0, 0]);
    const F = 0.5 * ME2.F(s, t, u) * g1 * g2;
    for (let q = 1; q <= 5; q++) out.push([F, 0, 0, q, -q], [F, 0, 0, -q, q]);
    for (let q = -5; q <= 5; q++) {
      if (!q) continue;
      const a = f1[q + 5], b = f2[q + 5];
      const ag = 0.5 * a * g2, gb = 0.5 * g1 * b;
      out.push([ME2.G(s, t, u) * ag, q, 0, q, 0], [ME2.G(s, u, t) * ag, q, 0, 0, q]);
      out.push([ME2.G(s, u, t) * gb, 0, q, q, 0], [ME2.G(s, t, u) * gb, 0, q, 0, q]);
      for (let r = -5; r <= 5; r++) {
        if (!r) continue;
        const w = a * f2[r + 5], h = 0.5 * w;
        if (w <= 0) continue;
        if (r === q) out.push([0.5 * ME2.B(s, t, u) * w, q, r, q, r]);
        else if (r !== -q) out.push([ME2.A(s, t, u) * h, q, r, q, r], [ME2.A(s, u, t) * h, q, r, r, q]);
        else {
          out.push([ME2.D(s, t, u) * h, q, r, q, r], [ME2.D(s, u, t) * h, q, r, r, q], [0.5 * ME2.E(s, t, u) * w, q, r, 0, 0]);
          const C = ME2.C(s, t, u) * h, sg = Math.sign(q);
          for (let p = 1; p <= 5; p++) if (p !== Math.abs(q)) out.push([C, q, r, sg * p, -sg * p], [C, q, r, -sg * p, sg * p]);
        }
      }
    }
  }
  function chanTT(f1, f2, s, t, u, out) {
    const m2 = mt * mt, t1 = (m2 - t) / s, t2 = (m2 - u) / s, rho = 4 * m2 / s;
    const gg = 0.5 * (1 / (6 * t1 * t2) - 3 / 8) * (t1 * t1 + t2 * t2 + rho - rho * rho / (4 * t1 * t2)) * f1[5] * f2[5];
    out.push([gg, 0, 0, 6, -6], [gg, 0, 0, -6, 6]);
    const qq = 0.5 * 4 / 9 * (t1 * t1 + t2 * t2 + rho / 2);
    for (let q = -5; q <= 5; q++) {
      if (!q) continue;
      const w = qq * f1[q + 5] * f2[-q + 5];
      out.push([w, q, -q, 6, -6], [w, q, -q, -6, 6]);
    }
  }
  // gg -> HH: model partonic cross section A b^3 (4 mH^2 / s), weight sigma/(s b) per unit t (calibrated)
  function chanHH(f1, f2, s, t, u, out) {
    const b = Math.sqrt(Math.max(0, 1 - 4 * mH * mH / s));
    out.push([b * b * (4 * mH * mH / s) / s * f1[5] * f2[5] * s * s / PI, 0, 0, 25, 25]);
  }
  const P22 = {
    jj: { m: 0, ptmin: PTJ, chan: chanJJ, scale: (pt) => pt },
    tt: { m: mt, ptmin: 0, chan: chanTT, scale: () => mt },
    HH: { m: mH, ptmin: 0, chan: chanHH, scale: () => 2 * mH, noAlpha: true },
  };
  // weight of one point; u = 3 numbers in [0,1); fills out with channels when given
  function w22(proc, s, pbar, u1, u2, u3, out) {
    const P = P22[proc], rs = Math.sqrt(s), m = P.m, mT0 = Math.sqrt(P.ptmin * P.ptmin + m * m);
    if (2 * Math.max(mT0, 1) >= rs) return null;
    const a = mT0 * mT0 || 1, bb = s / 4, inv = 1 / a - u1 * (1 / a - 1 / bb), mT2 = 1 / inv;
    const pt2 = mT2 - m * m, mT = Math.sqrt(mT2), Y = Math.log(rs / mT);
    const y3 = (2 * u2 - 1) * Y, y4 = (2 * u3 - 1) * Y;
    const x1 = mT * (Math.exp(y3) + Math.exp(y4)) / rs, x2 = mT * (Math.exp(-y3) + Math.exp(-y4)) / rs;
    if (x1 >= 1 || x2 >= 1) return null;
    const dy = y3 - y4, sh = 2 * mT2 * (1 + Math.cosh(dy)), th = m * m - mT2 * (1 + Math.exp(-dy)), uh = m * m - mT2 * (1 + Math.exp(dy));
    const jac = mT2 * mT2 * (1 / a - 1 / bb) * 4 * Y * Y;
    const as = P.noAlpha ? 1 : alphaS(P.scale(Math.sqrt(pt2)));
    const list = out || [];
    list.length = 0;
    P.chan(xf(x1, _a, false), xf(x2, _b, pbar), sh, th, uh, list);
    let sum = 0;
    for (const c of list) sum += c[0];
    const norm = PI * as * as / (sh * sh) * jac * K[proc] * PB;
    return { w: sum * norm, norm, x1, x2, y3, y4, pt2, mT, sh, th, uh, list };
  }
  function halton(i, b) { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; }
  function sig22(proc, s, pbar, n) {
    n = n || 3000;
    let sum = 0, max = 0;
    for (let i = 1; i <= n; i++) {
      const r = w22(proc, s, pbar, halton(i, 2), halton(i, 3), halton(i, 5));
      if (r) { sum += r.w; if (r.w > max) max = r.w; }
    }
    return { sig: sum / n, max };
  }

  // ---------------- e- p deep inelastic scattering (Q^2 > Q2MIN, y < 0.9) ----------------
  const Q2MIN = 100, YMAX = 0.9;
  function wDIS(proc, s, u1, u2) {
    const lq0 = Math.log(Q2MIN), lq1 = Math.log(s * YMAX);
    if (lq1 <= lq0) return null;
    const lq = lq0 + u1 * (lq1 - lq0), Q2 = Math.exp(lq), lx0 = lq - Math.log(s * YMAX), lx = lx0 * (1 - u2), x = Math.exp(lx);
    const y = Q2 / (x * s), f = xf(x, _a, false), jac = (lq1 - lq0) * -lx0 * Q2 * x;
    let w;
    if (proc === 'NC') {
      const al = alphaEM(Math.sqrt(Q2));
      let F2 = 0;
      for (let q = 1; q <= 5; q++) F2 += FER[['', 'd', 'u', 's', 'c', 'b'][q]][0] ** 2 * (f[5 + q] + f[5 - q]);
      w = 2 * PI * al * al / (x * Q2 * Q2) * (1 + (1 - y) ** 2) * F2;
    } else {
      const prop = (mW * mW / (Q2 + mW * mW)) ** 2;
      w = GF * GF / (2 * PI * x) * prop * (f[7] + f[9] + (1 - y) ** 2 * (f[4] + f[2]));
    }
    return { w: w * jac * K[proc] * PB, x, Q2, y, f };
  }
  function sigDIS(proc, s, n) {
    n = n || 3000;
    let sum = 0, max = 0;
    for (let i = 1; i <= n; i++) { const r = wDIS(proc, s, halton(i, 2), halton(i, 3)); if (r) { sum += r.w; if (r.w > max) max = r.w; } }
    return { sig: sum / n, max };
  }

  // total and inelastic pp / ppbar cross sections (PDG-style fit; elastic fraction grows with ln s)
  function sigInel(s, pbar) {
    const s0 = (2 * MP + 2.076) ** 2, L = Math.log(s / s0);
    const tot = 33.73 + 0.293 * L * L + 13.67 * Math.pow(s, -0.412) + (pbar ? 1 : -1) * 7.77 * Math.pow(s, -0.5626);
    return tot * (1 - (0.17 + 0.0072 * Math.max(L, 0))) * 1e9;   // mb -> pb
  }

  // ---------------- beams and process lists ----------------
  const BEAMS = {
    ee: { sym: 'e⁺e⁻', lep: 'e', min: 1, a: 'e-', b: 'e+' },
    mm: { sym: 'μ⁺μ⁻', lep: 'mu', min: 1, a: 'mu-', b: 'mu+' },
    pp: { sym: 'pp', had: true, min: 5, a: 'p', b: 'p' },
    ppb: { sym: 'pp̄', had: true, pbar: true, min: 5, a: 'p', b: 'pbar' },
    ep: { sym: 'e⁻p', dis: true, min: 15, a: 'e-', b: 'p', ratio: 920 / 27.5 },
  };
  const PROCS = {
    lep: [
      { id: 'qq', sym: 'qq̄', name: 'クォーク対' }, { id: 'tt', sym: 'tt̄', name: 'トップ対' },
      { id: 'll1', sym: '', name: '' }, { id: 'll2', sym: '', name: '' }, { id: 'tautau', sym: 'τ⁺τ⁻', name: 'タウ対' },
      { id: 'gg', sym: 'γγ', name: '光子対' }, { id: 'res', sym: '共鳴', name: '共鳴' },
      { id: 'WW', sym: 'W⁺W⁻', name: 'W 対' }, { id: 'ZZ', sym: 'ZZ', name: 'Z 対' },
      { id: 'ZH', sym: 'ZH', name: 'ヒッグス' }, { id: 'vvH', sym: 'ννH', name: 'W 融合' },
    ],
    had: [
      { id: 'inel', sym: '非弾性', name: '非弾性' }, { id: 'jj', sym: 'jj', name: 'ジェット対' },
      { id: 'W', sym: 'W→ℓν', name: 'W' }, { id: 'Z', sym: 'Z→ℓℓ', name: 'Z' }, { id: 'tt', sym: 'tt̄', name: 'トップ対' },
      { id: 'H', sym: 'gg→H', name: 'ヒッグス' }, { id: 'HH', sym: 'HH', name: 'ヒッグス対' },
    ],
    dis: [{ id: 'NC', sym: 'NC', name: '中性カレント' }, { id: 'CC', sym: 'CC', name: '荷電カレント' }],
  };
  function procList(beam) {
    const B = BEAMS[beam];
    if (B.had) return PROCS.had;
    if (B.dis) return PROCS.dis;
    const same = B.lep === 'e' ? 'e⁺e⁻' : 'μ⁺μ⁻', other = B.lep === 'e' ? 'μ⁺μ⁻' : 'e⁺e⁻';
    return PROCS.lep.map((p) => (p.id === 'll1' ? { id: 'll1', sym: same, name: '同じレプトン対' } : p.id === 'll2' ? { id: 'll2', sym: other, name: 'レプトン対' } : p));
  }
  const QFL = ['u', 'd', 's', 'c', 'b'];
  // cross section of one process at sqrt(s) = rs, in pb. n: Monte Carlo points for 2->2 and DIS
  function sigma(beam, id, rs, n) {
    const B = BEAMS[beam], s = rs * rs;
    if (rs < B.min) return 0;
    if (B.had) {
      if (id === 'inel') return sigInel(s, B.pbar);
      if (PAIRS[id]) return sig1(id, s, B.pbar);
      return sig22(id, s, B.pbar, n).sig;
    }
    if (B.dis) return sigDIS(id, s, n).sig;
    const lep = B.lep;
    switch (id) {
      case 'qq': return QFL.reduce((a, f) => a + llFF(s, f).sig, 0);
      case 'tt': return llFF(s, 't').sig;
      case 'll1': return bhabha(s);
      case 'll2': return llFF(s, lep === 'e' ? 'mu' : 'e').sig;
      case 'tautau': return llFF(s, 'tau').sig;
      case 'gg': return llGG(s);
      case 'res': return resList(lep).reduce((a, R) => a + resSig(R, rs, lep), 0);
      case 'WW': return llWW(s);
      case 'ZZ': return llZZ(s);
      case 'ZH': return llZH(s);
      case 'vvH': return llVVH(s);
    }
    return 0;
  }

  root.CG = {
    PI, PB, mZ, GZ, mW, GW, mH, GH, mt, Gt, SW2, GF, ME, MMU, MTAU, MP, CMAX, Q2MIN, YMAX, PTJ, SPREAD,
    alphaEM, alphaS, FER, llFF, bhabhaB, bhabha, llGG, llWW, llZZ, llZH, llVVH, RES, RES_H, resSig, resList,
    xf, buildPDF, PAR, PAIRS, PREF, sig1, P22, w22, sig22, wDIS, sigDIS, sigInel, halton, K, BEAMS, procList, sigma, pairSum, QFL,
  };
})(typeof window !== 'undefined' ? window : globalThis);
