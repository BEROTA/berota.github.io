// Character counter: graphemes, graphemes without white space, English words, lines and paragraphs.
// Everything stays in the browser; the text is kept in localStorage between visits.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const ta = $('text'), KEY = 'berota-count-text';
  const seg = typeof Intl !== 'undefined' && Intl.Segmenter ? new Intl.Segmenter('ja', { granularity: 'grapheme' }) : null;

  // user-perceived characters: an emoji or a base letter with combining marks counts as one
  function graphemes(s) {
    if (!s) return 0;
    if (!seg) return Array.from(s).length;
    let n = 0;
    for (const _ of seg.segment(s)) n++;
    return n;
  }
  // a run of Latin letters and digits is one word; ' ’ - . inside the run keep it one word (don't, well-known, 3.14)
  const WORD = /[\p{Script=Latin}\p{Nd}]+(?:['’\-.][\p{Script=Latin}\p{Nd}]+)*/gu;
  const words = (s) => (s.match(WORD) || []).length;
  const lines = (s) => (s ? s.split('\n').length : 0);
  const paras = (s) => s.split(/\n\s*\n/).filter((p) => p.trim()).length;
  const noSpace = (s) => s.replace(/\s/g, '');

  const fmt = (n) => n.toLocaleString('ja-JP');
  function update() {
    const s = ta.value;
    $('nAll').textContent = fmt(graphemes(s));
    $('nNoSp').textContent = fmt(graphemes(noSpace(s)));
    $('nWord').textContent = fmt(words(s));
    $('nLine').textContent = fmt(lines(s));
    $('nPara').textContent = fmt(paras(s));
    updateSel();
  }
  function updateSel() {
    const a = ta.selectionStart, b = ta.selectionEnd;
    if (document.activeElement !== ta || a === b) { $('sel').textContent = ''; return; }
    const s = ta.value.slice(a, b);
    $('sel').textContent = `選択中　文字数 ${fmt(graphemes(s))}　空白・改行なし ${fmt(graphemes(noSpace(s)))}　英単語 ${fmt(words(s))}`;
  }

  let saveTimer = 0;
  ta.addEventListener('input', () => {
    update();
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => { try { localStorage.setItem(KEY, ta.value); } catch (e) { /* storage full or blocked */ } }, 400);
  });
  document.addEventListener('selectionchange', updateSel);
  ta.addEventListener('blur', updateSel);
  $('clear').addEventListener('click', () => {
    ta.value = '';
    try { localStorage.removeItem(KEY); } catch (e) { /* blocked */ }
    update();
    ta.focus();
  });

  try { ta.value = localStorage.getItem(KEY) || ''; } catch (e) { /* blocked */ }
  update();
  if (/[?&]debug\b/.test(location.search)) window.__count = { graphemes, words, lines, paras, noSpace };
})();
