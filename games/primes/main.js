// Prime patterns: Ulam spiral, Sacks spiral, fixed-width table and the prime-gap histogram, for numbers up to 4,000,000.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const cv = $('view'), ctx = cv.getContext('2d'), box = $('viewBox'), hud = $('hud'), panel = $('panel');
  const DPR = Math.min(2, window.devicePixelRatio || 1);
  const NMAX = 4000000, SMAX = 1000, SACKS_MAX = 400000, TABLE_ROWS = 16384;
  const LIM = NMAX + SMAX + 2;

  // ---------------------------------------------------------------- sieve (smallest prime factor)
  const spf = new Uint32Array(LIM + 1);
  for (let i = 2; i <= LIM; i++) {
    if (spf[i]) continue;
    spf[i] = i;
    if (i * i > LIM) continue;
    for (let j = i * i; j <= LIM; j += i) if (!spf[j]) spf[j] = i;
  }
  const isP = (n) => n >= 2 && spf[n] === n;
  let divs = null;
  function divisors() {
    if (divs) return divs;
    divs = new Uint16Array(LIM + 1);
    for (let i = 1; i <= LIM; i++) for (let j = i; j <= LIM; j += i) divs[j]++;
    return divs;
  }
  const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
  const sup = (k) => (k === 1 ? '' : [...String(k)].map((d) => SUP[d]).join(''));
  const fmt = (n) => n.toLocaleString('en-US');
  function factor(n) {
    if (n < 2) return fmt(n);
    if (isP(n)) return `${fmt(n)}（素数）`;
    const parts = [];
    let m = n;
    while (m > 1) { const p = spf[m]; let k = 0; while (m % p === 0) { m /= p; k++; } parts.push(p + sup(k)); }
    return `${fmt(n)} = ${parts.join(' × ')}`;
  }

  // ---------------------------------------------------------------- colours
  const hex = (c) => { const v = parseInt(c.slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };
  const pack = (c) => ((255 << 24) | (c[2] << 16) | (c[1] << 8) | c[0]) >>> 0;
  const C = { bg: '#090a18', comp: '#1b1e3a', one: '#3a3f7a', prime: '#c99426', twin: '#3a9fd6' };
  const RAMP = ['#141833', '#1f3f8a', '#3a7bd5', '#9cc8f5', '#f0f8ff'].map(hex);
  const P = Object.fromEntries(Object.entries(C).map(([k, v]) => [k, pack(hex(v))]));
  let colorOf = null, tOf = null, dmax = 2;
  const rampAt = (t) => { const x = t * 4, k = Math.min(3, Math.floor(x)), u = x - k; return RAMP[k].map((v, j) => Math.round(v + (RAMP[k + 1][j] - v) * u)); };
  const RLUT = Array.from({ length: 256 }, (_, i) => pack(rampAt(i / 255)));
  // 選んだ数: 種類ごとのビットと色。2 つ以上に当てはまる数は、この順で先の種類の色
  // 色は暗い背景で検証済み（色覚の差 ΔE 6.2 の組があるので、種類ごとの切り替えとカーソルの表示で補う）
  const CLS = [
    { k: 'prime', label: '素数', col: '#c99426', is: (n) => isP(n) },
    { k: 'semi', label: '半素数', col: '#338ced', is: (n) => n >= 4 && spf[n] !== n && isP(n / spf[n]) },
    { k: 'square', label: '平方数', col: '#eb6263', is: (n) => { const s = Math.round(Math.sqrt(n)); return s * s === n; } },
    { k: 'tri', label: '三角数', col: '#00a888', is: (n) => { const q = 8 * n + 1, s = Math.round(Math.sqrt(q)); return s * s === q; } },
  ];
  for (const c of CLS) c.u = pack(hex(c.col));
  const ALLCLS = (1 << CLS.length) - 1;
  const classNames = (n) => CLS.filter((c) => c.is(n)).map((c) => c.label).join('・');
  function makeColor(lo, hi) {
    if (S.color === 'pick') {
      const on = CLS.filter((c, i) => S.pick & (1 << i));
      colorOf = (n) => { for (const c of on) if (c.is(n)) return c.u; return P.comp; };
    } else if (S.color === 'prime') colorOf = (n) => (isP(n) ? P.prime : n === 1 ? P.one : P.comp);
    else if (S.color === 'twin') colorOf = (n) => (isP(n) ? (isP(n - 2) || isP(n + 2) ? P.twin : P.prime) : n === 1 ? P.one : P.comp);
    else {
      const d = divisors();
      dmax = 2;
      for (let n = lo; n <= hi; n++) if (d[n] > dmax) dmax = d[n];
      const top = Math.log(dmax);
      tOf = (n) => Math.log(d[n]) / top;
      colorOf = (n) => RLUT[Math.round(255 * tOf(n))];
    }
  }
  const cssOf = (u) => `rgb(${u & 255},${(u >> 8) & 255},${(u >> 16) & 255})`;

  // ---------------------------------------------------------------- state
  const S = { mode: 'ulam', N: 90000, start: 1, w: 30, color: 'prime', logY: false, x: 0, y: 0, h: 300, pick: ALLCLS, fx: '(2n-1)^2+n', shape: 'square' };
  let hover = null, hoverGap = -1;

  // ---------------------------------------------------------------- 式: 利用者が書いた n の式を読む（eval は使わない。URL から読んだ式でも安全）
  // 使えるもの: 数、n、+ - * / ^、かっこ、pi、e、FUN の関数。かけ算の * は省略可（2n、3(n+1)）
  const FUN = { sqrt: Math.sqrt, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round, exp: Math.exp, log: Math.log, sin: Math.sin, cos: Math.cos, min: Math.min, max: Math.max, pow: Math.pow };
  function compile(src) {
    const str = String(src), tk = [], fail = (m) => { throw new Error(m); };
    for (let p = 0; p < str.length;) {
      const c = str[p];
      if (/\s/.test(c)) { p++; continue; }
      const num = /^(\d+\.?\d*|\.\d+)/.exec(str.slice(p)), id = /^[A-Za-z_]+/.exec(str.slice(p));
      if (num) { tk.push({ k: 'n', v: +num[0], p }); p += num[0].length; }
      else if (id) { tk.push({ k: 'i', v: id[0], p }); p += id[0].length; }
      else if ('+-*/^(),'.includes(c)) { tk.push({ k: c, p }); p++; }
      else fail(`${p + 1} 文字目の「${c}」は使えません`);
    }
    if (!tk.length) fail('式が空です');
    let i = 0;
    const kind = () => (tk[i] ? tk[i].k : '');
    const bad = () => fail(tk[i] ? `${tk[i].p + 1} 文字目の「${tk[i].k === 'i' || tk[i].k === 'n' ? tk[i].v : tk[i].k}」は使えません` : '式が途中で終わっています');
    function expr() {
      let f = term();
      while (kind() === '+' || kind() === '-') { const op = tk[i++].k, a = f, b = term(); f = op === '+' ? (v) => a(v) + b(v) : (v) => a(v) - b(v); }
      return f;
    }
    function term() {
      let f = unary();
      for (;;) {
        const c = kind();
        if (c === '*' || c === '/') { i++; const a = f, b = unary(); f = c === '*' ? (v) => a(v) * b(v) : (v) => a(v) / b(v); }
        else if (c === 'n' || c === 'i' || c === '(') { const a = f, b = unary(); f = (v) => a(v) * b(v); }
        else return f;
      }
    }
    function unary() {
      if (kind() === '-') { i++; const g = unary(); return (v) => -g(v); }
      if (kind() === '+') { i++; return unary(); }
      const b = atom();
      if (kind() === '^') { i++; const x = unary(); return (v) => Math.pow(b(v), x(v)); }
      return b;
    }
    function close() { if (kind() !== ')') { if (!tk[i]) fail('かっこが閉じていません'); bad(); } i++; }
    function atom() {
      const t = tk[i];
      if (!t) fail('式が途中で終わっています');
      if (t.k === '(') { i++; const f = expr(); close(); return f; }
      if (t.k === 'n') { i++; const x = t.v; return () => x; }
      if (t.k !== 'i') bad();
      const name = t.v; i++;
      if (name === 'n') return (v) => v;
      if (name === 'pi') return () => Math.PI;
      if (name === 'e') return () => Math.E;
      if (FUN[name]) {
        if (kind() !== '(') fail(`${name} のあとに ( を書いてください`);
        i++; const args = [expr()];
        while (kind() === ',') { i++; args.push(expr()); }
        close();
        const fn = FUN[name];
        return args.length === 1 ? (v) => fn(args[0](v)) : (v) => fn(...args.map((g) => g(v)));
      }
      fail(`「${name}」は使えません。使える名前: n、pi、e、${Object.keys(FUN).join(' ')}`);
    }
    const f = expr();
    if (i < tk.length) bad();
    return f;
  }
  // 式の螺旋: F[n] = n 周目の右の数（n = 0 が中心）。F[n]〜F[n+1]−1 が n 周目に、右から左回りに等間隔で並ぶ
  const RING_MAX = 2000000;
  let ring = { F: null, R: 0, err: '' };
  function buildRing() {
    const hi = Math.min(S.N, SACKS_MAX);
    ring = { F: null, R: 0, err: '' };
    let f;
    try { f = compile(S.fx); } catch (e) { ring.err = `エラー：${e.message}`; return; }
    const F = [];
    for (let n = 0; ; n++) {
      if (n > RING_MAX) { ring.err = `エラー：周ごとの数の増え方が小さすぎます。${fmt(RING_MAX)} 周で ${fmt(F[n - 1])}、最大の数 ${fmt(hi)} に届きません`; return; }
      const x = f(n), v = Math.round(x) + 0;   // + 0 で -0 を 0 に
      if (!Number.isFinite(x)) { ring.err = `エラー：n = ${n} で式の値が計算できません（0 で割るなど）`; return; }
      if (n > 0 && v <= F[n - 1]) { ring.err = `エラー：右の数（整数に丸めた値）は周ごとに増える必要があります。n = ${n - 1} で ${fmt(F[n - 1])}、n = ${n} で ${fmt(v)}`; return; }
      F.push(v);
      if (v > hi) break;
    }
    if (F[0] > hi) { ring.err = `エラー：中心の数 ${fmt(F[0])} が最大の数 ${fmt(hi)} より大きいです`; return; }
    ring.F = F; ring.R = F.length - 2;   // 周 0..R に数がある（F[R + 1] > hi）
  }
  // n 周目の数 m の位置: t = 周の中の割合、半径 n + t。円は角度 2πt、四角は正方形の周を右の中央から左回り
  function ringXY(n, m) {
    const F = ring.F, t = (m - F[n]) / (F[n + 1] - F[n]), r = n + t;
    if (S.shape === 'circle') return [r * Math.cos(2 * Math.PI * t), r * Math.sin(2 * Math.PI * t)];
    const u = 8 * t;
    if (u < 1) return [r, u * r];
    if (u < 3) return [r - (u - 1) * r, r];
    if (u < 5) return [-r, r - (u - 3) * r];
    if (u < 7) return [-r + (u - 5) * r, -r];
    return [r, -r + (u - 7) * r];
  }
  // 点 (x, y) の周の中の割合 t と、半径（円は距離、四角は max(|x|, |y|)）
  function ringTR(x, y) {
    if (S.shape === 'circle') { let t = Math.atan2(y, x) / (2 * Math.PI); if (t < 0) t += 1; return [t, Math.hypot(x, y)]; }
    const r = Math.max(Math.abs(x), Math.abs(y));
    if (r === 0) return [0, 0];
    let u;
    if (Math.abs(x) >= Math.abs(y)) u = x > 0 ? (y >= 0 ? y / r : 8 + y / r) : 3 + (r - y) / r;
    else u = y > 0 ? 1 + (r - x) / r : 5 + (x + r) / r;
    return [(u / 8) % 1, r];
  }

  // shown range [lo, hi] for the current mode
  function range() {
    if (S.mode === 'ulam') return [S.start, S.start + S.N - 1];
    if (S.mode === 'sacks') return [1, Math.min(S.N, SACKS_MAX)];
    if (S.mode === 'formula') return [ring.F ? Math.max(1, ring.F[0]) : 1, Math.min(S.N, SACKS_MAX)];
    if (S.mode === 'table') return [1, Math.min(S.N, S.w * TABLE_ROWS)];
    return [1, S.N];
  }

  // ---------------------------------------------------------------- layouts
  // 0-based index of cell (x, y) on the square spiral (index 0 at the centre, 1 to its right, then counter-clockwise)
  function ulamIndex(x, y) {
    const k = Math.max(Math.abs(x), Math.abs(y));
    if (k === 0) return 0;
    const i0 = (2 * k - 1) * (2 * k - 1);
    if (x === k && y > -k) return i0 + y + k - 1;
    if (y === k) return i0 + 2 * k + (k - 1 - x);
    if (x === -k) return i0 + 4 * k + (k - 1 - y);
    return i0 + 6 * k + (x + k - 1);
  }
  // number in grid cell (x, y) of the Ulam or table layout, 0 when empty
  function cellNumber(x, y) {
    const [lo, hi] = range();
    if (S.mode === 'ulam') { const n = S.start + ulamIndex(x, y); return n <= hi ? n : 0; }
    if (x < 0 || x >= S.w || y > 0) return 0;
    const n = -y * S.w + x + 1;
    return n >= lo && n <= hi ? n : 0;
  }

  // Ulam and table: one pixel per number in an off-screen image, scaled on screen
  const img = document.createElement('canvas'), imgCtx = img.getContext('2d');
  let imgLeft = 0, imgTop = 0;
  let gaps = null, stats = null;
  function rebuild() {
    if (S.mode === 'formula') buildRing();
    const [lo, hi] = range();
    if (S.mode !== 'gaps') makeColor(lo, hi);
    if (S.mode === 'ulam') {
      const k = Math.ceil((Math.sqrt(S.N) - 1) / 2), side = 2 * k + 1;
      img.width = img.height = side;
      const id = imgCtx.createImageData(side, side), u = new Uint32Array(id.data.buffer);
      for (let py = 0; py < side; py++) {
        for (let px = 0; px < side; px++) {
          const i = ulamIndex(px - k, k - py);
          u[py * side + px] = i < S.N ? colorOf(S.start + i) : P.bg;
        }
      }
      imgCtx.putImageData(id, 0, 0);
      imgLeft = -k - 0.5; imgTop = k + 0.5;
    } else if (S.mode === 'table') {
      const w = S.w, rows = Math.ceil(hi / w);
      img.width = w; img.height = rows;
      const id = imgCtx.createImageData(w, rows), u = new Uint32Array(id.data.buffer);
      for (let i = 0; i < w * rows; i++) u[i] = i + 1 <= hi ? colorOf(i + 1) : P.bg;
      imgCtx.putImageData(id, 0, 0);
      imgLeft = -0.5; imgTop = 0.5;
    } else if (S.mode === 'gaps') {
      const counts = new Uint32Array(200);
      let prev = 2, total = 0;
      for (let n = 3; n <= hi; n++) if (isP(n)) { counts[n - prev]++; prev = n; total++; }
      let G = 1;
      for (let g = 0; g < 200; g++) if (counts[g]) G = g;
      gaps = { counts, total, G, cats: [1, ...Array.from({ length: G / 2 }, (_, k) => 2 * k + 2)] };
    }
    // statistics for 1..hi
    let pi = 0, twins = 0;
    for (let n = 2; n <= hi; n++) if (isP(n)) { pi++; if (n + 2 <= hi && isP(n + 2)) twins++; }
    stats = { hi, pi, twins };
    updPanel();
    requestDraw();
  }

  // ---------------------------------------------------------------- drawing
  let raf = 0;
  function requestDraw() { if (!raf) raf = requestAnimationFrame(draw); saveHashSoon(); }
  function draw() {
    raf = 0;
    const W = cv.width, H = cv.height;
    ctx.fillStyle = C.bg;
    ctx.fillRect(0, 0, W, H);
    if (S.mode === 'gaps') drawGaps(W, H);
    else if (S.mode === 'sacks') drawSacks(W, H);
    else if (S.mode === 'formula') drawFormula(W, H);
    else drawGrid(W, H);
    updHud();
  }
  const toX = (x, s, W) => (x - S.x) / s + W / 2;
  const toY = (y, s, H) => (S.y - y) / s + H / 2;
  function textFor(n, ppc, x, y, u) {
    const digits = String(n).length;
    const fs = Math.min(ppc * 0.42, (ppc * 0.86) / (digits * 0.62));
    if (fs < 6 * DPR) return;
    ctx.font = `${fs}px ui-monospace, Consolas, monospace`;
    const bright = ((u & 255) * 0.3 + ((u >> 8) & 255) * 0.59 + ((u >> 16) & 255) * 0.11) > 110;
    ctx.fillStyle = bright ? '#05060f' : '#8a90c0';
    ctx.fillText(String(n), x, y);
  }
  function drawGrid(W, H) {
    const s = S.h / H, ppc = 1 / s;
    const x0 = S.x - (W / 2) * s, x1 = S.x + (W / 2) * s, y0 = S.y - (H / 2) * s, y1 = S.y + (H / 2) * s;
    const sx0 = Math.max(0, Math.floor(x0 - imgLeft)), sx1 = Math.min(img.width, Math.ceil(x1 - imgLeft));
    const sy0 = Math.max(0, Math.floor(imgTop - y1)), sy1 = Math.min(img.height, Math.ceil(imgTop - y0));
    if (sx1 > sx0 && sy1 > sy0) {
      ctx.imageSmoothingEnabled = ppc < 1;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, sx0, sy0, sx1 - sx0, sy1 - sy0, toX(imgLeft + sx0, s, W), toY(imgTop - sy0, s, H), (sx1 - sx0) * ppc, (sy1 - sy0) * ppc);
    }
    if (ppc >= 16 * DPR) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let y = Math.floor(y0); y <= Math.ceil(y1); y++) {
        for (let x = Math.floor(x0); x <= Math.ceil(x1); x++) {
          const n = cellNumber(x, y);
          if (n) textFor(n, ppc, toX(x, s, W), toY(y, s, H), colorOf(n));
        }
      }
    }
  }
  // 点で描く並べ方（サックス、式の螺旋）: each(cb) が画面に届きうる数 n とその位置 (x, y) を cb に渡す
  function drawPoints(W, H, s, each, size = 0.6) {
    const dot = size / s;
    if (dot < 3) {
      const id = ctx.getImageData(0, 0, W, H), u = new Uint32Array(id.data.buffer);
      const q = Math.max(1, Math.round(dot));
      each((n, x, y) => {
        const px = Math.round(toX(x, s, W) - q / 2), py = Math.round(toY(y, s, H) - q / 2);
        if (px < 0 || py < 0 || px + q > W || py + q > H) return;
        const c = colorOf(n);
        for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) u[(py + j) * W + px + i] = c;
      });
      ctx.putImageData(id, 0, 0);
      return;
    }
    const label = dot >= 22 * DPR;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    each((n, x, y) => {
      const X = toX(x, s, W), Y = toY(y, s, H);
      if (X < -dot || Y < -dot || X > W + dot || Y > H + dot) return;
      const c = colorOf(n);
      ctx.fillStyle = cssOf(c);
      ctx.beginPath();
      ctx.arc(X, Y, dot / 2, 0, 2 * Math.PI);
      ctx.fill();
      if (label) textFor(n, dot, X, Y, c);
    });
  }
  // 画面に届きうる半径の範囲。cheb = true なら max(|x|, |y|) で測る（四角の式の螺旋）
  function radii(W, H, s, cheb) {
    const ax = Math.abs(S.x), ay = Math.abs(S.y), hw = (W / 2) * s, hh = (H / 2) * s;
    const cx = Math.max(ax - hw, 0), cy = Math.max(ay - hh, 0);
    if (cheb) return [Math.max(cx, cy), Math.max(ax + hw, ay + hh)];
    return [ax <= hw && ay <= hh ? 0 : Math.hypot(cx, cy), Math.hypot(ax + hw, ay + hh)];
  }
  function drawSacks(W, H) {
    const s = S.h / H, hi = range()[1];
    const [rIn, rOut] = radii(W, H, s, false);
    const nA = Math.max(1, Math.floor(Math.max(0, rIn - 1) ** 2)), nB = Math.min(hi, Math.ceil((rOut + 1) ** 2));
    drawPoints(W, H, s, (cb) => {
      for (let n = nA; n <= nB; n++) { const r = Math.sqrt(n), t = 2 * Math.PI * r; cb(n, r * Math.cos(t), r * Math.sin(t)); }
    });
  }
  function drawFormula(W, H) {
    if (!ring.F) return;
    const s = S.h / H, [lo, hi] = range(), F = ring.F;
    const [rIn, rOut] = radii(W, H, s, S.shape !== 'circle');
    const kA = Math.max(0, Math.floor(rIn) - 1), kB = Math.min(ring.R, Math.ceil(rOut));
    drawPoints(W, H, s, (cb) => {
      for (let k = kA; k <= kB; k++) {
        for (let m = Math.max(lo, F[k]), e = Math.min(hi, F[k + 1] - 1); m <= e; m++) { const [x, y] = ringXY(k, m); cb(m, x, y); }
      }
    }, 0.85);   // 周の間隔 1 に合わせて大きめ
  }
  // histogram of gaps between consecutive primes: one bar per gap size
  let gapGeom = null;
  function drawGaps(W, H) {
    const { counts, cats } = gaps;
    const m = { l: 64 * DPR, r: 16 * DPR, t: 96 * DPR, b: 44 * DPR };
    const pw = W - m.l - m.r, ph = H - m.t - m.b;
    if (pw < 40 || ph < 40) return;
    let max = 1;
    for (const g of cats) max = Math.max(max, counts[g]);
    const yOf = S.logY
      ? (v) => (v <= 0 ? m.t + ph : m.t + ph - (Math.log10(v) / Math.log10(max * 1.5)) * ph)
      : (v) => m.t + ph - (v / (max * 1.08)) * ph;
    // y grid and labels
    ctx.font = `${11 * DPR}px ui-monospace, Consolas, monospace`;
    ctx.fillStyle = '#9aa0d0';
    ctx.strokeStyle = '#1e2140';
    ctx.lineWidth = 1;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    const ticks = [];
    if (S.logY) for (let v = 1; v <= max * 1.5; v *= 10) ticks.push(v);
    else {
      const step = Math.pow(10, Math.floor(Math.log10(max / 4)));
      const k = [1, 2, 5, 10].find((f) => max / (f * step) <= 6) * step;
      for (let v = 0; v <= max * 1.08; v += k) ticks.push(v);
    }
    for (const v of ticks) {
      const y = Math.round(yOf(v)) + 0.5;
      ctx.beginPath(); ctx.moveTo(m.l, y); ctx.lineTo(m.l + pw, y); ctx.stroke();
      ctx.fillText(fmt(v), m.l - 8 * DPR, y);
    }
    // bars
    const bw = pw / cats.length, gap = Math.min(2 * DPR, bw * 0.3);
    const lab = cats.length > 40 ? 12 : cats.length > 16 ? 6 : 2;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    cats.forEach((g, k) => {
      const v = counts[g], x = m.l + k * bw + gap / 2, y = yOf(v), h = m.t + ph - y;
      if (v > 0 && h > 0) {
        ctx.fillStyle = k === hoverGap ? '#e8b85a' : C.prime;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(x, y, bw - gap, h, [Math.min(4 * DPR, (bw - gap) / 2), Math.min(4 * DPR, (bw - gap) / 2), 0, 0]);
        else ctx.rect(x, y, bw - gap, h);
        ctx.fill();
      }
      if (g === 1 || g % lab === 0) { ctx.fillStyle = '#9aa0d0'; ctx.fillText(String(g), m.l + (k + 0.5) * bw, m.t + ph + 6 * DPR); }
    });
    ctx.strokeStyle = '#3a3f7a';
    ctx.beginPath(); ctx.moveTo(m.l, m.t + ph + 0.5); ctx.lineTo(m.l + pw, m.t + ph + 0.5); ctx.stroke();
    ctx.fillStyle = '#9aa0d0';
    ctx.fillText('となり合う素数の差', m.l + pw / 2, m.t + ph + 24 * DPR);
    gapGeom = { m, pw, ph, bw };
  }

  function resize() {
    const w = Math.max(1, Math.round(box.clientWidth * DPR)), h = Math.max(1, Math.round(box.clientHeight * DPR));
    if (w === cv.width && h === cv.height) return;
    const first = !cv.dataset.sized;
    cv.width = w; cv.height = h; cv.dataset.sized = '1';
    if (first && !hashLoaded) setHome();
    requestDraw();
  }
  new ResizeObserver(resize).observe(box);

  // ---------------------------------------------------------------- HUD and panel
  function updHud() {
    const [lo, hi] = range();
    let t = `${modeName()}　<b>${fmt(lo)}〜${fmt(hi)}</b>`;
    if (S.mode === 'gaps') {
      t += `<br>素数 <b>${fmt(gaps.total + 1)}</b> 個、差 <b>${fmt(gaps.total)}</b> 回`;
      if (hoverGap >= 0) {
        const g = gaps.cats[hoverGap], v = gaps.counts[g];
        t += `<br>差 <b>${g}</b>：<b>${fmt(v)}</b> 回（${((100 * v) / gaps.total).toFixed(2)}%）`;
      }
    } else if (hover) {
      t += `<br><b>${factor(hover)}</b>`;
      if (S.mode === 'table') t += `<br>${(hover - 1) % S.w + 1} 列目`;
      if (S.mode === 'formula') { const k = ringOf(hover); t += `<br>${k} 周目`; }
      if (S.color === 'div') t += `<br>約数 <b>${divs[hover]}</b> 個`;
      if (S.color === 'pick') { const c = classNames(hover); if (c) t += `<br>${c}`; }
    } else if (S.mode === 'formula' && ring.err) t += `<br>${ring.err}`;
    hud.innerHTML = t;
  }
  const modeName = () => ({ ulam: 'ウラムの螺旋', sacks: 'サックスの螺旋', table: `表（幅 ${S.w}）`, gaps: '間隔の分布', formula: '式の螺旋' })[S.mode];
  // 数 m が並ぶ周（式の螺旋）
  function ringOf(m) { const F = ring.F; let a = 0, b = ring.R; while (a < b) { const c = (a + b + 1) >> 1; if (F[c] <= m) a = c; else b = c - 1; } return a; }
  function li(x) {
    const L = Math.log(x);
    let s = 0.5772156649015329 + Math.log(L), t = 1;
    for (let k = 1; k < 300; k++) { t *= L / k; const d = t / k; s += d; if (d < 1e-13 * s) break; }
    return s;
  }
  function updPanel() {
    for (const b of document.querySelectorAll('#modes button')) b.classList.toggle('on', b.dataset.m === S.mode);
    for (const b of document.querySelectorAll('#colors button')) b.classList.toggle('on', b.dataset.c === S.color);
    for (const b of $('widths').children) b.classList.toggle('on', +b.textContent === S.w);
    $('startRow').hidden = S.mode !== 'ulam';
    $('widthRow').hidden = S.mode !== 'table';
    $('fxRow').hidden = S.mode !== 'formula';
    for (const b of $('shapes').children) b.classList.toggle('on', b.dataset.s === S.shape);
    for (const b of $('fxPresets').children) b.classList.toggle('on', b.dataset.f === S.fx);
    if (document.activeElement !== $('fx')) $('fx').value = S.fx;
    $('fx').classList.toggle('bad', !!ring.err && S.mode === 'formula');
    $('fxMsg').textContent = S.mode === 'formula' ? ring.err : '';
    $('logRow').hidden = S.mode !== 'gaps';
    $('colorBox').hidden = S.mode === 'gaps';
    $('zin').parentElement.hidden = S.mode === 'gaps';
    const [lo, hi] = range();
    $('nOut').textContent = `${fmt(lo)}〜${fmt(hi)}`;
    $('range').value = Math.round((1000 * Math.log(S.N / 100)) / Math.log(NMAX / 100));
    $('start').value = S.start;
    $('width').value = S.w; $('wOut').textContent = S.w;
    $('logY').checked = S.logY;
    // legend
    const key = S.color === 'twin' ? [['twin', '双子素数'], ['prime', 'ほかの素数'], ['comp', 'ほかの数']] : [['prime', '素数'], ['comp', 'ほかの数']];
    $('keyCat').hidden = S.color === 'div' || S.color === 'pick';
    $('keyCat').innerHTML = key.map(([k, l]) => `<span><i style="background:${C[k]}"></i>${l}</span>`).join('');
    $('keyPick').hidden = S.color !== 'pick';
    CLS.forEach((c, i) => $('keyPick').children[i].classList.toggle('on', !!(S.pick & (1 << i))));
    $('keyRamp').hidden = S.color !== 'div';
    if (S.color === 'div') {
      $('ramp').style.background = `linear-gradient(90deg, ${RAMP.map((c) => `rgb(${c})`).join(', ')})`;
      $('rampMax').textContent = `${fmt(dmax)} 個`;
    }
    const N = stats.hi;
    $('stats').innerHTML = `<dt>N</dt><dd>${fmt(N)}</dd><dt>素数の数 π(N)</dt><dd>${fmt(stats.pi)}</dd>` +
      `<dt>N / ln N</dt><dd>${fmt(Math.round(N / Math.log(N)))}</dd><dt>Li(N)</dt><dd>${fmt(Math.round(li(N) - 1.045163780117493))}</dd>` +
      `<dt>双子素数の組</dt><dd>${fmt(stats.twins)}</dd>`;
  }

  // ---------------------------------------------------------------- view
  function setHome() {
    const W = cv.width || 800, H = cv.height || 600;
    if (S.mode === 'ulam') { const side = 2 * Math.ceil((Math.sqrt(S.N) - 1) / 2) + 1; S.x = 0; S.y = 0; S.h = side * Math.max(1, H / W) + 2; }
    else if (S.mode === 'sacks') { const R = Math.sqrt(range()[1]); S.x = 0; S.y = 0; S.h = 2.1 * R * Math.max(1, H / W); }
    else if (S.mode === 'table') { S.h = Math.max(((S.w + 1) * H) / W, 30); S.x = (S.w - 1) / 2; S.y = -S.h / 2 + 0.5; }
    else if (S.mode === 'formula') { buildRing(); const R = ring.F ? ring.R + 1 : 10; S.x = 0; S.y = 0; S.h = 2.1 * R * Math.max(1, H / W); }
  }
  function clampH(h) { return Math.min(5e4, Math.max(3, h)); }
  const devXY = (e) => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left) * DPR, (e.clientY - r.top) * DPR]; };
  function toWorld(px, py) { const s = S.h / cv.height; return [S.x + (px - cv.width / 2) * s, S.y - (py - cv.height / 2) * s]; }
  function zoomAt(px, py, f, qx = px, qy = py) {
    if (S.mode === 'gaps') return;
    const [wx, wy] = toWorld(px, py);
    S.h = clampH(S.h * f);
    const s = S.h / cv.height;
    S.x = wx - (qx - cv.width / 2) * s;
    S.y = wy + (qy - cv.height / 2) * s;
    requestDraw();
  }
  function pan(dx, dy) { if (S.mode === 'gaps') return; const s = S.h / cv.height; S.x -= dx * s; S.y += dy * s; requestDraw(); }
  function pick(px, py) {
    if (S.mode === 'gaps') {
      const g = gapGeom;
      const k = g ? Math.floor((px - g.m.l) / g.bw) : -1;
      hoverGap = g && py >= g.m.t && py <= g.m.t + g.ph && k >= 0 && k < gaps.cats.length ? k : -1;
      requestDraw();
      return;
    }
    const [x, y] = toWorld(px, py);
    let n = 0;
    if (S.mode === 'sacks') {
      const r = Math.hypot(x, y), hi = range()[1];
      let best = 0.5;
      for (let m = Math.max(1, Math.floor((r - 1) * (r - 1))); m <= Math.min(hi, Math.ceil((r + 1) * (r + 1))); m++) {
        const q = Math.sqrt(m), t = 2 * Math.PI * q, d = Math.hypot(q * Math.cos(t) - x, q * Math.sin(t) - y);
        if (d < best) { best = d; n = m; }
      }
    } else if (S.mode === 'formula') {
      // 半径 = 周 k + t なので、近くの周で同じ割合 t の数を調べる
      if (ring.F) {
        const [t, r] = ringTR(x, y), [lo, hi] = range(), F = ring.F;
        let best = 0.5;
        for (let k = Math.max(0, Math.floor(r - t) - 1); k <= Math.min(ring.R, Math.floor(r - t) + 1); k++) {
          const m0 = F[k] + Math.round(t * (F[k + 1] - F[k]));
          for (const m of [m0 - 1, m0, m0 + 1, F[k], F[k + 1] - 1]) {   // 周の始めと終わりは右の境目をまたぐ分
            if (m < Math.max(lo, F[k]) || m > Math.min(hi, F[k + 1] - 1)) continue;
            const [px, py] = ringXY(k, m), d = Math.hypot(px - x, py - y);
            if (d < best) { best = d; n = m; }
          }
        }
      }
    } else n = cellNumber(Math.round(x), Math.round(y));
    hover = n || null;
    updHud();
  }

  const ptrs = new Map();
  cv.addEventListener('pointerdown', (e) => {
    cv.setPointerCapture(e.pointerId);
    const q = devXY(e);
    ptrs.set(e.pointerId, q);
    cv.classList.add('drag');
    if (e.pointerType !== 'mouse') pick(q[0], q[1]);
  });
  cv.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId), q = devXY(e);
    if (!p) { if (e.pointerType === 'mouse') pick(q[0], q[1]); return; }
    if (ptrs.size === 1) pan(q[0] - p[0], q[1] - p[1]);
    else if (ptrs.size === 2) {
      const o = [...ptrs.values()].find((v) => v !== p);
      const m0 = [(p[0] + o[0]) / 2, (p[1] + o[1]) / 2], m1 = [(q[0] + o[0]) / 2, (q[1] + o[1]) / 2];
      const d0 = Math.hypot(p[0] - o[0], p[1] - o[1]), d1 = Math.hypot(q[0] - o[0], q[1] - o[1]);
      if (d0 > 0 && d1 > 0) zoomAt(m0[0], m0[1], d0 / d1, m1[0], m1[1]);
    }
    p[0] = q[0]; p[1] = q[1];
  });
  const endPtr = (e) => { ptrs.delete(e.pointerId); if (!ptrs.size) cv.classList.remove('drag'); };
  cv.addEventListener('pointerup', endPtr);
  cv.addEventListener('pointercancel', endPtr);
  cv.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') { hover = null; if (hoverGap >= 0) { hoverGap = -1; requestDraw(); } else updHud(); } });
  cv.addEventListener('wheel', (e) => {
    e.preventDefault();
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    const [px, py] = devXY(e);
    zoomAt(px, py, Math.exp(Math.max(-300, Math.min(300, dy)) * 0.002));
  }, { passive: false });
  cv.addEventListener('dblclick', (e) => { const [px, py] = devXY(e); zoomAt(px, py, e.shiftKey ? 2 : 0.5); });

  // ---------------------------------------------------------------- controls
  for (const b of document.querySelectorAll('#modes button')) b.addEventListener('click', () => { S.mode = b.dataset.m; hover = null; hoverGap = -1; setHome(); rebuild(); b.blur(); });
  for (const b of document.querySelectorAll('#colors button')) b.addEventListener('click', () => { S.color = b.dataset.c; rebuild(); b.blur(); });
  // 選んだ数: 種類のボタンで色を付ける・外す
  $('keyPick').innerHTML = CLS.map((c, i) => `<button data-i="${i}"><i style="background:${c.col}"></i>${c.label}</button>`).join('') + `<span><i style="background:${C.comp}"></i>ほかの数</span>`;
  for (const b of $('keyPick').querySelectorAll('button')) b.addEventListener('click', () => { S.pick ^= 1 << +b.dataset.i; rebuild(); b.blur(); });
  // 式の螺旋: 右の数の式（入力のたびに読む）、形、式の例
  let fxTimer = 0;
  $('fx').addEventListener('input', (e) => {
    clearTimeout(fxTimer);
    fxTimer = setTimeout(() => { S.fx = e.target.value.trim(); hover = null; setHome(); rebuild(); }, 300);
  });
  for (const b of $('shapes').children) b.addEventListener('click', () => { S.shape = b.dataset.s; hover = null; updPanel(); requestDraw(); b.blur(); });
  for (const b of $('fxPresets').children) b.addEventListener('click', () => { S.fx = b.dataset.f; $('fx').value = S.fx; hover = null; setHome(); rebuild(); b.blur(); });
  const sig2 = (x) => { const p = Math.pow(10, Math.floor(Math.log10(x)) - 1); return Math.round(x / p) * p; };
  let rTimer = 0;
  $('range').addEventListener('input', (e) => {
    S.N = Math.min(NMAX, sig2(100 * Math.pow(NMAX / 100, +e.target.value / 1000)));
    const [lo, hi] = range();
    $('nOut').textContent = `${fmt(lo)}〜${fmt(hi)}`;
    clearTimeout(rTimer);
    rTimer = setTimeout(() => { setHome(); rebuild(); }, 120);
  });
  $('start').addEventListener('change', (e) => {
    const v = Math.round(+e.target.value);
    S.start = Number.isFinite(v) ? Math.min(SMAX, Math.max(1, v)) : 1;
    rebuild();
  });
  const setWidth = (w) => { S.w = w; setHome(); rebuild(); };
  $('width').addEventListener('input', (e) => { $('wOut').textContent = e.target.value; clearTimeout(rTimer); rTimer = setTimeout(() => setWidth(+e.target.value), 80); });
  for (const b of $('widths').children) b.addEventListener('click', () => { setWidth(+b.textContent); b.blur(); });
  $('logY').addEventListener('change', (e) => { S.logY = e.target.checked; requestDraw(); e.target.blur(); });

  for (const b of document.querySelectorAll('.tabs button')) {
    b.addEventListener('click', () => {
      for (const o of document.querySelectorAll('.tabs button')) o.classList.toggle('on', o === b);
      $('tab-set').hidden = b.dataset.tab !== 'set';
      $('tab-words').hidden = b.dataset.tab !== 'words';
      b.blur();
    });
  }
  function setPanel(on) { panel.hidden = !on; $('show').hidden = on; document.body.classList.toggle('nopanel', !on); }
  const click = (id, fn) => $(id).addEventListener('click', (e) => { fn(); e.currentTarget.blur(); });
  click('zin', () => zoomAt(cv.width / 2, cv.height / 2, 0.5));
  click('zout', () => zoomAt(cv.width / 2, cv.height / 2, 2));
  click('home', () => { setHome(); requestDraw(); });
  click('hide', () => setPanel(false));
  click('show', () => setPanel(true));
  click('save', () => {
    cv.toBlob((b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = 'primes.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  });
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && (e.target.type === 'text' || e.target.type === 'number')) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target.type === 'range' && e.key.startsWith('Arrow')) return;
    const w = cv.width, h = cv.height;
    switch (e.key) {
      case '+': case '=': case ';': zoomAt(w / 2, h / 2, 0.5); break;
      case '-': case '_': zoomAt(w / 2, h / 2, 2); break;
      case 'ArrowLeft': pan(0.1 * w, 0); break;
      case 'ArrowRight': pan(-0.1 * w, 0); break;
      case 'ArrowUp': pan(0, 0.1 * h); break;
      case 'ArrowDown': pan(0, -0.1 * h); break;
      case '0': setHome(); requestDraw(); break;
      case 'h': case 'H': setPanel(panel.hidden); break;
      default: return;
    }
    e.preventDefault();
  });

  // ---------------------------------------------------------------- state in the URL
  let hashTimer = 0, hashLoaded = false;
  function saveHashSoon() {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => {
      const q = { m: S.mode, n: S.N, c: S.color, x: +S.x.toFixed(3), y: +S.y.toFixed(3), h: +S.h.toFixed(3) };
      if (S.mode === 'ulam') q.s = S.start;
      if (S.mode === 'table') q.w = S.w;
      if (S.mode === 'gaps') q.l = S.logY ? 1 : 0;
      if (S.mode === 'formula') { q.f = S.fx; q.sh = S.shape; }
      if (S.color === 'pick') q.k = S.pick;
      history.replaceState(null, '', '#' + new URLSearchParams(q).toString());
    }, 400);
  }
  (function loadHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (!q.get('m')) return;
    const num = (k, d, a, b) => { const v = parseFloat(q.get(k)); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
    if (['ulam', 'sacks', 'table', 'gaps', 'formula'].includes(q.get('m'))) S.mode = q.get('m');
    if (['prime', 'twin', 'div', 'pick'].includes(q.get('c'))) S.color = q.get('c');
    if (q.get('f')) S.fx = q.get('f').slice(0, 200);
    if (['circle', 'square'].includes(q.get('sh'))) S.shape = q.get('sh');
    S.pick = Math.round(num('k', ALLCLS, 0, ALLCLS));
    S.N = Math.round(num('n', S.N, 100, NMAX));
    S.start = Math.round(num('s', 1, 1, SMAX));
    S.w = Math.round(num('w', S.w, 2, 240));
    S.logY = q.get('l') === '1';
    S.x = num('x', 0, -1e6, 1e6); S.y = num('y', 0, -1e6, 1e6); S.h = num('h', 300, 3, 5e4);
    hashLoaded = true;
  })();

  rebuild();
  resize();
})();
