// Mojibake fixer. Text saved in encoding A and shown in encoding W becomes decode_W(encode_A(text)).
// Fixing runs that backwards, decode_A(encode_W(garbled)), for every pair (A, W) and ranks the results by
// how much they look like ordinary text. Encoders for the legacy encodings are built by decoding every
// byte sequence with the browser's own TextDecoder, so both directions match the browser exactly.
// When A is UTF-8, bytes the display lost (shown as �, ・ or ?) and invisible control characters dropped
// on copy are put back, but only where a single choice gives valid UTF-8 and a natural character.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);

  const ENCS = [
    ['utf-8', 'UTF-8'],
    ['shift_jis', 'Shift_JIS'],
    ['euc-jp', 'EUC-JP'],
    ['iso-2022-jp', 'ISO-2022-JP'],
    ['windows-1252', 'Windows-1252', '西欧'],
    ['windows-1251', 'Windows-1251', 'ロシア'],
    ['gbk', 'GBK', '中国・簡体'],
    ['big5', 'Big5', '中国・繁体'],
    ['euc-kr', 'EUC-KR', '韓国'],
  ];
  const IDS = ENCS.map((e) => e[0]);
  const NAME = Object.fromEntries(ENCS.map((e) => [e[0], e[1]]));
  const MULTI = new Set(['shift_jis', 'euc-jp', 'gbk', 'big5', 'euc-kr']);

  const R = (a, b) => { const r = []; for (let i = a; i <= b; i++) r.push(i); return r; };
  // byte sequences each legacy decoder reads: single bytes >= 0x80, and [leads, trails] pairs
  const SHAPE = {
    'shift_jis': { one: [0x80, ...R(0xA1, 0xDF)], two: [[[...R(0x81, 0x9F), ...R(0xE0, 0xFC)], [...R(0x40, 0x7E), ...R(0x80, 0xFC)]]] },
    'euc-jp': { one: [], two: [[R(0xA1, 0xFE), R(0xA1, 0xFE)], [[0x8E], R(0xA1, 0xDF)]] },
    'windows-1252': { one: R(0x80, 0xFF), two: [] },
    'windows-1251': { one: R(0x80, 0xFF), two: [] },
    'gbk': { one: [0x80], two: [[R(0x81, 0xFE), [...R(0x40, 0x7E), ...R(0x80, 0xFE)]]] },
    'big5': { one: [], two: [[R(0x81, 0xFE), [...R(0x40, 0x7E), ...R(0xA1, 0xFE)]]] },
    'euc-kr': { one: [], two: [[R(0x81, 0xFE), R(0x41, 0xFE)]] },
  };

  // decoders are reused, except ISO-2022-JP: Chrome keeps its escape state from the previous call
  const DEC = {};
  const dec = (id) => (id === 'iso-2022-jp' ? new TextDecoder(id) : DEC[id] || (DEC[id] = new TextDecoder(id)));
  const te = new TextEncoder();
  const REP = String.fromCharCode(0xFFFD); // replacement character, shown for bytes a decoder cannot read
  // decode many short byte sequences in one call, separated by line feeds
  function decodeEach(id, seqs) {
    const buf = new Uint8Array(seqs.length * 3);
    let k = 0;
    for (const s of seqs) { for (const b of s) buf[k++] = b; buf[k++] = 10; }
    return dec(id).decode(buf.subarray(0, k)).split('\n');
  }

  // character -> bytes, for one legacy encoding. Some characters have two codes (Shift_JIS NEC and IBM
  // kanji, Big5 duplicates); ALT keeps every code so the fixer can pick the one that decodes best.
  const TABLE = {}, ALT = {};
  function table(id) {
    if (TABLE[id]) return TABLE[id];
    const m = new Map(), alt = new Map(), sh = SHAPE[id], seqs = sh.one.map((b) => [b]);
    for (const [ls, ts] of sh.two) for (const l of ls) for (const t of ts) seqs.push([l, t]);
    const out = decodeEach(id, seqs);
    seqs.forEach((s, i) => {
      const ch = out[i], cp = ch ? ch.codePointAt(0) : 0;
      if (cp < 0x80 || cp === 0xFFFD || ch.length !== (cp > 0xFFFF ? 2 : 1)) return;
      if (!m.has(ch)) m.set(ch, s);
      else alt.set(ch, [...(alt.get(ch) || [m.get(ch)]), s]);
    });
    ALT[id] = alt;
    return (TABLE[id] = m);
  }

  // JIS level of each kanji: 1 = common (level 1), 2 = level 2, 3 = vendor extension
  let JIS = null;
  function jis() {
    if (JIS) return JIS;
    JIS = new Map();
    for (const [ch, b] of table('shift_jis')) {
      const cp = ch.codePointAt(0);
      if (b.length !== 2 || cp < 0x4E00 || cp > 0x9FFF) continue;
      const c = (b[0] << 8) | b[1];
      JIS.set(cp, c >= 0x889F && c <= 0x9872 ? 1 : c >= 0x989F && c <= 0xEAA4 ? 2 : 3);
    }
    return JIS;
  }

  // how much one character looks like ordinary text (Japanese first); mojibake is full of the negative ones
  function sc(cp) {
    if (cp < 0x80) return (cp >= 0x20 && cp < 0x7F) || cp === 9 || cp === 10 || cp === 13 ? 1 : -6;
    if (cp < 0xA0) return -6;                                       // C1 control characters
    if (cp < 0xC0) return -1.5;                                     // Latin-1 signs ¡ © « ¯ ...
    if (cp <= 0x24F) return cp === 0xD7 || cp === 0xF7 ? -1 : 0.5;  // accented letters
    if (cp >= 0x370 && cp <= 0x3FF) return 0;
    if (cp >= 0x400 && cp <= 0x4FF) return (cp >= 0x410 && cp <= 0x44F) || cp === 0x401 || cp === 0x451 ? 1 : -1;
    if (cp >= 0x2010 && cp <= 0x2026) return 0.5;                  // dashes, quotes, ellipsis
    if (cp >= 0x3000 && cp <= 0x303F) {                           // 、。 > 「」 and space > other brackets, 〜
      if (cp === 0x3001 || cp === 0x3002) return 2.5;
      if (cp === 0x3000 || cp === 0x300C || cp === 0x300D) return 2;
      return (cp >= 0x3008 && cp <= 0x3011) || cp === 0x301C ? 1.5 : 0.5;
    }
    if ((cp >= 0x3041 && cp <= 0x3096) || (cp >= 0x30A1 && cp <= 0x30FA) || cp === 0x30FC) return 2.5;
    if (cp === 0x30FB) return 1;
    if (cp >= 0x4E00 && cp <= 0x9FFF) { const l = jis().get(cp); return l === 1 ? 2 : l === 2 ? -0.5 : -1.5; }
    if (cp >= 0xAC00 && cp <= 0xD7A3) return 0.5;                  // Hangul
    if (cp >= 0xFF01 && cp <= 0xFF5E) return 0;                    // full-width ASCII
    if (cp >= 0xFF61 && cp <= 0xFF9F) return -2;                   // half-width katakana
    if (cp >= 0xE000 && cp <= 0xF8FF) return -4;                   // private use
    if (cp === 0xFFFD) return -8;
    if (cp >= 0x1F300 && cp <= 0x1FAFF) return 0.5;                // emoji
    return -1;
  }
  // total and count over the characters that can be garbled (non-ASCII and control characters); � counted apart
  function quality(s) {
    let t = 0, n = 0, bad = 0;
    for (const ch of s) {
      const cp = ch.codePointAt(0);
      if (cp === 0xFFFD) { bad++; continue; }
      const v = sc(cp);
      if (cp >= 0x80 || v < 0) { t += v; n++; }
    }
    return { t, n, bad };
  }

  // ---- encoding ----
  function encChar(ch, W) {
    const c = ch.codePointAt(0);
    if (c < 0x80) return [c];
    if (W === 'utf-8') return Array.from(te.encode(ch));
    return table(W).get(ch) || null;
  }
  function encodeIso(s) {
    const m = table('euc-jp'), out = [];
    let jisMode = false, bad = 0;
    const to = (j) => { if (j !== jisMode) { out.push(0x1B, j ? 0x24 : 0x28, 0x42); jisMode = j; } };
    for (const ch of s) {
      const c = ch.codePointAt(0);
      if (c < 0x80) { to(false); out.push(c); continue; }
      const k = c >= 0xFF61 && c <= 0xFF9F ? (c === 0xFF9E ? '゛' : c === 0xFF9F ? '゜' : ch.normalize('NFKC')) : ch;
      const b = m.get(k);
      if (b && b[0] >= 0xA1) { to(true); out.push(b[0] - 0x80, b[1] - 0x80); } else { to(false); out.push(0x3F); bad++; }
    }
    to(false);
    return { bytes: Uint8Array.from(out), bad };
  }
  function encodeStr(s, id) {
    if (id === 'utf-8') return { bytes: te.encode(s), bad: 0 };
    if (id === 'iso-2022-jp') return encodeIso(s);
    const m = table(id), out = [];
    let bad = 0;
    for (const ch of s) {
      const c = ch.codePointAt(0);
      if (c < 0x80) { out.push(c); continue; }
      const b = m.get(ch);
      if (b) for (const x of b) out.push(x); else { out.push(0x3F); bad++; }
    }
    return { bytes: Uint8Array.from(out), bad };
  }
  // ISO-2022-JP pasted as text usually loses its ESC bytes: put them back. Outside kanji mode $B or $@
  // starts it; inside, text goes in byte pairs (so $@ there is a kanji) until (B or (J.
  function restoreEsc(bytes) {
    if (bytes.includes(0x1B)) return bytes;
    const out = [];
    let jis = false, seen = false;
    for (let i = 0; i < bytes.length;) {
      const a = bytes[i], b = bytes[i + 1];
      if (!jis && a === 0x24 && (b === 0x42 || b === 0x40)) { out.push(0x1B, a, b); i += 2; jis = seen = true; }
      else if (jis && a === 0x28 && (b === 0x42 || b === 0x4A)) { out.push(0x1B, a, b); i += 2; jis = false; }
      else if (jis && a >= 0x21 && a <= 0x7E && b !== undefined) { out.push(a, b); i += 2; }
      else { out.push(a); i++; }
    }
    return seen ? Uint8Array.from(out) : bytes;
  }
  const decodeAs = (bytes, A) => dec(A).decode(A === 'iso-2022-jp' ? restoreEsc(bytes) : bytes);

  // ---- putting lost bytes back (saved encoding UTF-8) ----
  const FILL = {};
  function fills(W) {
    if (FILL[W]) return FILL[W];
    const all = R(0x80, 0xFF), pairs = [];
    for (const a of all) for (const b of all) pairs.push([a, b]);
    const o2 = decodeEach(W, pairs), o1 = decodeEach(W, all.map((b) => [b]));
    return (FILL[W] = {
      two: pairs.filter((p, i) => o2[i] === REP),            // two bytes shown as one �
      one: all.filter((b, i) => o1[i] === REP),              // one byte shown as �
      inv: all.filter((b, i) => o1[i].length === 1 && o1[i].charCodeAt(0) >= 0x80 && o1[i].charCodeAt(0) <= 0x9F), // shown as invisible C1 control
      nbsp: all.find((b, i) => o1[i] === ' '),               // shown as NBSP, often copied as a space
    });
  }

  // Score of the complete UTF-8 characters in bytes, or -Infinity when they are not valid UTF-8.
  // An unfinished character at the end is allowed when open (the window was cut there).
  // touch = lowest score among the characters overlapping bytes [lo, hi).
  // lenient: a break in a character that starts at or after hi ends the window instead (a later repair).
  // ascii: score of a printable ASCII character.
  let touch = 0;
  function u8(bytes, open, lo = 0, hi = 0, lenient = false, ascii = 1) {
    let s = 0, i = 0;
    const n = bytes.length;
    touch = Infinity;
    const fail = () => (lenient && i >= hi ? s : -Infinity);
    while (i < n) {
      const b = bytes[i];
      let k, cp;
      if (b < 0x80) { k = 0; cp = b; }
      else if (b >= 0xC2 && b <= 0xDF) { k = 1; cp = b & 0x1F; }
      else if (b >= 0xE0 && b <= 0xEF) { k = 2; cp = b & 0x0F; }
      else if (b >= 0xF0 && b <= 0xF4) { k = 3; cp = b & 0x07; }
      else return fail();
      for (let j = 1; j <= k; j++) {
        if (i + j >= n) return open ? s : fail();
        const c = bytes[i + j];
        if ((c & 0xC0) !== 0x80) return fail();
        cp = (cp << 6) | (c & 0x3F);
      }
      if ((k === 2 && cp < 0x800) || (k === 3 && (cp < 0x10000 || cp > 0x10FFFF)) || (cp >= 0xD800 && cp <= 0xDFFF)) return fail();
      const v = k === 0 && sc(cp) > 0 ? ascii : sc(cp);
      s += v;
      if (i < hi && i + k + 1 > lo && v < touch) touch = v;
      i += k + 1;
    }
    return s;
  }
  // first invalid UTF-8 sequence: [its start, the byte that broke it]
  function u8err(bytes, from) {
    let i = from;
    const n = bytes.length;
    while (i < n) {
      const b = bytes[i];
      if (b < 0x80) { i++; continue; }
      const k = b >= 0xC2 && b <= 0xDF ? 1 : b >= 0xE0 && b <= 0xEF ? 2 : b >= 0xF0 && b <= 0xF4 ? 3 : 0;
      if (!k) return [i, i];
      for (let j = 1; j <= k; j++) {
        if (i + j >= n) return [i, n];
        if ((bytes[i + j] & 0xC0) !== 0x80) return [i, i + j];
      }
      i += k + 1;
    }
    return null;
  }
  // pending bytes of an unfinished UTF-8 character at the end of arr (not before index last)
  function tail(arr, last) {
    for (let k = 1; k <= 3 && arr.length - k >= last; k++) {
      const b = arr[arr.length - k];
      if ((b & 0xC0) === 0x80) continue;
      const need = b >= 0xF0 ? 4 : b >= 0xE0 ? 3 : b >= 0xC0 ? 2 : 1;
      return need > k ? arr.slice(arr.length - k) : [];
    }
    return [];
  }
  // the best option wins only by a clear margin, and only if the character it makes is a natural one
  function chooser(margin = 1) {
    let best = -Infinity, second = -Infinity, pick = null, pickTouch = 0;
    return {
      add(v, opt) {
        if (v > best) { second = best; best = v; pick = opt; pickTouch = touch; } else if (v > second) second = v;
      },
      get: () => (pick && best - second >= margin && pickTouch > 0 ? pick : null),
      any: () => best > -Infinity,
    };
  }

  // Markers (�, and ・ ? for multi-byte displays) stand for 1-2 bytes the display could not read.
  function fillGaps(items, W, st) {
    const { one, two } = fills(W);
    const out = [], cuts = [];
    let last = 0;
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (!it.gap) { for (const b of it.b) out.push(b); continue; }
      const next = [];
      let j = i + 1;
      while (j < items.length && !items[j].gap && next.length < 6) for (const b of items[j++].b) next.push(b);
      const open = j < items.length, pend = tail(out, last);
      const score = (opt) => u8([...pend, ...opt, ...next], open, pend.length, pend.length + opt.length);
      // a ? that reads as valid UTF-8 sits between whole characters, so it is a real ?
      if (it.ch === '?' && score(it.lit) > -Infinity) { for (const b of it.lit) out.push(b); continue; }
      const scored = [], add = (opt) => { const v = score(opt); if (v > -Infinity) scored.push([v, opt, touch]); };
      for (const p of two) add(p);
      const nb = items[i + 1] && !items[i + 1].gap ? items[i + 1] : null;
      for (const x of one) if (!nb || dec(W).decode(Uint8Array.from([x, ...nb.b])) === REP + nb.ch) add([x]);
      scored.sort((a, b) => b[0] - a[0]);
      const tied = scored.filter((o) => o[0] > scored[0][0] - 1 /* within margin 1 of the best */), same = (k) => tied.every((o) => o[1].length === 2 && o[1][k] === tied[0][1][k]);
      const cut = () => { cuts.push(out.length); last = out.length; };
      if (tied.length === 1 && tied[0][2] > 0) { for (const b of tied[0][1]) out.push(b); st.fixed++; }
      // two lost bytes that end one character and start the next: keep the one every good reading agrees on
      else if (tied.length > 1 && same(1)) { cut(); out.push(tied[0][1][1]); }
      else if (tied.length > 1 && same(0)) { out.push(tied[0][1][0]); cut(); }
      else if (it.ch === '・' && !scored.length && score(it.lit) > -Infinity) for (const b of it.lit) out.push(b);
      else cut();
    }
    return { bytes: out, cuts };
  }
  // Bytes shown as invisible control characters vanish on copy (1-2 per character), and NBSP turns into
  // a space: rebuild each broken character from the bytes left. Each byte put back costs 0.5 and ASCII
  // scores 0 here, so a reading that keeps the space is not favoured by the space itself.
  function heal(bytes, W, st) {
    const { inv, nbsp } = fills(W);
    if (!inv.length && nbsp === undefined) return bytes;
    const b = bytes.slice();
    let from = 0;
    for (let guard = 0; guard < 20000; guard++) {
      const e = u8err(b, from);
      if (!e) break;
      const s = e[0], lead = b[s];
      const k = lead >= 0xC2 && lead <= 0xDF ? 1 : lead >= 0xE0 && lead <= 0xEF ? 2 : lead >= 0xF0 && lead <= 0xF4 ? 3 : 0;
      let m = 0;
      while (m < k && (b[s + 1 + m] & 0xC0) === 0x80) m++;
      // [bytes of the character so far, index after them]; also the reading where a space was an NBSP
      const variants = [[b.slice(s, s + 1 + m), s + 1 + m]];
      if (nbsp !== undefined && m < k && b[s + 1 + m] === 0x20) {
        const v = [...b.slice(s, s + 1 + m), nbsp];
        let q = s + 2 + m;
        while (v.length - 1 < k && (b[q] & 0xC0) === 0x80) v.push(b[q++]);
        variants.push([v, q]);
      }
      const c = chooser(0.5), end = Math.min(b.length, s + 12), seen = new Set();
      for (const [have, after] of variants) {
        const miss = k - (have.length - 1);
        if (!k || miss < 0 || miss > 2) continue;
        const rest = b.slice(after, end);
        for (const cand of insertions(have, miss, inv)) {
          const key = cand.join() + '|' + after;
          if (seen.has(key)) continue;
          seen.add(key);
          c.add(u8([...cand, ...rest], end < b.length, 0, cand.length, true, 0) - 0.5 * miss, [cand, after]);
        }
      }
      const pick = c.get();
      if (pick) { b.splice(s, pick[1] - s, ...pick[0]); st.fixed++; from = s; }
      else { if (c.any()) st.cut++; from = s + 1; }   // fits UTF-8 but undecidable: a lost character, not an error
    }
    return b;
  }
  // every way to put miss bytes from inv back after the lead byte of have
  function insertions(have, miss, inv) {
    if (!miss) return [have];
    const out = [];
    for (let p = 1; p <= have.length; p++) for (const x of inv) out.push(...insertions([...have.slice(0, p), x, ...have.slice(p)], miss - 1, inv));
    return out;
  }

  // a character with two codes in W: keep the code that decodes best in A, judged on the bytes around it
  function pickAlts(items, A) {
    items.forEach((it, i) => {
      if (!it.alt) return;
      const before = [], after = [];
      for (let j = i - 1; j >= 0 && before.length < 4 && !items[j].gap; j--) before.unshift(...items[j].b);
      for (let j = i + 1; j < items.length && after.length < 4 && !items[j].gap; j++) after.push(...items[j].b);
      let best = -Infinity;
      for (const opt of it.alt) {
        const q = quality(decodeAs(Uint8Array.from([...before, ...opt, ...after]), A)), v = q.t - 8 * q.bad;
        if (v > best) { best = v; it.b = opt; }
      }
    });
  }

  // decode_A(encode_W(G)); characters W cannot encode stay as they are.
  // st: fixed = bytes put back, kept = characters left as they were, cut = lost places (each one �)
  function fixOne(G, A, W) {
    const st = { fixed: 0, kept: 0, cut: 0 };
    if (W === 'iso-2022-jp') return { text: decodeAs(encodeIso(G).bytes, A), ...st };
    const multi = MULTI.has(W), u = A === 'utf-8';
    let text = '', items = [];
    const flush = () => {
      if (!items.length) return;
      pickAlts(items, A);
      let bytes = [], cuts = [];
      if (u && multi) ({ bytes, cuts } = fillGaps(items, W, st));
      else for (const it of items) { const x = it.gap ? it.lit : it.b; if (x) for (const v of x) bytes.push(v); else cuts.push(bytes.length); }
      st.cut += cuts.length;
      const parts = [], ends = [...cuts, bytes.length];
      let p = 0;
      ends.forEach((c, q) => {
        let piece = bytes.slice(p, c);
        if (u) {
          // bytes of the lost character on either side of a cut belong to its single �
          if (q > 0) { let k = 0; while (k < 3 && (piece[k] & 0xC0) === 0x80) k++; piece = piece.slice(k); }
          if (q < cuts.length) piece = piece.slice(0, piece.length - tail(piece, 0).length);
          piece = heal(piece, W, st);
        } else if (MULTI.has(A) && cuts.length) {
          // two-byte codes: after a lost byte the pairing may be off by one; keep the reading that decodes best
          let best = -Infinity, keep = piece;
          for (const s of q > 0 ? [0, 1] : [0]) for (const e of q < cuts.length ? [0, 1] : [0]) {
            const x = piece.slice(s, piece.length - e), r = quality(decodeAs(Uint8Array.from(x), A)), v = r.t - 8 * r.bad;
            if (v > best) { best = v; keep = x; }
          }
          piece = keep;
        }
        parts.push(decodeAs(Uint8Array.from(piece), A));
        p = c;
      });
      text += parts.join(REP);
      items = [];
    };
    for (const ch of G) {
      const marker = ch === REP || (multi && (ch === '?' || (ch === '・' && W === 'shift_jis')));
      const b = ch === REP ? null : encChar(ch, W);
      if (marker) items.push({ gap: true, lit: b, ch });
      else if (b) items.push({ b, ch, alt: ALT[W] && ALT[W].get(ch) });
      else { flush(); text += ch; st.kept++; }
    }
    flush();
    return { text, ...st };
  }

  const PAIRS = [];
  for (const W of IDS) if (W !== 'iso-2022-jp') for (const A of IDS) if (A !== W) PAIRS.push([A, W]);
  // Rank every (A, W) by the mean character score of its result. A � from a decoding error counts -8;
  // a � at a place the display had already lost does not. A clean UTF-8 decode gets +2: random bytes
  // almost never form valid UTF-8, so passing it is strong evidence. A result must beat the input by
  // 0.4 and reach 0.8 (ordinary text: kana 2.5, common kanji 2, Cyrillic 1).
  function candidates(G) {
    const g = Array.from(G).slice(0, 3000).join(''), g0 = quality(g), base = g0.n ? g0.t / g0.n : 1;
    const list = [], seen = new Set();
    for (const [A, W] of PAIRS) {
      const r = fixOne(g, A, W);
      if (r.text === g || seen.has(r.text)) continue;
      const q = quality(r.text), extra = Math.max(0, q.bad - r.cut);
      r.score = (q.t - 8 * extra) / Math.max(1, q.n + extra) + (A === 'utf-8' && !extra && q.n ? 2 : 0);
      if (r.score < Math.max(base + 0.4, 0.8) || q.bad > q.n) continue;   // more lost than read: not a fix
      seen.add(r.text);
      list.push(Object.assign(r, { A, W }));
    }
    list.sort((a, b) => b.score - a.score);
    return { list, base, plain: !g0.n && !g0.bad };
  }
  function make(s, A, W) {
    const e = encodeStr(s, A);
    return { text: dec(W).decode(e.bytes), bad: e.bad };
  }

  // ---- page ----
  const src = $('src'), out = $('out'), status = $('status'), list = $('cands'), selA = $('encA'), selW = $('encW');
  const COMMON = [['utf-8', 'shift_jis'], ['shift_jis', 'utf-8'], ['utf-8', 'windows-1252'], ['euc-jp', 'shift_jis'], ['shift_jis', 'euc-jp'], ['utf-8', 'gbk']];
  const SAMPLE = '文字化けのテスト';
  let mode = 'fix', auto = true, cands = [], timer = 0;
  for (const sel of [selA, selW]) for (const [id, name, note] of ENCS) sel.add(new Option(note ? `${name}（${note}）` : name, id));
  selA.value = 'utf-8';
  selW.value = 'shift_jis';

  const count = (s, ch) => s.split(ch).length - 1;
  const pairText = (A, W) => `${NAME[A]} で保存、${NAME[W]} で表示`;
  function say(msg, err) { status.textContent = msg; status.classList.toggle('err', !!err); }

  function run() {
    const s = src.value, A = selA.value, W = selW.value;
    if (mode === 'make') {
      const r = make(s, A, W);
      out.value = s ? r.text : '';
      if (!s) say('');
      else if (A === W) say(`保存と表示がどちらも ${NAME[A]} なので化けません。違う文字コードを選んでください`, true);
      else say(pairText(A, W) + (r.bad ? `。${NAME[A]} にない ${r.bad} 文字は ? に置換` : ''));
      return renderList();
    }
    if (!s) { out.value = ''; cands = []; say(''); return renderList(); }
    if (auto) {
      const { list: c, base, plain } = candidates(s);
      cands = c;
      if (!c.length) {
        out.value = '';
        const lost = count(s, REP);
        if (plain || base >= 1.8) say('化けは見つかりません。入力はふつうの文字として読めます');
        else say((lost ? `入力の � ${lost} 個は、表示のときに元のバイトが消えた字です。` : '') +
          `${PAIRS.length} 通りの組み合わせで読み直しても読みやすくなりません。化けた部分だけを貼ってください`, true);
        return renderList();
      }
      selA.value = c[0].A;
      selW.value = c[0].W;
    }
    const r = fixOne(s, selA.value, selW.value), lost = count(r.text, REP);
    out.value = r.text;
    let msg = (auto ? '判定：' : '指定：') + pairText(selA.value, selW.value);
    if (selA.value === selW.value) msg = `保存と表示がどちらも ${NAME[selA.value]} なので、入力のまま`;
    if (r.fixed) msg += `。欠けた ${r.fixed} 文字を前後から推定`;
    if (lost) msg += `。決められない ${lost} 文字は �`;
    if (r.kept) msg += `。${NAME[selW.value]} にない ${r.kept} 文字はそのまま`;
    say(msg);
    renderList();
  }

  function renderList() {
    list.innerHTML = '';
    const s = src.value;
    const rows = mode === 'fix'
      ? cands.slice(0, 8).map((c) => [c.A, c.W, c.text])
      : COMMON.map(([A, W]) => [A, W, make(s || SAMPLE, A, W).text]);
    if (!rows.length) return;
    const cap = document.createElement('div');
    cap.className = 'cap';
    cap.textContent = mode === 'fix' ? '候補（保存 → 表示）' : `よくある化け方（保存 → 表示）${s ? '' : '、例：' + SAMPLE}`;
    list.append(cap);
    for (const [A, W, t] of rows) {
      const b = document.createElement('button');
      b.className = 'cand' + (A === selA.value && W === selW.value ? ' sel' : '');
      b.innerHTML = '<span class="pair"></span><span class="pv"></span>';
      b.firstChild.textContent = `${NAME[A]} → ${NAME[W]}`;
      b.lastChild.textContent = t.replace(/\s+/g, ' ').slice(0, 120);
      b.addEventListener('click', () => { selA.value = A; selW.value = W; auto = false; run(); });
      list.append(b);
    }
  }

  function setMode(m) {
    mode = m;
    auto = true;
    $('mFix').classList.toggle('on', m === 'fix');
    $('mMake').classList.toggle('on', m === 'make');
    $('capIn').textContent = m === 'fix' ? '化けた文字' : '元の文字';
    $('capOut').textContent = m === 'fix' ? '直した文字' : '化けた文字';
    src.placeholder = m === 'fix' ? '化けた文字を貼り付け（例 縺薙ｓ縺ｫ縺｡縺ｯ）' : '化けさせる文字を入力';
    if (m === 'make') { selA.value = 'utf-8'; selW.value = 'shift_jis'; }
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

  src.addEventListener('input', () => { auto = true; clearTimeout(timer); timer = setTimeout(run, 150); });
  for (const sel of [selA, selW]) sel.addEventListener('change', () => { auto = false; run(); });
  $('mFix').addEventListener('click', () => setMode('fix'));
  $('mMake').addEventListener('click', () => setMode('make'));
  $('copy').addEventListener('click', async () => {
    if (!out.value) { say('コピーする結果がありません。左に文字を入れてください', true); return; }
    say((await copy(out.value)) ? 'コピーしました' : 'コピーできませんでした。結果を選んで Ctrl+C でコピーしてください');
  });
  $('again').addEventListener('click', () => { src.value = out.value; auto = true; run(); });
  $('clear').addEventListener('click', () => { src.value = ''; auto = true; run(); src.focus(); });

  setMode('fix');
  if (/[?&]debug\b/.test(location.search)) window.__moji = { fixOne, candidates, make, encodeStr, quality, sc, fills };
})();
