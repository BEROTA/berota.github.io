// Formula: parses a complex expression such as "z^2 + c" and emits GLSL (GPU, float32) and JS (CPU, float64) code.
// Shared by games/fractal and games/complex.
(function (G) {
  'use strict';

  const FN = ['sinh', 'cosh', 'tanh', 'sin', 'cos', 'tan', 'exp', 'log', 'sqrt', 'abs', 'conj', 're', 'im'];
  const ALIAS = { ln: 'log' };
  const SPECIAL = ['zeta', 'gamma'];
  const NAMES = [...FN, ...SPECIAL, 'ln', 'pi', 'z', 'c', 'i'].sort((a, b) => b.length - a.length);

  function fail(msg) { const e = new Error('エラー：' + msg); e.user = true; return e; }

  // per-character normalisation; keeps the 1-based position of the source character
  function normalise(src) {
    const ch = [], pos = [];
    [...src].forEach((c, k) => {
      let s;
      if (c === '²') s = '^2';
      else if (c === '³') s = '^3';
      else if ('−–'.includes(c)) s = '-';
      else if ('×·∙'.includes(c)) s = '*';
      else if (c === '÷') s = '/';
      else s = c.normalize('NFKC');
      for (const x of s) { ch.push(x); pos.push(k + 1); }
    });
    return { ch, pos };
  }

  // an unknown word made of known names ("zc", "2iz") is split into them
  function split(word) {
    const out = [];
    let k = 0;
    while (k < word.length) {
      const n = NAMES.find((m) => word.startsWith(m, k));
      if (!n) return null;
      out.push(n);
      k += n.length;
    }
    return out;
  }

  function tokenize(src, unknown) {
    const { ch, pos } = normalise(src);
    const toks = [];
    let k = 0;
    while (k < ch.length) {
      const c = ch[k];
      if (/\s/.test(c)) { k++; continue; }
      const p = pos[k];
      if (/[0-9.]/.test(c)) {
        let s = '';
        while (k < ch.length && /[0-9.]/.test(ch[k])) s += ch[k++];
        if (k < ch.length && /[eE]/.test(ch[k]) && /[0-9+-]/.test(ch[k + 1] || '') && (/[0-9]/.test(ch[k + 1]) || /[0-9]/.test(ch[k + 2] || ''))) {
          s += ch[k++];
          if (/[+-]/.test(ch[k])) s += ch[k++];
          while (k < ch.length && /[0-9]/.test(ch[k])) s += ch[k++];
        }
        const v = Number(s);
        if (!Number.isFinite(v) || (s.match(/\./g) || []).length > 1) throw fail(`数の形は 2 や 0.5 や 1e-3 にしてください。${p} 文字目は「${s}」`);
        if (Math.abs(v) > 1e30) throw fail(`数は 1e30 以下にしてください。${p} 文字目は ${s}`);
        toks.push({ t: 'num', v, p, s });
        continue;
      }
      if (/[a-zA-Z_]/.test(c)) {
        let s = '';
        while (k < ch.length && /[a-zA-Z_0-9]/.test(ch[k])) s += ch[k++];
        const w = s.toLowerCase();
        const parts = NAMES.includes(w) ? [w] : split(w);
        if (!parts) throw unknown(s, p);
        for (const n of parts) toks.push({ t: 'id', v: ALIAS[n] || n, p, s });
        continue;
      }
      if ('+-*/^()'.includes(c)) { toks.push({ t: 'op', v: c, p, s: c }); k++; continue; }
      throw fail(`使える記号は + - * / ^ ( ) です。${p} 文字目は「${c}」`);
    }
    return toks;
  }

  // grammar: expr = term {(+|-) term}; term = unary {(*|/) unary | implicit power}; unary = [-|+] unary | power;
  // power = primary [^ unary] (right-associative)
  // opt: { vars: names of the variables, fns: allowed functions, empty: message, noVar(name, pos): message }
  function parse(src, opt) {
    const vars = opt.vars, fns = opt.fns || FN, vt = vars.join('・');
    const unknown = (s, p) => fail(`名前は ${vt}・i・pi と関数（sin など）にしてください。${p} 文字目は「${s}」`);
    const toks = tokenize(src, unknown);
    if (!toks.length) throw fail(opt.empty);
    let open = 0, close = 0;
    for (const t of toks) { if (t.v === '(') open++; else if (t.v === ')') close++; }
    if (open !== close) throw fail(`「(」と「)」は同じ数にしてください。「(」${open} 個、「)」${close} 個`);
    let k = 0;
    const peek = () => toks[k];
    const is = (v) => toks[k] && toks[k].t === 'op' && toks[k].v === v;

    function expr() {
      let a = term();
      while (is('+') || is('-')) { const o = toks[k++].v; a = { t: 'op', o, a, b: term() }; }
      return a;
    }
    function term() {
      let a = unary();
      for (;;) {
        const t = peek();
        if (!t) break;
        if (is('*') || is('/')) { k++; a = { t: 'op', o: t.v, a, b: unary() }; }
        else if (t.t === 'num' || t.t === 'id' || is('(')) a = { t: 'op', o: '*', a, b: power() };
        else break;
      }
      return a;
    }
    function unary() {
      if (is('-') || is('+')) {
        const o = toks[k++].v;
        const a = unary();
        if (o === '+') return a;
        return a.t === 'num' ? { t: 'num', re: -a.re, im: -a.im } : { t: 'neg', a };
      }
      return power();
    }
    function power() {
      const a = primary();
      if (is('^')) { k++; return { t: 'op', o: '^', a, b: unary() }; }
      return a;
    }
    function primary() {
      const t = peek();
      if (!t) throw fail(`式の最後に数か ${vt} を足してください。最後は「${toks[k - 1].s}」`);
      if (t.t === 'num') { k++; return { t: 'num', re: t.v, im: 0 }; }
      if (t.t === 'id') {
        k++;
        if (t.v === 'i') return { t: 'num', re: 0, im: 1 };
        if (t.v === 'pi') return { t: 'num', re: Math.PI, im: 0 };
        if (t.v === 'z' || t.v === 'c') {
          if (!vars.includes(t.v)) throw opt.noVar ? fail(opt.noVar(t.v, t.p)) : unknown(t.s, t.p);
          return { t: 'var', n: t.v };
        }
        if (!fns.includes(t.v)) throw unknown(t.s, t.p);
        if (!is('(')) throw fail(`関数にはかっこを付けてください。例 ${t.v}(z)。${t.p} 文字目の ${t.v}`);
        k++;
        const a = expr();
        if (!is(')')) throw fail(`${t.v}( のあとは式を 1 つにして「)」で閉じてください。${t.p} 文字目の ${t.v}`);
        k++;
        return { t: 'fn', f: t.v, a };
      }
      if (is('(')) {
        k++;
        const a = expr();
        if (!is(')')) throw fail(`かっこの中は式を 1 つにしてください。${t.p} 文字目の「(」`);
        k++;
        return a;
      }
      throw fail(`${t.p} 文字目の「${t.s}」の前に数か ${vt} を入れてください`);
    }

    const ast = expr();
    if (k < toks.length) { const t = toks[k]; throw fail(`${t.p} 文字目の「${t.s}」の前に式を足してください`); }
    return ast;
  }

  const intPow = (b) => (b.t === 'num' && b.im === 0 && Number.isInteger(b.re) && Math.abs(b.re) <= 64 ? b.re : null);

  // growth degree in z for large |z| (z^d); NaN when not a power law (exp, sin, ...)
  function degree(n) {
    switch (n.t) {
      case 'num': return 0;
      case 'var': return n.n === 'z' ? 1 : 0;
      case 'neg': return degree(n.a);
      case 'fn': {
        const a = degree(n.a);
        if (['conj', 're', 'im', 'abs'].includes(n.f)) return a;
        if (n.f === 'sqrt') return a / 2;
        return a === 0 ? 0 : NaN;
      }
      default: {
        const a = degree(n.a), b = degree(n.b);
        if (n.o === '+' || n.o === '-') return Math.max(a, b);
        if (n.o === '*') return a + b;
        if (n.o === '/') return a - b;
        if (n.b.t === 'num' && n.b.im === 0) return a * n.b.re;
        return a === 0 && b === 0 ? 0 : NaN;
      }
    }
  }

  function uses(n, v) {
    if (n.t === 'var') return n.n === v;
    if (n.t === 'num') return false;
    return uses(n.a, v) || (n.b ? uses(n.b, v) : false);
  }

  // ------------------------------------------------------------------ GLSL
  const fnum = (x) => { let s = String(x); if (!/[.eE]/.test(s)) s += '.0'; return s; };

  function glsl(n) {
    switch (n.t) {
      case 'num': return `vec2(${fnum(n.re)}, ${fnum(n.im)})`;
      case 'var': return n.n;
      case 'neg': return `(-${glsl(n.a)})`;
      case 'fn': return `c${n.f}(${glsl(n.a)})`;
      default: {
        const a = glsl(n.a);
        if (n.o === '^') {
          const p = intPow(n.b);
          if (p === 2) return `csq(${a})`;
          if (p !== null) return `cpowi(${a}, ${p})`;
          return `cpowc(${a}, ${glsl(n.b)})`;
        }
        const b = glsl(n.b);
        if (n.o === '+') return `(${a} + ${b})`;
        if (n.o === '-') return `(${a} - ${b})`;
        if (n.o === '*') return `cmul(${a}, ${b})`;
        return `cdiv(${a}, ${b})`;
      }
    }
  }

  const GLSL_LIB = `
vec2 cmul(vec2 a, vec2 b) { return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x); }
vec2 cdiv(vec2 a, vec2 b) { return vec2(a.x * b.x + a.y * b.y, a.y * b.x - a.x * b.y) / dot(b, b); }
vec2 csq(vec2 a) { return vec2(a.x * a.x - a.y * a.y, 2.0 * a.x * a.y); }
vec2 cpowi(vec2 a, int n) {
  bool inv = n < 0; n = abs(n); vec2 r = vec2(1.0, 0.0);
  while (n > 0) { if ((n & 1) == 1) r = cmul(r, a); a = csq(a); n >>= 1; }
  return inv ? cdiv(vec2(1.0, 0.0), r) : r;
}
vec2 cexp(vec2 a) { return exp(a.x) * vec2(cos(a.y), sin(a.y)); }
vec2 clog(vec2 a) { return vec2(0.5 * log(dot(a, a)), atan(a.y, a.x)); }
vec2 cpowc(vec2 a, vec2 b) { return dot(a, a) == 0.0 ? vec2(0.0) : cexp(cmul(b, clog(a))); }
vec2 csin(vec2 a) { return vec2(sin(a.x) * cosh(a.y), cos(a.x) * sinh(a.y)); }
vec2 ccos(vec2 a) { return vec2(cos(a.x) * cosh(a.y), -sin(a.x) * sinh(a.y)); }
vec2 ctan(vec2 a) { return vec2(sin(2.0 * a.x), sinh(2.0 * a.y)) / (cos(2.0 * a.x) + cosh(2.0 * a.y)); }
vec2 csinh(vec2 a) { return vec2(sinh(a.x) * cos(a.y), cosh(a.x) * sin(a.y)); }
vec2 ccosh(vec2 a) { return vec2(cosh(a.x) * cos(a.y), sinh(a.x) * sin(a.y)); }
vec2 ctanh(vec2 a) { return vec2(sinh(2.0 * a.x), sin(2.0 * a.y)) / (cosh(2.0 * a.x) + cos(2.0 * a.y)); }
vec2 csqrt(vec2 a) { float m = length(a); return vec2(sqrt(max(0.0, 0.5 * (m + a.x))), (a.y < 0.0 ? -1.0 : 1.0) * sqrt(max(0.0, 0.5 * (m - a.x)))); }
vec2 cabs(vec2 a) { return vec2(length(a), 0.0); }
vec2 cconj(vec2 a) { return vec2(a.x, -a.y); }
vec2 cre(vec2 a) { return vec2(a.x, 0.0); }
vec2 cim(vec2 a) { return vec2(a.y, 0.0); }
`;

  // ------------------------------------------------------------------ zeta and gamma
  // zeta: Borwein's sum for eta(s) (Re s >= 1/2), the functional equation for Re s < 1/2.
  // gamma: Lanczos (g = 7, 9 terms) for Re z >= 1/2, the reflection formula below. Logs avoid overflow.
  const NB = 80;
  function borwein(n) {
    const d = new Float64Array(n + 1);
    let term = 1 / n, sum = term;
    d[0] = n * sum;
    for (let i = 1; i <= n; i++) { term *= (4 * (n + i - 1) * (n - i + 1)) / (2 * i * (2 * i - 1)); sum += term; d[i] = n * sum; }
    const E = new Float64Array(n);
    for (let k = 0; k < n; k++) E[k] = ((k % 2 ? -1 : 1) * (d[k] - d[n])) / d[n];
    return E;
  }
  const E = borwein(NB);
  const LZ = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];

  function lgammaR(x, y) {                  // log Gamma(x + iy), x >= 1/2
    x -= 1;
    let ar = LZ[0], ai = 0;
    for (let i = 1; i < 9; i++) { const dr = x + i, d = dr * dr + y * y; ar += (LZ[i] * dr) / d; ai -= (LZ[i] * y) / d; }
    const tr = x + 7.5, ltr = 0.5 * Math.log(tr * tr + y * y), lti = Math.atan2(y, tr), zr = x + 0.5;
    return [zr * ltr - y * lti - tr + 0.5 * Math.log(ar * ar + ai * ai) + 0.9189385332046727, zr * lti + y * ltr - y + Math.atan2(ai, ar)];
  }
  function logsin(x, y) {                   // log sin(x + iy)
    if (y >= 0) {
      const m = Math.exp(-2 * y), er = 1 - m * Math.cos(2 * x), ei = -m * Math.sin(2 * x);
      return [y - Math.LN2 + 0.5 * Math.log(er * er + ei * ei), -x + Math.PI / 2 + Math.atan2(ei, er)];
    }
    const m = Math.exp(2 * y), er = 1 - m * Math.cos(2 * x), ei = m * Math.sin(2 * x);
    return [-y - Math.LN2 + 0.5 * Math.log(er * er + ei * ei), x - Math.PI / 2 + Math.atan2(ei, er)];
  }
  function zetaR(x, y) {                    // Re s >= 1/2
    let er = 0, ei = 0;
    for (let k = 0; k < NB; k++) { const l = Math.log(k + 1), m = Math.exp(-x * l) * E[k]; er -= m * Math.cos(y * l); ei += m * Math.sin(y * l); }
    const q = Math.exp((1 - x) * Math.LN2), dr = 1 - q * Math.cos(y * Math.LN2), di = q * Math.sin(y * Math.LN2), d = dr * dr + di * di;
    return [(er * dr + ei * di) / d, (ei * dr - er * di) / d];
  }
  const H = {
    zeta(x, y) {
      if (x >= 0.5) return zetaR(x, y);
      if (x === 0 && y === 0) return [-0.5, 0];
      const ls = logsin((Math.PI / 2) * x, (Math.PI / 2) * y), lg = lgammaR(1 - x, -y), z = zetaR(1 - x, -y);
      const lr = x * Math.LN2 + (x - 1) * Math.log(Math.PI) + ls[0] + lg[0], li = y * Math.LN2 + y * Math.log(Math.PI) + ls[1] + lg[1];
      const m = Math.exp(lr), cr = m * Math.cos(li), ci = m * Math.sin(li);
      return [cr * z[0] - ci * z[1], cr * z[1] + ci * z[0]];
    },
    gamma(x, y) {
      let l;
      if (x >= 0.5) l = lgammaR(x, y);
      else { const s = logsin(Math.PI * x, Math.PI * y), g = lgammaR(1 - x, -y); l = [Math.log(Math.PI) - s[0] - g[0], -s[1] - g[1]]; }
      const m = Math.exp(l[0]);
      return [m * Math.cos(l[1]), m * Math.sin(l[1])];
    },
  };

  const GLSL_SPECIAL = `
uniform float uE[${NB}];
vec2 clgammaR(vec2 z) {
  z.x -= 1.0;
  float lz[9] = float[9](${LZ.map((v) => fnum(v)).join(', ')});
  vec2 a = vec2(lz[0], 0.0);
  for (int i = 1; i < 9; i++) a += lz[i] * cdiv(vec2(1.0, 0.0), z + vec2(float(i), 0.0));
  vec2 t = z + vec2(7.5, 0.0);
  return cmul(z + vec2(0.5, 0.0), clog(t)) - t + clog(a) + vec2(0.9189385, 0.0);
}
vec2 clogsin(vec2 w) {
  if (w.y >= 0.0) return vec2(w.y - 0.6931472, -w.x + 1.5707963) + clog(vec2(1.0, 0.0) - exp(-2.0 * w.y) * vec2(cos(2.0 * w.x), sin(2.0 * w.x)));
  return vec2(-w.y - 0.6931472, w.x - 1.5707963) + clog(vec2(1.0, 0.0) - exp(2.0 * w.y) * vec2(cos(2.0 * w.x), -sin(2.0 * w.x)));
}
vec2 czetaR(vec2 s) {
  vec2 e = vec2(0.0);
  for (int k = 0; k < ${NB}; k++) { float l = log(float(k + 1)); e += uE[k] * exp(-s.x * l) * vec2(-cos(s.y * l), sin(s.y * l)); }
  float q = exp((1.0 - s.x) * 0.6931472);
  return cdiv(e, vec2(1.0 - q * cos(s.y * 0.6931472), q * sin(s.y * 0.6931472)));
}
vec2 czeta(vec2 s) {
  if (s.x >= 0.5) return czetaR(s);
  if (s == vec2(0.0)) return vec2(-0.5, 0.0);
  vec2 l = s * 0.6931472 + (s - vec2(1.0, 0.0)) * 1.1447299 + clogsin(1.5707963 * s) + clgammaR(vec2(1.0, 0.0) - s);
  return cmul(cexp(l), czetaR(vec2(1.0, 0.0) - s));
}
vec2 cgamma(vec2 z) {
  if (z.x >= 0.5) return cexp(clgammaR(z));
  return cexp(vec2(1.1447299, 0.0) - clogsin(3.1415927 * z) - clgammaR(vec2(1.0, 0.0) - z));
}
`;

  // ------------------------------------------------------------------ JS (scalar code, no allocation in the loop)
  function js(ast, pre) {
    const out = [];
    let t = 0;
    const lit = (x) => (x < 0 || Object.is(x, -0) ? `(${x})` : String(x));
    const tmp = () => pre + (t++);
    const put = (v, R, I) => { out.push(`const ${v}r=${R},${v}i=${I};`); return [v + 'r', v + 'i']; };
    const mul = (a, b, c, d) => put(tmp(), `${a}*${c}-${b}*${d}`, `${a}*${d}+${b}*${c}`);
    const sq = (a, b) => put(tmp(), `${a}*${a}-${b}*${b}`, `2*${a}*${b}`);
    function div(a, b, c, d) { const v = tmp(); out.push(`const ${v}d=${c}*${c}+${d}*${d};`); return put(v, `(${a}*${c}+${b}*${d})/${v}d`, `(${b}*${c}-${a}*${d})/${v}d`); }
    function ipow(a, b, p) {
      if (p === 0) return ['1', '0'];
      const neg = p < 0;
      p = Math.abs(p);
      let r = null, base = [a, b];
      while (p > 0) {
        if (p & 1) r = r ? mul(r[0], r[1], base[0], base[1]) : base;
        p >>= 1;
        if (p > 0) base = sq(base[0], base[1]);
      }
      return neg ? div('1', '0', r[0], r[1]) : r;
    }
    function g(n) {
      switch (n.t) {
        case 'num': return [lit(n.re), lit(n.im)];
        case 'var': return n.n === 'z' ? ['zr', 'zi'] : ['cr', 'ci'];
        case 'neg': { const [a, b] = g(n.a); return put(tmp(), `-${a}`, `-${b}`); }
        case 'fn': {
          const [a, b] = g(n.a);
          const v = tmp();
          if (SPECIAL.includes(n.f)) { out.push(`const ${v}=H.${n.f}(${a},${b});`); return [v + '[0]', v + '[1]']; }
          switch (n.f) {
            case 're': return put(v, a, '0');
            case 'im': return put(v, b, '0');
            case 'abs': return put(v, `Math.sqrt(${a}*${a}+${b}*${b})`, '0');
            case 'conj': return put(v, a, `-${b}`);
            case 'exp': out.push(`const ${v}e=Math.exp(${a});`); return put(v, `${v}e*Math.cos(${b})`, `${v}e*Math.sin(${b})`);
            case 'log': return put(v, `0.5*Math.log(${a}*${a}+${b}*${b})`, `Math.atan2(${b},${a})`);
            case 'sqrt': out.push(`const ${v}m=Math.sqrt(${a}*${a}+${b}*${b});`); return put(v, `Math.sqrt(Math.max(0,0.5*(${v}m+${a})))`, `(${b}<0?-1:1)*Math.sqrt(Math.max(0,0.5*(${v}m-${a})))`);
            case 'sin': return put(v, `Math.sin(${a})*Math.cosh(${b})`, `Math.cos(${a})*Math.sinh(${b})`);
            case 'cos': return put(v, `Math.cos(${a})*Math.cosh(${b})`, `-Math.sin(${a})*Math.sinh(${b})`);
            case 'sinh': return put(v, `Math.sinh(${a})*Math.cos(${b})`, `Math.cosh(${a})*Math.sin(${b})`);
            case 'cosh': return put(v, `Math.cosh(${a})*Math.cos(${b})`, `Math.sinh(${a})*Math.sin(${b})`);
            case 'tan': out.push(`const ${v}q=Math.cos(2*${a})+Math.cosh(2*${b});`); return put(v, `Math.sin(2*${a})/${v}q`, `Math.sinh(2*${b})/${v}q`);
            default: out.push(`const ${v}q=Math.cosh(2*${a})+Math.cos(2*${b});`); return put(v, `Math.sinh(2*${a})/${v}q`, `Math.sin(2*${b})/${v}q`);
          }
        }
        default: {
          const [a, b] = g(n.a);
          if (n.o === '^') {
            const p = intPow(n.b);
            if (p !== null) return ipow(a, b, p);
            const [c, d] = g(n.b);
            const v = tmp();
            out.push(`const ${v}m=${a}*${a}+${b}*${b},${v}l=0.5*Math.log(${v}m),${v}t=Math.atan2(${b},${a}),${v}x=${c}*${v}l-${d}*${v}t,${v}y=${c}*${v}t+${d}*${v}l,${v}e=${v}m===0?0:Math.exp(${v}x);`);
            return put(v, `${v}m===0?0:${v}e*Math.cos(${v}y)`, `${v}m===0?0:${v}e*Math.sin(${v}y)`);
          }
          const [c, d] = g(n.b);
          if (n.o === '+') return put(tmp(), `${a}+${c}`, `${b}+${d}`);
          if (n.o === '-') return put(tmp(), `${a}-${c}`, `${b}-${d}`);
          if (n.o === '*') return mul(a, b, c, d);
          return div(a, b, c, d);
        }
      }
    }
    const [R, I] = g(ast);
    return { code: out.join(''), R, I };
  }

  // the fixed escape radius: |z| > 1000 (|z|^2 > 1e6)
  const BAIL = 1e6;

  // CPU worker source: returns function(out, w, h, x0, y0, s, julia, kr, ki, max, deg)
  function workerSource(f, z0) {
    const F = js(f, 't'), Z = js(z0, 'u');
    return `return function (out, w, h, x0, y0, s, julia, kr, ki, max, deg) {
  const B = ${BAIL}, LB = Math.log(B);
  let k = 0;
  for (let j = 0; j < h; j++) {
    const py = y0 - j * s;
    for (let x = 0; x < w; x++, k++) {
      const px = x0 + x * s;
      let zr, zi, cr, ci;
      if (julia) { cr = kr; ci = ki; zr = px; zi = py; }
      else { cr = px; ci = py; ${Z.code} zr = ${Z.R}; zi = ${Z.I}; }
      let r2 = zr * zr + zi * zi, pr2 = 0, n = 0;
      for (; n < max; n++) {
        pr2 = r2;
        ${F.code}
        const nr = ${F.R}, ni = ${F.I};
        zr = nr; zi = ni;
        r2 = zr * zr + zi * zi;
        if (!(r2 < B)) break;
      }
      if (n >= max) { out[k] = -1; continue; }
      let mu = n + 1;
      if (r2 < 1e300) {
        let d = deg;
        if (d <= 0) d = pr2 > 4 ? Math.min(16, Math.max(1.05, Math.log(r2) / Math.log(pr2))) : 2;
        mu = Math.max(0, mu + 1 - Math.log(Math.log(r2) / LB) / Math.log(d));
      }
      out[k] = mu;
    }
  }
};`;
  }

  function fragSource(f, z0) {
    return `#version 300 es
precision highp float;
precision highp int;
uniform vec2 uC;
uniform float uS;
uniform vec2 uR;
uniform int uMax;
uniform int uJ;
uniform vec2 uK;
uniform float uDeg;
uniform float uPer;
uniform float uOff;
uniform sampler2D uPal;
out vec4 o;
${GLSL_LIB}
void main() {
  vec2 p = uC + (gl_FragCoord.xy - 0.5 * uR) * uS;
  vec2 c, z;
  if (uJ == 1) { c = uK; z = p; } else { c = p; z = ${glsl(z0)}; }
  float r2 = dot(z, z), pr2 = 0.0;
  int n = -1;
  for (int k = 0; k < 100000; k++) {
    if (k >= uMax) break;
    pr2 = r2;
    z = ${glsl(f)};
    r2 = dot(z, z);
    if (!(r2 < ${fnum(BAIL)}) || isnan(r2)) { n = k + 1; break; }
  }
  if (n < 0) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  float mu = float(n);
  if (r2 < 1e37) {
    float d = uDeg;
    if (d <= 0.0) d = pr2 > 4.0 ? clamp(log(r2) / log(pr2), 1.05, 16.0) : 2.0;
    mu = max(0.0, mu + 1.0 - log(log(r2) / log(${fnum(BAIL)})) / log(d));
  }
  o = vec4(texture(uPal, vec2(mu / uPer + uOff, 0.5)).rgb, 1.0);
}`;
  }

  // compile both fields; throws an Error with .user = true and .field = 'f' | 'z0'
  function compile(fSrc, z0Src) {
    let f, z0;
    try { f = parse(fSrc, { vars: ['z', 'c'], empty: '式を入れてください。例 z^2 + c' }); } catch (e) { e.field = 'f'; throw e; }
    try {
      z0 = parse(z0Src, { vars: ['c'], empty: 'z₀ を入れてください。例 0', noVar: (n, p) => `z₀ の式は c と数で書いてください。${p} 文字目に ${n}` });
    } catch (e) { e.field = 'z0'; throw e; }
    const d = degree(f);
    return {
      deg: Number.isFinite(d) && d > 1.01 ? Math.min(d, 64) : 0,
      usesC: uses(f, 'c'),
      frag: fragSource(f, z0),
      js: workerSource(f, z0),
    };
  }

  G.Formula = { parse, compile, degree, glsl, js, uses, FN, SPECIAL, GLSL_LIB, GLSL_SPECIAL, H, E };
})(typeof window !== 'undefined' ? window : globalThis);
