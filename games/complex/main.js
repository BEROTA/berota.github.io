// Domain colouring: hue = arg f(z), stripes = log2 |f(z)|, drawn per pixel in a WebGL2 fragment shader.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const cv = $('view'), box = $('viewBox'), hud = $('hud'), panel = $('panel');
  const DPR = Math.min(2, window.devicePixelRatio || 1);
  const H0 = 4;                        // view height counted as ×1
  const MIN_PX = 2e-6;                 // smallest pixel size (relative to |center|) in float32
  const OPT = { vars: ['z'], fns: [...Formula.FN, ...Formula.SPECIAL], empty: '式を入れてください。例 z^3 - 1' };

  const PRESETS = [
    { label: 'z', f: 'z', v: [0, 0, 4] },
    { label: 'z³ − 1', f: 'z^3 - 1', v: [0, 0, 3] },
    { label: '(z² − 1)/(z² + 1)', f: '(z^2 - 1)/(z^2 + 1)', v: [0, 0, 4] },
    { label: 'z + 1/z', f: 'z + 1/z', v: [0, 0, 5] },
    { label: 'sin z', f: 'sin(z)', v: [0, 0, 8] },
    { label: 'exp(1/z)', f: 'exp(1/z)', v: [0, 0, 1.2] },
    { label: 'log z', f: 'log(z)', v: [0, 0, 4] },
    { label: '√z', f: 'sqrt(z)', v: [0, 0, 4] },
    { label: 'Γ(z)', f: 'gamma(z)', v: [-1.5, 0, 8] },
    { label: 'ζ(z)', f: 'zeta(z)', v: [-2, 15, 40] },
  ];

  const S = { f: 'zeta(z)', x: -2, y: 15, h: 40, opt: 3 };
  let home = [-2, 15, 40], evalF = null, hover = null, atLimit = false;

  // ---------------------------------------------------------------- WebGL2
  let gl = null;
  try { gl = document.createElement('canvas').getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, preserveDrawingBuffer: true }); } catch (e) { gl = null; }
  const glc = gl ? gl.canvas : null;
  let prog = null, U = null, special = false;
  if (gl) {
    cv.replaceWith(glc);
    glc.id = 'view';
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  }
  const view = gl ? glc : cv;
  const VS = '#version 300 es\nlayout(location = 0) in vec2 p;\nvoid main() { gl_Position = vec4(p, 0.0, 1.0); }';
  function fragSource(expr, sp) {
    return `#version 300 es
precision highp float;
uniform vec2 uC;
uniform float uS;
uniform vec2 uR;
uniform int uOpt;
out vec4 o;
${Formula.GLSL_LIB}${sp ? Formula.GLSL_SPECIAL : ''}
vec3 hue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
void main() {
  vec2 z = uC + (gl_FragCoord.xy - 0.5 * uR) * uS;
  vec2 w = ${expr};
  if (isnan(w.x) || isnan(w.y)) { o = vec4(0.5, 0.5, 0.5, 1.0); return; }
  float mx = max(abs(w.x), abs(w.y));
  if (isinf(mx)) { o = vec4(1.0); return; }
  if (mx == 0.0) { o = vec4(0.0, 0.0, 0.0, 1.0); return; }
  vec2 u = w / mx;
  float lm = log2(mx) + 0.5 * log2(dot(u, u));
  float a = atan(w.y, w.x) / 6.2831853;
  vec3 col = hue(fract(a));
  if ((uOpt & 8) != 0) {
    float t = atan(exp2(clamp(lm, -60.0, 60.0))) / 1.5707963;
    col = t < 0.5 ? col * (2.0 * t) : mix(col, vec3(1.0), 2.0 * t - 1.0);
  }
  float sh = 1.0;
  if ((uOpt & 1) != 0) sh *= mix(1.0, 0.7 + 0.3 * fract(lm), clamp(1.5 - 2.0 * fwidth(lm), 0.0, 1.0));
  if ((uOpt & 2) != 0) { float ph = a * 12.0; sh *= mix(1.0, 0.8 + 0.2 * fract(ph), clamp(1.5 - 2.0 * fwidth(ph), 0.0, 1.0)); }
  col *= sh;
  if ((uOpt & 4) != 0 && lm < 60.0) {
    vec2 fw = fwidth(w);
    vec2 g = abs(fract(w + 0.5) - 0.5) / max(fw, vec2(1e-30));
    float line = (1.0 - clamp(min(g.x, g.y) - 0.5, 0.0, 1.0)) * clamp(2.0 - 8.0 * max(fw.x, fw.y), 0.0, 1.0);
    col = mix(col, vec3(0.04), line * 0.85);
  }
  o = vec4(col, 1.0);
}`;
  }
  function build(frag) {
    const sh = (type, src) => {
      const s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) { const log = gl.getShaderInfoLog(s); gl.deleteShader(s); throw new Error(log); }
      return s;
    };
    const vs = sh(gl.VERTEX_SHADER, VS), fs = sh(gl.FRAGMENT_SHADER, frag);
    const p = gl.createProgram();
    gl.attachShader(p, vs); gl.attachShader(p, fs);
    gl.linkProgram(p);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) { const log = gl.getProgramInfoLog(p); gl.deleteProgram(p); throw new Error(log); }
    const u = {};
    for (const n of ['uC', 'uS', 'uR', 'uOpt', 'uE']) u[n] = gl.getUniformLocation(p, n);
    return { p, u };
  }

  // ---------------------------------------------------------------- drawing
  let raf = 0;
  function requestRender() { if (!raf) raf = requestAnimationFrame(render); saveHashSoon(); }
  function render() {
    raf = 0;
    if (!prog || !view.width) return;
    const w = view.width, h = view.height;
    gl.viewport(0, 0, w, h);
    gl.useProgram(prog);
    gl.uniform2f(U.uC, S.x, S.y);
    gl.uniform1f(U.uS, S.h / h);
    gl.uniform2f(U.uR, w, h);
    gl.uniform1i(U.uOpt, S.opt);
    if (special) gl.uniform1fv(U.uE, Float32Array.from(Formula.E));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    updHud();
  }
  function resize() {
    const w = Math.max(1, Math.round(box.clientWidth * DPR)), h = Math.max(1, Math.round(box.clientHeight * DPR));
    if (w === view.width && h === view.height) return;
    view.width = w; view.height = h;
    S.h = clampH(S.h);
    requestRender();
  }
  new ResizeObserver(resize).observe(box);

  // ---------------------------------------------------------------- HUD
  const fmtC = (x, y, d) => `${x.toFixed(d)} ${y < 0 ? '−' : '+'} ${Math.abs(y).toFixed(d)}i`;
  const fmtN = (x) => { const a = Math.abs(x); return a !== 0 && (a >= 1e5 || a < 1e-3) ? x.toExponential(2).replace('e+', 'e') : x.toFixed(4); };
  const fmtM = (m) => (m < 1e4 ? (m >= 100 ? m.toFixed(0) : m.toPrecision(3)) : m.toExponential(1).replace('e+', 'e'));
  function updHud() {
    const s = S.h / (view.height || 1);
    const d = Math.min(12, Math.max(2, Math.ceil(-Math.log10(s)) + 1));
    let t = `倍率 <b>×${fmtM(H0 / S.h)}</b>${atLimit ? '（上限）' : ''}<br>中心 <b>${fmtC(S.x, S.y, d)}</b>`;
    if (hover && evalF) {
      const [x, y] = hover, [u, v] = evalF(x, y);
      t += `<br>z <b>${fmtC(x, y, d)}</b>`;
      if (Number.isFinite(u) && Number.isFinite(v)) {
        t += `<br>f(z) <b>${fmtN(u)} ${v < 0 ? '−' : '+'} ${fmtN(Math.abs(v))}i</b>` +
          `<br>|f| <b>${fmtN(Math.hypot(u, v))}</b>　偏角 <b>${((Math.atan2(v, u) * 180) / Math.PI).toFixed(1)}°</b>`;
      } else t += '<br>f(z) <b>∞</b>';
    }
    hud.innerHTML = t;
  }

  // ---------------------------------------------------------------- view
  function clampH(h) {
    const lim = MIN_PX * Math.max(1, Math.abs(S.x), Math.abs(S.y)) * (view.height || 1);
    atLimit = h <= lim * 1.0001;
    return Math.min(1e4, Math.max(lim, h));
  }
  function setView(v) { S.x = v[0]; S.y = v[1]; S.h = clampH(v[2]); }
  const devXY = (e) => { const r = view.getBoundingClientRect(); return [(e.clientX - r.left) * DPR, (e.clientY - r.top) * DPR]; };
  function toWorld(px, py) { const s = S.h / view.height; return [S.x + (px - view.width / 2) * s, S.y - (py - view.height / 2) * s]; }
  function zoomAt(px, py, f, qx = px, qy = py) {
    const [wx, wy] = toWorld(px, py);
    S.h = clampH(S.h * f);
    const s = S.h / view.height;
    S.x = wx - (qx - view.width / 2) * s;
    S.y = wy + (qy - view.height / 2) * s;
    requestRender();
  }
  function pan(dx, dy) { const s = S.h / view.height; S.x -= dx * s; S.y += dy * s; S.h = clampH(S.h); requestRender(); }
  function goHome() { setView(home); requestRender(); }

  const ptrs = new Map();
  view.style.touchAction = 'none';
  view.addEventListener('pointerdown', (e) => {
    view.setPointerCapture(e.pointerId);
    const q = devXY(e);
    ptrs.set(e.pointerId, q);
    view.classList.add('drag');
    if (e.pointerType !== 'mouse') { hover = toWorld(q[0], q[1]); updHud(); }
  });
  view.addEventListener('pointermove', (e) => {
    const p = ptrs.get(e.pointerId), q = devXY(e);
    if (!p) {
      if (e.pointerType === 'mouse') { hover = toWorld(q[0], q[1]); updHud(); }
      return;
    }
    if (ptrs.size === 1) pan(q[0] - p[0], q[1] - p[1]);
    else if (ptrs.size === 2) {
      const o = [...ptrs.values()].find((v) => v !== p);
      const m0 = [(p[0] + o[0]) / 2, (p[1] + o[1]) / 2], m1 = [(q[0] + o[0]) / 2, (q[1] + o[1]) / 2];
      const d0 = Math.hypot(p[0] - o[0], p[1] - o[1]), d1 = Math.hypot(q[0] - o[0], q[1] - o[1]);
      if (d0 > 0 && d1 > 0) zoomAt(m0[0], m0[1], d0 / d1, m1[0], m1[1]);
    }
    p[0] = q[0]; p[1] = q[1];
  });
  const endPtr = (e) => { ptrs.delete(e.pointerId); if (!ptrs.size) view.classList.remove('drag'); };
  view.addEventListener('pointerup', endPtr);
  view.addEventListener('pointercancel', endPtr);
  view.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse' && hover) { hover = null; updHud(); } });
  view.addEventListener('wheel', (e) => {
    e.preventDefault();
    const dy = e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
    const [px, py] = devXY(e);
    zoomAt(px, py, Math.exp(Math.max(-300, Math.min(300, dy)) * 0.002));
  }, { passive: false });
  view.addEventListener('dblclick', (e) => { const [px, py] = devXY(e); zoomAt(px, py, e.shiftKey ? 2 : 0.5); });

  // ---------------------------------------------------------------- formula
  const fIn = $('f'), errEl = $('err');
  function showErr(msg) { errEl.textContent = msg || ''; errEl.hidden = !msg; fIn.classList.toggle('bad', !!msg); }
  function apply() {
    let ast;
    try { ast = Formula.parse(fIn.value, OPT); } catch (e) { if (!e.user) throw e; showErr(e.message); return false; }
    if (!gl) return false;
    const expr = Formula.glsl(ast), sp = /c(zeta|gamma)\(/.test(expr);
    let b;
    try { b = build(fragSource(expr, sp)); } catch (e) {
      console.warn('GPU shader:', e.message);
      showErr(`エラー：GPU で式を組み立てられませんでした。式を短くしてください。今の式は ${fIn.value.length} 文字`);
      return false;
    }
    showErr(null);
    if (prog) gl.deleteProgram(prog);
    prog = b.p; U = b.u; special = sp;
    const J = Formula.js(ast, 't');
    const fn = new Function('H', 'zr', 'zi', `${J.code}return [${J.R}, ${J.I}];`);
    evalF = (x, y) => fn(Formula.H, x, y);
    S.f = fIn.value;
    [...$('presets').children].forEach((el, k) => el.classList.toggle('on', PRESETS[k].f === S.f));
    requestRender();
    return true;
  }
  let fTimer = 0;
  fIn.addEventListener('input', () => { clearTimeout(fTimer); fTimer = setTimeout(apply, 300); });
  fIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(fTimer); apply(); } });
  PRESETS.forEach((p) => {
    const b = document.createElement('button');
    b.textContent = p.label;
    b.addEventListener('click', () => { fIn.value = p.f; home = p.v.slice(); setView(home); apply(); b.blur(); });
    $('presets').appendChild(b);
  });

  // ---------------------------------------------------------------- display options
  const boxes = [...document.querySelectorAll('input[data-bit]')];
  const syncOpt = () => boxes.forEach((b) => { b.checked = (S.opt & +b.dataset.bit) !== 0; });
  boxes.forEach((b) => b.addEventListener('change', () => { S.opt ^= +b.dataset.bit; syncOpt(); requestRender(); b.blur(); }));
  // legend: CSS conic angles run clockwise from the top, the argument runs counter-clockwise from the right
  $('wheel').style.background = `conic-gradient(${Array.from({ length: 13 }, (_, k) => `hsl(${(((90 - 30 * k) % 360) + 360) % 360} 100% 50%) ${30 * k}deg`).join(', ')})`;

  // ---------------------------------------------------------------- state in the URL
  let hashTimer = 0;
  function saveHashSoon() {
    clearTimeout(hashTimer);
    hashTimer = setTimeout(() => history.replaceState(null, '', '#' + new URLSearchParams({ f: S.f, x: S.x, y: S.y, h: S.h, o: S.opt }).toString()), 400);
  }
  function loadHash() {
    const q = new URLSearchParams(location.hash.slice(1));
    if (!q.get('f')) return false;
    const num = (k, d) => { const v = parseFloat(q.get(k)); return Number.isFinite(v) ? v : d; };
    fIn.value = q.get('f');
    S.x = num('x', 0); S.y = num('y', 0); S.h = Math.max(1e-12, num('h', 4));
    S.opt = Math.round(num('o', 3)) & 15;
    const pr = PRESETS.find((p) => p.f === fIn.value);
    home = pr ? pr.v.slice() : [0, 0, 4];
    return true;
  }

  // ---------------------------------------------------------------- buttons, keys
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
  click('zin', () => zoomAt(view.width / 2, view.height / 2, 0.5));
  click('zout', () => zoomAt(view.width / 2, view.height / 2, 2));
  click('home', goHome);
  click('hide', () => setPanel(false));
  click('show', () => setPanel(true));
  click('save', () => {
    view.toBlob((b) => {
      const a = document.createElement('a');
      a.href = URL.createObjectURL(b);
      a.download = 'complex.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    });
  });
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' && e.target.type === 'text') return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const w = view.width, h = view.height;
    switch (e.key) {
      case '+': case '=': case ';': zoomAt(w / 2, h / 2, 0.5); break;
      case '-': case '_': zoomAt(w / 2, h / 2, 2); break;
      case 'ArrowLeft': pan(0.1 * w, 0); break;
      case 'ArrowRight': pan(-0.1 * w, 0); break;
      case 'ArrowUp': pan(0, 0.1 * h); break;
      case 'ArrowDown': pan(0, -0.1 * h); break;
      case '0': goHome(); break;
      case 'h': case 'H': setPanel(panel.hidden); break;
      default: return;
    }
    e.preventDefault();
  });

  // ---------------------------------------------------------------- start
  if (!loadHash()) { fIn.value = S.f; setView(home); }
  syncOpt();
  if (!gl) showErr('エラー：WebGL2 が必要です。Chrome・Edge・Firefox・Safari の新しい版で開いてください');
  else apply();
  resize();
})();
