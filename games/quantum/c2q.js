// Classical -> quantum: compiles a Boolean formula over a, b, c, d into a circuit for qsim.js.
// Formula: & * · or two terms side by side (ab) AND, | + OR, ~ ! before or ' after NOT, ^ ⊕ XOR (or the words),
// 0 1, parentheses; NOT binds tightest, then AND, XOR, OR (as in C and in Boolean algebra).
// Inputs are the letters used, in order. Wires: inputs, then the output f (not for Grover), then ancillas.
// - NOT is a polarity flag: no gate, only an X before and after a negated control.
// - OR is AND by De Morgan; an OR of products is split into disjoint products, so it becomes an XOR.
// - An AND that a parent uses as a control gets an ancilla, written with one multi-controlled X.
// - XOR has no ancilla of its own: its parts are added into the target (a CNOT per input, a multi-controlled
//   X per product); used as a control it reuses an input that nothing else reads, else takes one ancilla.
// - The root goes straight into f (or into a phase for Grover); then every ancilla step runs again in
//   reverse order (uncompute, Bennett) so each ancilla ends in |0>.
// - Equal subformulas share one ancilla; X X on a wire cancels; gates pack into columns where wires allow.
(function (root) {
  'use strict';
  const VARS = 'abcd';

  // ---- parse ----
  function tokenize(src) {
    const s = src.normalize('NFKC'), out = [];
    const SYM = { '&': '&', '*': '&', '·': '&', '・': '&', '×': '&', '∧': '&', '|': '|', '+': '|', '∨': '|', '~': '~', '〜': '~', '!': '~', '¬': '~',
      "'": "'", '’': "'", '′': "'", '^': '^', '⊕': '^', '(': '(', ')': ')' };
    const WORD = { and: '&', or: '|', not: '~', xor: '^' };
    for (let i = 0; i < s.length;) {
      const ch = s[i];
      if (/\s/.test(ch)) { i++; continue; }
      if (SYM[ch]) { out.push({ t: SYM[ch], i, s: ch }); i++; continue; }
      if (ch === '0' || ch === '1') { out.push({ t: 'k', v: +ch, i, s: ch }); i++; continue; }
      const m = /^[a-z]+/i.exec(s.slice(i));
      if (!m) throw { at: i, kind: 'char', ch };
      const w = m[0].toLowerCase();
      if (WORD[w]) out.push({ t: WORD[w], i, s: m[0] });
      else if ([...w].every((x) => VARS.includes(x))) [...w].forEach((x, j) => out.push({ t: 'v', v: VARS.indexOf(x), i: i + j, s: m[0][j] }));   // abc = a AND b AND c
      else throw { at: i, kind: 'letter', ch: m[0] };
      i += m[0].length;
    }
    return { tk: out, len: s.length };
  }

  // tree of { op: 'var', v } { op: 'const', val } { op: 'not', kid } { op: 'and'|'or'|'xor', kids }
  function parse(src) {
    const { tk, len } = tokenize(src);
    let p = 0;
    const peek = () => tk[p] && tk[p].t;
    const fail = (kind) => { const t = tk[p]; throw { at: t ? t.i : len, kind, ch: t ? t.s : '' }; };
    // a term may follow another with no sign between them: that is an AND (ab, a(b+c), (a+b)(c+d))
    const starts = () => ['v', 'k', '(', '~'].includes(peek());
    const bin = (sym, sub, op, side) => () => {
      const kids = [sub()];
      while (peek() === sym || (side && starts())) { if (peek() === sym) p++; kids.push(sub()); }
      return kids.length > 1 ? { op, kids } : kids[0];
    };
    const primary = () => {
      const t = tk[p];
      if (!t) fail('operand');
      if (t.t === 'v') { p++; return { op: 'var', v: t.v }; }
      if (t.t === 'k') { p++; return { op: 'const', val: t.v }; }
      if (t.t === '(') {
        p++;
        const e = or();
        if (peek() !== ')') fail('close');
        p++;
        return e;
      }
      return fail('operand');
    };
    const unary = () => {
      if (peek() === '~') { p++; return { op: 'not', kid: unary() }; }
      let e = primary();
      while (peek() === "'") { p++; e = { op: 'not', kid: e }; }
      return e;
    };
    const and = bin('&', unary, 'and', true), xor = bin('^', and, 'xor'), or = bin('|', xor, 'or');
    const e = or();
    if (p < tk.length) fail('extra');
    return e;
  }

  function letters(e, out = new Set()) {
    if (e.op === 'var') out.add(e.v);
    else if (e.kid) letters(e.kid, out);
    else if (e.kids) e.kids.forEach((x) => letters(x, out));
    return out;
  }

  // value of the tree for one assignment (x[v] for letter v)
  function evaluate(e, x) {
    switch (e.op) {
      case 'var': return x[e.v];
      case 'const': return e.val;
      case 'not': return 1 - evaluate(e.kid, x);
      case 'and': return e.kids.every((y) => evaluate(y, x)) ? 1 : 0;
      case 'or': return e.kids.some((y) => evaluate(y, x)) ? 1 : 0;
      default: return e.kids.reduce((s, y) => s ^ evaluate(y, x), 0);
    }
  }

  // ---- normal form: var / const / and / xor with a polarity flag, constants folded ----
  // tt: truth table, bit m = value for input row m (input slot 0 is the high bit of m)
  function normal(e, slot, k) {
    const FULL = (1 << (1 << k)) - 1;
    const varTT = (j) => { let t = 0; for (let m = 0; m < 1 << k; m++) if ((m >> (k - 1 - j)) & 1) t |= 1 << m; return t; };
    const cst = (val) => ({ op: 'const', val, neg: false, bk: String(val), key: String(val), tt: val ? FULL : 0 });
    function node(op, kids, neg, v) {
      let bk, tt;
      if (op === 'var') { bk = 'v' + v; tt = varTT(v); }
      else {
        kids = kids.slice().sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
        bk = (op === 'and' ? 'A(' : 'X(') + kids.map((x) => x.key).join(',') + ')';
        tt = kids.reduce((t, x) => (op === 'and' ? t & x.tt : t ^ x.tt), op === 'and' ? FULL : 0);
      }
      return { op, v, kids, neg: !!neg, bk, key: (neg ? '~' : '') + bk, tt: neg ? tt ^ FULL : tt };
    }
    const negate = (x) => (x.op === 'const' ? cst(1 - x.val) : node(x.op, x.kids, !x.neg, x.v));
    const lit = (v, neg) => node('var', null, neg, v);

    function mkAnd(list) {
      const kids = [], keys = new Set();
      const add = (x) => {
        if (x.op === 'const') return x.val === 1;
        if (x.op === 'and' && !x.neg) return x.kids.every(add);
        if (keys.has(x.key)) return true;
        if (keys.has(negate(x).key)) return false;     // x & ~x
        keys.add(x.key); kids.push(x);
        return true;
      };
      if (!list.every(add)) return cst(0);
      return !kids.length ? cst(1) : kids.length === 1 ? kids[0] : node('and', kids, false);
    }

    function mkXor(list) {
      let neg = 0;
      const seen = new Map();
      const add = (x) => {
        if (x.op === 'const') { neg ^= x.val; return; }
        if (x.op === 'xor') { neg ^= x.neg; x.kids.forEach(add); return; }
        if (x.neg) { neg ^= 1; x = negate(x); }        // parts of an XOR are kept positive
        const s = seen.get(x.key);
        if (s) s.n++; else seen.set(x.key, { x, n: 1 });
      };
      list.forEach(add);
      const kids = [...seen.values()].filter((s) => s.n % 2).map((s) => s.x);   // x ^ x = 0
      if (!kids.length) return cst(neg);
      if (kids.length === 1) return neg ? negate(kids[0]) : kids[0];
      return node('xor', kids, neg);
    }

    function mkOr(list) {
      const r = negate(mkAnd(list.map(negate)));
      if (r.op !== 'and' || !r.neg) return r;
      // an OR of products: products made disjoint are an XOR, which needs no ancilla for them
      const cubes = r.kids.map(negate).map((x) => (x.op === 'var' ? [x] : x.op === 'and' && !x.neg && x.kids.every((y) => y.op === 'var') ? x.kids : null));
      if (cubes.some((c) => !c) || cubes.every((c) => c.length === 1)) return r;
      const masks = cubes.map((c) => c.reduce((m, x) => { m[x.neg ? 1 : 0] |= 1 << x.v; return m; }, [0, 0]));
      // products covering c AND NOT d, disjoint from each other
      const sharp = (c, d) => {
        if ((c[0] & d[1]) || (c[1] & d[0])) return [c];
        const out = [], cur = [c[0], c[1]];
        for (let v = 0; v < k; v++) for (const s of [0, 1]) {
          if (!((d[s] >> v) & 1) || ((cur[s] >> v) & 1)) continue;
          const piece = [cur[0], cur[1]];
          piece[1 - s] |= 1 << v;
          out.push(piece);
          cur[s] |= 1 << v;
        }
        return out;
      };
      const pieces = [];
      masks.forEach((c, i) => {
        let ps = [c];
        for (let j = 0; j < i; j++) ps = ps.flatMap((q) => sharp(q, masks[j]));
        pieces.push(...ps);
      });
      const lits = (m) => { const xs = []; for (let v = 0; v < k; v++) for (const s of [0, 1]) if ((m[s] >> v) & 1) xs.push(lit(v, s === 1)); return xs; };
      return mkXor(pieces.map((m) => mkAnd(lits(m))));
    }

    function walk(e) {
      switch (e.op) {
        case 'var': return lit(slot[e.v], false);
        case 'const': return cst(e.val);
        case 'not': return negate(walk(e.kid));
        case 'and': return mkAnd(e.kids.map(walk));
        case 'or': return mkOr(e.kids.map(walk));
        default: return mkXor(e.kids.map(walk));
      }
    }
    return walk(e);
  }

  // how many distinct nodes read each input directly
  function useCount(f, k) {
    const u = new Array(k).fill(0), seen = new Set();
    (function go(x) {
      if (x.op === 'var') { u[x.v]++; return; }
      if (x.op === 'const' || seen.has(x.bk)) return;
      seen.add(x.bk);
      x.kids.forEach(go);
    })(f);
    return u;
  }

  // ---- oracle: compute ancillas, put f into wire out (phase when out < 0), uncompute ----
  // op = { c: [control wires], g: gate, t: target wire }
  function oracle(f, k, base, out, keepPolarity) {
    const C = [], W = [], cache = new Map(), uses = useCount(f, k);
    let dst = C, nAnc = 0;
    const one = (g, q) => dst.push({ c: [], g, t: q });
    // X around a negated control: 'pre' before the gate, 'post' after it (the scheduler keeps them beside it)
    const wrap = (sigs, w) => { for (const s of sigs) if (s.neg) dst.push({ c: [], g: 'X', t: s.q, w }); };
    function controlled(g, sigs, t) { wrap(sigs, 'pre'); dst.push({ c: sigs.map((s) => s.q), g, t }); wrap(sigs, 'post'); }

    // t ^= x; returns the polarity left on t (1: t holds NOT of what was added)
    function write(x, t) {
      if (x.op === 'const') return x.val;
      if (x.op === 'var') { dst.push({ c: [x.v], g: 'X', t }); return +x.neg; }
      if (x.op === 'and') { controlled('X', x.kids.map(sig), t); return +x.neg; }
      let pol = +x.neg;
      for (const y of x.kids) pol ^= write(y, t);
      return pol;
    }

    // x as (wire, polarity); the steps that make an ancilla go to C
    function sig(x) {
      if (x.op === 'var') return { q: x.v, neg: x.neg };
      let e = cache.get(x.bk);
      if (!e) {
        const save = dst;
        dst = C;
        let q, pol;
        const j = x.op === 'xor' ? x.kids.findIndex((y) => y.op === 'var' && uses[y.v] === 1) : -1;
        if (j >= 0) {                                  // XOR in place on an input that nothing else reads
          q = x.kids[j].v; pol = 0;
          x.kids.forEach((y, i) => { if (i !== j) pol ^= write(y, q); });
        } else {
          q = base + nAnc++;
          pol = write(x, q) ^ x.neg;
        }
        dst = save;
        e = { q, neg: !!pol };
        cache.set(x.bk, e);
      }
      return { q: e.q, neg: e.neg !== x.neg };
    }

    // (-1)^x as a phase: Z for an input, multi-controlled Z for an AND, one of these per part of an XOR.
    // A polarity on the whole of x is a global sign and is dropped.
    function phase(x) {
      if (x.op === 'const') return;
      if (x.op === 'var') { one('Z', x.v); return; }
      if (x.op === 'xor') { x.kids.forEach(phase); return; }
      const sigs = x.kids.map(sig), last = sigs[sigs.length - 1];
      wrap(sigs, 'pre');
      dst.push({ c: sigs.slice(0, -1).map((s) => s.q), g: 'Z', t: last.q });
      wrap(sigs, 'post');
    }

    dst = W;
    if (out >= 0) { if (write(f, out) && keepPolarity) one('X', out); }
    else phase(f);
    const undo = C.slice().reverse().map((op) => (op.w ? { ...op, w: op.w === 'pre' ? 'post' : 'pre' } : op));
    return { ops: [...C, ...W, ...undo], nAnc };
  }

  // drop neighbouring pairs of the same self-inverse gate (X X, H H, Z Z, also controlled)
  function peephole(ops, n) {
    const live = [], top = Array.from({ length: n }, () => []);
    const same = (a, b) => a && a.g === b.g && a.t === b.t && a.c.length === b.c.length && a.c.every((q) => b.c.includes(q));
    for (const op of ops) {
      const w = [...op.c, op.t], st = top[op.t], j = st.length ? st[st.length - 1] : -1;
      if (op.g !== 'M' && j >= 0 && same(live[j], op) && w.every((q) => top[q][top[q].length - 1] === j)) {
        live[j] = null;
        for (const q of w) top[q].pop();
        continue;
      }
      live.push(op);
      for (const q of w) top[q].push(live.length - 1);
    }
    return live.filter(Boolean);
  }

  // earliest column after every gate on the same wires; a controlled gate takes a column of its own,
  // because the dots of a column control every gate in it
  function schedule(ops, n) {
    const cols = [], ctl = [], last = new Array(n).fill(-1), pos = [], uses = Array.from({ length: n }, () => []);
    for (const op of ops) {
      const w = [...op.c, op.t];
      let c;
      if (op.c.length) c = cols.length;
      else { c = Math.max(...w.map((q) => last[q])) + 1; while (c < cols.length && ctl[c]) c++; }
      if (c === cols.length) { cols.push(new Array(n).fill(null)); ctl.push(false); }
      for (const q of op.c) cols[c][q] = 'C';
      cols[c][op.t] = op.g;
      if (op.c.length) ctl[c] = true;
      for (const q of w) { last[q] = c; uses[q].push(c); }
      pos.push(c);
    }
    // an X that negates a control moves right, next to the gate it serves
    ops.forEach((op, i) => {
      if (op.w !== 'pre') return;
      const u = uses[op.t], j = u.indexOf(pos[i]), next = u[j + 1];
      if (next === undefined) return;
      let c = next - 1;
      while (c > pos[i] && ctl[c]) c--;
      if (c === pos[i]) return;
      cols[pos[i]][op.t] = null; cols[c][op.t] = 'X';
      u[j] = c; pos[i] = c;
    });
    return cols.filter((col) => col.some(Boolean));
  }

  // algo: 'eval' one classical input, 'par' all inputs at once, 'grover', 'dj' (Deutsch-Jozsa)
  function compile(src, algo, maxq = 8, maxc = 120) {
    if (!src.trim()) return { error: 'エラー：式を入力してください。例 a+b' };
    let e;
    try { e = parse(src); } catch (er) {
      if (!er || er.at === undefined) throw er;
      const at = er.at + 1;
      return { error: {
        char: `エラー：${at} 文字目の「${er.ch}」は使えません。記号は + | & ~ ' ^ と ( ) で書いてください`,
        letter: `エラー：${at} 文字目の「${er.ch}」は使えません。入力は a〜d の文字で書いてください`,
        operand: er.ch ? `エラー：${at} 文字目の「${er.ch}」の前に入力（a〜d）を書いてください` : 'エラー：式の最後に入力（a〜d）を書いてください',
        close: 'エラー：( が閉じていません。最後に ) を足してください',
        extra: `エラー：${at} 文字目の ) に対応する ( がありません。( を足すか ) を消してください`,
      }[er.kind] };
    }
    const used = [...letters(e)].sort();
    if (!used.length) used.push(0);
    const k = used.length, N = 1 << k, slot = [];
    used.forEach((v, j) => { slot[v] = j; });
    const f = normal(e, slot, k);
    let M = 0;
    for (let m = 0; m < N; m++) M += (f.tt >> m) & 1;

    const grover = algo === 'grover', out = grover ? -1 : k, base = grover ? k : k + 1;
    const O = oracle(f, k, base, out, algo !== 'dj');
    const n = base + O.nAnc;
    const info = { k, out: grover ? 0 : 1, anc: O.nAnc, n, M, N };
    if (n > maxq) return { error: `エラー：量子ビットが ${n} 個必要、上限は ${maxq}。項を減らして式を短くしてください`, info };

    const ins = used.map((_, j) => j), ops = [], input = new Array(n).fill(0);
    const layer = (g, qs) => qs.forEach((q) => ops.push({ c: [], g, t: q }));
    if (algo === 'eval') {
      let x0 = 0;
      if (M) while (!((f.tt >> x0) & 1)) x0++;
      ins.forEach((q) => { input[q] = (x0 >> (k - 1 - q)) & 1; });
      ops.push(...O.ops);
    } else if (algo === 'par') {
      layer('H', ins);
      ops.push(...O.ops);
    } else if (algo === 'dj') {
      if (M !== 0 && M !== N && 2 * M !== N) return { error: `エラー：ドイチュ・ジョザは f = 1 が 0 個・半分・全部の式で使ってください。この式は ${N} 通り中 ${M} 個`, info };
      input[out] = 1;
      layer('H', [...ins, out]);
      ops.push(...O.ops);
      layer('H', ins);
      layer('M', ins);
      Object.assign(info, { classical: N / 2 + 1, quantum: 1 });
    } else {
      if (!M) return { error: 'エラー：f = 1 になる入力が 0 個。グローバーは f = 1 が 1 個以上ある式で使ってください', info };
      // (2r+1) theta closest to 90 degrees; past half the inputs, Grover cannot beat a plain guess
      const th = Math.asin(Math.sqrt(M / N)), r = 2 * M >= N ? 0 : Math.round(Math.PI / (4 * th) - 0.5);
      layer('H', ins);
      for (let i = 0; i < r; i++) {
        ops.push(...O.ops);
        layer('H', ins); layer('X', ins);
        ops.push({ c: ins.slice(0, -1), g: 'Z', t: k - 1 });
        layer('X', ins); layer('H', ins);
      }
      Object.assign(info, { iters: r, classical: N - M, quantum: r, success: Math.sin((2 * r + 1) * th) ** 2 });
      if (!r) info.note = `f = 1 が ${N} 通り中 ${M} 個、半分以上なので繰り返し 0 回`;
    }
    const cols = schedule(peephole(ops, n), n);
    info.cols = cols.length;
    if (cols.length > maxc) return { error: `エラー：回路が ${cols.length} 列、上限は ${maxc}。項を減らして式を短くしてください`, info };
    const names = used.map((v) => VARS[v]);
    const labels = [...names, ...(grover ? [] : ['f']), ...new Array(O.nAnc).fill('anc')];
    const io = algo === 'eval' ? { ins, outs: [[k, 'f']], names } : null;
    return { circ: { n, input, cols, io, labels }, info };
  }

  root.C2Q = { parse, letters, evaluate, compile, VARS };
})(typeof window !== 'undefined' ? window : globalThis);
