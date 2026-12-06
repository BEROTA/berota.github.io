// State-vector simulator for the quantum circuit game.
// Qubit q is bit (n-1-q) of the basis index, so q0 is the left digit of |q0 q1 ...>.
// A circuit is { n, input: [0|1 per qubit], cols: [[cell per qubit]] } with cells
// null, a gate code (H X Y Z S s T t; s and t are S-dagger and T-dagger),
// 'C' control dot (every other gate of the column acts only when all dots are 1),
// 'W' swap end (exactly two in a column swap those wires), 'M' measurement.
(function (root) {
  'use strict';
  const PI = Math.PI, R2 = Math.SQRT1_2;

  // single-qubit gates as e^{i al} * rotation by th about axis nv. A fraction u of a gate scales al and th,
  // so a gate shown half-done is the real intermediate rotation (used for the step animation)
  const GATES = {
    H: { nv: [R2, 0, R2], th: PI, al: PI / 2 },
    X: { nv: [1, 0, 0], th: PI, al: PI / 2 },
    Y: { nv: [0, 1, 0], th: PI, al: PI / 2 },
    Z: { nv: [0, 0, 1], th: PI, al: PI / 2 },
    S: { nv: [0, 0, 1], th: PI / 2, al: PI / 4 },
    s: { nv: [0, 0, 1], th: -PI / 2, al: -PI / 4 },
    T: { nv: [0, 0, 1], th: PI / 4, al: PI / 8 },
    t: { nv: [0, 0, 1], th: -PI / 4, al: -PI / 8 },
  };

  // 2x2 matrix [a, b; c, d] as [ar, ai, br, bi, cr, ci, dr, di]
  function mat(code, u) {
    const g = GATES[code], h = g.th * u / 2, c = Math.cos(h), s = Math.sin(h), [x, y, z] = g.nv;
    const m = [c, -s * z, -s * y, -s * x, s * y, -s * x, c, s * z];
    const pr = Math.cos(g.al * u), pi = Math.sin(g.al * u), out = new Array(8);
    for (let k = 0; k < 8; k += 2) { out[k] = m[k] * pr - m[k + 1] * pi; out[k + 1] = m[k] * pi + m[k + 1] * pr; }
    return out;
  }

  const bitOf = (n, q) => 1 << (n - 1 - q);

  function apply1(re, im, n, q, m, cm) {
    const b = bitOf(n, q), N = 1 << n;
    for (let i = 0; i < N; i++) {
      if (i & b || (i & cm) !== cm) continue;
      const j = i | b, xr = re[i], xi = im[i], yr = re[j], yi = im[j];
      re[i] = m[0] * xr - m[1] * xi + m[2] * yr - m[3] * yi;
      im[i] = m[0] * xi + m[1] * xr + m[2] * yi + m[3] * yr;
      re[j] = m[4] * xr - m[5] * xi + m[6] * yr - m[7] * yi;
      im[j] = m[4] * xi + m[5] * xr + m[6] * yi + m[7] * yr;
    }
  }

  // SWAP^u: the symmetric part stays, the antisymmetric part turns by e^{i pi u}
  function swap(re, im, n, q1, q2, cm, u) {
    const b1 = bitOf(n, q1), b2 = bitOf(n, q2), N = 1 << n, er = Math.cos(PI * u), ei = Math.sin(PI * u);
    for (let i = 0; i < N; i++) {
      if (!(i & b1) || i & b2 || (i & cm) !== cm) continue;
      const j = (i & ~b1) | b2;
      const sr = (re[i] + re[j]) / 2, si = (im[i] + im[j]) / 2, ar = (re[i] - re[j]) / 2, ai = (im[i] - im[j]) / 2;
      const pr = ar * er - ai * ei, pi = ar * ei + ai * er;
      re[i] = sr + pr; im[i] = si + pi; re[j] = sr - pr; im[j] = si - pi;
    }
  }

  function prob1(re, im, n, q) {
    const b = bitOf(n, q), N = 1 << n;
    let p = 0;
    for (let i = 0; i < N; i++) if (i & b) p += re[i] * re[i] + im[i] * im[i];
    return p;
  }

  function collapse(re, im, n, q, out, p) {
    const b = bitOf(n, q), N = 1 << n, f = p > 1e-12 ? 1 / Math.sqrt(p) : 0;
    for (let i = 0; i < N; i++) {
      if (!(i & b) === !out) { re[i] *= f; im[i] *= f; } else { re[i] = 0; im[i] = 0; }
    }
  }

  // what a column does: control mask, gates, swap pair (null unless exactly two), measured wires
  function parse(n, col) {
    let cm = 0;
    const g = [], w = [], m = [];
    for (let q = 0; q < n; q++) {
      const c = col[q];
      if (c === 'C') cm |= bitOf(n, q);
      else if (c === 'W') w.push(q);
      else if (c === 'M') m.push(q);
      else if (GATES[c]) g.push(q);
    }
    return { cm, g, sw: w.length === 2 ? w : null, m };
  }

  function unitary(re, im, n, col, P, u) {
    for (const q of P.g) apply1(re, im, n, q, mat(col[q], u), P.cm);
    if (P.sw) swap(re, im, n, P.sw[0], P.sw[1], P.cm, u);
  }

  function initial(circ) {
    const n = circ.n, N = 1 << n, re = new Float64Array(N), im = new Float64Array(N);
    let i0 = 0;
    for (let q = 0; q < n; q++) if (circ.input[q]) i0 |= bitOf(n, q);
    re[i0] = 1;
    return [re, im];
  }

  // one run with random measurement outcomes (rnd: uniform [0,1)).
  // states[k] = state after the first k columns; outs[c] = {q: outcome}; classical[c] = wires that are
  // classical bits after column c (measured, and no gate on them since)
  function run(circ, rnd) {
    const n = circ.n;
    const [re, im] = initial(circ);
    const states = [[re.slice(), im.slice()]], outs = [], classical = [];
    let cl = 0;
    for (const col of circ.cols) {
      const P = parse(n, col), o = {};
      unitary(re, im, n, col, P, 1);
      for (const q of P.m) {
        const p1 = prob1(re, im, n, q), out = rnd() < p1 ? 1 : 0;
        collapse(re, im, n, q, out, out ? p1 : 1 - p1);
        o[q] = out;
      }
      for (let q = 0; q < n; q++) {
        if (col[q] === 'M') cl |= 1 << q;
        else if (col[q] && col[q] !== 'C') cl &= ~(1 << q);
      }
      outs.push(o); classical.push(cl);
      states.push([re.slice(), im.slice()]);
    }
    return { states, outs, classical };
  }

  // the state part-way (u in [0,1]) through column col, from the states before and after it
  function partial(before, after, n, col, u) {
    const re = before[0].slice(), im = before[1].slice(), P = parse(n, col);
    unitary(re, im, n, col, P, u);
    if (P.m.length) {
      let s = 0;
      for (let i = 0; i < re.length; i++) {
        re[i] = (1 - u) * re[i] + u * after[0][i]; im[i] = (1 - u) * im[i] + u * after[1][i];
        s += re[i] * re[i] + im[i] * im[i];
      }
      const f = 1 / Math.sqrt(s || 1);
      for (let i = 0; i < re.length; i++) { re[i] *= f; im[i] *= f; }
    }
    return [re, im];
  }

  // exact probability of each final outcome when every qubit is measured at the end,
  // averaged over the branches of mid-circuit measurements
  function dist(circ) {
    const n = circ.n, N = 1 << n, D = new Float64Array(N);
    function go(re, im, c, w) {
      if (w < 1e-12) return;
      if (c === circ.cols.length) { for (let i = 0; i < N; i++) D[i] += w * (re[i] * re[i] + im[i] * im[i]); return; }
      const col = circ.cols[c], P = parse(n, col);
      unitary(re, im, n, col, P, 1);
      (function branch(re, im, k, w) {
        if (k === P.m.length) { go(re, im, c + 1, w); return; }
        const q = P.m[k], p1 = prob1(re, im, n, q);
        for (const out of [0, 1]) {
          const p = out ? p1 : 1 - p1;
          if (p < 1e-12) continue;
          const r2 = re.slice(), i2 = im.slice();
          collapse(r2, i2, n, q, out, p);
          branch(r2, i2, k + 1, w * p);
        }
      })(re, im, 0, w);
    }
    const [re, im] = initial(circ);
    go(re, im, 0, 1);
    return D;
  }

  // k runs of the whole circuit, each ending with every qubit measured; returns the outcome indices
  function shots(circ, k, rnd) {
    const n = circ.n, N = 1 << n, res = [];
    const hasM = circ.cols.some((col) => col.includes('M'));
    let fin = hasM ? null : run(circ, rnd).states[circ.cols.length];
    for (let s = 0; s < k; s++) {
      const st = hasM ? run(circ, rnd).states[circ.cols.length] : fin;
      let r = rnd(), i = 0;
      for (; i < N - 1; i++) { r -= st[0][i] * st[0][i] + st[1][i] * st[1][i]; if (r < 0) break; }
      res.push(i);
    }
    return res;
  }

  // Bloch vector of qubit q from its reduced density matrix; length < 1 means it is entangled with the rest
  function bloch(re, im, n, q) {
    const b = bitOf(n, q), N = 1 << n;
    let p0 = 0, p1 = 0, cr = 0, ci = 0;
    for (let i = 0; i < N; i++) {
      if (i & b) continue;
      const j = i | b;
      p0 += re[i] * re[i] + im[i] * im[i];
      p1 += re[j] * re[j] + im[j] * im[j];
      cr += re[i] * re[j] + im[i] * im[j];
      ci += im[i] * re[j] - re[i] * im[j];
    }
    return [2 * cr, -2 * ci, p0 - p1];
  }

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

  root.Q = { GATES, mat, parse, run, partial, dist, shots, bloch, prob1, rng, bitOf };
})(typeof window !== 'undefined' ? window : globalThis);
