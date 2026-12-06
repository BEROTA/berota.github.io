// Process generators for the collider simulator: hard process, resonance decays, showers,
// beam remnants, underlying event, hadronization and simple analysis. CG.generate(beam, id, rs) -> event.
(function (root) {
  'use strict';
  const CG = root.CG, PI = Math.PI, rnd = CG.rnd;
  const { add, sub, scale, mass, msq, boost, unboost, twoBody, nBody, fitTo, SP, dirOf, gauss, pick, rap, pt } = CG;
  const { mZ, GZ, mW, GW, mH, mt, Gt } = CG;
  const QS = ['', 'd', 'u', 's', 'c', 'b', 't'], QB = ['', 'd̄', 'ū', 's̄', 'c̄', 'b̄', 't̄'];
  const psym = (f) => (f === 0 ? 'g' : f === 25 ? 'H' : f > 0 ? QS[f] : QB[-f]);
  const UE = { a: 0.13, p: 2, r0: 50, pt0: 2.0, hard: 1.5, diff: 0.22 };   // MPI rate a ln(rs/r0)^p; diffractive fraction

  function bw(M, G, lo, hi) {                            // relativistic Breit-Wigner mass in [lo, hi]
    lo = Math.max(lo, 0); if (hi <= lo) return lo;
    const a = Math.atan((lo * lo - M * M) / (M * G)), b = Math.atan((hi * hi - M * M) / (M * G));
    return Math.sqrt(Math.max(0, M * M + M * G * Math.tan(a + (b - a) * rnd())));
  }
  const cosFrom = (f, lo, hi, fm) => { for (let i = 0; i < 100000; i++) { const c = lo + (hi - lo) * rnd(); if (rnd() * fm < f(c)) return c; } return 0; };
  function cosPeak(b) {                                  // 1/(1+b^2-2bc) plus a flat part, by inversion
    const A = 1 + b * b, W1 = Math.log((1 + b) / (1 - b)) / b;
    if (rnd() * (W1 + 0.6) < 0.6) return 2 * rnd() - 1;
    const D = Math.log((A + 2 * b) / (A - 2 * b));
    return Math.max(-1, Math.min(1, (A - (A + 2 * b) * Math.exp(-rnd() * D)) / (2 * b)));
  }
  const BH = (() => { const n = 400, a = CG.CMAX, x = [], F = [0]; for (let i = 0; i <= n; i++) x.push(-a + 2 * a * i / n); for (let i = 1; i <= n; i++) F.push(F[i - 1] + (CG.bhabhaB(x[i - 1]) + CG.bhabhaB(x[i])) / 2); return { x, F }; })();
  function cosBhabha() {
    const r = rnd() * BH.F[BH.F.length - 1];
    let lo = 0, hi = BH.F.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (BH.F[m] <= r) lo = m; else hi = m; }
    return BH.x[lo] + (BH.x[hi] - BH.x[lo]) * (r - BH.F[lo]) / (BH.F[hi] - BH.F[lo]);
  }

  // ---------------- event record ----------------
  function hard(ev, s, p, lvl) { ev.hard.push({ s, p: p.slice(), lvl }); return ev.hard[ev.hard.length - 1]; }
  function leptons(ev, P, M, a, b, lvl, dir) {
    const [p1, p2] = twoBody(P, M, SP[a].m, SP[b].m, dir);
    ev.fin.push({ k: a, p: p1 }, { k: b, p: p2 }); hard(ev, SP[a].sym, p1, lvl); hard(ev, SP[b].sym, p2, lvl);
    return SP[a].sym + SP[b].sym;
  }
  function quarks(ev, P, M, f, fb, lvl, dir) {           // colour-singlet q qbar (f > 0 quark, fb < 0 antiquark)
    const [p1, p2] = twoBody(P, M, 0, 0, dir);
    hard(ev, psym(f), p1, lvl); hard(ev, psym(fb), p2, lvl);
    ev.chains.push({ ps: CG.shower([{ f, p: p1 }, { f: fb, p: p2 }], false, M / 2), loop: false });
    return psym(f) + ' ' + psym(fb);
  }
  const ZDEC = [[0.03363, 'e'], [0.03366, 'mu'], [0.0337, 'tau'], [0.2, 'nu'], [0.1541, 1], [0.1195, 2], [0.1541, 3], [0.1203, 4], [0.1512, 5]];
  const WDEC = [[0.1071, 'e'], [0.1063, 'mu'], [0.1138, 'tau'], [0.319, [2, 1]], [0.319, [4, 3]], [0.017, [2, 3]], [0.017, [4, 1]]];
  const HDEC = [[0.5809, 'bb'], [0.2152, 'WW'], [0.0818, 'gg'], [0.0627, 'tautau'], [0.0288, 'cc'], [0.0264, 'ZZ'], [0.00227, 'aa'], [0.00154, 'Za'], [0.000218, 'mumu']];
  const LEP = { e: ['e-', 'e+'], mu: ['mu-', 'mu+'], tau: ['tau-', 'tau+'] };
  const VSYM = { Z: 'Z', 'W+': 'W⁺', 'W-': 'W⁻', H: 'H' };
  function offShell(Mv, Gv, M, m1) {                     // mass of V* in H -> V V*
    const hi = M - m1 - 1e-3, lo = Math.min(1, hi / 2), wf = (m) => CG.pstar(M, m1, m) * m / ((m * m - Mv * Mv) ** 2 + Mv * Mv * Gv * Gv);
    let wm = 0; for (let i = 0; i <= 20; i++) wm = Math.max(wm, wf(lo + (hi - lo) * i / 20));
    for (let k = 0; k < 2000; k++) { const m = lo + (hi - lo) * rnd(); if (rnd() * wm * 1.2 < wf(m)) return m; }
    return hi;
  }
  // decay a Z, W+, W- or H; only: allowed lepton flavours; ref: direction for the lepton angle ([dir, shape])
  function decayV(ev, kind, P, M, lvl, only, angle) {
    let out;
    if (kind === 'Z') {
      const d = only ? only[Math.floor(rnd() * only.length)] : pick(ZDEC);
      if (d === 'nu') { const [a, b] = twoBody(P, M, 0, 0); ev.fin.push({ k: 'nu', p: a }, { k: 'nu', p: b }); hard(ev, 'ν', a, lvl); hard(ev, 'ν̄', b, lvl); out = 'ν ν̄'; }
      else if (typeof d === 'string') out = leptons(ev, P, M, LEP[d][0], LEP[d][1], lvl, angle && angle());
      else out = quarks(ev, P, M, d, -d, lvl);
    } else if (kind === 'W+' || kind === 'W-') {
      const plus = kind === 'W+', d = only ? only[Math.floor(rnd() * only.length)] : pick(WDEC);
      if (typeof d === 'string') {
        const l = LEP[d][plus ? 1 : 0], [a, b] = twoBody(P, M, SP[l].m, 0, angle && angle());
        ev.fin.push({ k: l, p: a }, { k: 'nu', p: b }); hard(ev, SP[l].sym, a, lvl); hard(ev, plus ? 'ν' : 'ν̄', b, lvl);
        out = SP[l].sym + (plus ? 'ν' : 'ν̄');
      } else out = plus ? quarks(ev, P, M, d[0], -d[1], lvl) : quarks(ev, P, M, d[1], -d[0], lvl);
    } else {
      const d = pick(HDEC);
      if (d === 'bb') out = quarks(ev, P, M, 5, -5, lvl);
      else if (d === 'cc') out = quarks(ev, P, M, 4, -4, lvl);
      else if (d === 'tautau') out = leptons(ev, P, M, 'tau-', 'tau+', lvl);
      else if (d === 'mumu') out = leptons(ev, P, M, 'mu-', 'mu+', lvl);
      else if (d === 'gg') {
        const [a, b] = twoBody(P, M, 0, 0); hard(ev, 'g', a, lvl); hard(ev, 'g', b, lvl);
        ev.chains.push({ ps: CG.shower([{ f: 0, p: a }, { f: 0, p: b }], true, M / 2), loop: true }); out = 'g g';
      } else if (d === 'aa') { const [a, b] = twoBody(P, M, 0, 0); ev.fin.push({ k: 'gamma', p: a }, { k: 'gamma', p: b }); hard(ev, 'γ', a, lvl); hard(ev, 'γ', b, lvl); out = 'γγ'; }
      else if (d === 'Za') {
        const mz = bw(mZ, GZ, 10, M - 0.5), [a, b] = twoBody(P, M, mz, 0);
        hard(ev, 'Z', a, lvl); hard(ev, 'γ', b, lvl); ev.fin.push({ k: 'gamma', p: b }); decayV(ev, 'Z', a, mz, lvl + 1); out = 'Z γ';
      } else {
        const W = d === 'WW', Mv = W ? mW : mZ, Gv = W ? GW : GZ, m1 = bw(Mv, Gv, M / 2, M - 2), m2 = offShell(Mv, Gv, M, m1);
        const [a, b] = twoBody(P, M, m1, m2), k1 = W ? 'W+' : 'Z', k2 = W ? 'W-' : 'Z';
        hard(ev, VSYM[k1], a, lvl); hard(ev, VSYM[k2] + '*', b, lvl); decayV(ev, k1, a, m1, lvl + 1); decayV(ev, k2, b, m2, lvl + 1);
        out = W ? 'W⁺W⁻*' : 'Z Z*';
      }
    }
    ev.decs.push(VSYM[kind] + ' → ' + out);
    return out;
  }
  function decayTop(ev, P, M, sg, lvl) {                 // t -> b W; returns the b quark
    const mw = bw(mW, GW, 10, M - 0.5), [pb, pw] = twoBody(P, M, 0, mw);
    hard(ev, sg > 0 ? 'b' : 'b̄', pb, lvl); hard(ev, sg > 0 ? 'W⁺' : 'W⁻', pw, lvl);
    decayV(ev, sg > 0 ? 'W+' : 'W-', pw, mw, lvl + 1);
    return { f: 5 * sg, p: pb };
  }

  // ---------------- lepton collisions ----------------
  const RDEC = {
    phi: [[0.491, 'K+K-'], [0.34, 'KSKL'], [0.153, 'pipipi']],
    jpsi: [[0.0597, 'ee'], [0.0596, 'mumu'], [0.88, 'ggg']],
    psi2: [[0.0079, 'ee'], [0.008, 'mumu'], [0.53, 'jpsipipi'], [0.455, 'ggg']],
    psi3: [[0.52, 'D0'], [0.41, 'D+'], [0.07, 'ggg']],
    ups1: [[0.0238, 'ee'], [0.0248, 'mumu'], [0.026, 'tautau'], [0.925, 'ggg']],
    ups2: [[0.0191, 'ee'], [0.0193, 'mumu'], [0.02, 'tautau'], [0.94, 'ggg']],
    ups3: [[0.0218, 'ee'], [0.0218, 'mumu'], [0.0229, 'tautau'], [0.93, 'ggg']],
    ups4: [[0.514, 'B+'], [0.486, 'B0']],
  };
  const HADS = { 'K+K-': ['K+', 'K-'], KSKL: ['KS', 'KL'], pipipi: ['pi+', 'pi-', 'pi0'], D0: ['D0', 'D0b'], 'D+': ['D+', 'D-'], 'B+': ['B+', 'B-'], B0: ['B0', 'B0b'] };
  function genLL(ev, B, id) {
    const rs = ev.rs, s = rs * rs, l1 = B.lep === 'e' ? 'e-' : 'mu-', l2 = B.lep === 'e' ? 'e+' : 'mu+', P = [rs, 0, 0, 0], phi = 2 * PI * rnd();
    ev.P0 = P.slice();
    hard(ev, SP[l1].sym, [rs / 2, 0, 0, rs / 2], 0); hard(ev, SP[l2].sym, [rs / 2, 0, 0, -rs / 2], 0);
    const bs = B.sym, ff = (f, n) => { const a = CG.llFF(s, n).afb; return dirOf(cosFrom((c) => 1 + c * c + a * c, -1, 1, 2 + Math.abs(a)), phi); };
    switch (id) {
      case 'qq': {
        const f = pick([[CG.llFF(s, 'u').sig, 2], [CG.llFF(s, 'd').sig, 1], [CG.llFF(s, 's').sig, 3], [CG.llFF(s, 'c').sig, 4], [CG.llFF(s, 'b').sig, 5]]);
        hard(ev, 'γ*/Z', P, 1); ev.label = bs + ' → γ*/Z → ' + quarks(ev, P, rs, f, -f, 2, ff(f, QS[f])); return true;
      }
      case 'll1': ev.label = bs + ' → ' + leptons(ev, P, rs, l1, l2, 1, dirOf(cosBhabha(), phi)); return true;
      case 'll2': case 'tautau': {
        const n = id === 'tautau' ? 'tau' : B.lep === 'e' ? 'mu' : 'e';
        hard(ev, 'γ*/Z', P, 1); ev.label = bs + ' → γ*/Z → ' + leptons(ev, P, rs, LEP[n][0], LEP[n][1], 2, ff(0, n)); return true;
      }
      case 'gg': {
        const a = CG.CMAX, c = cosFrom((x) => (1 + x * x) / (1 - x * x), -a, a, (1 + a * a) / (1 - a * a));
        const [p1, p2] = twoBody(P, rs, 0, 0, dirOf(c, phi));
        ev.fin.push({ k: 'gamma', p: p1 }, { k: 'gamma', p: p2 }); hard(ev, 'γ', p1, 1); hard(ev, 'γ', p2, 1); ev.label = bs + ' → γγ'; return true;
      }
      case 'res': {
        const Rr = pick(CG.resList(B.lep).map((r) => [CG.resSig(r, rs, B.lep), r]));
        hard(ev, Rr.sym, P, 1);
        if (Rr.key === 'H') { ev.label = bs + ' → H → ' + decayV(ev, 'H', P, rs, 2); return true; }
        const d = pick(RDEC[Rr.key]);
        let out;
        if (d === 'ee' || d === 'mumu' || d === 'tautau') { const n = d === 'ee' ? 'e' : d === 'mumu' ? 'mu' : 'tau'; out = leptons(ev, P, rs, LEP[n][0], LEP[n][1], 2, dirOf(cosFrom((c) => 1 + c * c, -1, 1, 2), phi)); }
        else if (d === 'ggg') {
          const ps = nBody(P, rs, [0, 0, 0]).map((p) => ({ f: 0, p }));
          for (const g of ps) hard(ev, 'g', g.p, 2);
          ev.chains.push({ ps: CG.shower(ps, true, rs / 2), loop: true }); out = 'g g g';
        } else if (d === 'jpsipipi') {
          const ps = nBody(P, rs, [3.0969, 0.13957, 0.13957]);
          ev.fin.push({ k: 'pi+', p: ps[1] }, { k: 'pi-', p: ps[2] }); hard(ev, 'J/ψ', ps[0], 2); hard(ev, 'π⁺', ps[1], 2); hard(ev, 'π⁻', ps[2], 2);
          const n = rnd() < 0.5 ? 'e' : 'mu'; leptons(ev, ps[0], 3.0969, LEP[n][0], LEP[n][1], 3); out = 'J/ψ π⁺π⁻';
        } else {
          const ks = HADS[d], ps = nBody(P, rs, ks.map((k) => SP[k].m));
          ks.forEach((k, i) => { ev.fin.push({ k, p: ps[i] }); hard(ev, SP[k].sym, ps[i], 2); });
          out = ks.map((k) => SP[k].sym).join(' ');
        }
        ev.label = bs + ' → ' + Rr.sym + ' → ' + out; return true;
      }
      case 'tt': {
        const m1 = bw(mt, Gt, 150, Math.min(200, rs - 150)), m2 = bw(mt, Gt, 150, Math.min(200, rs - m1 - 1e-6));
        if (m1 + m2 >= rs) return false;
        const [a, b] = twoBody(P, rs, m1, m2, ff(6, 't'));
        hard(ev, 't', a, 1); hard(ev, 't̄', b, 1);
        const b1 = decayTop(ev, a, m1, 1, 2), b2 = decayTop(ev, b, m2, -1, 2);
        ev.chains.push({ ps: CG.shower([b1, b2], false, mass(add(b1.p, b2.p)) / 2), loop: false });
        ev.label = bs + ' → γ*/Z → t t̄'; return true;
      }
      case 'WW': case 'ZZ': {
        const W = id === 'WW', Mv = W ? mW : mZ, Gv = W ? GW : GZ;
        const m1 = bw(Mv, Gv, 5, rs - 5), m2 = bw(Mv, Gv, 5, rs - m1 - 1e-6);
        if (m1 + m2 >= rs) return false;
        const be = 2 * CG.pstar(rs, m1, m2) / rs, c0 = cosPeak(Math.min(be, 0.999999)), c = W || rnd() < 0.5 ? c0 : -c0;
        const [a, b] = twoBody(P, rs, m1, m2, dirOf(c, phi)), k1 = W ? 'W-' : 'Z', k2 = W ? 'W+' : 'Z';
        hard(ev, VSYM[k1], a, 1); hard(ev, VSYM[k2], b, 1);
        decayV(ev, k1, a, m1, 2); decayV(ev, k2, b, m2, 2);
        ev.label = bs + ' → ' + (W ? 'W⁻W⁺' : 'Z Z'); return true;
      }
      case 'ZH': {
        const mz = bw(mZ, GZ, 5, rs - mH - 1e-6);
        if (mz + mH >= rs) return false;
        const l = (1 - (mH + mz) ** 2 / s) * (1 - (mH - mz) ** 2 / s), k = 8 * mZ * mZ / s;
        const [a, b] = twoBody(P, rs, mz, mH, dirOf(cosFrom((c) => l * (1 - c * c) + k, -1, 1, l + k), phi));
        hard(ev, 'Z*', P, 1); hard(ev, 'Z', a, 2); hard(ev, 'H', b, 2);
        decayV(ev, 'Z', a, mz, 3); decayV(ev, 'H', b, mH, 3);
        ev.label = bs + ' → Z* → Z H'; return true;
      }
      case 'vvH': {
        for (let tr = 0; tr < 100; tr++) {
          const u = rnd() * 0.98, ph = Math.min(rs / 3, mW * Math.sqrt(u / (1 - u))), y = gauss() * 0.4 * Math.log(rs / mH), f = 2 * PI * rnd();
          const mT = Math.hypot(mH, ph), pH = [mT * Math.cosh(y), ph * Math.cos(f), ph * Math.sin(f), mT * Math.sinh(y)], Q = sub(P, pH);
          if (Q[0] <= 0 || msq(Q) <= 1) continue;
          const MQ = mass(Q), z = unboost([1, 0, 0, 1], Q, MQ), n = Math.hypot(z[1], z[2], z[3]);
          const [n1, n2] = twoBody(Q, MQ, 0, 0, [z[1] / n, z[2] / n, z[3] / n]);
          ev.fin.push({ k: 'nu', p: n1 }, { k: 'nu', p: n2 }); hard(ev, 'W⁻W⁺', Q, 1); hard(ev, 'ν', n1, 1); hard(ev, 'ν̄', n2, 1); hard(ev, 'H', pH, 1);
          decayV(ev, 'H', pH, mH, 2);
          ev.label = bs + ' → ν ν̄ (W⁺W⁻ → H)'; return true;
        }
        return false;
      }
    }
    return false;
  }

  // ---------------- hadron collisions ----------------
  const F1 = new Float64Array(13), F2 = new Float64Array(13), LIST = [];
  function valence(f, arr, anti) {                       // is the extracted parton f a valence quark?
    const a = anti ? -f : f;
    if (a !== 1 && a !== 2) return false;
    return rnd() * arr[f + 5] < arr[a === 2 ? 11 : 12];
  }
  function remnantEnds(f, val, anti) {                   // flavours left behind in the (anti)proton
    if (anti) return remnantEnds(-f, val, false).map((e) => -e);
    if (f === 0) return rnd() < 2 / 3 ? [2, 21] : [1, 22];
    if (val) return f === 2 ? [21] : [22];
    const q = rnd() < 2 / 3 ? 2 : 1;
    return [q, q === 2 ? 21 : 22, -f];
  }
  function gen1(ev, B, id) {
    const rs = ev.rs, s = rs * rs, pbar = !!B.pbar;
    const M = id === 'W' ? bw(mW, GW, mW - 25, mW + 25) : id === 'Z' ? bw(mZ, GZ, 66, 116) : mH;
    const tau = M * M / s; if (tau >= 1) return null;
    const Y = -0.5 * Math.log(tau), n = 48, rt = Math.sqrt(tau), w = [];
    for (let k = 0; k <= n; k++) { const y = -Y + 2 * Y * k / n; w.push(CG.pairSum(CG.PAIRS[id], CG.xf(rt * Math.exp(y), F1), CG.xf(rt * Math.exp(-y), F2, pbar))); }
    const bins = []; for (let k = 0; k < n; k++) bins.push([w[k] + w[k + 1], k]);
    const y = -Y + 2 * Y * (pick(bins) + rnd()) / n, x1 = rt * Math.exp(y), x2 = rt * Math.exp(-y);
    CG.xf(x1, F1); CG.xf(x2, F2, pbar);
    const pr = pick(CG.PAIRS[id].map((q) => [q[2] * F1[q[0] + 5] * F2[q[1] + 5], q])), i = pr[0], j = pr[1];
    const P = [M * Math.cosh(y), 0, 0, M * Math.sinh(y)], phi = 2 * PI * rnd();
    hard(ev, psym(i), [x1 * rs / 2, 0, 0, x1 * rs / 2], 0); hard(ev, psym(j), [x2 * rs / 2, 0, 0, -x2 * rs / 2], 0);
    if (id === 'H') { hard(ev, 'H', P, 1); decayV(ev, 'H', P, M, 2); ev.label = 'g g → H'; }
    else {
      const qz = i > 0 ? 1 : -1;                          // direction of the quark (not antiquark)
      if (id === 'W') {
        const plus = (CG.ch3(i) + CG.ch3(j)) > 0, ref = plus ? -qz : qz;
        hard(ev, plus ? 'W⁺' : 'W⁻', P, 1);
        decayV(ev, plus ? 'W+' : 'W-', P, M, 2, ['e', 'mu'], () => { const d = dirOf(2 * Math.cbrt(rnd()) - 1, phi); return [d[0] * ref, d[1] * ref, d[2] * ref]; });
        ev.label = psym(i) + ' ' + psym(j) + ' → ' + (plus ? 'W⁺' : 'W⁻');
      } else {
        hard(ev, 'Z/γ*', P, 1);
        decayV(ev, 'Z', P, M, 2, ['e', 'mu'], () => { const d = dirOf(cosFrom((c) => 1 + c * c, -1, 1, 2), phi); return [d[0] * qz, d[1] * qz, d[2] * qz]; });
        ev.label = psym(i) + ' ' + psym(j) + ' → Z/γ*';
      }
    }
    return { x1, x2, i, j, scale: M, v1: valence(i, F1, false), v2: valence(j, F2, pbar) };
  }
  const MAX = {};
  function gen2(ev, B, id) {
    const rs = ev.rs, s = rs * rs, pbar = !!B.pbar, key = ev.beam + id + rs;
    if (!MAX[key]) MAX[key] = CG.sig22(id, s, pbar, 4000).max * 1.5;
    let r = null;
    for (let tr = 0; tr < 200000; tr++) {
      const q = CG.w22(id, s, pbar, rnd(), rnd(), rnd(), LIST);
      if (q && rnd() * MAX[key] < q.w) { r = q; break; }
    }
    if (!r) return null;
    if (r.w > MAX[key]) MAX[key] = r.w;
    const ch = pick(r.list.map((c) => [c[0], c])), [, i, j, k, l] = ch, f = 2 * PI * rnd(), ptv = Math.sqrt(r.pt2), mT = r.mT;
    const p3 = [mT * Math.cosh(r.y3), ptv * Math.cos(f), ptv * Math.sin(f), mT * Math.sinh(r.y3)], p4 = [mT * Math.cosh(r.y4), -ptv * Math.cos(f), -ptv * Math.sin(f), mT * Math.sinh(r.y4)];
    hard(ev, psym(i), [r.x1 * rs / 2, 0, 0, r.x1 * rs / 2], 0); hard(ev, psym(j), [r.x2 * rs / 2, 0, 0, -r.x2 * rs / 2], 0);
    hard(ev, psym(k), p3, 1); hard(ev, psym(l), p4, 1);
    ev.label = psym(i) + ' ' + psym(j) + ' → ' + psym(k) + ' ' + psym(l);
    if (id === 'jj') ev.free.push(...CG.shower([{ f: k, p: p3 }, { f: l, p: p4 }], false, ptv));
    else if (id === 'tt') {
      const b1 = decayTop(ev, p3, mt, Math.sign(k), 2), b2 = decayTop(ev, p4, mt, Math.sign(l), 2);
      ev.free.push(...CG.shower([b1, b2], false, Math.min(mt, mass(add(b1.p, b2.p)) / 2)));
    } else { decayV(ev, 'H', p3, mH, 2); decayV(ev, 'H', p4, mH, 2); }
    CG.xf(r.x1, F1); CG.xf(r.x2, F2, pbar);
    return { x1: r.x1, x2: r.x2, i, j, scale: id === 'jj' ? ptv : mT, v1: valence(i, F1, false), v2: valence(j, F2, pbar) };
  }
  // initial-state radiation off both incoming partons, as gluons; the hard system takes the recoil
  function isr(Q, ys, sides) {
    const out = [], cut = 2, am = CG.alphaS(cut);
    for (const [sg, C] of sides) {
      let L = 0;
      for (let k = 0; k < 8; k++) {
        L = Math.sqrt(L * L - 4 * PI / (C * am) * Math.log(rnd()));
        const p2 = Q * Q * Math.exp(-L); if (p2 < cut * cut) break;
        const pv = Math.sqrt(p2); if (rnd() * am > CG.alphaS(pv)) continue;
        const y = ys + sg * rnd() * Math.log(Q / pv + 1), f = 2 * PI * rnd();
        out.push({ f: 0, p: [pv * Math.cosh(y), pv * Math.cos(f), pv * Math.sin(f), pv * Math.sinh(y)] });
      }
    }
    return out;
  }
  // soft gluon pairs from multiple parton interactions; X: momentum fractions already taken from each beam
  function mpi(rs, n, X) {
    const out = [], p0 = UE.pt0 * Math.pow(rs / 7000, 0.215), u0 = 1 / (1 + p0 * p0);
    for (let k = 0; k < n; k++) {
      const u = u0 + (1 - u0) * rnd() * 0.995, p2 = p0 * p0 * u / (1 - u), pv = Math.sqrt(p2);
      const Y = Math.log(rs / (2 * pv)); if (Y <= 0.5) continue;
      const y3 = (2 * rnd() - 1) * Y, y4 = (2 * rnd() - 1) * Y;
      const x1 = pv * (Math.exp(y3) + Math.exp(y4)) / rs, x2 = pv * (Math.exp(-y3) + Math.exp(-y4)) / rs;
      if (X[0] + x1 > 0.8 || X[1] + x2 > 0.8) continue;
      X[0] += x1; X[1] += x2;
      const f = 2 * PI * rnd(), c = Math.cos(f) * pv, s = Math.sin(f) * pv;
      out.push({ mpi: true, ps: [{ f: 0, p: [pv * Math.cosh(y3), c, s, pv * Math.sinh(y3)] }, { f: 0, p: [pv * Math.cosh(y4), -c, -s, pv * Math.sinh(y4)] }] });
    }
    return out;
  }
  const poisson = (l) => { let k = 0, p = Math.exp(-l), s = p; const u = rnd(); while (u > s && k < 200) { k++; p *= l / k; s += p; } return k; };
  const lam = (a, b) => Math.log(1 + Math.max(0, 2 * (a[0] * b[0] - a[1] * b[1] - a[2] * b[2] - a[3] * b[3])));
  // colour chains from free partons: triplets paired with anti-triplets across rapidity, gluons inserted where the
  // string length (lambda measure) grows least
  function buildChains(free) {
    const T = [], A = [], G = [];
    for (const o of free) (o.f === 0 ? G : CG.col3(o.f) ? T : A).push(o);
    T.sort((a, b) => rap(b.p) - rap(a.p)); A.sort((a, b) => rap(a.p) - rap(b.p));
    const ch = T.map((t, i) => [t, A[i]]).filter((c) => c[1]);
    G.sort((a, b) => pt(b.p) - pt(a.p));
    for (const g of G) {
      let best = Infinity, bc = null, bi = 0;
      for (const c of ch) for (let i = 0; i + 1 < c.length; i++) {
        const d = lam(c[i].p, g.p) + lam(g.p, c[i + 1].p) - lam(c[i].p, c[i + 1].p);
        if (d < best) { best = d; bc = c; bi = i; }
      }
      if (bc) bc.splice(bi + 1, 0, g); else ch.push([g]);
    }
    return ch.map((ps) => (ps[0].f === 0 ? { ps, loop: true } : { ps, loop: false }));
  }
  // beam remnants: what is left of P0 after the listed momenta, shared by the remnant flavour ends
  function remnants(ev, used, endsA, endsB) {
    let Rm = ev.P0.slice();
    for (const p of used) Rm = sub(Rm, p);
    const Pp = (Rm[0] + Rm[3]) / 2, Pm = (Rm[0] - Rm[3]) / 2;
    if (Rm[0] <= 0 || Pp <= 0 || Pm <= 0 || msq(Rm) < 4) return false;
    const vs = [], fl = [];
    for (const [ends, Ps, sg] of [[endsA, Pp, 1], [endsB, Pm, -1]]) {
      const sh = ends.map((e) => (CG.isDQ(e) ? 2 + rnd() : 0.4 + 0.6 * rnd())), tot = sh.reduce((a, b) => a + b, 0);
      let kx = 0, ky = 0;
      ends.forEach((e, i) => {
        let qx = 0.6 * gauss(), qy = 0.6 * gauss();
        if (i === ends.length - 1) { qx = -kx; qy = -ky; } else { kx += qx; ky += qy; }
        const ez = Ps * sh[i] / tot;
        vs.push([Math.sqrt(ez * ez + qx * qx + qy * qy), qx, qy, sg * ez]); fl.push(e);
      });
    }
    if (!fitTo(vs, vs.map(() => 0), Rm)) return false;
    vs.forEach((p, i) => ev.free.push({ f: fl[i], p }));
    return true;
  }
  // diffraction: one beam (or both) breaks up into a low-mass system X = one quark-diquark string
  function genDiff(ev, B) {
    const rs = ev.rs, pbar = !!B.pbar, Mmin = 1.4, Mmax = Math.sqrt(0.05) * rs;
    if (Mmax <= Mmin * 1.2) return false;
    const mX = () => Mmin * Math.pow(Mmax / Mmin, rnd()), dd = rnd() < 1 / 3;
    const brk = dd ? [true, true] : rnd() < 0.5 ? [true, false] : [false, true];
    const m = brk.map((b, i) => (b ? mX() : SP[i === 1 && pbar ? 'pbar' : 'p'].m));
    if (m[0] + m[1] >= 0.9 * rs) return false;
    const q = CG.pstar(rs, m[0], m[1]), kt = Math.min(0.9 * q, Math.sqrt(-Math.log(rnd()) / 7)), f = 2 * PI * rnd();
    const [pa, pb] = twoBody(ev.P0, rs, m[0], m[1], [kt * Math.cos(f) / q, kt * Math.sin(f) / q, Math.sqrt(1 - (kt / q) ** 2)]);
    const parts = [];
    [pa, pb].forEach((P, i) => {
      const an = i === 1 && pbar, sg = i === 0 ? 1 : -1;
      hard(ev, an ? 'p̄' : 'p', [rs / 2, 0, 0, sg * rs / 2], 0);
      if (!brk[i]) { ev.fin.push({ k: an ? 'pbar' : 'p', p: P }); hard(ev, an ? 'p̄' : 'p', P, 1); parts.push(an ? 'p̄' : 'p'); return; }
      hard(ev, 'X', P, 1); parts.push('X');
      const [qf, df] = rnd() < 2 / 3 ? [2, 21] : [1, 22], M = m[i];
      const a = boost([M / 2, 0, 0, sg * M / 2], P, M), b = sub(P, a);   // quark along its beam, diquark behind
      ev.chains.push({ ps: an ? [{ f: -df, p: a }, { f: -qf, p: b }] : [{ f: qf, p: a }, { f: df, p: b }], loop: false });
    });
    ev.label = B.sym + ' → ' + parts.join(' ') + '  (回折)';
    return true;
  }
  function genHad(ev, B, id) {
    const rs = ev.rs, pbar = !!B.pbar;
    ev.P0 = [rs, 0, 0, 0];
    if (id === 'inel' && rnd() < UE.diff && genDiff(ev, B)) return true;
    if (id === 'inel') ev.label = B.sym + ' → X  (非弾性)';
    let h = null;
    if (id !== 'inel') { h = CG.PAIRS[id] ? gen1(ev, B, id) : gen2(ev, B, id); if (!h) return false; }
    const X = h ? [h.x1, h.x2] : [0, 0];
    // hard-system momenta that take the ISR recoil: everything produced so far
    const vecs = ev.fin.map((o) => o.p).concat(ev.free.map((o) => o.p));
    for (const c of ev.chains) for (const q of c.ps) vecs.push(q.p);
    const extra = [];
    if (h) {
      let Ps = [0, 0, 0, 0]; for (const v of vecs) Ps = add(Ps, v);
      const C1 = h.i === 0 ? 3 : 4 / 3, C2 = h.j === 0 ? 3 : 4 / 3, g = isr(h.scale, rap(Ps), [[1, C1], [-1, C2]]);
      let kx = 0, ky = 0; for (const o of g) { kx -= o.p[1]; ky -= o.p[2]; }
      const M = mass(Ps), y = rap(Ps), mT = Math.sqrt(M * M + kx * kx + ky * ky), Pn = [mT * Math.cosh(y), kx, ky, mT * Math.sinh(y)];
      for (const v of vecs) { unboost(v, Ps, M); boost(v, Pn, M); }
      for (const e of ev.hard) if (e.lvl > 0) { unboost(e.p, Ps, M); boost(e.p, Pn, M); }
      extra.push(...g.map((o) => ({ ps: [o] })));
    }
    const lamb = UE.a * Math.pow(Math.max(0, Math.log(rs / UE.r0)), UE.p) * (h ? UE.hard : 1), nm = poisson(lamb);
    extra.push(...mpi(rs, nm, X));
    if (id === 'inel') ev.label += '  多重散乱 ' + nm;
    const endsA = h ? remnantEnds(h.i, h.v1, false) : (rnd() < 2 / 3 ? [2, 21] : [1, 22]);
    const endsB = h ? remnantEnds(h.j, h.v2, pbar) : (pbar ? (rnd() < 2 / 3 ? [-2, -21] : [-1, -22]) : (rnd() < 2 / 3 ? [2, 21] : [1, 22]));
    for (let tr = 0; tr <= extra.length; tr++) {
      const keep = extra.slice(0, extra.length - tr), used = vecs.slice();
      for (const it of keep) for (const o of it.ps) used.push(o.p);
      const save = ev.free.length;
      if (remnants(ev, used, endsA, endsB)) {
        for (const it of keep) { if (it.mpi) ev.chains.push({ ps: it.ps, loop: true }); else ev.free.push(...it.ps); }
        ev.chains.push(...buildChains(ev.free));
        return true;
      }
      ev.free.length = save;
    }
    return false;
  }

  // ---------------- e- p deep inelastic scattering ----------------
  function genDIS(ev, B, id) {
    const rs = ev.rs, s = rs * rs, key = ev.beam + id + rs;
    if (!MAX[key]) MAX[key] = CG.sigDIS(id, s, 4000).max * 1.5;
    let r = null;
    for (let tr = 0; tr < 200000; tr++) { const q = CG.wDIS(id, s, rnd(), rnd()); if (q && rnd() * MAX[key] < q.w) { r = q; break; } }
    if (!r) return false;
    if (r.w > MAX[key]) MAX[key] = r.w;
    const f = Float64Array.from(r.f), { x, Q2, y } = r;
    let i, o;
    if (id === 'NC') { const w = []; for (let q = 1; q <= 5; q++) { const e2 = CG.ch3(q) ** 2; w.push([e2 * f[q + 5], q], [e2 * f[5 - q], -q]); } i = pick(w); o = i; }
    else { const y2 = (1 - y) ** 2; [i, o] = pick([[f[7], [2, 1]], [f[9], [4, 3]], [y2 * f[4], [-1, -2]], [y2 * f[2], [-3, -4]]]); }
    const pe = [rs / 2, 0, 0, -rs / 2], pq = [x * rs / 2, 0, 0, x * rs / 2], Pp = add(pe, pq), Mh = Math.sqrt(x) * rs, c = 1 - 2 * y, phi = 2 * PI * rnd();
    const d = dirOf(c, phi), lk = id === 'NC' ? 'e-' : 'nu', [pl, po] = twoBody(Pp, Mh, SP[lk].m, 0, [d[0], d[1], -d[2]]);
    ev.P0 = [rs, 0, 0, 0];
    hard(ev, 'e⁻', pe, 0); hard(ev, psym(i), pq, 0); hard(ev, id === 'NC' ? 'γ*' : 'W⁻', sub(pe, pl), 1); hard(ev, SP[lk].sym, pl, 1); hard(ev, psym(o), po, 1);
    ev.fin.push({ k: lk, p: pl });
    ev.label = 'e⁻ ' + psym(i) + ' → ' + SP[lk].sym + ' ' + psym(o) + (id === 'NC' ? '  (γ*)' : '  (W⁻)') + '  Q² = ' + Q2.toFixed(0) + ' GeV²';
    const ends = remnantEnds(i, valence(i, f, false), false), Rm = sub(sub(ev.P0, pl), po);
    const sh = ends.map((e) => (CG.isDQ(e) ? 2 + rnd() : 0.4 + 0.6 * rnd())), tot = sh.reduce((a, b) => a + b, 0);
    const free = [{ f: o, p: po }];
    let acc = [0, 0, 0, 0];
    ends.forEach((e, k) => { const p = k === ends.length - 1 ? sub(Rm, acc) : scale(Rm, sh[k] / tot); acc = add(acc, p); free.push({ f: e, p }); });
    for (const ch of buildChains(free)) {
      if (ch.ps.includes(free[0])) ch.ps = CG.shower(ch.ps, ch.loop, Math.sqrt(Q2));
      ev.chains.push(ch);
    }
    return true;
  }

  // ---------------- whole event ----------------
  function finish(ev) {
    const groups = [], orph = [];
    for (const ch of ev.chains) {
      const out = [];
      CG.hadronizeChain(ch, out, orph);
      let P = [0, 0, 0, 0]; for (const o of out) P = add(P, o.p);
      groups.push({ out, P });
    }
    if (orph.length) {
      let Po = [0, 0, 0, 0]; for (const o of orph) Po = add(Po, o.p);
      const g = groups.filter((x) => x.out.length).sort((a, b) => mass(b.P) - mass(a.P))[0];
      const list = (g ? g.out : []).concat(orph), P = g ? add(g.P, Po) : Po;
      if (list.length > 1) fitTo(list.map((o) => o.p), list.map((o) => SP[o.k].m), P);
      else if (list.length === 1) list[0].p = P;
      if (g) g.out.push(...orph); else groups.push({ out: orph });
    }
    const all = ev.fin.slice();
    for (const g of groups) all.push(...g.out);
    ev.fin = CG.decayAll(all);
    if (ev.beam === 'ep') {                              // HERA-like lab frame: proton along +z
      const r = Math.sqrt(CG.BEAMS.ep.ratio), Ep = ev.rs * r / 2, Ee = ev.rs / (2 * r), L = [Ep + Ee, 0, 0, Ep - Ee];
      for (const o of ev.fin) boost(o.p, L, ev.rs);
      for (const e of ev.hard) boost(e.p, L, ev.rs);
      ev.P0 = L;
    }
    delete ev.free;
    return ev;
  }
  function generate(beam, id, rs) {
    const B = CG.BEAMS[beam];
    for (let tr = 0; tr < 30; tr++) {
      const ev = { beam, id, rs, label: '', decs: [], hard: [], fin: [], chains: [], free: [], P0: null };
      const ok = B.had ? genHad(ev, B, id) : B.dis ? genDIS(ev, B, id) : genLL(ev, B, id);
      if (ok) return finish(ev);
    }
    return null;
  }

  // ---------------- analysis ----------------
  function jets(fin, had) {                              // cone jets: (eta, phi) R = 0.4 for hadron beams, 0.6 rad for lepton beams
    const ps = fin.filter((o) => o.k !== 'nu').map((o) => o.p), used = new Uint8Array(ps.length), out = [];
    const key = had ? (p) => pt(p) : (p) => p[0];
    const idx = ps.map((_, i) => i).sort((a, b) => key(ps[b]) - key(ps[a]));
    for (const s of idx) {
      if (used[s] || key(ps[s]) < 2) continue;
      let J = [0, 0, 0, 0];
      const a = ps[s], ea = CG.eta(a), fa = Math.atan2(a[2], a[1]), na = CG.pabs(a);
      for (let i = 0; i < ps.length; i++) {
        if (used[i]) continue;
        const b = ps[i];
        let near;
        if (had) { let df = Math.abs(Math.atan2(b[2], b[1]) - fa); if (df > PI) df = 2 * PI - df; near = (CG.eta(b) - ea) ** 2 + df * df < 0.16; }
        else near = (a[1] * b[1] + a[2] * b[2] + a[3] * b[3]) / (na * CG.pabs(b) + 1e-30) > Math.cos(0.6);
        if (near) { used[i] = 1; J = add(J, b); }
      }
      if (key(J) > (had ? 20 : 3)) out.push(J);
    }
    return out.sort((a, b) => key(b) - key(a));
  }
  function analyze(ev) {
    const B = CG.BEAMS[ev.beam], had = !B.lep;
    let nch = 0, nc0 = 0, E = [0, 0, 0, 0];
    const lep = [], cpt = [];
    for (const o of ev.fin) {
      E = add(E, o.p);
      const q = SP[o.k].q;
      if (q) { nch++; cpt.push(pt(o.p)); if (Math.abs(CG.eta(o.p)) < 0.5) nc0++; }
      if (o.k === 'e-' || o.k === 'e+' || o.k === 'mu-' || o.k === 'mu+') lep.push(o);
    }
    lep.sort((a, b) => b.p[0] - a.p[0]);
    let mll = null;
    for (let i = 0; i < lep.length && mll === null; i++) for (let j = i + 1; j < lep.length; j++) {
      if (SP[lep[i].k].grp === SP[lep[j].k].grp && SP[lep[i].k].q !== SP[lep[j].k].q && pt(lep[i].p) > 5 && pt(lep[j].p) > 5) { mll = mass(add(lep[i].p, lep[j].p)); break; }
    }
    const J = jets(ev.fin, had);
    const res = sub(E, ev.P0);
    return { nch, nc0, cpt, mll, mjj: J.length > 1 ? mass(add(J[0], J[1])) : null, jets: J, res: Math.max(...res.map(Math.abs)) };
  }

  Object.assign(CG, { generate, analyze, jets, UE, buildChains, psym, MAX });
})(typeof window !== 'undefined' ? window : globalThis);
