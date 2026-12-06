(() => {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const TAU = Math.PI * 2;
  const RATE = 75;            // time units (G M / c^3) per second at speed 1
  const VIEW = 240;           // half-size of the field at zoom 1, in G M / c^2
  const NG = 161;             // grid vertices per side
  const RMIN = 18;            // the field is faded inside this radius (near zone, where the wave formula does not hold)
  const NR = 600;             // radial samples of the retarded field per frame
  const NB = 15;              // colour bins of the grid
  const WIN = 500;            // time window of the waveform strip
  const ARM_M = 4000;         // detector arm [m]

  const fmtMass = (v) => (v < 10 ? v.toFixed(2) : String(Math.round(v)));
  const PARAMS = [
    { key: 'm1', label: '質量 1', min: 1, max: 150, def: 36, log: true, build: true, fmt: (v) => fmtMass(v) + ' 太陽質量' },
    { key: 'm2', label: '質量 2', min: 1, max: 150, def: 29, log: true, build: true, fmt: (v) => fmtMass(v) + ' 太陽質量' },
    { key: 'dist', label: '距離', min: 10, max: 3000, def: 410, log: true, fmt: (v) => Math.round(v) + ' Mpc' },
    { key: 'inc', label: '見る角度', min: 0, max: 90, step: 5, def: 30, fmt: (v) => (v === 0 ? '真上' : v === 90 ? '真横' : v + '°') },
  ];
  const VIEW_PARAMS = [
    { key: 'speed', label: '再生速度', min: 0.1, max: 4, def: 1, log: true, fmt: (v) => v.toFixed(v < 1 ? 2 : 1) + ' 倍' },
  ];
  const PRESETS = [
    { name: 'GW150914', v: { m1: 36, m2: 29, dist: 410, inc: 30 } },
    { name: 'GW170817', v: { m1: 1.46, m2: 1.27, dist: 40, inc: 30 } },
    { name: '質量比 10', v: { m1: 30, m2: 3, dist: 400, inc: 60 } },
    { name: '100 + 100', v: { m1: 100, m2: 100, dist: 1000, inc: 0 } },
  ];

  const P = {};
  for (const d of PARAMS.concat(VIEW_PARAMS)) P[d.key] = d.def;
  let presetOn = 0;
  const show = { field: true, strip: true, trail: true };

  // ---- run state ----
  let Wv = null, t = 0, tEnd = 0, running = false, ended = false, dirty = true;
  let yaw = -0.6, tilt = 0.95, zoom = 1;

  function build() {
    Wv = GW.make(Math.max(P.m1, P.m2), Math.min(P.m1, P.m2));
    t = 0;
    tEnd = Wv.tPeak + 1.6 * VIEW * Math.SQRT2;
    ended = false;
    dirty = true;
    updateButtons();
  }

  // ---- canvas and grid geometry ----
  const sky = $('sky'), ctx = sky.getContext('2d');
  const waveC = $('wave'), wctx = waveC.getContext('2d');
  const ringC = $('ring'), rctx = ringC.getContext('2d');
  const panel = $('panel'), strip = $('strip');
  let W = 0, H = 0, dpr = 1, L = VIEW, rMax = 0;
  const NV = NG * NG, NS = 2 * NG * (NG - 1);
  const GX = new Float32Array(NV), GY = new Float32Array(NV), GI = new Float32Array(NV);
  const C2 = new Float32Array(NV), S2 = new Float32Array(NV), FD = new Float32Array(NV);
  const SX = new Float32Array(NV), SY = new Float32Array(NV), VV = new Float32Array(NV);
  const AR = new Float32Array(NR), CR = new Float32Array(NR), SR = new Float32Array(NR);
  const SEG = new Int32Array(NS), BINOF = new Uint8Array(NS), BCOUNT = new Int32Array(NB + 1);
  const SORTED = new Int32Array(NS);
  // segment k: vertex a = SEG[k], b = a + 1 (row) or a + NG (column)
  {
    let k = 0;
    for (let j = 0; j < NG; j++) for (let i = 0; i < NG - 1; i++) SEG[k++] = j * NG + i;
    for (let j = 0; j < NG - 1; j++) for (let i = 0; i < NG; i++) SEG[k++] = -(j * NG + i) - 1;
  }

  function geometry() {
    L = VIEW / zoom;
    rMax = L * Math.SQRT2 * 1.02;
    for (let j = 0; j < NG; j++) {
      for (let i = 0; i < NG; i++) {
        const v = j * NG + i, x = -L + 2 * L * i / (NG - 1), y = -L + 2 * L * j / (NG - 1), r = Math.hypot(x, y);
        GX[v] = x; GY[v] = y;
        GI[v] = r / rMax * (NR - 1);
        C2[v] = r > 0 ? (x * x - y * y) / (r * r) : 1;
        S2[v] = r > 0 ? 2 * x * y / (r * r) : 0;
        const u = Math.min(1, Math.max(0, (r / RMIN - 0.3) / 0.7));
        FD[v] = u * u * (3 - 2 * u);
      }
    }
    dirty = true;
  }

  function resize() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    for (const [c, el] of [[sky, null], [waveC, waveC], [ringC, ringC]]) {
      const w = el ? el.clientWidth : W, h = el ? el.clientHeight : H;
      c.width = Math.max(1, Math.round(w * dpr));
      c.height = Math.max(1, Math.round(h * dpr));
    }
    dirty = true;
  }

  // visible part of the main canvas: left of the panel, above the strip
  function viewArea() {
    const mobile = W <= 760, panelOn = !panel.hidden;
    const w = W - (panelOn && !mobile ? panel.offsetWidth : 0);
    const h = H - (show.strip ? strip.offsetHeight : 0) - (panelOn && mobile ? panel.offsetHeight : 0);
    return { w, h };
  }

  // ---- colours ----
  const COL = [];
  {
    const neg = [90, 150, 255], mid = [36, 40, 82], pos = [255, 170, 70];
    for (let b = 0; b < NB; b++) {
      const s = b / (NB - 1) * 2 - 1, e = s < 0 ? neg : pos, f = Math.abs(s);
      const c = mid.map((m, k) => Math.round(m + (e[k] - m) * f));
      COL.push(`rgba(${c[0]},${c[1]},${c[2]},${(0.4 + 0.6 * f).toFixed(2)})`);
    }
  }

  // ---- drawing the field ----
  let cx = 0, cy = 0, sc = 1, cyaw = 1, syaw = 0, ctl = 1, stl = 0, camD = 1;
  let PX = 0, PY = 0, PS = 1;
  function project(x, y, z) {
    const xr = x * cyaw - y * syaw, yr = x * syaw + y * cyaw;
    const p = camD / (camD + yr * stl - z * ctl);
    PX = cx + xr * p * sc;
    PY = cy - (yr * ctl + z * stl) * p * sc;
    PS = p * sc;
  }

  function drawField(area) {
    cx = area.w / 2; cy = area.h / 2;
    sc = Math.min(area.w, area.h) / (2 * L) * 1.0;
    cyaw = Math.cos(yaw); syaw = Math.sin(yaw); ctl = Math.cos(tilt); stl = Math.sin(tilt);
    camD = 2.8 * L;

    // retarded field along the radius: h+ in the orbital plane = A / (2 r) cos(phase(t - r) - 2 azimuth)
    const vref = Wv.amp(Wv.tIsco) / (2 * 40);
    for (let k = 0; k < NR; k++) {
      const r = k / (NR - 1) * rMax, tr = t - r;
      AR[k] = show.field ? Wv.amp(tr) / (2 * Math.max(r, RMIN)) / vref : 0;
      const ph = Wv.phase(tr);
      CR[k] = Math.cos(ph); SR[k] = Math.sin(ph);
    }
    const zh = 0.11 * L;
    for (let v = 0; v < NV; v++) {
      const g = GI[v], k = g | 0, f = g - k, k1 = Math.min(NR - 1, k + 1);
      const a = AR[k] + (AR[k1] - AR[k]) * f, c = CR[k] + (CR[k1] - CR[k]) * f, s = SR[k] + (SR[k1] - SR[k]) * f;
      const val = Math.tanh(0.8 * a * (c * C2[v] + s * S2[v])) * FD[v];
      VV[v] = val;
      project(GX[v], GY[v], zh * val);
      SX[v] = PX; SY[v] = PY;
    }
    // sort the segments into colour bins, then one path per bin
    BCOUNT.fill(0);
    for (let k = 0; k < NS; k++) {
      const s = SEG[k], a = s >= 0 ? s : -s - 1, b = s >= 0 ? a + 1 : a + NG;
      const bin = Math.max(0, Math.min(NB - 1, Math.round(((VV[a] + VV[b]) / 2 + 1) / 2 * (NB - 1))));
      BINOF[k] = bin;
      BCOUNT[bin + 1]++;
    }
    for (let b = 0; b < NB; b++) BCOUNT[b + 1] += BCOUNT[b];
    const pos = BCOUNT.slice(0, NB);
    for (let k = 0; k < NS; k++) SORTED[pos[BINOF[k]]++] = k;
    ctx.lineWidth = 1;
    for (let b = 0; b < NB; b++) {
      if (BCOUNT[b + 1] === BCOUNT[b]) continue;
      ctx.strokeStyle = COL[b];
      ctx.beginPath();
      for (let q = BCOUNT[b]; q < BCOUNT[b + 1]; q++) {
        const s = SEG[SORTED[q]], a = s >= 0 ? s : -s - 1, e = s >= 0 ? a + 1 : a + NG;
        ctx.moveTo(SX[a], SY[a]);
        ctx.lineTo(SX[e], SY[e]);
      }
      ctx.stroke();
    }
  }

  // ---- drawing the bodies ----
  function bodyAt(tt, which) {
    const a = Wv.sep(tt), ph = Wv.phase(tt) / 2;
    const r = which === 0 ? a * Wv.q2 : -a * Wv.q1;
    return [r * Math.cos(ph), r * Math.sin(ph)];
  }

  function drawBody(x, y, rad, ns) {
    project(x, y, 0);
    const R = Math.max(3, rad * PS);
    if (ns) {
      const g = ctx.createRadialGradient(PX, PY, 0, PX, PY, R * 3);
      g.addColorStop(0, 'rgba(220,235,255,1)');
      g.addColorStop(0.33, 'rgba(160,200,255,0.8)');
      g.addColorStop(1, 'rgba(120,160,255,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(PX, PY, R * 3, 0, TAU); ctx.fill();
      return;
    }
    const g = ctx.createRadialGradient(PX, PY, R, PX, PY, R * 2.2);
    g.addColorStop(0, 'rgba(255,190,90,0.55)');
    g.addColorStop(1, 'rgba(255,150,60,0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(PX, PY, R * 2.2, 0, TAU); ctx.fill();
    ctx.fillStyle = '#000';
    ctx.beginPath(); ctx.arc(PX, PY, R, 0, TAU); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,140,0.95)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function drawBodies() {
    const merged = t >= Wv.tPeak;
    const isNS = (m) => m < GW.NS_MAX;
    if (show.trail) {
      const tt0 = Math.min(t, Wv.tPeak - 1e-6), span = 1.2 * TAU / (Wv.omega(tt0) / 2), n = 60;
      for (const which of [0, 1]) {
        ctx.strokeStyle = which === 0 ? 'rgba(255,204,77,0.45)' : 'rgba(120,200,255,0.45)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (let k = 0; k <= n; k++) {
          const [x, y] = bodyAt(tt0 - span * k / n, which);
          project(x, y, 0);
          if (k) ctx.lineTo(PX, PY); else ctx.moveTo(PX, PY);
        }
        ctx.stroke();
      }
    }
    if (!merged) {
      const m = [Wv.m1, Wv.m2], q = [Wv.q1, Wv.q2];
      for (const which of [0, 1]) {
        const [x, y] = bodyAt(t, which), ns = isNS(m[which]);
        drawBody(x, y, ns ? Wv.nsR : 2 * q[which], ns);
      }
      return;
    }
    if (Wv.ns) {
      const f = Math.max(0, 1 - (t - Wv.tPeak) / 120);
      if (f > 0) {
        project(0, 0, 0);
        const R = 40 * PS * (1.2 - f) + 8, g = ctx.createRadialGradient(PX, PY, 0, PX, PY, R);
        g.addColorStop(0, `rgba(255,240,210,${f})`);
        g.addColorStop(1, 'rgba(255,160,80,0)');
        ctx.fillStyle = g;
        ctx.beginPath(); ctx.arc(PX, PY, R, 0, TAU); ctx.fill();
      }
      drawBody(0, 0, Wv.nsR * 1.26, true);
      return;
    }
    drawBody(0, 0, Wv.Mf * (1 + Math.sqrt(1 - Wv.af * Wv.af)), false);
  }

  function draw() {
    const area = viewArea();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#05060f';
    ctx.fillRect(0, 0, W, H);
    drawField(area);
    drawBodies();
    if (show.strip) { drawWave(); drawRing(); }
  }

  // ---- waveform strip ----
  const ci = () => Math.cos(P.inc * Math.PI / 180);
  const SUP = { '-': '⁻', 0: '⁰', 1: '¹', 2: '²', 3: '³', 4: '⁴', 5: '⁵', 6: '⁶', 7: '⁷', 8: '⁸', 9: '⁹' };
  function sci(x, dig = 1) {
    if (!(x > 0)) return '0';
    const e = Math.floor(Math.log10(x)), m = x / 10 ** e;
    return m.toFixed(dig) + '×10' + String(e).replace(/./g, (ch) => SUP[ch]);
  }
  function fmtSec(s) {
    if (s >= 1) return s.toFixed(2) + ' 秒';
    if (s >= 0.1) return s.toFixed(3) + ' 秒';
    return (s * 1000).toPrecision(3) + ' ms';
  }

  function drawWave() {
    const w = waveC.clientWidth, h = waveC.clientHeight;
    wctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    wctx.clearRect(0, 0, w, h);
    const c = ci(), peak = Wv.amp(Wv.tPeak) * (1 + c * c) / 2;
    const mid = h / 2 + 6, amp = (h / 2 - 20) / peak, t0 = t - 0.8 * WIN;
    const xNow = 0.8 * w;
    wctx.strokeStyle = 'rgba(154,160,208,0.25)';
    wctx.lineWidth = 1;
    wctx.beginPath(); wctx.moveTo(0, mid); wctx.lineTo(w, mid); wctx.stroke();
    for (const [fn, col] of [[Wv.hx, '120,200,255'], [Wv.hp, '255,204,77']]) {
      for (const past of [false, true]) {
        wctx.strokeStyle = `rgba(${col},${past ? 1 : 0.3})`;
        wctx.lineWidth = 1.5;
        wctx.beginPath();
        const x0 = past ? 0 : Math.floor(xNow), x1 = past ? Math.ceil(xNow) : w;
        for (let x = x0; x <= x1; x++) {
          const y = mid - fn(t0 + x / w * WIN, c) * amp;
          if (x === x0) wctx.moveTo(x, y); else wctx.lineTo(x, y);
        }
        wctx.stroke();
      }
    }
    wctx.strokeStyle = 'rgba(95,211,141,0.8)';
    wctx.beginPath(); wctx.moveTo(xNow, 14); wctx.lineTo(xNow, h - 4); wctx.stroke();
    // labels: legend, peak strain, time scale bar
    wctx.font = '12px DotGothic16, sans-serif';
    wctx.textBaseline = 'top';
    wctx.fillStyle = '#ffcc4d'; wctx.fillText('h+', 8, 4);
    wctx.fillStyle = '#78c8ff'; wctx.fillText('h×', 34, 4);
    wctx.fillStyle = '#9aa0d0';
    wctx.fillText('地球に届く波形', 62, 4);
    wctx.textAlign = 'right';
    wctx.fillText('最大 ' + sci(peak * Wv.strain(P.dist)), w - 8, 4);
    wctx.textAlign = 'left';
    const secW = WIN * Wv.sec, nice = 10 ** Math.floor(Math.log10(secW / 4)), bar = [5, 2, 1].map((k) => k * nice).find((v) => v <= secW / 4);
    const bw = bar / secW * w;
    wctx.strokeStyle = '#9aa0d0';
    wctx.beginPath(); wctx.moveTo(8, h - 8); wctx.lineTo(8 + bw, h - 8); wctx.stroke();
    wctx.textBaseline = 'bottom';
    wctx.fillText(fmtSec(bar), 14 + bw, h - 2);
  }

  // ring of free particles at the Earth, deformed by h+ and h× (exaggerated)
  function drawRing() {
    const w = ringC.clientWidth, h = ringC.clientHeight;
    rctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    rctx.clearRect(0, 0, w, h);
    const c = ci(), peak = Wv.amp(Wv.tPeak) * (1 + c * c) / 2;
    const hp = Wv.hp(t, c) / peak, hx = Wv.hx(t, c) / peak, k = 0.6;
    const R0 = Math.min(w, h) * 0.3, ox = w / 2, oy = h / 2 - 6;
    rctx.strokeStyle = 'rgba(154,160,208,0.35)';
    rctx.setLineDash([2, 3]);
    rctx.beginPath(); rctx.arc(ox, oy, R0, 0, TAU); rctx.stroke();
    rctx.setLineDash([]);
    rctx.fillStyle = '#ffcc4d';
    for (let i = 0; i < 24; i++) {
      const a = i / 24 * TAU, x = Math.cos(a), y = Math.sin(a);
      const dx = 0.5 * k * (hp * x + hx * y), dy = 0.5 * k * (hx * x - hp * y);
      rctx.fillRect(ox + (x + dx) * R0 - 2, oy - (y + dy) * R0 - 2, 4, 4);
    }
    rctx.font = '12px DotGothic16, sans-serif';
    rctx.fillStyle = '#9aa0d0';
    rctx.textAlign = 'center';
    rctx.textBaseline = 'bottom';
    rctx.fillText('粒子の輪', ox, h - 2);
  }

  // ---- HUD ----
  const hud = $('hud');
  function updateHud() {
    const c = ci(), strainNow = Wv.amp(t) * (1 + c * c) / 2 * Wv.strain(P.dist);
    const merged = t >= Wv.tPeak, f = Wv.omega(t) / (TAU * Wv.sec);
    const state = ended ? '終了' : !running ? (t === 0 ? '開始前' : '一時停止') : merged ? '合体後' : '進行中';
    let s = `<span class="state">${state}</span><br>`;
    s += merged ? `合体後 <b>${fmtSec((t - Wv.tPeak) * Wv.sec)}</b><br>` : `合体まで <b>${fmtSec((Wv.tPeak - t) * Wv.sec)}</b><br>`;
    s += `周波数 <b>${f >= 100 ? Math.round(f).toLocaleString() : f.toPrecision(3)}</b> Hz<br>`;
    s += `ひずみ <b>${sci(strainNow)}</b><br>`;
    s += `腕の伸び縮み <b>${sci(strainNow * ARM_M / 2)}</b> m<br>`;
    if (!merged) s += `2 天体の間隔 <b>${Math.round(Wv.sep(t) * Wv.km).toLocaleString()}</b> km`;
    else s += `重力波になった質量 <b>${(Wv.erad * Wv.Msun).toPrecision(2)}</b> 太陽質量<br>合体後の質量 <b>${(Wv.Mf * Wv.Msun).toPrecision(3)}</b> 太陽質量`;
    hud.innerHTML = s;
  }

  // ---- sound: follows the animation time t. Pitch from the wave frequency (same at every playback speed),
  // loudness from the wave amplitude, one swell per wave crest (the crest of the strip at "now") ----
  const PITCH = 14000;        // Hz per unit of omega / 2pi (omega in c^3 / G M): 111 Hz at the start, 300 Hz at ISCO, ~1.2 kHz ringdown
  let actx = null, osc = null, vol = null, soundOn = false, lastG = 0;
  const soundBtn = $('sound');
  function setSound(on) {
    soundOn = on;
    soundBtn.textContent = on ? '音を消す' : '音を出す';
    if (on) {
      if (!actx) {
        actx = new (window.AudioContext || window.webkitAudioContext)();
        osc = actx.createOscillator();
        // fundamental plus a few harmonics, so the low start is heard on laptop speakers
        osc.setPeriodicWave(actx.createPeriodicWave(new Float32Array(6), new Float32Array([0, 1, 0.5, 0.25, 0.12, 0.06])));
        vol = actx.createGain();
        vol.gain.value = 0;
        osc.connect(vol).connect(actx.destination);
        osc.start();
      }
      actx.resume();
      if (!running) togglePlay();
    }
    sound();
  }
  function sound() {
    if (!actx) return;
    let g = 0;
    const now = actx.currentTime;
    if (soundOn && running && !document.hidden) {
      const w = Wv.omega(t), beat = w * RATE * P.speed / TAU;           // crests per second on screen
      const depth = 0.7 * Math.max(0, Math.min(1, (12 - beat) / 6));      // no swell once the frame rate cannot follow it
      g = 0.25 * Wv.amp(t) / Wv.amp(Wv.tPeak) * (1 - depth * (1 - Math.cos(Wv.phase(t))) / 2);
      osc.frequency.setTargetAtTime(w / TAU * PITCH, now, 0.03);
    }
    if (g === 0 && lastG === 0) return;
    vol.gain.setTargetAtTime(g, now, 0.015);
    lastG = g;
  }
  document.addEventListener('visibilitychange', sound);

  // ---- panel ----
  const playBtn = $('play');
  function updateButtons() { playBtn.textContent = running ? '一時停止' : '開始'; }
  function togglePlay() {
    if (ended) build();
    running = !running;
    updateButtons();
    dirty = true;
  }

  const sliders = {};
  function slider(d, parent) {
    const box = document.createElement('div');
    box.className = 'param';
    const lab = document.createElement('span'), out = document.createElement('output'), inp = document.createElement('input');
    lab.textContent = d.label;
    inp.type = 'range';
    if (d.log) { inp.min = 0; inp.max = 1000; inp.step = 1; } else { inp.min = d.min; inp.max = d.max; inp.step = d.step || 1; }
    const toPos = (v) => (d.log ? Math.round(Math.log(v / d.min) / Math.log(d.max / d.min) * 1000) : v);
    const fromPos = (p) => (d.log ? d.min * Math.pow(d.max / d.min, p / 1000) : +p);
    const set = (v) => { P[d.key] = v; inp.value = toPos(v); out.textContent = d.fmt(v); };
    inp.addEventListener('input', () => {
      P[d.key] = fromPos(inp.value);
      out.textContent = d.fmt(P[d.key]);
      presetOn = -1; renderPresets();
      if (!d.build) dirty = true;
    });
    if (d.build) inp.addEventListener('change', () => { build(); inp.blur(); });
    box.append(lab, out, inp);
    parent.appendChild(box);
    sliders[d.key] = set;
    set(P[d.key]);
  }

  const presetBox = $('presets');
  function renderPresets() {
    presetBox.innerHTML = '';
    PRESETS.forEach((p, k) => {
      const b = document.createElement('button');
      b.textContent = p.name;
      if (k === presetOn) b.className = 'on';
      b.addEventListener('click', () => {
        presetOn = k;
        for (const [key, v] of Object.entries(p.v)) sliders[key](v);
        renderPresets();
        build();
        b.blur();
      });
      presetBox.appendChild(b);
    });
  }

  for (const d of PARAMS) slider(d, $('params'));
  for (const d of VIEW_PARAMS) slider(d, $('view-params'));
  renderPresets();

  for (const b of document.querySelectorAll('.tabs button')) {
    b.addEventListener('click', () => {
      for (const o of document.querySelectorAll('.tabs button')) o.classList.toggle('on', o === b);
      $('tab-set').hidden = b.dataset.tab !== 'set';
      $('tab-words').hidden = b.dataset.tab !== 'words';
      b.blur();
    });
  }

  function setPanel(on) {
    panel.hidden = !on;
    $('show').hidden = on;
    document.body.classList.toggle('nopanel', !on);
    resize();
  }
  function setShow(key, on) {
    show[key] = on;
    $('show-' + key).checked = on;
    if (key === 'strip') { strip.hidden = !on; resize(); }
    dirty = true;
  }

  playBtn.addEventListener('click', () => { togglePlay(); playBtn.blur(); });
  $('reset').addEventListener('click', (e) => { build(); e.currentTarget.blur(); });
  soundBtn.addEventListener('click', () => { setSound(!soundOn); soundBtn.blur(); });
  $('hide').addEventListener('click', () => setPanel(false));
  $('show').addEventListener('click', () => setPanel(true));
  for (const key of Object.keys(show)) $('show-' + key).addEventListener('change', (e) => setShow(key, e.target.checked));

  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type !== 'range' && e.target.type !== 'checkbox') return;
    switch (e.key) {
      case ' ': e.preventDefault(); togglePlay(); break;
      case 'r': case 'R': build(); break;
      case 's': case 'S': setSound(!soundOn); break;
      case 'h': case 'H': setPanel(panel.hidden); break;
      case 'g': case 'G': setShow('field', !show.field); break;
      case 'w': case 'W': setShow('strip', !show.strip); break;
      case 't': case 'T': setShow('trail', !show.trail); break;
      default: return;
    }
  });

  // drag: rotate and tilt; wheel: zoom
  let drag = null;
  sky.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY }; sky.setPointerCapture(e.pointerId); sky.classList.add('drag'); });
  sky.addEventListener('pointermove', (e) => {
    if (!drag) return;
    yaw += (e.clientX - drag.x) * 0.008;
    tilt = Math.max(0, Math.min(1.35, tilt + (e.clientY - drag.y) * 0.006));
    drag = { x: e.clientX, y: e.clientY };
    dirty = true;
  });
  const endDrag = () => { drag = null; sky.classList.remove('drag'); };
  sky.addEventListener('pointerup', endDrag);
  sky.addEventListener('pointercancel', endDrag);
  sky.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoom = Math.max(0.4, Math.min(6, zoom * Math.exp(-e.deltaY * 0.0012)));
    geometry();
  }, { passive: false });
  window.addEventListener('resize', resize);

  // ---- main loop ----
  let last = performance.now(), hudAt = 0;
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (running) {
      t += dt * RATE * P.speed;
      if (t >= tEnd) { t = tEnd; running = false; ended = true; updateButtons(); }
      dirty = true;
    }
    sound();
    if (dirty) { draw(); dirty = false; }
    if (now - hudAt > 200) { hudAt = now; updateHud(); }
    requestAnimationFrame(frame);
  }

  if (/[?&]debug\b/.test(location.search)) {
    window.__gw = { P, build, draw, get t() { return t; }, set t(v) { t = v; dirty = true; }, get W() { return Wv; }, setSound, get snd() { return actx && { on: soundOn, state: actx.state, f: osc.frequency.value, g: vol.gain.value }; } };
  }

  build();
  geometry();
  resize();
  requestAnimationFrame(frame);
})();
