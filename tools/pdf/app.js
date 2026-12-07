// PDF editor. Everything runs in this browser: pdf.js draws the pages, pdf-lib writes the output.
//
// Coordinates. Each source page has a "base frame": the page as pdf.js shows it with its own /Rotate,
// in points, origin top-left, y down (width Wb, height Hb). A page in the list adds an extra clockwise
// rotation E (0, 90, 180, 270); the "display frame" is the base frame turned by E. Items written on a
// page (text, image, rectangle) live in the base frame: centre (cx, cy), size (w, h) in points and a
// clockwise angle a, so they turn with the page. Page numbers and the watermark live in the display frame.
import * as pdfjs from './vendor/pdfjs/pdf.min.mjs';

const VENDOR = new URL('./vendor/pdfjs/', import.meta.url).href;
pdfjs.GlobalWorkerOptions.workerSrc = VENDOR + 'pdf.worker.min.mjs';
const DOC_OPTS = { cMapUrl: VENDOR + 'cmaps/', cMapPacked: true, wasmUrl: VENDOR + 'wasm/', iccUrl: VENDOR + 'iccs/' };
const { PDFDocument, StandardFonts, degrees, rgb } = window.PDFLib;
const $ = (id) => document.getElementById(id);
const DPR = () => window.devicePixelRatio || 1;
const A4 = [595.28, 841.89];
const TEXT_DPI = 300;
const FAM_LATIN = 'Helvetica, Arial, sans-serif';
const FAM_JA = '"Noto Sans JP", "Hiragino Sans", "Hiragino Kaku Gothic ProN", "Yu Gothic", "Meiryo", sans-serif';

// ---------------------------------------------------------------- state
const sources = [];   // {name, bytes, js (pdf.js doc), lib (pdf-lib doc), info: [{w, h}], thumbs: Map}
let pages = [];       // {key, src, idx, rot, items: []}
let sel = new Set(), lastClick = null, nextKey = 1, nextItem = 1;
const undoSt = [], redoSt = [];
let busy = false;

const snap = () => pages.map((p) => ({ ...p, items: p.items.map((it) => ({ ...it })) }));
function remember() { undoSt.push(snap()); if (undoSt.length > 100) undoSt.shift(); redoSt.length = 0; updButtons(); }
function restore(from, to) {
  if (!from.length) return;
  to.push(snap());
  pages = from.pop();
  const keys = new Set(pages.map((p) => p.key));
  sel = new Set([...sel].filter((k) => keys.has(k)));
  renderGrid();
  if (ED.open) { ED.i = Math.min(ED.i, pages.length - 1); if (ED.i < 0) closeEditor(); else edShow(); }
}
const undo = () => restore(undoSt, redoSt);
const redo = () => restore(redoSt, undoSt);

function status(msg, err) { const s = $('status'); s.textContent = msg || ''; s.classList.toggle('err', !!err); }
function updButtons() {
  const has = pages.length > 0, hs = sel.size > 0;
  for (const id of ['rotL', 'rotR', 'dup', 'del']) $(id).disabled = busy || !hs;
  for (const id of ['saveAll', 'saveSplit', 'savePng', 'selAll', 'edit']) $(id).disabled = busy || !has;
  $('saveSel').disabled = busy || !hs;
  $('selClear').disabled = busy || !hs;
  $('undo').disabled = busy || !undoSt.length;
  $('redo').disabled = busy || !redoSt.length;
  $('empty').hidden = has;
  // ページがないときはページの操作を隠す。選んだページの操作は選んだときだけ下のバーに出す
  document.body.classList.toggle('has', has);
  document.body.classList.toggle('hist', undoSt.length + redoSt.length > 0);
  document.body.classList.toggle('selon', hs);
  $('selbar').hidden = !hs;
  $('selN').textContent = `${sel.size} ページ選択`;
  $('saveSel').textContent = `${sel.size} ページを抽出`;
  $('count').textContent = has ? `${pages.length} ページ` : '';
  $('openL').textContent = has ? '追加' : '開く';
  $('pick').disabled = busy || !has;
  // the box shows the selection as numbers, except while it is being typed in
  if (document.activeElement !== $('range')) $('range').value = fmtPages(selIdx());
}

// ---------------------------------------------------------------- frames
const pageInfo = (p) => p.src.info[p.idx];
function dispSize(p) { const { w, h } = pageInfo(p); return p.rot % 180 ? [h, w] : [w, h]; }
// base frame point -> display frame point, and back; E clockwise
function b2d(E, Wb, Hb, x, y) {
  switch (E) { case 90: return [Hb - y, x]; case 180: return [Wb - x, Hb - y]; case 270: return [y, Wb - x]; default: return [x, y]; }
}
function d2b(E, Wb, Hb, X, Y) {
  switch (E) { case 90: return [Y, Hb - X]; case 180: return [Wb - X, Hb - Y]; case 270: return [Wb - Y, X]; default: return [X, Y]; }
}
// a displacement in the display frame -> the base frame (rotate by -E)
function d2bVec(E, dx, dy) {
  switch (E) { case 90: return [dy, -dx]; case 180: return [-dx, -dy]; case 270: return [-dy, dx]; default: return [dx, dy]; }
}
// canvas transform that maps base-frame points (scale k) into a display-frame canvas
function setBaseTransform(ctx, E, Wb, Hb, k) {
  switch (E) {
    case 90: ctx.setTransform(0, k, -k, 0, Hb * k, 0); break;
    case 180: ctx.setTransform(-k, 0, 0, -k, Wb * k, Hb * k); break;
    case 270: ctx.setTransform(0, -k, k, 0, 0, Wb * k); break;
    default: ctx.setTransform(k, 0, 0, k, 0, 0);
  }
}
// point of an item's own frame (origin at its centre, y down) -> the frame the item lives in
function itemPoint(it, lx, ly) {
  const a = it.a * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
  return [it.cx + lx * c - ly * s, it.cy + lx * s + ly * c];
}
// a frame shown with clockwise rotation R (base frame: R = /Rotate) -> PDF user space of the page box
function frameToUser(R, box, dx, dy) {
  const x0 = box.x, y0 = box.y, x1 = box.x + box.width, y1 = box.y + box.height;
  switch (R) { case 90: return [x0 + dy, y0 + dx]; case 180: return [x1 - dx, y0 + dy]; case 270: return [x1 - dy, y1 - dx]; default: return [x0 + dx, y1 - dy]; }
}

// ---------------------------------------------------------------- text
const isLatin = (s) => /^[\x20-\x7e\n]*$/.test(s);
const famOf = (s) => (isLatin(s) ? FAM_LATIN : FAM_JA);
const mctx = document.createElement('canvas').getContext('2d');
function measure(text, size) {
  mctx.font = `${size}px ${famOf(text)}`;
  const lines = text.split('\n');
  let w = 0;
  for (const l of lines) w = Math.max(w, mctx.measureText(l).width);
  return [Math.max(w, size * 0.3), lines.length * size * 1.2];
}
function fitText(it) { [it.w, it.h] = measure(it.text, it.size); }
// text lines drawn into ctx with its origin at the top-left of the item box, 1 unit = 1 pt
function drawTextLines(ctx, it) {
  ctx.font = `${it.size}px ${famOf(it.text)}`;
  ctx.fillStyle = it.color;
  ctx.textBaseline = 'alphabetic';
  it.text.split('\n').forEach((l, i) => ctx.fillText(l, 0, (i * 1.2 + 0.95) * it.size));
}
function textCanvas(it, k) {
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.ceil(it.w * k)); cv.height = Math.max(1, Math.ceil(it.h * k));
  const c = cv.getContext('2d');
  c.scale(k, k);
  drawTextLines(c, it);
  return cv;
}

// ---------------------------------------------------------------- drawing items on a canvas (thumbnails, editor background)
function drawItem(ctx, it) {
  ctx.save();
  ctx.translate(it.cx, it.cy);
  ctx.rotate(it.a * Math.PI / 180);
  ctx.globalAlpha = it.op ?? 1;
  const x = -it.w / 2, y = -it.h / 2;
  if (it.type === 'text') { ctx.translate(x, y); drawTextLines(ctx, it); }
  else if (it.type === 'image') { if (it.bmp) ctx.drawImage(it.bmp, x, y, it.w, it.h); }
  else {
    if (it.fill) { ctx.fillStyle = it.fill; ctx.fillRect(x, y, it.w, it.h); }
    if (it.line) { ctx.strokeStyle = it.line; ctx.lineWidth = it.lw; ctx.strokeRect(x, y, it.w, it.h); }
  }
  ctx.restore();
}
// page number and watermark of the page at list position n, as text items in the display frame
function extras(n, Wd, Hd) {
  const out = [], O = opts();
  if (O.pn) {
    const k = n + (O.pnSkip ? 0 : 1);
    if (!(O.pnSkip && n === 0)) {
      const N = pages.length - (O.pnSkip ? 1 : 0), num = O.pnStart + k - 1;
      const s = O.pnFmt === 'nN' ? `${num} / ${O.pnStart + N - 1}` : O.pnFmt === 'dash' ? `- ${num} -` : O.pnFmt === 'p' ? `p. ${num}` : String(num);
      const it = { type: 'text', text: s, size: O.pnSize, color: '#000000', a: 0, op: 1 };
      fitText(it);
      const m = 28, pos = O.pnPos;
      it.cx = pos[1] === 'c' ? Wd / 2 : pos[1] === 'l' ? m + it.w / 2 : Wd - m - it.w / 2;
      it.cy = pos[0] === 't' ? m + it.h / 2 : Hd - m - it.h / 2;
      out.push(it);
    }
  }
  if (O.wm && O.wmText.trim()) {
    const it = { type: 'text', text: O.wmText, size: O.wmSize, color: O.wmCol, a: -O.wmAng, op: O.wmOp, cx: Wd / 2, cy: Hd / 2 };
    fitText(it);
    out.push(it);
  }
  return out;
}
// the page as it will be saved, drawn into canvas cv at k pixels per point; base: a rendering of the base frame
function composite(cv, p, n, base, k, withItems) {
  const [Wd, Hd] = dispSize(p), { w: Wb, h: Hb } = pageInfo(p);
  cv.width = Math.max(1, Math.round(Wd * k)); cv.height = Math.max(1, Math.round(Hd * k));
  const c = cv.getContext('2d');
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
  setBaseTransform(c, p.rot, Wb, Hb, k);
  if (base) c.drawImage(base, 0, 0, Wb, Hb);
  if (withItems) for (const it of p.items) drawItem(c, it);
  c.setTransform(k, 0, 0, k, 0, 0);
  for (const it of extras(n, Wd, Hd)) drawItem(c, it);
}

// ---------------------------------------------------------------- loading
async function openPdf(name, bytes) {
  let locked = false;
  const task = pdfjs.getDocument({ ...DOC_OPTS, data: bytes.slice() });
  task.onPassword = () => { locked = true; task.destroy(); };
  let js;
  try { js = await task.promise; } catch (e) { throw locked ? new Error('locked') : e; }
  let lib;
  try { lib = await PDFDocument.load(bytes, { updateMetadata: false }); }
  catch (e) { js.loadingTask.destroy(); throw e instanceof window.PDFLib.EncryptedPDFError || /encrypted/i.test(e && e.message) ? new Error('locked') : e; }
  const info = [];
  for (let i = 1; i <= js.numPages; i++) {
    const vp = (await js.getPage(i)).getViewport({ scale: 1 });
    info.push({ w: vp.width, h: vp.height });
  }
  const src = { name, bytes, js, lib, info, thumbs: new Map() };
  sources.push(src);
  return src;
}
async function addPdfPages(name, bytes, at) {
  const src = await openPdf(name, bytes);
  const add = src.info.map((_, idx) => ({ key: nextKey++, src, idx, rot: 0, items: [] }));
  pages.splice(at, 0, ...add);
  if (sources.filter((s) => !s.gen).length === 1 && !src.gen) fillMeta(src.lib);
  return add.length;
}
// JPEG orientation from EXIF; 1 = as stored
function exifOrientation(b) {
  if (b[0] !== 0xff || b[1] !== 0xd8) return 1;
  let i = 2;
  while (i + 4 < b.length) {
    if (b[i] !== 0xff) return 1;
    const m = b[i + 1], len = (b[i + 2] << 8) | b[i + 3];
    if (m === 0xe1 && b[i + 4] === 0x45 && b[i + 5] === 0x78 && b[i + 6] === 0x69 && b[i + 7] === 0x66) {
      const t = i + 10, le = b[t] === 0x49;
      const u16 = (o) => (le ? b[o] | (b[o + 1] << 8) : (b[o] << 8) | b[o + 1]);
      const u32 = (o) => (le ? (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0 : ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0);
      const ifd = t + u32(t + 4), n = u16(ifd);
      for (let e = 0; e < n; e++) { const o = ifd + 2 + e * 12; if (u16(o) === 0x0112) return u16(o + 8); }
      return 1;
    }
    if (m === 0xda) return 1;
    i += 2 + len;
  }
  return 1;
}
// an image file as bytes pdf-lib can embed: PNG and plain JPEG as they are, anything else through a canvas
async function imageBytes(file, maxSide) {
  const raw = new Uint8Array(await file.arrayBuffer());
  const bmp = await createImageBitmap(new Blob([raw], { type: file.type }));
  const isJpg = raw[0] === 0xff && raw[1] === 0xd8, isPng = raw[0] === 0x89 && raw[1] === 0x50;
  const big = Math.max(bmp.width, bmp.height) > maxSide;
  if (!big && ((isJpg && exifOrientation(raw) === 1) || isPng)) return { bytes: raw, png: isPng, bmp, w: bmp.width, h: bmp.height };
  const f = big ? maxSide / Math.max(bmp.width, bmp.height) : 1, cv = document.createElement('canvas');
  cv.width = Math.round(bmp.width * f); cv.height = Math.round(bmp.height * f);
  cv.getContext('2d').drawImage(bmp, 0, 0, cv.width, cv.height);
  const png = !isJpg;
  const blob = await new Promise((r) => cv.toBlob(r, png ? 'image/png' : 'image/jpeg', 0.92));
  const bmp2 = await createImageBitmap(blob);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), png, bmp: bmp2, w: cv.width, h: cv.height };
}
async function addImagePage(file, at) {
  const im = await imageBytes(file, 3600);
  const [W, H] = im.w > im.h ? [A4[1], A4[0]] : A4;
  const d = await PDFDocument.create(), pg = d.addPage([W, H]);
  const img = im.png ? await d.embedPng(im.bytes) : await d.embedJpg(im.bytes);
  const f = Math.min(W / im.w, H / im.h), w = im.w * f, h = im.h * f;
  pg.drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
  const src = await openPdf(file.name, await d.save());
  src.gen = true;
  pages.splice(at, 0, { key: nextKey++, src, idx: 0, rot: 0, items: [] });
}
async function blankSource(W, H) {
  const d = await PDFDocument.create();
  d.addPage([W, H]);
  const src = await openPdf('白紙', await d.save());
  src.gen = true;
  return src;
}

async function addFiles(files) {
  if (busy || !files.length) return;
  setBusy(true);
  remember();
  // added pages go after the selected pages (at the end without a selection) and become the selection
  const s = selected(), after = s.length ? pages.indexOf(s[s.length - 1]) + 1 : 0, at0 = after || pages.length;
  let at = at0, n = 0, bad = [];
  for (const f of files) {
    status(`読み込み中　${f.name}`);
    try {
      const head = new Uint8Array(await f.slice(0, 5).arrayBuffer());
      const isPdf = head[0] === 0x25 && head[1] === 0x50 && head[2] === 0x44 && head[3] === 0x46;
      if (isPdf) { const k = await addPdfPages(f.name, new Uint8Array(await f.arrayBuffer()), at); at += k; n += k; }
      else if (f.type.startsWith('image/')) { await addImagePage(f, at); at++; n++; }
      else bad.push(`${f.name}：PDF か画像（JPEG、PNG など）を選んでください`);
    } catch (e) {
      console.error(e);
      bad.push(e.message === 'locked' ? `${f.name}：パスワードかコピー禁止の設定付き。設定のない PDF を選んでください` : `${f.name}：中身を読めません。別のアプリで開けるか確かめてください`);
    }
  }
  if (!n) undoSt.pop();
  if (n && after) sel = new Set(pages.slice(at0, at0 + n).map((p) => p.key));
  setBusy(false);
  renderGrid();
  const done = after && n ? `${n} ページを ${after} ページ目の後ろに追加` : `${n} ページを追加`;
  status(bad.length ? (n ? done + '　' : '') + 'エラー：' + bad.join('　') : done, bad.length > 0);
}

// ---------------------------------------------------------------- thumbnails
const THUMB = 280;   // device pixels of the longer side
const queue = [];
let rendering = false;
function thumbScale(info) { return THUMB / Math.max(info.w, info.h); }
async function renderBase(src, idx, k) {
  const page = await src.js.getPage(idx + 1), vp = page.getViewport({ scale: k });
  const cv = document.createElement('canvas');
  cv.width = Math.max(1, Math.round(vp.width)); cv.height = Math.max(1, Math.round(vp.height));
  await page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise;
  return cv;
}
function needThumb(src, idx) {
  if (src.thumbs.has(idx) || queue.some((q) => q.src === src && q.idx === idx)) return;
  queue.push({ src, idx });
  pump();
}
async function pump() {
  if (rendering) return;
  rendering = true;
  while (queue.length) {
    const { src, idx } = queue.shift();
    if (src.thumbs.has(idx)) continue;
    try { src.thumbs.set(idx, await renderBase(src, idx, thumbScale(src.info[idx]))); }
    catch (e) { console.error(e); src.thumbs.set(idx, null); }
    for (const card of grid.querySelectorAll('.card')) {
      const p = card._page;
      if (p && p.src === src && p.idx === idx) drawCard(card);
    }
  }
  rendering = false;
}
const io = new IntersectionObserver((ents) => {
  for (const e of ents) if (e.isIntersecting) { const p = e.target._page; if (p) needThumb(p.src, p.idx); }
}, { rootMargin: '300px' });

// ---------------------------------------------------------------- grid
const grid = $('grid');
const SRC_COL = ['#5ac8ff', '#ff9a3c', '#6ee06e', '#c77dff', '#ff5a5a', '#ffd23f'];
const srcColor = (s) => SRC_COL[sources.filter((x) => !x.gen).indexOf(s) % SRC_COL.length];
// opened files (not images or blanks) that still have pages in the list
const usedFiles = () => sources.filter((s) => !s.gen && pages.some((p) => p.src === s));
function renderFiles() {
  const el = $('files'), files = usedFiles();
  el.textContent = '';
  el.hidden = files.length < 2;
  if (el.hidden) return;
  for (const s of files) {
    const keys = pages.filter((p) => p.src === s).map((p) => p.key), b = document.createElement('button');
    b.innerHTML = '<i></i><span></span><small></small>';
    b.querySelector('i').style.background = srcColor(s);
    b.querySelector('span').textContent = s.name;
    b.querySelector('small').textContent = `${keys.length} ページ`;
    b.title = 'このファイルの全ページを選択（Shift・Ctrl で追加）';
    b.addEventListener('click', (e) => {
      if (e.shiftKey || e.ctrlKey || e.metaKey) for (const k of keys) sel.add(k); else sel = new Set(keys);
      lastClick = null; markSel();
    });
    el.appendChild(b);
  }
}
function drawCard(card) {
  const p = card._page;
  composite(card._cv, p, pages.indexOf(p), p.src.thumbs.get(p.idx), thumbScale(pageInfo(p)), true);
  card._cv.style.aspectRatio = `${card._cv.width} / ${card._cv.height}`;
}
function renderGrid() {
  io.disconnect();
  grid.textContent = '';
  const multi = usedFiles().length > 1;
  pages.forEach((p, n) => {
    const card = document.createElement('div');
    card.className = 'card' + (sel.has(p.key) ? ' sel' : '');
    card._page = p;
    const cv = document.createElement('canvas');
    card._cv = cv;
    const cap = document.createElement('div');
    cap.className = 'cap';
    cap.innerHTML = `<b>${n + 1}</b><span></span>`;
    const nm = cap.querySelector('span');
    nm.textContent = p.src.gen ? p.src.name : `${p.src.name} ${p.idx + 1}`;
    nm.title = p.src.name;
    // ファイルが 2 つ以上なら、ファイルごとの色の線で元のファイルを見分ける
    if (multi && !p.src.gen) card.style.borderBottom = '6px solid ' + srcColor(p.src);
    const h = document.createElement('div');
    h.className = 'handle'; h.textContent = '⠿'; h.title = 'ドラッグで並べ替え';
    const ck = document.createElement('div');
    ck.className = 'chk'; ck.textContent = '✓';
    card.append(cv, cap, h, ck);
    if (p.items.length) { const m = document.createElement('div'); m.className = 'mark'; m.textContent = '書込'; card.appendChild(m); }
    grid.appendChild(card);
    drawCard(card);
    io.observe(card);
  });
  renderFiles();
  updButtons();
}
function redrawCards() { for (const c of grid.querySelectorAll('.card')) drawCard(c); }
function markSel() { for (const c of grid.querySelectorAll('.card')) c.classList.toggle('sel', sel.has(c._page.key)); updButtons(); }

// selection and drag to reorder: a mouse can drag the whole card, a finger drags the ⠿ handle
let press = null;
grid.addEventListener('pointerdown', (e) => {
  const card = e.target.closest('.card');
  if (!card || e.button > 0) return;
  const onHandle = !!e.target.closest('.handle');
  if (e.pointerType !== 'mouse' && !onHandle) { press = { card, x: e.clientX, y: e.clientY, tap: true }; return; }
  press = { card, x: e.clientX, y: e.clientY, id: e.pointerId, drag: false, onHandle };
  if (onHandle) e.preventDefault();
});
window.addEventListener('pointermove', (e) => {
  if (!press || press.tap) return;
  if (!press.drag) {
    if (Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return;
    press.drag = true;
    const key = press.card._page.key;
    press.moving = sel.has(key) ? new Set(sel) : new Set([key]);
    for (const c of grid.querySelectorAll('.card')) if (press.moving.has(c._page.key)) c.classList.add('ghost');
    press.mark = document.createElement('div'); press.mark.className = 'insert'; $('drop').appendChild(press.mark);
  }
  if (e.clientY < 70) window.scrollBy(0, -12); else if (e.clientY > innerHeight - 50) window.scrollBy(0, 12);
  press.at = dropIndex(e.clientX, e.clientY);
});
function dropIndex(x, y) {
  const cards = [...grid.querySelectorAll('.card')];
  let best = null, bd = Infinity;
  cards.forEach((c, i) => {
    const r = c.getBoundingClientRect(), d = Math.hypot(x - (r.left + r.width / 2), y - (r.top + r.height / 2));
    if (d < bd) { bd = d; best = [i, r]; }
  });
  if (!best) return pages.length;
  const [i, r] = best, after = x > r.left + r.width / 2, d = $('drop'), dr = d.getBoundingClientRect();
  press.mark.style.left = (after ? r.right + 7 : r.left - 7) - dr.left - d.clientLeft + 'px';
  press.mark.style.top = r.top - dr.top - d.clientTop + 'px'; press.mark.style.height = r.height + 'px';
  return after ? i + 1 : i;
}
window.addEventListener('pointerup', (e) => {
  if (!press) return;
  const pr = press;
  press = null;
  if (pr.tap) {
    if (Math.hypot(e.clientX - pr.x, e.clientY - pr.y) < 10 && e.target.closest('.card') === pr.card) {
      const key = pr.card._page.key;
      sel.has(key) ? sel.delete(key) : sel.add(key);
      lastClick = key; markSel();
    }
    return;
  }
  if (pr.drag) {
    pr.mark.remove();
    for (const c of grid.querySelectorAll('.ghost')) c.classList.remove('ghost');
    const at = pr.at ?? pages.length, mv = pr.moving;
    const moving = pages.filter((p) => mv.has(p.key)), before = pages.slice(0, at).filter((p) => !mv.has(p.key)).length;
    const rest = pages.filter((p) => !mv.has(p.key));
    const next = [...rest.slice(0, before), ...moving, ...rest.slice(before)];
    if (next.some((p, i) => p !== pages[i])) { remember(); pages = next; renderGrid(); }
    return;
  }
  if (pr.onHandle) return;
  // click: each click selects or unselects the page; Shift adds the pages from the last clicked one
  const key = pr.card._page.key, a = pages.findIndex((p) => p.key === lastClick), b = pages.findIndex((p) => p.key === key);
  if (e.shiftKey && a >= 0) for (let i = Math.min(a, b); i <= Math.max(a, b); i++) sel.add(pages[i].key);
  else sel.has(key) ? sel.delete(key) : sel.add(key);
  lastClick = key;
  markSel();
});
window.addEventListener('pointercancel', () => {
  if (press && press.drag) { press.mark.remove(); for (const c of grid.querySelectorAll('.ghost')) c.classList.remove('ghost'); }
  press = null;
});
grid.addEventListener('dblclick', (e) => { const card = e.target.closest('.card'); if (card) openEditor(pages.indexOf(card._page)); });

// ---------------------------------------------------------------- page numbers as text: "1-3, 5, 8-"
const selIdx = () => pages.reduce((a, p, i) => (sel.has(p.key) && a.push(i), a), []);
// sorted 0-based indices -> "1-3, 5"
function fmtPages(idx) {
  const out = [];
  for (let i = 0; i < idx.length; i++) {
    let j = i;
    while (j + 1 < idx.length && idx[j + 1] === idx[j] + 1) j++;
    out.push(j > i ? `${idx[i] + 1}-${idx[j] + 1}` : `${idx[i] + 1}`);
    i = j;
  }
  return out.join(', ');
}
// "1-3, 5, 8-" -> sorted 0-based indices of a list of N pages, or an error message
function parsePages(text, N) {
  const s = text.normalize('NFKC').replace(/[〜~ー−–—‐]/g, '-').replace(/\s*-\s*/g, '-').trim();
  if (!s) return { err: 'ページ番号を入れてください。例 1-3, 5, 8-' };
  const set = new Set();
  for (const t of s.split(/[,、;\s]+/).filter(Boolean)) {
    let m = /^(\d+)$/.exec(t), a, b;
    if (m) a = b = +m[1];
    else if ((m = /^(\d*)-(\d*)$/.exec(t)) && (m[1] || m[2])) { a = m[1] ? +m[1] : 1; b = m[2] ? +m[2] : N; }
    else return { err: `「${t}」はページ番号として読めません。1-3, 5, 8- の形で入れてください` };
    if (a > b) [a, b] = [b, a];
    if (a < 1 || b > N) return { err: `ページは 1〜${N} で指定してください。「${t}」は範囲外` };
    for (let i = a; i <= b; i++) set.add(i - 1);
  }
  return { idx: [...set].sort((x, y) => x - y) };
}
function pickPages() {
  if (!pages.length) return;
  const r = parsePages($('range').value, pages.length);
  if (r.err) { status('エラー：' + r.err, true); return; }
  status('');
  sel = new Set(r.idx.map((i) => pages[i].key));
  lastClick = null;
  markSel();
  const c = grid.children[r.idx[0]];
  if (c) c.scrollIntoView({ block: 'nearest' });
}

// ---------------------------------------------------------------- page operations
const selected = () => pages.filter((p) => sel.has(p.key));
function rotate(d) { const s = selected(); if (!s.length) return; remember(); for (const p of s) p.rot = (p.rot + d + 360) % 360; renderGrid(); }
function duplicate() {
  const s = selected(); if (!s.length) return;
  remember();
  const next = [], add = new Set();
  for (const p of pages) {
    next.push(p);
    if (sel.has(p.key)) { const q = { ...p, key: nextKey++, items: p.items.map((it) => ({ ...it, id: nextItem++ })) }; next.push(q); add.add(q.key); }
  }
  pages = next; sel = add; renderGrid();
}
function removeSel() { if (!sel.size) return; remember(); pages = pages.filter((p) => !sel.has(p.key)); sel.clear(); renderGrid(); }
async function addBlank() {
  if (busy) return;
  const s = selected(), ref = s.length ? s[s.length - 1] : pages[pages.length - 1];
  const [W, H] = ref ? dispSize(ref) : A4;
  setBusy(true);
  const src = await blankSource(W, H);
  setBusy(false);
  remember();
  const at = ref ? pages.indexOf(ref) + 1 : pages.length, p = { key: nextKey++, src, idx: 0, rot: 0, items: [] };
  pages.splice(at, 0, p);
  sel = new Set([p.key]);
  renderGrid();
}

// ---------------------------------------------------------------- options
function opts() {
  return {
    pn: $('pnOn').checked, pnPos: $('pnPos').value, pnFmt: $('pnFmt').value, pnStart: Math.round(+$('pnStart').value || 0),
    pnSize: Math.max(4, +$('pnSize').value || 11), pnSkip: $('pnSkip').checked,
    wm: $('wmOn').checked, wmText: $('wmText').value, wmSize: Math.max(8, +$('wmSize').value || 60), wmOp: +$('wmOp').value,
    wmAng: +$('wmAng').value || 0, wmCol: $('wmCol').value,
  };
}
for (const id of ['pnOn', 'pnPos', 'pnFmt', 'pnStart', 'pnSize', 'pnSkip', 'wmOn', 'wmText', 'wmSize', 'wmOp', 'wmAng', 'wmCol']) {
  $(id).addEventListener('input', () => { redrawCards(); if (ED.open) edBackground(); });
}
function fillMeta(lib) {
  const set = (id, v) => { if (!$(id).value && v) $(id).value = v; };
  try { set('mTitle', lib.getTitle()); set('mAuthor', lib.getAuthor()); set('mSubject', lib.getSubject()); set('mKeys', lib.getKeywords()); } catch (e) { /* no info dictionary */ }
}
$('mClear').addEventListener('click', () => { for (const id of ['mTitle', 'mAuthor', 'mSubject', 'mKeys']) $(id).value = ''; });

// ---------------------------------------------------------------- writing the PDF
const hex = (c) => rgb(parseInt(c.slice(1, 3), 16) / 255, parseInt(c.slice(3, 5), 16) / 255, parseInt(c.slice(5, 7), 16) / 255);
async function pngOf(cv) { return new Uint8Array(await (await new Promise((r) => cv.toBlob(r, 'image/png'))).arrayBuffer()); }
async function drawItemPdf(out, pg, ctx, box, R, it) {
  const th = degrees(R - it.a), op = it.op ?? 1;
  const corner = () => frameToUser(R, box, ...itemPoint(it, -it.w / 2, it.h / 2));
  if (it.type === 'text' && isLatin(it.text)) {
    it.text.split('\n').forEach((l, i) => {
      if (!l) return;
      const [x, y] = frameToUser(R, box, ...itemPoint(it, -it.w / 2, -it.h / 2 + (i * 1.2 + 0.95) * it.size));
      pg.drawText(l, { x, y, size: it.size, font: ctx.font, color: hex(it.color), rotate: th, opacity: op });
    });
  } else if (it.type === 'text' || it.type === 'image') {
    let img;
    if (it.type === 'image') {
      img = ctx.imgs.get(it.imgKey);
      if (!img) { img = it.png ? await out.embedPng(it.bytes) : await out.embedJpg(it.bytes); ctx.imgs.set(it.imgKey, img); }
    } else img = await out.embedPng(await pngOf(textCanvas(it, TEXT_DPI / 72)));
    const [x, y] = corner();
    pg.drawImage(img, { x, y, width: it.w, height: it.h, rotate: th, opacity: op });
  } else {
    const [x, y] = corner(), o = { x, y, width: it.w, height: it.h, rotate: th };
    if (it.fill) Object.assign(o, { color: hex(it.fill), opacity: op });
    if (it.line) Object.assign(o, { borderColor: hex(it.line), borderWidth: it.lw, borderOpacity: op });
    if (it.fill || it.line) pg.drawRectangle(o);
  }
}
async function build(list, progress) {
  const out = await PDFDocument.create();
  const ctx = { font: await out.embedFont(StandardFonts.Helvetica), imgs: new Map() };
  // one copyPages call per source keeps shared fonts and images single; a page used twice needs another call
  const copies = new Map(), bySrc = new Map();
  list.forEach((p, i) => { if (!bySrc.has(p.src)) bySrc.set(p.src, []); bySrc.get(p.src).push(i); });
  for (const [src, idxs] of bySrc) {
    let rest = idxs;
    while (rest.length) {
      const seen = new Set(), now = [], later = [];
      for (const i of rest) { if (seen.has(list[i].idx)) later.push(i); else { seen.add(list[i].idx); now.push(i); } }
      const got = await out.copyPages(src.lib, now.map((i) => list[i].idx));
      now.forEach((i, k) => copies.set(i, got[k]));
      rest = later;
    }
  }
  for (let i = 0; i < list.length; i++) {
    if (progress) progress(i, list.length);
    const p = list[i], pg = copies.get(i);
    out.addPage(pg);
    const B = ((pg.getRotation().angle % 360) + 360) % 360, T = (B + p.rot) % 360, box = pg.getCropBox();
    pg.setRotation(degrees(T));
    for (const it of p.items) await drawItemPdf(out, pg, ctx, box, B, it);
    const [Wd, Hd] = dispSize(p);
    // page numbers follow the position in the whole list, as the thumbnails show them
    const n = pages.indexOf(p);
    for (const it of extras(n >= 0 ? n : i, Wd, Hd)) await drawItemPdf(out, pg, ctx, box, T, it);
  }
  const t = $('mTitle').value.trim(), a = $('mAuthor').value.trim(), s = $('mSubject').value.trim(), kw = $('mKeys').value.trim();
  if (t) out.setTitle(t);
  if (a) out.setAuthor(a);
  if (s) out.setSubject(s);
  if (kw) out.setKeywords(kw.split(/[,、\s]+/).filter(Boolean));
  return out.save();
}
// every page replaced by a JPEG of itself
async function rasterize(bytes, dpi, q, progress) {
  const js = await pdfjs.getDocument({ ...DOC_OPTS, data: bytes.slice() }).promise;
  const out = await PDFDocument.create();
  for (let i = 1; i <= js.numPages; i++) {
    if (progress) progress(i - 1, js.numPages);
    const page = await js.getPage(i), vp = page.getViewport({ scale: dpi / 72 });
    const cv = document.createElement('canvas');
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const c = cv.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: c, viewport: vp }).promise;
    const jpg = new Uint8Array(await (await new Promise((r) => cv.toBlob(r, 'image/jpeg', q))).arrayBuffer());
    const img = await out.embedJpg(jpg), W = vp.width * 72 / dpi, H = vp.height * 72 / dpi;
    out.addPage([W, H]).drawImage(img, { x: 0, y: 0, width: W, height: H });
    cv.width = cv.height = 0;
  }
  js.loadingTask.destroy();
  const t = $('mTitle').value.trim();
  if (t) out.setTitle(t);
  return out.save();
}
async function pngPages(bytes, dpi, progress) {
  const js = await pdfjs.getDocument({ ...DOC_OPTS, data: bytes.slice() }).promise, res = [];
  for (let i = 1; i <= js.numPages; i++) {
    if (progress) progress(i - 1, js.numPages);
    const page = await js.getPage(i), vp = page.getViewport({ scale: dpi / 72 }), cv = document.createElement('canvas');
    cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
    const c = cv.getContext('2d');
    c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height);
    await page.render({ canvasContext: c, viewport: vp }).promise;
    res.push(await pngOf(cv));
    cv.width = cv.height = 0;
  }
  js.loadingTask.destroy();
  return res;
}

// ZIP without compression (PDF and PNG are compressed already)
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(b) { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function zip(files) {
  const enc = new TextEncoder(), parts = [], cen = [];
  const d = new Date(), time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1), date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  let off = 0;
  for (const f of files) {
    const name = enc.encode(f.name), crc = crc32(f.data), n = f.data.length;
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true); h.setUint16(4, 20, true); h.setUint16(6, 0x0800, true); h.setUint16(8, 0, true);
    h.setUint16(10, time, true); h.setUint16(12, date, true); h.setUint32(14, crc, true); h.setUint32(18, n, true); h.setUint32(22, n, true);
    h.setUint16(26, name.length, true); h.setUint16(28, 0, true);
    parts.push(new Uint8Array(h.buffer), name, f.data);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, 0x0800, true); c.setUint16(10, 0, true);
    c.setUint16(12, time, true); c.setUint16(14, date, true); c.setUint32(16, crc, true); c.setUint32(20, n, true); c.setUint32(24, n, true);
    c.setUint16(28, name.length, true); c.setUint32(42, off, true);
    cen.push(new Uint8Array(c.buffer), name);
    off += 30 + name.length + n;
  }
  const csize = cen.reduce((a, b) => a + b.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, csize, true); e.setUint32(16, off, true);
  return new Blob([...parts, ...cen, new Uint8Array(e.buffer)], { type: 'application/zip' });
}
function download(name, data, type) {
  const url = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type }));
  const a = document.createElement('a');
  a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
const baseName = () => { const s = sources.find((x) => !x.gen) || sources[0]; return s ? s.name.replace(/\.[^.]+$/, '').replace(/[\\/:*?"<>|]/g, '_') || 'document' : 'document'; };
const pad = (n, w) => String(n).padStart(w, '0');
const mb = (n) => (n / 1048576 < 0.1 ? Math.max(1, Math.round(n / 1024)) + ' KB' : (n / 1048576).toFixed(1) + ' MB');

function setBusy(b) { busy = b; updButtons(); }
async function run(label, fn) {
  if (busy) return;
  setBusy(true);
  try { await fn((i, n) => status(`${label}　${i + 1} / ${n}`)); }
  catch (e) { console.error(e); status(`エラー：書き出しに失敗（${e && e.message ? e.message : e}）。ページを減らして保存し直してください`, true); }
  setBusy(false);
}
async function finalBytes(list, prog) {
  let bytes = await build(list, prog);
  if ($('rasterOn').checked) bytes = await rasterize(bytes, +$('rasterDpi').value, +$('rasterQ').value, (i, n) => prog(i, n));
  return bytes;
}
$('saveAll').addEventListener('click', () => run('書き出し中', async (prog) => {
  const b = await finalBytes(pages, prog);
  download(`${baseName()}_edited.pdf`, b, 'application/pdf');
  status(`保存　${pages.length} ページ　${mb(b.length)}`);
}));
$('saveSel').addEventListener('click', () => run('書き出し中', async (prog) => {
  const list = selected(), b = await finalBytes(list, prog), tag = fmtPages(selIdx()).replace(/, /g, '_');
  download(`${baseName()}_${tag.length <= 40 ? 'p' + tag : 'selected'}.pdf`, b, 'application/pdf');
  status(`保存　${list.length} ページ　${mb(b.length)}`);
}));
$('saveSplit').addEventListener('click', () => run('分割中', async (prog) => {
  const files = [], w = String(pages.length).length;
  for (let i = 0; i < pages.length; i++) {
    prog(i, pages.length);
    let b = await build([pages[i]]);
    if ($('rasterOn').checked) b = await rasterize(b, +$('rasterDpi').value, +$('rasterQ').value);
    files.push({ name: `${baseName()}_p${pad(i + 1, Math.max(2, w))}.pdf`, data: b });
  }
  const z = zip(files);
  download(`${baseName()}_pages.zip`, z);
  status(`保存　${files.length} ファイル　${mb(z.size)}`);
}));
$('savePng').addEventListener('click', () => run('PNG に変換中', async (prog) => {
  const list = sel.size ? selected() : pages, dpi = +$('pngDpi').value;
  const pngs = await pngPages(await build(list), dpi, prog), w = String(list.length).length;
  const num = (i) => pages.indexOf(list[i]) + 1;
  if (pngs.length === 1) { download(`${baseName()}_p${num(0)}.png`, pngs[0], 'image/png'); status(`保存　PNG 1 枚　${mb(pngs[0].length)}`); return; }
  const z = zip(pngs.map((d, i) => ({ name: `${baseName()}_p${pad(num(i), Math.max(2, w))}.png`, data: d })));
  download(`${baseName()}_png.zip`, z);
  status(`保存　PNG ${pngs.length} 枚　${mb(z.size)}`);
}));

// ---------------------------------------------------------------- editor
const ED = { open: false, i: 0, tool: 'move', item: null, k: 1, base: null, baseKey: '', pending: null };
const stage = $('stage'), sheet = $('sheet'), itemsEl = $('items'), ecv = $('eCanvas');
function openEditor(i) {
  if (!pages.length) return;
  ED.open = true; ED.i = Math.max(0, Math.min(pages.length - 1, i)); ED.item = null;
  $('editor').hidden = false;
  document.body.style.overflow = 'hidden';
  setTool('move');
  edShow();
}
function closeEditor() {
  ED.open = false; ED.item = null; ED.base = null; ED.baseKey = '';
  $('editor').hidden = true;
  document.body.style.overflow = '';
  renderGrid();
}
function setTool(t) {
  ED.tool = t;
  for (const b of document.querySelectorAll('.ebar .tool')) b.classList.toggle('on', b.dataset.tool === t);
  sheet.classList.toggle('placing', t !== 'move');
  if (t !== 'move' && ED.item) { ED.item = null; edItems(); }
  $('hint').textContent = t === 'move' ? '書き込みを押して選択、ドラッグで移動、右下の四角で拡大縮小' : 'ページを押して配置';
}
const curPage = () => pages[ED.i];
async function edShow() {
  const p = curPage();
  if (!p) return;
  $('ePage').textContent = `${ED.i + 1} / ${pages.length}`;
  $('ePrev').disabled = ED.i <= 0; $('eNext').disabled = ED.i >= pages.length - 1;
  const [Wd, Hd] = dispSize(p);
  const aw = Math.max(100, stage.clientWidth - 32), ah = Math.max(100, stage.clientHeight - 32);
  ED.k = Math.min(aw / Wd, ah / Hd);
  sheet.style.width = Wd * ED.k + 'px'; sheet.style.height = Hd * ED.k + 'px';
  ecv.style.width = Wd * ED.k + 'px'; ecv.style.height = Hd * ED.k + 'px';
  const key = `${sources.indexOf(p.src)}:${p.idx}:${(ED.k * DPR()).toFixed(3)}`, fresh = ED.baseKey !== key;
  if (fresh) { ED.baseKey = key; ED.base = null; }
  edItems();
  edBackground();
  if (fresh) {
    try { const b = await renderBase(p.src, p.idx, ED.k * DPR()); if (ED.baseKey === key) { ED.base = b; edBackground(); } }
    catch (e) { console.error(e); }
  }
}
function edBackground() {
  const p = curPage();
  if (!p) return;
  const k = ED.k * DPR(), base = ED.base, { w } = pageInfo(p);
  composite(ecv, p, ED.i, base, base ? base.width / w : k, false);
}
function edItems() {
  const p = curPage(), { w: Wb, h: Hb } = pageInfo(p), k = ED.k, E = p.rot;
  itemsEl.textContent = '';
  for (const it of p.items) {
    const el = document.createElement('div');
    el.className = 'item ' + it.type + (ED.item === it ? ' sel' : '');
    el._it = it;
    const [X, Y] = b2d(E, Wb, Hb, it.cx, it.cy);
    Object.assign(el.style, { left: (X - it.w / 2) * k + 'px', top: (Y - it.h / 2) * k + 'px', width: it.w * k + 'px', height: it.h * k + 'px', transform: `rotate(${it.a + E}deg)`, opacity: it.op ?? 1 });
    if (it.type === 'text') {
      const cv = textCanvas(it, k * DPR());
      cv.style.width = '100%'; cv.style.height = '100%'; cv.style.display = 'block';
      el.appendChild(cv);
    } else if (it.type === 'image') {
      const img = document.createElement('img'); img.src = it.url; img.alt = ''; el.appendChild(img);
    } else {
      el.style.background = it.fill || 'transparent';
      el.style.boxShadow = it.line ? `inset 0 0 0 ${Math.max(1, it.lw * k)}px ${it.line}` : 'none';
    }
    const rs = document.createElement('div'); rs.className = 'rs'; el.appendChild(rs);
    itemsEl.appendChild(el);
  }
  edProps();
}
function edProps() {
  const it = ED.item;
  $('pText').hidden = !it || it.type !== 'text';
  $('pRect').hidden = !it || it.type !== 'rect';
  $('pOp').hidden = !it;
  $('hint').hidden = !!it;
  if (!it) return;
  if (it.type === 'text') { if (document.activeElement !== $('tText')) $('tText').value = it.text; $('tSize').value = it.size; $('tColor').value = it.color; }
  if (it.type === 'rect') {
    $('rFillOn').checked = !!it.fill; $('rFill').value = it.fill || it.fill0 || '#ffffff';
    $('rLineOn').checked = !!it.line; $('rLine').value = it.line || it.line0 || '#d03030'; $('rLw').value = it.lw;
  }
  $('iOp').value = it.op ?? 1;
}
// pointer position -> display frame and base frame points (pt)
function edPoint(e) {
  const r = sheet.getBoundingClientRect(), p = curPage(), { w, h } = pageInfo(p);
  const X = (e.clientX - r.left) / ED.k, Y = (e.clientY - r.top) / ED.k;
  return { X, Y, b: d2b(p.rot, w, h, X, Y) };
}
function newItem(type, at, extra) {
  const p = curPage(), it = { id: nextItem++, type, cx: at[0], cy: at[1], a: (360 - p.rot) % 360, op: 1, ...extra };
  remember();
  p.items.push(it);
  ED.item = it;
  setTool('move');
  edItems();
  return it;
}
let edDrag = null;
sheet.addEventListener('pointerdown', (e) => {
  if (e.button > 0) return;
  const p = curPage(), pt = edPoint(e), itEl = e.target.closest('.item');
  if (ED.tool !== 'move' && !itEl) {
    e.preventDefault();
    const { w } = pageInfo(p);
    if (ED.tool === 'text') {
      const it = newItem('text', pt.b, { text: 'テキスト', size: 16, color: '#000000' });
      fitText(it); edItems();
      setTimeout(() => { const t = $('tText'); t.focus(); t.select(); }, 0);
    } else if (ED.tool === 'rect') newItem('rect', pt.b, { w: 120, h: 60, fill: null, fill0: '#ffffff', line: '#d03030', line0: '#d03030', lw: 2 });
    else if (ED.tool === 'white') newItem('rect', pt.b, { w: 140, h: 30, fill: '#ffffff', fill0: '#ffffff', line: null, line0: '#000000', lw: 1 });
    else if (ED.tool === 'image') { ED.pending = pt.b; ED.pendingW = 0.35 * Math.min(w, pageInfo(p).h); $('imgFile').click(); }
    return;
  }
  if (!itEl) { ED.item = null; edItems(); return; }
  e.preventDefault();
  const it = itEl._it;
  if (ED.item !== it) { ED.item = it; for (const el of itemsEl.children) el.classList.toggle('sel', el._it === it); edProps(); }
  remember();
  edDrag = { it, el: itEl, resize: !!e.target.closest('.rs'), X: pt.X, Y: pt.Y, cx: it.cx, cy: it.cy, w: it.w, h: it.h, size: it.size, moved: false };
  sheet.setPointerCapture(e.pointerId);
});
sheet.addEventListener('pointermove', (e) => {
  if (!edDrag) return;
  const d = edDrag, it = d.it, p = curPage(), pt = edPoint(e);
  d.moved = true;
  if (!d.resize) {
    const [dx, dy] = d2bVec(p.rot, pt.X - d.X, pt.Y - d.Y);
    it.cx = d.cx + dx; it.cy = d.cy + dy;
  } else {
    // pointer in the item's own frame; the item keeps its centre
    const a = -it.a * Math.PI / 180, vx = pt.b[0] - it.cx, vy = pt.b[1] - it.cy;
    const lx = Math.abs(vx * Math.cos(a) - vy * Math.sin(a)), ly = Math.abs(vx * Math.sin(a) + vy * Math.cos(a));
    if (it.type === 'rect') { it.w = Math.max(4, 2 * lx); it.h = Math.max(4, 2 * ly); }
    else {
      const f = Math.max(0.05, Math.max(lx / (d.w / 2), ly / (d.h / 2)));
      if (it.type === 'image') { it.w = d.w * f; it.h = d.h * f; }
      else { it.size = Math.max(4, Math.round(d.size * f * 2) / 2); fitText(it); }
    }
  }
  edItems();
});
const edUp = () => { if (edDrag) { if (!edDrag.moved) undoSt.pop(), updButtons(); edDrag = null; } };
sheet.addEventListener('pointerup', edUp);
sheet.addEventListener('pointercancel', edUp);
$('imgFile').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f || !ED.pending) return;
  try {
    const im = await imageBytes(f, 2400), w = ED.pendingW, h = w * im.h / im.w;
    newItem('image', ED.pending, { w, h, bytes: im.bytes, png: im.png, bmp: im.bmp, url: URL.createObjectURL(new Blob([im.bytes], { type: im.png ? 'image/png' : 'image/jpeg' })), imgKey: 'i' + nextItem });
  } catch (err) { console.error(err); status('エラー：画像を読めません。JPEG か PNG を選んでください', true); }
  ED.pending = null;
});
function edDelete() { const p = curPage(), it = ED.item; if (!it) return; remember(); p.items = p.items.filter((x) => x !== it); ED.item = null; edItems(); }
// property inputs: one undo step per focus
let propStep = false;
function prop(id, fn, ev = 'input') {
  const el = $(id);
  el.addEventListener('focus', () => { propStep = false; });
  el.addEventListener(ev, () => { const it = ED.item; if (!it) return; if (!propStep) { remember(); propStep = true; } fn(it, el); edItems(); });
  el.addEventListener('change', () => { propStep = false; });
}
prop('tText', (it, el) => { it.text = el.value || ' '; fitText(it); });
prop('tSize', (it, el) => { it.size = Math.max(4, +el.value || 16); fitText(it); });
prop('tColor', (it, el) => { it.color = el.value; });
prop('rFillOn', (it, el) => { it.fill = el.checked ? $('rFill').value : null; }, 'change');
prop('rFill', (it, el) => { it.fill0 = el.value; if (it.fill) it.fill = el.value; });
prop('rLineOn', (it, el) => { it.line = el.checked ? $('rLine').value : null; }, 'change');
prop('rLine', (it, el) => { it.line0 = el.value; if (it.line) it.line = el.value; });
prop('rLw', (it, el) => { it.lw = Math.max(0.5, +el.value || 1); });
prop('iOp', (it, el) => { it.op = +el.value; });
for (const b of document.querySelectorAll('.ebar .tool')) b.addEventListener('click', () => setTool(b.dataset.tool));
$('eDel').addEventListener('click', edDelete);
$('eClose').addEventListener('click', closeEditor);
$('ePrev').addEventListener('click', () => { if (ED.i > 0) { ED.i--; ED.item = null; edShow(); } });
$('eNext').addEventListener('click', () => { if (ED.i < pages.length - 1) { ED.i++; ED.item = null; edShow(); } });
new ResizeObserver(() => { if (ED.open) edShow(); }).observe(stage);

// ---------------------------------------------------------------- buttons, keys, drop
$('file').addEventListener('change', (e) => { const f = [...e.target.files]; e.target.value = ''; addFiles(f); });
$('blank').addEventListener('click', addBlank);
$('selAll').addEventListener('click', () => { sel = new Set(pages.map((p) => p.key)); markSel(); });
$('selNone').addEventListener('click', () => { sel.clear(); markSel(); });
$('selClear').addEventListener('click', () => { sel.clear(); markSel(); });
$('pick').addEventListener('click', pickPages);
// the "ほかの形式" menu closes after a choice or a press outside it
const more = $('more');
for (const id of ['saveSplit', 'savePng']) $(id).addEventListener('click', () => { more.open = false; });
document.addEventListener('pointerdown', (e) => { if (more.open && !more.contains(e.target)) more.open = false; });
$('range').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); pickPages(); } });
$('rotL').addEventListener('click', () => rotate(-90));
$('rotR').addEventListener('click', () => rotate(90));
$('dup').addEventListener('click', duplicate);
$('del').addEventListener('click', removeSel);
$('edit').addEventListener('click', () => { const s = selected(); openEditor(s.length ? pages.indexOf(s[0]) : 0); });
$('undo').addEventListener('click', undo);
$('redo').addEventListener('click', redo);
const drop = $('drop');
for (const ev of ['dragenter', 'dragover']) drop.addEventListener(ev, (e) => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) { e.preventDefault(); drop.classList.add('over'); } });
drop.addEventListener('dragleave', (e) => { if (e.target === drop) drop.classList.remove('over'); });
drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); addFiles([...e.dataTransfer.files]); });
window.addEventListener('dragover', (e) => e.preventDefault());
window.addEventListener('drop', (e) => e.preventDefault());

window.addEventListener('keydown', (e) => {
  const tag = e.target.tagName, typing = tag === 'TEXTAREA' || (tag === 'INPUT' && !['checkbox', 'range', 'color'].includes(e.target.type)) || tag === 'SELECT';
  const mod = e.ctrlKey || e.metaKey;
  if (mod && (e.key === 'z' || e.key === 'Z') && !typing) { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
  if (mod && (e.key === 'y' || e.key === 'Y') && !typing) { e.preventDefault(); redo(); return; }
  if (typing) return;
  if (ED.open) {
    if (e.key === 'Escape') closeEditor();
    else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); edDelete(); }
    else if (e.key === 'ArrowLeft') $('ePrev').click();
    else if (e.key === 'ArrowRight') $('eNext').click();
    return;
  }
  if (mod && (e.key === 'a' || e.key === 'A')) { e.preventDefault(); sel = new Set(pages.map((p) => p.key)); markSel(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { if (sel.size) { e.preventDefault(); removeSel(); } }
  else if (e.key === 'Escape') { sel.clear(); markSel(); }
});

updButtons();
if (/[?&]debug\b/.test(location.search)) {
  window.__pdf = { get pages() { return pages; }, sources, addFiles, build, rasterize, pngPages, zip, crc32, openEditor, closeEditor, get ED() { return ED; }, sel: () => sel, setSel: (k) => { sel = new Set(k); markSel(); }, rotate, duplicate, removeSel, addBlank, undo, redo, newItem, fitText, PDFDocument, pdfjs, composite, extras, parsePages, fmtPages };
}
