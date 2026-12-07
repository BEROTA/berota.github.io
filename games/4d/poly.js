// The six regular 4D polytopes: vertices (circumradius 1), edges and cells (vertex and edge lists per cell).
(function (root) {
  'use strict';
  const PHI = (1 + Math.sqrt(5)) / 2;

  const ALL = [];
  (function rec(p, k) {
    if (k === 4) { ALL.push(p.slice()); return; }
    for (let i = k; i < 4; i++) { [p[k], p[i]] = [p[i], p[k]]; rec(p, k + 1); [p[k], p[i]] = [p[i], p[k]]; }
  })([0, 1, 2, 3], 0);
  const parity = (p) => { let s = 0; for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) if (p[i] > p[j]) s++; return s & 1; };
  const EVEN = ALL.filter((p) => !parity(p));

  // every sign choice of the non-zero entries, under every permutation in perms
  function expand(base, perms) {
    const out = [];
    for (let m = 0; m < 16; m++) {
      if ([0, 1, 2, 3].some((i) => (m >> i) & 1 && base[i] === 0)) continue;
      const s = base.map((v, i) => ((m >> i) & 1 ? -v : v));
      for (const p of perms) out.push(p.map((i) => s[i]));
    }
    return out;
  }
  function unique(vs) {
    const seen = new Set(), out = [];
    for (const v of vs) {
      const k = v.map((x) => Math.round(x * 1e6) + 0).join(',');
      if (!seen.has(k)) { seen.add(k); out.push(v); }
    }
    return out;
  }
  const norm = (vs) => { const r = Math.hypot(...vs[0]); return vs.map((v) => v.map((x) => x / r)); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];

  const VERTS = {
    5: () => {
      const a = 1 / Math.sqrt(10), b = 1 / Math.sqrt(6), c = 1 / Math.sqrt(3);
      return [[a, b, c, 1], [a, b, c, -1], [a, b, -2 * c, 0], [a, -Math.sqrt(1.5), 0, 0], [-2 * Math.sqrt(0.4), 0, 0, 0]];
    },
    8: () => expand([1, 1, 1, 1], [[0, 1, 2, 3]]),
    16: () => unique(expand([1, 0, 0, 0], ALL)),
    24: () => unique(expand([1, 1, 0, 0], ALL)),
    600: () => unique([...expand([1, 0, 0, 0], ALL), ...expand([0.5, 0.5, 0.5, 0.5], [[0, 1, 2, 3]]), ...expand([PHI / 2, 0.5, 1 / PHI / 2, 0], EVEN)]),
  };
  // cell normals point at the vertices of the dual polytope
  const DUAL = {
    5: (V) => V.map((v) => v.map((x) => -x)),
    8: () => VERTS[16](),
    16: () => VERTS[8](),
    24: () => unique([...expand([1, 0, 0, 0], ALL), ...expand([0.5, 0.5, 0.5, 0.5], [[0, 1, 2, 3]])]),
  };

  function edges(V) {
    let d0 = Infinity;
    for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) {
      const d = 2 - 2 * dot(V[i], V[j]);
      if (d > 1e-9 && d < d0) d0 = d;
    }
    const E = [];
    for (let i = 0; i < V.length; i++) for (let j = i + 1; j < V.length; j++) {
      if (Math.abs(2 - 2 * dot(V[i], V[j]) - d0) < 1e-6) E.push([i, j]);
    }
    return E;
  }
  // tetrahedral cells of the 600-cell: the 4-cliques of its edge graph
  function cliques4(V, E) {
    const adj = V.map(() => new Set());
    for (const [a, b] of E) { adj[a].add(b); adj[b].add(a); }
    const T = [];
    for (const [a, b] of E) {
      const cs = [...adj[a]].filter((c) => c > b && adj[b].has(c));
      for (const c of cs) for (const d of cs) if (d > c && adj[c].has(d)) T.push([a, b, c, d]);
    }
    return T;
  }

  function build(n) {
    let V, E, cells;
    if (n === 600 || n === 120) {
      const V6 = norm(VERTS[600]()), E6 = edges(V6), T = cliques4(V6, E6);
      if (n === 600) { V = V6; E = E6; cells = T; }
      else {
        // the 120-cell's vertices sit at the 600-cell's cell centres; its cells gather around the 600-cell's vertices
        V = T.map((t) => { const c = [0, 1, 2, 3].map((k) => t.reduce((s, i) => s + V6[i][k], 0)); const r = Math.hypot(...c); return c.map((x) => x / r); });
        E = edges(V);
        cells = V6.map(() => []);
        T.forEach((t, k) => { for (const i of t) cells[i].push(k); });
      }
    } else {
      V = norm(VERTS[n]());
      E = edges(V);
      cells = DUAL[n](V).map((u) => {
        let m = -Infinity;
        for (const v of V) m = Math.max(m, dot(v, u));
        const vs = [];
        V.forEach((v, i) => { if (dot(v, u) > m - 1e-6) vs.push(i); });
        return vs;
      });
    }
    const C = cells.map((vs) => {
      const inCell = new Set(vs);
      const es = [];
      E.forEach(([a, b], k) => { if (inCell.has(a) && inCell.has(b)) es.push(k); });
      return { v: vs, e: es };
    });
    return { V, E, C };
  }

  const api = { build, KEYS: [5, 8, 16, 24, 120, 600] };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Poly = api;
})(this);
