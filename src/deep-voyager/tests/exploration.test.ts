// 分岐の選択・合流・引き返しと、到着時だけの発見加点を検証する。
import { describe, expect, it } from 'vitest';
import { CELESTIALS, CELESTIAL_BY_KIND, RARITY_LABEL, RARITY_ORDER, type Rarity } from '../src/config/celestials';
import { RULES } from '../src/config/rules';
import {
  rarityChancesAt,
  arriveExploration, chooseExplorationDestination, createExploration,
  getExplorationNode, getExplorationRoutes, type ExplorationState,
} from '../src/core/exploration';

function travel(state: ExplorationState, nodeId: string) {
  const route = getExplorationRoutes(state).find((candidate) => candidate.node.id === nodeId);
  if (!route) throw new Error(`経路がありません: ${nodeId}`);
  state.destination = chooseExplorationDestination(state, route.direction);
  expect(state.destination.id).toBe(nodeId);
  return arriveExploration(state);
}

function findSeed(matches: (seed: number) => boolean): number {
  for (let seed = 0; seed < 100_000; seed += 1) if (matches(seed)) return seed;
  throw new Error('検証条件に合うシードが見つかりません');
}

function safeSeed(): number {
  return findSeed((seed) => [[1, -1], [1, 1], [2, 0]].every(([x, y]) =>
    getExplorationNode(seed, x, y).kind !== 'death-star'));
}

function sampleRarities(x: number, y: number) {
  const counts: Record<Rarity, number> = { N: 0, R: 0, SR: 0, SS: 0, SSR: 0, HYPER: 0 };
  const kinds = new Set<string>();
  const kindCounts: Record<string, number> = {};
  for (let seed = 0; seed < 20_000; seed += 1) {
    const node = getExplorationNode(seed, x, y);
    counts[CELESTIAL_BY_KIND[node.kind].rarity] += 1;
    kinds.add(node.kind);
    kindCounts[node.kind] = (kindCounts[node.kind] ?? 0) + 1;
  }
  return { counts, kinds, kindCounts };
}

describe('天体の定義と座標', () => {
  it('70種類を6段階のレア度に分け、三角と八面体を別の天体として持つ', () => {
    expect(CELESTIALS).toHaveLength(70);
    expect(new Set(CELESTIALS.map(({ kind }) => kind)).size).toBe(70);
    const counts: Record<Rarity, number> = { N: 0, R: 0, SR: 0, SS: 0, SSR: 0, HYPER: 0 };
    for (const definition of CELESTIALS) {
      counts[definition.rarity] += 1;
      expect(definition.weight).toBeGreaterThan(0);
    }
    expect(counts).toEqual({ N: 25, R: 19, SR: 12, SS: 7, SSR: 6, HYPER: 1 });
    // 画面の表記は内部IDと別（SS は SSR、SSR は UR）
    expect(RARITY_ORDER.map((rarity) => RARITY_LABEL[rarity])).toEqual(['N', 'R', 'SR', 'SSR', 'UR', 'HYPER']);
    expect(CELESTIAL_BY_KIND.sun).toMatchObject({ name: '太陽', rarity: 'SR' });
    expect(CELESTIAL_BY_KIND['solar-system']).toMatchObject({ name: '太陽系', rarity: 'SS' });
    expect(CELESTIAL_BY_KIND.earth).toMatchObject({ name: '地球', rarity: 'HYPER' });
    expect(CELESTIAL_BY_KIND['triangle-star'].points).toBe(400);
    expect(CELESTIAL_BY_KIND['square-star'].points).toBe(600);
    expect(CELESTIAL_BY_KIND['triangle-star'].description).toContain('正四面体');
    expect(CELESTIAL_BY_KIND['square-star'].description).toContain('正八面体');
  });

  it('同じ座標は呼ぶ順番に関係なく同じID・位置・種類になる', () => {
    const first = getExplorationNode(42, 2, 0);
    getExplorationNode(42, 7, -3);
    getExplorationNode(42, 1, 1);
    expect(getExplorationNode(42, 2, 0)).toEqual(first);
    expect(first.id).toBe('2,0');
    expect(getExplorationNode(43, 2, 0)).not.toEqual(first);
    expect(getExplorationNode(42, 0, 0)).toMatchObject({ id: '0,0', x: 0, y: 0, kind: 'star', secret: false });
  });

  it('序盤にも低確率で希少天体があり、遠方では上位レア度の割合が増える', () => {
    const near = sampleRarities(1, -1);
    const far = sampleRarities(30, 0);
    expect(near.counts.SS).toBeGreaterThan(0);
    expect(near.counts.SSR).toBeGreaterThan(0);
    expect(far.counts.SR).toBeGreaterThan(near.counts.SR * 2);
    expect(far.counts.SS).toBeGreaterThan(near.counts.SS * 3);
    expect(far.counts.SSR).toBeGreaterThan(near.counts.SSR * 3);
    expect(far.counts.R).toBeGreaterThan(near.counts.R);
    expect(far.counts.N).toBeLessThan(near.counts.N);
    // 30光年でも地球（HYPER）はとても珍しいので、地球以外の69種類がそろうことを見る
    expect(far.kinds.size).toBeGreaterThanOrEqual(69);
    const expectedRatio = CELESTIAL_BY_KIND.star.weight / CELESTIAL_BY_KIND['ring-star'].weight;
    const actualRatio = far.kindCounts.star / far.kindCounts['ring-star'];
    expect(actualRatio).toBeGreaterThan(expectedRatio * 0.85);
    expect(actualRatio).toBeLessThan(expectedRatio * 1.15);
  });

  it('遠くへ行くほど上位のレア度が増え、300光年でN、1000光年でRが出なくなる', () => {
    const at100 = rarityChancesAt(100);
    const at300 = rarityChancesAt(300);
    const at1000 = rarityChancesAt(1_000);
    const sum = (chances: readonly [Rarity, number][]) => chances.reduce((total, [, chance]) => total + chance, 0);
    expect(sum(at100)).toBeLessThan(1);
    expect(sum(at300)).toBeCloseTo(1, 6);
    expect(sum(at1000)).toBeCloseTo(1, 6);
    expect(Object.fromEntries(at1000).R).toBe(0);
    expect(rarityChancesAt(5_000)).toEqual(at1000);
    // 間は直線で補う
    expect(Object.fromEntries(rarityChancesAt(65)).SR).toBeCloseTo((0.08 + 0.17) / 2, 6);
    const far = sampleRarities(300, 0);
    expect(far.counts.N).toBe(0);
    expect(far.counts.SR + far.counts.SS + far.counts.SSR + far.counts.HYPER).toBeGreaterThan(far.counts.R * 0.8);
    const veryFar = sampleRarities(1_000, 0);
    expect(veryFar.counts.N + veryFar.counts.R).toBe(0);
    expect(veryFar.counts.HYPER).toBeGreaterThan(0);
  });

  it('100光年より遠い未確認天体は、色違いが出やすい（1/6）', () => {
    let secrets = 0;
    let shiny = 0;
    // 同じ座標でシードだけ変えると偏るため、遊ぶときと同じく座標を変えて数える
    for (let i = 0; i < 40_000; i += 1) {
      const node = getExplorationNode(12_345, 120 + (i % 200), (Math.floor(i / 200) % 200) - 100);
      if (node.secret) secrets += 1;
      if (node.shiny) shiny += 1;
    }
    expect(shiny / secrets).toBeGreaterThan(1 / 6 - 0.012);
    expect(shiny / secrets).toBeLessThan(1 / 6 + 0.012);
  });

  it('隣り合う座標の天体は、同じシードの中でも連動しない', () => {
    // 以前は座標どうしの値がずれるだけで決まり、右上が恒星なら次の右上はほぼ決まった数種類だった
    const after: Record<string, number> = {};
    let stars = 0;
    let sameKind = 0;
    let expectedSame = 0;
    const first: Record<string, number> = {};
    const second: Record<string, number> = {};
    const total = 40_000;
    for (let seed = 0; seed < total; seed += 1) {
      const a = getExplorationNode(seed, 1, -1).kind;
      const b = getExplorationNode(seed, 2, -2).kind;
      first[a] = (first[a] ?? 0) + 1;
      second[b] = (second[b] ?? 0) + 1;
      if (a === b) sameKind += 1;
      if (a !== 'star') continue;
      stars += 1;
      after[b] = (after[b] ?? 0) + 1;
    }
    for (const kind of Object.keys(first)) expectedSame += (first[kind]! / total) * ((second[kind] ?? 0) / total) * total;
    expect(stars).toBeGreaterThan(2_000);
    expect(Object.keys(after).length).toBeGreaterThan(40);
    expect(sameKind).toBeGreaterThan(expectedSame * 0.8);
    expect(sameKind).toBeLessThan(expectedSame * 1.2);
  });

  it('不正な座標やシードは生成しない', () => {
    for (const args of [
      [NaN, 0, 0], [Infinity, 0, 0], [0, -1, 0], [0, 0.5, 0],
      [0, 0, 1.5], [0, RULES.surveyMaxGridCoordinate + 1, 0],
      [0, 0, -RULES.surveyMaxGridCoordinate - 1],
    ]) expect(() => getExplorationNode(args[0], args[1], args[2])).toThrow();
  });

  it('右方向の距離が同じでも、上下に遠く離れるほど希少天体が増える', () => {
    const near = sampleRarities(1, -1);
    const far = sampleRarities(1, 45);
    expect(far.counts.SR).toBeGreaterThan(near.counts.SR * 2);
    expect(far.counts.SS).toBeGreaterThan(near.counts.SS * 3);
    expect(far.counts.SSR).toBeGreaterThan(near.counts.SSR * 3);
  });

  it('シークレットは座標ごとに固定され、およそ30%になる', () => {
    let secretCount = 0;
    for (let seed = 0; seed < 4_096; seed += 1) {
      const node = getExplorationNode(seed, 5, 1);
      expect(getExplorationNode(seed, 5, 1).secret).toBe(node.secret);
      if (node.secret) secretCount += 1;
    }
    expect(secretCount / 4_096).toBeGreaterThan(0.27);
    expect(secretCount / 4_096).toBeLessThan(0.33);
  });
});

describe('探索の経路と発見', () => {
  it('開始地点は訪問済みで、経路を表示・選択しただけでは発見も得点も増えない', () => {
    const state = createExploration(safeSeed());
    const routes = getExplorationRoutes(state);
    expect(routes.map((route) => route.role)).toEqual(['upper', 'lower']);
    expect(routes[0].direction.x).toBeGreaterThan(0);
    expect(routes[0].direction.y).toBeLessThan(0);
    expect(routes[1].direction.x).toBeGreaterThan(0);
    expect(routes[1].direction.y).toBeGreaterThan(0);
    for (const route of routes) {
      expect(Math.sqrt(route.direction.x * route.direction.x + route.direction.y * route.direction.y))
        .toBeCloseTo(1, 14);
      expect(chooseExplorationDestination(state, route.direction).id).toBe(route.node.id);
    }
    expect(state.visitedIds).toEqual(['0,0']);
    expect(state.discoveredKinds).toEqual([]);
    expect(state.points).toBe(0);
    expect(state.discoveries).toBe(0);
    expect(state.destroyedCount).toBe(0);
    expect(state.secretDiscoveries).toBe(0);
    expect(Object.values(state.kindCounts).every((count) => count === 0)).toBe(true);
    expect(Object.values(state.rarityCounts).every((count) => count === 0)).toBe(true);
    expect(state.destination).toBeNull();
    state.destination = routes[0].node;
    expect(state.points).toBe(0);
    expect(state.discoveredKinds).toEqual([]);
    const discovery = arriveExploration(state);
    expect(discovery.isNew).toBe(true);
    expect(discovery.isNewKind).toBe(true);
    expect(discovery.points).toBe(CELESTIAL_BY_KIND[discovery.node.kind].points);
    expect(state.points).toBe(discovery.points);
    expect(state.discoveries).toBe(1);
  });

  it('開始地点で後ろや無効な方向へ飛ぶと同じ星に戻り、加点しない', () => {
    const state = createExploration(safeSeed());
    expect(chooseExplorationDestination(state, { x: -1, y: 0 })).toEqual(state.current);
    expect(chooseExplorationDestination(state, { x: 0, y: 0 })).toEqual(state.current);
    expect(chooseExplorationDestination(state, { x: NaN, y: 1 })).toEqual(state.current);
    state.destination = state.current;
    expect(arriveExploration(state)).toMatchObject({ isNewNode: false, pointsAwarded: 0 });
    expect(state.points).toBe(0);
    expect(state.discoveries).toBe(0);
    expect(state.previous).toBeNull();
  });

  it('来た方向へ戻ると実際の前の星へ着き、重複する経路や得点を作らない', () => {
    const state = createExploration(safeSeed());
    const origin = { ...state.current };
    const first = travel(state, '1,-1');
    const points = state.points;
    const returnRoute = getExplorationRoutes(state).find((route) => route.role === 'return');
    expect(returnRoute?.node).toEqual(origin);
    expect(returnRoute?.visited).toBe(true);
    const back = travel(state, '0,0');
    expect(back.node).toEqual(origin);
    expect(back.pointsAwarded).toBe(0);
    expect(state.points).toBe(points);
    expect(state.previous).toEqual(first.node);
    const routes = getExplorationRoutes(state);
    expect(routes).toHaveLength(2);
    expect(routes.find((route) => route.node.id === '1,-1')).toMatchObject({ role: 'return', visited: true });
    expect(travel(state, '1,-1').pointsAwarded).toBe(0);
    expect(state.discoveries).toBe(1);
  });

  it('同じ星への帰還では、元の引き返す経路を失わない', () => {
    const state = createExploration(safeSeed());
    travel(state, '1,-1');
    const previous = state.previous;
    const points = state.points;
    state.destination = state.current;
    arriveExploration(state);
    expect(state.previous).toBe(previous);
    expect(state.points).toBe(points);
    expect(getExplorationRoutes(state).some((route) => route.node.id === '0,0')).toBe(true);
  });

  it('上→下と下→上の分岐は同じ天体へ合流し、再訪で加点しない', () => {
    const upper = createExploration(safeSeed());
    const lower = createExploration(safeSeed());
    travel(upper, '1,-1');
    const merged = travel(upper, '2,0');
    travel(lower, '1,1');
    expect(travel(lower, '2,0').node).toEqual(merged.node);
    travel(upper, '1,-1');
    travel(upper, '0,0');
    travel(upper, '1,1');
    const points = upper.points;
    const revisit = travel(upper, '2,0');
    expect(revisit.node).toEqual(merged.node);
    expect(revisit.isNewNode).toBe(false);
    expect(revisit.pointsAwarded).toBe(0);
    expect(upper.points).toBe(points);
    const returnIds = getExplorationRoutes(upper).filter((route) => route.role === 'return')
      .map((route) => route.node.id);
    expect(returnIds).toContain('1,-1');
    expect(returnIds).toContain('1,1');
    expect(upper.previous?.id).toBe('1,1');
  });

  it('既知の種類でも、別IDの新しい天体なら点数を得られる', () => {
    const seed = findSeed((candidate) => getExplorationNode(candidate, 1, -1).kind === 'star'
      && getExplorationNode(candidate, 2, 0).kind === 'star');
    const state = createExploration(seed);
    expect(travel(state, '1,-1')).toMatchObject({ isNewKind: true, pointsAwarded: 100 });
    expect(travel(state, '2,0')).toMatchObject({ isNewKind: false, isNewNode: true, pointsAwarded: 100 });
    expect(state.points).toBe(200);
    expect(state.discoveries).toBe(2);
    expect(state.discoveredKinds).toEqual(['star']);
    expect(state.kindCounts.star).toBe(2);
    expect(state.rarityCounts.N).toBe(2);
  });

  it('到着天体の種類とIDを座標から確定し、目的地の付加情報で得点が変わらない', () => {
    const state = createExploration(safeSeed());
    const route = getExplorationRoutes(state)[0];
    state.destination = { ...route.node, id: 'fake', kind: 'black-hole', x: 0, y: 0 };
    const result = arriveExploration(state);
    expect(result.node).toEqual(route.node);
    expect(result.pointsAwarded).toBe(CELESTIAL_BY_KIND[route.node.kind].points);
    expect(state.visitedIds).not.toContain('fake');
    expect(() => arriveExploration(state)).toThrow();
  });

  it('シークレットは到着まで隠れ、判明後の再訪で発見カウントを増やさない', () => {
    const seed = findSeed((candidate) => {
      const node = getExplorationNode(candidate, 1, -1);
      return node.secret && node.kind !== 'death-star';
    });
    const state = createExploration(seed);
    const route = getExplorationRoutes(state).find((candidate) => candidate.node.id === '1,-1')!;
    expect(route.secret).toBe(true);
    expect(route.node.secret).toBe(true);
    state.destination = chooseExplorationDestination(state, route.direction);
    expect(getExplorationRoutes(state).find((candidate) => candidate.node.id === route.node.id)?.secret)
      .toBe(true);
    expect(state.secretDiscoveries).toBe(0);
    expect(state.discoveredKinds).toEqual([]);
    const discovery = arriveExploration(state);
    expect(discovery.secret).toBe(true);
    expect(discovery.destroyed).toBe(false);
    expect(state.secretDiscoveries).toBe(1);
    expect(state.kindCounts[route.node.kind]).toBe(1);
    expect(state.rarityCounts[CELESTIAL_BY_KIND[route.node.kind].rarity]).toBe(1);
    const points = state.points;
    travel(state, '0,0');
    expect(getExplorationRoutes(state).find((candidate) => candidate.node.id === route.node.id))
      .toMatchObject({ visited: true, secret: false });
    expect(getExplorationNode(seed, 1, -1).secret).toBe(true);
    expect(travel(state, '1,-1')).toMatchObject({ isNew: false, secret: false, points: 0 });
    expect(state.points).toBe(points);
    expect(state.secretDiscoveries).toBe(1);
    expect(state.kindCounts[route.node.kind]).toBe(1);
    expect(Object.values(state.rarityCounts).reduce((sum, count) => sum + count, 0)).toBe(1);
  });

  it('デススターは図鑑に記録して0点とし、出発した星と帰路を保って毎回撃墜数を増やす', () => {
    const seed = findSeed((candidate) => {
      const first = getExplorationNode(candidate, 1, -1);
      const death = getExplorationNode(candidate, 2, 0);
      return first.kind !== 'death-star' && death.kind === 'death-star' && death.secret;
    });
    const state = createExploration(seed);
    travel(state, '1,-1');
    const departure = state.current;
    const previous = state.previous;
    const points = state.points;
    const discoveries = state.discoveries;
    const secrets = state.secretDiscoveries;
    const rareCount = state.rarityCounts.R;
    const destruction = travel(state, '2,0');
    expect(destruction).toMatchObject({
      node: { id: '2,0', kind: 'death-star' }, destroyed: true,
      isNew: true, isNewKind: true, secret: true, points: 0, pointsAwarded: 0,
    });
    expect(state.current).toBe(departure);
    expect(state.previous).toBe(previous);
    expect(state.destination).toBeNull();
    expect(state.points).toBe(points);
    expect(state.destroyedCount).toBe(1);
    expect(state.discoveries).toBe(discoveries + 1);
    expect(state.secretDiscoveries).toBe(secrets + 1);
    expect(state.rarityCounts.R).toBe(rareCount + 1);
    expect(state.kindCounts['death-star']).toBe(1);
    expect(state.visitedIds).toContain('2,0');
    expect(state.discoveredKinds).toContain('death-star');
    expect(getExplorationRoutes(state).find((route) => route.node.id === '2,0'))
      .toMatchObject({ secret: false, visited: true });
    expect(travel(state, '2,0')).toMatchObject({
      destroyed: true, isNew: false, isNewKind: false, secret: false, points: 0,
    });
    expect(state.destroyedCount).toBe(2);
    expect(state.discoveries).toBe(discoveries + 1);
    expect(state.secretDiscoveries).toBe(secrets + 1);
    expect(state.rarityCounts.R).toBe(rareCount + 1);
    expect(state.kindCounts['death-star']).toBe(1);
    expect(state.current).toBe(departure);
    expect(state.previous).toBe(previous);
    expect(state.lastDiscovery?.node.id).toBe('2,0');
  });
});
