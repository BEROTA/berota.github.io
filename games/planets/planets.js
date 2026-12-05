(() => {
  'use strict';

  // ---- fixed constants ----
  const DT = 0.005;            // time step
  const SOFT2 = 15 * 15;       // gravitational softening^2
  const SUN0 = 150000;         // reference star mass
  const RS = 35;               // radius of a SUN0 star; particles inside a star's radius are swallowed
  const CORE_R = 10;           // capture radius of the neutron star left by a supernova
  const TRAIL_MASS = 100;      // bodies at least this heavy can get a trail and a label
  // a trail point every 3rd frame, 200 points: the same 600-frame span with a third of the points
  const TRAIL_EVERY = 3, TRAIL_LEN = 200;
  const FLASH_LIFE = 15;       // frames
  const MAX_FLASHES = 400;
  const TAU = Math.PI * 2;
  const PART = 0, STAR = 1, CORE = 2, PRE = 3;   // kinds of body; stars of any kind sit at the front of the arrays

  // ---- parameters shown in the panel ----
  // group 'init': used when the system is (re)built; 'live' and 'wind': read every step
  // modes: 惑星形成 'disk', 超新星爆発 'sn'; notSolar: hidden for the solar-system preset
  const pct = (v) => Math.round(v * 100) + '%';
  const PARAMS = [
    { key: 'n',       label: '粒子の数',       min: 100,   max: 3000,   step: 100,   def: 2000,   group: 'init', modes: 'disk sn' },
    { key: 'sunMass', label: '恒星の質量',     min: 20000, max: 400000, step: 10000, def: 150000, group: 'init', modes: 'disk', notSolar: true },
    { key: 'disk',    label: '円盤の半径',     min: 500,   max: 4000,   step: 100,   def: 2000,   group: 'init', modes: 'disk', notSolar: true },
    { key: 'conc',    label: '中心への集中',   min: 0,     max: 1.9,    step: 0.1,   def: 0.8,    group: 'init', modes: 'disk', notSolar: true },
    { key: 'jitter',  label: '速度のばらつき', min: 0,     max: 300,    step: 10,    def: 50,     group: 'init', modes: 'disk', notSolar: true },
    { key: 'massMax', label: '粒子の最大質量', min: 1,     max: 200,    step: 1,     def: 40,     group: 'init', modes: 'disk', notSolar: true },
    { key: 'snMass',  label: '星の質量',       min: 50000, max: 400000, step: 10000, def: 200000, group: 'init', modes: 'sn' },
    { key: 'snR',     label: '星の半径',       min: 100,   max: 600,    step: 10,    def: 300,    group: 'init', modes: 'sn' },
    { key: 'core',    label: '核の質量',       min: 0.05,  max: 0.5,    step: 0.01,  def: 0.15,   group: 'init', modes: 'sn', fmt: (v) => '全体の ' + pct(v) },
    { key: 'vexp',    label: '爆発の速さ',     min: 0.3,   max: 2,      step: 0.05,  def: 1.2,    group: 'init', modes: 'sn', fmt: (v) => '脱出速度の ' + v.toFixed(2) + ' 倍' },
    { key: 'rot',     label: '自転の速さ',     min: 0,     max: 1,      step: 0.05,  def: 0.5,    group: 'init', modes: 'sn', fmt: (v) => '臨界回転の ' + pct(v) },
    { key: 'g',       label: '重力の強さ',     min: 20,    max: 800,    step: 10,    def: 200,    group: 'live', modes: 'disk sn' },
    { key: 'rc',      label: '合体する距離',   min: 1,     max: 20,     step: 1,     def: 3,      group: 'live', modes: 'disk sn' },
    { key: 'bounce',  label: '跳ね返る確率',   min: 0,     max: 1,      step: 0.05,  def: 0.3,    group: 'live', modes: 'disk sn' },
    { key: 'speed',   label: '再生速度',       min: 1,     max: 6,      step: 1,     def: 2,      group: 'live', modes: 'disk sn' },
    // wind amount: particles per step on a squared slider, fine near zero
    { key: 'wind',    label: '量',             min: 0,     max: 2,      curve: 2,    def: 0,      group: 'wind', modes: 'disk', fmt: (v) => v === 0 ? '0' : v.toPrecision(2) },
    { key: 'windV',   label: '速さ',           min: 0.5,   max: 3,      step: 0.05,  def: 1.4,    group: 'wind', modes: 'disk', fmt: (v) => '脱出速度の ' + v.toFixed(2) + ' 倍' },
    { key: 'windM',   label: '粒子の質量',     min: 0.1,   max: 5,      step: 0.1,   def: 1,      group: 'wind', modes: 'disk' },
  ];

  const PRESETS = {
    disk: [
      { name: 'デフォルト', v: {} },
      { name: '跳ね返りなし', v: { n: 1500, jitter: 20, rc: 10, bounce: 0 } },
      { name: '跳ね返り多め', v: { jitter: 250, bounce: 0.6 } },
      { name: '恒星風', v: { n: 1500, wind: 2 } },
      { name: '連星系', v: { sys: 'binary' } },
      { name: '3体星系', v: { sys: 'triple' } },
      { name: '太陽系', v: { sys: 'solar', n: 800 } },
    ],
    sn: [
      { name: 'デフォルト', v: {} },
      { name: '自転なし', v: { rot: 0 } },
      { name: '高速自転', v: { rot: 0.9 } },
    ],
  };

  // name, semi-major axis [AU], mass [Earth masses], eccentricity
  const PLANETS = [
    ['水星', 0.387, 0.055, 0.206], ['金星', 0.723, 0.815, 0.007], ['地球', 1, 1, 0.017], ['火星', 1.524, 0.107, 0.093],
    ['木星', 5.203, 317.8, 0.049], ['土星', 9.537, 95.2, 0.057], ['天王星', 19.19, 14.5, 0.046], ['海王星', 30.07, 17.1, 0.009],
  ];
  const AU = 250, EARTH = 1 / 332946;

  const P = { sys: 'single' };     // sys: single, binary, triple, solar
  for (const d of PARAMS) P[d.key] = d.def;
  let mode = 'disk';
  const presetOn = { disk: 0, sn: 0 };

  // ---- body state ----
  let cap = 0, n = 0, NS = 0;  // NS = number of stars at the front
  let X, Y, VX, VY, AX, AY, M, RAD, KD, BK;
  let T = [], NM = [];         // trail point lists (x0, y0, x1, y1, ...), names
  let flashes = [], shock = null;
  let stats = null;
  let windAcc = 0, viewR = 2000, cullR2 = 0, cullView = 5000, frameNo = 0;
  let cx0 = 0, cy0 = 0, cvx = 0, cvy = 0;      // centre of the stars: position and velocity
  let spin = 0, omega = 0;     // star before the supernova: rotation angle and angular speed
  let started = false, running = false, dirty = true;
  const show = { label: true, trail: true, vec: false };

  function alloc(c, keep) {
    const grow = (a, Ctor) => {
      const b = new (Ctor || Float64Array)(c);
      if (keep && a) b.set(a.subarray(0, Math.min(a.length, c)));
      return b;
    };
    X = grow(X); Y = grow(Y); VX = grow(VX); VY = grow(VY);
    AX = grow(AX); AY = grow(AY); M = grow(M); RAD = grow(RAD);
    KD = grow(KD, Uint8Array);
    BK = new Uint8Array(c);
    for (let i = T.length; i < c; i++) { T.push(null); NM.push(null); }
    cap = c;
  }

  function add(x, y, vx, vy, m, kind, r) {
    if (n >= cap) alloc(cap * 2, true);
    const i = n++;
    X[i] = x; Y[i] = y; VX[i] = vx; VY[i] = vy; M[i] = m; KD[i] = kind; RAD[i] = r || 0;
    AX[i] = 0; AY[i] = 0; T[i] = null; NM[i] = null;
    return i;
  }

  const starR = (m) => Math.max(12, RS * Math.cbrt(m / SUN0));
  const vcirc = (mu, r) => Math.sqrt(P.g * mu * r * r / Math.pow(r * r + SOFT2, 1.5));

  // ---- build the initial system ----
  function build() {
    const N = P.n | 0;
    T = []; NM = [];
    alloc(N + 1 + 256, false);
    n = 0;
    flashes = []; shock = null; windAcc = 0; frameNo = 0;
    let outer = 0;
    if (mode === 'sn') buildStar();
    else if (P.sys === 'solar') outer = buildSolar();
    else outer = buildDisk();

    // centre-of-mass frame
    let mt = 0, px = 0, py = 0, sx = 0, sy = 0;
    for (let i = 0; i < n; i++) { mt += M[i]; px += M[i] * VX[i]; py += M[i] * VY[i]; sx += M[i] * X[i]; sy += M[i] * Y[i]; }
    for (let i = 0; i < n; i++) { VX[i] -= px / mt; VY[i] -= py / mt; X[i] -= sx / mt; Y[i] -= sy / mt; }
    NS = 0;
    while (NS < n && KD[NS] !== PART) NS++;

    computeAccel();
    updateMarkMass();
    centre();
    cullR2 = Math.pow(Math.max(5000, 2.5 * viewR, 1.3 * outer), 2);
    cullView = 2.4 * viewR;
    stats = { merges: 0, swallowed: 0, lost: 0, steps: 0 };
    started = false;
    running = false;
    clearCanvas();
    dirty = true;
    updateButtons();
    setInitPending(false);
    if (hud) updateHud();
  }

  // one, two or three stars with a disk of particles; returns the radius of the outermost star
  function buildDisk() {
    const Ms = P.sunMass, N = P.n | 0;
    let rIn = RS * 1.5, mIn = Ms, outer = 0;
    if (P.sys === 'single') {
      add(0, 0, 0, 0, Ms, STAR, starR(Ms));
    } else {
      // inner pair on a circular orbit; the disk starts outside 2.5 separations, where orbits are stable
      const a = Math.max(150, 0.12 * P.disk);
      const f = P.sys === 'binary' ? [0.55, 0.45] : [0.42, 0.36];
      const m1 = Ms * f[0], m2 = Ms * f[1], mu = m1 + m2, v = vcirc(mu, a);
      add(-a * m2 / mu, 0, 0, -v * m2 / mu, m1, STAR, starR(m1));
      add(a * m1 / mu, 0, 0, v * m1 / mu, m2, STAR, starR(m2));
      rIn = 2.5 * a;
      mIn = mu;
      if (P.sys === 'triple') {
        // third star on a wide orbit around the pair and its disk
        const m3 = Ms - mu, D = 1.6 * P.disk, vD = vcirc(Ms + N * (1 + P.massMax) / 2, D);
        add(0, D, -vD, 0, m3, STAR, starR(m3));
        outer = D;
      }
    }
    const k = Math.min(1.9, Math.max(0, P.conc));
    const rmax = Math.max(P.disk, rIn + 1);
    const first = n, R = [];
    for (let q = 0; q < N; q++) {
      // surface density ~ r^-k
      const r = rIn + (rmax - rIn) * Math.pow(Math.random(), 1 / (2 - k));
      const th = Math.random() * TAU;
      add(r * Math.cos(th), r * Math.sin(th), 0, 0, 1 + Math.floor(Math.random() * P.massMax), PART);
      R.push(r);
    }
    // circular speed from the stars inside plus the disk mass inside r, with softening
    const order = R.map((r, q) => q).sort((a, b) => R[a] - R[b]);
    let menc = mIn;
    for (const q of order) {
      const i = first + q, r = R[q], v = vcirc(menc, r);
      VX[i] = -Y[i] / r * v + (Math.random() * 2 - 1) * P.jitter;
      VY[i] = X[i] / r * v + (Math.random() * 2 - 1) * P.jitter;
      menc += M[i];
    }
    viewR = Math.max(P.disk, outer);
    return outer;
  }

  // the Sun, eight planets at their real distances and mass ratios, and an asteroid belt
  function buildSolar() {
    const Ms = SUN0;
    add(0, 0, 0, 0, Ms, STAR, RS);
    let outer = 0;
    for (const [name, a, me, e] of PLANETS) {
      const r = a * AU * (1 - e), th = Math.random() * TAU, c = Math.cos(th), s = Math.sin(th);
      const v = Math.sqrt(P.g * Ms * (1 + e) / r);     // speed at perihelion
      NM[add(r * c, r * s, -s * v, c * v, Ms * me * EARTH, PART)] = name;
      outer = Math.max(outer, a * AU * (1 + e));
    }
    for (let q = 0; q < (P.n | 0); q++) {
      const r = (2.1 + 1.2 * Math.random()) * AU, th = Math.random() * TAU, c = Math.cos(th), s = Math.sin(th);
      const v = vcirc(Ms, r) * (1 + 0.03 * (Math.random() * 2 - 1));
      add(r * c, r * s, -s * v, c * v, 0.01, PART);
    }
    viewR = 1500;
    return outer;
  }

  // a single heavy rotating star; it explodes on the first step
  function buildStar() {
    const M0 = P.snMass, R = P.snR;
    add(0, 0, 0, 0, M0, PRE, R);
    omega = P.rot * Math.sqrt(P.g * M0 / (R * R * R));   // rot = 1: equator in circular orbit
    spin = 0;
    viewR = R * 6;
  }

  // random points in a disc of radius R, no two closer than 0.7 of the mean spacing
  function scatter(N, R) {
    const d = 0.7 * R * Math.sqrt(Math.PI / N), cs = d / Math.SQRT2, G = Math.ceil(2 * R / cs) + 1;
    const grid = new Int32Array(G * G).fill(-1), xs = new Float64Array(N), ys = new Float64Array(N);
    for (let q = 0; q < N; q++) {
      let x = 0, y = 0, gx = 0, gy = 0;
      for (let t = 0; t < 30; t++) {
        const r = R * Math.sqrt(Math.random()), th = Math.random() * TAU;
        x = r * Math.cos(th); y = r * Math.sin(th);
        gx = Math.floor((x + R) / cs); gy = Math.floor((y + R) / cs);
        let ok = true;
        for (let a = Math.max(0, gx - 2); a <= Math.min(G - 1, gx + 2) && ok; a++) {
          for (let b = Math.max(0, gy - 2); b <= Math.min(G - 1, gy + 2) && ok; b++) {
            const k = grid[a * G + b];
            if (k >= 0 && (xs[k] - x) ** 2 + (ys[k] - y) ** 2 < d * d) ok = false;
          }
        }
        if (ok) break;
      }
      xs[q] = x; ys[q] = y;
      if (grid[gx * G + gy] < 0) grid[gx * G + gy] = q;
    }
    return [xs, ys];
  }

  // the star becomes a neutron star; the rest flies out with homologous expansion (velocity = r * vmax / R)
  // plus the rotation the star had, so the ejecta carry its angular momentum I * omega.
  // No random motion: in this flow every pair of neighbours moves apart, so nothing collides at the explosion
  function explode() {
    const M0 = M[0], R = RAD[0], N = P.n | 0;
    const mc = M0 * P.core, m = (M0 - mc) / N;
    const vmax = P.vexp * Math.sqrt(2 * P.g * M0 / R), hub = vmax / R;
    const x0 = X[0], y0 = Y[0], vx0 = VX[0], vy0 = VY[0];
    M[0] = mc; KD[0] = CORE; RAD[0] = CORE_R;
    const [xs, ys] = scatter(N, R);
    let px = 0, py = 0;
    for (let q = 0; q < N; q++) {
      const x = xs[q], y = ys[q], vx = x * hub - y * omega, vy = y * hub + x * omega;
      add(x0 + x, y0 + y, vx0 + vx, vy0 + vy, m, PART);
      px += m * vx;
      py += m * vy;
    }
    VX[0] = vx0 - px / mc;      // recoil of the core: total momentum unchanged
    VY[0] = vy0 - py / mc;
    computeAccel();
    shock = { r: R, v: vmax };
  }

  // ---- gravity: direct O(N^2) sum ----
  function computeAccel() {
    AX.fill(0, 0, n);
    AY.fill(0, 0, n);
    for (let i = 0; i < n; i++) forcesOn(i, X, Y, M, AX, AY, n, P.g, SOFT2);
  }

  // Force between body i and every j > i, applied to both (Newton's third law).
  // Uses only its arguments and has no branch in the inner loop: a branch there made it ~3.7x slower.
  function forcesOn(i, x, y, m, ax, ay, cnt, g, soft2) {
    const xi = x[i], yi = y[i], mi = m[i];
    let axi = 0, ayi = 0;
    for (let j = i + 1; j < cnt; j++) {
      const dx = x[j] - xi, dy = y[j] - yi;
      const r2 = dx * dx + dy * dy + soft2, inv = g / (r2 * Math.sqrt(r2));
      const fx = dx * inv, fy = dy * inv, mj = m[j];
      axi += fx * mj;
      ayi += fy * mj;
      ax[j] -= fx * mi;
      ay[j] -= fy * mi;
    }
    ax[i] += axi;
    ay[i] += ayi;
  }

  // ---- close encounters: stars by a direct check, particle pairs with a spatial hash ----
  const sunBuf = new Int32Array(16384), pairBuf = new Int32Array(32768);
  let sunCount = 0, pairCount = 0;
  let gridHead = new Int32Array(0), gridNext = new Int32Array(0), CX = new Int32Array(0), CY = new Int32Array(0);
  const cellHash = (cx, cy) => Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663);

  function findEncounters() {
    let sc = 0;
    const smax = sunBuf.length - 2;
    for (let s = 0; s < NS; s++) {
      const xs = X[s], ys = Y[s], r2 = RAD[s] * RAD[s];
      for (let j = NS; j < n; j++) {
        const dx = X[j] - xs, dy = Y[j] - ys;
        if (dx * dx + dy * dy < r2 && sc < smax) { sunBuf[sc++] = s; sunBuf[sc++] = j; }
      }
    }
    sunCount = sc;

    const cs = P.rc, rc2 = cs * cs;
    let size = 1024;
    while (size < n * 2) size <<= 1;
    if (gridHead.length !== size) gridHead = new Int32Array(size);
    if (gridNext.length < cap) { gridNext = new Int32Array(cap); CX = new Int32Array(cap); CY = new Int32Array(cap); }
    const head = gridHead, next = gridNext, mask = size - 1;
    head.fill(-1);
    for (let i = NS; i < n; i++) {
      const cx = Math.floor(X[i] / cs), cy = Math.floor(Y[i] / cs), h = cellHash(cx, cy) & mask;
      CX[i] = cx; CY[i] = cy;
      next[i] = head[h];
      head[h] = i;
    }
    let pc = 0;
    const pmax = pairBuf.length - 2;
    for (let i = NS; i < n; i++) {
      const cx = CX[i], cy = CY[i], xi = X[i], yi = Y[i];
      for (let ox = -1; ox <= 1; ox++) {
        for (let oy = -1; oy <= 1; oy++) {
          for (let j = head[cellHash(cx + ox, cy + oy) & mask]; j !== -1; j = next[j]) {
            if (j <= i) continue;
            const dx = X[j] - xi, dy = Y[j] - yi;
            if (dx * dx + dy * dy < rc2 && pc < pmax) { pairBuf[pc++] = i; pairBuf[pc++] = j; }
          }
        }
      }
    }
    pairCount = pc;
  }

  // ---- one time step: kick-drift-kick leapfrog, acceleration computed once ----
  function step() {
    if (KD[0] === PRE) explode();
    const h = DT * 0.5;
    for (let i = 0; i < n; i++) {
      VX[i] += AX[i] * h;
      VY[i] += AY[i] * h;
      X[i] += VX[i] * DT;
      Y[i] += VY[i] * DT;
    }
    computeAccel();
    for (let i = 0; i < n; i++) {
      VX[i] += AX[i] * h;
      VY[i] += AY[i] * h;
    }
    findEncounters();
    collide();
    emitWind();
    cullFar();
    compact();
    if (shock && (shock.r += shock.v * DT) > viewR * 1.5) shock = null;
    stats.steps++;
  }

  function addFlash(x, y) {
    if (flashes.length < MAX_FLASHES) flashes.push({ x, y, t: FLASH_LIFE });
  }

  // j is absorbed into i; momentum and centre of mass conserved
  function mergeInto(i, j) {
    const mi = M[i], mj = M[j], m = mi + mj, a = mi / m, b = mj / m;
    X[i] = X[i] * a + X[j] * b;
    Y[i] = Y[i] * a + Y[j] * b;
    VX[i] = VX[i] * a + VX[j] * b;
    VY[i] = VY[i] * a + VY[j] * b;
    AX[i] = AX[i] * a + AX[j] * b;
    AY[i] = AY[i] * a + AY[j] * b;
    if (i >= NS) {
      if (mj > mi) T[i] = T[j];
      if (NM[j] && (!NM[i] || mj > mi)) NM[i] = NM[j];
    }
    T[j] = null;
    NM[j] = null;
    M[i] = m;
    M[j] = 0;
    addFlash(X[i], Y[i]);
  }

  function bounce(i, j, nx, ny, rr) {
    const mi = M[i], mj = M[j], m = mi + mj;
    const v1 = VX[i] * nx + VY[i] * ny, v2 = VX[j] * nx + VY[j] * ny;
    const v1p = ((mi - mj) * v1 + 2 * mj * v2) / m;
    const v2p = ((mj - mi) * v2 + 2 * mi * v1) / m;
    VX[i] += (v1p - v1) * nx; VY[i] += (v1p - v1) * ny;
    VX[j] += (v2p - v2) * nx; VY[j] += (v2p - v2) * ny;
    const overlap = P.rc - rr;
    if (overlap > 0) {
      X[i] -= nx * overlap * mj / m; Y[i] -= ny * overlap * mj / m;
      X[j] += nx * overlap * mi / m; Y[j] += ny * overlap * mi / m;
    }
    addFlash((X[i] + X[j]) / 2, (Y[i] + Y[j]) / 2);
  }

  function collide() {
    // stars touching each other merge; the heavier keeps its place
    for (let s = 0; s < NS; s++) {
      for (let t = s + 1; t < NS; t++) {
        if (M[s] === 0 || M[t] === 0) continue;
        const dx = X[t] - X[s], dy = Y[t] - Y[s], rr = RAD[s] + RAD[t];
        if (dx * dx + dy * dy >= rr * rr) continue;
        const a = M[s] >= M[t] ? s : t, b = a === s ? t : s;
        RAD[a] = Math.cbrt(RAD[a] ** 3 + RAD[b] ** 3);
        mergeInto(a, b);
      }
    }
    for (let k = 0; k < sunCount; k += 2) {
      const s = sunBuf[k], j = sunBuf[k + 1];
      if (M[s] > 0 && M[j] > 0) { mergeInto(s, j); stats.swallowed++; }
    }
    for (let k = 0; k < pairCount; k += 2) {
      const i = pairBuf[k], j = pairBuf[k + 1];
      if (M[i] === 0 || M[j] === 0) continue;
      const dx = X[j] - X[i], dy = Y[j] - Y[i], rr = Math.sqrt(dx * dx + dy * dy);
      if (rr >= P.rc) continue;                 // moved apart after an earlier merge
      if (rr > 1e-9) {
        const nx = dx / rr, ny = dy / rr;
        if ((VX[j] - VX[i]) * nx + (VY[j] - VY[i]) * ny > 0) continue;   // already separating
        if (Math.random() < P.bounce) { bounce(i, j, nx, ny, rr); continue; }
      }
      mergeInto(i, j);
      stats.merges++;
    }
  }

  // stars throw off small particles and recoil; a star is picked in proportion to its mass
  function emitWind() {
    if (P.wind <= 0) { windAcc = 0; return; }
    windAcc += P.wind;
    while (windAcc >= 1) {
      windAcc -= 1;
      let mt = 0;
      for (let s = 0; s < NS; s++) if (KD[s] === STAR) mt += M[s];
      let pick = Math.random() * mt, s = 0;
      for (; s < NS; s++) if (KD[s] === STAR && (pick -= M[s]) <= 0) break;
      const mw = P.windM;
      if (s >= NS || M[s] <= mw * 2) { windAcc = 0; break; }
      const ang = Math.random() * TAU, ux = Math.cos(ang), uy = Math.sin(ang);
      const r = RAD[s] * 1.2, r2 = r * r + SOFT2;
      const vesc = Math.sqrt(2 * P.g * M[s] / Math.sqrt(r2));
      const sp = P.windV * vesc * (1 + 0.45 * (Math.random() * 2 - 1));
      const i = add(X[s] + ux * r, Y[s] + uy * r, VX[s] + ux * sp, VY[s] + uy * sp, mw, PART);
      const a = P.g * M[s] * r / (r2 * Math.sqrt(r2));
      AX[i] = AX[s] - ux * a;
      AY[i] = AY[s] - uy * a;
      const m0 = M[s] - mw;
      VX[s] = (M[s] * VX[s] - mw * VX[i]) / m0;
      VY[s] = (M[s] * VY[s] - mw * VY[i]) / m0;
      M[s] = m0;
      addFlash(X[i], Y[i]);
    }
  }

  function centre() {
    let m = 0, x = 0, y = 0, vx = 0, vy = 0;
    for (let i = 0; i < NS; i++) { m += M[i]; x += M[i] * X[i]; y += M[i] * Y[i]; vx += M[i] * VX[i]; vy += M[i] * VY[i]; }
    if (m > 0) { cx0 = x / m; cy0 = y / m; cvx = vx / m; cvy = vy / m; }
  }

  // a particle off the screen is removed past the hard limit, or at once if even the total mass cannot hold it
  function cullFar() {
    centre();
    let mt = 0;
    for (let i = 0; i < n; i++) mt += M[i];
    const gm = P.g * mt, rv2 = cullView * cullView;
    for (let i = NS; i < n; i++) {
      if (M[i] === 0) continue;
      const dx = X[i] - cx0, dy = Y[i] - cy0, d2 = dx * dx + dy * dy;
      if (d2 < rv2) continue;
      const vx = VX[i] - cvx, vy = VY[i] - cvy;
      if (d2 > cullR2 || 0.5 * (vx * vx + vy * vy) * Math.sqrt(d2) > gm) { M[i] = 0; T[i] = null; NM[i] = null; stats.lost++; }
    }
  }

  // drop removed bodies; stars stay in front and in order
  function compact() {
    let w = 0, ns = 0;
    for (let r = 0; r < n; r++) {
      if (M[r] === 0) continue;
      if (r < NS) ns++;
      if (w !== r) {
        X[w] = X[r]; Y[w] = Y[r]; VX[w] = VX[r]; VY[w] = VY[r];
        AX[w] = AX[r]; AY[w] = AY[r]; M[w] = M[r]; RAD[w] = RAD[r]; KD[w] = KD[r];
        T[w] = T[r]; NM[w] = NM[r];
      }
      w++;
    }
    for (let k = w; k < n; k++) { T[k] = null; NM[k] = null; M[k] = 0; }
    n = w;
    NS = ns;
  }

  // trails and labels only for the TOP_K heaviest bodies (all bodies >= 100 cluttered the view), plus named planets
  const TOP_K = 10;
  let markMass = TRAIL_MASS;
  function updateMarkMass() {
    const top = [];
    for (let i = NS; i < n; i++) {
      const m = M[i];
      if (m < TRAIL_MASS || (top.length === TOP_K && m <= top[TOP_K - 1])) continue;
      let k = top.length < TOP_K ? top.length : TOP_K - 1;
      while (k > 0 && top[k - 1] < m) { top[k] = top[k - 1]; k--; }
      top[k] = m;
    }
    markMass = top.length === TOP_K ? top[TOP_K - 1] : TRAIL_MASS;
  }

  // bodies of equal mass at the threshold are cut at TOP_K, so ties cannot flood the view
  const marked = (i, count) => NM[i] || (M[i] >= markMass && count < TOP_K);

  function recordTrails() {
    updateMarkMass();
    let count = 0;
    for (let i = 0; i < n; i++) {
      if (i >= NS && !marked(i, count)) { T[i] = null; continue; }
      if (i >= NS && !NM[i]) count++;
      let tr = T[i];
      if (!tr) tr = T[i] = [];
      tr.push(X[i], Y[i]);
      if (tr.length > TRAIL_LEN * 2) tr.splice(0, tr.length - TRAIL_LEN * 2);
    }
  }

  // ---- drawing ----
  const canvas = document.getElementById('sky');
  const ctx = canvas.getContext('2d');
  const panel = document.getElementById('panel');
  let W = 0, H = 0, zoomUser = 1;

  const NB = 12, COLORS = [];
  for (let b = 0; b < NB; b++) {
    const t = b / (NB - 1);
    COLORS.push('hsl(' + (220 * (1 - t)).toFixed(0) + ' 70% ' + (45 + 17 * t).toFixed(0) + '%)');
  }
  // dark spots on the star before the supernova: radius fraction, angle, size; they turn with the star
  const SPOTS = [[0.55, 0, 0.09], [0.3, 2.1, 0.07], [0.75, 3.5, 0.06], [0.6, 4.6, 0.08], [0.2, 5.5, 0.05], [0.85, 1.2, 0.05]];

  function resize() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    canvas.style.width = W + 'px';
    canvas.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    clearCanvas();
    dirty = true;
  }

  function clearCanvas() {
    ctx.fillStyle = '#05060f';
    ctx.fillRect(0, 0, W, H);
  }

  // visible area not covered by the panel
  function viewRect() {
    if (panel.classList.contains('hidden')) return { w: W, h: H };
    if (W > 760) return { w: W - panel.offsetWidth, h: H };
    return { w: W, h: H - panel.offsetHeight };
  }

  const radius = (m, zf) => Math.max(1, 0.42 * Math.cbrt(m)) * zf;

  function drawPre(sx, sy, r) {
    const g = ctx.createRadialGradient(sx, sy, 0, sx, sy, r);
    g.addColorStop(0, '#fff2c0');
    g.addColorStop(0.6, '#ff9a3c');
    g.addColorStop(1, '#c2410c');
    ctx.save();
    ctx.shadowBlur = 30;
    ctx.shadowColor = 'rgba(255,140,60,0.8)';
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, TAU);
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = 'rgba(120,30,0,0.45)';
    ctx.beginPath();
    for (const [q, a, sz] of SPOTS) {
      const px = sx + Math.cos(a + spin) * q * r, py = sy + Math.sin(a + spin) * q * r;
      ctx.moveTo(px + sz * r, py);
      ctx.arc(px, py, sz * r, 0, TAU);
    }
    ctx.fill();
  }

  function draw(fade) {
    const v = viewRect();
    const s = Math.min(v.w, v.h) * 0.46 / (viewR * 1.05) * zoomUser;
    const cx = v.w / 2, cy = v.h / 2;
    centre();
    const x0 = cx0, y0 = cy0;
    const zf = Math.sqrt(zoomUser);
    cullView = 1.2 * Math.hypot(v.w, v.h) / 2 / s;      // a little beyond the screen corners
    const SX = (x) => cx + (x - x0) * s, SY = (y) => cy + (y - y0) * s;

    if (fade) { ctx.fillStyle = 'rgba(5,6,15,0.22)'; ctx.fillRect(0, 0, W, H); }
    else clearCanvas();

    if (show.trail) {
      // one path per trail: a single path over all trails cost about twice as much to stroke
      ctx.strokeStyle = 'rgba(255,255,255,0.07)';
      ctx.lineWidth = 1;
      for (let i = 0; i < n; i++) {
        const tr = T[i];
        if (!tr || tr.length < 4) continue;
        ctx.beginPath();
        ctx.moveTo(SX(tr[0]), SY(tr[1]));
        for (let k = 2; k < tr.length; k += 2) ctx.lineTo(SX(tr[k]), SY(tr[k + 1]));
        ctx.lineTo(SX(X[i]), SY(Y[i]));
        ctx.stroke();
      }
    }

    for (const f of flashes) {
      ctx.strokeStyle = 'rgba(255,255,255,' + (f.t / FLASH_LIFE * 0.8).toFixed(3) + ')';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(SX(f.x), SY(f.y), 2 + (FLASH_LIFE - f.t) * 0.9, 0, TAU);
      ctx.stroke();
    }

    if (shock) {
      ctx.strokeStyle = 'rgba(255,200,140,' + (0.6 * (1 - shock.r / (viewR * 1.5))).toFixed(3) + ')';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(SX(cx0), SY(cy0), shock.r * s, 0, TAU);
      ctx.stroke();
    }

    // particles, one fill per colour
    for (let i = NS; i < n; i++) {
      const t = Math.min(1, Math.log10(1 + M[i]) / 2.2);
      BK[i] = Math.round(t * (NB - 1));
    }
    for (let b = 0; b < NB; b++) {
      ctx.beginPath();
      let any = false;
      for (let i = NS; i < n; i++) {
        if (BK[i] !== b) continue;
        const sx = SX(X[i]), sy = SY(Y[i]);
        if (sx < -30 || sx > W + 30 || sy < -30 || sy > H + 30) continue;
        const r = radius(M[i], zf);
        if (r < 1.6) ctx.rect(sx - r, sy - r, r * 2, r * 2);
        else { ctx.moveTo(sx + r, sy); ctx.arc(sx, sy, r, 0, TAU); }
        any = true;
      }
      if (any) { ctx.fillStyle = COLORS[b]; ctx.fill(); }
    }

    // stars
    for (let i = 0; i < NS; i++) {
      const sx = SX(X[i]), sy = SY(Y[i]);
      if (KD[i] === PRE) { drawPre(sx, sy, RAD[i] * s); continue; }
      const core = KD[i] === CORE;
      ctx.save();
      ctx.shadowBlur = core ? 16 : 24;
      ctx.shadowColor = core ? 'rgba(150,200,255,0.9)' : 'rgba(255,240,120,0.85)';
      ctx.fillStyle = core ? '#e6f2ff' : '#ffe14d';
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(RAD[i] * s, core ? 3 : 4), 0, TAU);
      ctx.fill();
      ctx.restore();
    }

    if (show.vec) {
      ctx.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let i = NS; i < n; i++) {
        const sx = SX(X[i]), sy = SY(Y[i]);
        ctx.moveTo(sx, sy);
        ctx.lineTo(sx + (VX[i] - cvx) * s * 0.4, sy + (VY[i] - cvy) * s * 0.4);
      }
      ctx.stroke();
    }

    if (show.label) {
      ctx.fillStyle = 'rgba(255,255,255,0.9)';
      ctx.font = '12px ui-monospace, monospace';
      let count = 0;
      for (let i = NS; i < n; i++) {
        if (!marked(i, count)) continue;
        if (!NM[i]) count++;
        const text = NM[i] ? NM[i] + ' ' + fmtMass(M[i]) : fmtMass(M[i]);
        ctx.fillText(text, SX(X[i]) + radius(M[i], zf) + 3, SY(Y[i]) - 3);
      }
    }
  }

  // ---- HUD ----
  const hud = document.getElementById('hud');
  let fps = 0;
  const NF = new Intl.NumberFormat('ja-JP', { maximumFractionDigits: 0 });
  const fmtInt = (v) => NF.format(Math.round(v));
  const fmtMass = (v) => v >= 10 ? fmtInt(v) : v > 0 ? v.toPrecision(2) : '0';
  const KIND_NAME = { [STAR]: '恒星', [CORE]: '核', [PRE]: '星' };

  function updateHud() {
    let a = 0, b = 0, c = 0;
    for (let i = NS; i < n; i++) {
      const m = M[i];
      if (m > a) { c = b; b = a; a = m; } else if (m > b) { c = b; b = m; } else if (m > c) c = m;
    }
    const sn = mode === 'sn';
    const state = !started ? '開始前' : running ? '' : '一時停止中';
    const stars = [];
    for (let i = 0; i < NS; i++) stars.push(fmtInt(M[i]));
    const kind = NS ? KIND_NAME[KD[0]] : '恒星';
    hud.innerHTML =
      (state ? '<span class="state">' + state + '</span><br>' : '') +
      '粒子の数 <b>' + fmtInt(n - NS) + '</b><br>' +
      '合体 <b>' + fmtInt(stats.merges) + '</b> 回<br>' +
      (sn ? '核' : '恒星') + 'に落ちた粒子 <b>' + fmtInt(stats.swallowed) + '</b><br>' +
      '飛び去った粒子 <b>' + fmtInt(stats.lost) + '</b><br>' +
      '大きい' + (sn ? '天体' : '惑星') + 'の質量 <b>' + [a, b, c].map(fmtMass).join(' / ') + '</b><br>' +
      kind + 'の質量 <b>' + stars.join(' / ') + '</b>' +
      (running ? '<br>FPS <b>' + Math.round(fps) + '</b>' : '');
  }

  // ---- controls ----
  const playBtn = document.getElementById('play');
  const showBtn = document.getElementById('show');
  const initNote = document.getElementById('init-note');
  const lead = document.getElementById('lead');
  const LEAD = { disk: 'ぶつかった粒子が合体し、惑星に成長', sn: '星の爆発で飛び散った粒子が集まり、新しい天体に' };
  const inputs = {};

  function decimals(step) { return (String(step).split('.')[1] || '').length; }
  function fmtParam(d, v) { return d.fmt ? d.fmt(v) : d.step < 1 ? v.toFixed(decimals(d.step)) : fmtInt(v); }

  function setInitPending(on) {
    initNote.classList.toggle('pending', on);
    initNote.textContent = on ? '「最初から」で反映' : '開始後の変更は「最初から」で反映';
  }

  function updateButtons() {
    playBtn.textContent = !started ? '開始' : running ? '一時停止' : '再開';
  }

  function togglePlay() {
    if (!started) { started = true; running = true; }
    else running = !running;
    updateButtons();
  }

  function togglePanel() {
    const hidden = panel.classList.toggle('hidden');
    showBtn.hidden = !hidden;
    clearCanvas();
    dirty = true;
  }

  function setShow(key, on) {
    show[key] = on;
    document.getElementById('show-' + key).checked = on;
    dirty = true;
  }

  function setParam(d, v) {
    P[d.key] = v;
    const it = inputs[d.key];
    it.inp.value = d.curve ? Math.pow(v / d.max, 1 / d.curve) : v;
    it.out.textContent = fmtParam(d, v);
  }

  // show only the settings that matter for this mode and system
  function refreshParams() {
    for (const d of PARAMS) {
      const it = inputs[d.key];
      it.row.hidden = !d.modes.includes(mode) || (mode === 'disk' && P.sys === 'solar' && d.notSolar);
    }
    inputs.sunMass.name.textContent = P.sys === 'binary' || P.sys === 'triple' ? '恒星の質量の合計' : '恒星の質量';
    document.getElementById('wind-box').hidden = mode !== 'disk';
    lead.textContent = LEAD[mode];
    document.getElementById('label-name').textContent = mode === 'sn' ? '天体の質量' : '惑星の質量';
    for (const b of document.querySelectorAll('#modes button')) b.classList.toggle('on', b.dataset.mode === mode);
    const btns = document.querySelectorAll('#presets button');
    btns.forEach((b, k) => b.classList.toggle('on', k === presetOn[mode]));
  }

  for (const d of PARAMS) {
    const row = document.createElement('label');
    row.className = 'param';
    const name = document.createElement('span');
    name.textContent = d.label;
    const out = document.createElement('output');
    const inp = document.createElement('input');
    inp.type = 'range';
    if (d.curve) { inp.min = 0; inp.max = 1; inp.step = 0.005; }
    else { inp.min = d.min; inp.max = d.max; inp.step = d.step; }
    row.append(name, out, inp);
    document.getElementById(d.group + '-params').append(row);
    inputs[d.key] = { inp, out, d, row, name };
    setParam(d, P[d.key]);
    inp.addEventListener('input', () => {
      P[d.key] = d.curve ? d.max * Math.pow(+inp.value, d.curve) : +inp.value;
      out.textContent = fmtParam(d, P[d.key]);
      if (d.group === 'init' || d.key === 'g') {
        if (!started) build();
        else if (d.group === 'init') setInitPending(true);
      }
    });
  }

  function applyPreset(k) {
    const p = PRESETS[mode][k];
    for (const d of PARAMS) if (d.modes.includes(mode)) setParam(d, d.key in p.v ? p.v[d.key] : d.def);
    if (mode === 'disk') P.sys = p.v.sys || 'single';
    presetOn[mode] = k;
    refreshParams();
    build();
  }

  function renderPresets() {
    const box = document.getElementById('presets');
    box.textContent = '';
    PRESETS[mode].forEach((p, k) => {
      const btn = document.createElement('button');
      btn.textContent = p.name;
      btn.addEventListener('click', () => { applyPreset(k); btn.blur(); });
      box.append(btn);
    });
  }

  function setMode(m) {
    mode = m;
    renderPresets();
    refreshParams();
    zoomUser = 1;
    build();
  }

  for (const b of document.querySelectorAll('#modes button')) {
    b.addEventListener('click', () => { if (b.dataset.mode !== mode) setMode(b.dataset.mode); b.blur(); });
  }
  playBtn.addEventListener('click', () => { togglePlay(); playBtn.blur(); });
  document.getElementById('reset').addEventListener('click', (e) => { build(); e.currentTarget.blur(); });
  document.getElementById('hide').addEventListener('click', togglePanel);
  showBtn.addEventListener('click', togglePanel);
  for (const key of ['label', 'trail', 'vec']) {
    document.getElementById('show-' + key).addEventListener('change', (e) => setShow(key, e.target.checked));
  }

  window.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Space') {
      if (e.target.tagName === 'BUTTON') return;
      e.preventDefault();
      togglePlay();
      return;
    }
    switch (e.key.toLowerCase()) {
      case 'r': build(); break;
      case 'h': togglePanel(); break;
      case 'l': setShow('label', !show.label); break;
      case 't': setShow('trail', !show.trail); break;
      case 'v': setShow('vec', !show.vec); break;
    }
  });

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomUser = Math.min(10, Math.max(0.15, zoomUser * Math.exp(-e.deltaY * 0.0015)));
    clearCanvas();
    dirty = true;
  }, { passive: false });

  window.addEventListener('resize', resize);

  // ---- main loop ----
  function advance() {
    for (let k = 0; k < P.speed; k++) step();
    if (++frameNo % TRAIL_EVERY === 0) recordTrails();
    for (let k = flashes.length - 1; k >= 0; k--) if (--flashes[k].t <= 0) flashes.splice(k, 1);
  }

  let last = performance.now(), hudAt = 0;
  function frame(now) {
    const dtms = Math.max(1, now - last);
    last = now;
    if (running) {
      advance();
      fps = fps ? fps * 0.9 + (1000 / dtms) * 0.1 : 1000 / dtms;
      draw(true);
    } else {
      if (NS && KD[0] === PRE && omega > 0) { spin += omega * DT * P.speed; dirty = true; }
      if (dirty) draw(false);
    }
    dirty = false;
    if (now - hudAt > 250) { hudAt = now; updateHud(); }
    requestAnimationFrame(frame);
  }

  if (/[?&]debug\b/.test(location.search)) {
    window.__planets = {
      P, step, build, draw, setMode, applyPreset,
      tick: () => { advance(); draw(true); },
      get n() { return n; }, get NS() { return NS; }, get stats() { return stats; }, get M() { return M; }, get X() { return X; }, get Y() { return Y; },
      get VX() { return VX; }, get VY() { return VY; }, get KD() { return KD; }, get NM() { return NM; },
      extra: () => ({ trail: T.reduce((a, t) => a + (t ? t.length / 2 : 0), 0), NS, flashes: flashes.length }),
    };
  }

  renderPresets();
  refreshParams();
  resize();
  build();
  requestAnimationFrame(frame);
})();
