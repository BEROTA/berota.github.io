// 色違いの固定抽選・通常種との分離と、追加前の座標・レア度・未確認率の互換性を確認する。
import { describe, expect, it } from 'vitest';
import { CELESTIALS, CELESTIAL_BY_KIND, type CelestialKind, type Rarity } from '../src/config/celestials';
import {
  arriveExploration, chooseExplorationDestination, createExploration,
  getExplorationNode, getExplorationRoutes, type ExplorationState,
} from '../src/core/exploration';

function travel(state: ExplorationState, nodeId: string): void {
  const route = getExplorationRoutes(state).find((candidate) => candidate.node.id === nodeId);
  if (!route) throw new Error(`経路がありません: ${nodeId}`);
  state.destination = chooseExplorationDestination(state, route.direction);
  expect(state.destination.id).toBe(nodeId);
  arriveExploration(state);
}

describe('色違い天体の生成と到着', () => {
  it.each([[1, -1], [5, 1], [30, 0]])('座標(%i,%i)では未確認天体だけが約1/8の割合で色違いになる', (x, y) => {
    let seed = 123456789;
    let secrets = 0;
    let shinies = 0;
    for (let index = 0; index < 20_000; index += 1) {
      // 小さい連番へ偏らせず、サーバーが発行する整数seedの範囲を分散して調べる。
      seed = (seed * 48_271) % 2_147_483_647;
      const node = getExplorationNode(seed, x, y);
      expect(getExplorationNode(seed, x, y)).toEqual(node);
      if (node.secret) secrets += 1;
      if (node.shiny) {
        expect(node.secret).toBe(true);
        shinies += 1;
      }
    }
    expect(secrets / 20_000).toBeGreaterThan(0.27);
    expect(secrets / 20_000).toBeLessThan(0.33);
    expect(shinies / secrets).toBeGreaterThan(0.10);
    expect(shinies / secrets).toBeLessThan(0.15);
  });

  it('原点は色違いにならず、開始だけでは通常・色違いのどちらも登録しない', () => {
    for (const seed of [-2_147_483_648, 0, 123, 50405, 4_294_967_295]) {
      expect(getExplorationNode(seed, 0, 0)).toMatchObject({ kind: 'star', secret: false, shiny: false });
      const state = createExploration(seed);
      expect(state.discoveredKinds).toEqual([]);
      expect(state.discoveredNormalKinds).toEqual([]);
      expect(state.discoveredShinyKinds).toEqual([]);
      state.destination = chooseExplorationDestination(state, { x: -1, y: 0 });
      arriveExploration(state);
      expect(state.points).toBe(0);
      expect(state.discoveries).toBe(0);
      expect(state.discoveredNormalKinds).toEqual(['star']);
      expect(state.discoveredShinyKinds).toEqual([]);
    }
  });

  it('未確認の色違いは到着まで登録せず、再訪でも外見と登録先が変わらない', () => {
    const state = createExploration(2402);
    const route = getExplorationRoutes(state)[0];
    expect(route).toMatchObject({ secret: true, visited: false,
      node: { id: '1,-1', kind: 'cat-star', shiny: true } });
    state.destination = chooseExplorationDestination(state, route.direction);
    expect(state.destination).toEqual(route.node);
    expect(state.discoveredNormalKinds).toEqual([]);
    expect(state.discoveredShinyKinds).toEqual([]);
    expect(getExplorationRoutes(state)[0].secret).toBe(true);
    arriveExploration(state);
    expect(state.discoveredNormalKinds).toEqual([]);
    expect(state.discoveredShinyKinds).toEqual(['cat-star']);
    travel(state, '0,0');
    const revisit = getExplorationRoutes(state).find((candidate) => candidate.node.id === '1,-1')!;
    expect(revisit).toMatchObject({ secret: false, visited: true, node: { shiny: true } });
    expect(getExplorationNode(2402, 1, -1)).toEqual(route.node);
    travel(state, '1,-1');
    expect(state.points).toBe(222);
    expect(state.discoveries).toBe(1);
    expect(state.discoveredNormalKinds).toEqual(['star']);
    expect(state.discoveredShinyKinds).toEqual(['cat-star']);
  });

  it('目的地の種類・色違いフラグを変更しても、到着時はseedと座標から確定する', () => {
    const state = createExploration(567);
    const route = getExplorationRoutes(state)[0];
    state.destination = { ...route.node, kind: 'black-hole', secret: false, shiny: false };
    const discovery = arriveExploration(state);
    expect(discovery.node).toEqual(route.node);
    expect(state.points).toBe(180);
    expect(state.discoveredKinds).toEqual(['ring-star']);
    expect(state.discoveredNormalKinds).toEqual([]);
    expect(state.discoveredShinyKinds).toEqual(['ring-star']);
  });
});

// 座標の混ぜ方を直したとき（2026-11-11）の座標・秘密抽選・レア度。意図せず盤面が変わらないように固定する。
const LEGACY_NODES = [
  { seed: 0, rarity: 'N', secret: true, x: 1025.6327112554573, y: -670.7706790976226 },
  { seed: 1, rarity: 'N', secret: false, x: 1053.8000018685125, y: -700.7462523598224 },
  { seed: 2, rarity: 'N', secret: false, x: 995.334705512505, y: -669.3515068013221 },
  { seed: 3, rarity: 'N', secret: true, x: 988.2234823075123, y: -692.6092745177448 },
];

// 70種類（HYPERを最初に抽選）にしたときの固定分布。座標と未確認率は20種類時から変わらない
const LEGACY_DISTRIBUTIONS = [
  { x: 1, y: -1, secrets: 5924, counts: { N: 16293, R: 3309, SR: 356, SS: 25, SSR: 17, HYPER: 0 } },
  { x: 30, y: 0, secrets: 6052, counts: { N: 12461, R: 5546, SR: 1638, SS: 195, SSR: 154, HYPER: 6 } },
];

const LEGACY_KINDS: readonly CelestialKind[] = [
  'star', 'brown-dwarf', 'blue-star', 'ring-star', 'sunflower-star',
  'white-dwarf', 'cat-star', 'triangle-star', 'square-star', 'red-giant', 'american-star',
  'donut-star', 'death-star', 'neutron-star', 'cyber-star', 'mutant-star', 'crystal-star',
  'kero-star', 'black-hole', 'rainbow-star',
];
const ADDED_KINDS: Readonly<Record<Rarity, readonly CelestialKind[]>> = {
  N: ['red-dwarf', 'orange-star', 'ice-planet', 'ocean-planet', 'dune-planet', 'comet'],
  R: ['binary-star', 'snowman-comet', 'gear-star', 'honeycomb-star', 'rabbit-moon',
    'jellyfish-star', 'ribbon-star', 'marble-planet'],
  SR: ['lava-planet', 'thunder-planet', 'planetary-nebula', 'pixel-star', 'mobius-star',
    'music-box-star', 'octopus-star'],
  SS: ['triple-star', 'steampunk-star', 'chandelier-star', 'hourglass-star', 'space-whale'],
  SSR: ['star-eater', 'white-hole', 'genesis-egg', 'dyson-sphere'],
  HYPER: [],
};
// 70種類への追加（2026-11-11）
const ADDED_70: readonly CelestialKind[] = [
  'gas-giant', 'rocky-moon', 'asteroid', 'dust-cloud', 'ringed-planet', 'forest-planet',
  'candy-planet', 'pudding-star', 'cloud-planet', 'meteor', 'polka-planet', 'star-cluster',
  'crescent-moon', 'bubble-planet', 'aurora-planet', 'origami-star', 'ufo-star',
  'sun', 'solar-system', 'earth',
];

describe('70種類への拡張と既存探索との互換性', () => {
  it('既存の順序を保って追加し、全70種類を重複なく収集対象にする', () => {
    const kinds = CELESTIALS.map(({ kind }) => kind);
    expect(kinds).toEqual([...LEGACY_KINDS, ...Object.values(ADDED_KINDS).flat(), ...ADDED_70]);
    expect(new Set(kinds).size).toBe(70);
    expect(Object.keys(createExploration(123).kindCounts)).toEqual(kinds);
    for (const [rarity, additions] of Object.entries(ADDED_KINDS)) {
      for (const kind of additions) expect(CELESTIAL_BY_KIND[kind].rarity).toBe(rarity);
    }
    for (const definition of CELESTIALS) {
      expect(definition.kind).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
      expect(Number.isFinite(definition.weight)).toBe(true);
      expect(definition.weight).toBeGreaterThan(0);
      expect(Number.isInteger(definition.points)).toBe(true);
      expect(definition.points).toBeGreaterThanOrEqual(0);
    }
  });

  it.each(LEGACY_NODES)('seed $seed の座標・未確認・色違い・レア度を維持する', ({ seed, rarity, ...legacy }) => {
    const node = getExplorationNode(seed, 1, -1);
    expect(node).toMatchObject({ id: '1,-1', gridX: 1, gridY: -1, shiny: false, ...legacy });
    expect(CELESTIAL_BY_KIND[node.kind].rarity).toBe(rarity);
  });

  it.each(LEGACY_DISTRIBUTIONS)('座標($x,$y)のレア度別総数と未確認率は固定分布と一致する', ({ x, y, secrets, counts }) => {
    const actualCounts: Record<Rarity, number> = { N: 0, R: 0, SR: 0, SS: 0, SSR: 0, HYPER: 0 };
    let actualSecrets = 0;
    for (let seed = 0; seed < 20_000; seed += 1) {
      const node = getExplorationNode(seed, x, y);
      actualCounts[CELESTIAL_BY_KIND[node.kind].rarity] += 1;
      if (node.secret) actualSecrets += 1;
    }
    expect(actualCounts).toEqual(counts);
    expect(actualSecrets).toBe(secrets);
  });
});
