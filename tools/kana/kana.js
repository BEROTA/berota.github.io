// Half-width katakana converter. Full-width katakana (and optionally hiragana, ASCII, spaces) become
// half-width; voiced kana split into base + ﾞ/ﾟ. The other direction joins them back with NFC.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const DAK = String.fromCharCode(0x3099), HAN = String.fromCharCode(0x309A); // combining voiced / semi-voiced marks
  const IDSP = String.fromCharCode(0x3000); // full-width space

  // U+FF61..U+FF9F and their full-width partners, in the same order
  let H = '';
  for (let c = 0xFF61; c <= 0xFF9F; c++) H += String.fromCharCode(c);
  const F = '。「」、・ヲァィゥェォャュョッーアイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワン゛゜';
  const toH = new Map(), toF = new Map();
  for (let i = 0; i < H.length; i++) { toH.set(F[i], H[i]); toF.set(H[i], F[i]); }
  toH.set(DAK, 'ﾞ');
  toH.set(HAN, 'ﾟ');
  // no half-width form exists: nearest large kana
  const NEAR = { 'ヮ': 'ﾜ', 'ヵ': 'ｶ', 'ヶ': 'ｹ', 'ヰ': 'ｲ', 'ヱ': 'ｴ' };

  function half(s, o) {
    let out = '', n = 0;
    const near = new Map();
    for (const ch of s) {
      const cp = ch.codePointAt(0);
      if (o.alnum && cp >= 0xFF01 && cp <= 0xFF5E) { out += String.fromCharCode(cp - 0xFEE0); n++; continue; }
      if (o.space && cp === 0x3000) { out += ' '; n++; continue; }
      const c = o.hira && cp >= 0x3041 && cp <= 0x3096 ? String.fromCharCode(cp + 0x60) : ch;
      let r = toH.get(c);
      if (r === undefined) {
        const d = c.normalize('NFD'); // ガ → カ + U+3099
        if (d.length === 2 && (d[1] === DAK || d[1] === HAN)) {
          const base = toH.get(d[0]) || NEAR[d[0]];
          if (base) { r = base + toH.get(d[1]); if (!toH.has(d[0])) near.set(c, r); }
        } else if (NEAR[c]) { r = NEAR[c]; near.set(c, r); }
      }
      if (r === undefined) out += ch; else { out += r; n++; }
    }
    return { out, n, near };
  }

  function full(s, o) {
    let out = '', n = 0;
    const a = Array.from(s);
    for (let i = 0; i < a.length; i++) {
      const ch = a[i], cp = ch.codePointAt(0);
      if (o.alnum && cp >= 0x21 && cp <= 0x7E) { out += String.fromCharCode(cp + 0xFEE0); n++; continue; }
      if (o.space && cp === 0x20) { out += IDSP; n++; continue; }
      const f = toF.get(ch);
      if (f === undefined) { out += ch; continue; }
      const m = a[i + 1] === 'ﾞ' ? DAK : a[i + 1] === 'ﾟ' ? HAN : '';
      const j = m && (f + m).normalize('NFC');
      if (j && j.length === 1) { out += j; i++; } else out += f;
      n++;
    }
    return { out, n, near: new Map() };
  }

  const src = $('src'), out = $('out'), status = $('status');
  let mode = 'half';
  function run() {
    const o = { hira: $('hira').checked, alnum: $('alnum').checked, space: $('space').checked };
    const r = mode === 'half' ? half(src.value, o) : full(src.value, o);
    out.value = r.out;
    let msg = src.value ? `${r.n.toLocaleString('ja-JP')} 文字を変換` : '';
    if (r.near.size) msg += `。半角にない字は近い字に：${[...r.near].map(([a, b]) => a + '→' + b).join(' ')}`;
    status.textContent = msg;
  }
  function setMode(m) {
    mode = m;
    $('toHalf').classList.toggle('on', m === 'half');
    $('toFull').classList.toggle('on', m === 'full');
    $('hiraL').hidden = m === 'full';
    run();
  }

  async function copy(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (e) { /* fall back below */ }
    const t = document.createElement('textarea');
    t.value = text;
    document.body.append(t);
    t.select();
    const ok = document.execCommand('copy');
    t.remove();
    return ok;
  }

  src.addEventListener('input', run);
  for (const id of ['hira', 'alnum', 'space']) $(id).addEventListener('change', run);
  $('toHalf').addEventListener('click', () => setMode('half'));
  $('toFull').addEventListener('click', () => setMode('full'));
  $('copy').addEventListener('click', async () => {
    if (!out.value) { status.textContent = 'コピーする結果がありません。左に文字を入れてください'; return; }
    status.textContent = (await copy(out.value)) ? 'コピーしました' : 'コピーできませんでした。結果を選んで Ctrl+C でコピーしてください';
  });
  $('clear').addEventListener('click', () => { src.value = ''; run(); src.focus(); });

  run();
  if (/[?&]debug\b/.test(location.search)) window.__kana = { half, full };
})();
