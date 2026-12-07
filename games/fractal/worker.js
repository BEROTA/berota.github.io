// CPU renderer (float64): runs the JS that Formula.compile emitted, one band of rows per message.
'use strict';
let src = null, fn = null;
onmessage = (e) => {
  const m = e.data;
  if (m.src !== src) { src = m.src; fn = new Function(src)(); }
  const out = new Float32Array(m.w * m.h);
  fn(out, m.w, m.h, m.x0, m.y0, m.s, m.julia, m.kr, m.ki, m.max, m.deg);
  postMessage({ gen: m.gen, pass: m.pass, row: m.row, w: m.w, h: m.h, out }, [out.buffer]);
};
