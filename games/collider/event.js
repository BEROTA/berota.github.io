// Event pieces for the collider simulator: four-vectors, particle species and decays,
// a dipole parton shower and string fragmentation. Extends CG from physics.js.
(function (root) {
  'use strict';
  const CG = root.CG, PI = Math.PI;
  const R = { f: Math.random };
  const rnd = () => R.f();

  // ---------------- four-vectors [E, px, py, pz] ----------------
  const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2], a[3] + b[3]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2], a[3] - b[3]];
  const scale = (a, k) => [a[0] * k, a[1] * k, a[2] * k, a[3] * k];
  const msq = (p) => p[0] * p[0] - p[1] * p[1] - p[2] * p[2] - p[3] * p[3];
  const mass = (p) => Math.sqrt(Math.max(0, msq(p)));
  const pabs = (p) => Math.hypot(p[1], p[2], p[3]);
  const pt = (p) => Math.hypot(p[1], p[2]);
  const rap = (p) => { const a = Math.max(p[0] + p[3], 1e-300), b = Math.max(p[0] - p[3], 1e-300); return 0.5 * Math.log(a / b); };
  const eta = (p) => { const q = pabs(p); return 0.5 * Math.log(Math.max(q + p[3], 1e-300) / Math.max(q - p[3], 1e-300)); };
  // p given in the rest frame of P (mass M) -> frame where P is measured (in place)
  function boost(p, P, M) {
    const g = P[0] / M, bx = P[1] / P[0], by = P[2] / P[0], bz = P[3] / P[0];
    const bp = bx * p[1] + by * p[2] + bz * p[3], k = g * g / (g + 1) * bp + g * p[0];
    p[1] += k * bx; p[2] += k * by; p[3] += k * bz; p[0] = g * (p[0] + bp);
    return p;
  }
  const unboost = (p, P, M) => boost(p, [P[0], -P[1], -P[2], -P[3]], M);
  function basis(n) {                                   // two unit vectors orthogonal to unit vector n
    const a = Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    let e1 = [a[1] * n[2] - a[2] * n[1], a[2] * n[0] - a[0] * n[2], a[0] * n[1] - a[1] * n[0]];
    const l = Math.hypot(e1[0], e1[1], e1[2]); e1 = [e1[0] / l, e1[1] / l, e1[2] / l];
    return [e1, [n[1] * e1[2] - n[2] * e1[1], n[2] * e1[0] - n[0] * e1[2], n[0] * e1[1] - n[1] * e1[0]]];
  }
  function iso() { const c = 2 * rnd() - 1, s = Math.sqrt(1 - c * c), f = 2 * PI * rnd(); return [s * Math.cos(f), s * Math.sin(f), c]; }
  const dirOf = (c, f) => { const s = Math.sqrt(Math.max(0, 1 - c * c)); return [s * Math.cos(f), s * Math.sin(f), c]; };
  function gauss() { let u = 0; while (u === 0) u = rnd(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * PI * rnd()); }
  const pstar = (M, m1, m2) => Math.sqrt(Math.max(0, (M * M - (m1 + m2) ** 2) * (M * M - (m1 - m2) ** 2))) / (2 * M);
  // two-body decay of P (mass M); dir: direction of daughter 1 in the rest frame (isotropic if omitted)
  function twoBody(P, M, m1, m2, dir) {
    const q = pstar(M, m1, m2), n = dir || iso();
    const a = [Math.sqrt(m1 * m1 + q * q), q * n[0], q * n[1], q * n[2]], b = [Math.sqrt(m2 * m2 + q * q), -q * n[0], -q * n[1], -q * n[2]];
    return [boost(a, P, M), boost(b, P, M)];
  }
  // n-body phase space (Raubold-Lynch with accept-reject on the momentum product)
  function nBody(P, M, ms) {
    const n = ms.length;
    if (n === 1) return [P.slice()];
    if (n === 2) return twoBody(P, M, ms[0], ms[1]);
    const T = M - ms.reduce((a, b) => a + b, 0);
    let wmax = 1, emmax = T + ms[0], emmin = 0;
    for (let k = 1; k < n; k++) { emmin += ms[k - 1]; emmax += ms[k]; wmax *= pstar(emmax, emmin, ms[k]); }
    let Mk;
    for (let tr = 0; tr < 200; tr++) {
      const r = [0]; for (let i = 0; i < n - 2; i++) r.push(rnd()); r.sort((a, b) => a - b); r.push(1);
      Mk = []; let c = 0;
      for (let k = 0; k < n; k++) { c += ms[k]; Mk.push(r[k] * T + c); }
      let w = 1; for (let k = 1; k < n; k++) w *= pstar(Mk[k], Mk[k - 1], ms[k]);
      if (rnd() * wmax < w) break;
    }
    const out = []; let Pk = P, Mc = M;
    for (let k = n - 1; k >= 1; k--) { const [a, b] = twoBody(Pk, Mc, Mk[k - 1], ms[k]); out[k] = b; Pk = a; Mc = Mk[k - 1]; }
    out[0] = Pk;
    return out;
  }
  // give the vectors ps (masses ms) a total of exactly P: boost to their rest frame, scale the 3-momenta, boost to P
  function fitTo(ps, ms, P) {
    const M = mass(P);
    let S = [0, 0, 0, 0], sm = 0;
    for (let i = 0; i < ps.length; i++) { S = add(S, ps[i]); sm += ms[i]; }
    if (ps.length < 2 || sm >= M) return false;
    const MS = mass(S);
    if (MS > 1e-9 * S[0]) for (const p of ps) unboost(p, S, MS);
    let k = 1;
    for (let it = 0; it < 60; it++) {
      let f = -M, d = 0;
      for (let i = 0; i < ps.length; i++) { const q2 = ps[i][1] ** 2 + ps[i][2] ** 2 + ps[i][3] ** 2, e = Math.sqrt(ms[i] * ms[i] + k * k * q2); f += e; d += k * q2 / (e || 1); }
      if (Math.abs(f) < 1e-14 * M) break;
      k -= f / d; if (!(k > 0)) k = 1e-6;
    }
    for (let i = 0; i < ps.length; i++) {
      const p = ps[i]; p[1] *= k; p[2] *= k; p[3] *= k; p[0] = Math.sqrt(ms[i] * ms[i] + p[1] ** 2 + p[2] ** 2 + p[3] ** 2); boost(p, P, M);
    }
    return true;
  }

  // ---------------- species ----------------
  const SP = {};
  const sp = (k, m, q, grp, sym) => { SP[k] = { k, m, q, grp, sym }; };
  sp('e-', CG.ME, -1, 'e', 'e⁻'); sp('e+', CG.ME, 1, 'e', 'e⁺'); sp('mu-', CG.MMU, -1, 'mu', 'μ⁻'); sp('mu+', CG.MMU, 1, 'mu', 'μ⁺');
  sp('tau-', CG.MTAU, -1, null, 'τ⁻'); sp('tau+', CG.MTAU, 1, null, 'τ⁺'); sp('nu', 0, 0, 'nu', 'ν'); sp('gamma', 0, 0, 'gam', 'γ');
  sp('pi+', 0.13957, 1, 'pi', 'π⁺'); sp('pi-', 0.13957, -1, 'pi', 'π⁻'); sp('pi0', 0.134977, 0, null, 'π⁰'); sp('eta', 0.547862, 0, null, 'η');
  sp('K+', 0.493677, 1, 'K', 'K⁺'); sp('K-', 0.493677, -1, 'K', 'K⁻'); sp('K0', 0.497611, 0, null, 'K⁰'); sp('K0bar', 0.497611, 0, null, 'K̄⁰');
  sp('KL', 0.497611, 0, 'KL', 'K⁰L'); sp('KS', 0.497611, 0, null, 'K⁰S');
  sp('p', CG.MP, 1, 'p', 'p'); sp('pbar', CG.MP, -1, 'p', 'p̄'); sp('n', 0.939565, 0, 'n', 'n'); sp('nbar', 0.939565, 0, 'n', 'n̄');
  sp('Dl++', 1.232, 2, null, 'Δ⁺⁺'); sp('Dl-', 1.232, -1, null, 'Δ⁻'); sp('Dlb--', 1.232, -2, null, 'Δ̄⁻⁻'); sp('Dlb+', 1.232, 1, null, 'Δ̄⁺');
  sp('rho+', 0.77526, 1, null, 'ρ⁺'); sp('rho-', 0.77526, -1, null, 'ρ⁻'); sp('rho0', 0.77526, 0, null, 'ρ⁰'); sp('omega', 0.78266, 0, null, 'ω');
  sp('phi', 1.019461, 0, null, 'φ'); sp('K*+', 0.89166, 1, null, 'K*⁺'); sp('K*-', 0.89166, -1, null, 'K*⁻'); sp('K*0', 0.89555, 0, null, 'K*⁰'); sp('K*0b', 0.89555, 0, null, 'K̄*⁰');
  sp('D0', 1.86484, 0, null, 'D⁰'); sp('D0b', 1.86484, 0, null, 'D̄⁰'); sp('D+', 1.86966, 1, null, 'D⁺'); sp('D-', 1.86966, -1, null, 'D⁻');
  sp('B+', 5.27934, 1, null, 'B⁺'); sp('B-', 5.27934, -1, null, 'B⁻'); sp('B0', 5.27965, 0, null, 'B⁰'); sp('B0b', 5.27965, 0, null, 'B̄⁰');
  const ANTI = { 'e-': 'e+', 'mu-': 'mu+', 'tau-': 'tau+', 'pi+': 'pi-', 'K+': 'K-', K0: 'K0bar', 'rho+': 'rho-', 'K*+': 'K*-', 'K*0': 'K*0b', p: 'pbar', n: 'nbar', 'Dl++': 'Dlb--', 'Dl-': 'Dlb+', D0: 'D0b', 'D+': 'D-', 'B+': 'B-', B0: 'B0b' };
  for (const k of Object.keys(ANTI)) ANTI[ANTI[k]] = k;
  const anti = (k) => ANTI[k] || k;

  // decays of unstable hadrons and the tau, at the production point; phase space only
  const DEC = {
    pi0: [[1, ['gamma', 'gamma']]],
    eta: [[0.394, ['gamma', 'gamma']], [0.327, ['pi0', 'pi0', 'pi0']], [0.279, ['pi+', 'pi-', 'pi0']]],
    KS: [[0.692, ['pi+', 'pi-']], [0.308, ['pi0', 'pi0']]],
    'Dl++': [[1, ['p', 'pi+']]], 'Dl-': [[1, ['n', 'pi-']]],
    'rho+': [[1, ['pi+', 'pi0']]], rho0: [[1, ['pi+', 'pi-']]], omega: [[0.892, ['pi+', 'pi-', 'pi0']], [0.084, ['pi0', 'gamma']], [0.024, ['pi+', 'pi-']]],
    phi: [[0.491, ['K+', 'K-']], [0.34, ['KS', 'KL']], [0.153, ['pi+', 'pi-', 'pi0']]],
    'K*+': [[2 / 3, ['K0', 'pi+']], [1 / 3, ['K+', 'pi0']]], 'K*0': [[2 / 3, ['K+', 'pi-']], [1 / 3, ['K0', 'pi0']]],
    'tau-': [[0.1782, ['e-', 'nu', 'nu']], [0.1739, ['mu-', 'nu', 'nu']], [0.1082, ['pi-', 'nu']], [0.2549, ['pi-', 'pi0', 'nu']],
      [0.0926, ['pi-', 'pi0', 'pi0', 'nu']], [0.0899, ['pi-', 'pi-', 'pi+', 'nu']], [0.007, ['K-', 'nu']]],
    D0: [[0.3, ['K-', 'pi+']], [0.35, ['K-', 'pi+', 'pi0']], [0.15, ['K-', 'pi+', 'pi+', 'pi-']], [0.1, ['K-', 'e+', 'nu']], [0.1, ['K-', 'mu+', 'nu']]],
    'D+': [[0.2, ['K0bar', 'pi+']], [0.4, ['K-', 'pi+', 'pi+']], [0.2, ['K0bar', 'pi+', 'pi0']], [0.1, ['K0bar', 'e+', 'nu']], [0.1, ['K0bar', 'mu+', 'nu']]],
    'B+': [[0.3, ['D0b', 'pi+']], [0.3, ['D0b', 'pi+', 'pi0']], [0.2, ['D0b', 'pi+', 'pi+', 'pi-']], [0.1, ['D0b', 'e+', 'nu']], [0.1, ['D0b', 'mu+', 'nu']]],
    B0: [[0.3, ['D-', 'pi+']], [0.3, ['D-', 'pi+', 'pi0']], [0.2, ['D-', 'pi+', 'pi+', 'pi-']], [0.1, ['D-', 'e+', 'nu']], [0.1, ['D-', 'mu+', 'nu']]],
  };
  for (const k of Object.keys(DEC)) if (ANTI[k] && !DEC[ANTI[k]]) DEC[ANTI[k]] = DEC[k].map(([b, l]) => [b, l.map(anti)]);
  function pick(table) {                                 // table of [weight, value]
    let s = 0; for (const t of table) s += t[0];
    let r = rnd() * s;
    for (const t of table) { r -= t[0]; if (r < 0) return t[1]; }
    return table[table.length - 1][1];
  }
  // decay everything unstable in list (objects {k, p}); returns the final-state list
  function decayAll(list) {
    const out = [], st = list.slice();
    while (st.length) {
      const h = st.pop();
      if (h.k === 'K0' || h.k === 'K0bar') { st.push({ k: rnd() < 0.5 ? 'KS' : 'KL', p: h.p }); continue; }
      const d = DEC[h.k];
      if (!d) { out.push(h); continue; }
      const ks = pick(d), ps = nBody(h.p, SP[h.k].m, ks.map((k) => SP[k].m));
      for (let i = 0; i < ks.length; i++) st.push({ k: ks[i], p: ps[i] });
    }
    return out;
  }

  // ---------------- flavours and string fragmentation ----------------
  // end codes: 0 gluon, +-1..5 quark d u s c b (negative = anti), +-11 dd, +-21 ud, +-22 uu diquark (positive = diquark)
  const Q3 = [0, -1, 2, -1, 2, -1];
  const isDQ = (f) => Math.abs(f) >= 10;
  const col3 = (f) => (f > 0 && f < 10) || f <= -10;    // colour triplet: quark or antidiquark
  const ch3 = (f) => { const a = Math.abs(f), s = Math.sign(f); return a < 10 ? s * Q3[a] : s * (Q3[Math.floor(a / 10)] + Q3[a % 10]); };
  const SFRAC = 0.3, PDQ = 0.08, SIGPT = 0.335;
  const FR = { wstop: 0.4, vec: 0.6, a: 0.68, b: 0.7 };   // tuned with SH to e+e- charged multiplicity (35-200 GeV)
  const VEC = { 'pi+': 'rho+', 'pi-': 'rho-', 'K+': 'K*+', 'K-': 'K*-', K0: 'K*0', K0bar: 'K*0b' };
  const pickQ = () => { const r = rnd() * (2 + SFRAC); return r < 1 ? 1 : r < 2 ? 2 : 3; };
  const pickDQ = () => { const r = rnd(); return r < 0.6 ? 21 : r < 0.8 ? 22 : 11; };
  function partner(e, noDQ) {                            // flavour joined to end e; the new end is -partner
    const dq = !noDQ && !isDQ(e) && rnd() < PDQ;
    if (col3(e)) return dq ? pickDQ() : -pickQ();
    return dq ? -pickDQ() : pickQ();
  }
  const MES = { 12: 'pi-', 21: 'pi+', 13: 'K0', 31: 'K0bar', 23: 'K+', 32: 'K-', 41: 'D+', 42: 'D0', 43: 'D+', 14: 'D-', 24: 'D0b', 34: 'D-',
    51: 'B0b', 52: 'B-', 53: 'B0b', 15: 'B0', 25: 'B+', 35: 'B0', 45: 'B+', 54: 'B-' };
  const BAR = { 6: 'Dl++', 3: 'p', 0: 'n', '-3': 'Dl-' }, ABAR = { '-6': 'Dlb--', '-3': 'pbar', 0: 'nbar', 3: 'Dlb+' };
  function hadron(a, b) {                                // colour triplet + anti-triplet -> hadron species, or null
    const x = col3(a) ? a : b, y = col3(a) ? b : a;
    if (!col3(x) || col3(y)) return null;
    if (x > 0 && y < 0) {
      const q = x, aq = -y, v = rnd() < FR.vec;
      if (q === aq) return q <= 2 ? (v ? (rnd() < 0.5 ? 'rho0' : 'omega') : rnd() < 0.15 ? 'eta' : 'pi0') : q === 3 ? (v ? 'phi' : 'eta') : 'eta';
      const m = MES[q * 10 + aq];
      return v && VEC[m] ? VEC[m] : m;
    }
    if (x > 0 && y >= 10) return BAR[ch3(x) + ch3(y)] || null;
    if (x <= -10 && y < 0) return ABAR[ch3(x) + ch3(y)] || null;
    return null;
  }
  const EM = [0, 0.14, 0.14, 0.494, 1.865, 5.28];
  const endMass = (f) => (isDQ(f) ? 0.94 : EM[Math.abs(f)]);
  const minPair = (a, b) => endMass(a) + endMass(b) + 0.02;
  // momentum fraction: Lund symmetric for light ends, Peterson for c and b ends
  const PET = {};
  function zPeterson(eps) {
    if (!PET[eps]) { let m = 0; for (let i = 1; i < 2000; i++) { const z = i / 2000; m = Math.max(m, 1 / (z * (1 - 1 / z - eps / (1 - z)) ** 2)); } PET[eps] = m; }
    for (;;) { const z = rnd(); if (z <= 0 || z >= 1) continue; if (rnd() * PET[eps] < 1 / (z * (1 - 1 / z - eps / (1 - z)) ** 2)) return z; }
  }
  function zLund(mT2) {
    const LA = FR.a, bm = FR.b * mT2, z0 = 2 * bm / ((1 + bm) + Math.sqrt((1 + bm) ** 2 - 4 * (1 - LA) * bm));
    const f = (z) => Math.pow(1 - z, LA) / z * Math.exp(-bm / z), fm = f(z0);
    for (let i = 0; i < 1000; i++) { const z = rnd(); if (z > 0 && rnd() * fm < f(z)) return z; }
    return z0;
  }
  const zOf = (e, mT2) => { const a = Math.abs(e); return a === 5 ? zPeterson(0.005) : a === 4 ? zPeterson(0.05) : zLund(mT2); };

  // one string piece between end eL (colour triplet, along +z of its rest frame) and eR, invariant mass W.
  // returns [[species, E, px, py, pz], ...] in the rest frame, or null to retry
  function tryString(eL, eR, W) {
    let Wp = W, Wm = W, aL = eL, aR = eR, tL = [0, 0], tR = [0, 0];
    const had = [];
    for (let it = 0; it < 400; it++) {
      const w0 = endMass(aL) + endMass(aR) + FR.wstop * (1 + 0.2 * gauss());
      const Tx = tL[0] + tR[0], Ty = tL[1] + tR[1];
      if (Wp * Wm - Tx * Tx - Ty * Ty < w0 * w0) break;
      const left = rnd() < 0.5, e = left ? aL : aR, n = partner(e), h = hadron(e, n);
      const qx = SIGPT * gauss() / Math.SQRT2, qy = SIGPT * gauss() / Math.SQRT2, t = left ? tL : tR;
      const hx = t[0] - qx, hy = t[1] - qy, m = SP[h].m, mT2 = m * m + hx * hx + hy * hy, z = zOf(e, mT2);
      let pp, pm;
      if (left) { pp = z * Wp; pm = mT2 / pp; if (pm >= Wm) break; tL = [qx, qy]; aL = -n; }
      else { pm = z * Wm; pp = mT2 / pm; if (pp >= Wp) break; tR = [qx, qy]; aR = -n; }
      Wp -= pp; Wm -= pm;
      had.push([h, (pp + pm) / 2, hx, hy, (pp - pm) / 2]);
    }
    for (let k = 0; k < 30; k++) {
      const n = partner(aL, isDQ(aR)), h1 = hadron(aL, n), h2 = hadron(-n, aR);
      if (!h1 || !h2) continue;
      const m1 = SP[h1].m, m2 = SP[h2].m, Tx = tL[0] + tR[0], Ty = tL[1] + tR[1], M2 = Wp * Wm - Tx * Tx - Ty * Ty;
      if (M2 <= (m1 + m2) ** 2) continue;
      const M = Math.sqrt(M2), P = [(Wp + Wm) / 2, Tx, Ty, (Wp - Wm) / 2], q = pstar(M, m1, m2);
      const kt = Math.min(0.9 * q, SIGPT * Math.abs(gauss())), f = 2 * PI * rnd();
      const dir = [kt * Math.cos(f) / q, kt * Math.sin(f) / q, Math.sqrt(1 - (kt / q) ** 2)];
      const [p1, p2] = twoBody(P, M, m1, m2, dir);
      had.push([h1, ...p1], [h2, ...p2]);
      return had;
    }
    return null;
  }
  // fragment a piece {eL, pL, eR, pR} into hadrons (objects {k, p}) appended to out; false if it failed
  function fragPiece(pc, out) {
    const P = add(pc.pL, pc.pR), W = mass(P);
    if (W < minPair(pc.eL, pc.eR)) return false;
    const a = unboost(pc.pL.slice(), P, W), l = pabs(a) || 1, n = [a[1] / l, a[2] / l, a[3] / l], [e1, e2] = basis(n);
    for (let tr = 0; tr < 12; tr++) {
      const had = tryString(pc.eL, pc.eR, W);
      if (!had) continue;
      for (const [k, E, x, y, z] of had) {
        const p = [E, x * e1[0] + y * e2[0] + z * n[0], x * e1[1] + y * e2[1] + z * n[1], x * e1[2] + y * e2[2] + z * n[2]];
        out.push({ k, p: boost(p, P, W) });
      }
      return true;
    }
    return false;
  }
  // hadronize one colour chain {ps: [{f, p}], loop}. Gluons are split into q qbar halves, giving q-qbar pieces.
  // Pieces too light for two hadrons are merged with a neighbour; what still cannot be made goes to orphans
  function hadronizeChain(ch, out, orphans) {
    let ps = ch.ps;
    if (ch.loop) { const q = pickQ(), h = scale(ps[0].p, 0.5); ps = [{ f: q, p: h }].concat(ps.slice(1), [{ f: -q, p: h.slice() }]); }
    const pcs = [];
    let cur = { e: ps[0].f, p: ps[0].p };
    for (let i = 1; i < ps.length; i++) {
      const x = ps[i];
      if (x.f === 0 && i < ps.length - 1) { const q = pickQ(), h = scale(x.p, 0.5); pcs.push({ eL: cur.e, pL: cur.p, eR: -q, pR: h }); cur = { e: q, p: h.slice() }; }
      else pcs.push({ eL: cur.e, pL: cur.p, eR: x.f, pR: x.p });
    }
    for (let guard = 0; guard < 200 && pcs.length > 1; guard++) {
      let k = -1;
      for (let i = 0; i < pcs.length; i++) if (mass(add(pcs[i].pL, pcs[i].pR)) < minPair(pcs[i].eL, pcs[i].eR) + 0.3) { k = i; break; }
      if (k < 0) break;
      const j = k === pcs.length - 1 ? k - 1 : k === 0 ? 1 : (mass(add(pcs[k - 1].pL, pcs[k - 1].pR)) < mass(add(pcs[k + 1].pL, pcs[k + 1].pR)) ? k - 1 : k + 1);
      const a = pcs[Math.min(k, j)], b = pcs[Math.max(k, j)];
      pcs.splice(Math.min(k, j), 2, { eL: a.eL, pL: add(a.pL, a.pR), eR: b.eR, pR: add(b.pL, b.pR) });
    }
    for (const pc of pcs) {
      if (fragPiece(pc, out)) continue;
      const P = add(pc.pL, pc.pR), h = hadron(pc.eL, pc.eR);
      if (h) { orphans.push({ k: h, p: P.slice() }); continue; }
      const n = partner(pc.eL, true), h1 = hadron(pc.eL, n), h2 = hadron(-n, pc.eR);
      orphans.push({ k: h1, p: scale(P, 0.5) }, { k: h2, p: scale(P, 0.5) });
    }
  }

  // ---------------- dipole parton shower ----------------
  const SH = { pt0: 1.5, as: 0.15 };
  const asSh = (Q) => { Q = Math.max(Q, SH.pt0); return SH.as / (1 + SH.as * 23 / (12 * PI) * Math.log(Q * Q / (CG.mZ * CG.mZ))); };
  // ps: partons {f, p} in colour order (loop: also the last-first dipole); emissions below pTmax.
  // Each dipole radiates dP = (alpha_s C / pi) dln pT^2 dy with |y| < ln(m/pT); the recoil is shared by the dipole ends
  function shower(ps, loop, pTmax) {
    const pt02 = SH.pt0 * SH.pt0, amax = asSh(SH.pt0), D = [];
    const mk = (L, Rr, sc) => ({ L, R: Rr, sc, tr: -1 });
    for (let i = 0; i + 1 < ps.length; i++) D.push(mk(ps[i], ps[i + 1], pTmax * pTmax));
    if (loop && ps.length > 1) D.push(mk(ps[ps.length - 1], ps[0], pTmax * pTmax));
    const trial = (d) => {
      const s = msq(add(d.L.p, d.R.p)), st = Math.min(d.sc, s / 4);
      if (st <= pt02) return 0;
      const C = d.L.f && d.R.f ? 4 / 3 : 1.5, L0 = Math.log(s / st), L = Math.sqrt(L0 * L0 - 2 * PI / (amax * C) * Math.log(rnd()));
      return s * Math.exp(-L);
    };
    for (let guard = 0; guard < 2000; guard++) {
      let best = null;
      for (const d of D) { if (d.tr < 0) d.tr = trial(d); if (!best || d.tr > best.tr) best = d; }
      if (!best || best.tr <= pt02) break;
      const d = best, p2 = d.tr, P = add(d.L.p, d.R.p), s = msq(P), M = Math.sqrt(s), ptv = Math.sqrt(p2);
      d.sc = p2; d.tr = -1;
      if (rnd() * amax > asSh(ptv)) continue;
      const L = Math.log(s / p2), y = (rnd() - 0.5) * L, r = ptv / M;
      const xL = 1 - r * Math.exp(y), xR = 1 - r * Math.exp(-y), xg = 2 - xL - xR;
      if (xg > 1 || xL <= 0 || xR <= 0) continue;
      const fw = (f, x) => (f === 0 ? x * x * x : x * x);
      if (rnd() > (fw(d.L.f, xL) + fw(d.R.f, xR)) / 2) continue;
      const a = unboost(d.L.p.slice(), P, M), l = pabs(a), n = [a[1] / l, a[2] / l, a[3] / l], [e1, e2] = basis(n);
      const c = Math.max(-1, 1 - 2 * (1 - xg) / (xL * xR)), sn = Math.sqrt(1 - c * c), f = 2 * PI * rnd();
      const tr = [sn * Math.cos(f) * e1[0] + sn * Math.sin(f) * e2[0], sn * Math.cos(f) * e1[1] + sn * Math.sin(f) * e2[1], sn * Math.cos(f) * e1[2] + sn * Math.sin(f) * e2[2]];
      const EL = xL * M / 2, ER = xR * M / 2;
      let uL, uR;
      if (xL >= xR) { uL = n; uR = [c * n[0] + tr[0], c * n[1] + tr[1], c * n[2] + tr[2]]; }
      else { uR = [-n[0], -n[1], -n[2]]; uL = [-c * n[0] + tr[0], -c * n[1] + tr[1], -c * n[2] + tr[2]]; }
      const pL = boost([EL, EL * uL[0], EL * uL[1], EL * uL[2]], P, M), pR = boost([ER, ER * uR[0], ER * uR[1], ER * uR[2]], P, M);
      const g = { f: 0, p: sub(P, add(pL, pR)) };
      d.L.p = pL; d.R.p = pR;
      ps.splice(ps.indexOf(d.L) + 1, 0, g);
      D.splice(D.indexOf(d), 1, mk(d.L, g, p2), mk(g, d.R, p2));
      for (const o of D) if (o.R === d.L || o.L === d.R) { o.sc = Math.min(o.sc, p2); o.tr = -1; }
    }
    return ps;
  }

  Object.assign(CG, {
    R, rnd, add, sub, scale, msq, mass, pabs, pt, rap, eta, boost, unboost, basis, iso, dirOf, gauss, pstar, twoBody, nBody, fitTo,
    SP, ANTI, anti, DEC, pick, decayAll, isDQ, col3, ch3, pickQ, partner, hadron, endMass, FR, SH, fragPiece, hadronizeChain, shower,
  });
})(typeof window !== 'undefined' ? window : globalThis);
