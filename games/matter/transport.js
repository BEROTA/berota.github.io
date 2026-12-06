// Monte Carlo transport of particles through slabs of matter.
// Electromagnetic part modelled on the GEANT4 standard EM models (Bethe-Bloch / Berger-Seltzer
// restricted loss with density effect, Moller/Bhabha delta rays, Urban-style loss fluctuations,
// Bethe-Heitler bremsstrahlung and pair production with screening, Klein-Nishina Compton,
// parameterised photoelectric effect with K edges, Rayleigh, e+ annihilation), plus muon radiative
// losses, decays and a simplified hadronic model. Units: MeV, cm, ns. Beam along +z.
(function (root) {
  'use strict';
  const ME = 0.51099895, MMU = 105.6584, MPI = 139.5704, MPI0 = 134.9768, MK = 493.677,
    MP = 938.2721, MN = 939.5654, MA = 3727.379;
  const RE = 2.8179403e-13, NA = 6.02214076e23, ALPHA = 1 / 137.035999, KBB = 0.307075;
  const TPMR = 2 * Math.PI * ME * RE * RE;        // 2 pi re^2 mc^2, MeV cm2
  const BRC = 16 / 3 * ALPHA * RE * RE;           // bremsstrahlung prefactor, cm2
  const CL = 29.9792458;                          // cm/ns
  const LN10 = Math.LN10, PI = Math.PI;
  const BARN = 1e-24;

  // particle types
  const G = 0, EM = 1, EP = 2, MUM = 3, MUP = 4, PIM = 5, PIP = 6, KM = 7, KP = 8, PR = 9, PB = 10, NE = 11,
    AL = 12, PI0 = 13, NU = 14;
  // m, charge, c*tau (cm), heavy-table index, energy offset of the bookkeeping (see eConv)
  const PT = [
    { sym: 'γ', m: 0, q: 0, ct: 0, h: -1, off: 0 },
    { sym: 'e⁻', m: ME, q: -1, ct: 0, h: -1, off: 0 },
    { sym: 'e⁺', m: ME, q: 1, ct: 0, h: -1, off: 2 * ME },
    { sym: 'μ⁻', m: MMU, q: -1, ct: 65865.4, h: 0, off: MMU },
    { sym: 'μ⁺', m: MMU, q: 1, ct: 65865.4, h: 0, off: MMU },
    { sym: 'π⁻', m: MPI, q: -1, ct: 780.45, h: 1, off: MPI },
    { sym: 'π⁺', m: MPI, q: 1, ct: 780.45, h: 1, off: MPI },
    { sym: 'K⁻', m: MK, q: -1, ct: 371.2, h: 2, off: MK },
    { sym: 'K⁺', m: MK, q: 1, ct: 371.2, h: 2, off: MK },
    { sym: 'p', m: MP, q: 1, ct: 0, h: 3, off: 0 },
    { sym: 'p̄', m: MP, q: -1, ct: 0, h: 3, off: 2 * MP },
    { sym: 'n', m: MN, q: 0, ct: 0, h: -1, off: 0 },
    { sym: 'α', m: MA, q: 2, ct: 0, h: 4, off: 0 },
    { sym: 'π⁰', m: MPI0, q: 0, ct: 0, h: -1, off: MPI0 },
    { sym: 'ν', m: 0, q: 0, ct: 0, h: -1, off: 0 },
  ];
  const HEAVY = [[MMU, 1, true], [MPI, 1, false], [MK, 1, false], [MP, 1, true], [MA, 2, false]]; // mass, z, spin 1/2
  // Energy bookkeeping: kinetic energy for particles taken from matter (e-, p, n, alpha),
  // kinetic + annihilation energy for e+ and pbar, total energy for created particles.
  const eConv = (t, T) => T + PT[t].off;

  // ---------------------------------------------------------------- random numbers
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  let R = Math.random;
  const U = () => { let u; do u = R(); while (u === 0); return u; };
  let gSpare = null;
  function gauss() {
    if (gSpare !== null) { const g = gSpare; gSpare = null; return g; }
    let u, v, s;
    do { u = 2 * R() - 1; v = 2 * R() - 1; s = u * u + v * v; } while (s >= 1 || s === 0);
    const f = Math.sqrt(-2 * Math.log(s) / s);
    gSpare = v * f;
    return u * f;
  }
  function poisson(mu) {
    if (mu > 30) return Math.max(0, Math.round(mu + Math.sqrt(mu) * gauss()));
    const L = Math.exp(-mu);
    let k = 0, p = R();
    while (p > L) { k++; p *= R(); }
    return k;
  }
  // gamma distribution (shape k, mean k*th), Marsaglia-Tsang
  function gammaRnd(k, th) {
    if (k < 1) return gammaRnd(k + 1, th) * Math.pow(U(), 1 / k);
    const d = k - 1 / 3, c = 1 / Math.sqrt(9 * d);
    for (;;) {
      let x, v;
      do { x = gauss(); v = 1 + c * x; } while (v <= 0);
      v = v * v * v;
      const u = U();
      if (u < 1 - 0.0331 * x * x * x * x || Math.log(u) < 0.5 * x * x + d * (1 - v + Math.log(v))) return d * v * th;
    }
  }

  // ---------------------------------------------------------------- vectors
  // rotate unit direction d=[u,v,w] by polar angle (cos ct) and azimuth phi
  function rotate(d, ct, phi) {
    const st = Math.sqrt(Math.max(0, 1 - ct * ct)), cp = Math.cos(phi), sp = Math.sin(phi);
    const u = d[0], v = d[1], w = d[2];
    if (Math.abs(w) > 0.99999) {
      const s = w > 0 ? 1 : -1;
      d[0] = st * cp; d[1] = st * sp; d[2] = s * ct;
      return d;
    }
    const tmp = Math.sqrt(1 - w * w);
    d[0] = st * (u * w * cp - v * sp) / tmp + u * ct;
    d[1] = st * (v * w * cp + u * sp) / tmp + v * ct;
    d[2] = -st * cp * tmp + w * ct;
    const n = 1 / Math.hypot(d[0], d[1], d[2]);
    d[0] *= n; d[1] *= n; d[2] *= n;
    return d;
  }
  const newDir = (d, ct) => rotate([d[0], d[1], d[2]], ct, 2 * PI * R());
  function isoDir() {
    const ct = 2 * R() - 1, st = Math.sqrt(1 - ct * ct), ph = 2 * PI * R();
    return [st * Math.cos(ph), st * Math.sin(ph), ct];
  }
  // boost four-momentum (E, p[3]) by velocity b[3]
  function boost(E, p, b) {
    const b2 = b[0] * b[0] + b[1] * b[1] + b[2] * b[2];
    if (b2 < 1e-16) return [E, p];
    const g = 1 / Math.sqrt(1 - b2), bp = b[0] * p[0] + b[1] * p[1] + b[2] * p[2];
    const g2 = (g - 1) / b2;
    const q = [p[0] + g2 * bp * b[0] + g * b[0] * E, p[1] + g2 * bp * b[1] + g * b[1] * E, p[2] + g2 * bp * b[2] + g * b[2] * E];
    return [g * (E + bp), q];
  }

  // ---------------------------------------------------------------- photon cross sections (per atom, cm2)
  // Compton: GEANT4 G4KleinNishinaCompton empirical formula (fit to Storm-Israel incoherent data)
  function sigCompton(Z, E) {
    const T0 = Z < 1.5 ? 40e-3 : 15e-3;
    const X = Math.max(E, T0) / ME;
    const p1 = Z * (2.7965e-1 + 1.9756e-5 * Z - 3.9178e-7 * Z * Z);
    const p2 = Z * (-1.83e-1 - 1.0205e-2 * Z + 6.8241e-5 * Z * Z);
    const p3 = Z * (6.7527 - 7.3913e-2 * Z + 6.048e-5 * Z * Z);
    const p4 = Z * (-1.9798e1 + 2.7079e-2 * Z + 3.0274e-4 * Z * Z);
    let s = p1 * Math.log(1 + 2 * X) / X + (p2 + p3 * X + p4 * X * X) / (1 + 20 * X + 230 * X * X + 440 * X * X * X);
    if (E < T0) {   // binding: fall towards low energy as in GEANT4
      const dT0 = 1e-3, X1 = (T0 + dT0) / ME;
      const s1 = p1 * Math.log(1 + 2 * X1) / X1 + (p2 + p3 * X1 + p4 * X1 * X1) / (1 + 20 * X1 + 230 * X1 * X1 + 440 * X1 * X1 * X1);
      const c1 = -T0 * (s1 - s) / (s * dT0), y = Math.log(E / T0);
      const c2 = Z < 1.5 ? 0.150 : 0.375 - 0.0556 * Math.log(Z);
      s *= Math.exp(-y * (c1 + c2 * y));
    }
    return Math.max(s, 0) * BARN;
  }
  // pair production in nuclear + electron field: GEANT4 G4BetheHeitler parameterisation (valid to 100 GeV)
  function sigPair(Z, E) {
    const lim = 1.5;
    if (E <= 2 * ME) return 0;
    const Eu = Math.min(Math.max(E, lim), 1e5), X = Math.log(Eu / ME);
    const X2 = X * X, X3 = X2 * X, X4 = X3 * X, X5 = X4 * X;
    const F1 = 8.7842e2 - 1.9625e3 * X + 1.2949e3 * X2 - 2.0028e2 * X3 + 1.2575e1 * X4 - 2.8333e-1 * X5;
    const F2 = -1.0342e1 + 1.7692e1 * X - 8.2381 * X2 + 1.3063 * X3 - 9.0815e-2 * X4 + 2.3586e-3 * X5;
    const F3 = -4.5263e2 + 1.1161e3 * X - 8.6749e2 * X2 + 2.1773e2 * X3 - 2.0467e1 * X4 + 6.5372e-1 * X5;
    let s = (Z + 1) * Z * (F1 + F2 * Z + F3 / Z) * 1e-6;   // barn
    if (E < lim) { const x = (E - 2 * ME) / (lim - 2 * ME); s *= x * x; }
    return Math.max(s, 0) * BARN;
  }
  // photoelectric: fitted law anchored on XCOM at 100 keV (O, Fe, Pb), slope a(Z) and relativistic
  // flattening near 1 MeV, divided by the K-jump ratio below the K edge
  function sigPhoto(el, E) {
    if (E <= 1e-6) return 0;
    const lz = Math.log(el.Z);
    const s100 = Math.exp(-13.816 + 5.986 * lz - 0.261 * lz * lz);   // barn at 100 keV
    const a = 3.40 - 0.0085 * el.Z;
    let s = s100 * Math.pow(0.1 / E, a) * Math.pow((1 + E * E) / 1.01, (a - 1) / 2);
    if (E < el.EK) s /= 125 / el.Z + 3.5;
    return s * BARN;
  }
  // Rayleigh: fitted to XCOM coherent values (O and Pb at 0.1 and 1 MeV)
  function sigRayleigh(Z, E) {
    const E0 = 4.85e-3 * Math.cbrt(Z / 8);
    return 76.0 * Math.pow(Z / 82, 2.65) * Math.pow((0.1 + E0) / (E + E0), 1.93) * BARN;
  }

  // ---------------------------------------------------------------- energy loss
  function densityDelta(m, x) {   // x = log10(beta gamma)
    const [C, x0, x1, a, k, d0] = m.dens;
    if (x >= x1) return 2 * LN10 * x - C;
    if (x >= x0) return 2 * LN10 * x - C + a * Math.pow(x1 - x, k);
    return d0 > 0 ? d0 * Math.pow(10, 2 * (x - x0)) : 0;
  }
  // restricted (T < tcut) mean loss of a heavy charged particle, MeV/cm
  function dedxHeavy(m, M, z, spinHalf, T, tcut) {
    const Tlo = 0.5 * M / MP;
    if (T < Tlo) return dedxHeavy(m, M, z, spinHalf, Tlo, tcut) * Math.sqrt(T / Tlo);
    const g = 1 + T / M, bg2 = g * g - 1, b2 = bg2 / (g * g), r = ME / M;
    const tmax = 2 * ME * bg2 / (1 + 2 * g * r + r * r), tup = Math.min(tcut, tmax), I = m.I * 1e-6;
    let L = 0.5 * Math.log(2 * ME * bg2 * tup / (I * I)) - 0.5 * b2 * (1 + tup / tmax) - 0.5 * densityDelta(m, 0.5 * Math.log10(bg2));
    // shell correction (Barkas-Berger), eta = beta gamma clamped at 0.13
    const eta2 = 1 / Math.max(bg2, 0.0169), Ie = m.I;
    const C = (0.422377 * eta2 + 0.0304043 * eta2 * eta2 - 0.00038106 * eta2 * eta2 * eta2) * 1e-6 * Ie * Ie
      + (3.858019 * eta2 - 0.1667989 * eta2 * eta2 + 0.00157955 * eta2 * eta2 * eta2) * 1e-9 * Ie * Ie * Ie;
    L -= C / m.Zmean;
    if (spinHalf) { const E = T + M; L += tup * tup / (8 * E * E); }
    let ze = z;
    if (z > 1) ze = z * (1 - Math.exp(-125 * Math.sqrt(b2) * Math.pow(z, -2 / 3)));
    return Math.max(KBB * ze * ze * m.ZA * m.rho / b2 * L, 0);
  }
  // restricted collision loss of e- or e+ (Berger-Seltzer, as GEANT4 G4MollerBhabhaModel), MeV/cm
  function dedxEl(m, T, tcut, pos) {
    const Tlo = 1e-3;
    if (T < Tlo) return dedxEl(m, Tlo, tcut, pos) * Math.sqrt(T / Tlo);
    const tau = T / ME, gam = tau + 1, g2 = gam * gam, b2 = tau * (tau + 2) / g2;
    const ex = m.I * 1e-6 / ME, ex2 = ex * ex;
    const d = Math.min(tcut, pos ? T : 0.5 * T) / ME;
    let dx;
    if (!pos) {
      dx = Math.log(2 * (tau + 2) / ex2) - 1 - b2 + Math.log((tau - d) * d) + tau / (tau - d)
        + (0.5 * d * d + (2 * tau + 1) * Math.log(1 - d / tau)) / g2;
    } else {
      const d2 = d * d, d3 = d2 * d, d4 = d3 * d, y = 1 / (1 + gam);
      dx = Math.log(2 * (tau + 2) / ex2) + Math.log(tau * d)
        - b2 * (tau + 2 * d - y * (3 * d2 + y * (d - d3 + y * (d2 - tau * d3 + d4)))) / tau;
    }
    dx -= densityDelta(m, 0.5 * Math.log10(tau * (tau + 2)));
    return Math.max(dx * TPMR * m.nel / b2, 0);
  }

  // ---------------------------------------------------------------- bremsstrahlung (e+-)
  function coulombF(Z) {
    const a2 = (ALPHA * Z) * (ALPHA * Z);
    return a2 * (1 / (1 + a2) + 0.20206 - 0.0369 * a2 + 0.0083 * a2 * a2 - 0.002 * a2 * a2 * a2);
  }
  // dimensionless dsigma/dk * k / (16/3 alpha re^2 Z^2): Bethe-Heitler with Tsai screening functions
  function bremDxs(el, k, Et) {
    const y = k / Et, omy = 1 - y;
    if (omy <= 0) return 0;
    const dum = 100 * ME * y / (Et * omy), gam = dum * el.iz13, eps = gam * el.iz13;
    const phi1 = 20.863 - 2 * Math.log(1 + (0.55846 * gam) * (0.55846 * gam)) - 4 * (1 - 0.6 * Math.exp(-0.9 * gam) - 0.4 * Math.exp(-1.5 * gam));
    const phi1m2 = 2 / (3 * (1 + 6.5 * gam + 6 * gam * gam));
    const psi1 = 28.34 - 2 * Math.log(1 + (3.621 * eps) * (3.621 * eps)) - 4 * (1 - 0.7 * Math.exp(-8 * eps) - 0.3 * Math.exp(-29.2 * eps));
    const psi1m2 = 2 / (3 * (1 + 40 * eps + 400 * eps * eps));
    const Fz = Et > 50 ? el.Fz : el.lz3;
    const v = (omy + 0.75 * y * y) * ((0.25 * phi1 - Fz) + (0.25 * psi1 - 2 * el.lz3) / el.Z) + 0.125 * omy * (phi1m2 + psi1m2 / el.Z);
    return Math.max(v * el.hfix, 0);
  }
  function bremMax(el, Et) {
    const Fz = Et > 50 ? el.Fz : el.lz3;
    return ((0.25 * 20.863 - Fz) + (0.25 * 28.34 - 2 * el.lz3) / el.Z + 0.125 * (2 / 3 + 2 / (3 * el.Z))) * el.hfix;
  }

  // ---------------------------------------------------------------- delta rays (per electron, cm2)
  function sigMoller(T, tcut) {
    const xmin = tcut / T, xmax = 0.5;
    if (xmin >= xmax) return 0;
    const gam = T / ME + 1, g2 = gam * gam, b2 = 1 - 1 / g2, gg = (2 * gam - 1) / g2;
    const c = (xmax - xmin) * (1 - gg + 1 / (xmin * xmax) + 1 / ((1 - xmin) * (1 - xmax))) - gg * Math.log(xmax * (1 - xmin) / (xmin * (1 - xmax)));
    return Math.max(c * TPMR / (T * b2), 0);
  }
  function sigBhabha(T, tcut) {
    const xmin = tcut / T, xmax = 1;
    if (xmin >= xmax) return 0;
    const gam = T / ME + 1, g2 = gam * gam, b2 = 1 - 1 / g2;
    const y = 1 / (1 + gam), y2 = y * y, y12 = 1 - 2 * y, b1 = 2 - y2, bb2 = y12 * (3 + y2);
    const y122 = y12 * y12, b4 = y122 * y12, b3 = b4 + y122;
    const c = (xmax - xmin) * (1 / (b2 * xmin * xmax) + bb2 - 0.5 * b3 * (xmin + xmax) + b4 * (xmin * xmin + xmin * xmax + xmax * xmax) / 3) - b1 * Math.log(xmax / xmin);
    return Math.max(c * TPMR / T, 0);
  }
  function sigDeltaHeavy(M, z, spinHalf, T, tcut) {
    const g = 1 + T / M, bg2 = g * g - 1, b2 = bg2 / (g * g), r = ME / M;
    const tmax = 2 * ME * bg2 / (1 + 2 * g * r + r * r);
    if (tcut >= tmax) return 0;
    const E = T + M;
    let c = (1 / tcut - 1 / tmax) - b2 / tmax * Math.log(tmax / tcut);
    if (spinHalf) c += (tmax - tcut) / (2 * E * E);
    return Math.max(c * TPMR * z * z / b2, 0);
  }
  // e+ annihilation in flight, Heitler (per electron, cm2)
  function sigAnnih(T) {
    const g = Math.max(T, 1e-5) / ME + 1, g2 = g * g, sq = Math.sqrt(g2 - 1);
    return PI * RE * RE / (g + 1) * ((g2 + 4 * g + 1) / (g2 - 1) * Math.log(g + sq) - (g + 3) / sq);
  }

  // ---------------------------------------------------------------- tables per material
  const TMIN = 1e-3, NPD = 24, NT = 10 * NPD + 1;   // kinetic-energy grid 1 keV .. 10 TeV
  const TG = new Float64Array(NT);
  for (let i = 0; i < NT; i++) TG[i] = TMIN * Math.pow(10, i / NPD);
  // position on the grid: integer part and fraction
  function gpos(T) {
    let f = (Math.log10(T / TMIN)) * NPD;
    if (f < 0) f = 0; else if (f > NT - 1.000001) f = NT - 1.000001;
    return f;
  }
  function lin(a, f) { const i = f | 0, r = f - i; return a[i] + (a[i + 1] - a[i]) * r; }

  function rangeTable(dedx) {
    const r = new Float64Array(NT);
    r[0] = 2 * TG[0] / dedx[0];   // loss ~ sqrt(T) below the grid
    for (let i = 1; i < NT; i++) {
      // integrate dT/S with S linear in log T between nodes (midpoint in log)
      const a = TG[i - 1], b = TG[i], sm = Math.sqrt(dedx[i - 1] * dedx[i]);
      r[i] = r[i - 1] + 0.5 * (b - a) * (1 / dedx[i - 1] + 1 / dedx[i]) * 0.5 + 0.5 * (b - a) / sm;
    }
    return r;
  }
  // kinetic energy for a given range (inverse of a range table), log-log interpolation
  function invRange(rt, x) {
    if (x <= rt[0]) return TG[0] * (x / rt[0]) * (x / rt[0]);
    let lo = 0, hi = NT - 1;
    if (x >= rt[hi]) return TG[hi];
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (rt[mid] > x) hi = mid; else lo = mid; }
    const f = Math.log(x / rt[lo]) / Math.log(rt[hi] / rt[lo]);
    return TG[lo] * Math.pow(TG[hi] / TG[lo], f);
  }
  function rangeOf(rt, T) {   // log-log interpolation, the exact inverse of invRange
    if (T <= TG[0]) return rt[0] * Math.sqrt(T / TG[0]);
    const f = gpos(T), i = f | 0;
    return rt[i] * Math.pow(rt[i + 1] / rt[i], f - i);
  }

  const PREP = new Map();
  // tables for material m with range cut `cut` (cm)
  function prepare(m, cut) {
    const key = m.id + ':' + cut;
    if (PREP.has(key)) return PREP.get(key);
    const P = { m, cut, els: m.els.map((e) => Object.assign({}, e)) };
    for (const e of P.els) {
      e.iz13 = Math.pow(e.Z, -1 / 3); e.lz3 = Math.log(e.Z) / 3; e.Fz = e.lz3 + coulombF(e.Z);
      e.hfix = e.Z === 1 ? 0.931 : 1;    // H: Tsai's Lrad/L'rad instead of the screening formula
      e.sA = Math.pow(e.A, 0.71);        // relative inelastic hadron-nucleus cross section
      e.piR = Math.max(0.3, 1 - 0.68 * Math.pow(e.A, -1 / 3));
      e.bmu = 0.4e-6 + 5.2e-7 * Math.pow(e.Z / 8, -0.11) * e.Z * (e.Z + 1) / e.A;  // muon b at 1 TeV, g-1 cm2
    }
    // electron production cut: CSDA range (collision loss only) equal to `cut`
    const full = new Float64Array(NT);
    for (let i = 0; i < NT; i++) full[i] = dedxEl(m, TG[i], 1e30, false);
    const rfull = rangeTable(full);
    P.ecut = Math.min(Math.max(invRange(rfull, cut), 1e-3), 1e4);
    // gamma production cut: five absorption lengths (photoelectric + Compton) equal to `cut`
    let gcut = 1e-3;
    for (let i = NT - 1; i >= 0; i--) {
      const E = TG[i];
      if (E > 10) continue;
      let s = 0;
      for (const e of P.els) s += e.n * (sigPhoto(e, E) + sigCompton(e.Z, E));
      if (5 / s <= cut) { gcut = E; break; }
    }
    P.gcut = Math.max(gcut, 1e-3);

    // photons
    P.gph = new Float64Array(NT); P.gco = new Float64Array(NT); P.gpa = new Float64Array(NT); P.gra = new Float64Array(NT);
    for (let i = 0; i < NT; i++) {
      const E = TG[i];
      let a = 0, b = 0, c = 0, d = 0;
      for (const e of P.els) { a += e.n * sigPhoto(e, E); b += e.n * sigCompton(e.Z, E); c += e.n * sigPair(e.Z, E); d += e.n * sigRayleigh(e.Z, E); }
      P.gph[i] = a; P.gco[i] = b; P.gpa[i] = c; P.gra[i] = d;
    }

    // bremsstrahlung: cross section above the gamma cut and restricted loss below it
    const kc = P.gcut;
    const bs = new Float64Array(NT), bl = new Float64Array(NT);
    for (let i = 0; i < NT; i++) {
      const T = TG[i], Et = T + ME;
      let s = 0, l = 0;
      for (const e of P.els) {
        const pre = e.n * BRC * e.Z * e.Z;
        if (T > kc) {   // integral of dxs/k dk in log k
          const N = 40, a = Math.log(kc), h = (Math.log(T) - a) / N;
          let acc = 0;
          for (let j = 0; j <= N; j++) { const w = j === 0 || j === N ? 0.5 : 1; acc += w * bremDxs(e, Math.exp(a + j * h), Et); }
          s += pre * acc * h;
        }
        const kmax = Math.min(kc, T), N2 = 24, h2 = kmax / N2;
        let acc2 = 0;
        for (let j = 0; j <= N2; j++) { const w = j === 0 || j === N2 ? 0.5 : 1; acc2 += w * bremDxs(e, Math.max(j * h2, 1e-9), Et); }
        l += pre * acc2 * h2;
      }
      bs[i] = s; bl[i] = l;
    }
    P.e = [0, 1].map((pos) => {
      const dedx = new Float64Array(NT), sd = new Float64Array(NT), sa = new Float64Array(NT);
      for (let i = 0; i < NT; i++) {
        const T = TG[i];
        dedx[i] = dedxEl(m, T, P.ecut, !!pos) + bl[i];
        sd[i] = m.nel * (pos ? sigBhabha(T, P.ecut) : sigMoller(T, P.ecut));
        sa[i] = pos ? m.nel * sigAnnih(T) : 0;
      }
      return { dedx, range: rangeTable(dedx), sDel: sd, sBrem: bs, sAnn: sa, M: ME, z: 1 };
    });
    // muon radiative model: b(E) = b_inf * f(E); continuous part below vc, discrete above
    let binf = 0;
    for (const e of P.els) binf += e.w * e.bmu;
    P.binf = binf * m.rho;                                 // cm-1
    P.pnuc = 0.4e-6 / binf;                                // photonuclear share
    P.h = HEAVY.map(([M, z, sh], hi) => {
      const dedx = new Float64Array(NT), sd = new Float64Array(NT), sr = new Float64Array(NT), full2 = new Float64Array(NT);
      for (let i = 0; i < NT; i++) {
        const T = TG[i];
        dedx[i] = dedxHeavy(m, M, z, sh, T, P.ecut);
        full2[i] = dedxHeavy(m, M, z, sh, T, 1e30);
        sd[i] = m.nel * sigDeltaHeavy(M, z, sh, T, P.ecut);
        if (hi === 0) {
          const E = T + M, b = P.binf * muF(E), vc = muVc(P, E);
          dedx[i] += b * E * (4 / 3 * vc - 2 / 3 * vc * vc + vc * vc * vc / 3);
          full2[i] += b * E;
          sr[i] = vc < 1 ? b * (4 / 3 * Math.log(1 / vc) - 4 / 3 * (1 - vc) + 0.5 * (1 - vc * vc)) : 0;
        }
      }
      return { dedx, range: rangeTable(dedx), sDel: sd, sRad: sr, full: full2, M, z, sh };
    });
    // hadron-nucleus inelastic: scale so that nucleons see the PDG nuclear interaction length
    let ssum = 0;
    for (const e of P.els) ssum += e.n * e.sA;
    const norm = 1 / (m.lamIcm * ssum);
    P.inelN = 0; P.inelPi = 0;
    for (const e of P.els) { e.sIn = norm * e.sA; P.inelN += e.n * e.sIn; P.inelPi += e.n * e.sIn * e.piR; }
    P.H = P.els.find((e) => e.Z === 1) || null;
    PREP.set(key, P);
    return P;
  }
  function muF(E) { return Math.min(Math.max(0.6 + 0.2 * Math.log10(E / 1e4), 0), 1.1); }
  function muVc(P, E) { return Math.min(1, Math.max(2e-3, 2 * P.ecut / E)); }

  // ---------------------------------------------------------------- world and scoring
  const SIDE_FRONT = 0, SIDE_BACK = 1, SIDE_SIDE = 2;
  const MAXSEG = 400000;
  // o: { layers: [{mat, t (cm), sens}], repeat, cut (cm), H (cm), nz, nr, rmax, heat: {z0, z1, x0, x1, nx, ny} }
  function world(o) {
    const W = { layers: [], cut: o.cut || 0.1, H: o.H || 100 };
    let z = 0;
    const rep = o.repeat || 1;
    for (let r = 0; r < rep; r++) {
      for (const L of o.layers) {
        if (!(L.t > 0)) continue;
        W.layers.push({ P: prepare(L.mat, W.cut), z0: z, z1: z + L.t, sens: L.sens !== false, src: L });
        z += L.t;
      }
    }
    W.D = z;
    W.nz = o.nz || 100; W.nr = o.nr || 50; W.rmax = o.rmax || 10;
    W.maxStep = W.D / W.nz;
    W.prof = new Float64Array(W.nz); W.lat = new Float64Array(W.nr);
    const h = o.heat || { z0: -0.1 * W.D, z1: 1.1 * W.D, x0: -0.6 * W.D, x1: 0.6 * W.D, nx: 240, ny: 120 };
    W.hz = h; W.heat = new Float32Array(h.nx * h.ny);
    W.hist = []; W.histS = [];
    W.escN = new Float64Array(15 * 3); W.escE = new Float64Array(15 * 3);
    W.n = 0; W.sumDep = 0; W.sumInv = 0; W.sumEsc = 0;
    W.seg = new Float32Array(MAXSEG * 6); W.segT = new Uint8Array(MAXSEG); W.nseg = 0; W.rec = false;
    W.gstop = 1e-3;
    return W;
  }

  function mk(t, T, x, y, z, d, L, tm) {
    return { t, T, x, y, z, d, L, tm, pt: PT[t].ct ? -Math.log(U()) * PT[t].ct : 0, lx: 0, nc: 0 };
  }
  let W = null, EV = null, STACK = [];
  // queue a new particle; electrons below the production cut and very soft photons end where they start
  function push(p) {
    if ((p.t === EM && p.T < W.layers[p.L].P.ecut) || (p.t === G && p.T < W.gstop) || ((p.t === PR || p.t === AL) && p.T < 1e-3)) {
      dep(p, p.x, p.y, p.z, p.T);
      return;
    }
    if (p.T <= 0 && PT[p.t].off === 0) return;
    EV.ntr++;
    STACK.push(p);
  }

  function dep(p, x, y, z, E) {
    if (!(E > 0)) return;
    EV.dep += E;
    const L = W.layers[p.L];
    if (L && L.sens) EV.depS += E;
    let iz = Math.floor(z / W.D * W.nz);
    if (iz < 0) iz = 0; else if (iz >= W.nz) iz = W.nz - 1;
    W.prof[iz] += E;
    const ir = Math.floor(Math.hypot(x, y) / W.rmax * W.nr);
    if (ir < W.nr) W.lat[ir] += E;
    const h = W.hz, ix = Math.floor((z - h.z0) / (h.z1 - h.z0) * h.nx), iy = Math.floor((x - h.x0) / (h.x1 - h.x0) * h.ny);
    if (ix >= 0 && ix < h.nx && iy >= 0 && iy < h.ny) W.heat[iy * h.nx + ix] += E;
  }
  function rec(t, x0, z0, x1, z1, t0, t1) {
    if (!W.rec || W.nseg >= MAXSEG) return;
    const k = W.nseg * 6, s = W.seg;
    s[k] = x0; s[k + 1] = z0; s[k + 2] = x1; s[k + 3] = z1; s[k + 4] = t0; s[k + 5] = t1;
    W.segT[W.nseg++] = t;
  }
  function escape(p, side) {
    const e = eConv(p.t, p.T);
    W.escN[p.t * 3 + side] += 1; W.escE[p.t * 3 + side] += e;
    EV.esc += e;
    if (W.onEscape) W.onEscape(p, side);
  }
  function invisible(E) { EV.inv += E; }

  function distGeo(p) {
    const L = W.layers[p.L], d = p.d, H = W.H;
    let s = Infinity;
    if (d[2] > 1e-12) s = (L.z1 - p.z) / d[2]; else if (d[2] < -1e-12) s = (L.z0 - p.z) / d[2];
    if (d[0] > 1e-12) s = Math.min(s, (H - p.x) / d[0]); else if (d[0] < -1e-12) s = Math.min(s, (-H - p.x) / d[0]);
    if (d[1] > 1e-12) s = Math.min(s, (H - p.y) / d[1]); else if (d[1] < -1e-12) s = Math.min(s, (-H - p.y) / d[1]);
    return Math.max(s, 0);
  }
  // after a step that ended on a boundary: move to the next layer or leave; returns false when the particle left
  function cross(p) {
    if (Math.abs(p.x) >= W.H - 1e-9 || Math.abs(p.y) >= W.H - 1e-9) { escape(p, SIDE_SIDE); return false; }
    const L = W.layers[p.L];
    if (p.d[2] > 0 && p.z >= L.z1 - 1e-9) {
      p.z = L.z1; p.L++;
      if (p.L >= W.layers.length) { escape(p, SIDE_BACK); return false; }
    } else if (p.d[2] < 0 && p.z <= L.z0 + 1e-9) {
      p.z = L.z0; p.L--;
      if (p.L < 0) { escape(p, SIDE_FRONT); return false; }
    }
    return true;
  }
  function move(p, s) {
    const x0 = p.x, z0 = p.z, t0 = p.tm;
    p.x += s * p.d[0]; p.y += s * p.d[1]; p.z += s * p.d[2];
    return [x0, z0, t0];
  }
  function clampZ(p) {
    const L = W.layers[p.L];
    if (p.z < L.z0 + 1e-9) p.z = L.z0 + 1e-9;
    if (p.z > L.z1 - 1e-9) p.z = L.z1 - 1e-9;
    if (p.x > W.H - 1e-9) p.x = W.H - 1e-9; else if (p.x < -W.H + 1e-9) p.x = -W.H + 1e-9;
    if (p.y > W.H - 1e-9) p.y = W.H - 1e-9; else if (p.y < -W.H + 1e-9) p.y = -W.H + 1e-9;
  }

  // ---------------------------------------------------------------- energy-loss fluctuations
  const E0F = 1e-5;   // 10 eV, lowest ionisation energy of the Urban-style model
  function fluct(P, M, z, T, mean, s, tmax) {
    if (mean < 1e-7) return mean;
    const g = 1 + T / M, b2 = 1 - 1 / (g * g), tcut = Math.min(P.ecut, tmax);
    if (mean > 10 * tcut && tmax <= 2 * P.ecut) {   // Gaussian (Bohr) regime
      const s2 = (tmax / b2 - 0.5 * tcut) * TPMR * s * P.m.nel * z * z, sg = Math.sqrt(s2);
      if (mean > 2 * sg) {
        let x;
        do x = mean + sg * gauss(); while (x < 0 || x > 2 * mean);
        return x;
      }
      return gammaRnd(mean * mean / s2, s2 / mean);
    }
    if (tcut <= 2 * E0F) return mean;
    const I = P.m.I * 1e-6, rate = 0.56;
    let loss = 0;
    // excitation: Poisson number of losses of size ~I
    const e1 = Math.max(I, 2 * E0F), a1 = mean * (1 - rate) / e1;
    if (a1 > 16) loss += Math.max(0, a1 * e1 + Math.sqrt(a1) * e1 * gauss());
    else { const n = poisson(a1); loss += n * e1 * (1 + 0.3 * (R() - 0.5)); }
    // ionisation: 1/E^2 spectrum between E0F and tcut; the many small ones summed as a Gaussian
    const w1 = tcut / E0F, a3 = rate * mean * (tcut - E0F) / (E0F * tcut * Math.log(w1));
    let p3 = a3, ea = E0F;
    if (a3 > 16) {
      const alfa = w1 * (16 + a3) / (w1 * 16 + a3), alfa1 = alfa * Math.log(alfa) / (alfa - 1);
      const nm = a3 * w1 * (alfa - 1) / ((w1 - 1) * alfa);
      const em = nm * E0F * alfa1, s2e = E0F * E0F * nm * (alfa - alfa1 * alfa1);
      loss += Math.max(0, em + Math.sqrt(Math.max(s2e, 0)) * gauss());
      p3 = a3 - nm; ea = alfa * E0F;
    }
    const n3 = poisson(p3), ww = (tcut - ea) / tcut;
    for (let i = 0; i < n3; i++) loss += ea / (1 - ww * R());
    return loss;
  }

  // ---------------------------------------------------------------- multiple scattering (Highland, cumulative)
  function hl(x, zb) { const xx = Math.max(x, 1e-6) * zb; const f = 1 + 0.038 * Math.log(xx); return x * f * f; }
  function perp(d) {
    let a0 = 0, a1 = 0, a2 = 1;
    if (Math.abs(d[2]) > 0.9) { a0 = 1; a2 = 0; }
    let e1 = [a1 * d[2] - a2 * d[1], a2 * d[0] - a0 * d[2], a0 * d[1] - a1 * d[0]];
    const n = 1 / Math.hypot(e1[0], e1[1], e1[2]);
    e1 = [e1[0] * n, e1[1] * n, e1[2] * n];
    const e2 = [d[1] * e1[2] - d[2] * e1[1], d[2] * e1[0] - d[0] * e1[2], d[0] * e1[1] - d[1] * e1[0]];
    return [e1, e2];
  }
  // theta0 of a step of length s (cm), particle with momentum pc and velocity b, charge z
  function mscTheta(p, P, s, pc, b, z) {
    const X0 = P.m.X0cm, zb = z * z / (b * b), x0 = p.lx, x1 = x0 + s / X0;
    p.lx = x1;
    const k = 13.6 * z / (b * pc);
    return k * Math.sqrt(Math.max(hl(x1, zb) - hl(x0, zb), 0));
  }

  // ---------------------------------------------------------------- charged particles
  const FR_E = 0.01, FR_H = 0.01;   // final range of the step function (cm)
  function pickEl(P, wf) {
    let s = 0;
    for (const e of P.els) s += wf(e);
    let r = R() * s;
    for (const e of P.els) if ((r -= wf(e)) <= 0) return e;
    return P.els[P.els.length - 1];
  }
  function tmaxOf(t, T) {
    if (t === EM) return 0.5 * T;
    if (t === EP) return T;
    const M = PT[t].m, g = 1 + T / M, r = ME / M;
    return 2 * ME * (g * g - 1) / (1 + 2 * g * r + r * r);
  }

  function trackCharged(p) {
    const def = PT[p.t], M = def.m, z = Math.abs(def.q), isE = p.t === EM || p.t === EP;
    for (let guard = 0; guard < 200000; guard++) {
      const P = W.layers[p.L].P;
      const tab = isE ? P.e[p.t === EP ? 1 : 0] : P.h[def.h];
      const T = p.T;
      const rg = rangeOf(tab.range, T);
      if (T <= 1e-3 || rg < 1e-6) { atRest(p); return; }
      const f = gpos(T);
      const sDel = lin(tab.sDel, f);
      let sBr = 0, sAn = 0, sRad = 0, sIn = 0;
      if (isE) { if (T > P.gcut) sBr = lin(tab.sBrem, f); if (p.t === EP) sAn = lin(tab.sAnn, f); }
      else if (def.h === 0) sRad = lin(tab.sRad, f);
      else sIn = inelSigma(P, p.t, T);
      const sTot = sDel + sBr + sAn + sRad + sIn;
      const sInt = sTot > 0 ? -Math.log(U()) / sTot : Infinity;
      const fr = isE ? FR_E : FR_H;
      let sC = rg > fr ? Math.max(0.2 * rg, fr) : rg;
      const E = T + M, pc = Math.sqrt(T * (T + 2 * M)), b = pc / E, bg = pc / M;
      if (isE && rg > fr) sC = Math.min(sC, Math.max(P.m.X0cm * Math.pow(0.3 * b * pc / 13.6, 2), 0.1 * rg));
      const sDec = def.ct ? p.pt * bg : Infinity;
      const sGeo = distGeo(p);
      let s = Math.min(sInt, sC, sDec, sGeo, W.maxStep), why = 0;   // 0 continuous, 1 interaction, 2 decay, 3 boundary, 4 stop
      if (s === sGeo) why = 3; else if (s === sInt) why = 1; else if (s === sDec) why = 2;
      if (s >= rg) { s = rg; why = 4; }
      let T1;
      if (why === 4) T1 = 0;
      else if (s < 0.01 * rg) T1 = T - lin(tab.dedx, f) * s;
      else T1 = invRange(tab.range, rg - s);
      let loss = T - T1;
      if (why !== 4) loss = Math.min(fluct(P, M, z, T, loss, s, tmaxOf(p.t, T)), T);
      T1 = T - loss;
      // scattering, with the mean momentum of the step
      const Tm = Math.max(0.5 * (T + T1), 1e-4), pcm = Math.sqrt(Tm * (Tm + 2 * M)), bm = pcm / (Tm + M);
      const th0 = mscTheta(p, P, s, pcm, bm, z);
      const d0 = p.d, [e1, e2] = perp(d0);
      const g1 = gauss(), g2 = gauss(), g3 = gauss(), g4 = gauss();
      const tx = th0 * g2, ty = th0 * g4, th = Math.hypot(tx, ty);
      let dn = d0;
      if (th > 1e-12) {
        const ct = Math.cos(th), st = Math.sin(th) / th;
        dn = [ct * d0[0] + st * (tx * e1[0] + ty * e2[0]), ct * d0[1] + st * (tx * e1[1] + ty * e2[1]), ct * d0[2] + st * (tx * e1[2] + ty * e2[2])];
        const nn = 1 / Math.hypot(dn[0], dn[1], dn[2]);
        dn[0] *= nn; dn[1] *= nn; dn[2] *= nn;
      }
      const x0 = p.x, y0 = p.y, z0 = p.z, t0 = p.tm;
      if (why === 3) {
        p.x += s * d0[0]; p.y += s * d0[1]; p.z += s * d0[2];
      } else {   // along the mean direction plus the uncorrelated part of the lateral displacement
        let ma0 = d0[0] + dn[0], ma1 = d0[1] + dn[1], ma2 = d0[2] + dn[2];
        const mn = Math.hypot(ma0, ma1, ma2);
        if (mn < 1e-6) { ma0 = d0[0]; ma1 = d0[1]; ma2 = d0[2]; } else { ma0 /= mn; ma1 /= mn; ma2 /= mn; }
        const ex = s * th0 * g1 * 0.288675, ey = s * th0 * g3 * 0.288675;
        p.x += s * ma0 + ex * e1[0] + ey * e2[0];
        p.y += s * ma1 + ex * e1[1] + ey * e2[1];
        p.z += s * ma2 + ex * e1[2] + ey * e2[2];
        clampZ(p);
      }
      p.d = dn;
      dep(p, 0.5 * (x0 + p.x), 0.5 * (y0 + p.y), 0.5 * (z0 + p.z), loss);
      p.tm += s / (bm * CL);
      rec(p.t, x0, z0, p.x, p.z, t0, p.tm);
      if (def.ct) p.pt -= s / (pcm / M);
      p.T = T1;
      if (why === 4 || T1 <= 1e-3) { atRest(p); return; }
      if (why === 3) { if (!cross(p)) return; continue; }
      if (why === 2) { decay(p); return; }
      if (why === 1) {
        let r = U() * sTot;
        if ((r -= sDel) < 0) delta(p, P, isE);
        else if ((r -= sBr) < 0) brem(p, P);
        else if ((r -= sAn) < 0) { annihilate(p); return; }
        else if ((r -= sRad) < 0) muRad(p, P);
        else { inelastic(p, P); return; }
        if (p.T <= 1e-3) { atRest(p); return; }
      }
    }
    dep(p, p.x, p.y, p.z, p.T);
  }

  function atRest(p) {
    dep(p, p.x, p.y, p.z, p.T);
    p.T = 0;
    switch (p.t) {
      case EP: {
        const d = isoDir();
        push(mk(G, ME, p.x, p.y, p.z, d, p.L, p.tm));
        push(mk(G, ME, p.x, p.y, p.z, [-d[0], -d[1], -d[2]], p.L, p.tm));
        break;
      }
      case MUP: case PIP: case KP: decay(p); break;
      case MUM: muCapture(p); break;
      case PIM: case KM: case PB: hadronic(p, W.layers[p.L].P, p.t, eConv(p.t, 0), 1); break;
      default: break;
    }
  }

  function delta(p, P, isE) {
    const T = p.T, tcut = P.ecut, M = PT[p.t].m;
    let Td;
    if (isE) {
      const pos = p.t === EP, xmin = tcut / T, xmax = pos ? 1 : 0.5;
      if (xmin >= xmax) return;
      const gam = T / ME + 1, g2 = gam * gam, b2 = 1 - 1 / g2;
      let x, zz;
      if (!pos) {
        const gg = (2 * gam - 1) / g2, y0 = 1 - xmax, grej = 1 - gg * xmax + xmax * xmax * (1 - gg + (1 - gg * y0) / (y0 * y0));
        do {
          const q = R(); x = xmin * xmax / (xmin * (1 - q) + xmax * q);
          const y = 1 - x; zz = 1 - gg * x + x * x * (1 - gg + (1 - gg * y) / (y * y));
        } while (grej * R() > zz);
      } else {
        const y = 1 / (1 + gam), y2 = y * y, y12 = 1 - 2 * y, b1 = 2 - y2, bb2 = y12 * (3 + y2), y122 = y12 * y12, b4 = y122 * y12, b3 = b4 + y122;
        const yy = xmax * xmax, grej = 1 + (yy * yy * b4 - xmin * xmin * xmin * b3 + yy * bb2 - xmin * b1) * b2;
        do {
          const q = R(); x = xmin * xmax / (xmin * (1 - q) + xmax * q);
          const xx = x * x; zz = 1 + (xx * xx * b4 - x * xx * b3 + xx * bb2 - x * b1) * b2;
        } while (grej * R() > zz);
      }
      Td = x * T;
    } else {
      const E = T + M, g = E / M, bg2 = g * g - 1, b2 = bg2 / (g * g), r = ME / M;
      const tmax = 2 * ME * bg2 / (1 + 2 * g * r + r * r);
      if (tcut >= tmax) return;
      const sh = HEAVY[PT[p.t].h][2], fmax = sh ? 1 + 0.5 * tmax * tmax / (E * E) : 1;
      let ff;
      do {
        const q = R(); Td = tcut * tmax / (tcut * (1 - q) + tmax * q);
        ff = 1 - b2 * Td / tmax; if (sh) ff += 0.5 * Td * Td / (E * E);
      } while (fmax * R() > ff);
    }
    const E = T + M, ptot = Math.sqrt(T * (T + 2 * M)), pd = Math.sqrt(Td * (Td + 2 * ME));
    const cost = Math.min(1, Td * (E + ME) / (pd * ptot));
    const dd = rotate([p.d[0], p.d[1], p.d[2]], cost, 2 * PI * R());
    const qx = ptot * p.d[0] - pd * dd[0], qy = ptot * p.d[1] - pd * dd[1], qz = ptot * p.d[2] - pd * dd[2], qn = Math.hypot(qx, qy, qz);
    if (qn > 0) p.d = [qx / qn, qy / qn, qz / qn];
    p.T = T - Td;
    push(mk(EM, Td, p.x, p.y, p.z, dd, p.L, p.tm));
  }

  function tsai(Et) {   // polar angle of a lepton or photon from GEANT4's modified Tsai distribution
    const u = -Math.log(U() * U()) / (R() < 0.25 ? 1.6 : 1.6 / 3);
    return Math.min(u * ME / Et, PI);
  }
  function brem(p, P) {
    const T = p.T, Et = T + ME, kc = P.gcut;
    if (T <= kc) return;
    const el = pickEl(P, (e) => e.n * e.Z * (e.Z + 1));
    const lr = Math.log(T / kc), mx = bremMax(el, Et);
    let k = kc;
    for (let it = 0; it < 1000; it++) { k = kc * Math.exp(R() * lr); if (R() * mx <= bremDxs(el, k, Et)) break; }
    p.T = T - k;
    push(mk(G, k, p.x, p.y, p.z, newDir(p.d, Math.cos(tsai(Et))), p.L, p.tm));
  }
  function annihilate(p) {
    const T = p.T, tau = T / ME, gam = tau + 1, tau2 = tau + 2, sqg = Math.sqrt(tau / tau2) * 0.5, sq2 = Math.sqrt(tau * tau2);
    const emin = 0.5 - sqg, emax = 0.5 + sqg, lq = Math.log(emax / emin);
    let eps, gr;
    do { eps = emin * Math.exp(lq * R()); gr = 1 - eps + (2 * gam * eps - 1) / (eps * tau2 * tau2); } while (gr < R());
    const Et = T + 2 * ME, E1 = eps * Et, E2 = Et - E1;
    const ct = Math.max(-1, Math.min(1, (eps * tau2 - 1) / (eps * sq2)));
    const d1 = newDir(p.d, ct), pc = Math.sqrt(T * (T + 2 * ME));
    let qx = pc * p.d[0] - E1 * d1[0], qy = pc * p.d[1] - E1 * d1[1], qz = pc * p.d[2] - E1 * d1[2];
    const qn = Math.hypot(qx, qy, qz) || 1;
    push(mk(G, E1, p.x, p.y, p.z, d1, p.L, p.tm));
    push(mk(G, E2, p.x, p.y, p.z, [qx / qn, qy / qn, qz / qn], p.L, p.tm));
    p.T = 0;
  }
  // muon bremsstrahlung, pair production and photonuclear interaction above the fraction vc
  function muRad(p, P) {
    const E = p.T + MMU, vc = muVc(P, E);
    if (vc >= 1) return;
    let v;
    do v = vc * Math.exp(-Math.log(vc) * R()); while (R() * 4 / 3 > 4 / 3 - 4 / 3 * v + v * v);
    const Ev = Math.min(v * E, p.T);
    p.T -= Ev;
    const r = R();
    if (r < P.pnuc && Ev > MPI + 10) {
      hadronic({ x: p.x, y: p.y, z: p.z, d: p.d, L: p.L, tm: p.tm }, P, -1, Ev, 0);
    } else if (r < P.pnuc + (1 - P.pnuc) * 0.43 || Ev < 2.2 * ME) {
      push(mk(G, Ev, p.x, p.y, p.z, newDir(p.d, Math.cos(tsai(Ev))), p.L, p.tm));
    } else {
      const f = 0.5 + (R() - 0.5) * 0.8, Te = Ev - 2 * ME, Ta = f * Te, Tb = Te - Ta, ph = 2 * PI * R();
      push(mk(EM, Ta, p.x, p.y, p.z, rotate([p.d[0], p.d[1], p.d[2]], Math.cos(tsai(Ta + ME)), ph), p.L, p.tm));
      push(mk(EP, Tb, p.x, p.y, p.z, rotate([p.d[0], p.d[1], p.d[2]], Math.cos(tsai(Tb + ME)), ph + PI), p.L, p.tm));
    }
  }

  // ---------------------------------------------------------------- photons
  function scr1(d) { return d > 1 ? 42.24 - 8.368 * Math.log(d + 0.952) : 42.392 - d * (7.796 - 1.961 * d); }
  function scr2(d) { return d > 1 ? 42.24 - 8.368 * Math.log(d + 0.952) : 41.405 - d * (5.828 - 0.8945 * d); }
  function sauter(T, d) {   // photoelectron direction, Sauter-Gavrila
    const tau = T / ME;
    if (tau > 50) return [d[0], d[1], d[2]];
    const gam = tau + 1, beta = Math.sqrt(tau * (tau + 2)) / gam;
    const A = (1 - beta) / beta, Ap2 = A + 2, B = 0.5 * beta * gam * (gam - 1) * (gam - 2), grej = 2 * (1 + A * B) / A;
    let zz, g;
    do {
      const q = R(); zz = 2 * A * (2 * q + Ap2 * Math.sqrt(q)) / (Ap2 * Ap2 - 4 * q);
      g = (2 - zz) * (1 / (A + zz) + B);
    } while (g < R() * grej);
    return newDir(d, 1 - zz);
  }
  function photo(p, P) {
    const E = p.T, el = pickEl(P, (e) => e.n * sigPhoto(e, E));
    const eb = Math.min(E > el.EK ? el.EK : 0.15 * el.EK, E);
    dep(p, p.x, p.y, p.z, eb);    // fluorescence and Auger electrons taken as local
    p.T = 0;
    if (E - eb > 0) push(mk(EM, E - eb, p.x, p.y, p.z, sauter(E - eb, p.d), p.L, p.tm));
  }
  function compton(p) {
    const E = p.T, E0m = E / ME, eps0 = 1 / (1 + 2 * E0m), e0s = eps0 * eps0, al1 = -Math.log(eps0), al2 = al1 + 0.5 * (1 - e0s);
    let eps, es, omc, gr;
    do {
      if (al1 > al2 * R()) { eps = Math.exp(-al1 * R()); es = eps * eps; } else { es = e0s + (1 - e0s) * R(); eps = Math.sqrt(es); }
      omc = (1 - eps) / (eps * E0m);
      const s2 = omc * (2 - omc);
      gr = 1 - eps * s2 / (1 + es);
    } while (gr < R());
    const E1 = eps * E, gd = rotate([p.d[0], p.d[1], p.d[2]], 1 - omc, 2 * PI * R());
    const qx = E * p.d[0] - E1 * gd[0], qy = E * p.d[1] - E1 * gd[1], qz = E * p.d[2] - E1 * gd[2], qn = Math.hypot(qx, qy, qz) || 1;
    const ed = [qx / qn, qy / qn, qz / qn];
    p.d = gd; p.T = E1;
    push(mk(EM, E - E1, p.x, p.y, p.z, ed, p.L, p.tm));
  }
  function pair(p, P) {
    const E = p.T, el = pickEl(P, (e) => e.n * sigPair(e.Z, E)), eps0 = ME / E;
    let eps;
    if (E < 2) eps = eps0 + (0.5 - eps0) * R();
    else {
      const Z = el.Z, Fz = 8 * (Math.log(Z) / 3 + (E > 50 ? coulombF(Z) : 0));
      const sfac = 136 * eps0 / Math.cbrt(Z), smax = Math.exp((42.24 - Fz) / 8.368) - 0.952, smin = Math.min(4 * sfac, smax);
      const eps1 = 0.5 - 0.5 * Math.sqrt(1 - smin / smax), epsmin = Math.max(eps0, eps1), er = 0.5 - epsmin;
      const F10 = scr1(smin) - Fz, F20 = scr2(smin) - Fz;
      const N1 = Math.max(F10 * er * er, 0), N2 = Math.max(1.5 * F20, 0);
      let gr;
      do {
        if (N1 / (N1 + N2) > R()) { eps = 0.5 - er * Math.cbrt(R()); gr = (scr1(sfac / (eps * (1 - eps))) - Fz) / F10; }
        else { eps = epsmin + er * R(); gr = (scr2(sfac / (eps * (1 - eps))) - Fz) / F20; }
      } while (gr < R());
    }
    let Ta = Math.max(eps * E - ME, 0), Tb = Math.max(E - 2 * ME - Ta, 0);
    if (R() > 0.5) { const t = Ta; Ta = Tb; Tb = t; }
    const ph = 2 * PI * R();
    p.T = 0;
    push(mk(EM, Ta, p.x, p.y, p.z, rotate([p.d[0], p.d[1], p.d[2]], Math.cos(tsai(Ta + ME)), ph), p.L, p.tm));
    push(mk(EP, Tb, p.x, p.y, p.z, rotate([p.d[0], p.d[1], p.d[2]], Math.cos(tsai(Tb + ME)), ph + PI), p.L, p.tm));
  }
  function rayleigh(p, P) {
    const E = p.T, el = pickEl(P, (e) => e.n * sigRayleigh(e.Z, E));
    const Es = 0.02 * Math.cbrt(el.Z), a = (E / Es) * (E / Es);
    let ct;
    do {
      const s = a < 1e-6 ? R() : -Math.log(1 - R() * (1 - Math.exp(-a))) / a;   // sin^2(theta/2)
      ct = 1 - 2 * Math.min(s, 1);
    } while (R() * 2 > 1 + ct * ct);
    p.d = newDir(p.d, ct);
  }
  function trackGamma(p) {
    for (let k = 0; k < 100000; k++) {
      const E = p.T;
      if (E < W.gstop) { dep(p, p.x, p.y, p.z, E); return; }
      const P = W.layers[p.L].P, f = gpos(E);
      const a = lin(P.gph, f), b = lin(P.gco, f), c = E > 2 * ME ? lin(P.gpa, f) : 0, d = lin(P.gra, f);
      const st = a + b + c + d;
      const sInt = -Math.log(U()) / st, sGeo = distGeo(p), s = Math.min(sInt, sGeo);
      const x0 = p.x, z0 = p.z, t0 = p.tm;
      p.x += s * p.d[0]; p.y += s * p.d[1]; p.z += s * p.d[2]; p.tm += s / CL;
      rec(G, x0, z0, p.x, p.z, t0, p.tm);
      if (sInt >= sGeo) { if (!cross(p)) return; continue; }
      let r = R() * st;
      if ((r -= a) < 0) { photo(p, P); return; }
      if ((r -= b) < 0) { compton(p); continue; }
      if ((r -= c) < 0) { pair(p, P); return; }
      rayleigh(p, P);
    }
  }

  // ---------------------------------------------------------------- neutrons
  const NCUT = 0.5;   // below this kinetic energy a neutron is taken as thermalised and captured
  function sigNP(T) {   // n-p elastic, Gammel's fit below 20 MeV (barn)
    const t = Math.min(T, 20);
    const a = -1.86 + 0.09415 * t + 0.0001306 * t * t, b = 0.4223 + 0.13 * t;
    let s = 3 * PI / (1.206 * t + a * a) + PI / (1.206 * t + b * b);
    if (T > 20) s = Math.max(s * Math.pow(20 / T, 1.5), 0.02);
    return s * BARN;
  }
  function sigNA(e, T) {   // neutron-nucleus elastic: pi (R + lambdabar)^2, damped at high energy
    const pc = Math.sqrt(T * (T + 2 * MN)), lb = 197.327 / pc, Rn = 1.25 * Math.cbrt(e.A);
    return PI * (Rn + lb) * (Rn + lb) * 1e-26 * (0.6 + 0.4 * Math.exp(-T / 50));
  }
  // two-body elastic scattering of p on a target of mass mT at rest; returns the recoil kinetic energy and direction
  function elastic(p, mT, slope) {
    const m = PT[p.t].m, T = p.T, E = T + m, pc = Math.sqrt(T * (T + 2 * m));
    const s = m * m + mT * mT + 2 * E * mT, rs = Math.sqrt(s), pcm = pc * mT / rs;
    const tmx = 4 * pcm * pcm, bt = slope * tmx;
    const tt = bt < 1e-6 ? R() * tmx : -Math.log(1 - R() * (1 - Math.exp(-bt))) / slope;
    const cs = Math.max(-1, Math.min(1, 1 - tt / (2 * pcm * pcm))), sn = Math.sqrt(1 - cs * cs);
    const gcm = (E + mT) / rs, bcm = pc / (E + mT);
    const Es = Math.sqrt(pcm * pcm + m * m), Er = Math.sqrt(pcm * pcm + mT * mT);
    const ppar = gcm * (pcm * cs + bcm * Es), pperp = pcm * sn;
    const rpar = gcm * (-pcm * cs + bcm * Er);
    const El = gcm * (Es + bcm * pcm * cs);
    const th = Math.atan2(pperp, ppar), thr = Math.atan2(pperp, rpar), ph = 2 * PI * R();
    const d0 = [p.d[0], p.d[1], p.d[2]];
    p.d = rotate([d0[0], d0[1], d0[2]], Math.cos(th), ph);
    const Tn = Math.min(Math.max(El - m, 0), T), dT = T - Tn;
    p.T = Tn;
    return [Math.max(dT, 0), rotate(d0, Math.cos(thr), ph + PI)];
  }
  function trackNeutron(p) {
    for (let k = 0; k < 100000; k++) {
      const P = W.layers[p.L].P, T = p.T;
      if (T < NCUT || p.nc > 300) { thermal(p); return; }
      const sH = P.H ? P.H.n * sigNP(T) : 0;
      let sA = 0;
      for (const e of P.els) if (e.Z > 1) sA += e.n * sigNA(e, T);
      const sI = inelSigma(P, NE, T), st = sH + sA + sI;
      const sInt = -Math.log(U()) / st, sGeo = distGeo(p), s = Math.min(sInt, sGeo);
      const v = Math.sqrt(T * (T + 2 * MN)) / (T + MN) * CL;
      const x0 = p.x, z0 = p.z, t0 = p.tm;
      p.x += s * p.d[0]; p.y += s * p.d[1]; p.z += s * p.d[2]; p.tm += s / v;
      rec(NE, x0, z0, p.x, p.z, t0, p.tm);
      if (sInt >= sGeo) { if (!cross(p)) return; continue; }
      p.nc++;
      const r = R() * st;
      if (r < sH) {
        const [Tr, rd] = elastic(p, MP, 0);
        push(mk(PR, Tr, p.x, p.y, p.z, rd, p.L, p.tm));
      } else if (r < sH + sA) {
        let rr = R() * sA, el = P.els[0];
        for (const e of P.els) if (e.Z > 1 && (rr -= e.n * sigNA(e, T)) <= 0) { el = e; break; }
        const mT = el.A * 931.494, Rn = 1.25 * Math.cbrt(el.A) / 197.327;
        const [Tr] = elastic(p, mT, Rn * Rn / 4);
        dep(p, p.x, p.y, p.z, Tr);
      } else { inelastic(p, P); return; }
    }
    thermal(p);
  }
  // slowing down and capture, lumped: the neutron moves by a random migration length and is captured there
  function thermal(p) {
    dep(p, p.x, p.y, p.z, p.T);
    p.T = 0;
    const P = W.layers[p.L].P, d = isoDir(), r = -Math.log(U()) * P.m.mig;
    const x1 = p.x + r * d[0], y1 = p.y + r * d[1], z1 = p.z + r * d[2];
    rec(NE, p.x, p.z, x1, z1, p.tm, p.tm + 1e4);
    p.tm += 1e4;
    p.d = d;
    if (z1 < 0 || z1 > W.D || Math.abs(x1) > W.H || Math.abs(y1) > W.H) {
      p.x = x1; p.y = y1; p.z = z1;
      escape(p, z1 < 0 ? SIDE_FRONT : z1 > W.D ? SIDE_BACK : SIDE_SIDE);
      return;
    }
    p.x = x1; p.y = y1; p.z = z1;
    let L = 0;
    while (L < W.layers.length - 1 && z1 > W.layers[L].z1) L++;
    p.L = L;
    const cap = W.layers[L].P.m.cap;
    invisible(-cap);
    if (cap < 3) push(mk(G, cap, x1, y1, z1, isoDir(), L, p.tm));
    else { const f = 0.25 + 0.5 * R(); push(mk(G, f * cap, x1, y1, z1, isoDir(), L, p.tm)); push(mk(G, (1 - f) * cap, x1, y1, z1, isoDir(), L, p.tm)); }
  }

  // ---------------------------------------------------------------- hadronic interactions (simplified model)
  const BIND = 8;   // separation energy per emitted nucleon, MeV (invisible)
  function fNuc(T, th) {
    if (T <= th) return 0;
    const s1 = 1 - Math.exp(-Math.pow((T - th) / 25, 2)), s2 = 1 / (1 + Math.exp(-(T - 1000) / 300));
    return s1 * (0.85 + 0.15 * s2);
  }
  function inelSigma(P, t, T) {
    switch (t) {
      case PR: return P.inelN * fNuc(T, 5);
      case NE: return P.inelN * fNuc(T, 15);
      case PIP: case PIM: return T > 5 ? P.inelPi * (1 + 0.5 * Math.exp(-Math.pow((T - 180) / 90, 2))) * (1 - Math.exp(-T / 20)) : 0;
      case KP: case KM: return P.inelPi * 0.85 * (1 - Math.exp(-T / 100));
      case PB: return P.inelN * 1.2 * (1 + 2 * Math.exp(-T / 300));
      default: return 0;
    }
  }
  function ptDir(d0, pc) {
    const pT = gammaRnd(2, 180);
    return newDir(d0, pT >= pc ? 2 * R() - 1 : Math.sqrt(1 - (pT / pc) * (pT / pc)));
  }
  const pionMean = (E, A) => 0.8 + 1.3 * Math.log(1 + E / 250) * Math.pow(A, 0.08);
  // n pions sharing the total energy E; returns the energy used
  function pions(out, E, nm, d0, iso) {
    const nmax = Math.floor(E / (MPI + 20));
    if (nmax < 1) return 0;
    const n = Math.min(Math.max(1, poisson(nm)), nmax);
    const ty = [], w = [];
    let msum = 0, ws = 0;
    for (let i = 0; i < n; i++) {
      const r = R(), tt = r < 1 / 3 ? PIP : r < 2 / 3 ? PIM : PI0;
      ty.push(tt); msum += PT[tt].m;
      const x = -Math.log(U()); w.push(x); ws += x;
    }
    const free = E - msum;
    if (free < 0) return 0;
    for (let i = 0; i < n; i++) {
      const m = PT[ty[i]].m, T = free * w[i] / ws, pc = Math.sqrt(T * (T + 2 * m));
      out.push([ty[i], T, iso ? isoDir() : ptDir(d0, pc)]);
    }
    return E;
  }
  function inelastic(p, P) { hadronic(p, P, p.t, eConv(p.t, p.T), 0); p.T = 0; }
  // src: position, direction, layer, time; t: projectile type (-1 photonuclear); Eb: energy budget; rest: capture at rest
  function hadronic(src, P, t, Eb, rest) {
    const isPi = t === PIP || t === PIM, isK = t === KP || t === KM, isN = t === PR || t === NE;
    const el = pickEl(P, (e) => e.n * e.sIn * (isPi || isK ? e.piR : 1));
    const A = el.A, Z = el.Z, d0 = src.d;
    let left = Eb;
    const out = [];
    const add = (tt, T, d) => { if (T > 0) { out.push([tt, T, d]); left -= eConv(tt, T); } };
    const fwd = () => (rest ? isoDir() : newDir(d0, 1 - 2 * Math.pow(R(), 1.8)));
    const nucleon = (T, d) => {
      if (left < T + BIND) return false;
      add(R() < Z / A ? PR : NE, T, d); left -= BIND; invisible(BIND);
      return true;
    };
    if (A > 1.5) {   // nuclear break-up: cascade nucleons, evaporation, de-excitation gammas
      const sc = Math.min(1, Eb / 1000), budget = (rest ? 0.9 : 0.55) * Eb;
      const nCas = poisson((0.6 + 0.45 * Math.cbrt(A)) * Math.min(1, Eb / 300));
      const nEv = poisson(0.2 * Math.pow(A, 0.8) * Math.sqrt(sc + 0.05));
      let used = 0;
      for (let i = 0; i < nCas; i++) {
        const Tk = -Math.log(U()) * (20 + 60 * sc);
        if (used + Tk + BIND > budget || !nucleon(Tk, fwd())) break;
        used += Tk + BIND;
      }
      const pf = A < 40 ? 0.45 : 0.15;
      for (let i = 0; i < nEv; i++) {
        const isP = R() < pf, Tk = gammaRnd(2, 1.5) + (isP ? 0.3 * Math.pow(Z, 2 / 3) : 0);
        if (used + Tk + BIND > budget || left < Tk + BIND) break;
        add(isP ? PR : NE, Tk, isoDir()); left -= BIND; invisible(BIND); used += Tk + BIND;
      }
      const nG = poisson(1.5);
      for (let i = 0; i < nG; i++) {
        const Eg = Math.min(0.1 - Math.log(U()), 6);
        if (used + Eg > budget || left < Eg) break;
        add(G, Eg, isoDir()); used += Eg;
      }
    }
    const absorb = () => { while (left > BIND + 5) { const Tk = Math.min(left - BIND, 5 - Math.log(U()) * 40); if (!nucleon(Tk, isoDir())) break; } };
    if (t === PB) left -= pions(out, left, pionMean(left, A) + 2, d0, rest || left < 2500);
    else if (rest) absorb();
    else if (t === -1) { if (left > MPI + 20) left -= pions(out, left, pionMean(left, A), d0, false); else absorb(); }
    else if (isN && left < 400) add(R() < 0.75 ? t : (t === PR ? NE : PR), left, ptDir(d0, Math.sqrt(left * (left + 2 * MP))));
    else if (isPi && left < MPI + 100) absorb();
    else if (isK && left < MK + 100) add(t, left - MK, ptDir(d0, 300));
    else {
      // leading particle, then pions with the rest
      if (isN) {
        const lt = R() < 0.65 ? t : (t === PR ? NE : PR), Tl = left * (0.15 + 0.55 * R());
        add(lt, Tl, ptDir(d0, Math.sqrt(Tl * (Tl + 2 * MP))));
      } else if (isPi) {
        const lt = R() < 0.6 ? t : PI0, m = PT[lt].m, El = m + (left - m) * (0.1 + 0.5 * R());
        add(lt, El - m, ptDir(d0, Math.sqrt(El * El - m * m)));
      } else if (isK) {
        const El = MK + (left - MK) * (0.2 + 0.5 * R());
        add(t, El - MK, ptDir(d0, Math.sqrt(El * El - MK * MK)));
      }
      if (left > MPI + 20) left -= pions(out, left, pionMean(left, A), d0, false);
    }
    if (left > 0) dep(src, src.x, src.y, src.z, left);   // nuclear recoil, taken as local
    else if (left < 0) invisible(left);
    for (const [tt, T, d] of out) push(mk(tt, T, src.x, src.y, src.z, d, src.L, src.tm));
  }

  // ---------------------------------------------------------------- decays and captures
  function decay(p) {
    const t = p.t, M = PT[t].m, T = p.T, E = T + M, pc = Math.sqrt(T * (T + 2 * M));
    const bv = [p.d[0] * pc / E, p.d[1] * pc / E, p.d[2] * pc / E];
    const prods = [];   // [type, mass, momentum in the rest frame]; neutrinos left out
    const two = (t1, m1, t2, m2) => {
      const ps = Math.sqrt((M * M - (m1 + m2) * (m1 + m2)) * (M * M - (m1 - m2) * (m1 - m2))) / (2 * M), d = isoDir();
      prods.push([t1, m1, [ps * d[0], ps * d[1], ps * d[2]]]);
      if (t2 >= 0) prods.push([t2, m2, [-ps * d[0], -ps * d[1], -ps * d[2]]]);
    };
    const three = (ty, ms) => {   // uniform phase space
      const [m1, m2, m3] = ms;
      let E1 = m1, E2 = m2, E3 = m3, p1 = 0, p2 = 0, p3 = 0;
      for (let it = 0; it < 1000; it++) {
        const m12 = (m1 + m2) * (m1 + m2) + R() * ((M - m3) * (M - m3) - (m1 + m2) * (m1 + m2));
        const m23 = (m2 + m3) * (m2 + m3) + R() * ((M - m1) * (M - m1) - (m2 + m3) * (m2 + m3));
        E1 = (M * M + m1 * m1 - m23) / (2 * M); E3 = (M * M + m3 * m3 - m12) / (2 * M); E2 = M - E1 - E3;
        if (E1 < m1 || E2 < m2 || E3 < m3) continue;
        p1 = Math.sqrt(E1 * E1 - m1 * m1); p2 = Math.sqrt(E2 * E2 - m2 * m2); p3 = Math.sqrt(E3 * E3 - m3 * m3);
        if (p1 + p2 >= p3 && p2 + p3 >= p1 && p1 + p3 >= p2) break;
      }
      const c13 = p1 * p3 > 0 ? Math.max(-1, Math.min(1, (p2 * p2 - p1 * p1 - p3 * p3) / (2 * p1 * p3))) : 1;
      const d1 = isoDir(), d3 = rotate([d1[0], d1[1], d1[2]], c13, 2 * PI * R());
      const v1 = [p1 * d1[0], p1 * d1[1], p1 * d1[2]], v3 = [p3 * d3[0], p3 * d3[1], p3 * d3[2]];
      const v = [v1, [-v1[0] - v3[0], -v1[1] - v3[1], -v1[2] - v3[2]], v3];
      for (let i = 0; i < 3; i++) if (ty[i] >= 0) prods.push([ty[i], ms[i], v[i]]);
    };
    if (t === MUM || t === MUP) {
      let x;
      do x = R(); while (R() > x * x * (3 - 2 * x));   // Michel spectrum
      const W0 = (MMU * MMU + ME * ME) / (2 * MMU), Ee = Math.max(x * W0, ME), pe = Math.sqrt(Ee * Ee - ME * ME), d = isoDir();
      prods.push([t === MUM ? EM : EP, ME, [pe * d[0], pe * d[1], pe * d[2]]]);
    } else if (t === PIM || t === PIP) two(t === PIM ? MUM : MUP, MMU, -1, 0);
    else if (t === PI0) two(G, 0, G, 0);
    else if (t === KM || t === KP) {
      const c = t === KP, pip = c ? PIP : PIM, pim = c ? PIM : PIP, mu = c ? MUP : MUM, e = c ? EP : EM, r = R();
      if (r < 0.6356) two(mu, MMU, -1, 0);
      else if (r < 0.8423) two(pip, MPI, PI0, MPI0);
      else if (r < 0.8981) three([pip, pip, pim], [MPI, MPI, MPI]);
      else if (r < 0.9488) three([PI0, e, -1], [MPI0, ME, 0]);
      else if (r < 0.9823) three([PI0, mu, -1], [MPI0, MMU, 0]);
      else three([pip, PI0, PI0], [MPI, MPI0, MPI0]);
    }
    let sum = 0;
    for (const [tt, m, q] of prods) {
      const [El, ql] = boost(Math.sqrt(m * m + q[0] * q[0] + q[1] * q[1] + q[2] * q[2]), q, bv);
      const qn = Math.hypot(ql[0], ql[1], ql[2]), d = qn > 0 ? [ql[0] / qn, ql[1] / qn, ql[2] / qn] : isoDir();
      const Tk = Math.max(El - m, 0);
      sum += eConv(tt, Tk);
      push(mk(tt, Tk, p.x, p.y, p.z, d, p.L, p.tm));
    }
    invisible(eConv(t, T) - sum);
    p.T = 0;
  }
  // mu- at rest: nuclear capture (probability rising with Z) or decay
  const MUCAP = [[Math.log(6), -2.49], [Math.log(8), -1.49], [Math.log(26), 2.31], [Math.log(82), 3.35]];
  function muCapture(p) {
    const P = W.layers[p.L].P, el = pickEl(P, (e) => e.n * e.Z), lz = Math.log(el.Z);
    let lx;
    if (lz <= MUCAP[0][0]) lx = MUCAP[0][1] + (lz - MUCAP[0][0]) * 3.5;
    else {
      let i = 0;
      while (i < 2 && lz > MUCAP[i + 1][0]) i++;
      const [a0, b0] = MUCAP[i], [a1, b1] = MUCAP[i + 1];
      lx = b0 + (b1 - b0) * Math.min((lz - a0) / (a1 - a0), 1.5);
    }
    const x = Math.exp(lx);
    if (el.Z < 2 || R() > x / (1 + x)) { decay(p); return; }
    let left = MMU;
    const nn = 1 + (R() < 0.3 + 0.004 * el.Z ? 1 : 0);
    for (let i = 0; i < nn; i++) {
      const Tk = Math.min(gammaRnd(2, 2.5), left - BIND - 1);
      if (Tk <= 0) break;
      push(mk(NE, Tk, p.x, p.y, p.z, isoDir(), p.L, p.tm)); left -= Tk + BIND; invisible(BIND);
    }
    if (left > 2) { const Eg = Math.min(1 + R(), left); push(mk(G, Eg, p.x, p.y, p.z, isoDir(), p.L, p.tm)); left -= Eg; }
    invisible(left);   // neutrino
  }

  // ---------------------------------------------------------------- events
  function transport(q) {
    switch (q.t) {
      case G: trackGamma(q); break;
      case NE: trackNeutron(q); break;
      case PI0: decay(q); break;
      case NU: invisible(q.T); break;
      default: trackCharged(q);
    }
  }
  // an event in slices: begin, then step until it returns true, then finish
  function begin(t, T, record) {
    EV = { dep: 0, depS: 0, inv: 0, esc: 0, ntr: 0, npop: 0, E0: eConv(t, T), t, T };
    W.rec = !!record;
    if (record) W.nseg = 0;
    STACK.length = 0;
    push(mk(t, T, 0, 0, 0, [0, 0, 1], 0, 0));
    return EV;
  }
  const now = typeof performance !== 'undefined' ? () => performance.now() : () => Date.now();
  function step(ms) {
    const t0 = now();
    let k = 0;
    while (STACK.length) {
      const q = STACK.pop();
      if (++EV.npop > 3e6) dep(q, q.x, q.y, q.z, eConv(q.t, q.T));
      else transport(q);
      if ((++k & 31) === 0 && ms && now() - t0 > ms) break;
    }
    return STACK.length === 0;
  }
  function finish() {
    W.n++;
    W.hist.push(EV.dep); W.histS.push(EV.depS);
    W.sumDep += EV.dep; W.sumInv += EV.inv; W.sumEsc += EV.esc;
    return EV;
  }
  function event(t, T, record) { begin(t, T, record); step(0); return finish(); }
  // CSDA range (cm) of a heavy charged particle from the unrestricted stopping power
  function csda(P, hi, T) {
    const h = P.h[hi];
    if (!h.rfull) h.rfull = rangeTable(h.full);
    return rangeOf(h.rfull, T);
  }

  root.MC = {
    PT, G, EM, EP, MUM, MUP, PIM, PIP, KM, KP, PR, PB, NE, AL, PI0, NU, ME, MP, MMU, MPI,
    rng, setRng(f) { R = f; gSpare = null; }, prepare, world, use(w) { W = w; }, event, begin, step, finish, eConv, csda,
    dedxHeavy, dedxEl, bremDxs, sigCompton, sigPair, sigPhoto, sigRayleigh, inelSigma, rangeOf, invRange, gpos, lin, TG, HEAVY,
  };
})(typeof window !== 'undefined' ? window : globalThis);
