// ワームホールの経路選択・到着・帰還とサーバー再生を、合法な射出ログで確かめる。
import { describe, expect, it } from 'vitest';
import { CELESTIAL_BY_KIND } from '../src/config/celestials';
import { flightDurationForMode } from '../src/config/modes';
import { RULES } from '../src/config/rules';
import {
  arriveExploration, chooseExplorationRoute, createExploration, getExplorationNode, getExplorationRoutes,
  launchExploration,
} from '../src/core/exploration';
import { advanceGame, createGame, recordAction, replay, type ActionLogEntry, type GameState } from '../src/core/game';
import { verify } from '../src/verify';

const ORDINARY_SEED = 57;
const SHINY_SEED = 66;
const DEATH_SEED = 5194;

function aimAndLaunch(state: GameState, id: string, log: ActionLogEntry[]): void {
  const limit = state.elapsedMs + 2_000;
  while (chooseExplorationRoute(state.exploration!, state.direction)?.node.id !== id
    && state.elapsedMs < limit) advanceGame(state, state.elapsedMs + RULES.stepMs);
  expect(chooseExplorationRoute(state.exploration!, state.direction)?.node.id).toBe(id);
  const t = state.elapsedMs;
  expect(recordAction(state, t, t)).toBe(true);
  log.push({ t, viewT: t, k: 'launch' });
}

function finishFlight(state: GameState): void {
  const ticks = Math.ceil(state.flightDurationMs / RULES.stepMs);
  advanceGame(state, state.lastLaunchAt + ticks * RULES.stepMs);
}

function wormhole(state: GameState) {
  const route = getExplorationRoutes(state.exploration!).find((candidate) => candidate.role === 'wormhole');
  if (!route) throw new Error('ワームホールがある検証シードです');
  return route;
}

describe('ワームホール航路', () => {
  it('通常の上下航路を残し、原点から10光年先の未確認天体へ固定した航路を追加する', () => {
    const state = createGame(ORDINARY_SEED, 'survey');
    const before = structuredClone(state.exploration!);
    const routes = getExplorationRoutes(state.exploration!);
    expect(routes.slice(0, 2).map((route) => [route.role, route.node.id]))
      .toEqual([['upper', '1,-1'], ['lower', '1,1']]);
    const route = wormhole(state);
    expect(route).toMatchObject({ role: 'wormhole', secret: true, visited: false });
    expect(Math.hypot(route.node.x, route.node.y)).toBeCloseTo(10_000, 8);
    const { x: canonicalX, ...canonical } = getExplorationNode(ORDINARY_SEED, route.node.gridX, route.node.gridY);
    expect(route.node).toMatchObject(canonical);
    expect(route.node.x).not.toBe(canonicalX);
    expect(chooseExplorationRoute(state.exploration!, route.direction)).toEqual(route);
    expect(chooseExplorationRoute(state.exploration!, { x: NaN, y: 1 })).toBeNull();
    expect(chooseExplorationRoute(state.exploration!, { x: 0, y: 0 })).toBeNull();
    expect(getExplorationRoutes(state.exploration!)).toEqual(routes);
    expect(state.exploration).toEqual(before);
  });

  it('広いseedで低確率に現れ、出口の秘密・色違いの抽選を変更しない', () => {
    let seed = 123456789;
    let count = 0;
    let shinyCount = 0;
    const depths = new Set<number>();
    for (let index = 0; index < 10_000; index += 1) {
      seed = seed * 48_271 % 2_147_483_647;
      const state = createExploration(seed);
      const route = getExplorationRoutes(state).find((candidate) => candidate.role === 'wormhole');
      if (!route) continue;
      count += 1;
      const { gridX, gridY } = route.node;
      depths.add(gridX);
      expect(gridX === 10 || gridX === 11).toBe(true);
      expect(Math.abs(gridY)).toBeLessThanOrEqual(1);
      const canonical = getExplorationNode(seed, gridX, gridY);
      expect(route.node).toEqual({ ...canonical, x: route.node.x });
      expect(Math.hypot(route.node.x, route.node.y)).toBeCloseTo(10_000, 8);
      expect(route.secret).toBe(true);
      if (route.node.shiny) shinyCount += 1;
    }
    expect(count / 10_000).toBeGreaterThan(0.12);
    expect(count / 10_000).toBeLessThan(0.20);
    expect(shinyCount / count).toBeGreaterThan(0.09);
    expect(shinyCount / count).toBeLessThan(0.16);
    expect(depths).toEqual(new Set([10, 11]));
  });

  it.each([[10, 30, 40], [3, 15_000, -20_000]])('seed%iの(%i,%i)では原点からの実距離×2＋10光年を移動する', (seed, x, y) => {
    const state = createExploration(seed);
    state.current = getExplorationNode(seed, x, y);
    const before = structuredClone(state);
    const route = getExplorationRoutes(state).find((candidate) => candidate.role === 'wormhole')!;
    expect(route).toBeDefined();
    const distanceLy = Math.hypot(state.current.x, state.current.y) / 1_000;
    const travelLy = Math.hypot(route.node.x - state.current.x, route.node.y - state.current.y) / 1_000;
    expect(travelLy).toBeCloseTo(distanceLy * 2 + 10, 9);
    expect(route.node.x).toBeGreaterThan(state.current.x);
    expect(state).toEqual(before);
  });

  it('通常航路を挟む3回のワープがそれぞれ伸び、150光年以上先でも実ログと再生が一致する', () => {
    const seed = 588;
    const state = createGame(seed, 'survey');
    const log: ActionLogEntry[] = [];
    const path = ['11,1', '12,0', '48,0', '49,-1', '158,-1'];
    const distances: number[] = [];
    for (const id of path) {
      const current = state.exploration!.current;
      const route = getExplorationRoutes(state.exploration!).find((candidate) => candidate.node.id === id)!;
      expect(route).toBeDefined();
      if (route.role === 'wormhole') {
        const expected = Math.hypot(current.x, current.y) * 2 + 10_000;
        const actual = Math.hypot(route.node.x - current.x, route.node.y - current.y);
        expect(actual).toBeCloseTo(expected, 7);
        distances.push(actual);
      }
      aimAndLaunch(state, id, log);
      finishFlight(state);
      expect(state.exploration!.current).toEqual(route.node);
    }
    expect(distances).toHaveLength(3);
    expect(distances[1]).toBeGreaterThan(distances[0] * 3);
    expect(distances[2]).toBeGreaterThan(distances[1] * 3);
    expect(Math.hypot(state.exploration!.current.x, state.exploration!.current.y) / 1_000)
      .toBeGreaterThan(150);
    expect(state.exploration!.visitedIds).toEqual(['0,0', ...path]);
    expect(Object.keys(state.exploration!.wormholePositions)).toEqual(['11,1', '48,0', '158,-1']);
    expect(verify('survey-v2', seed, log)).toMatchObject({ ok: true, score: state.exploration!.points,
      stats: { swingby: 5, discovery: 5 } });
    expect(replay(seed, log, 'survey').exploration).toEqual(state.exploration);
  });

  it('出口の実位置を保持しつつ、到着時の正体はseedと座標で再計算する', () => {
    const state = createExploration(SHINY_SEED);
    const route = getExplorationRoutes(state).find((candidate) => candidate.role === 'wormhole')!;
    launchExploration(state, route.direction);
    state.destination = { ...state.destination!, x: -10, y: -10, kind: 'black-hole', secret: false, shiny: false };
    const discovery = arriveExploration(state);
    expect(discovery.node).toEqual(route.node);
    expect(state.current).toEqual(route.node);
    expect(discovery.points).toBe(CELESTIAL_BY_KIND[route.node.kind].points);
    expect(state.discoveredShinyKinds).toEqual([route.node.kind]);
    expect(state.discoveredNormalKinds).toEqual([]);
  });

  it.each([[1_000_000_000, 0], [999_999_999, 0], [10, 1_000_000_000], [10, -1_000_000_000]])(
    '座標上限付近(%i,%i)では範囲外の航路を生成せず、例外や非有限の方向を作らない', (x, y) => {
      const state = createExploration(ORDINARY_SEED);
      state.current = getExplorationNode(state.seed, x, y);
      const routes = getExplorationRoutes(state);
      expect(routes.some((route) => route.role === 'wormhole')).toBe(false);
      for (const route of routes) {
        expect(route.node.gridX).toBeLessThanOrEqual(RULES.surveyMaxGridCoordinate);
        expect(Math.abs(route.node.gridY)).toBeLessThanOrEqual(RULES.surveyMaxGridCoordinate);
        expect(Number.isFinite(route.direction.x)).toBe(true);
        expect(Number.isFinite(route.direction.y)).toBe(true);
      }
      if (x === RULES.surveyMaxGridCoordinate) expect(routes).toEqual([]);
      if (x === RULES.surveyMaxGridCoordinate - 1) expect(routes).toHaveLength(2);
      if (y === RULES.surveyMaxGridCoordinate) expect(routes.map((route) => route.role)).toEqual(['upper']);
      if (y === -RULES.surveyMaxGridCoordinate) expect(routes.map((route) => route.role)).toEqual(['lower']);
    },
  );

  it.each([ORDINARY_SEED, SHINY_SEED])('seed%iの航行は1回・通常の飛行時間で出口だけを発見し、verifyと一致する', (seed) => {
    const state = createGame(seed, 'survey');
    const route = wormhole(state);
    const log: ActionLogEntry[] = [];
    const oldPositions = state.exploration!.wormholePositions;
    aimAndLaunch(state, route.node.id, log);
    expect(oldPositions).toEqual({});
    expect(state.exploration!.wormholePositions).toEqual({ [route.node.id]: { x: route.node.x, y: route.node.y } });
    expect(state.swingbys).toBe(1);
    expect(state.flightDurationMs).toBe(flightDurationForMode('survey', 1));
    expect(state.exploration).toMatchObject({ destination: route.node, flightViaWormhole: true,
      discoveries: 0, points: 0, visitedIds: ['0,0'] });
    advanceGame(state, state.lastLaunchAt + 4_990);
    expect(state.exploration!.discoveredKinds).toEqual([]);
    finishFlight(state);
    expect(state.exploration!.current).toEqual(route.node);
    expect(state.exploration!.previous?.id).toBe('0,0');
    expect(state.exploration!.visitedIds).toEqual(['0,0', route.node.id]);
    const points = CELESTIAL_BY_KIND[route.node.kind].points;
    expect(state.exploration!.lastDiscovery).toMatchObject({ viaWormhole: true, secret: true, pointsAwarded: points });
    expect(verify('survey-v2', seed, log)).toMatchObject({ ok: true, score: points,
      catches: { [route.node.kind + (route.node.shiny ? '-shiny' : '')]: 1 },
      stats: { swingby: 1, discovery: 1, secret: 1 },
    });
    expect(replay(seed, log, 'survey').exploration!.visitedIds).toEqual(state.exploration!.visitedIds);
  });

  it('来た方向で元の星へ戻り、入口は再抽選せず、再訪は通常の帰路で加点しない', () => {
    const state = createGame(ORDINARY_SEED, 'survey');
    const log: ActionLogEntry[] = [];
    const destination = wormhole(state).node;
    aimAndLaunch(state, destination.id, log);
    finishFlight(state);
    expect(getExplorationRoutes(state.exploration!).find((route) => route.node.id === '0,0'))
      .toMatchObject({ role: 'return', visited: true, secret: false });
    aimAndLaunch(state, '0,0', log);
    expect(state.exploration!.flightViaWormhole).toBe(false);
    finishFlight(state);
    expect(state.exploration!.current).toMatchObject({ id: '0,0', x: 0, y: 0 });
    expect(getExplorationRoutes(state.exploration!).some((route) => route.role === 'wormhole')).toBe(false);
    expect(getExplorationRoutes(state.exploration!).find((route) => route.node.id === destination.id))
      .toMatchObject({ role: 'return', visited: true, secret: false });
    aimAndLaunch(state, destination.id, log);
    finishFlight(state);
    expect(state.exploration!.lastDiscovery).toMatchObject({ isNew: false, points: 0, viaWormhole: false });
    expect(state.exploration!.current).toEqual(destination);
    expect(Math.hypot(state.exploration!.current.x, state.exploration!.current.y)).toBeCloseTo(10_000, 8);
    expect(verify('survey-v2', ORDINARY_SEED, log)).toMatchObject({ ok: true, score: 100,
      stats: { swingby: 3, discovery: 1, secret: 1 }, catches: { star: 1 } });
  });

  it('別の枝の通常航路から同じ出口へ再訪しても記録位置を使い、重複加点しない', () => {
    const state = createExploration(ORDINARY_SEED);
    const wormholeRoute = getExplorationRoutes(state).find((route) => route.role === 'wormhole')!;
    launchExploration(state, wormholeRoute.direction);
    arriveExploration(state);
    const destination = state.current;
    const points = state.points;
    const discoveries = state.discoveries;
    // 別の枝の隣接区画から来た状態にし、previousの直接参照を使わせない。
    state.current = getExplorationNode(state.seed, destination.gridX - 1, destination.gridY - 1);
    state.previous = null;
    const route = getExplorationRoutes(state).find((candidate) => candidate.role === 'lower')!;
    expect(route).toMatchObject({ visited: true, secret: false });
    expect(route.node).toEqual(destination);
    expect(route.node.x).not.toBe(getExplorationNode(state.seed, destination.gridX, destination.gridY).x);
    launchExploration(state, route.direction);
    expect(state.destination).toEqual(destination);
    expect(state.flightViaWormhole).toBe(false);
    const discovery = arriveExploration(state);
    expect(state.current).toEqual(destination);
    expect(discovery).toMatchObject({ isNew: false, pointsAwarded: 0, viaWormhole: false });
    expect(state.points).toBe(points);
    expect(state.discoveries).toBe(discoveries);
  });

  it('出口がデススターでも到着前は隠し、0点で出発元へ戻る', () => {
    const state = createGame(DEATH_SEED, 'survey');
    const log: ActionLogEntry[] = [];
    const route = wormhole(state);
    expect(route).toMatchObject({ secret: true, node: { kind: 'death-star' } });
    aimAndLaunch(state, route.node.id, log);
    expect(state.exploration!.destroyedCount).toBe(0);
    finishFlight(state);
    expect(state.exploration).toMatchObject({ points: 0, current: { id: '0,0' }, destroyedCount: 1,
      lastDiscovery: { destroyed: true, secret: true, viaWormhole: true } });
    expect(getExplorationRoutes(state.exploration!).some((candidate) => candidate.role === 'wormhole')).toBe(false);
    expect(verify('survey-v2', DEATH_SEED, log)).toMatchObject({ ok: true, score: 0,
      catches: { 'death-star': 1 }, stats: { discovery: 1, destroyed: 1, secret: 1 } });
  });

  it.each([[-10, true], [0, true], [10, false]])('締切から%iミリ秒の到着を判定し、終了後に収集を増やさない', (offset, collected) => {
    const seed = 118;
    const state = createGame(seed, 'survey');
    const log: ActionLogEntry[] = [];
    const route = wormhole(state);
    const t = 115_000 + offset;
    advanceGame(state, t);
    expect(chooseExplorationRoute(state.exploration!, state.direction)?.role).toBe('wormhole');
    expect(recordAction(state, t, t)).toBe(true);
    log.push({ t, viewT: t, k: 'launch' });
    advanceGame(state, 120_000);
    const before = structuredClone(state.exploration!);
    advanceGame(state, 140_000);
    expect(state.exploration).toEqual(before);
    const result = verify('survey-v2', seed, log);
    expect(result.ok).toBe(true);
    if (!result.ok) throw new Error(result.reason);
    expect(result.score).toBe(collected ? CELESTIAL_BY_KIND[route.node.kind].points : 0);
    expect(result.catches).toEqual(collected
      ? { [route.node.kind + (route.node.shiny ? '-shiny' : '')]: 1 } : {});
    expect(state.exploration!.visitedIds.includes(route.node.id)).toBe(collected);
  });

  it('通常射出へ切り替えると航行フラグを消し、不正なクライアント申告では収集できない', () => {
    const state = createGame(ORDINARY_SEED, 'survey');
    const log: ActionLogEntry[] = [];
    aimAndLaunch(state, wormhole(state).node.id, log);
    finishFlight(state);
    const ordinary = getExplorationRoutes(state.exploration!).find((route) => route.role === 'upper')!;
    aimAndLaunch(state, ordinary.node.id, log);
    expect(state.exploration!.flightViaWormhole).toBe(false);
    finishFlight(state);
    expect(state.exploration!.lastDiscovery!.viaWormhole).toBe(false);
    expect(verify('survey-v2', ORDINARY_SEED, [{ ...log[0], wormhole: true }])).toMatchObject({ ok: false });
    expect(verify('survey-v2', ORDINARY_SEED, [{ ...log[0], destination: '100,0' }])).toMatchObject({ ok: false });
  });
});

describe('遠方のワームホールの色違い（隠しパラメータ）', () => {
  function standAt(seed: number, gridX: number) {
    const state = createExploration(seed);
    const node = getExplorationNode(seed, gridX, 0);
    state.current = node;
    state.visitedIds = [node.id];
    return state;
  }

  it('100光年より先で入ったワームホールの出口は、1航海に1回だけ必ず色違いになる', () => {
    const state = standAt(4242, 104);
    const route = getExplorationRoutes(state).find((candidate) => candidate.role === 'wormhole')!;
    expect(route.node.id).toBe('324,1');
    expect(getExplorationNode(4242, 324, 1).shiny).toBe(false);
    // 到着まで正体は隠したまま
    expect(route.secret).toBe(true);
    launchExploration(state, route.direction);
    expect(state.farWormholeShinyUsed).toBe(true);
    const discovery = arriveExploration(state);
    expect(discovery.node).toMatchObject({ id: '324,1', shiny: true });
    expect(state.discoveredShinyKinds).toEqual([discovery.node.kind]);
    // 同じ天体は再訪しても色違いのまま
    const back = getExplorationRoutes(state).find((candidate) => candidate.node.id === '104,0')!;
    launchExploration(state, back.direction);
    arriveExploration(state);
    const again = getExplorationRoutes(state).find((candidate) => candidate.node.id === '324,1')!;
    expect(again.node.shiny).toBe(true);
    // 2回目のワームホールでは確定しない（自然に決まった色のまま）
    const second = standAt(4242, 126);
    second.farWormholeShinyUsed = true;
    const next = getExplorationRoutes(second).find((candidate) => candidate.role === 'wormhole')!;
    expect(next.node.id).toBe('389,0');
    expect(next.node.shiny).toBe(getExplorationNode(4242, 389, 0).shiny);
  });

  it('100光年より手前のワームホールでは色違いを確定しない', () => {
    const state = standAt(4242, 29);
    const route = getExplorationRoutes(state).find((candidate) => candidate.role === 'wormhole')!;
    expect(route.node.id).toBe('98,0');
    launchExploration(state, route.direction);
    expect(state.farWormholeShinyUsed).toBe(false);
    expect(arriveExploration(state).node.shiny).toBe(getExplorationNode(4242, 98, 0).shiny);
  });
});
