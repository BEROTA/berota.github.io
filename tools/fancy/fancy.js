// Decorative letters: Latin letters and digits mapped to Unicode look-alikes (mathematical alphanumerics,
// enclosed letters, small capitals, ...). Each row copies its text on click.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const U = String.fromCodePoint;
  const STRIKE = U(0x336), UNDER = U(0x332), IDSP = U(0x3000); // combining long stroke, combining low line, full-width space
  const SAMPLE = 'BEROTA 2026';

  // A-Z, a-z, 0-9 start points in Mathematical Alphanumeric Symbols; its holes sit in Letterlike Symbols
  function math(u, l, d, holes) {
    return (ch) => {
      if (holes && holes[ch]) return holes[ch];
      const c = ch.charCodeAt(0);
      if (ch.length === 1 && c >= 65 && c <= 90) return u ? U(u + c - 65) : ch;
      if (ch.length === 1 && c >= 97 && c <= 122) return l ? U(l + c - 97) : ch;
      if (ch.length === 1 && c >= 48 && c <= 57) return d ? U(d + c - 48) : ch;
      return ch;
    };
  }
  function table(from, to) {
    const m = new Map(), t = Array.from(to);
    Array.from(from).forEach((c, i) => m.set(c, t[i]));
    return (ch) => m.get(ch) || ch;
  }
  const upper = (f) => (ch) => f(/^[a-z]$/.test(ch) ? ch.toUpperCase() : ch);
  const both = (f, g) => (ch) => { const r = f(ch); return r !== ch ? r : g(ch); };
  const DIG = '0123456789';
  const KATA = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヰヱヲ';

  const STYLES = [
    ['太字', math(0x1D400, 0x1D41A, 0x1D7CE)],
    ['斜体', math(0x1D434, 0x1D44E, 0, { h: 'ℎ' })],
    ['太字斜体', math(0x1D468, 0x1D482)],
    ['筆記体', math(0x1D49C, 0x1D4B6, 0, { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' })],
    ['太字筆記体', math(0x1D4D0, 0x1D4EA)],
    ['ひげ文字', math(0x1D504, 0x1D51E, 0, { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' })],
    ['太字ひげ文字', math(0x1D56C, 0x1D586)],
    ['黒板太字', math(0x1D538, 0x1D552, 0x1D7D8, { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' })],
    ['サンセリフ', math(0x1D5A0, 0x1D5BA, 0x1D7E2)],
    ['サンセリフ太字', math(0x1D5D4, 0x1D5EE, 0x1D7EC)],
    ['サンセリフ斜体', math(0x1D608, 0x1D622)],
    ['サンセリフ太字斜体', math(0x1D63C, 0x1D656)],
    ['等幅', math(0x1D670, 0x1D68A, 0x1D7F6)],
    ['全角', (ch) => { const c = ch.charCodeAt(0); return ch === ' ' ? IDSP : ch.length === 1 && c > 0x20 && c < 0x7F ? U(c + 0xFEE0) : ch; }],
    ['丸囲み', both(math(0x24B6, 0x24D0), table(DIG, '⓪①②③④⑤⑥⑦⑧⑨'))],
    ['黒丸囲み', both(upper(math(0x1F150)), table(DIG, '⓿❶❷❸❹❺❻❼❽❾'))],
    ['四角囲み', upper(math(0x1F130))],
    ['黒四角囲み', upper(math(0x1F170))],
    ['括弧', both(math(0x1F110, 0x249C), table('123456789', '⑴⑵⑶⑷⑸⑹⑺⑻⑼'))],
    ['スモールキャピタル', table('abcdefghijklmnopqrstuvwxyz', 'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡxʏᴢ')],
    ['上付き', table('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789+-=()',
      'ᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖᑫʳˢᵗᵘᵛʷˣʸᶻᴬᴮᶜᴰᴱᶠᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᑫᴿˢᵀᵁⱽᵂˣʸᶻ⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾')],
    ['下付き', table('aehijklmnoprstuvx0123456789+-=()', 'ₐₑₕᵢⱼₖₗₘₙₒₚᵣₛₜᵤᵥₓ₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎')],
    ['上下反転', table('abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,\'!?()[]{}<>_&"',
      'ɐqɔpǝɟƃɥᴉɾʞlɯuodbɹsʇnʌʍxʎz∀ꓭƆᗡƎℲ⅁HIſꓘ⅂WNOԀΌꓤSꓕ∩ΛMX⅄Z0ƖᄅƐㄣϛ9ㄥ86˙\',¡¿)(][}{><‾⅋„'), true],
    ['丸囲みカナ', (ch) => {
      const c = ch.charCodeAt(0), k = c >= 0x3041 && c <= 0x3096 ? U(c + 0x60) : ch, i = KATA.indexOf(k);
      return i >= 0 ? U(0x32D0 + i) : ch;
    }],
    ['取り消し線', (ch) => ch + STRIKE],
    ['下線', (ch) => ch + UNDER],
  ];

  // full-width letters and digits count as plain ASCII here
  const norm = (s) => s.replace(/[０-９Ａ-Ｚａ-ｚ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  function conv(f, s, flip) {
    let o = '';
    for (const ch of norm(s)) o += ch === '\n' ? ch : f(ch);
    return flip ? Array.from(o).reverse().join('') : o;
  }

  const src = $('src'), list = $('list'), status = $('status');
  const rows = STYLES.map(([name, f, flip]) => {
    const b = document.createElement('button');
    b.className = 'item';
    b.innerHTML = '<span class="nm"></span><span class="tx"></span>';
    b.firstChild.textContent = name;
    b.addEventListener('click', async () => {
      const t = b.lastChild.textContent;
      status.textContent = (await copy(t)) ? `コピーしました：${name}` : 'コピーできませんでした。文字を選んで Ctrl+C でコピーしてください';
      b.classList.add('done');
      setTimeout(() => b.classList.remove('done'), 700);
    });
    list.append(b);
    return { b, f, flip };
  });
  function run() {
    const s = src.value || SAMPLE;
    for (const r of rows) r.b.lastChild.textContent = conv(r.f, s, r.flip);
    list.classList.toggle('sample', !src.value);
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
  run();
  if (/[?&]debug\b/.test(location.search)) window.__fancy = { STYLES, conv };
})();
