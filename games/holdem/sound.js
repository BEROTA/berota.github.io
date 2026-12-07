// テキサスホールデムの音。効果音は Kenney（CC0）、BGM は Kevin MacLeod（CC BY 4.0）
// 最初のクリックまでブラウザが音を止めるので、unlock() でまとめて始める
(function () {
  'use strict';
  const DIR = 'audio/';
  const SFX = { shuffle: 1, deal: 4, place: 4, fold: 3, chip: 3, stack: 4, handle: 3, gather: 1, collide: 2, knock: 2 };   // 名前と、録音の種類の数
  const BGM_GAIN = { lounge: 0.22, jazz: 0.33, bossa: 0.24 };   // 曲ごとの音量。効果音より下に置く（jazz は元が 3.5dB 小さい）
  let ctx = null, sfxBus = null, bgmBus = null, sfxOn = true, track = 'lounge', vol = 0.7;   // vol: BGM の音量つまみ（0〜1）
  const bufs = {};
  const el = new Audio();
  el.loop = true;
  el.preload = 'none';

  function unlock() {
    if (!ctx) {
      ctx = new AudioContext();
      sfxBus = ctx.createGain(); sfxBus.gain.value = 0.9; sfxBus.connect(ctx.destination);
      bgmBus = ctx.createGain(); bgmBus.connect(ctx.destination);
      ctx.createMediaElementSource(el).connect(bgmBus);
      load();
    }
    if (ctx.state === 'suspended') ctx.resume();
    if (track !== 'off' && el.paused) setBgm(track);
  }

  async function load() {
    await Promise.all(Object.entries(SFX).map(async ([name, n]) => {
      const list = [];
      for (let i = 1; i <= n; i++) {
        const r = await fetch(DIR + name + (n > 1 ? i : '') + '.wav');
        list.push(await ctx.decodeAudioData(await r.arrayBuffer()));
      }
      bufs[name] = list;
    }));
  }

  // 同じ音が続いても機械的に聞こえないよう、録音・高さ・音量を少しずつ変える
  function play(name, at = 0, gain = 1) {
    if (!sfxOn || !ctx || !bufs[name]) return;
    const list = bufs[name], src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = list[(Math.random() * list.length) | 0];
    src.playbackRate.value = 0.96 + Math.random() * 0.08;
    g.gain.value = gain * (0.85 + Math.random() * 0.15);
    src.connect(g).connect(sfxBus);
    src.start(ctx.currentTime + at);
  }

  function setBgm(t) {
    track = t;
    if (t === 'off') { el.pause(); return; }
    if (!ctx) return;   // 最初のクリックで始める
    const src = DIR + t + '.aac';
    if (!el.src.endsWith(src)) el.src = src;
    bgmBus.gain.value = BGM_GAIN[t] * vol * vol;   // 2 乗で、つまみの動きと聞こえる大きさをそろえる
    el.play().catch(() => {});
  }

  // 出したチップの枚数（大きいチップから）
  function nChips(a) { let n = 0; for (const d of [25, 10, 5, 1]) { n += Math.floor(a / d); a %= d; } return n; }

  const S = {
    unlock, setBgm,
    setVol(v) { vol = v; if (bgmBus && track !== 'off') bgmBus.gain.value = BGM_GAIN[track] * v * v; },
    get state() { return { ctx: ctx && ctx.state, bgm: el.paused ? 0 : el.currentTime, src: el.src.split('/').pop(), gain: bgmBus && bgmBus.gain.value, loaded: Object.keys(bufs).length }; },   // 確認用
    setSfx(on) { sfxOn = on; },
    ready: () => !!ctx && sfxOn,
    shuffle() { play('shuffle', 0, 0.8); },
    deal(n) { for (let k = 0; k < n; k++) play('deal', k * 0.07, 0.55); },
    // kind: engine の act の戻り値。paid: 出した額
    act(kind, paid) {
      if (kind === 'fold') play('fold', 0, 0.7);
      else if (kind === 'check') { play('knock', 0, 0.9); play('knock', 0.11, 0.6); }
      else if (kind === 'allin') { play('handle', 0, 0.9); play('stack', 0.16, 0.8); }
      else {
        const c = nChips(paid);
        if (c <= 2) for (let k = 0; k < c; k++) play('chip', k * 0.09, 0.8);
        else if (c <= 6) play('stack', 0, 0.85);
        else play('handle', 0, 0.85);
      }
    },
    board(n, at) { for (let k = 0; k < n; k++) play('place', at + k * 0.16, 0.75); },
    win(at, showdown) {
      if (showdown) play('deal', at, 0.6);
      play('gather', at + 0.35, 0.85);
      play('collide', at + 0.75, 0.6);
    },
  };
  window.HoldemSound = S;
})();
