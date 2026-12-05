// Physics in an empty 2D space: relativistic kinematics, decays, a simplified string hadronization,
// a toy electric force between charges, and 2->2 reactions when two particles meet.
// Units: GeV for energy/momentum/mass, metres for positions, "sim seconds" for time.
// Force sliders scale the coupling alpha of each force: a rate with V vertices of that force goes as factor^V.
(function (SM) {
  'use strict';
  const DEF = SM.DEF, rnd = Math.random, TWO_PI = Math.PI * 2, DIM = 2;
  const sym = (id) => DEF[id].sym;

  const C_W = 2.0;                       // m per sim second at beta = 1
  // shown lifetime: real tau compressed as T = MIN + K (gamma tau / REF)^POW (keeps the order of lifetimes, squeezes 30 decades)
  const LIFE = { min: 0.03, k: 2.5, ref: 1e-8, pow: 0.35, max: 40 };
  const T_HAD = 0.06;                    // quark flight before its string breaks (strong force x1)
  const K_E = 0.003, SOFT = 0.2;         // electric force k q1 q2 / r^2 (GeV m/s) at x1, softened inside SOFT metres
  const R_INT = 0.1, MAXP = 1500, TRAIL = 600, FAR = 300, SOFT2 = SOFT * SOFT, FADE = 3;
  const MINHAD = { u: 0.1396, d: 0.1396, s: 0.4937, c: 1.8648, b: 5.2793, t: 172.5, g: 0.1396 };
  SM.FADE = FADE; SM.C_W = C_W; SM.K_E = K_E; SM.SOFT = SOFT;

  // ---------- cross sections (pb), used as relative weights between channels ----------
  const ALPHA = 1 / 128, SW2 = 0.2312, MZ = 91.1876, GZ = 2.4952, MW = 80.377, MH = 125.1, MT = 172.5, GF = 1.1664e-5, PB = 0.3894e9;
  const KAP = 1 / (4 * SW2 * (1 - SW2));
  const sigPt = (s) => 4 * Math.PI * ALPHA * ALPHA / (3 * s) * PB;
  function sigFF(s, Q, T3, Nc, thr) {          // l+l- -> f fbar via gamma*/Z, Born level
    if (s <= 4 * thr * thr) return 0;
    const b = Math.sqrt(1 - 4 * thr * thr / s), mf = b * (3 - b * b) / 2;
    const den = (s - MZ * MZ) ** 2 + (MZ * GZ) ** 2, re = KAP * s * (s - MZ * MZ) / den, c2 = KAP * KAP * s * s / den;
    const ve = -0.5 + 2 * SW2, ae = -0.5, vf = T3 - 2 * Q * SW2, af = T3;
    return sigPt(s) * Nc * mf * (Q * Q - 2 * Q * ve * vf * re + (ve * ve + ae * ae) * (vf * vf + af * af) * c2);
  }
  function sigWW(s) {
    const b2 = 1 - 4 * MW * MW / s; if (b2 <= 0) return 0;
    return Math.PI * ALPHA * ALPHA / (2 * SW2 * SW2 * s) * PB * (Math.log(s / (MW * MW)) - 5 / 6) * Math.tanh(3 * Math.sqrt(b2));
  }
  function sigZZ(s) {
    const b2 = 1 - 4 * MZ * MZ / s; if (b2 <= 0) return 0;
    return 1.1 * Math.tanh(3 * Math.sqrt(b2)) * (40000 / s) * Math.log(s / (MZ * MZ)) / 1.571;
  }
  function sigZH(s) {
    if (Math.sqrt(s) <= MZ + MH) return 0;
    const lam = (1 - (MH + MZ) ** 2 / s) * (1 - (MH - MZ) ** 2 / s), ve = -1 + 4 * SW2;
    return GF * GF * MZ ** 4 / (96 * Math.PI * s) * (ve * ve + 1) * Math.sqrt(lam) * (lam + 12 * MZ * MZ / s) / (1 - MZ * MZ / s) ** 2 * PB;
  }

  // ---------- 4-vectors [px, py, pz, E] ----------
  const mass = (p) => Math.sqrt(Math.max(0, p[3] * p[3] - p[0] * p[0] - p[1] * p[1] - p[2] * p[2]));
  function boost(v, bx, by, bz) {
    let b2 = bx * bx + by * by + bz * bz;
    if (b2 <= 0) return v;
    if (b2 > 1 - 1e-12) { const f = Math.sqrt((1 - 1e-12) / b2); bx *= f; by *= f; bz *= f; b2 = 1 - 1e-12; }
    const g = 1 / Math.sqrt(1 - b2), bp = bx * v[0] + by * v[1] + bz * v[2], k = (g - 1) * bp / b2 + g * v[3];
    v[0] += k * bx; v[1] += k * by; v[2] += k * bz; v[3] = g * (v[3] + bp);
    return v;
  }
  const gauss = () => Math.sqrt(-2 * Math.log(1 - rnd())) * Math.cos(TWO_PI * rnd());
  function randDir() { const ph = TWO_PI * rnd(); return [Math.cos(ph), Math.sin(ph), 0]; }
  const perp = (n) => [-n[1], n[0], 0];
  const pstar = (M, a, b) => Math.sqrt(Math.max(0, (M * M - (a + b) ** 2) * (M * M - (a - b) ** 2))) / (2 * M);

  // momenta (rest frame) scaled so that the energies add up to M
  function scaleTo(ps, ms, M) {
    const f = (s) => { let e = 0; for (let i = 0; i < ps.length; i++) e += Math.sqrt(ms[i] * ms[i] + s * s * (ps[i][0] ** 2 + ps[i][1] ** 2 + ps[i][2] ** 2)); return e - M; };
    let lo = 0, hi = 1;
    for (let i = 0; i < 80 && f(hi) < 0; i++) hi *= 2;
    for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (f(mid) < 0) lo = mid; else hi = mid; }
    return ps.map((p, i) => { const q = [p[0] * lo, p[1] * lo, p[2] * lo]; return [q[0], q[1], q[2], Math.sqrt(ms[i] * ms[i] + q[0] * q[0] + q[1] * q[1] + q[2] * q[2])]; });
  }
  function toLab(vs, P) { const b = [P[0] / P[3], P[1] / P[3], P[2] / P[3]]; for (const v of vs) boost(v, b[0], b[1], b[2]); return vs; }

  // n-body decay of P into masses ms (2-body exact, n-body by zero-sum random momenta rescaled to M)
  function nBody(P, ms) {
    const M = mass(P);
    if (ms.length === 1) return [P.slice()];
    if (ms.length === 2) {
      const q = pstar(M, ms[0], ms[1]), d = randDir();
      return toLab([[q * d[0], q * d[1], 0, Math.hypot(q, ms[0])], [-q * d[0], -q * d[1], 0, Math.hypot(q, ms[1])]], P);
    }
    const ps = ms.map(() => { const d = randDir(), a = -Math.log(1 - rnd()) + 0.2; return [d[0] * a, d[1] * a, 0]; });
    const m = [0, 0];
    for (const p of ps) { m[0] += p[0] / ps.length; m[1] += p[1] / ps.length; }
    for (const p of ps) { p[0] -= m[0]; p[1] -= m[1]; }
    return toLab(scaleTo(ps, ms, M), P);
  }
  // 2 -> 2 with a chosen polar angle around the incoming axis (CM frame)
  function twoBody(P, m1, m2, axis, c) {
    const M = mass(P), q = pstar(M, m1, m2), s = Math.sqrt(Math.max(0, 1 - c * c)) * (rnd() < 0.5 ? 1 : -1), e = perp(axis);
    const d = [c * axis[0] + s * e[0], c * axis[1] + s * e[1]];
    return toLab([[q * d[0], q * d[1], 0, Math.hypot(q, m1)], [-q * d[0], -q * d[1], 0, Math.hypot(q, m2)]], P);
  }
  function sampleCos(t) {
    for (;;) {
      if (t === 't') { const c = -0.7 + 1.4 * rnd(); if (rnd() < (0.4 / (1.1 - c)) ** 2) return c; }
      else { const c = 2 * rnd() - 1; if (rnd() * 2 < 1 + c * c) return c; }
    }
  }

  // ---------- state ----------
  const S = SM.S = { P: null, bounds: null, t: 0, parts: [], space: null, events: [], rxSeq: 0, uid: 0, nRx: 0, nuE: 0, onReaction: null };
  SM.reset = function () {
    S.t = 0; S.parts = []; S.nRx = 0; S.nuE = 0; tested.clear(); pruneT = 0;
    S.space = { parts: [], rx: [] }; S.events = [S.space];
  };

  // couplings: tree mode drops decays whose lowest-order diagram has a loop; each mode's rate scales with the force sliders
  const allowed = (m) => !(S.P.tree && m.loop);
  const scale = (vx) => (vx.e ? S.P.em ** vx.e : 1) * (vx.w ? S.P.weak ** vx.w : 1) * (vx.s ? S.P.strong ** vx.s : 1);
  const modeRate = (m) => (allowed(m) ? m.br * scale(m.vx) : 0);
  function rateOf(d) { let r = 0; if (d.decays) for (const m of d.decays) r += modeRate(m); return r; }
  // lifetime with the current settings (Infinity when no decay mode is open)
  SM.tauNow = (d) => { const r = rateOf(d); return r > 0 && isFinite(d.tau) ? d.tau / r : Infinity; };
  SM.modeRate = modeRate;

  function lifeShown(o) {
    const tau = SM.tauNow(o.d);
    if (!isFinite(tau)) return Infinity;
    const g = o.m > 1e-9 ? o.p[3] / o.m : 1;
    return Math.min(LIFE.max, LIFE.min + LIFE.k * Math.pow(g * tau / LIFE.ref, LIFE.pow));
  }
  SM.lifeShownRest = (id) => { const tau = SM.tauNow(DEF[id]); return isFinite(tau) ? Math.min(LIFE.max, LIFE.min + LIFE.k * Math.pow(tau / LIFE.ref, LIFE.pow)) : Infinity; };
  const rateFor = (o) => { const T = lifeShown(o); return isFinite(T) ? 1 / T : 0; };
  // decay and hadronization run on clocks, so a slider change acts on particles already flying
  SM.retime = function () { for (const o of S.parts) if (o.alive) o.rate = rateFor(o); };
  const isParton = (p) => p.hNeed > 0 && p.rate === 0;
  const inGroup = (p) => p.grp && p.grp.filter((x) => x.alive).length > 1;

  // root: the placed particle or collision a particle descends from; particles of one root never collide with each other
  function make(id, p4, x, y, from, root) {
    const d = DEF[id], colored = SM.isColored(id);
    const o = { uid: ++S.uid, id, d, x, y, p: p4, m: mass(p4), age: 0, from, root, tr: [x, y], alive: true, end: '', endAt: 0,
      rate: 0, dc: 0, need: -Math.log(1 - rnd()), hc: 0, hNeed: colored ? T_HAD * (0.7 + 0.6 * rnd()) : 0,
      col: colored ? (rnd() * 3) | 0 : 0, cool: 0.12, grp: null, decayRx: null };
    o.rate = rateFor(o);
    S.space.parts.push(o); S.parts.push(o);
    return o;
  }
  function kill(o, why) { o.alive = false; o.end = why; o.endAt = S.t; }

  // place a particle by hand: at rest (massless ones get 1 GeV in a random direction) or with momentum (px, py)
  SM.place = function (id, x, y, px, py) {
    const d = DEF[id];
    let qx = px || 0, qy = py || 0;
    if (d.m === 0 && Math.hypot(qx, qy) < 1e-9) { const a = TWO_PI * rnd(); qx = Math.cos(a); qy = Math.sin(a); }
    const o = make(id, [qx, qy, 0, Math.hypot(Math.hypot(qx, qy), d.m)], x, y, null, 0);
    o.root = o.uid;
    o.placed = true;
    o.cool = 0;
    return o;
  };

  function fillNote(key, ins, outs, dia) {
    const t = SM.NOTES[key] || '';
    return t.replace(/\{(\w)\}/g, (m, k) => {
      if (k === 'X' || k === 'a') return ins[0] ? sym(ins[0]) : '';
      if (k === 'b') return ins.length > 1 ? sym(ins[ins.length - 1]) : '';
      if (k === 'v') return dia && dia.v ? sym(dia.v) : '';
      const i = +k;
      return outs[i] ? sym(outs[i]) : m;
    });
  }
  const titleOf = (ins, outs) => ins.map(sym).join(' ') + ' → ' + outs.map(sym).join(' ');
  SM.describeMode = (id, m) => ({ title: titleOf([id], m.out), dia: m.dia, text: fillNote(m.note, [id], m.out, m.dia), force: m.force, imp: 3 });

  function react(o) {
    const r = Object.assign({ id: ++S.rxSeq, t: S.t }, o);
    r.title = o.title || titleOf(o.ins, o.outs);
    r.key = o.key || r.title;
    r.text = fillNote(o.note, o.noteIns || o.ins, o.outs, o.dia);
    S.space.rx.push(r); S.nRx++;
    if (S.onReaction) S.onReaction(r);
    return r;
  }

  // ---------- decays ----------
  function thr(id) {
    const d = DEF[id];
    if (d.virtual) return 5;
    if (SM.isColored(id) && !d.decays) return MINHAD[SM.flavor(id)] || 0.14;
    return d.m;
  }
  function pick(list) {
    let tot = 0; for (const m of list) tot += m.w;
    let u = rnd() * tot;
    for (const m of list) { u -= m.w; if (u <= 0) return m; }
    return list[list.length - 1];
  }
  function impOf(d) {
    if (d.kind === 'boson' || d.kind === 'higgs' || d.kind === 'quark') return 3;
    if (d.id === 'tau-' || d.id === 'tau+' || /^[BD]/.test(d.id)) return 3;
    if (d.id === 'pi0' || d.id === 'eta') return 1;
    return 2;
  }
  function decay(o) {
    const M = o.m;
    const modes = o.d.decays.filter((m) => modeRate(m) > 0 && m.out.reduce((s, id) => s + thr(id), 0) < M - 1e-3).map((m) => ({ m, w: modeRate(m) }));
    if (!modes.length) { o.rate = 0; return; }
    const md = pick(modes).m;
    const ms = md.out.map((id) => DEF[id].m);
    md.out.forEach((id, i) => {                    // virtual W*, Z*: mass below the pole, up to what is left
      if (!DEF[id].virtual) return;
      let rest = 0; md.out.forEach((jd, j) => { if (j !== i) rest += ms[j]; });
      const hi = M - rest - 0.5, lo = Math.min(5, hi * 0.5);
      ms[i] = lo + (hi - lo) * Math.sqrt(rnd());
    });
    const ps = nBody(o.p, ms);
    const r = react({ x: o.x, y: o.y, ins: [o.id], outs: md.out, dia: md.dia, note: md.note, force: md.force, imp: impOf(o.d) });
    kill(o, 'decay'); o.decayRx = r;
    spawnAll(md.out, ps, o.x, o.y, r, null, o.root);
  }
  function spawnAll(ids, ps, x, y, r, pos, root) {
    const made = ids.map((id, i) => make(id, ps[i], pos ? pos[i][0] : x, pos ? pos[i][1] : y, r, root));
    const partons = made.filter(isParton);
    if (partons.length) for (const p of partons) p.grp = partons;
    return made;
  }

  // ---------- hadronization (string model, simplified) ----------
  function popFlavor(light) { const u = rnd(); return light ? (u < 0.5 ? 'u' : 'd') : (u < 0.4 ? 'u' : u < 0.8 ? 'd' : 's'); }
  function chainIds(fA, fB, N, light) {
    if (N === 1) return [SM.meson(fA, fB)];
    const pops = []; for (let i = 0; i < N - 1; i++) pops.push(popFlavor(light));
    const ids = [SM.meson(fA, pops[0])];
    for (let i = 1; i < N - 1; i++) ids.push(SM.meson(pops[i - 1], pops[i]));
    ids.push(SM.meson(pops[N - 2], fB));
    return ids;
  }
  // P: system 4-momentum, fA quark flavour at end A, fB antiquark flavour at end B, pA: momentum of end A (lab)
  function fragment(P, fA, fB, pA, posA, posB) {
    let M = mass(P);
    let N = Math.round(0.8 + 1.7 * Math.log(Math.max(M, 0.3) / 0.3) + 0.7 * gauss());
    N = Math.max(2, Math.min(28, N));
    let ids, sum = Infinity;
    for (let tries = 0; tries < 30; tries++) {
      ids = chainIds(fA, fB, N, tries > 4);
      sum = ids.reduce((s, id) => s + DEF[id].m, 0);
      if (sum < M - 0.02) break;
      if (N > 2) N--;
    }
    if (sum >= M - 0.02) {                       // not enough mass: lift the system mass (small energy violation)
      const p2 = P[0] * P[0] + P[1] * P[1] + P[2] * P[2];
      P = [P[0], P[1], P[2], Math.sqrt(p2 + (sum + 0.05) ** 2)]; M = sum + 0.05;
    }
    N = ids.length;
    const ms = ids.map((id) => DEF[id].m);
    const b = [-P[0] / P[3], -P[1] / P[3], -P[2] / P[3]];
    let n = pA ? boost(pA.slice(), b[0], b[1], b[2]) : [P[0], P[1], 0, 0];
    const ln = Math.hypot(n[0], n[1]);
    n = ln > 1e-9 ? [n[0] / ln, n[1] / ln, 0] : randDir();
    const e1 = perp(n), Y = Math.max(0.3, Math.log(M / 0.5));
    const ps = ms.map((m, k) => {
      const y = Y * (1 - 2 * (k + 0.5) / N) + 0.3 * gauss(), pT = 0.28 * gauss(), pl = Math.hypot(m, pT) * Math.sinh(y);
      return [pl * n[0] + pT * e1[0], pl * n[1] + pT * e1[1], 0];
    });
    const mean = [0, 0];
    for (const p of ps) { mean[0] += p[0] / N; mean[1] += p[1] / N; }
    for (const p of ps) { p[0] -= mean[0]; p[1] -= mean[1]; }
    const vs = toLab(scaleTo(ps, ms, M), P);
    return ids.map((id, k) => ({ id, p: vs[k], pos: k < N / 2 ? posA : posB }));
  }
  function lonePartner(o) {
    const want = o.d.kind === 'gluon' ? 'g' : (o.d.isAnti ? 'q' : 'a');
    for (const p of S.parts) {
      if (p === o || !p.alive || !isParton(p) || inGroup(p)) continue;
      if (Math.hypot(p.x - o.x, p.y - o.y) > 3) continue;
      const k = p.d.kind === 'gluon' ? 'g' : (p.d.isAnti ? 'a' : 'q');
      if (k === want) return p;
    }
    return null;
  }
  // three lone quarks (or antiquarks) within 3 m make a baryon; flavours sorted d < s < u
  const BARYON = { duu: 'p', ddu: 'n', uuu: 'Delta++', ddd: 'Delta-', dsu: 'Lambda', suu: 'Sigma+', dds: 'Sigma-' };
  function baryonTrio(o) {
    if (o.d.kind !== 'quark') return null;
    const trio = [o];
    for (const p of S.parts) {
      if (p === o || !p.alive || !isParton(p) || inGroup(p) || p.d.kind !== 'quark' || !!p.d.isAnti !== !!o.d.isAnti) continue;
      if (Math.hypot(p.x - o.x, p.y - o.y) > 3) continue;
      trio.push(p);
      if (trio.length === 3) break;
    }
    if (trio.length < 3) return null;
    const id = BARYON[trio.map((p) => SM.flavor(p.id)).sort().join('')];
    return id ? { trio, id: o.d.isAnti ? SM.conj(id) : id } : null;
  }
  // the colour string between the quarks supplies the energy when their own mass is below the baryon's;
  // a small surplus leaves as a photon, a larger one as pions
  function formBaryon({ trio, id }) {
    let P = [0, 1, 2, 3].map((i) => trio.reduce((s, q) => s + q.p[i], 0));
    const M = mass(P), mB = DEF[id].m;
    let outs = [id];
    if (M <= mB) P = [P[0], P[1], P[2], Math.sqrt(P[0] * P[0] + P[1] * P[1] + P[2] * P[2] + mB * mB)];
    else if (M < mB + 0.14) outs.push('gamma');
    else {
      let n = Math.round(1.7 * Math.log((M - mB) / 0.3 + 1) + 0.5 * gauss());
      n = Math.max(1, Math.min(n, Math.floor((M - mB - 0.005) / 0.14)));
      while (outs.length - 1 < n) outs.push(...(n - outs.length + 1 >= 2 && rnd() < 0.67 ? ['pi+', 'pi-'] : ['pi0']));
    }
    const ps = outs.length === 1 ? [P] : nBody(P, outs.map((o) => DEF[o].m));
    const ins = trio.map((q) => q.id).sort((a, b) => 'udscb'.indexOf(a[0]) - 'udscb'.indexOf(b[0]));
    const x = trio.reduce((s, q) => s + q.x, 0) / 3, y = trio.reduce((s, q) => s + q.y, 0) / 3;
    const r = react({ x, y, ins, outs, dia: { t: 'had', list: ins, out: outs }, note: 'baryon', force: 'strong', imp: 3 });
    for (const q of trio) { kill(q, 'hadron'); q.decayRx = r; }
    spawnAll(outs, ps, x, y, r, null, trio[0].root);
  }
  function hadronize(o) {
    let grp = (o.grp || [o]).filter((p) => p.alive);
    if (grp.length === 1) {
      const q = lonePartner(o);
      if (q) grp = [o, q];
      else { const b = baryonTrio(o); if (b) { formBaryon(b); return; } }
    }
    const qs = grp.filter((p) => p.d.kind === 'quark' && !p.d.isAnti), gs = grp.filter((p) => p.d.kind === 'gluon'),
      as = grp.filter((p) => p.d.kind === 'quark' && p.d.isAnti);
    const chain = [...qs, ...gs, ...as];
    // pieces: quark ends keep their flavour; inner gluons are split in two halves joined by a popped flavour
    const pieces = [];
    chain.forEach((p, i) => {
      if (p.d.kind === 'gluon' && i > 0 && i < chain.length - 1) {
        const h = p.p.map((v) => v / 2);
        pieces.push({ p: h, pos: [p.x, p.y] }, { p: h.slice(), pos: [p.x, p.y] });
      } else pieces.push({ p: p.p, pos: [p.x, p.y], f: p.d.kind === 'gluon' ? null : SM.flavor(p.id), anti: !!p.d.isAnti });
    });
    const out = [];
    const sys = (A, B) => {
      let fA, fB, P;
      if (B) {
        P = [0, 1, 2, 3].map((i) => A.p[i] + B.p[i]);
        fA = A.f && !A.anti ? A.f : (A.kink || popFlavor());
        fB = B.f && B.anti ? B.f : (B.kink || fA);
      } else {                                     // a single colour charge: its jet takes a popped partner
        P = A.p.slice();
        if (A.f && A.anti) { fB = A.f; fA = popFlavor(); } else { fA = A.f || popFlavor(); fB = A.f ? popFlavor() : fA; }
      }
      out.push(...fragment(P, fA, fB, A.p, A.pos, B ? B.pos : A.pos));
    };
    if (pieces.length === 1) sys(pieces[0], null);
    else {
      for (let i = 0; i + 1 < pieces.length; i += 2) {
        if (i + 2 < pieces.length) { const k = popFlavor(); pieces[i + 1].kink = k; pieces[i + 2].kink = k; }
        sys(pieces[i], pieces[i + 1]);
      }
    }
    const ins = chain.map((p) => p.id), outs = out.map((h) => h.id);
    const x = chain.reduce((s, p) => s + p.x, 0) / chain.length, y = chain.reduce((s, p) => s + p.y, 0) / chain.length;
    const r = react({ x, y, ins, outs, key: ins.map(sym).join(' ') + ' → ハドロン',
      title: ins.map(sym).join(' ') + ' → ハドロン ' + outs.length + ' 個', noteIns: chain.length > 1 ? [ins[0], ins[ins.length - 1]] : ins,
      dia: { t: 'had', a: ins[0], b: chain.length > 1 ? ins[ins.length - 1] : null, mid: chain.length > 2, out: outs },
      note: chain.length > 1 ? 'hadronize' : 'had_alone', force: 'strong', imp: 2 });
    for (const p of chain) { kill(p, 'hadron'); p.decayRx = r; }
    spawnAll(outs, out.map((h) => h.p), x, y, r, out.map((h) => h.pos), chain[0].root);
  }

  // ---------- motion, electric force, edges ----------
  // leapfrog: half kick, drift, half kick; the force is kept on each particle until the next step, so energy is conserved.
  // Particles of one root feel no force from each other: their mutual Coulomb energy is part of the decay (fm scale),
  // and with the toy strength it would bind products born at the same point.
  let FX = new Float64Array(0), FY = FX, QX = FX, QY = FX, QQ = FX, QR = FX;
  function forces() {
    const k = K_E * S.P.em;
    const cs = S.parts.filter((o) => o.alive && o.d.q !== 0), n = cs.length;
    for (const o of cs) { o.fx = 0; o.fy = 0; }
    if (k <= 0 || n < 2 || n > 800) return;
    if (FX.length < n) { const m = 2 * n; FX = new Float64Array(m); FY = new Float64Array(m); QX = new Float64Array(m); QY = new Float64Array(m); QQ = new Float64Array(m); QR = new Float64Array(m); }
    for (let i = 0; i < n; i++) { const o = cs[i]; QX[i] = o.x; QY[i] = o.y; QQ[i] = k * o.d.q; QR[i] = o.root; FX[i] = 0; FY[i] = 0; }
    for (let i = 0; i < n; i++) {
      const xa = QX[i], ya = QY[i], qa = QQ[i] / k, ra = QR[i];
      let fxa = 0, fya = 0;
      for (let j = i + 1; j < n; j++) {
        const dx = QX[j] - xa, dy = QY[j] - ya, r2 = dx * dx + dy * dy + SOFT2;
        const f = (QR[j] === ra ? 0 : qa * QQ[j]) / (r2 * Math.sqrt(r2));
        FX[j] += f * dx; FY[j] += f * dy; fxa -= f * dx; fya -= f * dy;
      }
      FX[i] += fxa; FY[i] += fya;
    }
    for (let i = 0; i < n; i++) { cs[i].fx = FX[i]; cs[i].fy = FY[i]; }
  }
  function kick(dt) {
    for (const o of S.parts) {
      if (!o.alive || (!o.fx && !o.fy)) continue;
      o.p[0] += o.fx * dt; o.p[1] += o.fy * dt;
      o.p[3] = Math.sqrt(o.m * o.m + o.p[0] * o.p[0] + o.p[1] * o.p[1] + o.p[2] * o.p[2]);
    }
  }
  function move(o, dt) {
    const p = o.p, E = p[3];
    if (E <= 0) return;
    o.x += p[0] / E * C_W * dt; o.y += p[1] / E * C_W * dt;
    const b = S.bounds;
    if (S.P.bounce && b && o.d.kind !== 'nu') {
      if (o.x > b.x1) { o.x = b.x1; p[0] = -Math.abs(p[0]); o.tr.push(o.x, o.y); o.run = null; }
      if (o.x < b.x0) { o.x = b.x0; p[0] = Math.abs(p[0]); o.tr.push(o.x, o.y); o.run = null; }
      if (o.y > b.y1) { o.y = b.y1; p[1] = -Math.abs(p[1]); o.tr.push(o.x, o.y); o.run = null; }
      if (o.y < b.y0) { o.y = b.y0; p[1] = Math.abs(p[1]); o.tr.push(o.x, o.y); o.run = null; }
    } else if (S.cull ? o.x > S.cull.x1 || o.x < S.cull.x0 || o.y > S.cull.y1 || o.y < S.cull.y0 : Math.abs(o.x) > FAR || Math.abs(o.y) > FAR) {
      if (o.d.kind === 'nu') S.nuE += p[3];
      o.tr.push(o.x, o.y); kill(o, 'exit');
      return;
    }
    // track points: a straight stretch keeps only its two ends (o.run = its direction), so long tracks stay whole
    const tr = o.tr, n = tr.length, lx = tr[n - 2], ly = tr[n - 1];
    if ((o.x - lx) ** 2 + (o.y - ly) ** 2 > 0.012 * 0.012) {
      if (o.run && Math.abs((o.x - tr[n - 4]) * o.run[1] - (o.y - tr[n - 3]) * o.run[0]) < 0.004) { tr[n - 2] = o.x; tr[n - 1] = o.y; return; }
      const l = Math.hypot(o.x - lx, o.y - ly);
      o.run = [(o.x - lx) / l, (o.y - ly) / l];
      tr.push(o.x, o.y);
      if (tr.length > TRAIL) tr.splice(0, 2);
    }
  }

  // ---------- 2 -> 2 reactions ----------
  const FERM = [['e-', -1, -0.5, 1], ['mu-', -1, -0.5, 1], ['tau-', -1, -0.5, 1], ['nu_e', 0, 0.5, 1], ['nu_mu', 0, 0.5, 1], ['nu_tau', 0, 0.5, 1],
    ['u', 2 / 3, 0.5, 3], ['d', -1 / 3, -0.5, 3], ['s', -1 / 3, -0.5, 3], ['c', 2 / 3, 0.5, 3], ['b', -1 / 3, -0.5, 3]];
  const NU_OF = { 'e-': 'nu_e', 'mu-': 'nu_mu', 'tau-': 'nu_tau' };
  // channels of l- l+ at s (GeV^2); w in pb
  function llChannels(lm, s) {
    const lp = SM.conj(lm), ins = [lm, lp], rs = Math.sqrt(s), sp = sigPt(s), out = [];
    const add = (o) => { if (o.w > 0) out.push(Object.assign({ ins, imp: 3 }, o)); };
    const pole = Math.abs(rs - MZ) < 3 * GZ;
    let zsum = 0;
    for (const [f, Q, T3, Nc] of FERM) {
      const d = DEF[f], isQ = d.kind === 'quark', isNu = d.kind === 'nu';
      const w = sigFF(s, Q, T3, Nc, isQ ? MINHAD[f] : d.m);
      if (w <= 0) continue;
      if (pole) { zsum += w; continue; }
      const fb = SM.conj(f);
      if (isQ) {
        add({ w: w * 0.85, outs: [f, fb], dia: { t: 's', a: lm, b: lp, v: 'gamma', vlab: 'γ*/Z', c: f, d: fb }, note: 'll_qq', force: 'em', ang: 's' });
        add({ w: w * 0.15, outs: [f, fb, 'g'], dia: { t: 'sg', a: lm, b: lp, v: 'gamma', vlab: 'γ*/Z', c: f, d: fb }, note: 'll_qqg', force: 'strong' });
      } else if (isNu) {
        add({ w, outs: [f, fb], dia: { t: 's', a: lm, b: lp, v: 'Z', vlab: 'Z*', c: f, d: fb }, note: 'll_nn', force: 'weak', ang: 's' });
      } else {
        add({ w, outs: [f, fb], dia: { t: 's', a: lm, b: lp, v: 'gamma', vlab: 'γ*/Z', c: f, d: fb }, note: 'll_ff', force: 'em', ang: 's' });
      }
    }
    if (pole) add({ w: zsum, outs: ['Z'], dia: { t: 'res', a: lm, b: lp, c: 'Z' }, note: 'll_Z', force: 'weak', res: true });
    add({ w: sp, outs: [lm, lp], dia: { t: 't', a: lm, b: lp, c: lm, d: lp, v: 'gamma' }, note: 'll_bhabha', force: 'em', ang: 't', el: true });
    add({ w: 3 * sp, outs: ['gamma', 'gamma'], dia: { t: 't', a: lm, b: lp, c: 'gamma', d: 'gamma', v: lm }, note: 'll_aa', force: 'em', ang: 't' });
    add({ w: sigWW(s), outs: ['W-', 'W+'], dia: { t: 't', a: lm, b: lp, c: 'W-', d: 'W+', v: NU_OF[lm] }, note: 'll_ww', force: 'weak', ang: 't' });
    add({ w: sigZZ(s), outs: ['Z', 'Z'], dia: { t: 't', a: lm, b: lp, c: 'Z', d: 'Z', v: lm }, note: 'll_zz', force: 'weak', ang: 't' });
    add({ w: sigZH(s), outs: ['Z', 'H'], dia: { t: 's', a: lm, b: lp, v: 'Z*', c: 'Z', d: 'H' }, note: 'll_zh', force: 'weak', ang: 's' });
    add({ w: sigFF(s, 2 / 3, 0.5, 3, MT), outs: ['t', 't~'], dia: { t: 's', a: lm, b: lp, v: 'gamma', vlab: 'γ*/Z', c: 't', d: 't~' }, note: 'll_tt', force: 'em', ang: 's' });
    return out;
  }
  function aaChannels(s) {
    const out = [];
    for (const [f, Q, , Nc] of FERM) {
      const d = DEF[f]; if (d.kind === 'nu') continue;
      const th = d.kind === 'quark' ? MINHAD[f] : d.m;
      if (s <= 4 * th * th) continue;
      const b = Math.sqrt(1 - 4 * th * th / s), fb = SM.conj(f);
      out.push({ w: Nc * Q ** 4 * b, ins: ['gamma', 'gamma'], outs: [f, fb], dia: { t: 't', a: 'gamma', b: 'gamma', c: f, d: fb, v: f },
        note: d.kind === 'quark' ? 'aa_qq' : 'aa_ll', force: 'em', imp: 3, ang: 't' });
    }
    return out;
  }
  function pairChannels(a, b, s) {
    const A = a.d, B = b.d;
    if (A.kind === 'lepton' && B.kind === 'lepton' && a.id === SM.conj(b.id)) return { ch: llChannels(A.q < 0 ? a.id : b.id, s), swap: A.q > 0 };
    if (a.id === 'gamma' && b.id === 'gamma') return { ch: aaChannels(s), swap: false };
    if (a.id === 'gamma' || b.id === 'gamma') {
      const X = a.id === 'gamma' ? b : a;
      if (X.d.q === 0) return null;
      return { ch: [{ w: 1, ins: [X.id, 'gamma'], outs: [X.id, 'gamma'], dia: { t: 's', a: X.id, b: 'gamma', v: X.id, c: X.id, d: 'gamma' }, note: 'compton', force: 'em', imp: 1, ang: 't', el: true }], swap: a.id === 'gamma' };
    }
    // two other charges: no contact reaction, their photon exchange is the electric force itself
    return null;
  }
  // vertices of each force in a channel's diagram (rate ~ factor^V)
  const chVx = (c) => (c.note === 'll_qqg' ? { e: 2, s: 1 } : c.force === 'weak' ? { w: 2 } : { e: 2 });

  // run a chosen channel: P total 4-momentum, axis = direction of the first incoming particle in the CM frame
  function perform(ch, P, axis, x, y, pos) {
    let ps;
    if (ch.res) ps = [P.slice()];
    else if (ch.outs.length === 2) ps = twoBody(P, DEF[ch.outs[0]].m, DEF[ch.outs[1]].m, axis, sampleCos(ch.ang));
    else ps = nBody(P, ch.outs.map((id) => DEF[id].m));
    const r = react({ x, y, ins: ch.ins, outs: ch.outs, dia: ch.dia, note: ch.note, force: ch.force, imp: ch.imp });
    r.made = spawnAll(ch.outs, ps, x, y, r, ch.el && pos ? pos : null, ++S.uid);
    return r;
  }

  // each approach of two particles is rolled once against P.react
  const tested = new Map();
  function collisions() {
    const ps = S.parts.filter((o) => o.alive && o.cool <= 0 && (o.d.q !== 0 || o.id === 'gamma') && o.d.kind !== 'quark' && o.d.kind !== 'boson');
    const grid = new Map();
    const key = (cx, cy) => cx * 100003 + cy;
    for (const o of ps) {
      const k = key(Math.floor(o.x / R_INT), Math.floor(o.y / R_INT));
      let c = grid.get(k); if (!c) grid.set(k, c = []); c.push(o);
    }
    const full = S.parts.length > MAXP;
    for (const a of ps) {
      if (!a.alive) continue;
      const ax = Math.floor(a.x / R_INT), ay = Math.floor(a.y / R_INT);
      for (let oy = -1; oy <= 1 && a.alive; oy++) for (let ox = -1; ox <= 1 && a.alive; ox++) {
        const c = grid.get(key(ax + ox, ay + oy)); if (!c) continue;
        for (const b of c) {
          if (b.uid <= a.uid || !b.alive || b.root === a.root) continue;
          const dx = b.x - a.x, dy = b.y - a.y;
          if (dx * dx + dy * dy > R_INT * R_INT) continue;
          const dvx = b.p[0] / b.p[3] - a.p[0] / a.p[3], dvy = b.p[1] / b.p[3] - a.p[1] / a.p[3];
          if (dx * dvx + dy * dvy >= 0) continue;
          const pk = a.uid + ',' + b.uid, last = tested.get(pk);
          if (last !== undefined && S.t - last < 0.3) continue;
          tested.set(pk, S.t);
          if (rnd() > S.P.react) continue;
          if (interact(a, b, full)) break;
        }
      }
    }
    if (tested.size > 5000) for (const [k, t] of tested) if (S.t - t > 0.3) tested.delete(k);
  }
  function interact(a, b, full) {
    const P = [0, 1, 2, 3].map((i) => a.p[i] + b.p[i]), s = P[3] * P[3] - P[0] * P[0] - P[1] * P[1] - P[2] * P[2];
    const pc = pairChannels(a, b, s);
    if (!pc) return false;
    let ch = pc.ch.filter((c) => c.res || c.outs.reduce((t, id) => t + thr(id), 0) < Math.sqrt(s) - 1e-4);
    if (full) ch = ch.filter((c) => c.outs.length <= 2 && !c.outs.some((id) => SM.isColored(id)));
    if (!ch.length) return false;
    // weaker couplings: fewer reactions (probability = scaled / standard cross section, at most 1)
    let tot0 = 0, tot = 0;
    const ws = ch.map((c) => { const w = c.w * scale(chVx(c)); tot0 += c.w; tot += w; return { m: c, w }; });
    if (!(tot > 0) || rnd() * tot0 >= tot) return false;
    const c = pick(ws).m, [A, B] = pc.swap ? [b, a] : [a, b];
    const bb = [-P[0] / P[3], -P[1] / P[3], -P[2] / P[3]], ax = boost(A.p.slice(), bb[0], bb[1], bb[2]);
    const l = Math.hypot(ax[0], ax[1]) || 1;
    const r = perform(c, P, [ax[0] / l, ax[1] / l, 0], (a.x + b.x) / 2, (a.y + b.y) / 2, [[A.x, A.y], [B.x, B.y]]);
    if (c.el) {                                  // a scattered particle stays the same particle
      r.made[0].placed = A.placed; r.made[1].placed = B.placed;
      r.made[0].root = A.root; r.made[1].root = B.root;
    }
    kill(a, 'react'); kill(b, 'react'); a.decayRx = r; b.decayRx = r;
    return true;
  }

  // ---------- one simulation step ----------
  let pruneT = 0;
  SM.step = function (dt) {
    S.t += dt;
    kick(dt / 2);
    const list = S.parts, gs = S.P.strong;
    for (let i = 0; i < list.length; i++) {
      const o = list[i];
      if (!o.alive) continue;
      o.age += dt; o.cool -= dt;
      move(o, dt);
      if (!o.alive) continue;
      if (o.rate > 0) { o.dc += dt * o.rate; if (o.dc >= o.need) decay(o); }
      else if (o.hNeed > 0) { o.hc += dt * gs; if (o.hc >= o.hNeed) hadronize(o); }
    }
    collisions();
    S.parts = S.parts.filter((o) => o.alive);
    forces(); kick(dt / 2);
    if (S.t - pruneT > 0.25) {
      pruneT = S.t;
      S.space.parts = S.space.parts.filter((o) => o.alive || S.t - o.endAt < FADE);
      S.space.rx = S.space.rx.filter((r) => S.t - r.t < FADE);
    }
  };
})(window.SM = window.SM || {});
