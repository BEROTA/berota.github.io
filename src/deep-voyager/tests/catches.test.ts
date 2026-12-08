// 操作ログから再生した到着だけを収集記録にし、再訪や締切で増えないことを確かめる。
import { describe, expect, it } from 'vitest';
import { CELESTIALS, type CelestialKind } from '../src/config/celestials';
import { RULES } from '../src/config/rules';
import { chooseExplorationDestination, getExplorationNode } from '../src/core/exploration';
import {
  advanceGame, createGame, recordAction, replay, type ActionLogEntry, type GameState,
} from '../src/core/game';
import { verify } from '../src/verify';

// 原点の右上に各種類が現れるシード。盤面や姿勢を直接変更せずに到着する。
const FIRST_UPPER_SEEDS: Record<CelestialKind, number> = {
  'star': 3,
  'brown-dwarf': 1,
  'blue-star': 49,
  'ring-star': 17,
  'sunflower-star': 47,
  'white-dwarf': 73,
  'cat-star': 18,
  'triangle-star': 82,
  'square-star': 48,
  'red-giant': 21,
  'american-star': 106,
  'donut-star': 77,
  'death-star': 117,
  'neutron-star': 419,
  'cyber-star': 1585,
  'mutant-star': 356,
  'crystal-star': 624,
  'kero-star': 1764,
  'black-hole': 6114,
  'rainbow-star': 995,
  'red-dwarf': 31,
  'orange-star': 9,
  'ice-planet': 8,
  'ocean-planet': 26,
  'dune-planet': 11,
  'comet': 129,
  'binary-star': 76,
  'snowman-comet': 157,
  'gear-star': 123,
  'honeycomb-star': 201,
  'rabbit-moon': 155,
  'jellyfish-star': 87,
  'ribbon-star': 72,
  'marble-planet': 325,
  'lava-planet': 793,
  'thunder-planet': 521,
  'planetary-nebula': 126,
  'pixel-star': 80,
  'mobius-star': 6581,
  'music-box-star': 574,
  'octopus-star': 561,
  'triple-star': 3637,
  'steampunk-star': 827,
  'chandelier-star': 22049,
  'hourglass-star': 1603,
  'space-whale': 6044,
  'star-eater': 8279,
  'white-hole': 4494,
  'genesis-egg': 6607,
  'dyson-sphere': 5184,
  'gas-giant': 30,
  'rocky-moon': 4,
  'asteroid': 51,
  'dust-cloud': 39,
  'ringed-planet': 98,
  'forest-planet': 13,
  'candy-planet': 23,
  'pudding-star': 19,
  'cloud-planet': 15,
  'meteor': 14,
  'polka-planet': 2,
  'star-cluster': 32,
  'crescent-moon': 5,
  'bubble-planet': 35,
  'aurora-planet': 128,
  'origami-star': 263,
  'ufo-star': 115,
  'sun': 456,
  'solar-system': 19253,
  'earth': 181582,
};

interface ShinyArrivalFixture {
  seed: number;
  depth: number;
  priorNormalKinds?: readonly CelestialKind[];
  score?: number;
  secrets?: number;
  arrivedAt?: number;
}

// 70種類すべてを、最初の右上（1,-1）への1回の射出で確かめる。
const SHINY_ARRIVAL_FIXTURES: Record<CelestialKind, ShinyArrivalFixture> = {
  'star': { seed: 90, depth: 1 },
  'brown-dwarf': { seed: 707, depth: 1 },
  'blue-star': { seed: 451, depth: 1 },
  'ring-star': { seed: 567, depth: 1 },
  'sunflower-star': { seed: 776, depth: 1 },
  'white-dwarf': { seed: 100, depth: 1 },
  'cat-star': { seed: 2402, depth: 1 },
  'triangle-star': { seed: 442, depth: 1 },
  'square-star': { seed: 1657, depth: 1 },
  'red-giant': { seed: 50, depth: 1 },
  'american-star': { seed: 105, depth: 1 },
  'donut-star': { seed: 1374, depth: 1 },
  'death-star': { seed: 9256, depth: 1 },
  'neutron-star': { seed: 14728, depth: 1 },
  'cyber-star': { seed: 6189, depth: 1 },
  'mutant-star': { seed: 15146, depth: 1 },
  'crystal-star': { seed: 1383, depth: 1 },
  'kero-star': { seed: 37708, depth: 1 },
  'black-hole': { seed: 86929, depth: 1 },
  'rainbow-star': { seed: 298163, depth: 1 },
  'red-dwarf': { seed: 565, depth: 1 },
  'orange-star': { seed: 1152, depth: 1 },
  'ice-planet': { seed: 185, depth: 1 },
  'ocean-planet': { seed: 271, depth: 1 },
  'dune-planet': { seed: 2405, depth: 1 },
  'comet': { seed: 1720, depth: 1 },
  'binary-star': { seed: 799, depth: 1 },
  'snowman-comet': { seed: 265, depth: 1 },
  'gear-star': { seed: 6190, depth: 1 },
  'honeycomb-star': { seed: 4350, depth: 1 },
  'rabbit-moon': { seed: 828, depth: 1 },
  'jellyfish-star': { seed: 4196, depth: 1 },
  'ribbon-star': { seed: 3071, depth: 1 },
  'marble-planet': { seed: 1567, depth: 1 },
  'lava-planet': { seed: 2135, depth: 1 },
  'thunder-planet': { seed: 4849, depth: 1 },
  'planetary-nebula': { seed: 22113, depth: 1 },
  'pixel-star': { seed: 20666, depth: 1 },
  'mobius-star': { seed: 27649, depth: 1 },
  'music-box-star': { seed: 29205, depth: 1 },
  'octopus-star': { seed: 53874, depth: 1 },
  'triple-star': { seed: 27273, depth: 1 },
  'steampunk-star': { seed: 290032, depth: 1 },
  'chandelier-star': { seed: 141447, depth: 1 },
  'hourglass-star': { seed: 87494, depth: 1 },
  'space-whale': { seed: 403385, depth: 1 },
  'star-eater': { seed: 380461, depth: 1 },
  'white-hole': { seed: 1358703, depth: 1 },
  'genesis-egg': { seed: 329371, depth: 1 },
  'dyson-sphere': { seed: 838592, depth: 1 },
  'gas-giant': { seed: 445, depth: 1 },
  'rocky-moon': { seed: 412, depth: 1 },
  'asteroid': { seed: 198, depth: 1 },
  'dust-cloud': { seed: 1037, depth: 1 },
  'ringed-planet': { seed: 1527, depth: 1 },
  'forest-planet': { seed: 153, depth: 1 },
  'candy-planet': { seed: 3757, depth: 1 },
  'pudding-star': { seed: 2436, depth: 1 },
  'cloud-planet': { seed: 151, depth: 1 },
  'meteor': { seed: 1830, depth: 1 },
  'polka-planet': { seed: 10, depth: 1 },
  'star-cluster': { seed: 889, depth: 1 },
  'crescent-moon': { seed: 2945, depth: 1 },
  'bubble-planet': { seed: 414, depth: 1 },
  'aurora-planet': { seed: 745, depth: 1 },
  'origami-star': { seed: 15786, depth: 1 },
  'ufo-star': { seed: 2330, depth: 1 },
  'sun': { seed: 21647, depth: 1 },
  'solar-system': { seed: 505569, depth: 1 },
  'earth': { seed: 8473058, depth: 1 },
};

function launchToward(state: GameState, nodeId: string, log: ActionLogEntry[]): void {
  const limit = state.elapsedMs + 2_000;
  while (chooseExplorationDestination(state.exploration!, state.direction).id !== nodeId
    && state.elapsedMs < limit) {
    advanceGame(state, state.elapsedMs + RULES.stepMs);
  }
  expect(chooseExplorationDestination(state.exploration!, state.direction).id).toBe(nodeId);
  const t = state.elapsedMs;
  expect(recordAction(state, t, t)).toBe(true);
  log.push({ t, viewT: t, k: 'launch' });
}

function finishFlight(state: GameState): void {
  const ticks = Math.ceil(state.flightDurationMs / RULES.stepMs);
  advanceGame(state, state.lastLaunchAt + ticks * RULES.stepMs);
}

describe('探索の収集記録', () => {
  it.each(CELESTIALS)('$kind の実到着を1件だけ返し、得点と発見統計を維持する', ({ kind, points }) => {
    const seed = FIRST_UPPER_SEEDS[kind];
    expect(getExplorationNode(seed, 1, -1)).toMatchObject({ kind, shiny: false });
    const state = createGame(seed, 'survey');
    const log: ActionLogEntry[] = [];
    launchToward(state, '1,-1', log);
    finishFlight(state);
    expect(state.exploration!.discoveredKinds).toEqual([kind]);
    expect(state.exploration!.discoveredNormalKinds).toEqual([kind]);
    expect(state.exploration!.discoveredShinyKinds).toEqual([]);
    const result = verify('survey-v2', seed, log);
    expect(result).toMatchObject({
      ok: true, score: points, durationMs: 120_000,
      catches: { [kind]: 1 }, stats: { discovery: 1, kind: 1 },
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.catches).toEqual({ [kind]: 1 });
  });

  it.each(CELESTIALS)('$kind の色違いは通常種を解除せず、合法な航行ログから収集できる', ({ kind, points }) => {
    const { seed, depth, priorNormalKinds = [], score = points, secrets = 1, arrivedAt } = SHINY_ARRIVAL_FIXTURES[kind];
    expect(getExplorationNode(seed, depth, -depth)).toMatchObject({ kind, secret: true, shiny: true });
    const state = createGame(seed, 'survey');
    const log: ActionLogEntry[] = [];
    for (let step = 1; step < depth; step += 1) {
      launchToward(state, `${step},${-step}`, log);
      finishFlight(state);
      expect(state.exploration!.current.id).toBe(`${step},${-step}`);
    }
    expect([...state.exploration!.discoveredNormalKinds].sort()).toEqual([...priorNormalKinds].sort());
    expect(state.exploration!.discoveredShinyKinds).toEqual([]);
    expect(state.exploration!.discoveredKinds).not.toContain(kind);
    launchToward(state, `${depth},${-depth}`, log);
    const arrivalTick = Math.ceil(state.flightDurationMs / RULES.stepMs) * RULES.stepMs;
    advanceGame(state, state.lastLaunchAt + arrivalTick - RULES.stepMs);
    expect([...state.exploration!.discoveredNormalKinds].sort()).toEqual([...priorNormalKinds].sort());
    expect(state.exploration!.discoveredShinyKinds).toEqual([]);
    finishFlight(state);
    if (arrivedAt !== undefined) expect(state.elapsedMs).toBe(arrivedAt);
    expect(state.elapsedMs).toBeLessThan(120_000);
    expect([...state.exploration!.discoveredKinds].sort()).toEqual([...priorNormalKinds, kind].sort());
    expect([...state.exploration!.discoveredNormalKinds].sort()).toEqual([...priorNormalKinds].sort());
    expect(state.exploration!.discoveredShinyKinds).toEqual([kind]);
    const result = verify('survey-v2', seed, log);
    expect(result).toMatchObject({
      ok: true, score, durationMs: 120_000,
      stats: { discovery: depth, kind: priorNormalKinds.length + 1, secret: secrets },
    });
    if (!result.ok) throw new Error(result.reason);
    const expectedCatches = Object.fromEntries([...priorNormalKinds, `${kind}-shiny`].map((key) => [key, 1]));
    expect(result.catches).toEqual(expectedCatches);
  });

  it('開始しただけでは原点も収集記録へ入れない', () => {
    const result = verify('survey-v2', 123, []);
    expect(result).toMatchObject({
      ok: true, score: 0, catches: {}, stats: { discovery: 0, kind: 0 },
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.catches).toEqual({});
  });

  it('同じ原点への実到着は図鑑に合わせて恒星だけを登録し、加点しない', () => {
    const log: ActionLogEntry[] = [{ t: 580, k: 'launch' }];
    expect(replay(1, log, 'survey').exploration!.current.id).toBe('0,0');
    expect(verify('survey-v2', 1, log)).toMatchObject({
      ok: true, score: 0, catches: { star: 1 }, stats: { discovery: 0, kind: 1 },
    });
  });

  it('原点へ帰還して再び同じ星を訪れても、種類ごとの値を増やさない', () => {
    const seed = FIRST_UPPER_SEEDS['sunflower-star'];
    const state = createGame(seed, 'survey');
    const log: ActionLogEntry[] = [];
    for (const nodeId of ['1,-1', '0,0', '1,-1']) {
      launchToward(state, nodeId, log);
      finishFlight(state);
    }
    expect(verify('survey-v2', seed, log)).toMatchObject({
      ok: true, score: 120, catches: { 'sunflower-star': 1, star: 1 },
      stats: { swingby: 3, discovery: 1, kind: 2 },
    });
  });

  it('異なる天体が同じ種類でも収集記録は1件で、得点は天体ごとに加算する', () => {
    const seed = 136;
    expect(getExplorationNode(seed, 1, -1)).toMatchObject({ kind: 'star', shiny: false });
    expect(getExplorationNode(seed, 2, -2)).toMatchObject({ kind: 'star', shiny: false });
    const state = createGame(seed, 'survey');
    const log: ActionLogEntry[] = [];
    for (const nodeId of ['1,-1', '2,-2']) {
      launchToward(state, nodeId, log);
      finishFlight(state);
    }
    expect(verify('survey-v2', seed, log)).toMatchObject({
      ok: true, score: 200, catches: { star: 1 }, stats: { discovery: 2, kind: 1 },
    });
  });

  it.each([
    { seed: 807, path: ['1,-1', '2,-2'], kind: 'star' as const, points: 100, firstShiny: false },
    { seed: 5302, path: ['1,-1', '2,-2'], kind: 'star' as const, points: 100, firstShiny: true },
  ])('seed $seed で同種の通常・色違いを両方訪問したときだけ別々に解除する', ({ seed, path, kind, points, firstShiny }) => {
    const [a, b] = path.map((id) => id.split(',').map(Number) as [number, number]);
    expect(getExplorationNode(seed, ...a!)).toMatchObject({ kind, shiny: firstShiny });
    expect(getExplorationNode(seed, ...b!)).toMatchObject({ kind, shiny: !firstShiny });
    const state = createGame(seed, 'survey');
    const log: ActionLogEntry[] = [];
    for (const nodeId of path) {
      launchToward(state, nodeId, log);
      finishFlight(state);
    }
    expect(state.exploration!.discoveredKinds).toEqual([kind]);
    expect(state.exploration!.discoveredNormalKinds).toEqual([kind]);
    expect(state.exploration!.discoveredShinyKinds).toEqual([kind]);
    const result = verify('survey-v2', seed, log);
    expect(result).toMatchObject({ ok: true, score: points * 2, stats: { discovery: 2, kind: 1 } });
    if (!result.ok) throw new Error(result.reason);
    expect(result.catches).toEqual({ [kind]: 1, [`${kind}-shiny`]: 1 });
  });

  it('色違いを再訪しても値を増やさず、原点帰還で通常の恒星だけを追加する', () => {
    const seed = SHINY_ARRIVAL_FIXTURES['cat-star'].seed;
    const state = createGame(seed, 'survey');
    const log: ActionLogEntry[] = [];
    for (const nodeId of ['1,-1', '0,0', '1,-1']) {
      launchToward(state, nodeId, log);
      finishFlight(state);
    }
    expect(state.exploration!.discoveredNormalKinds).toEqual(['star']);
    expect(state.exploration!.discoveredShinyKinds).toEqual(['cat-star']);
    const result = verify('survey-v2', seed, log);
    expect(result).toMatchObject({ ok: true, score: 222, stats: { discovery: 1, kind: 2 } });
    if (!result.ok) throw new Error(result.reason);
    expect(result.catches).toEqual({ star: 1, 'cat-star-shiny': 1 });
  });

  it('同じデススターで2回撃墜されても、その種類だけを1件記録する', () => {
    const seed = FIRST_UPPER_SEEDS['death-star'];
    const state = createGame(seed, 'survey');
    const log: ActionLogEntry[] = [];
    for (let visit = 0; visit < 2; visit += 1) {
      launchToward(state, '1,-1', log);
      finishFlight(state);
      expect(state.exploration!.current.id).toBe('0,0');
    }
    const result = verify('survey-v2', seed, log);
    expect(result).toMatchObject({
      ok: true, score: 0, catches: { 'death-star': 1 },
      stats: { discovery: 1, kind: 1, destroyed: 2 },
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.catches).toEqual({ 'death-star': 1 });
  });

  it('色違いデススターの再訪は通常版を解除せず、撃墜と0点を維持する', () => {
    const seed = SHINY_ARRIVAL_FIXTURES['death-star'].seed;
    const state = createGame(seed, 'survey');
    const log: ActionLogEntry[] = [];
    for (let visit = 0; visit < 2; visit += 1) {
      launchToward(state, '1,-1', log);
      finishFlight(state);
      expect(state.exploration!.current.id).toBe('0,0');
    }
    expect(state.exploration!.discoveredNormalKinds).toEqual([]);
    expect(state.exploration!.discoveredShinyKinds).toEqual(['death-star']);
    const result = verify('survey-v2', seed, log);
    expect(result).toMatchObject({
      ok: true, score: 0, stats: { discovery: 1, kind: 1, destroyed: 2, secret: 1 },
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.catches).toEqual({ 'death-star-shiny': 1 });
  });

  it.each([
    { t: 114_990, arrived: true },
    { t: 115_000, arrived: true },
    { t: 115_010, arrived: false },
  ])('初射出 $t ms の到着を120秒の締切で判定する', ({ t, arrived }) => {
    const log: ActionLogEntry[] = [{ t, k: 'launch' }];
    const seed = 6;
    const result = verify('survey-v2', seed, log);
    expect(result).toMatchObject({
      ok: true, score: arrived ? 50 : 0, durationMs: 120_000,
      catches: arrived ? { 'brown-dwarf': 1 } : {},
      stats: { discovery: arrived ? 1 : 0, kind: arrived ? 1 : 0 },
    });
    const state = replay(seed, log, 'survey');
    const kinds = [...state.exploration!.discoveredKinds];
    advanceGame(state, 150_000);
    expect(state.elapsedMs).toBe(120_000);
    expect(state.exploration!.discoveredKinds).toEqual(kinds);
    if (!result.ok) throw new Error(result.reason);
    expect(result.catches).toEqual(arrived ? { 'brown-dwarf': 1 } : {});
  });

  it.each([
    { t: 114_990, arrived: true },
    { t: 115_000, arrived: true },
    { t: 115_010, arrived: false },
  ])('色違いへの初射出 $t ms も到着時刻で締め切り、終了後に登録しない', ({ t, arrived }) => {
    const log: ActionLogEntry[] = [{ t, k: 'launch' }];
    const seed = 934;
    const result = verify('survey-v2', seed, log);
    expect(result).toMatchObject({
      ok: true, score: arrived ? 50 : 0,
      stats: { discovery: arrived ? 1 : 0, kind: arrived ? 1 : 0 },
    });
    if (!result.ok) throw new Error(result.reason);
    expect(result.catches).toEqual(arrived ? { 'brown-dwarf-shiny': 1 } : {});
    const state = replay(seed, log, 'survey');
    expect(state.exploration!.discoveredNormalKinds).toEqual([]);
    expect(state.exploration!.discoveredShinyKinds).toEqual(arrived ? ['brown-dwarf'] : []);
    const ended = structuredClone(state);
    advanceGame(state, 150_000);
    expect(state).toEqual(ended);
  });

  it('操作ログへ収集記録やクライアント図鑑を足しても受け付けない', () => {
    for (const injected of [{ catches: { 'rainbow-star': 1 } }, { catalog: ['rainbow-star'] },
      { catches: { 'rainbow-star-shiny': 1 } }, { shiny: true }, { discoveredShinyKinds: ['rainbow-star'] }]) {
      expect(verify('survey-v2', 2, [{ t: 0, k: 'launch', ...injected }]).ok).toBe(false);
    }
    expect(verify('survey-v2', 2, [{ t: 120_000, k: 'launch' }]).ok).toBe(false);
  });

  it('深宇宙探検には収集記録のプロパティを追加しない', () => {
    const result = verify('deep-v2', 123, [{ t: 0, k: 'launch' }]);
    expect(result).toMatchObject({ ok: true, score: 0, durationMs: 60_000 });
    expect(result).not.toHaveProperty('catches');
  });
});
