// テキサスホールデムのしくみ: カードと役、勝率（Monte Carlo）、相手の手の範囲、進行（賭けとサイドポット）、CPU、アシストの期待値
// ブラウザでは window.Holdem、node では globalThis.Holdem
(function (root) {
  'use strict';
  // ---------- カードと役 ----------
  // カード c = 0..51: 数字 r = c >> 2（0 = 2 … 12 = A）、マーク s = c & 3（0 ♠、1 ♥、2 ♦、3 ♣）
  const RANKS = '23456789TJQKA', SUITS = '♠♥♦♣';
  const cardStr = (c) => (c >> 2 === 8 ? '10' : RANKS[c >> 2]) + SUITS[c & 3];
  const CAT = ['ハイカード', 'ワンペア', 'ツーペア', 'スリーカード', 'ストレート', 'フラッシュ', 'フルハウス', 'フォーカード', 'ストレートフラッシュ', 'ロイヤルフラッシュ'];
  function bits(m) { let n = 0; while (m) { m &= m - 1; n++; } return n; }
  // 5 枚続きの一番上の数字。A2345 は 3（5 が一番上）。なければ -1
  function straightHigh(m) {
    for (let h = 12; h >= 4; h--) if (((m >> (h - 4)) & 31) === 31) return h;
    return (m & 0x100f) === 0x100f ? 3 : -1;
  }
  // 上から n 枚の数字を 4 ビットずつ並べる（sh = 一番上の数字の位置）
  function top(m, n, sh) { let v = 0; for (let r = 12; r >= 0 && n > 0; r--) if (m & (1 << r)) { v |= r << sh; sh -= 4; n--; } return v; }
  const cnt = new Int8Array(13), sm = new Int32Array(4);
  // 5〜7 枚の役の強さ。大きいほど強い。役の種類 = 値 >> 20
  function evaluate(cs) {
    cnt.fill(0); sm[0] = sm[1] = sm[2] = sm[3] = 0;
    let rm = 0;
    for (let i = 0; i < cs.length; i++) { const c = cs[i], r = c >> 2; cnt[r]++; sm[c & 3] |= 1 << r; rm |= 1 << r; }
    let fm = 0;
    for (let s = 0; s < 4; s++) if (bits(sm[s]) >= 5) fm = sm[s];
    if (fm) { const h = straightHigh(fm); if (h >= 0) return (8 << 20) | (h << 16); }
    let q = -1, t = -1, t2 = -1, p1 = -1, p2 = -1;
    for (let r = 12; r >= 0; r--) {
      const k = cnt[r];
      if (k === 4) q = r;
      else if (k === 3) { if (t < 0) t = r; else if (t2 < 0) t2 = r; }
      else if (k === 2) { if (p1 < 0) p1 = r; else if (p2 < 0) p2 = r; }
    }
    if (q >= 0) return (7 << 20) | (q << 16) | top(rm & ~(1 << q), 1, 12);
    if (t >= 0 && (t2 >= 0 || p1 >= 0)) return (6 << 20) | (t << 16) | (Math.max(t2, p1) << 12);
    if (fm) return (5 << 20) | top(fm, 5, 16);
    const st = straightHigh(rm);
    if (st >= 0) return (4 << 20) | (st << 16);
    if (t >= 0) return (3 << 20) | (t << 16) | top(rm & ~(1 << t), 2, 12);
    if (p2 >= 0) return (2 << 20) | (p1 << 16) | (p2 << 12) | top(rm & ~(1 << p1) & ~(1 << p2), 1, 8);
    if (p1 >= 0) return (1 << 20) | (p1 << 16) | top(rm & ~(1 << p1), 3, 12);
    return top(rm, 5, 16);
  }
  const catOf = (v) => { const k = v >> 20; return k === 8 && ((v >> 16) & 15) === 12 ? 9 : k; };
  // 6〜7 枚から役に使う 5 枚（見せるため）
  function best5(cs) {
    const n = cs.length;
    if (n <= 5) return cs.slice();
    let bv = -1, bi = null;
    const tryF = (f) => { const v = evaluate(f); if (v > bv) { bv = v; bi = f; } };
    if (n === 6) for (let a = 0; a < 6; a++) tryF(cs.filter((_, i) => i !== a));
    else for (let a = 0; a < n; a++) for (let b = a + 1; b < n; b++) tryF(cs.filter((_, i) => i !== a && i !== b));
    return bi;
  }

  // ---------- 2 枚の組（1326 通り）と、最初の 2 枚の強さ ----------
  const COMBOS = [];
  for (let a = 0; a < 52; a++) for (let b = a + 1; b < 52; b++) COMBOS.push([a, b]);
  // PF[r1 * 13 + r2]: ランダムな 1 人に対する勝率（引き分けは半分）。r1 > r2 はスーテッド、r1 < r2 はオフスート、r1 = r2 はペア
  const PF = [
    504, 323, 331, 340, 339, 348, 371, 393, 419, 444, 476, 506, 547, 
    360, 532, 349, 362, 363, 365, 375, 400, 430, 455, 483, 512, 561, 
    369, 387, 570, 379, 382, 386, 394, 407, 432, 463, 494, 523, 566, 
    377, 400, 416, 602, 400, 406, 414, 427, 447, 472, 503, 531, 578, 
    381, 401, 409, 433, 631, 425, 435, 449, 460, 480, 511, 541, 575, 
    383, 398, 419, 435, 455, 663, 453, 463, 480, 501, 515, 553, 588, 
    403, 409, 425, 447, 462, 476, 691, 484, 495, 512, 535, 558, 600, 
    425, 433, 438, 460, 472, 489, 510, 719, 514, 535, 553, 579, 607, 
    446, 455, 465, 472, 492, 504, 524, 540, 751, 556, 571, 598, 622, 
    470, 483, 492, 502, 510, 521, 543, 558, 574, 775, 583, 609, 638, 
    499, 509, 516, 526, 537, 546, 560, 581, 594, 604, 799, 612, 643, 
    533, 542, 550, 554, 569, 573, 587, 601, 616, 628, 634, 825, 656, 
    575, 585, 587, 598, 599, 610, 620, 632, 646, 652, 661, 668, 852
  ].map((v) => v / 1000);
  function pfIndex(a, b) {
    const hi = Math.max(a >> 2, b >> 2), lo = Math.min(a >> 2, b >> 2);
    return hi === lo ? hi * 13 + hi : (a & 3) === (b & 3) ? hi * 13 + lo : lo * 13 + hi;
  }
  const pfEq = (a, b) => PF[pfIndex(a, b)];
  // 1326 通りを最初の強さで並べた順位 q（0 = 一番強い … 1 = 一番弱い）
  const PFQ = new Float32Array(1326);
  {
    const order = COMBOS.map((c, i) => i).sort((i, j) => pfEq(...COMBOS[j]) - pfEq(...COMBOS[i]));
    order.forEach((i, k) => { PFQ[i] = (k + 0.5) / 1326; });
  }
  const PFS = PFQ.map((q) => 1 - q);   // 強さ（1 = 一番強い）

  // ---------- 相手の手の範囲: 1326 通りの重み。行動を見るたびに絞る ----------
  const newRange = () => new Float32Array(1326).fill(1);
  // 盤面での強さの順位 p（0 = 一番弱い … 1 = 一番強い）。盤面と重なる組は -1。盤面ごとに 1 回だけ計算
  const pctCache = new Map();
  function boardPct(board) {
    const key = board.join(',');
    if (pctCache.has(key)) return pctCache.get(key);
    if (pctCache.size > 64) pctCache.clear();
    const sc = new Float64Array(1326), cs = board.concat([0, 0]), n = board.length, idx = [];
    for (let i = 0; i < 1326; i++) {
      const [a, b] = COMBOS[i];
      if (board.includes(a) || board.includes(b)) { sc[i] = -1; continue; }
      cs[n] = a; cs[n + 1] = b; sc[i] = evaluate(cs); idx.push(i);
    }
    idx.sort((i, j) => sc[i] - sc[j]);
    const p = new Float32Array(1326).fill(-1);
    for (let k = 0; k < idx.length;) {   // 同じ強さは同じ順位
      let e = k; while (e < idx.length && sc[idx[e]] === sc[idx[k]]) e++;
      const v = (k + e) / 2 / idx.length;
      for (let m = k; m < e; m++) p[idx[m]] = v;
      k = e;
    }
    pctCache.set(key, p);
    return p;
  }
  // 相手から見た、こちらの範囲に対する勝率の目安（組ごと）。範囲を強さの順に並べ、自分より弱い重みの割合を、引きの分だけ真ん中に寄せる
  const ordCache = new Map();
  function vsRange(w, street, board) {
    const s = street === 0 ? PFS : boardPct(board), key = street === 0 ? 'pf' : board.join(',');
    let ord = ordCache.get(key);
    if (!ord) {
      if (ordCache.size > 64) ordCache.clear();
      ord = [];
      for (let i = 0; i < 1326; i++) if (s[i] >= 0) ord.push(i);
      ord.sort((i, j) => s[i] - s[j]);
      ordCache.set(key, ord);
    }
    const e = new Float32Array(1326).fill(0.5), k = [0.62, 0.64, 0.8, 1][street];
    let tot = 0;
    for (const i of ord) tot += w[i];
    if (tot <= 0) return e;
    for (let a = 0, below = 0; a < ord.length;) {
      let b = a, grp = 0;
      while (b < ord.length && s[ord[b]] === s[ord[a]]) grp += w[ord[b++]];
      const v = 0.5 + ((below + grp / 2) / tot - 0.5) * k;
      for (let m = a; m < b; m++) e[ord[m]] = v;
      below += grp; a = b;
    }
    return e;
  }
  // 行動で範囲を絞る。kind = check, call, bet, raise, allin。raises = このラウンドのレイズの数（自分のを含む）
  function narrow(w, kind, street, board, raises) {
    if (street === 0) {
      for (let i = 0; i < 1326; i++) {
        const q = PFQ[i];
        let f = 1;
        if (kind === 'allin') f = q < 0.12 ? 1 : 0.03;
        else if (kind === 'raise' || kind === 'bet') f = raises >= 2 ? (q < 0.07 ? 1 : 0.03) : (q < 0.22 ? 1 : 0.05);
        else if (kind === 'call') f = q < 0.03 ? 0.4 : q < 0.5 ? 1 : 0.12;
        else if (kind === 'check') f = q < 0.05 ? 0.5 : 1;
        w[i] *= f;
      }
    } else {
      const p = boardPct(board);
      for (let i = 0; i < 1326; i++) {
        if (p[i] < 0) continue;
        let f = 1;
        if (kind === 'allin') f = p[i] >= 0.75 ? 1 : 0.1;
        else if (kind === 'raise' || kind === 'bet') f = raises >= 2 ? (p[i] >= 0.8 ? 1 : 0.15) : (p[i] >= 0.6 ? 1 : 0.22);
        else if (kind === 'call') f = p[i] >= 0.35 ? 1 : 0.3;
        else if (kind === 'check') f = p[i] >= 0.9 ? 0.45 : 1;
        w[i] *= f;
      }
    }
    let mx = 0;
    for (let i = 0; i < 1326; i++) if (w[i] > mx) mx = w[i];
    if (mx < 1e-9) w.fill(1); else if (mx < 0.01) for (let i = 0; i < 1326; i++) w[i] /= mx;
  }

  // ---------- 勝率: Monte Carlo。相手の手は範囲の重みで引き、残りの盤面はランダム ----------
  // opps = 相手ごとの重み（null = ランダム）。eq = 勝ち 1、n 人で引き分け 1/n の平均
  function equity(hero, board, opps, iters) {
    const used = new Int32Array(52);
    let stamp = 0;
    const dead = hero.concat(board);
    const cum = opps.map((w) => {
      if (!w) return null;
      const c = new Float64Array(1326); let s = 0;
      for (let i = 0; i < 1326; i++) { const [a, b] = COMBOS[i]; if (!dead.includes(a) && !dead.includes(b)) s += w[i]; c[i] = s; }
      return s > 0 ? { c, s } : null;
    });
    const nO = opps.length, hc = new Array(7), oc = [];
    for (let k = 0; k < nO; k++) oc.push(new Array(7));
    const bd = new Array(5), nb = board.length;
    let share = 0, wins = 0;
    const pick = () => { let x; do { x = (Math.random() * 52) | 0; } while (used[x] === stamp); used[x] = stamp; return x; };
    for (let it = 0; it < iters; it++) {
      stamp++;
      for (const c of dead) used[c] = stamp;
      for (let k = 0; k < nO; k++) {
        const C = cum[k];
        let a = -1, b = -1;
        if (C) for (let t = 0; t < 12; t++) {
          const r = Math.random() * C.s; let lo = 0, hi = 1325;
          while (lo < hi) { const m = (lo + hi) >> 1; if (C.c[m] > r) hi = m; else lo = m + 1; }
          const cb = COMBOS[lo];
          if (used[cb[0]] !== stamp && used[cb[1]] !== stamp) { a = cb[0]; b = cb[1]; break; }
        }
        if (a < 0) { a = pick(); b = pick(); } else { used[a] = stamp; used[b] = stamp; }
        oc[k][5] = a; oc[k][6] = b;
      }
      for (let j = 0; j < 5; j++) bd[j] = j < nb ? board[j] : pick();
      for (let j = 0; j < 5; j++) { hc[j] = bd[j]; for (let k = 0; k < nO; k++) oc[k][j] = bd[j]; }
      hc[5] = hero[0]; hc[6] = hero[1];
      const hv = evaluate(hc);
      let best = -1, nb2 = 0;
      for (let k = 0; k < nO; k++) { const v = evaluate(oc[k]); if (v > best) { best = v; nb2 = 1; } else if (v === best) nb2++; }
      if (hv > best) { share += 1; wins++; } else if (hv === best) share += 1 / (nb2 + 1);
    }
    return { eq: share / iters, win: wins / iters };
  }

  // ---------- 進行 ----------
  const STREET = ['プリフロップ', 'フロップ', 'ターン', 'リバー'];
  function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = (Math.random() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; }
  // o = { players: [{ name, human, level }], stack, sb, bb }
  function newGame(o) {
    return {
      sb: o.sb, bb: o.bb, hand: 0, button: -1, board: [], deck: [], street: 0, toAct: -1, curBet: 0, minRaise: o.bb, raises: 0,
      phase: 'idle', result: null, log: [],
      players: o.players.map((p, i) => ({ id: i, name: p.name, human: !!p.human, level: p.level || 0, stack: o.stack, hole: [], bet: 0, total: 0, folded: false, allin: false, out: false, acted: false, range: null, last: '', faced: 0, folds: 0 })),
    };
  }
  const canAct = (p) => !p.out && !p.folded && !p.allin;
  const inHand = (G) => G.players.filter((p) => !p.out && !p.folded);
  const potOf = (G) => G.players.reduce((s, p) => s + p.total, 0);
  function nextSeat(G, i, ok) { const n = G.players.length; for (let k = 1; k <= n; k++) { const j = (i + k + n) % n; if (ok(G.players[j])) return j; } return -1; }
  function put(p, a) { a = Math.min(a, p.stack); p.stack -= a; p.bet += a; p.total += a; if (p.stack === 0) p.allin = true; return a; }
  const say = (G, s) => G.log.push(s);
  function startHand(G) {
    for (const p of G.players) {
      if (p.stack <= 0) p.out = true;
      Object.assign(p, { hole: [], bet: 0, total: 0, folded: p.out, allin: false, acted: false, range: newRange(), last: '' });
    }
    const alive = G.players.filter((p) => !p.out);
    if (alive.length < 2 || G.players.some((p) => p.human && p.out)) { G.phase = 'over'; return; }
    G.hand++; G.board = []; G.deck = shuffle([...Array(52).keys()]); G.street = 0; G.result = null; G.phase = 'bet'; G.raises = 0;
    G.button = nextSeat(G, G.button, (p) => !p.out);
    const hu = alive.length === 2;
    G.sbSeat = hu ? G.button : nextSeat(G, G.button, (p) => !p.out);
    G.bbSeat = nextSeat(G, G.sbSeat, (p) => !p.out);
    say(G, `— ハンド ${G.hand} —`);
    put(G.players[G.sbSeat], G.sb); G.players[G.sbSeat].last = `SB ${G.players[G.sbSeat].bet}`;
    put(G.players[G.bbSeat], G.bb); G.players[G.bbSeat].last = `BB ${G.players[G.bbSeat].bet}`;
    G.curBet = G.bb; G.minRaise = G.bb;
    for (let k = 0, i = G.button; k < 2; k++) for (let n = 0; n < alive.length; n++) { i = nextSeat(G, i, (p) => !p.out); G.players[i].hole.push(G.deck.pop()); }
    G.toAct = G.bbSeat;
    advance(G);
  }
  function legal(G) {
    const p = G.players[G.toAct], toCall = Math.min(G.curBet - p.bet, p.stack), maxTo = p.bet + p.stack;
    const others = G.players.some((q) => q !== p && canAct(q));
    return { toCall, canCheck: G.curBet <= p.bet, minTo: Math.min(G.curBet + G.minRaise, maxTo), maxTo, canRaise: others && maxTo > G.curBet, bet: G.curBet === 0 };
  }
  // a = { type: 'fold' | 'check' | 'call' | 'raise', to }。to = このラウンドで出す合計
  function act(G, a) {
    const p = G.players[G.toAct], L = legal(G);
    let kind, text;
    const facing = L.toCall > 0 && !(G.street === 0 && G.curBet <= G.bb);   // ブラインド以外の賭けを受けた回数と、降りた回数
    if (facing) { p.faced++; if (a.type === 'fold') p.folds++; }
    if (a.type === 'fold' && L.toCall > 0) { p.folded = true; kind = 'fold'; text = 'フォールド'; }
    else if (a.type === 'raise' && L.canRaise) {
      const to = Math.max(L.minTo, Math.min(L.maxTo, Math.round(a.to)));
      const wasBet = L.bet, inc = to - G.curBet;
      put(p, to - p.bet);
      if (inc >= G.minRaise) G.minRaise = inc;
      G.curBet = to; G.raises++;
      for (const q of G.players) if (q !== p && canAct(q)) q.acted = false;
      kind = p.allin ? 'allin' : wasBet ? 'bet' : 'raise';
      text = (p.allin ? 'オールイン ' : wasBet ? 'ベット ' : 'レイズ ') + to;
    } else if (L.toCall > 0) { const paid = put(p, L.toCall); kind = 'call'; text = p.allin ? 'オールイン ' + p.bet : 'コール ' + paid; }   // コールは足した額、ほかはこのラウンドの合計
    else { kind = 'check'; text = 'チェック'; }
    p.acted = true; p.last = text;
    if (kind !== 'fold') narrow(p.range, kind, G.street, G.board, G.raises);
    say(G, `${p.name}：${text}`);
    advance(G);
    return kind;
  }
  // 次に動く人を決める。いなければラウンドを終える
  function advance(G) {
    if (inHand(G).length === 1) { settle(G, false); return; }
    const a = G.players.filter(canAct);
    const pend = a.length === 1 && a[0].bet >= G.curBet ? [] : a.filter((p) => !p.acted || p.bet < G.curBet);
    if (!pend.length) { endStreet(G); return; }
    G.toAct = nextSeat(G, G.toAct, (p) => canAct(p) && (!p.acted || p.bet < G.curBet));
  }
  function endStreet(G) {
    for (const p of G.players) { p.bet = 0; p.acted = false; if (!p.folded && !p.allin) p.last = ''; }
    G.curBet = 0; G.minRaise = G.bb; G.raises = 0;
    if (G.street === 3) { settle(G, true); return; }
    G.street++;
    const n = G.street === 1 ? 3 : 1;
    for (let k = 0; k < n; k++) G.board.push(G.deck.pop());
    say(G, `${STREET[G.street]}：${G.board.map(cardStr).join(' ')}`);
    if (G.players.filter(canAct).length <= 1) { endStreet(G); return; }   // もう賭けられない: 最後まで開く
    G.toAct = nextSeat(G, G.button, canAct);
  }
  // ポットを分ける。出した額の段ごとにサイドポットを作り、段に届いている人の中で一番強い役が取る
  function settle(G, showdown) {
    const ps = G.players, cont = ps.filter((p) => !p.out && !p.folded), score = new Map();
    if (showdown) for (const p of cont) { score.set(p, evaluate(p.hole.concat(G.board))); say(G, `${p.name}：${p.hole.map(cardStr).join(' ')}（${CAT[catOf(score.get(p))]}）`); }
    const levels = [...new Set(ps.map((p) => p.total).filter((t) => t > 0))].sort((a, b) => a - b);
    const pots = [];
    let prev = 0;
    for (const L of levels) {
      let amt = 0;
      for (const p of ps) amt += Math.max(0, Math.min(p.total, L) - prev);
      const elig = cont.filter((p) => p.total >= L);
      if (!elig.length) { for (const p of ps) p.stack += Math.max(0, Math.min(p.total, L) - prev); prev = L; continue; }   // 届いた人がいない段は返す
      const last = pots[pots.length - 1];
      if (last && last.elig.length === elig.length && last.elig.every((p, k) => p === elig[k])) last.amount += amt; else pots.push({ amount: amt, elig });
      prev = L;
    }
    const order = (p) => (p.id - G.button + ps.length) % ps.length || ps.length;   // ボタンの左から
    G.result = { showdown, pots: [] };
    for (const pot of pots) {
      let win = pot.elig;
      if (showdown) { const m = Math.max(...win.map((p) => score.get(p))); win = win.filter((p) => score.get(p) === m); }
      win = win.slice().sort((a, b) => order(a) - order(b));
      const each = Math.floor(pot.amount / win.length);
      let rest = pot.amount - each * win.length;
      for (const p of win) { p.stack += each + (rest > 0 ? 1 : 0); rest--; }
      const cat = showdown ? CAT[catOf(score.get(win[0]))] : '';
      G.result.pots.push({ amount: pot.amount, winners: win.map((p) => p.id), cat });
      const name = pots.length > 1 ? (G.result.pots.length === 1 ? 'メインポット' : `サイドポット ${G.result.pots.length - 1}`) : 'ポット';
      say(G, `${win.map((p) => p.name).join('・')} が${name} ${pot.amount} を獲得${cat ? '（' + cat + '）' : ''}`);
    }
    G.result.scores = showdown ? [...score].map(([p, v]) => ({ id: p.id, v, cat: CAT[catOf(v)], best: best5(p.hole.concat(G.board)) })) : [];
    G.phase = 'done'; G.toAct = -1;
  }

  // ---------- 期待値: いまの選択肢ごとに、この先の賭けはないとして ----------
  // フォールド 0、チェック E×ポット、コール E×(ポット+コール額) − コール額
  // ベット・レイズ: 相手は「こちらの範囲に対する勝率の目安 < 必要な勝率」の手で降りるとして、全員が降りる確率 Pf と、続ける手に対する勝率 Ec から
  //   Pf×ポット + (1−Pf)×(Ec×(ポット + 出す額 + 相手が足す額) − 出す額)
  // 額の丸め: 10 未満は 1 刻み、10 以上は 5 刻み。最小額より下なら最小額の上の切りのよい額、持ち点を超えればオールイン
  function nice(to, L) {
    if (to >= L.maxTo) return L.maxTo;
    let v = to < 10 ? Math.round(to) : Math.round(to / 5) * 5;
    if (v < L.minTo) v = L.minTo < 10 ? L.minTo : Math.ceil(L.minTo / 5) * 5;
    return Math.min(v, L.maxTo);
  }
  function sizes(G, L, p) {
    const pot = potOf(G), out = new Set();
    const add = (to) => { to = nice(to, L); if (to > G.curBet) out.add(to); };
    if (G.street === 0 && G.curBet <= G.bb) { add(G.bb * 2.5); add(G.bb * 3.5); }
    else { add(G.curBet + (pot + L.toCall) / 2); add(G.curBet + pot + L.toCall); }
    add(L.minTo);
    // オールインは、残りがポットの 3 倍以下のときだけ候補にする（先の賭けを入れない計算は、大きすぎる賭けを高く見積もる）
    if (L.maxTo - p.bet <= 3 * (pot + L.toCall) || !out.size) add(L.maxTo);
    return [...out].sort((a, b) => a - b);
  }
  // 降りやすさ（0〜1）。賭けを受けて降りた割合を、0.45 を 20 回分の重みで混ぜて推定し、0.45 で 1 になるようにそろえる
  const foldRate = (q) => Math.min(1, (q.folds + 0.45 * 20) / (q.faced + 20) / 0.45);
  function analyze(G, i, o = {}) {
    const p = G.players[i], L = legal(G), pot = potOf(G), iters = o.iters || 2000;
    const opps = G.players.filter((q) => q !== p && !q.out && !q.folded);
    const W = opps.map((q) => (o.random ? null : q.range));
    const E = equity(p.hole, G.board, W, iters).eq;
    const res = { eq: E, pot, toCall: L.toCall, need: L.toCall > 0 ? L.toCall / (pot + L.toCall) : 0, opts: [], nOpp: opps.length };
    if (L.toCall > 0) res.opts.push({ type: 'fold', ev: 0 });
    if (L.canCheck) res.opts.push({ type: 'check', ev: E * pot });
    else res.opts.push({ type: 'call', to: p.bet + L.toCall, ev: E * (pot + L.toCall) - L.toCall });
    if (L.canRaise && !o.noRaise) {
      const dead = p.hole.concat(G.board);
      const list = sizes(G, L, p);   // o.extra: ほかに調べる額（あなたが選んだ額など）
      for (const t of o.extra || []) if (t > G.curBet && t >= L.minTo && t <= L.maxTo && !list.includes(t)) list.push(t);
      for (const to of list.sort((a, b) => a - b)) {
        const X = to - p.bet;
        const hw = (p.range || newRange()).slice();   // この額を出したあとの、相手から見たこちらの範囲
        narrow(hw, to === L.maxTo ? 'allin' : L.bet ? 'bet' : 'raise', G.street, G.board, G.raises + 1);
        const ve = vsRange(hw, G.street, G.board);
        let pfAll = 1, sumCall = 0;
        const Wc = [];
        for (let k = 0; k < opps.length; k++) {
          const q = opps[k], w = q.range || newRange();
          if (q.allin) { Wc.push(o.random ? null : w); pfAll = 0; continue; }   // オールインの相手は降りない
          const need = Math.min(to, q.bet + q.stack) - q.bet, req = need / (pot + X + need), loose = 1 - foldRate(q);
          const wc = new Float32Array(1326); let tot = 0, keep = 0;
          for (let c = 0; c < 1326; c++) {
            const [a, b] = COMBOS[c];
            if (dead.includes(a) || dead.includes(b)) continue;
            const wt = o.random ? 1 : w[c]; tot += wt;
            const k = ve[c] >= req ? 1 : loose;   // 足りない手も、降りにくい相手はこの割合で続ける
            if (k > 0) { wc[c] = wt * k; keep += wt * k; }
          }
          const f = tot > 0 ? 1 - keep / tot : 1;
          pfAll *= f; sumCall += need * (1 - f);
          Wc.push(keep > 0 ? wc : null);
        }
        let ev;
        if (pfAll >= 0.999) ev = pot;
        else {
          const Ec = equity(p.hole, G.board, Wc, Math.max(300, iters >> 1)).eq;
          const C = Math.min(sumCall / (1 - pfAll), opps.reduce((s, q) => s + Math.min(to, q.bet + q.stack) - q.bet, 0));
          ev = pfAll * pot + (1 - pfAll) * (Ec * (pot + X + C) - X);
        }
        res.opts.push({ type: 'raise', to, ev, pf: pfAll, allin: to === L.maxTo });
      }
    }
    // 整数に丸めた期待値が同じなら、フォールド → チェック・コール → 小さい額の順に優先
    const top = Math.max(...res.opts.map((x) => Math.round(x.ev)));
    res.best = res.opts.find((x) => Math.round(x.ev) === top);
    return res;
  }

  // ---------- CPU: 0 弱い、1 普通、2 強い ----------
  function cpuMove(G) {
    const i = G.toAct, p = G.players[i], L = legal(G), pot = potOf(G), lv = p.level;
    const fold = { type: 'fold' }, passive = L.canCheck ? { type: 'check' } : { type: 'call' };
    const raiseTo = (frac) => ({ type: 'raise', to: nice(G.curBet + (pot + L.toCall) * frac, L) });
    if (lv === 2) {
      const R = analyze(G, i, { iters: 700 });
      const top = R.opts.filter((x) => x.ev >= R.best.ev - 0.04 * pot);   // 期待値の差が小さい手の中で混ぜる（読まれないように）
      const x = Math.random() < 0.8 ? R.best : top[(Math.random() * top.length) | 0];
      return x.type === 'raise' ? { type: 'raise', to: x.to } : { type: x.type };
    }
    if (lv === 1) {
      const n = inHand(G).length - 1;
      const E = equity(p.hole, G.board, new Array(n).fill(null), 500).eq;
      const fair = 1 / (n + 1), need = L.toCall > 0 ? L.toCall / (pot + L.toCall) : 0;
      if (L.canRaise && E > fair + 0.22 && Math.random() < 0.75) return raiseTo(G.street === 0 ? 0.6 : 0.7);
      if (L.canRaise && Math.random() < 0.05) return raiseTo(0.6);   // ときどきブラフ
      if (L.toCall === 0) return passive;
      return E >= need + 0.03 ? passive : fold;
    }
    // 弱い: 降りずに付いていく。強い役のときだけ上げる
    const s = G.street === 0 ? pfEq(...p.hole) : catOf(evaluate(p.hole.concat(G.board))) / 4 + Math.random() * 0.2;
    if (L.canRaise && s > 0.72 && Math.random() < 0.45) return raiseTo(0.5);
    if (L.toCall === 0) return Math.random() < 0.08 && L.canRaise ? raiseTo(0.5) : passive;
    if (L.toCall > p.stack * 0.35 && s < 0.5) return fold;
    return s < 0.3 && Math.random() < 0.3 ? fold : passive;
  }

  root.Holdem = { RANKS, SUITS, CAT, STREET, cardStr, evaluate, catOf, best5, pfEq, equity, newRange, narrow, boardPct, newGame, startHand, legal, act, analyze, cpuMove, potOf, sizes, nice, canAct, foldRate };
})(typeof window !== 'undefined' ? window : globalThis);
