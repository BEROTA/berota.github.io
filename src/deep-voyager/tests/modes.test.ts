// 二つの制限時間・得点方式と、探索の到着・再訪・入力再現を確認する。
import { describe, expect, it } from 'vitest';
import { CELESTIAL_BY_KIND } from '../src/config/celestials';
import {
  GAME_MODES, durationForMode, flightDurationForMode, maxLaunchesForMode, modeForVariant, variantForMode,
} from '../src/config/modes';
import { RULES } from '../src/config/rules';
import {
  advanceGame, createGame, launch, recordAction, replay, type ActionLogEntry, type GameState,
} from '../src/core/game';
import {
  chooseExplorationDestination, getExplorationRoutes, type ExplorationRoute,
} from '../src/core/exploration';
import { entryTimeMs, verify } from '../src/verify';

function aimRoute(state: GameState, route: ExplorationRoute): void {
  state.direction = { ...route.direction };
  state.radial = { x: route.direction.y, y: -route.direction.x };
  state.position = {
    x: state.star.x + state.radial.x * RULES.orbitRadius,
    y: state.star.y + state.radial.y * RULES.orbitRadius,
  };
}

function finishFlight(state: GameState): void {
  const ticks = Math.ceil(state.flightDurationMs / RULES.stepMs);
  advanceGame(state, state.lastLaunchAt + ticks * RULES.stepMs);
}

function launchTowardNode(state: GameState, nodeId: string, log: ActionLogEntry[]): void {
  const before = state.elapsedMs;
  while (chooseExplorationDestination(state.exploration!, state.direction).id !== nodeId
    && state.elapsedMs - before < 2_000) {
    advanceGame(state, state.elapsedMs + RULES.stepMs);
  }
  expect(chooseExplorationDestination(state.exploration!, state.direction).id).toBe(nodeId);
  const t = state.elapsedMs;
  expect(recordAction(state, t, t)).toBe(true);
  log.push({ t, viewT: t, k: 'launch' });
}

describe('二つのモード', () => {
  it('名前・種類ID・制限時間を別々に定義する', () => {
    expect(GAME_MODES.map((mode) => mode.name)).toEqual(['深宇宙探検', '新天体探索']);
    expect(durationForMode('deep')).toBe(60_000);
    expect(durationForMode('survey')).toBe(120_000);
    expect(maxLaunchesForMode('deep')).toBe(30);
    expect(maxLaunchesForMode('survey')).toBe(60);
    expect(variantForMode('deep')).toBe('deep-v2');
    expect(variantForMode('survey')).toBe('survey-v2');
    expect(modeForVariant('deep-v2')).toBe('deep');
    expect(modeForVariant('survey-v2')).toBe('survey');
    expect(modeForVariant('survey-v1')).toBeNull();
    expect(modeForVariant('prototype-v4')).toBeNull();
    expect(modeForVariant('unknown')).toBeNull();
    expect(createGame(42).mode).toBe('deep');
    expect(createGame(42).exploration).toBeNull();
  });

  it('深宇宙の星番号は射出では変わらず、捕獲したときだけ変わる', () => {
    const state = createGame(42);
    expect(state.starIndex).toBe(0);
    launch(state);
    expect(state.starIndex).toBe(0);
    advanceGame(state, RULES.flightMs - RULES.stepMs);
    expect(state.starIndex).toBe(0);
    advanceGame(state, RULES.flightMs);
    expect(state.starIndex).toBe(1);
    launch(state);
    expect(state.starIndex).toBe(1);
  });

  it('新天体探索は120秒まで遊べ、終盤の周回速度を12rad/s以下に保つ', () => {
    const state = createGame(42, 'survey');
    state.swingbys = 59;
    state.successfulSwingbys = 59;
    state.orbitTurns = 3;
    advanceGame(state, 60_000);
    expect(state.phase).toBe('orbit');
    expect(state.orbitOmega).toBe(12);
    expect(recordAction(state, 119_990, 119_990)).toBe(true);
    advanceGame(state, 130_000);
    expect(state.phase).toBe('ended');
    expect(state.elapsedMs).toBe(120_000);
    expect(state.flightMs).toBe(10);
    expect(state.exploration?.points).toBe(0);
  });

  it('探索の周回上限は0〜30回で9から12rad/sへ緩やかに増える', () => {
    for (const [launches, expected] of [[0, 9], [5, 9.5], [15, 10.5], [30, 12], [60, 12]]) {
      const state = createGame(42, 'survey');
      state.swingbys = launches;
      state.successfulSwingbys = launches;
      state.orbitTurns = RULES.orbitChargeTurns;
      advanceGame(state, RULES.stepMs);
      expect(state.orbitOmega).toBeCloseTo(expected, 12);
    }
  });

  it('探索の飛行は1回目5秒から30回目2秒まで線形に短くなる', () => {
    expect(flightDurationForMode('survey', 1)).toBe(5_000);
    expect(flightDurationForMode('survey', 30)).toBe(2_000);
    expect(flightDurationForMode('survey', 60)).toBe(2_000);
    for (let launchNumber = 1; launchNumber < 30; launchNumber += 1) {
      expect(flightDurationForMode('survey', launchNumber) - flightDurationForMode('survey', launchNumber + 1))
        .toBeCloseTo(3_000 / 29, 10);
      expect(flightDurationForMode('deep', launchNumber)).toBe(2_000);
    }
    const state = createGame(42, 'survey');
    expect(state.flightDurationMs).toBe(5_000);
    launch(state);
    finishFlight(state);
    launch(state);
    expect(state.flightDurationMs).toBeCloseTo(5_000 - 3_000 / 29, 10);
    const arrivalMs = state.lastLaunchAt + Math.ceil(state.flightDurationMs / RULES.stepMs) * RULES.stepMs;
    advanceGame(state, arrivalMs - RULES.stepMs);
    expect(state.phase).toBe('flight');
    advanceGame(state, arrivalMs);
    expect(state.phase).toBe('orbit');
    expect(state.flightMs).toBe(state.flightDurationMs);
  });
});

describe('探索の飛行と発見', () => {
  it('前方二分岐を選び、初回5秒後の到着で初めて加点する', () => {
    for (const role of ['upper', 'lower'] as const) {
      const state = createGame(123, 'survey');
      const exploration = state.exploration!;
      const route = getExplorationRoutes(exploration).find((candidate) => candidate.role === role)!;
      aimRoute(state, route);
      const departure = { ...state.position };
      expect(launch(state)).toBe(true);
      expect(exploration.destination).toEqual(route.node);
      expect(exploration.points).toBe(0);
      expect(exploration.discoveredKinds).toEqual([]);
      expect(state.flightDurationMs).toBe(5_000);
      advanceGame(state, 2_500);
      expect(state.position.x).toBeCloseTo((departure.x + state.flightTarget!.x) / 2, 10);
      expect(state.position.y).toBeCloseTo((departure.y + state.flightTarget!.y) / 2, 10);
      expect(exploration.points).toBe(0);
      advanceGame(state, 4_990);
      expect(exploration.current.id).toBe('0,0');
      expect(exploration.discoveries).toBe(0);
      advanceGame(state, 5_000);
      expect(state.phase).toBe('orbit');
      expect(exploration.current).toEqual(route.node);
      expect(exploration.destination).toBeNull();
      expect(state.star).toEqual({ x: route.node.x, y: route.node.y });
      expect(state.position.x).toBeCloseTo(state.star.x + state.radial.x * RULES.orbitRadius, 10);
      expect(state.position.y).toBeCloseTo(state.star.y + state.radial.y * RULES.orbitRadius, 10);
      expect(exploration.points).toBe(CELESTIAL_BY_KIND[route.node.kind].points);
      expect(exploration.discoveries).toBe(1);
      expect(exploration.lastDiscovery).toMatchObject({ isNew: true, node: route.node });
      expect(exploration.discoveredKinds).toEqual([route.node.kind]);
    }
  });

  it('来た方向へ飛ぶと実際の前の星へ戻り、同じ星を再訪しても加点しない', () => {
    const state = createGame(42, 'survey');
    const exploration = state.exploration!;
    const outward = getExplorationRoutes(exploration).find((route) => route.role === 'upper')!;
    aimRoute(state, outward);
    launch(state);
    finishFlight(state);
    const points = exploration.points;
    const routeBack = getExplorationRoutes(exploration).find((route) => route.node.id === '0,0')!;
    expect(routeBack.role).toBe('return');
    expect(routeBack.visited).toBe(true);
    aimRoute(state, routeBack);
    launch(state);
    finishFlight(state);
    expect(exploration.current.id).toBe('0,0');
    expect(exploration.points).toBe(points);
    expect(exploration.lastDiscovery).toMatchObject({ isNew: false, points: 0 });
    const revisit = getExplorationRoutes(exploration).find((route) => route.node.id === outward.node.id)!;
    expect(revisit.role).toBe('return');
    aimRoute(state, revisit);
    launch(state);
    finishFlight(state);
    expect(exploration.current).toEqual(outward.node);
    expect(exploration.points).toBe(points);
    expect(exploration.discoveries).toBe(1);
  });

  it('探索では右向きに射出しても判定ボーナスを付けない', () => {
    const state = createGame(42, 'survey');
    state.radial = { x: 0, y: -1 };
    expect(launch(state)).toBe(true);
    expect(state.lastLaunchGrade).toBe('normal');
    expect(state.lastLaunchPerfect).toBe(false);
    expect(state.perfects).toBe(0);
    expect(state.goods).toBe(0);
    expect(state.energyBonus).toBe(1);
    expect(state.lastLaunchEnergyMultiplier).toBe(1);
  });

  it('120秒で飛行途中なら未到着の星を発見扱いにしない', () => {
    const state = createGame(42, 'survey');
    advanceGame(state, 119_000);
    const route = getExplorationRoutes(state.exploration!)[0];
    aimRoute(state, route);
    launch(state);
    advanceGame(state, 130_000);
    expect(state.phase).toBe('ended');
    expect(state.flightMs).toBe(1_000);
    expect(state.earthYears).toBeCloseTo(state.physics.earthYears / 5, 10);
    expect(state.shipYears).toBeCloseTo(state.physics.shipYears / 5, 10);
    expect(state.starIndex).toBe(0);
    expect(state.exploration).toMatchObject({ points: 0, discoveries: 0, discoveredKinds: [], visitedIds: ['0,0'] });
    expect(verify('survey-v2', 42, [{ t: 119_000, k: 'launch' }])).toMatchObject({
      ok: true, score: 0, durationMs: 120_000, stats: { discovery: 0, secret: 0, destroyed: 0 },
    });
  });

  it('制限時間ちょうどに到着した星は発見として加点する', () => {
    const state = createGame(42, 'survey');
    advanceGame(state, 115_000);
    const route = getExplorationRoutes(state.exploration!)[0];
    aimRoute(state, route);
    launch(state);
    advanceGame(state, 120_000);
    expect(state.phase).toBe('ended');
    expect(state.starIndex).toBe(1);
    expect(state.exploration!.points).toBe(CELESTIAL_BY_KIND[route.node.kind].points);
  });

  it.each([
    { seed: 42, shiny: false }, { seed: 48_955, shiny: true },
  ])('表示時刻付き操作を拒否したとき色違い=$shiny の到着候補を元の記録へ漏らさない', ({ seed, shiny }) => {
    const state = createGame(seed, 'survey');
    aimRoute(state, getExplorationRoutes(state.exploration!)[0]);
    launch(state);
    expect(state.exploration!.destination!.shiny).toBe(shiny);
    state.swingbys = maxLaunchesForMode('survey');
    const original = structuredClone(state);
    expect(recordAction(state, 5_100, 5_000)).toBe(false);
    expect(state).toEqual(original);
  });

  it('シークレットのデススターは到着時に公開し、元の星へ戻して再生由来の統計を残す', () => {
    let state = createGame(0, 'survey');
    let deathRoute: ExplorationRoute | undefined;
    for (let seed = 0; seed < 10_000 && !deathRoute; seed += 1) {
      state = createGame(seed, 'survey');
      deathRoute = getExplorationRoutes(state.exploration!)
        .find((route) => route.node.kind === 'death-star' && route.secret);
    }
    expect(deathRoute).toBeDefined();
    const node = deathRoute!.node;
    const origin = state.exploration!.current;
    const log: ActionLogEntry[] = [];
    launchTowardNode(state, node.id, log);
    advanceGame(state, state.lastLaunchAt + 4_990);
    expect(state.exploration!.destination).toEqual(node);
    expect(state.exploration!.discoveredKinds).toEqual([]);
    expect(getExplorationRoutes(state.exploration!).find((route) => route.node.id === node.id)?.secret).toBe(true);
    finishFlight(state);
    expect(state.phase).toBe('orbit');
    expect(state.exploration).toMatchObject({
      current: origin, previous: null, points: 0, discoveries: 1,
      destroyedCount: 1, secretDiscoveries: 1, discoveredKinds: ['death-star'],
      lastDiscovery: { node, destroyed: true, secret: true, isNew: true, points: 0 },
    });
    expect(state.star).toEqual({ x: origin.x, y: origin.y });
    expect(state.position.x).toBeCloseTo(state.star.x + state.radial.x * RULES.orbitRadius, 10);
    expect(state.position.y).toBeCloseTo(state.star.y + state.radial.y * RULES.orbitRadius, 10);
    expect(getExplorationRoutes(state.exploration!).find((route) => route.node.id === node.id)?.secret).toBe(false);
    launchTowardNode(state, node.id, log);
    finishFlight(state);
    expect(state.exploration).toMatchObject({
      current: origin, previous: null, points: 0, discoveries: 1,
      destroyedCount: 2, secretDiscoveries: 1,
      rarityCounts: { N: 0, R: 1, SR: 0, SS: 0, SSR: 0 },
      kindCounts: { 'death-star': 1 },
      lastDiscovery: { node, destroyed: true, secret: false, isNew: false, points: 0 },
    });
    advanceGame(state, 120_000);
    expect(replay(state.seed, log, 'survey')).toEqual(state);
    expect(verify('survey-v2', state.seed, log)).toMatchObject({
      ok: true, score: 0, durationMs: 120_000,
      stats: {
        swingby: 2, max_swingby: 2, perfect: 0, max_perfect: 0, good: 0, max_good: 0,
        discovery: 1, max_discovery: 1, kind: 1, max_kind: 1,
        secret: 1, max_secret: 1, destroyed: 2, max_destroyed: 2,
        rarity_sr: 0, rarity_ss: 0, rarity_ssr: 0, kero: 0,
      },
    });
  });
});

describe('モード別の記録検証', () => {
  it('失敗導入前の深宇宙の種類IDを受け付けない', () => {
    expect(modeForVariant('deep-v1')).toBeNull();
    expect(entryTimeMs('deep-v1', { t: 125, viewT: 50, k: 'launch' })).toBeNull();
    expect(verify('deep-v1', 42, [{ t: 125, viewT: 50, k: 'launch' }]).ok).toBe(false);
    expect(verify('deep-v2', 42, [{ t: 125, viewT: 50, k: 'launch' }]).ok).toBe(true);
  });

  it('探索の分岐・発見・得点を表示時刻付き入力から再現する', () => {
    const state = createGame(123, 'survey');
    const log: ActionLogEntry[] = [];
    for (const t of [125, 5_470, 10_620, 70_000, 119_500]) {
      const viewT = Math.floor((t - 70) / RULES.stepMs) * RULES.stepMs;
      advanceGame(state, viewT);
      expect(recordAction(state, t, viewT)).toBe(true);
      log.push({ t, viewT, k: 'launch' });
    }
    advanceGame(state, 120_000);
    expect(replay(123, log, 'survey')).toEqual(state);
    const result = verify('survey-v2', 123, log);
    expect(result).toMatchObject({
      ok: true, score: state.exploration!.points, durationMs: 120_000,
      stats: {
        discovery: state.exploration!.discoveries, max_discovery: state.exploration!.discoveries,
        kind: state.exploration!.discoveredKinds.length, max_kind: state.exploration!.discoveredKinds.length,
        secret: state.exploration!.secretDiscoveries, destroyed: state.exploration!.destroyedCount,
        rarity_sr: state.exploration!.rarityCounts.SR, rarity_ss: state.exploration!.rarityCounts.SS,
        rarity_ssr: state.exploration!.rarityCounts.SSR, kero: state.exploration!.kindCounts['kero-star'],
        perfect: 0, good: 0,
      },
    });
    expect(verify('deep-v2', 123, log).ok).toBe(false);
  });

  it('可変飛行時間で可能な操作を再生し、上限60件を超える記録を拒否する', () => {
    const state = createGame(42, 'survey');
    const log: ActionLogEntry[] = [];
    while (state.phase !== 'ended') {
      const t = state.elapsedMs;
      expect(recordAction(state, t)).toBe(true);
      log.push({ t, k: 'launch' });
      finishFlight(state);
    }
    expect(log.length).toBeGreaterThan(30);
    expect(log.length).toBeLessThanOrEqual(60);
    expect(JSON.stringify(log).length).toBeLessThan(RULES.maxLogBytes);
    const result = verify('survey-v2', 42, log);
    expect(result).toMatchObject({ ok: true, durationMs: 120_000, stats: { swingby: log.length } });
    if (result.ok) expect(Number.isFinite(result.score)).toBe(true);
    expect(verify('survey-v2', 42, new Array(61).fill({ t: 0, k: 'launch' })).ok).toBe(false);
    expect(verify('survey-v2', 42, [{ t: 0, k: 'launch' }, { t: 2_000, k: 'launch' }]).ok).toBe(false);
    expect(verify('survey-v1', 42, log).ok).toBe(false);
  });

  it('操作時刻を各モードの制限時間で検証する', () => {
    expect(entryTimeMs('deep-v2', { t: 60_000, k: 'launch' })).toBeNull();
    expect(entryTimeMs('survey-v2', { t: 60_000, k: 'launch' })).toBe(60_000);
    expect(entryTimeMs('survey-v2', { t: 119_999, k: 'launch' })).toBe(119_999);
    expect(entryTimeMs('survey-v2', { t: 120_000, k: 'launch' })).toBeNull();
    expect(entryTimeMs('unknown', { t: 0, k: 'launch' })).toBeNull();
  });
});

// 深宇宙に失敗を導入する前の survey-v2 から採取した時計・軌道を維持する。
// 天体50種類化で変わった種類と得点だけを、同じ実入力ログの再生結果に更新した。
// 帰還・再訪する2シードと、分岐を前進する1シードの飛行と締切を固定する。
const SURVEY_BASELINE_LOG: ActionLogEntry[] = [
  { t: 125, viewT: 50, k: 'launch' },
  { t: 5_470, viewT: 5_400, k: 'launch' },
  { t: 10_620, viewT: 10_550, k: 'launch' },
  { t: 70_000, viewT: 69_930, k: 'launch' },
  { t: 119_500, viewT: 119_430, k: 'launch' },
];

const SURVEY_BASELINE_CLOCKS = [
  {
    elapsedMs: 2_600, phase: 'flight', swingbys: 1,
    shipYears: 35.072495470040366, earthYears: 35.07249722366516,
    physics: {
      beta: 0.0003162277553441513, gamma: 1.0000000500000004,
      oneMinusBeta: 0.999683772244656, kineticEnergyJ: 44937759273874.08,
      shipYears: 70.71067635088784, earthYears: 70.71067988642169, distanceLy: 0.022360679579341958,
    },
  },
  {
    elapsedMs: 10_000, phase: 'flight', swingbys: 2,
    shipYears: 116.96770704015262, earthYears: 116.967733704202,
    physics: {
      beta: 0.0009999996287501753, gamma: 1.0000005000000038,
      oneMinusBeta: 0.9990000003712496, kineticEnergyJ: 449377592738740.8,
      shipYears: 49.99998750000457, earthYears: 50.00001249999851, distanceLy: 0.04999999393750264,
    },
  },
  {
    elapsedMs: 120_000, phase: 'ended', swingbys: 5,
    shipYears: 182.992072633215, earthYears: 182.99449130530903,
    physics: {
      beta: 0.031610923858319116, gamma: 1.00050000000375,
      oneMinusBeta: 0.9683890761416809, kineticEnergyJ: 449377592738740600,
      shipYears: 17.673251768839428, earthYears: 17.682088394790124, distanceLy: 0.5589471499037786,
    },
  },
];

const SURVEY_BASELINES = [
  {
    seed: 42,
    checkpoints: [
      {
        current: { id: '0,0', kind: 'star' }, destination: { id: '1,-1', kind: 'pudding-star' },
        points: 0, discoveries: 0,
        position: { x: 451.021677073821, y: -403.7845415123021 },
        direction: { x: 0.8252963657611647, y: -0.5646998394380982 },
      },
      {
        current: { id: '1,-1', kind: 'pudding-star' }, destination: { id: '0,0', kind: 'star' },
        points: 110, discoveries: 1,
        position: { x: 159.48980262674104, y: 26.422239198753346 },
        direction: { x: -0.815732561574619, y: 0.5784292419880847 },
      },
      {
        current: { id: '1,-1', kind: 'pudding-star' }, destination: { id: '0,0', kind: 'star' },
        points: 110, discoveries: 1,
        position: { x: 845.5032809912135, y: -548.7277257991998 },
        direction: { x: -0.894418870298102, y: 0.44723023651657007 },
      },
    ],
  },
  {
    seed: 123,
    checkpoints: [
      {
        current: { id: '0,0', kind: 'star' }, destination: { id: '1,-1', kind: 'gear-star' },
        points: 0, discoveries: 0,
        position: { x: 441.8792991500543, y: -428.6249380186391 },
        direction: { x: 0.817695157515198, y: -0.5756514825623188 },
      },
      {
        current: { id: '1,-1', kind: 'gear-star' }, destination: { id: '0,0', kind: 'star' },
        points: 450, discoveries: 1,
        position: { x: 166.932262665674, y: 14.3675244527235 },
        direction: { x: -0.8017674831273602, y: 0.5976360957971147 },
      },
      {
        current: { id: '1,-1', kind: 'gear-star' }, destination: { id: '0,0', kind: 'star' },
        points: 450, discoveries: 1,
        position: { x: 837.998794749656, y: -531.1727051500129 },
        direction: { x: -0.8017290228055074, y: 0.5976876893422902 },
      },
    ],
  },
  {
    seed: 2026,
    checkpoints: [
      {
        current: { id: '0,0', kind: 'star' }, destination: { id: '1,-1', kind: 'orange-star' },
        points: 0, discoveries: 0,
        position: { x: 431.7396324516185, y: -308.0600790947346 },
        direction: { x: 0.9136290624821244, y: -0.4065488115688377 },
      },
      {
        current: { id: '1,-1', kind: 'orange-star' }, destination: { id: '2,-2', kind: 'rocky-moon' },
        points: 110, discoveries: 1,
        position: { x: 1862.7255785083335, y: -1180.0409391926 },
        direction: { x: 0.8945588152384545, y: -0.44695025011646694 },
      },
      {
        current: { id: '4,-2', kind: 'dune-planet' }, destination: { id: '3,-3', kind: 'blue-star' },
        points: 430, discoveries: 4,
        position: { x: 3911.052292342107, y: -1209.2631924153084 },
        direction: { x: -0.8183428372095582, y: -0.5747303722510326 },
      },
    ],
  },
];

describe('深宇宙の変更に影響されない探索の飛行', () => {
  it.each(SURVEY_BASELINES)('seed $seed の分岐・軌道・相対論的時計を維持し、現在の天体と得点を再現する', ({ seed, checkpoints }) => {
    const state = createGame(seed, 'survey');
    expect(state).toMatchObject({ successfulSwingbys: 0, failures: 0, lastLaunchEnergyMultiplier: 1 });
    let actionIndex = 0;
    for (const [index, clock] of SURVEY_BASELINE_CLOCKS.entries()) {
      while (actionIndex < SURVEY_BASELINE_LOG.length && SURVEY_BASELINE_LOG[actionIndex].t <= clock.elapsedMs) {
        const entry = SURVEY_BASELINE_LOG[actionIndex++];
        advanceGame(state, entry.viewT!);
        expect(recordAction(state, entry.t, entry.viewT)).toBe(true);
      }
      advanceGame(state, clock.elapsedMs);
      const { position, direction, ...exploration } = checkpoints[index];
      expect(state).toMatchObject({
        ...clock, exploration, position, direction,
        successfulSwingbys: clock.swingbys, failures: 0, lastLaunchEnergyMultiplier: 1,
      });
    }
    expect(replay(seed, SURVEY_BASELINE_LOG, 'survey')).toEqual(state);
    expect(verify('survey-v2', seed, SURVEY_BASELINE_LOG)).toMatchObject({
      ok: true, score: checkpoints[2].points, durationMs: 120_000,
      stats: { swingby: 5, max_swingby: 5, perfect: 0, good: 0 },
    });
  });
});
