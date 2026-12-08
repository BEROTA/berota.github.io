// 入力・実時間の進行・画面の切り替え・音量設定をまとめる。
import titleArtwork from '../assets/title-background-2d.webp';
import titleProbeArtwork from '../assets/title-probe-2d.webp';
import { createGame, advanceGame, recordAction, type GameState, type ActionLogEntry } from '../core/game';
import { RULES } from '../config/rules';
import { durationForMode, type GameMode } from '../config/modes';
import { CELESTIALS, CELESTIAL_BY_KIND, RARITY_LABEL } from '../config/celestials';
import { Renderer } from '../render/renderer';
import { Sfx } from '../audio/sfx';
import { OrbitCueTracker } from './orbit-cue';
import { readRecords, serializeRecords, addRecord, unlockKinds } from './records';
import { renderCatalogEntries } from './catalog';
import { surveyDistanceLy } from './survey-distance';

type Screen = 'title' | 'countdown' | 'playing' | 'finishing' | 'result';
const MODE_NAMES: Record<GameMode, string> = { deep: '深宇宙探検', survey: '新天体探索' };
const STORE_KEY = 'berota-deep-voyager';

interface Saved { volume: number; muted: boolean; game?: unknown }

// 音量と記録はこの端末のブラウザに保存する。
function loadSaved(): Saved {
  try {
    const value = JSON.parse(localStorage.getItem(STORE_KEY) ?? 'null') as Partial<Saved> | null;
    const volume = typeof value?.volume === 'number' && value.volume >= 0 && value.volume <= 1 ? value.volume : 0.55;
    return { volume, muted: value?.muted === true, game: value?.game };
  } catch {
    return { volume: 0.55, muted: false };
  }
}

function newSeed(): number {
  const values = new Uint32Array(1);
  crypto.getRandomValues(values);
  return values[0];
}

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`画面の部品がありません: ${id}`);
  return node as T;
}

export function formatDistance(value: number): string {
  const magnitude = Math.abs(value);
  const digits = magnitude < 1 ? 4 : magnitude < 100 ? 2 : magnitude < 1000 ? 1 : 0;
  return value.toLocaleString('ja-JP', { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

export function formatYears(value: number): string {
  if (value === 0) return '0年';
  if (value < 1 / 365.25) return `${(value * 365.25 * 24 * 60 * 60).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}秒`;
  if (value < 1) return `${(value * 365.25).toLocaleString('ja-JP', { maximumFractionDigits: 1 })}日`;
  return `${value.toLocaleString('ja-JP', { maximumFractionDigits: 1 })}年`;
}

function formatSpeed(state: GameState): string {
  if (state.physics.oneMinusBeta < 0.0000001) return `1c − ${state.physics.oneMinusBeta.toExponential(1)}c`;
  return `${state.physics.beta.toFixed(state.physics.beta < 0.001 ? 6 : 8)}c`;
}

export function startApp(): void {
  const canvas = element<HTMLCanvasElement>('space');
  const root = element('game');
  const titleArt = element<HTMLImageElement>('title-art');
  titleArt.src = titleArtwork;
  element<HTMLImageElement>('title-probe').src = titleProbeArtwork;
  root.dataset.pageHidden = String(document.hidden);
  const renderer = new Renderer(canvas);
  const sound = new Sfx();
  const orbitCue = new OrbitCueTracker();
  const title = element('title-screen');
  const hud = element('hud');
  const result = element('result-screen');
  const countdown = element('countdown');
  const feedback = element('feedback');
  const startButton = element<HTMLButtonElement>('start');
  const retryButton = element<HTMLButtonElement>('retry');
  const playRestart = element<HTMLButtonElement>('play-restart');
  const volume = element<HTMLInputElement>('volume');
  const mute = element<HTMLButtonElement>('mute');
  const overlay = element('collection-overlay');
  let overlayOpener: HTMLElement | null = null;
  let selectedMode: GameMode = 'deep';
  let rankingMode: GameMode = 'deep';
  let catalogShiny = false;
  const saved = loadSaved();
  let records = readRecords(saved.game);
  const fields = {
    distance: element('distance'), position: element('position'), remaining: element('remaining'),
    timeFill: element('time-fill'), speed: element('speed'), swingbys: element('swingbys'),
    phase: element('phase-label'), flightFill: element('flight-fill'),
    surveyPosition: element('survey-position'),
  };
  let game = createGame(714);
  let screen: Screen = 'title';
  let frameId = 0;
  let lastFrame = 0;
  let countdownAt = 0;
  let finishAt = 0;
  let playAt = 0;
  let displayedTimeMs = 0;
  let feedbackUntil = 0;
  let perfectChain = 0;
  let personalBestLy = 0;
  let bestCelebrated = false;
  let lastCapture = game.captureAt;
  let lastSecond = 61;
  let busy = false;
  let startRequest = 0;
  const settings = { volume: saved.volume, muted: saved.muted };
  const log: ActionLogEntry[] = [];
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  function draw(now = performance.now(), deltaMs = 0): void {
    renderer.render(game, { now, deltaMs, screen, reducedMotion: reducedMotion.matches });
    displayedTimeMs = game.elapsedMs;
  }

  function changeScreen(next: Screen): void {
    screen = next;
    root.dataset.screen = next;
    title.hidden = next !== 'title';
    element('title-scene').hidden = next !== 'title';
    element('title-shade').hidden = next !== 'title';
    hud.hidden = next !== 'playing' && next !== 'countdown';
    result.hidden = next !== 'result';
    countdown.hidden = next !== 'countdown';
    element('finish-cutin').hidden = next !== 'finishing';
    element('play-back').hidden = next !== 'playing' && next !== 'countdown';
    element('site-back').hidden = next === 'playing' || next === 'countdown';
    playRestart.hidden = next !== 'playing' && next !== 'countdown';
    feedback.hidden = true;
  }

  function updateTitle(): void {
    root.dataset.mode = selectedMode;
    element('title-duration').textContent = `制限時間 ${durationForMode(selectedMode) / 1000}秒`;
    element('title-instruction').textContent = selectedMode === 'survey'
      ? '行き先を選び、まだ見ぬ天体を発見しよう。'
      : '右を向いた瞬間、クリックで飛び出す。';
    for (const mode of ['deep', 'survey'] as const) {
      element(`mode-${mode}`).setAttribute('aria-pressed', String(mode === selectedMode));
    }
  }

  function persistRecords(): void {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ ...settings, game: serializeRecords(records) }));
    } catch { /* 保存できないブラウザでは、開いている間だけ記録する */ }
  }

  function displayScore(score: number, mode: GameMode): string {
    return mode === 'survey' ? Math.floor(score).toLocaleString('ja-JP') : formatDistance(score);
  }

  function renderRanking(): void {
    for (const mode of ['deep', 'survey'] as const) {
      element(`rank-${mode}`).setAttribute('aria-pressed', String(mode === rankingMode));
    }
    const list = element('ranking-list');
    list.replaceChildren();
    records[rankingMode].forEach((score, index) => {
      const row = document.createElement('li');
      const rank = document.createElement('span');
      rank.className = 'record-rank'; rank.textContent = String(index + 1).padStart(2, '0');
      const value = document.createElement('strong'); value.textContent = displayScore(score, rankingMode);
      const unit = document.createElement('span');
      unit.className = 'record-unit'; unit.textContent = rankingMode === 'survey' ? 'pt' : '光年';
      row.append(rank, value, unit); list.append(row);
    });
    element('ranking-empty').hidden = records[rankingMode].length > 0;
  }

  function renderCatalog(): void {
    const known = catalogShiny ? records.shinyCatalog : records.catalog;
    element('catalog-normal').setAttribute('aria-pressed', String(!catalogShiny));
    element('catalog-shiny').setAttribute('aria-pressed', String(catalogShiny));
    element('catalog-progress').textContent = `${catalogShiny ? '色違い' : '通常'}の発見 ${known.length} / ${CELESTIALS.length}`;
    const hint = element('catalog-hint');
    hint.textContent = catalogShiny ? '「？」の未確認天体から稀に出現' : '';
    hint.hidden = !catalogShiny;
    renderCatalogEntries(element('catalog-grid'), records, catalogShiny);
  }

  function closeCollection(): void {
    overlay.hidden = true;
    root.dataset.collectionOpen = 'false';
    title.inert = false; result.inert = false;
    root.querySelector<HTMLElement>('.topbar')!.inert = false;
    overlayOpener?.focus(); overlayOpener = null;
  }

  function openCollection(kind: 'ranking' | 'catalog', opener: HTMLElement): void {
    if (busy || (screen !== 'title' && screen !== 'result')) return;
    overlayOpener = opener;
    element('ranking-panel').hidden = kind !== 'ranking';
    element('catalog-panel').hidden = kind !== 'catalog';
    element('collection-heading').textContent = kind === 'ranking' ? '記録' : '探索図鑑';
    element('collection-note').textContent = kind === 'ranking'
      ? 'この端末の上位10件'
      : 'この端末で発見した天体';
    if (kind === 'ranking') { rankingMode = selectedMode; renderRanking(); }
    else renderCatalog();
    title.inert = true; result.inert = true;
    root.querySelector<HTMLElement>('.topbar')!.inert = true;
    overlay.hidden = false;
    root.dataset.collectionOpen = 'true';
    overlay.querySelector<HTMLElement>('.collection-body')!.scrollTop = 0;
    element('collection-close').focus({ preventScroll: true });
  }

  function resetPresentation(): void {
    perfectChain = 0;
    // この端末の完走記録を開始時に固定し、航海の途中では動かさない。
    personalBestLy = game.mode === 'deep' ? records.deep[0] ?? 0 : 0;
    bestCelebrated = false;
    renderer.reset(game, personalBestLy);
  }

  function celebratePersonalBest(): void {
    if (game.mode !== 'deep' || bestCelebrated || personalBestLy <= 0
      || game.maxDistanceLy <= personalBestLy) return;
    bestCelebrated = true;
    if (!document.hidden && game.phase !== 'ended') sound.personalBest();
  }

  function updateHud(): void {
    const survey = game.exploration;
    fields.distance.textContent = displayScore(survey ? survey.points : game.maxDistanceLy, game.mode);
    element('score-label').textContent = survey ? '探索ポイント' : '最高到達距離';
    element('score-unit').textContent = survey ? 'pt' : '光年';
    fields.position.textContent = survey ? `新発見 ${survey.discoveries} 天体` : `現在位置 ${formatDistance(game.xLy)} 光年`;
    const duration = durationForMode(game.mode);
    const remaining = Math.max(0, duration - game.elapsedMs);
    fields.remaining.textContent = (remaining / 1000).toFixed(1);
    fields.timeFill.style.transform = `scaleX(${remaining / duration})`;
    fields.remaining.parentElement?.parentElement?.classList.toggle('urgent', remaining <= 10000);
    fields.surveyPosition.hidden = !survey;
    fields.surveyPosition.textContent = survey
      ? `原点から ${surveyDistanceLy(game).toLocaleString('ja-JP', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} 光年` : '';
    element('speed-label').textContent = survey ? '現在の天体' : '宇宙船の速度';
    fields.speed.textContent = survey
      ? `${CELESTIAL_BY_KIND[survey.current.kind].name}${survey.current.shiny ? '（色違い）' : ''}` : formatSpeed(game);
    fields.swingbys.textContent = `スイングバイ ${game.swingbys}回`;
    const orbiting = game.phase === 'orbit';
    fields.phase.textContent = orbiting ? 'クリックで飛び出す' : survey?.flightViaWormhole ? 'ワームホール通過中' : '星間飛行中';
    fields.flightFill.style.width = `${100 * (orbiting ? Math.min(1, game.orbitTurns / RULES.orbitChargeTurns) : game.flightMs / game.flightDurationMs)}%`;
  }

  function finish(): void {
    if (screen !== 'playing') return;
    finishAt = performance.now();
    element('finish-mode').textContent = MODE_NAMES[game.mode];
    element('finish-label').textContent = game.mode === 'survey' ? '探索終了' : '航海終了';
    element('result-caption').textContent = game.mode === 'survey' ? '探索終了' : '航海終了';
    changeScreen('finishing');
    schedule();
    sound.finish();
    const mode = game.mode;
    const survey = game.exploration;
    const score = survey ? survey.points : game.maxDistanceLy;
    const scoreText = displayScore(score, mode);
    element('result-heading').textContent = survey ? '探索ポイント' : '到達距離';
    element('result-unit').textContent = survey ? 'pt' : '光年';
    element('result-distance').textContent = scoreText;
    element('result-swings').textContent = String(game.swingbys);
    element('result-perfects').textContent = String(game.perfects);
    element('result-goods').textContent = String(game.goods);
    element('result-failures').textContent = String(game.failures);
    element('result-perfect-stat').hidden = !!survey;
    element('result-good-stat').hidden = !!survey;
    element('result-failure-stat').hidden = !!survey;
    element('result-discovery-stat').hidden = !survey;
    element('result-discoveries').textContent = String(survey?.discoveries ?? 0);
    element('result-times').textContent = survey
      ? `今回の発見　通常 ${survey.discoveredNormalKinds.length}種類　色違い ${survey.discoveredShinyKinds.length}種類`
      : `経過時間　地球：${formatYears(game.earthYears)}　船内：${formatYears(game.shipYears)}`;
    element('result-distance').classList.toggle('long-distance', scoreText.length > 10);
    // coreは制限時間で停止するため、締切内に到着した種類だけを最終同期する。
    if (survey) records = unlockKinds(records, survey.discoveredNormalKinds, survey.discoveredShinyKinds);
    records = addRecord(records, mode, score);
    persistRecords();
    root.dataset.recordedActions = String(log.length);
    const rank = records[mode].indexOf(score);
    element('rank-status').textContent = rank === 0 && records[mode].length > 1 ? '自己ベスト更新'
      : rank >= 0 ? `この端末の記録 ${rank + 1}位` : '';
  }

  function frame(now: number): void {
    frameId = 0;
    // 新しいシードの取得中は、前のカウントダウンや航行を進めない。
    if (busy) { draw(now); return; }
    const delta = lastFrame ? Math.min(60, now - lastFrame) : 16;
    lastFrame = now;
    if (screen === 'countdown') {
      const elapsed = now - countdownAt;
      countdown.textContent = elapsed < 1000 ? 'READY' : 'START!';
      if (elapsed >= 1500) {
        playAt = now;
        changeScreen('playing');
        sound.start();
      }
    }
    if (screen === 'playing') {
      advanceGame(game, Math.max(0, Math.floor(now - playAt)));
      celebratePersonalBest();
      if (game.captureAt !== lastCapture) {
        lastCapture = game.captureAt;
        renderer.capture(game);
        const survey = game.exploration;
        if (survey?.lastDiscovery?.destroyed) {
          sound.destroyed();
          element('feedback-label').textContent = '撃墜！';
          element('feedback-bonus').textContent = survey.lastDiscovery.node.shiny
            ? '色違いのデススターを観測・前の天体へ帰還' : '前の天体へ帰還';
          feedback.className = 'feedback destroyed';
          feedback.hidden = false;
          feedbackUntil = now + 1500;
        } else if (survey?.lastDiscovery?.secret) sound.reveal(survey.lastDiscovery.node.shiny);
        else sound.capture();
        if (survey?.lastDiscovery?.isNew && !survey.lastDiscovery.destroyed) {
          const discovery = survey.lastDiscovery;
          const celestial = CELESTIAL_BY_KIND[discovery.node.kind];
          element('feedback-label').textContent = `${celestial.name}${discovery.node.shiny ? '（色違い）' : ''}を発見`;
          element('feedback-bonus').textContent = `${RARITY_LABEL[celestial.rarity]}　+${discovery.points.toLocaleString('ja-JP')} pt`;
          feedback.className = `feedback discovery${discovery.node.shiny ? ' shiny-discovery' : ''}`;
          feedback.hidden = false;
          feedbackUntil = now + 1300;
        }
        if (survey) {
          const known = records.catalog.length + records.shinyCatalog.length;
          records = unlockKinds(records, survey.discoveredNormalKinds, survey.discoveredShinyKinds);
          if (records.catalog.length + records.shinyCatalog.length !== known) persistRecords();
        }
      }
      const cueLevel = orbitCue.take(game, !document.hidden && game.mode === 'deep');
      if (cueLevel !== null) sound.orbitCue(cueLevel);
      updateHud();
      const second = Math.ceil((durationForMode(game.mode) - game.elapsedMs) / 1000);
      if (second !== lastSecond && second <= 5 && second > 0) sound.tick();
      lastSecond = second;
      if (now >= feedbackUntil) feedback.hidden = true;
      if (game.phase === 'ended') finish();
    }
    if (screen === 'finishing' && now - finishAt >= 1600) changeScreen('result');
    draw(now, delta);
    if (screen === 'playing' || screen === 'countdown' || screen === 'finishing') schedule();
  }

  function schedule(): void {
    if (!frameId) frameId = requestAnimationFrame(frame);
  }

  async function begin(restart = false): Promise<void> {
    const canRestart = restart && (screen === 'playing' || screen === 'countdown');
    if (busy || (!canRestart && screen !== 'title' && screen !== 'result')) return;
    busy = true;
    closeCollection();
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
    const mode = selectedMode;
    const request = ++startRequest;
    element('notice').hidden = true;
    startButton.disabled = true;
    retryButton.disabled = true;
    playRestart.disabled = true;
    void sound.unlock();
    try {
      game = createGame(newSeed(), mode);
      log.length = 0;
      lastCapture = game.captureAt;
      lastSecond = durationForMode(mode) / 1000 + 1;
      orbitCue.reset();
      resetPresentation();
      changeScreen('countdown');
      countdown.textContent = 'READY';
      countdownAt = performance.now();
      lastFrame = countdownAt;
      updateHud();
      schedule();
    } catch {
      if (request !== startRequest) return;
      showTitle();
      element('notice').textContent = '開始できませんでした。もう一度プレイを押してください。';
      element('notice').hidden = false;
    } finally {
      if (request === startRequest) {
        busy = false;
        startButton.disabled = false;
        retryButton.disabled = false;
        playRestart.disabled = false;
      }
    }
  }

  function release(): void {
    if (busy || screen !== 'playing' || document.hidden) return;
    const now = performance.now();
    const time = Math.max(0, Math.floor(now - playAt));
    if (time >= durationForMode(game.mode)) { advanceGame(game, time); finish(); draw(); return; }
    if (time - displayedTimeMs > RULES.maxInputViewAgeMs) {
      // 長く止まった画面への入力では射出せず、現在の状態を先に見せる。
      if (frameId) cancelAnimationFrame(frameId);
      frame(now);
      return;
    }
    // 未描画の回転を入力時に進めず、最後に見えていた姿勢を採用する。
    // 実入力の時刻も残し、飛行時間と各モードの締め切りは実時間で数える。
    if (!recordAction(game, time, displayedTimeMs)) return;
    const entry: ActionLogEntry = { t: time, viewT: displayedTimeMs, k: 'launch' };
    log.push(entry);
    presentLaunch(now);
  }

  /** 射出の演出 */
  function presentLaunch(now: number): void {
    if (game.mode === 'deep') {
      if (game.lastLaunchGrade === 'perfect') perfectChain += 1;
      else if (game.lastLaunchGrade !== 'good') perfectChain = 0;
    }
    renderer.launch(game, game.lastLaunchGrade, perfectChain);
    sound.launch(game.lastLaunchGrade);
    if (game.lastLaunchGrade === 'perfect' && perfectChain >= 3) sound.perfectChain(perfectChain);
    if (game.exploration?.flightViaWormhole) sound.wormhole();
    feedback.className = 'feedback';
    feedback.hidden = true;
    element('feedback-bonus').textContent = '';
    if (game.lastLaunchGrade === 'perfect') {
      element('feedback-label').textContent = 'パーフェクト';
      element('feedback-bonus').textContent = `${perfectChain >= 3 ? `連続 ${perfectChain}回　` : ''}エネルギー ×${Number(game.lastLaunchEnergyMultiplier.toFixed(2))}`;
      feedback.classList.add('perfect');
      feedback.hidden = false;
      feedbackUntil = performance.now() + 1100;
    } else if (game.lastLaunchGrade === 'good') {
      element('feedback-label').textContent = 'グッド';
      element('feedback-bonus').textContent = `${perfectChain >= 3 ? `連続 ${perfectChain}回　` : ''}エネルギー ×${Number(game.lastLaunchEnergyMultiplier.toFixed(2))}`;
      feedback.classList.add('good');
      feedback.hidden = false;
      feedbackUntil = performance.now() + 850;
    } else if (game.lastLaunchGrade === 'failed') {
      element('feedback-label').textContent = '失敗';
      feedback.classList.add('failed');
      feedback.hidden = false;
      feedbackUntil = performance.now() + 1000;
    }
    updateHud();
    draw(now);
  }

  function syncSound(save = true): void {
    sound.setVolume(settings.volume, settings.muted);
    volume.value = String(Math.round(settings.volume * 100));
    mute.textContent = settings.muted ? '音あり' : '消音';
    mute.setAttribute('aria-label', settings.muted ? 'ミュートを解除' : 'ミュート');
    mute.setAttribute('aria-pressed', String(settings.muted));
    if (save) persistRecords();
  }

  function press(button: HTMLElement, action: () => void): void {
    button.addEventListener('pointerdown', (event) => {
      if (!event.isPrimary || event.button !== 0) return;
      event.preventDefault();
      action();
    });
    button.addEventListener('keydown', (event) => {
      if ((event.code !== 'Enter' && event.code !== 'Space') || event.repeat) return;
      event.preventDefault();
      event.stopPropagation();
      action();
    });
  }

  press(startButton, () => { void begin(); });
  press(retryButton, () => { void begin(); });
  press(playRestart, () => { void begin(true); });
  function stopRun(): void {
    startRequest += 1;
    closeCollection();
    if (frameId) cancelAnimationFrame(frameId);
    frameId = 0;
    busy = false;
    startButton.disabled = false;
    retryButton.disabled = false;
    playRestart.disabled = false;
    log.length = 0;
  }
  function showTitle(): void {
    stopRun();
    game = createGame(714, selectedMode);
    resetPresentation();
    changeScreen('title');
    updateTitle();
    draw();
  }
  press(element('back'), showTitle);
  press(element('play-back'), showTitle);
  for (const mode of ['deep', 'survey'] as const) {
    press(element(`mode-${mode}`), () => {
      if (busy || screen !== 'title') return;
      selectedMode = mode;
      game = createGame(714, mode);
      resetPresentation();
      updateTitle(); draw();
    });
    press(element(`rank-${mode}`), () => { rankingMode = mode; renderRanking(); });
  }
  for (const screenName of ['title', 'result']) {
    const rank = element(`${screenName}-ranking`);
    const catalog = element(`${screenName}-catalog`);
    press(rank, () => openCollection('ranking', rank));
    press(catalog, () => openCollection('catalog', catalog));
  }
  press(element('collection-close'), closeCollection);
  for (const shiny of [false, true]) {
    press(element(shiny ? 'catalog-shiny' : 'catalog-normal'), () => {
      catalogShiny = shiny;
      renderCatalog();
      overlay.querySelector<HTMLElement>('.collection-body')!.scrollTop = 0;
    });
  }
  press(mute, () => {
    void sound.unlock();
    settings.muted = !settings.muted;
    syncSound();
  });
  volume.addEventListener('input', () => {
    void sound.unlock();
    settings.volume = Number(volume.value) / 100;
    syncSound();
  });
  // マウス・タッチで音量を変えたら、スライダーからフォーカスを外してゲームの操作に戻す
  volume.addEventListener('pointerup', () => volume.blur());
  root.addEventListener('pointerdown', (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    if (!overlay.hidden) return;
    if (event.target instanceof Element && event.target.closest('button,input,label')) return;
    event.preventDefault();
    void sound.unlock();
    release();
  });
  // 一覧やボタンにフォーカスがあっても、Escで確実に元の画面へ戻す。
  window.addEventListener('keydown', (event) => {
    if (overlay.hidden || (event.key !== 'Escape' && event.code !== 'Escape')) return;
    event.preventDefault();
    event.stopPropagation();
    closeCollection();
  }, true);
  window.addEventListener('keydown', (event) => {
    if (!overlay.hidden) {
      if (event.code === 'Tab') {
        const controls = [...overlay.querySelectorAll<HTMLElement>('button,[tabindex="0"]')].filter(control => control.offsetParent !== null);
        const index = controls.indexOf(document.activeElement as HTMLElement);
        const next = index < 0 ? event.shiftKey ? controls.length - 1 : 0
          : (index + (event.shiftKey ? controls.length - 1 : 1)) % controls.length;
        event.preventDefault(); controls[next]?.focus();
      }
      return;
    }
    // 音量スライダーはスペースキーを使わないので、フォーカスがあってもゲームの操作として受け取る
    if (event.code !== 'Space' || event.repeat
      || (event.target instanceof HTMLInputElement && event.target.type !== 'range')) return;
    event.preventDefault();
    void sound.unlock();
    if (screen === 'title' || screen === 'result') void begin();
    else release();
  });
  window.addEventListener('resize', () => { renderer.resize(); draw(); });
  document.addEventListener('visibilitychange', () => {
    root.dataset.pageHidden = String(document.hidden);
    if (!document.hidden && (screen === 'playing' || screen === 'countdown' || screen === 'finishing')) schedule();
  });
  window.addEventListener('pagehide', stopRun);
  renderer.resize();
  resetPresentation();
  changeScreen('title');
  updateTitle();
  draw();
  syncSound(false);
}
