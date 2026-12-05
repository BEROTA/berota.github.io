// 惑星気候シミュレーターの画面: 地図と地球儀の描画、風と海流の粒子、設定パネル、雨温図
(function () {
  'use strict';
  const { NX, NY, N, LAT } = Terrain;
  const $ = (id) => document.getElementById(id);
  const DEG = Math.PI / 180;
  const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- state ----------
  const EARTH = { seaLevel: 0, rho: 1, rotH: 24, vOrb: 29.78, aAU: 1, obl: 23.4, locked: false };
  const P = Object.assign({}, EARTH);
  let terrain = { kind: 'random', seed: 3 };
  let elev = Terrain.generate(terrain.seed, terrain.kind);
  let M = Climate.create(elev, P);
  let running = false, layer = 'temp', annual = false, globe = false, brush = 0, brushKm = 700, speed = 3;
  let sel = -1, hover = null, dirty = true, stillDirty = true, panelShown = true, cardShown = true;
  const view = { lon0: 0, lat0: 15 * DEG };
  const shade = new Float32Array(N);

  // ---------- colours ----------
  const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  function ramp(stops) {
    const v = stops.map((s) => s[0]), c = stops.map((s) => hex(s[1])), n = v.length;
    const f = (x, out) => {
      let i = 0; while (i < n - 2 && x > v[i + 1]) i++;
      const t = clamp((x - v[i]) / (v[i + 1] - v[i]), 0, 1);
      out[0] = c[i][0] + (c[i + 1][0] - c[i][0]) * t; out[1] = c[i][1] + (c[i + 1][1] - c[i][1]) * t; out[2] = c[i][2] + (c[i + 1][2] - c[i][2]) * t;
    };
    f.css = () => 'linear-gradient(to right, ' + stops.map((s, i) => `${s[1]} ${(100 * (s[0] - v[0]) / (v[n - 1] - v[0])).toFixed(1)}%`).join(', ') + ')';
    return f;
  }
  const R = {
    temp: ramp([[-45, '#3b0f70'], [-25, '#2f5bd8'], [-8, '#7fc8f0'], [2, '#eef3f0'], [12, '#c8e070'], [22, '#f8c840'], [32, '#f0702a'], [45, '#8a0f12']]),
    prec: ramp([[0, '#a8743a'], [250, '#e3cf8a'], [600, '#a8d070'], [1200, '#45a860'], [2200, '#2a88c8'], [4000, '#1c2f8a']]),
    pres: ramp([[-1, '#2a4fc8'], [-0.4, '#8fb0f0'], [0, '#eef0f0'], [0.4, '#f0a890'], [1, '#c8322a']]),
    curr: ramp([[0, '#0a1838'], [0.1, '#14407a'], [0.3, '#2a7fc0'], [0.7, '#6fd8ff'], [1.2, '#e8ffff']]),
    depth: ramp([[-7000, '#071233'], [-4000, '#0e2a66'], [-1500, '#1d4f9a'], [-200, '#3378c0'], [0, '#5aa6dc']]),
    land: ramp([[0, '#3f8f46'], [400, '#7fb35a'], [1200, '#c8b86a'], [2400, '#a07a52'], [3600, '#8a8070'], [4800, '#f2f2f2']]),
  };
  const KCOL = Koppen.CODES.map((c) => hex(Koppen.COLORS[c]));

  // flow: 表示を切り替えたときに出す流れ（w = 風、o = 海流）
  const LAYERS = [
    { key: 'terrain', label: '地形', flow: '' }, { key: 'temp', label: '気温', flow: 'w' }, { key: 'prec', label: '降水量', flow: 'w' },
    { key: 'pres', label: '気圧', flow: 'w' }, { key: 'ocean', label: '海流', flow: 'o' }, { key: 'koppen', label: '気候区分', flow: '' },
  ];

  function computeShade() {
    for (let j = 0; j < NY; j++) {
      const dx = 6.371e6 * Math.max(Math.cos(LAT[j]), 0.05) * 2 * DEG * 2, dy = 6.371e6 * 2 * DEG * 2;
      const jn = Math.max(0, j - 1), js = Math.min(NY - 1, j + 1);
      for (let i = 0; i < NX; i++) {
        const k = j * NX + i, h = (q) => Math.max(elev[q], P.seaLevel);
        const gx = (h(j * NX + (i + 1) % NX) - h(j * NX + (i + NX - 1) % NX)) / dx, gy = (h(jn * NX + i) - h(js * NX + i)) / dy;
        shade[k] = clamp(1 - 22 * (gx - gy), 0.62, 1.32);   // 北西から光を当てる
      }
    }
  }

  // 180 × 90 colour buffer of the current layer
  const cbuf = document.createElement('canvas'); cbuf.width = NX; cbuf.height = NY;
  const cctx = cbuf.getContext('2d'), cimg = cctx.createImageData(NX, NY), pix = cimg.data;
  const ICE = [238, 244, 250], LANDGRAY = [96, 90, 78], SEA = [14, 22, 52];
  let pmax = 1;
  function colorize() {
    const c = [0, 0, 0], ann = annual && M.haveClim;
    if (layer === 'pres') { pmax = 1; for (let k = 0; k < N; k++) pmax = Math.max(pmax, Math.abs(M.p[k])); }
    for (let k = 0; k < N; k++) {
      const oc = M.ocean[k], h = elev[k] - P.seaLevel, tc = M.Ts[k] - 273.15;
      let sh = 1;
      switch (layer) {
        case 'terrain': {
          (oc ? R.depth : R.land)(h, c);
          const ice = oc ? smooth(-1, -5, tc) : smooth(0, -6, tc) * 0.9;
          for (let q = 0; q < 3; q++) c[q] += (ICE[q] - c[q]) * ice;
          if (!oc) sh = shade[k];
          break;
        }
        case 'temp': R.temp(ann ? M.Tann[k] : tc, c); break;
        case 'prec': R.prec(ann ? M.Pann[k] : M.prec[k] * 365, c); break;
        case 'pres': R.pres(M.p[k] / pmax, c); break;
        case 'ocean':
          if (oc) R.curr(Math.hypot(M.uo[k], M.vo[k]), c); else { c[0] = LANDGRAY[0]; c[1] = LANDGRAY[1]; c[2] = LANDGRAY[2]; }
          break;
        case 'koppen': {
          const q = M.koppen[k];
          if (oc) { c[0] = SEA[0]; c[1] = SEA[1]; c[2] = SEA[2]; } else if (q < 0) { c[0] = c[1] = c[2] = 70; } else { c[0] = KCOL[q][0]; c[1] = KCOL[q][1]; c[2] = KCOL[q][2]; }
          break;
        }
      }
      if (layer !== 'terrain') sh = oc ? (layer === 'koppen' || layer === 'ocean' ? 1 : 0.78) : 1 + (shade[k] - 1) * 0.6;
      const o = k * 4;
      pix[o] = c[0] * sh; pix[o + 1] = c[1] * sh; pix[o + 2] = c[2] * sh; pix[o + 3] = 255;
    }
    cctx.putImageData(cimg, 0, 0);
  }

  // ---------- layout & projection ----------
  const cv = $('map'), ctx = cv.getContext('2d'), fx = $('fx'), fctx = fx.getContext('2d');
  const gcan = document.createElement('canvas'), gctx = gcan.getContext('2d');
  let gimg = null, area = { x: 0, y: 0, w: 1, h: 1 }, map = { x: 0, y: 0, s: 1 }, gr = 100, gc = { x: 0, y: 0 };
  function layout() {
    const W = innerWidth, H = innerHeight, narrow = W <= 760;
    cv.width = fx.width = W; cv.height = fx.height = H;
    let x0 = 0, y0 = 0, x1 = W, y1 = H;
    if (narrow) { if (cardShown) y0 = Math.round(0.34 * H); if (panelShown) y1 = Math.round(0.55 * H); }
    else { if (panelShown) x1 = W - 344; if (cardShown) y1 = H - 214; }
    area = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    const s = Math.max(1, Math.floor(Math.min(area.w / NX, area.h / NY))), sf = Math.min(area.w / NX, area.h / NY);
    map.s = sf >= 2 ? s : sf;                                   // ふつうは整数倍で拡大してドットをそろえる
    map.x = Math.round(area.x + (area.w - NX * map.s) / 2); map.y = Math.round(area.y + (area.h - NY * map.s) / 2);
    gr = Math.max(40, Math.floor(Math.min(area.w, area.h) * 0.45));
    gc = { x: Math.round(area.x + area.w / 2), y: Math.round(area.y + area.h / 2) };
    fctx.clearRect(0, 0, W, H); stillDirty = true;
  }
  // lat/lon (rad) → screen; null when on the far side of the globe
  function project(lat, lon) {
    if (!globe) return [map.x + (lon / DEG + 180) / 360 * NX * map.s, map.y + (90 - lat / DEG) / 180 * NY * map.s];
    const cl = Math.cos(lat), dl = lon - view.lon0, s0 = Math.sin(view.lat0), c0 = Math.cos(view.lat0);
    if (s0 * Math.sin(lat) + c0 * cl * Math.cos(dl) < 0) return null;
    return [gc.x + gr * cl * Math.sin(dl), gc.y - gr * (c0 * Math.sin(lat) - s0 * cl * Math.cos(dl))];
  }
  // screen → { k, lat, lon } or null
  function cellAt(sx, sy) {
    let lat, lon;
    if (!globe) {
      const u = (sx - map.x) / (NX * map.s), v = (sy - map.y) / (NY * map.s);
      if (u < 0 || u >= 1 || v < 0 || v >= 1) return null;
      lon = (u * 360 - 180) * DEG; lat = (90 - v * 180) * DEG;
    } else {
      const x = (sx - gc.x) / gr, y = -(sy - gc.y) / gr, rr = x * x + y * y;
      if (rr >= 1) return null;
      const z = Math.sqrt(1 - rr), s0 = Math.sin(view.lat0), c0 = Math.cos(view.lat0);
      lat = Math.asin(clamp(z * s0 + y * c0, -1, 1)); lon = view.lon0 + Math.atan2(x, z * c0 - y * s0);
    }
    lon = ((lon + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI;
    const j = clamp(Math.floor((90 - lat / DEG) / 2), 0, NY - 1), i = clamp(Math.floor((lon / DEG + 180) / 2), 0, NX - 1);
    return { k: j * NX + i, lat, lon };
  }

  function drawGlobe() {
    const GS = 2, n = Math.ceil(2 * gr / GS);
    if (!gimg || gimg.width !== n) { gcan.width = gcan.height = n; gimg = gctx.createImageData(n, n); }
    const d = gimg.data, s0 = Math.sin(view.lat0), c0 = Math.cos(view.lat0);
    for (let py = 0; py < n; py++) {
      const y = 1 - (py + 0.5) / n * 2;
      for (let px = 0; px < n; px++) {
        const x = (px + 0.5) / n * 2 - 1, rr = x * x + y * y, o = (py * n + px) * 4;
        if (rr > 1) { d[o + 3] = 0; continue; }
        const z = Math.sqrt(1 - rr), lat = Math.asin(clamp(z * s0 + y * c0, -1, 1));
        let lon = view.lon0 + Math.atan2(x, z * c0 - y * s0);
        let i = Math.floor((lon / DEG + 180) / 2) % NX; if (i < 0) i += NX;
        const j = clamp(Math.floor((90 - lat / DEG) / 2), 0, NY - 1), q = (j * NX + i) * 4, l = 0.5 + 0.5 * Math.sqrt(z);
        d[o] = pix[q] * l; d[o + 1] = pix[q + 1] * l; d[o + 2] = pix[q + 2] * l; d[o + 3] = 255;
      }
    }
    gctx.putImageData(gimg, 0, 0);
    ctx.drawImage(gcan, gc.x - gr, gc.y - gr, n * GS, n * GS);
  }

  function draw() {
    ctx.imageSmoothingEnabled = false;
    ctx.fillStyle = '#05060f'; ctx.fillRect(0, 0, cv.width, cv.height);
    if (globe) drawGlobe(); else ctx.drawImage(cbuf, map.x, map.y, NX * map.s, NY * map.s);
    ctx.lineWidth = 2;
    if (sel >= 0) {
      const j = (sel / NX) | 0, i = sel % NX, p = project(LAT[j], Terrain.LON[i]);
      if (p) { ctx.strokeStyle = '#ffcc4d'; const r = Math.max(4, map.s); ctx.strokeRect(Math.round(p[0] - r), Math.round(p[1] - r), 2 * r, 2 * r); }
    }
    if (brush && hover) {
      const p = project(hover.lat, hover.lon);
      if (p) {
        const rpx = (globe ? gr * brushKm / 6371 : brushKm / 222.4 * map.s);
        ctx.strokeStyle = brush > 0 ? '#ffcc4d' : '#6ec8ff';
        ctx.beginPath(); ctx.ellipse(p[0], p[1], globe ? rpx : rpx / Math.max(0.15, Math.cos(hover.lat)), rpx, 0, 0, 2 * Math.PI); ctx.stroke();
      }
    }
  }

  // ---------- wind and current particles ----------
  const NPW = 1500, NPO = 1100;
  const parts = {
    w: { lat: new Float32Array(NPW), lon: new Float32Array(NPW), age: new Float32Array(NPW), n: NPW, color: 'rgba(255,255,255,0.85)', ocean: false },
    o: { lat: new Float32Array(NPO), lon: new Float32Array(NPO), age: new Float32Array(NPO), n: NPO, color: 'rgba(120,240,255,0.95)', ocean: true },
  };
  const LIFE = 90;
  function cellOf(lat, lon) {
    const j = clamp(Math.floor((90 - lat / DEG) / 2), 0, NY - 1);
    let i = Math.floor((lon / DEG + 180) / 2) % NX; if (i < 0) i += NX;
    return j * NX + i;
  }
  function spawn(g, p) {
    for (let t = 0; t < 20; t++) {
      g.lat[p] = Math.asin(2 * Math.random() - 1) * 0.97; g.lon[p] = (2 * Math.random() - 1) * Math.PI;
      if (!g.ocean || M.ocean[cellOf(g.lat[p], g.lon[p])]) break;
    }
    g.age[p] = Math.random() * LIFE;
  }
  for (const g of Object.values(parts)) for (let p = 0; p < g.n; p++) spawn(g, p);
  // 地表の空気は風の集まる所で上へ抜け、風の広がる所へ上から降りてくる。粒子も同じ割合で消し、出す
  const SEC_PER_FRAME = 0.05 * DEG * 6.371e6;
  function lift(g, p, dmax) {
    for (let t = 0; t < 40; t++) {
      g.lat[p] = Math.asin(2 * Math.random() - 1) * 0.97; g.lon[p] = (2 * Math.random() - 1) * Math.PI;
      if (Math.random() * dmax < M.div[cellOf(g.lat[p], g.lon[p])]) break;
    }
    g.age[p] = 0;
  }
  const showFlow = () => ({ w: $('show-wind').checked, o: $('show-ocean').checked });
  const flowField = (g) => [g.ocean ? M.uo : M.u, g.ocean ? M.vo : M.v, (g.ocean ? 1.2 : 0.05) * DEG];
  function moveParticles() {
    fctx.globalCompositeOperation = 'destination-out';
    fctx.fillStyle = 'rgba(0,0,0,0.09)'; fctx.fillRect(0, 0, fx.width, fx.height);
    fctx.globalCompositeOperation = 'source-over';
    const show = showFlow();
    let dmax = 1e-12; for (let k = 0; k < N; k++) if (M.div[k] > dmax) dmax = M.div[k];
    for (const [key, g] of Object.entries(parts)) {
      if (!show[key]) continue;
      const [U, V, kv] = flowField(g);
      fctx.strokeStyle = g.color; fctx.lineWidth = globe ? 1.5 : Math.max(1, Math.min(2, map.s / 2.5)); fctx.beginPath();
      for (let p = 0; p < g.n; p++) {
        const k = cellOf(g.lat[p], g.lon[p]);
        g.age[p]++;
        if (g.age[p] > LIFE || (g.ocean && !M.ocean[k])) { spawn(g, p); continue; }
        if (!g.ocean && M.div[k] < 0 && Math.random() < -M.div[k] * SEC_PER_FRAME) { lift(g, p, dmax); continue; }
        const a = project(g.lat[p], g.lon[p]);
        g.lat[p] += V[k] * kv; g.lon[p] += U[k] * kv / Math.max(0.2, Math.cos(g.lat[p]));
        if (g.lon[p] > Math.PI) g.lon[p] -= 2 * Math.PI; else if (g.lon[p] < -Math.PI) g.lon[p] += 2 * Math.PI;
        if (Math.abs(g.lat[p]) > 1.53) { spawn(g, p); continue; }
        const b = project(g.lat[p], g.lon[p]);
        if (a && b && Math.abs(b[0] - a[0]) < 40) { fctx.moveTo(a[0], a[1]); fctx.lineTo(b[0] + 0.01, b[1]); }
      }
      fctx.stroke();
    }
  }
  // 一時停止中: 粒子は動かさず、今の位置から流れの向きに短い線を引いた静止画にする
  function drawStill() {
    fctx.clearRect(0, 0, fx.width, fx.height);
    const show = showFlow();
    for (const [key, g] of Object.entries(parts)) {
      if (!show[key]) continue;
      const [U, V, kv] = flowField(g);
      fctx.strokeStyle = g.color; fctx.globalAlpha = 0.7; fctx.lineWidth = globe ? 1.5 : Math.max(1, Math.min(2, map.s / 2.5)); fctx.beginPath();
      for (let p = 0; p < g.n; p++) {
        let la = g.lat[p], lo = g.lon[p], a = project(la, lo);
        for (let s = 0; s < 24; s++) {
          const k = cellOf(la, lo);
          if (g.ocean && !M.ocean[k]) break;
          la += V[k] * kv; lo += U[k] * kv / Math.max(0.2, Math.cos(la));
          if (lo > Math.PI) lo -= 2 * Math.PI; else if (lo < -Math.PI) lo += 2 * Math.PI;
          if (Math.abs(la) > 1.53) break;
          const b = project(la, lo);
          if (a && b && Math.abs(b[0] - a[0]) < 40) { fctx.moveTo(a[0], a[1]); fctx.lineTo(b[0] + 0.01, b[1]); }
          a = b;
        }
      }
      fctx.stroke(); fctx.globalAlpha = 1;
    }
  }

  // ---------- HUD, legend, cell card ----------
  const fmtT = (t) => `${t.toFixed(1)} °C`;
  const fmtDur = (s) => (s / 3600 < 48 ? `${(s / 3600).toFixed(s / 3600 < 10 ? 1 : 0)} 時間` : `${(s / 86400).toFixed(s / 86400 < 10 ? 1 : 0)} 日`);
  let yearClock = { t: performance.now(), dt: 0 };
  function hud() {
    const st = running ? '<span class="state">進行中</span>' : '一時停止';
    const lay = annual && layer === 'temp' ? '年平均気温' : annual && layer === 'prec' ? '年降水量' : LAYERS.find((l) => l.key === layer).label;
    $('hud').innerHTML = `${st}　<b>${M.year + 1}</b> 年目 <b>${Climate.month(M) + 1}</b> 月<br>` +
      `平均気温 <b>${fmtT(M.meanT - 273.15)}</b>　陸地 ${(M.landFrac * 100).toFixed(0)}%<br>` +
      `表示: ${lay}${yearClock.dt ? `　1 年 ≈ ${yearClock.dt.toFixed(1)} 秒` : ''}`;
  }
  function legend() {
    const L = $('legend'), bar = (r, a, b, unit) => `<div class="bar" style="background:${r.css()}"></div><div class="bar-ticks"><span>${a}</span><span>${b}</span></div>${unit}`;
    const notYet = '<p class="note">1 年後に表示</p>';
    switch (layer) {
      case 'terrain': L.innerHTML = bar(R.depth, '水深 7000 m', '海面', '') + bar(R.land, '海面', '標高 4800 m', '<p class="note">白: 氷と雪</p>'); break;
      case 'temp': L.innerHTML = bar(R.temp, '−45 °C', '+45 °C', ''); break;
      case 'prec': L.innerHTML = bar(R.prec, '0', '4000 mm/年', ''); break;
      case 'pres': L.innerHTML = bar(R.pres, '低い', '高い', ''); break;
      case 'ocean': L.innerHTML = bar(R.curr, '0', '1.2 m/s', ''); break;
      case 'koppen': {
        if (!M.haveClim) { L.innerHTML = notYet; break; }
        const area = new Float64Array(Koppen.CODES.length); let tot = 0;
        for (let k = 0; k < N; k++) { const q = M.koppen[k]; if (q < 0) continue; const a = Climate.AREA[(k / NX) | 0]; area[q] += a; tot += a; }
        const rows = Koppen.CODES.map((c, q) => [c, area[q] / (tot || 1)]).filter((r) => r[1] > 0.001).sort((a, b) => b[1] - a[1]);
        L.innerHTML = '<p class="note">陸地に占める割合</p><div class="kp">' +
          rows.map(([c, f]) => `<div title="${esc(Koppen.NAMES[c])}"><i style="background:${Koppen.COLORS[c]}"></i><span>${c}</span> ${(100 * f).toFixed(1)}% ${esc(Koppen.NAMES[c])}</div>`).join('') + '</div>';
        break;
      }
    }
  }

  const DIRS = ['北', '北東', '東', '南東', '南', '南西', '西', '北西'];
  const dirIdx = (e, n) => Math.round((((Math.atan2(e, n) / DEG) + 360) % 360) / 45) % 8;
  const windName = (u, v) => { const s = Math.hypot(u, v); return s < 0.3 ? '無風' : `${DIRS[dirIdx(-u, -v)]}の風 ${s.toFixed(1)} m/s`; };
  const flowName = (u, v) => { const s = Math.hypot(u, v); return s < 0.005 ? '流れなし' : `${DIRS[dirIdx(u, v)]}向き ${s.toFixed(2)} m/s`; };
  const latLon = (k) => {
    const la = 90 - ((k / NX | 0) + 0.5) * 2, lo = -180 + (k % NX + 0.5) * 2;
    return `${la >= 0 ? '北緯' : '南緯'} ${Math.abs(la).toFixed(0)}°　${lo >= 0 ? '東経' : '西経'} ${Math.abs(lo).toFixed(0)}°`;
  };

  function climograph(k) {
    const T = [], Pm = [];
    for (let m = 0; m < 12; m++) { T.push(M.Tclim[m * N + k]); Pm.push(M.Pclim[m * N + k]); }
    const W = 380, H = 172, x0 = 34, x1 = W - 40, y0 = 10, y1 = H - 22;
    let tlo = Math.min(-10, Math.floor(Math.min(...T) / 10) * 10), thi = Math.max(30, Math.ceil(Math.max(...T) / 10) * 10);
    const pmx = Math.max(100, Math.ceil(Math.max(...Pm) / 100) * 100);
    const xm = (m) => x0 + (m + 0.5) * (x1 - x0) / 12, yt = (t) => y1 - (t - tlo) / (thi - tlo) * (y1 - y0), yp = (p) => y1 - p / pmx * (y1 - y0);
    let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" font-family="DotGothic16, sans-serif" font-size="10">`;
    s += `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="#0b0c1a"/>`;
    for (let t = tlo; t <= thi; t += 10) s += `<line x1="${x0}" x2="${x1}" y1="${yt(t)}" y2="${yt(t)}" stroke="#3a3f7a" stroke-width="${t === 0 ? 1.5 : 0.5}"/><text x="${x0 - 4}" y="${yt(t) + 3}" fill="#ff8a7a" text-anchor="end">${t}</text>`;
    for (let q = 0; q <= 4; q++) { const p = pmx * q / 4; s += `<text x="${x1 + 4}" y="${yp(p) + 3}" fill="#7fb8ff">${p.toFixed(0)}</text>`; }
    const bw = (x1 - x0) / 12 * 0.7;
    for (let m = 0; m < 12; m++) {
      s += `<rect x="${xm(m) - bw / 2}" y="${yp(Pm[m])}" width="${bw}" height="${y1 - yp(Pm[m])}" fill="#3a7fd0"/>`;
      s += `<text x="${xm(m)}" y="${H - 8}" fill="#9aa0d0" text-anchor="middle">${m + 1}</text>`;
    }
    s += `<polyline fill="none" stroke="#ff6b5a" stroke-width="2" points="${T.map((t, m) => `${xm(m)},${yt(t)}`).join(' ')}"/>`;
    s += T.map((t, m) => `<rect x="${xm(m) - 2}" y="${yt(t) - 2}" width="4" height="4" fill="#ff6b5a"/>`).join('');
    s += `<text x="2" y="${y0 + 2}" fill="#ff8a7a">°C</text><text x="${W - 2}" y="${y0 + 2}" fill="#7fb8ff" text-anchor="end">mm</text>`;
    s += `<text x="${(x0 + x1) / 2}" y="${H}" fill="#9aa0d0" text-anchor="middle">月</text></svg>`;
    return s;
  }
  function showCell() {
    if (sel < 0) return;
    const k = sel, oc = M.ocean[k], h = elev[k] - P.seaLevel, q = M.koppen[k];
    let title = latLon(k) + (oc ? '　海' : '');
    if (!oc && q >= 0) {
      const c = Koppen.CODES[q], rgb = hex(Koppen.COLORS[c]), dark = 0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2] < 120;
      title += `　<span class="kcode" style="background:${Koppen.COLORS[c]};color:${dark ? '#fff' : '#0b0c1a'}">${c}</span>${esc(Koppen.NAMES[c])}`;
    }
    $('cell-title').innerHTML = title;
    $('climograph').innerHTML = M.haveClim ? climograph(k) : '<p class="note">1 年後に表示</p>';
    const rows = [
      [oc ? '水深' : '標高', `${Math.abs(h).toFixed(0)} m`],
      ['今の気温', fmtT(M.Ts[k] - 273.15)],
    ];
    if (M.haveClim) rows.push(['年平均気温', fmtT(M.Tann[k])], ['年降水量', `${M.Pann[k].toFixed(0)} mm`]);
    rows.push(['今の風', windName(M.u[k], M.v[k])]);
    if (oc) rows.push(['今の海流', flowName(M.uo[k], M.vo[k])]);
    if (!oc && q >= 0) rows.push(['気候帯', Koppen.GROUP[Koppen.CODES[q][0]]]);
    $('cell-info').innerHTML = '<table>' + rows.map((r) => `<tr><th>${r[0]}</th><td>${esc(r[1])}</td></tr>`).join('') + '</table>';
  }

  // ---------- controls ----------
  const PARAMS = [
    { key: 'seaLevel', label: '海面の高さ', min: -4000, max: 4000, step: 50, fmt: (v) => `${v > 0 ? '+' : ''}${v} m` },
    { key: 'rho', label: '大気の濃さ', min: 0.05, max: 10, log: true, fmt: (v) => `地球の ${v.toFixed(v < 1 ? 2 : 1)} 倍` },
    { key: 'rotH', label: '自転の周期', min: 3, max: 3000, log: true, fmt: (v) => fmtDur(v * 3600) },
    { key: 'vOrb', label: '公転の速さ', min: 5, max: 80, step: 0.1, fmt: (v) => `${v.toFixed(1)} km/s` },
    { key: 'aAU', label: '恒星からの距離', min: 0.3, max: 5, log: true, fmt: (v) => `${v.toFixed(2)} 天文単位` },
    { key: 'obl', label: '地軸の傾き', min: 0, max: 90, step: 0.5, fmt: (v) => `${v.toFixed(1)}°` },
  ];
  const sliders = {};
  function buildSlider(d, slot, get, set) {
    const wrap = document.createElement('label'); wrap.className = 'param';
    const span = document.createElement('span'); span.textContent = d.label;
    const out = document.createElement('output'), inp = document.createElement('input'); inp.type = 'range';
    if (d.log) { inp.min = 0; inp.max = 1000; inp.step = 1; } else { inp.min = d.min; inp.max = d.max; inp.step = d.step; }
    const toV = (x) => (d.log ? d.min * Math.pow(d.max / d.min, x / 1000) : +x);
    const toX = (v) => (d.log ? Math.round(1000 * Math.log(v / d.min) / Math.log(d.max / d.min)) : v);
    const sync = () => { inp.value = toX(get()); out.textContent = d.fmt(get()); };
    inp.addEventListener('input', () => { set(toV(+inp.value)); out.textContent = d.fmt(get()); });
    wrap.append(span, out, inp); $(slot).appendChild(wrap);
    sync();
    return { sync, wrap };
  }
  function paramsChanged() {
    Climate.update(M); computeShade(); dirty = true;
    sliders.rotH.wrap.classList.toggle('off', P.locked);
    const d = M.d;
    $('derived').innerHTML = [
      `1 年の長さ <b>${(d.yearS / 86400).toFixed(d.yearS < 864000 ? 1 : 0)} 日</b>`,
      P.locked ? '昼と夜 <b>片面がずっと昼</b>' : `昼と夜の周期 <b>${fmtDur(d.solS)}</b>`,
      `恒星の質量 <b>太陽の ${d.mstar.toFixed(2)} 倍</b>`,
      `受け取る光 <b>地球の ${(1 / (P.aAU * P.aAU)).toFixed(2)} 倍</b>`,
    ].join('<br>');
    hud();
  }
  function syncAll() { for (const s of Object.values(sliders)) s.sync(); $('locked').checked = P.locked; paramsChanged(); }

  function newClimate() { M = Climate.create(elev, P); Climate.diagnose(M); yearClock = { t: performance.now(), dt: 0 }; paramsChanged(); legend(); showCell(); stillDirty = true; }
  function setTerrain(kind, seed) { terrain = { kind, seed }; elev = Terrain.generate(seed, kind); newClimate(); }

  const PRESETS = [
    { label: 'デフォルト', p: {}, t: ['random', 3] },
    { label: '海の惑星', p: {}, t: ['water', 6] },
    { label: '潮汐固定', p: { locked: true }, t: ['random', 21] },
    { label: '自転 6 時間', p: { rotH: 6 }, t: ['random', 8] },
    { label: '自転 30 日', p: { rotH: 720 }, t: ['random', 14] },
    { label: '大気が厚い', p: { rho: 2 }, t: ['super', 5] },
    { label: '大気が薄い', p: { rho: 0.3 }, t: ['random', 30] },
    { label: '地軸が横倒し', p: { obl: 90 }, t: ['islands', 9] },
    { label: '超大陸', p: {}, t: ['super', 11] },
    { label: '全球凍結', p: { aAU: 1.3, vOrb: 26.1 }, t: ['random', 17] },
  ];
  // プリセットは地形ごと作り直す。再生中か一時停止中かは変えない
  function runPreset(pr) {
    Object.assign(P, EARTH, pr.p);
    terrain = { kind: pr.t[0], seed: pr.t[1] }; elev = Terrain.generate(pr.t[1], pr.t[0]);
    M = Climate.create(elev, P); Climate.diagnose(M); yearClock = { t: performance.now(), dt: 0 };
    computeShade(); syncAll(); legend(); showCell(); stillDirty = true;
  }

  function setLayer(key) {
    layer = key; dirty = true;
    const flow = LAYERS.find((l) => l.key === key).flow;
    $('show-wind').checked = flow === 'w'; $('show-ocean').checked = flow === 'o'; stillDirty = true;
    for (const b of $('layers').children) b.classList.toggle('on', b.dataset.key === key);
    legend(); hud();
  }
  function setBrush(v) {
    brush = v; cv.style.cursor = v ? 'crosshair' : '';
    for (const c of $('brushes').children) c.classList.toggle('on', +c.dataset.v === v);
    if (v && layer !== 'terrain') setLayer('terrain');
  }
  function updatePlay() { $('play').textContent = running ? '一時停止' : '再生'; hud(); }
  function setPanel(v) { panelShown = v; $('panel').hidden = !v; $('show').hidden = v; $('card').style.right = v && innerWidth > 760 ? '344px' : '0'; layout(); }
  function setCard(v) { cardShown = v; $('card').hidden = !v; $('card-show').hidden = v; layout(); }

  let drag = null;
  function paint(c) {
    Terrain.brush(elev, c.lat, c.lon, brushKm, brush * 300);
    Climate.update(M); computeShade(); dirty = true;
    if (!running) { Climate.diagnose(M); stillDirty = true; }
  }

  function buildUI() {
    for (const l of LAYERS) {
      const b = document.createElement('button'); b.textContent = l.label; b.dataset.key = l.key;
      b.addEventListener('click', () => setLayer(l.key)); $('layers').appendChild(b);
    }
    for (const d of PARAMS) sliders[d.key] = buildSlider(d, 'params', () => P[d.key], (v) => { P[d.key] = d.step ? Math.round(v / d.step) * d.step : v; paramsChanged(); });
    for (const pr of PRESETS) { const b = document.createElement('button'); b.textContent = pr.label; b.addEventListener('click', () => runPreset(pr)); $('presets').appendChild(b); }
    for (const [kind, label] of [['random', '大陸'], ['super', '超大陸'], ['islands', '島'], ['ocean', '海']]) {
      const b = document.createElement('button'); b.textContent = label;
      b.addEventListener('click', () => setTerrain(kind, (Math.random() * 1e9) | 0)); $('terrain-kinds').appendChild(b);
    }
    for (const [v, label] of [[0, 'なし'], [1, '盛る'], [-1, '削る']]) {
      const b = document.createElement('button'); b.textContent = label; b.dataset.v = v;
      b.addEventListener('click', () => setBrush(v));
      $('brushes').appendChild(b);
    }
    $('brushes').children[0].classList.add('on');
    buildSlider({ label: 'ブラシの大きさ', min: 200, max: 2500, step: 50, fmt: (v) => `半径 ${v} km` }, 'brush-size', () => brushKm, (v) => { brushKm = v; });
    buildSlider({ label: '再生速度', min: 1, max: 12, step: 1, fmt: (v) => `${v} 倍` }, 'speed', () => speed, (v) => { speed = v; });
    $('locked').addEventListener('change', (e) => { P.locked = e.target.checked; paramsChanged(); });
    $('annual').addEventListener('change', (e) => { annual = e.target.checked; dirty = true; legend(); hud(); });
    $('globe').addEventListener('change', (e) => { globe = e.target.checked; fctx.clearRect(0, 0, fx.width, fx.height); stillDirty = true; });
    for (const id of ['show-wind', 'show-ocean']) $(id).addEventListener('change', () => { stillDirty = true; });
    $('play').addEventListener('click', () => { running = !running; updatePlay(); });
    $('reset').addEventListener('click', () => newClimate());
    $('hide').addEventListener('click', () => setPanel(false));
    $('show').addEventListener('click', () => setPanel(true));
    $('card-hide').addEventListener('click', () => setCard(false));
    $('card-show').addEventListener('click', () => setCard(true));
    addEventListener('resize', () => { setPanel(panelShown); });
    addEventListener('keydown', (e) => {
      if (e.target.tagName === 'INPUT' && e.target.type !== 'checkbox' && e.target.type !== 'range') return;
      if (e.code === 'Space') { e.preventDefault(); running = !running; updatePlay(); }
      else if (e.key >= '1' && e.key <= '6') setLayer(LAYERS[+e.key - 1].key);
      else if (e.key === 'h' || e.key === 'H') setPanel(!panelShown);
      else if (e.key === 'g' || e.key === 'G') { $('globe').checked = !$('globe').checked; $('globe').dispatchEvent(new Event('change')); }
      else if (e.key === 'w' || e.key === 'W') { $('show-wind').checked = !$('show-wind').checked; stillDirty = true; }
      else if (e.key === 'o' || e.key === 'O') { $('show-ocean').checked = !$('show-ocean').checked; stillDirty = true; }
    });

    // pointer: click = その場所を選ぶ / ブラシ = 盛る・削る（押している間は盛り続ける） / 地球儀はドラッグで回す
    cv.addEventListener('pointerdown', (e) => {
      const c = cellAt(e.clientX, e.clientY);
      cv.setPointerCapture(e.pointerId);
      if (brush && c) { paint(c); drag = { mode: 'brush', t: performance.now() }; return; }
      drag = { mode: 'click', x: e.clientX, y: e.clientY, lon0: view.lon0, lat0: view.lat0, moved: false };
    });
    cv.addEventListener('pointermove', (e) => {
      hover = cellAt(e.clientX, e.clientY);
      if (!drag) return;
      if (drag.mode === 'brush') return;
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      if (Math.abs(dx) + Math.abs(dy) > 4) drag.moved = true;
      if (globe && drag.moved) {
        view.lon0 = drag.lon0 - dx / gr; view.lat0 = clamp(drag.lat0 + dy / gr, -1.45, 1.45);
        fctx.clearRect(0, 0, fx.width, fx.height); stillDirty = true;
      }
    });
    cv.addEventListener('pointerup', (e) => {
      if (drag && drag.mode === 'click' && !drag.moved) {
        const c = cellAt(e.clientX, e.clientY);
        if (c) { sel = c.k; if (!cardShown) setCard(true); showCell(); }
      }
      drag = null;
    });
    cv.addEventListener('pointerleave', () => { hover = null; });
    cv.addEventListener('pointercancel', () => { drag = null; });
  }

  // ---------- main loop ----------
  let frameNo = 0;
  function frame() {
    if (running) {
      const t0 = performance.now();
      for (let n = 0; n < speed && performance.now() - t0 < 35; n++) {
        Climate.step(M);
        if (M.s === 0) {
          const t = performance.now(); yearClock.dt = (t - yearClock.t) / 1000; yearClock.t = t;
          if (layer === 'koppen') legend();
          showCell();
        }
      }
      dirty = true;
    }
    if (drag && drag.mode === 'brush' && hover) { const t = performance.now(); if (t - drag.t > 70) { paint(hover); drag.t = t; } }
    if (dirty) { colorize(); dirty = false; }
    draw();
    if (running) moveParticles(); else if (stillDirty) drawStill();
    stillDirty = false;
    if (++frameNo % 15 === 0) { hud(); if (running && frameNo % 60 === 0) showCell(); }
    requestAnimationFrame(frame);
  }

  buildUI();
  Climate.diagnose(M);
  computeShade();
  setPanel(innerWidth > 760);
  setLayer('temp');
  syncAll();
  updatePlay();
  if (new URLSearchParams(location.search).has('debug')) window.__cl = { get M() { return M; }, P, colorize, draw, setLayer, runPreset: (i) => runPreset(PRESETS[i]) };
  requestAnimationFrame(frame);
})();
