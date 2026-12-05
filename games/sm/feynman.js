// Feynman diagram SVG builder. SM.feyn(spec) -> SVG string.
// Time runs left to right. Fermion arrows follow particle flow (antiparticles point backwards).
(function (SM) {
  'use strict';
  const W = 340, H = 160, XL = 50, XR = 290;
  const COL = { lepton: '#6ec8ff', nu: '#5fd38d', quark: '#ff8a8a', photon: '#ffe066', boson: '#c58bff', gluon: '#ff6bcb', higgs: '#5fd38d', meson: '#f2f0e6', baryon: '#f2f0e6' };
  const r1 = (v) => Math.round(v * 10) / 10;
  const def = (id) => SM.DEF[id];
  const sym = (id) => (def(id) ? def(id).sym : id);
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const col = (id) => (def(id) && COL[def(id).kind]) || '#f2f0e6';

  function kindOf(id) {
    const d = def(id);
    if (!d) return 'm';
    switch (d.kind) {
      case 'lepton': case 'nu': case 'quark': return 'f';
      case 'photon': return 'a';
      case 'boson': return 'w';
      case 'gluon': return 'g';
      case 'higgs': return 'h';
      default: return 'm';
    }
  }
  const isFermion = (id) => kindOf(id) === 'f';

  function seg(P, Q) {
    const dx = Q[0] - P[0], dy = Q[1] - P[1], L = Math.hypot(dx, dy) || 1;
    return { L, ux: dx / L, uy: dy / L, nx: -dy / L, ny: dx / L };
  }
  const pt = (x, y) => `${r1(x)} ${r1(y)}`;

  function wavy(P, Q) {
    const s = seg(P, Q), n = Math.max(3, Math.round(s.L / 7)), h = s.L / n;
    let d = 'M' + pt(P[0], P[1]);
    for (let k = 0; k < n; k++) {
      const a = (k % 2 ? -1 : 1) * 7;
      d += ' Q' + pt(P[0] + s.ux * (k + 0.5) * h + s.nx * a, P[1] + s.uy * (k + 0.5) * h + s.ny * a) +
        ' ' + pt(P[0] + s.ux * (k + 1) * h, P[1] + s.uy * (k + 1) * h);
    }
    return d;
  }

  function curly(P, Q) {
    const s = seg(P, Q), n = Math.max(3, Math.round(s.L / 9)), a = s.L / (2 * Math.PI * n), b = 4.5, steps = n * 14;
    let d = 'M' + pt(P[0], P[1]);
    for (let k = 1; k <= steps; k++) {
      const th = 2 * Math.PI * n * k / steps, al = a * th - b * Math.sin(th), off = -b * (1 - Math.cos(th));
      d += ' L' + pt(P[0] + s.ux * al + s.nx * off, P[1] + s.uy * al + s.ny * off);
    }
    return d;
  }

  function arrow(P, Q, back, c) {
    const s = seg(P, Q), sg = back ? -1 : 1, mx = (P[0] + Q[0]) / 2, my = (P[1] + Q[1]) / 2;
    const ux = s.ux * sg, uy = s.uy * sg;
    return `<polygon points="${pt(mx + ux * 5, my + uy * 5)} ${pt(mx - ux * 4 + s.nx * 4, my - uy * 4 + s.ny * 4)} ${pt(mx - ux * 4 - s.nx * 4, my - uy * 4 - s.ny * 4)}" fill="${c}" stroke="none"/>`;
  }

  function text(x, y, t, anchor, size, c) {
    return `<text x="${r1(x)}" y="${r1(y)}" text-anchor="${anchor || 'middle'}" font-size="${size || 13}" fill="${c || '#f2f0e6'}" stroke="none">${esc(t)}</text>`;
  }

  // o.lab: 'start' | 'end' | 'mid' | 'none'; o.text overrides the symbol; o.side flips the mid label
  function line(id, P, Q, o) {
    o = o || {};
    const k = o.kind || kindOf(id), c = o.col || col(id);
    let out = '';
    if (k === 'a' || k === 'w') out += `<path d="${wavy(P, Q)}" stroke="${c}"/>`;
    else if (k === 'g') out += `<path d="${curly(P, Q)}" stroke="${c}"/>`;
    else if (k === 'h') out += `<path d="M${pt(P[0], P[1])} L${pt(Q[0], Q[1])}" stroke="${c}" stroke-dasharray="6 4"/>`;
    else if (k === 'm' || k === 'n') {
      const s = seg(P, Q), w = k === 'n' ? 3 : 2.2;
      for (const sg of [-1, 1]) out += `<path d="M${pt(P[0] + s.nx * w * sg, P[1] + s.ny * w * sg)} L${pt(Q[0] + s.nx * w * sg, Q[1] + s.ny * w * sg)}" stroke="${c}" stroke-width="1.5"/>`;
    } else {
      out += `<path d="M${pt(P[0], P[1])} L${pt(Q[0], Q[1])}" stroke="${c}"/>`;
      if (!o.noArrow) out += arrow(P, Q, def(id) && def(id).isAnti, c);
    }
    const t = o.text != null ? o.text : sym(id), lab = o.lab || 'none';
    if (lab === 'start') out += text(P[0] - 8, P[1] + 4, t, 'end');
    else if (lab === 'end') out += text(Q[0] + 8, Q[1] + 4, t, 'start');
    else if (lab === 'mid') {
      const s = seg(P, Q), sd = o.side || 1;
      out += text((P[0] + Q[0]) / 2 + s.nx * 15 * sd, (P[1] + Q[1]) / 2 + s.ny * 15 * sd + 4, t, 'middle', 13, c);
    }
    return out;
  }

  const dot = (P) => `<circle cx="${r1(P[0])}" cy="${r1(P[1])}" r="3" fill="#f2f0e6" stroke="none"/>`;
  function blob(P, r, t) {
    return `<circle cx="${r1(P[0])}" cy="${r1(P[1])}" r="${r}" fill="#3a3f7a" stroke="#9aa0d0" stroke-width="1.5"/>` + (t ? text(P[0], P[1] + 4, t, 'middle', 11) : '');
  }
  function bracket(x, y0, y1, t, side) {
    const cy = (y0 + y1) / 2, ry = (y1 - y0) / 2 + 9;
    return `<ellipse cx="${x}" cy="${r1(cy)}" rx="7" ry="${r1(ry)}" fill="none" stroke="#9aa0d0" stroke-width="1.2" stroke-dasharray="3 3"/>` +
      (side < 0 ? text(x - 12, cy + 4, t, 'end') : text(x + 12, cy + 4, t, 'start'));
  }
  function spread(n, y0, y1) {
    if (n === 1) return [(y0 + y1) / 2];
    const a = [];
    for (let i = 0; i < n; i++) a.push(y0 + (y1 - y0) * i / (n - 1));
    return a;
  }
  const MAXOUT = 8;
  function fan(from, outs, y0, y1, fromBlob) {
    let s = '';
    const show = outs.length > MAXOUT ? outs.slice(0, MAXOUT - 1) : outs;
    const ys = spread(show.length + (outs.length > MAXOUT ? 1 : 0), y0, y1);
    show.forEach((id, i) => {
      let P = from;
      if (fromBlob) { const g = seg(from, [XR, ys[i]]); P = [from[0] + g.ux * fromBlob, from[1] + g.uy * fromBlob]; }
      s += line(id, P, [XR, ys[i]], { lab: 'end' });
    });
    if (outs.length > MAXOUT) s += text(XR + 8, ys[ys.length - 1] + 4, `…ほか ${outs.length - show.length} 個`, 'start', 12, '#9aa0d0');
    return s;
  }
  // boson v from V2 ends in fermion pair (two fundamental fermions) or in a blob with hadrons
  function vEnd(V2, outs, y0, y1) {
    if (outs.length === 2 && isFermion(outs[0]) && isFermion(outs[1])) return line(outs[0], V2, [XR, y0], { lab: 'end' }) + line(outs[1], V2, [XR, y1], { lab: 'end' }) + dot(V2);
    return fan(V2, outs, y0 - 6, y1 + 6, 11) + blob(V2, 11);
  }

  function body(s) {
    let b = '';
    switch (s.t) {
      case 'vtx': {
        const V = [160, 80];
        b += line(s.in, [XL, 80], V, { lab: 'start' }) + fan(V, s.out, 24, 136) + dot(V);
        break;
      }
      case 'chain': {
        const V1 = [130, 108], V2 = [210, 50];
        b += line(s.in, [XL, 108], V1, { lab: 'start' }) + line(s.a, V1, [XR, 140], { lab: 'end' });
        b += line(s.v, V1, V2, { lab: 'mid', side: -1 }) + dot(V1) + vEnd(V2, s.out2, 18, 82);
        break;
      }
      case 'annih': {
        const V1 = [135, 80], V2 = [215, 80];
        b += line(s.q[0], [XL, 56], V1) + line(s.q[1], [XL, 104], V1) + bracket(XL, 56, 104, sym(s.in), -1);
        b += line(s.v, V1, V2, { lab: 'mid' }) + dot(V1);
        b += line(s.out[0], V2, [XR, 28], { lab: 'end' }) + line(s.out[1], V2, [XR, 132], { lab: 'end' }) + dot(V2);
        break;
      }
      case 'loop': {
        const V1 = [120, 80], L1 = [200, 42], L2 = [200, 118], c = '#ff8a8a';
        b += line(s.in, [XL, 80], V1, { lab: 'start' });
        b += `<path d="M${pt(V1[0], V1[1])} L${pt(L1[0], L1[1])} L${pt(L2[0], L2[1])} Z" stroke="${c}"/>`;
        b += text(174, 84, s.loop, 'middle', 12, c);
        b += line(s.out[0], L1, [XR, 24], { lab: 'end' }) + line(s.out[1], L2, [XR, 136], { lab: 'end' });
        b += dot(V1) + dot(L1) + dot(L2);
        break;
      }
      case 'blob': {
        const C = [160, 80];
        b += line(s.in, [XL, 80], [C[0] - 20, 80], { lab: 'start' }) + fan(C, s.out, 18, 142, 20) + blob(C, 20, s.label);
        break;
      }
      case 'spec': {
        const yQ = 98, ys = s.sp.length === 1 ? [126] : [120, 140], V = [140, yQ], V2 = [215, 44];
        b += line(s.Q, [XL, yQ], V) + line(s.q, V, [XR, yQ]);
        for (let i = 0; i < s.sp.length; i++) b += line(s.sp[i], [XL, ys[i]], [XR, ys[i]]);
        b += bracket(XL, yQ, ys[ys.length - 1], sym(s.in), -1) + bracket(XR, yQ, ys[ys.length - 1], sym(s.outH), 1);
        b += line(s.v, V, V2, { lab: 'mid', side: -1 }) + dot(V) + vEnd(V2, s.out2, 14, 70);
        break;
      }
      case 's': {
        const V1 = [125, 80], V2 = [215, 80];
        b += line(s.a, [XL, 24], V1, { lab: 'start' }) + line(s.b, [XL, 136], V1, { lab: 'start' });
        b += line(s.v, V1, V2, { lab: 'mid', text: s.vlab || sym(s.v) }) + dot(V1) + dot(V2);
        b += line(s.c, V2, [XR, 24], { lab: 'end' }) + line(s.d, V2, [XR, 136], { lab: 'end' });
        break;
      }
      case 'sg': {
        const V1 = [115, 80], V2 = [190, 80], V3 = [240, 48];
        b += line(s.a, [XL, 24], V1, { lab: 'start' }) + line(s.b, [XL, 136], V1, { lab: 'start' });
        b += line(s.v, V1, V2, { lab: 'mid', text: s.vlab || sym(s.v) }) + dot(V1) + dot(V2);
        b += line(s.c, V2, V3) + line(s.c, V3, [XR, 18], { lab: 'end' }) + line('g', V3, [XR, 74], { lab: 'end' }) + dot(V3);
        b += line(s.d, V2, [XR, 138], { lab: 'end' });
        break;
      }
      case 'res': {
        const V1 = [150, 80];
        b += line(s.a, [XL, 24], V1, { lab: 'start' }) + line(s.b, [XL, 136], V1, { lab: 'start' });
        b += line(s.c, V1, [XR, 80], { lab: 'end' }) + dot(V1);
        break;
      }
      case 't': {
        const V1 = [170, 34], V2 = [170, 126];
        b += line(s.a, [XL, 34], V1, { lab: 'start' }) + line(s.c, V1, [XR, 34], { lab: 'end' });
        b += line(s.b, [XL, 126], V2, { lab: 'start' }) + line(s.d, V2, [XR, 126], { lab: 'end' });
        b += line(s.v, V1, V2, { lab: 'mid', side: -1 }) + dot(V1) + dot(V2);
        break;
      }
      case 'had': {
        const ins = s.list || (s.b ? [s.a, s.b] : [s.a]), n = ins.length, C = [142, 80], ry = n > 1 ? 56 : 28;
        const ys = n === 1 ? [80] : n === 2 ? [44, 116] : spread(n, 36, 124);
        ins.forEach((id, i) => { b += line(id, [XL, ys[i]], [C[0] - 6, ys[i]], { lab: 'start' }); });
        if (s.mid) b += line('g', [XL + 30, 80], [C[0] - 10, 80]);
        b += `<ellipse cx="${C[0]}" cy="${C[1]}" rx="13" ry="${ry}" fill="#2a2d55" stroke="#ff6bcb" stroke-width="1.5" stroke-dasharray="4 3"/>`;
        b += text(C[0], C[1] + 4, 'ひも', 'middle', 10, '#ff6bcb');
        b += fan([C[0] + 16, 80], s.out, 14, 146);
        break;
      }
      default:
        b += text(W / 2, H / 2, '図なし', 'middle', 13, '#9aa0d0');
    }
    return b;
  }

  SM.feyn = function (spec) {
    return `<svg class="fd" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" role="img"><g fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body(spec)}</g></svg>`;
  };
})(window.SM = window.SM || {});
