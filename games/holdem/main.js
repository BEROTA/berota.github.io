// テキサスホールデム: 卓の表示と操作。ルール・CPU・期待値は engine.js
(function () {
  'use strict';
  const H = window.Holdem, S = window.HoldemSound;
  const $ = (id) => document.getElementById(id);
  const ME = 0, STACK = 200, SB = 1, BB = 2;

  // ピクセルのマーク（9×9）: スペード、ハート、ダイヤ、クラブ
  const SUIT_BITS = [
    ['....#....', '...###...', '..#####..', '.#######.', '#########', '#########', '.##.#.##.', '....#....', '...###...'],
    ['.##...##.', '####.####', '#########', '#########', '.#######.', '..#####..', '...###...', '....#....', '.........'],
    ['....#....', '...###...', '..#####..', '.#######.', '#########', '.#######.', '..#####..', '...###...', '....#....'],
    ['...###...', '..#####..', '..#####..', '##.###.##', '#########', '##.###.##', '....#....', '...###...', '.........'],
  ];
  const SUIT_SVG = SUIT_BITS.map((rows) => {
    let d = '';
    rows.forEach((r, y) => { for (let x = 0; x < 9; x++) if (r[x] === '#') d += `M${x} ${y}h1v1h-1z`; });
    return `<svg viewBox="0 0 9 9" shape-rendering="crispEdges" aria-hidden="true"><path fill="currentColor" d="${d}"/></svg>`;
  });
  const SUIT_NAME = ['スペード', 'ハート', 'ダイヤ', 'クラブ'];
  // c: 0〜51 は表、null は裏、undefined は空き
  function cardHTML(c, cls = '') {
    if (c === undefined) return `<span class="card slot"></span>`;
    if (c === null) return `<span class="card back"></span>`;
    const s = c & 3, r = c >> 2, label = r === 8 ? '10' : H.RANKS[r];
    return `<span class="card${s === 1 || s === 2 ? ' red' : ''}${cls ? ' ' + cls : ''}" title="${SUIT_NAME[s]} ${label}"><b>${label}</b>${SUIT_SVG[s]}</span>`;
  }

  // チップ: 白 1、赤 5、青 10、緑 25。横から見た山を 1 列ずつ SVG で描く
  const DEN = [25, 10, 5, 1];
  const CHIP_COL = {   // 上面、側面、区切り、縞
    25: ['#5fd38d', '#2f9e5c', '#17582f', '#f6f3e8'],
    10: ['#6e9cf5', '#3d6fd8', '#213f86', '#f6f3e8'],
    5: ['#f06a72', '#c8323e', '#7a1a22', '#f6f3e8'],
    1: ['#fbf9f0', '#d8d2bf', '#8f8a7a', '#3d6fd8'],
  };
  const colCache = new Map();
  function chipCol(d, n) {
    const key = d * 100 + n;
    if (colCache.has(key)) return colCache.get(key);
    const rows = ['..kkkkkkkkkk..', '.kLLLLLLLLLLk.', 'kLLLLLLLLLLLLk', 'kCLLLLLLLLLLCk'];
    for (let i = 0; i < n; i++) rows.push('kCsCCCssCCCsCk', 'kDDDDDDDDDDDDk');
    rows.push('.kkkkkkkkkkkk.');
    const [Lc, Cc, Dc, Sc] = CHIP_COL[d], fill = { k: '#0b0c1a', L: Lc, C: Cc, D: Dc, s: Sc }, d2 = {};
    rows.forEach((r, y) => { for (let x = 0; x < 14; x++) { const ch = r[x]; if (ch !== '.') d2[ch] = (d2[ch] || '') + `M${x} ${y}h1v1h-1z`; } });
    const svg = `<svg viewBox="0 0 14 ${rows.length}" style="height:calc(var(--u) * ${rows.length})" shape-rendering="crispEdges" aria-hidden="true">` +
      Object.keys(d2).map((ch) => `<path fill="${fill[ch]}" d="${d2[ch]}"/>`).join('') + '</svg>';
    colCache.set(key, svg);
    return svg;
  }
  // a 点を大きいチップから分け、1 列 cap 枚まで
  function chipsHTML(a, cap) {
    let h = '';
    const t = [];
    for (const d of DEN) {
      let n = Math.floor(a / d);
      a -= n * d;
      if (n) t.push(`${d}×${n}`);
      for (; n > 0; n -= cap) h += chipCol(d, Math.min(n, cap));
    }
    return h ? `<span class="chips" title="${t.join('・')}">${h}</span>` : '';
  }

  // 席の位置（%）。0 番があなた、そこから左回り
  const POS = {
    wide: {
      2: [[50, 85], [50, 14]],
      3: [[50, 85], [17, 24], [83, 24]],
      4: [[50, 85], [9, 48], [50, 14], [91, 48]],
      5: [[50, 85], [9, 62], [27, 14], [73, 14], [91, 62]],
      6: [[50, 85], [9, 64], [14, 20], [50, 12], [86, 20], [91, 64]],
    },
    tall: {
      2: [[50, 85], [50, 13]],
      3: [[50, 85], [20, 22], [80, 22]],
      4: [[50, 85], [13, 48], [50, 13], [87, 48]],
      5: [[50, 85], [13, 62], [20, 19], [80, 19], [87, 62]],
      6: [[50, 85], [13, 64], [13, 32], [50, 12], [87, 32], [87, 64]],
    },
  };
  const CX = 50, CY = 46;
  const tall = matchMedia('(max-width: 640px)');

  let G = null, nOpp = 3, level = 1, timer = 0, startStack = STACK, logN = 0, token = 0;
  let L = null, turnKey = '', touched = false, reviews = [];

  // ---------- 表示 ----------
  function render() {
    renderTable();
    renderActs();
    renderAssist();
    renderLog();
  }

  function renderTable() {
    const ps = G.players, pos = POS[tall.matches ? 'tall' : 'wide'][ps.length];
    const done = G.phase === 'done', res = G.result, sd = done && res && res.showdown;
    const winners = new Set(done && res ? res.pots.flatMap((x) => x.winners) : []);
    const scores = new Map(sd ? res.scores.map((s) => [s.id, s]) : []);
    const hl = new Set();   // メインポットを取った役の 5 枚
    if (sd) for (const id of res.pots[0].winners) for (const c of scores.get(id).best) hl.add(c);

    let html = '';
    ps.forEach((p, i) => {
      const [x, y] = pos[i], cls = ['seat'];
      if (p.human) cls.push('me');
      if (p.out) cls.push('out'); else if (p.folded) cls.push('fold');
      if (G.phase === 'bet' && G.toAct === i) cls.push('turn');
      if (winners.has(i)) cls.push('win');
      let cards = '';
      if (!p.out && p.hole.length && (p.human || !p.folded)) {
        const open = p.human || (sd && !p.folded);
        cards = p.hole.map((c) => cardHTML(open ? c : null, open && hl.has(c) ? 'hl' : '')).join('');
      }
      let hand = '';
      if (scores.has(i)) hand = scores.get(i).cat;
      else if (p.human && !p.folded && p.hole.length && G.board.length >= 3 && G.phase !== 'over') hand = H.CAT[H.catOf(H.evaluate(p.hole.concat(G.board)))];
      html += `<div class="${cls.join(' ')}" style="left:${x}%;top:${y}%">` +
        `<div class="cards">${cards}</div>` +
        `<div class="plate"><span class="nm">${p.name}</span>${p.out ? '退場' : p.stack}${i === G.button && G.phase !== 'over' ? '<span class="dl">D</span>' : ''}</div>` +
        `<div class="la">${p.last}</div>${hand ? `<div class="hand">${hand}</div>` : ''}</div>`;
      if (G.phase === 'bet' && p.bet > 0) {
        const side = tall.matches && x !== 50;   // 縦長の卓の横の席は、場のカードに重ならないよう席の真下
        html += `<div class="bet" style="left:${side ? x : x + (CX - x) * 0.45}%;top:${side ? y + 11 : y + (CY - y) * 0.45}%">${chipsHTML(p.bet, 5)}<b>${p.bet}</b></div>`;
      }
    });
    $('seats').innerHTML = html;

    const b = G.phase === 'over' ? [] : G.board;
    $('board').innerHTML = [0, 1, 2, 3, 4].map((k) => cardHTML(b[k], b[k] !== undefined && hl.has(b[k]) ? 'hl' : '')).join('');
    const pot = G.phase === 'bet' ? H.potOf(G) : done && res ? res.pots.reduce((s, x) => s + x.amount, 0) : 0;
    const mid = G.phase === 'bet' ? ps.reduce((s, p) => s + p.total - p.bet, 0) : pot;   // 前のラウンドまでに集めた分
    $('pot').innerHTML = pot ? `${chipsHTML(mid, 6)}<span>ポット ${pot}</span>` : '';

    let msg = '';
    if (G.phase === 'bet') msg = `${H.STREET[G.street]}　${G.toAct === ME ? 'あなたの番' : ps[G.toAct].name + ' の番'}`;
    else if (done && res) {
      const m = res.pots[0], names = m.winners.map((id) => ps[id].name);
      const who = names.length > 1 ? names.join('・') + ' で山分け' : names[0] + (m.winners[0] === ME ? 'の勝ち' : ' の勝ち');
      const d = ps[ME].stack - startStack;
      msg = `${who}${m.cat ? '（' + m.cat + '）' : ''}<br><span class="${d >= 0 ? 'plus' : 'minus'}">あなた ${d > 0 ? '+' : d < 0 ? '−' : '±'}${Math.abs(d)}</span>`;
    } else if (G.phase === 'over') {
      msg = ps[ME].out ? `チップがなくなりました（${G.hand} ハンド）` : `優勝（${G.hand} ハンド）`;
    }
    $('msg').innerHTML = msg;
  }

  function quickSizes() {
    const pot = H.potOf(G), list = [];
    const add = (label, to) => {
      if (to === L.maxTo) label = 'オールイン';
      if (!list.some((q) => q.to === to)) list.push({ label, to });
    };
    add('最小', L.minTo);
    if (G.street === 0 && G.curBet <= G.bb) { add('2.5BB', H.nice(G.bb * 2.5, L)); add('3.5BB', H.nice(G.bb * 3.5, L)); }   // engine の sizes と同じ額
    else { add('½ポット', H.nice(G.curBet + (pot + L.toCall) / 2, L)); add('ポット', H.nice(G.curBet + pot + L.toCall, L)); }
    add('オールイン', L.maxTo);
    return list.sort((a, b) => a.to - b.to);
  }

  // 切りのよい次の額: 10 未満は 1、10 以上は 5 ずつ
  const bump = (v, dir) => (dir > 0 ? (v < 10 ? v + 1 : Math.floor(v / 5) * 5 + 5) : (v <= 10 ? v - 1 : Math.ceil(v / 5) * 5 - 5));

  function setAmt(v) {
    v = Math.round(Math.max(L.minTo, Math.min(L.maxTo, +v || 0)));
    $('amt').value = $('amtN').value = v;
    $('bRaise').textContent = (v === L.maxTo ? 'オールイン ' : L.bet ? 'ベット ' : 'レイズ ') + v;
  }

  function renderActs() {
    const fin = G.phase !== 'bet', my = !fin && G.toAct === ME, p = G.players[ME];
    $('bNext').hidden = !fin;
    $('bNext').textContent = G.phase === 'over' ? '新しいゲーム' : '次のハンド';
    for (const id of ['bFold', 'bCall', 'bRaise']) { $(id).hidden = fin; $(id).disabled = !my; $(id).classList.remove('rec'); }
    $('sizer').hidden = fin;
    if (fin) return;
    if (!my) {
      $('bCall').textContent = 'コール'; $('bRaise').textContent = 'レイズ'; $('bRaise').hidden = false;
      $('sizer').hidden = true;
      return;
    }
    L = H.legal(G);
    $('bFold').disabled = L.canCheck;   // チェックできるときは降りる理由がない
    $('bCall').textContent = L.canCheck ? 'チェック' : L.toCall >= p.stack ? `オールイン ${p.bet + L.toCall}` : `コール ${L.toCall}`;
    $('bRaise').hidden = !L.canRaise;
    $('sizer').hidden = !L.canRaise;
    if (!L.canRaise) return;
    const q = quickSizes(), key = G.hand + '-' + G.log.length;
    $('quick').innerHTML = q.map((x) => `<button data-to="${x.to}">${x.label} ${x.to}</button>`).join('');
    $('amt').min = $('amtN').min = L.minTo;
    $('amt').max = $('amtN').max = L.maxTo;
    if (key !== turnKey) { turnKey = key; touched = false; setAmt((q.find((x) => x.label === '2.5BB' || x.label === '½ポット') || q[0]).to); }
    else setAmt($('amt').value);
  }

  const pct = (x) => Math.round(x * 100) + '%';
  const signed = (v) => { v = Math.round(v); return v > 0 ? '+' + v : v < 0 ? '−' + -v : '0'; };

  // 手の名前。L と p は、その手を選んだときの状態
  const actName = (o, L, p) => o.type === 'fold' ? 'フォールド' : o.type === 'check' ? 'チェック'
    : o.type === 'call' ? (L.toCall >= p.stack ? `オールイン ${p.bet + L.toCall}` : `コール ${L.toCall}`)
    : (o.to === L.maxTo ? 'オールイン ' : L.bet ? 'ベット ' : 'レイズ ') + o.to;
  const eqLine = (R) => `<p class="eq">勝率 <b>${pct(R.eq)}</b>${R.toCall > 0 ? `　必要な勝率 <b>${pct(R.need)}</b>` : ''}</p>`;
  function evTable(R, L, p, mine, pick) {
    let h = '<table class="ev"><tr><th>手</th><th class="n">期待値</th><th class="n">全員降りる</th></tr>';
    for (const o of R.opts) {
      const cls = [o === R.best && 'best', o === mine && 'mine', pick && o.type === 'raise' && 'pick'].filter(Boolean).join(' ');
      h += `<tr class="${cls}" data-to="${o.to || ''}"><td>${o === R.best ? '▶ ' : ''}${actName(o, L, p)}${o === mine ? '（あなた）' : ''}</td>` +
        `<td class="n">${signed(o.ev)}</td><td class="n">${o.pf != null ? pct(o.pf) : ''}</td></tr>`;
    }
    return h + '</table>';
  }

  function renderAssist() {
    const box = $('assist'), mode = $('amode').value;
    box.hidden = mode === 'off';
    const t = ++token;
    if (mode === 'post') { showReviews(); return; }
    if (mode === 'off') return;
    if (!(G.phase === 'bet' && G.toAct === ME)) { box.innerHTML = '<h3>アシスト</h3><p class="mute">あなたの番に、手ごとの期待値を表示</p>'; return; }
    box.innerHTML = '<h3>アシスト</h3><p class="mute">計算中…</p>';
    setTimeout(() => {
      if (t !== token) return;
      showAssist(H.analyze(G, ME, { iters: 6000 }));
    }, 30);
  }

  function showAssist(R) {
    $('assist').innerHTML = '<h3>アシスト</h3>' + eqLine(R) + evTable(R, L, G.players[ME], null, true);
    const b = R.best;
    $(b.type === 'fold' ? 'bFold' : b.type === 'raise' ? 'bRaise' : 'bCall').classList.add('rec');
    if (b.type === 'raise' && !touched) setAmt(b.to);
  }

  // あとで: 選んだ直前の卓を写して、その手と一番よい手の期待値を計算
  function review(a) {
    const snap = structuredClone(G), L0 = H.legal(snap), me = snap.players[ME];
    const act = a.type === 'raise' ? { type: 'raise', to: Math.max(L0.minTo, Math.min(L0.maxTo, Math.round(a.to))) } : { type: a.type };
    const r = { street: snap.street, act, L: L0, p: { bet: me.bet, stack: me.stack }, R: null, mine: null };
    reviews.push(r);
    setTimeout(() => {
      r.R = H.analyze(snap, ME, { iters: 6000, extra: act.to ? [act.to] : [] });
      r.mine = r.R.opts.find((o) => o.type === act.type && (o.type !== 'raise' || o.to === act.to));
      if (reviews.includes(r) && $('amode').value === 'post') showReviews();
    }, 30);
  }

  function showReviews() {
    let h = '<h3>評価</h3>';
    if (!reviews.length) h += '<p class="mute">選んだあとに、その手の期待値と一番よい手を表示</p>';
    reviews.forEach((r, k) => {
      h += `<p>${H.STREET[r.street]}　${actName(r.act, r.L, r.p)}　`;
      if (!r.R || !r.mine) { h += '<span class="mute">計算中…</span></p>'; return; }
      const loss = Math.round(r.R.best.ev) - Math.round(r.mine.ev), ok = loss <= 0;   // 表と同じ整数で比べる
      h += (ok ? '<span class="ok">最善</span>' : `<span class="ng">${loss} 点の損</span>`) + '</p>';
      if (k < reviews.length - 1) return;   // 詳しい表は最後の手だけ
      if (!ok) h += `<p>一番よい手：<b class="bt">${actName(r.R.best, r.L, r.p)}</b></p>`;
      h += eqLine(r.R) + evTable(r.R, r.L, r.p, r.mine, false);
    });
    $('assist').innerHTML = h;
  }

  function renderLog() {
    const ol = $('log');
    for (; logN < G.log.length; logN++) {
      const s = G.log[logN], li = document.createElement('li');
      li.textContent = s;
      if (s.startsWith('—')) li.className = 'h';
      else if (s.includes('を獲得')) li.className = 'w';
      ol.appendChild(li);
    }
    while (ol.children.length > 400) ol.firstChild.remove();
    ol.scrollTop = ol.scrollHeight;
  }

  // ---------- 進行 ----------
  function step() {
    clearTimeout(timer);
    render();
    if (G.phase !== 'bet' || G.toAct === ME) return;
    const me = G.players[ME];
    timer = setTimeout(() => { doAct(H.cpuMove(G)); step(); }, me.folded || me.allin ? 300 : +$('speed').value);   // あなたの番が残っている間は、選んだ速さ
  }

  // 手を進めて、その音を鳴らす
  function doAct(a) {
    const p = G.players[G.toAct], st = p.stack, nb = G.board.length;
    const kind = H.act(G, a);
    S.act(kind, st - p.stack);
    const add = G.board.length - nb;
    S.board(add, 0.35);
    if (G.phase === 'done' && G.result) S.win(0.4 + add * 0.16, G.result.showdown);
  }

  function human(a) {
    if (G.phase !== 'bet' || G.toAct !== ME) return;
    if ($('amode').value === 'post') review(a);
    doAct(a);
    step();
  }

  function newGame() {
    clearTimeout(timer);
    const players = [{ name: 'あなた', human: true }];
    for (let i = 1; i <= nOpp; i++) players.push({ name: `CPU ${i}`, level });
    G = H.newGame({ players, stack: STACK, sb: SB, bb: BB });
    $('log').innerHTML = ''; logN = 0;
    nextHand();
  }

  // 音があるときは、シャッフルの音のあとに配る
  function nextHand() {
    if (!S.ready()) { deal(); return; }
    clearTimeout(timer);
    $('bNext').disabled = true;
    S.shuffle();
    timer = setTimeout(deal, 800);
  }

  function deal() {
    $('bNext').disabled = false;
    reviews = [];
    startStack = G.players[ME].stack;
    H.startHand(G);
    if (G.phase === 'bet') {
      G.log.push(`あなたの手札：${G.players[ME].hole.map(H.cardStr).join(' ')}`);
      S.deal(2 * G.players.filter((p) => !p.out).length);
    }
    step();
  }

  // ---------- 操作 ----------
  $('bFold').onclick = () => human({ type: 'fold' });
  $('bCall').onclick = () => human({ type: L && L.canCheck ? 'check' : 'call' });
  $('bRaise').onclick = () => human({ type: 'raise', to: +$('amt').value });
  $('bNext').onclick = () => (G.phase === 'over' ? newGame() : nextHand());
  $('newGame').onclick = newGame;
  $('quick').onclick = (e) => { const b = e.target.closest('button'); if (b) { touched = true; setAmt(b.dataset.to); } };
  $('amt').oninput = () => { touched = true; setAmt(H.nice(+$('amt').value, L)); };
  $('amtUp').onclick = () => { touched = true; setAmt(bump(+$('amtN').value, 1)); };
  $('amtDn').onclick = () => { touched = true; setAmt(bump(+$('amtN').value, -1)); };
  $('amtN').onchange = () => { touched = true; setAmt($('amtN').value); };
  $('assist').onclick = (e) => { const r = e.target.closest('tr.pick'); if (r && L) { touched = true; setAmt(r.dataset.to); } };
  $('amode').onchange = () => { renderActs(); renderAssist(); };
  $('bgm').onchange = () => S.setBgm($('bgm').value);
  const vol0 = localStorage.getItem('holdem-bgm-vol');   // 前に決めた音量を使う
  if (vol0 !== null) $('bgmVol').value = vol0;
  S.setVol($('bgmVol').value / 100);
  $('bgmVol').oninput = () => { S.setVol($('bgmVol').value / 100); localStorage.setItem('holdem-bgm-vol', $('bgmVol').value); };
  $('sfxOn').onchange = () => S.setSfx($('sfxOn').checked);
  addEventListener('pointerdown', S.unlock, true);   // ブラウザは最初の操作まで音を出さない
  addEventListener('keydown', S.unlock, true);
  $('nopp').onchange = () => { nOpp = +$('nopp').value; newGame(); };
  $('levels').onclick = (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    level = +b.dataset.lv;
    for (const x of $('levels').children) x.classList.toggle('on', x === b);
    for (const p of G.players) if (!p.human) p.level = level;   // 今のゲームの CPU もすぐ変わる
  };
  tall.addEventListener('change', renderTable);

  if (/[?&]debug\b/.test(location.search)) window.__hm = { H, get G() { return G; }, chipsHTML };
  newGame();
})();
