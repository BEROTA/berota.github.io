// シードと格子座標から探索経路を再現し、到着した天体だけを発見として記録する。
// 分岐の合流や引き返しでも天体IDを変えず、同じ天体の得点を重複させない。
import { CELESTIALS, CELESTIAL_BY_KIND, type CelestialKind, type Rarity } from '../config/celestials';
import { RULES } from '../config/rules';

export interface ExplorationNode {
  id: string;
  x: number;
  y: number;
  gridX: number;
  gridY: number;
  kind: CelestialKind;
  secret: boolean;
  shiny: boolean;
}

export interface ExplorationDiscovery {
  node: ExplorationNode;
  isNewNode: boolean;
  isNewKind: boolean;
  pointsAwarded: number;
  isNew: boolean;
  points: number;
  destroyed: boolean;
  secret: boolean;
  viaWormhole: boolean;
}

export interface ExplorationState {
  seed: number;
  current: ExplorationNode;
  previous: ExplorationNode | null;
  destination: ExplorationNode | null;
  // 射出したワームホール出口の正確な位置。同じIDへの通常航路・再訪にも使う。
  wormholePositions: Record<string, { x: number; y: number }>;
  // 航路の演出に使う。次の射出まで直前の航行方法を保持する。
  flightViaWormhole: boolean;
  // 遠方のワームホールで確定させた色違いの出口。訪問後も同じ見た目を保つ（隠しパラメータ）。
  forcedShinyIds: string[];
  farWormholeShinyUsed: boolean;
  visitedIds: string[];
  // 称号用の種類数は通常・色違いを同じ基礎種類として数える。
  discoveredKinds: CelestialKind[];
  discoveredNormalKinds: CelestialKind[];
  discoveredShinyKinds: CelestialKind[];
  points: number;
  discoveries: number;
  destroyedCount: number;
  secretDiscoveries: number;
  rarityCounts: Record<Rarity, number>;
  kindCounts: Record<CelestialKind, number>;
  lastDiscovery: ExplorationDiscovery | null;
}

export interface ExplorationRoute {
  node: ExplorationNode;
  direction: { x: number; y: number };
  visited: boolean;
  secret: boolean;
  role: 'upper' | 'lower' | 'return' | 'wormhole';
}

function modulo(value: number, modulus: number): number {
  return value - Math.floor(value / modulus) * modulus;
}

/** 32bitの整数をよく混ぜる（下位・上位のビットが互いに影響し合うようにする） */
function mix32(value: number): number {
  let h = value | 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

// シード・座標・用途（salt）から0以上1未満の値を作る。
// 以前は値がシードと座標の足し算で決まり、隣の座標の天体どうしが強く連動していたので、掛け算とビットの入れ替えで混ぜる。
function coordinateRandom(seed: number, gridX: number, gridY: number, salt: number): number {
  let h = mix32(salt * 0x9e3779b1);
  h = mix32(h ^ (gridY | 0));
  h = mix32(h ^ (gridX | 0));
  h = mix32(h ^ (seed >>> 0));
  return h / 4_294_967_296;
}

function selectionRandom(seed: number, gridX: number, gridY: number, salt: number): number {
  // 位置のゆらぎとは別の系列にして、抽選どうしも互いに独立させる。
  return coordinateRandom(seed, gridX, gridY, salt + 1_000);
}

/** 格子座標の原点からの距離（光年）。y方向の格子は0.65光年ごと */
function gridRadiusLy(gridX: number, gridY: number): number {
  const scaledY = gridY * 0.65;
  return Math.sqrt(gridX * gridX + scaledY * scaledY);
}

// 原点からの距離ごとの希少度の確率（隠しパラメータ）。間は直線で補い、最後の距離より先は同じ値。
// 300光年でNが、1000光年でRが出なくなり、遠くへ行くほど珍しい天体に出会いやすい。
const RARITY_BY_DISTANCE: readonly { ly: number; chances: readonly [Rarity, number][] }[] = [
  { ly: 0, chances: [['HYPER', 0], ['SSR', 0.0005], ['SS', 0.001], ['SR', 0.015], ['R', 0.16]] },
  { ly: 30, chances: [['HYPER', 0.0002], ['SSR', 0.008], ['SS', 0.01], ['SR', 0.08], ['R', 0.28]] },
  { ly: 100, chances: [['HYPER', 0.001], ['SSR', 0.02], ['SS', 0.03], ['SR', 0.17], ['R', 0.45]] },
  { ly: 300, chances: [['HYPER', 0.003], ['SSR', 0.05], ['SS', 0.08], ['SR', 0.37], ['R', 0.497]] },
  { ly: 1_000, chances: [['HYPER', 0.01], ['SSR', 0.12], ['SS', 0.17], ['SR', 0.7], ['R', 0]] },
];

export function rarityChancesAt(radiusLy: number): readonly [Rarity, number][] {
  const table = RARITY_BY_DISTANCE;
  const last = table[table.length - 1]!;
  if (!(radiusLy < last.ly)) return last.chances;
  let index = 0;
  while (table[index + 1]!.ly <= radiusLy) index += 1;
  const from = table[index]!;
  const to = table[index + 1]!;
  const mix = (radiusLy - from.ly) / (to.ly - from.ly);
  return from.chances.map(([rarity, chance], i) => [rarity, chance + (to.chances[i]![1] - chance) * mix]);
}

function kindAt(seed: number, gridX: number, gridY: number): CelestialKind {
  if (gridX === 0 && gridY === 0) return 'star';
  let pick = selectionRandom(seed, gridX, gridY, 67);
  const chances = rarityChancesAt(gridRadiusLy(gridX, gridY));
  let rarity: Rarity = 'N';
  for (const [candidate, chance] of chances) {
    if (pick < chance) {
      rarity = candidate;
      break;
    }
    pick -= chance;
  }
  const members = CELESTIALS.filter((definition) => definition.rarity === rarity);
  let totalWeight = 0;
  for (const member of members) totalWeight += member.weight;
  let weightedPick = selectionRandom(seed, gridX, gridY, 83) * totalWeight;
  for (const member of members) {
    if (weightedPick < member.weight) return member.kind;
    weightedPick -= member.weight;
  }
  return members[members.length - 1]?.kind ?? 'star';
}

function validCoordinate(gridX: number, gridY: number): boolean {
  return Number.isInteger(gridX) && gridX >= 0 && gridX <= RULES.surveyMaxGridCoordinate
    && Number.isInteger(gridY) && Math.abs(gridY) <= RULES.surveyMaxGridCoordinate;
}

export function getExplorationNode(seed: number, gridX: number, gridY: number): ExplorationNode {
  if (!Number.isInteger(seed) || seed < -2_147_483_648 || seed > 4_294_967_295
    || !validCoordinate(gridX, gridY)) {
    throw new Error('探索座標またはシードが範囲外です');
  }
  const origin = gridX === 0 && gridY === 0;
  const secret = !origin && selectionRandom(seed, gridX, gridY, 101) < 0.3;
  return {
    id: `${gridX},${gridY}`,
    gridX, gridY,
    x: origin ? 0 : gridX * RULES.surveyMapUnitsPerLightYear + (coordinateRandom(seed, gridX, gridY, 11) - 0.5) * 150,
    y: origin ? 0 : gridY * 650 + (coordinateRandom(seed, gridX, gridY, 29) - 0.5) * 180,
    kind: kindAt(seed, gridX, gridY),
    secret,
    // 種類や既存の秘密抽選と別に決め、訪問しても同じ天体の色を変えない。遠方では色違いが出やすい（隠しパラメータ）。
    shiny: secret && selectionRandom(seed, gridX, gridY, 127) < (gridRadiusLy(gridX, gridY) >= RULES.surveyFarLy
      ? RULES.surveyFarShinyChance : RULES.surveyShinyChance),
  };
}

export function createExploration(seed: number): ExplorationState {
  const current = getExplorationNode(seed, 0, 0);
  return {
    seed, current, previous: null, destination: null, flightViaWormhole: false,
    wormholePositions: {}, forcedShinyIds: [], farWormholeShinyUsed: false,
    visitedIds: [current.id], discoveredKinds: [], discoveredNormalKinds: [], discoveredShinyKinds: [],
    points: 0, discoveries: 0, lastDiscovery: null,
    destroyedCount: 0, secretDiscoveries: 0,
    rarityCounts: { N: 0, R: 0, SR: 0, SS: 0, SSR: 0, HYPER: 0 },
    kindCounts: Object.fromEntries(CELESTIALS.map(({ kind }) => [kind, 0])) as Record<CelestialKind, number>,
  };
}

function nodeAt(state: ExplorationState, gridX: number, gridY: number): ExplorationNode {
  const node = getExplorationNode(state.seed, gridX, gridY);
  const position = state.wormholePositions[node.id];
  const shiny = node.shiny || state.forcedShinyIds.includes(node.id);
  return position ? { ...node, ...position, shiny } : { ...node, shiny };
}

/** 遠方（100光年以上）で入るワームホールの出口を、1航海に1回だけ色違いにする（隠しパラメータ） */
function farWormholeShiny(state: ExplorationState): boolean {
  const { current } = state;
  return !state.farWormholeShinyUsed
    && Math.hypot(current.x, current.y) / RULES.surveyMapUnitsPerLightYear >= RULES.surveyFarLy;
}

function wormholeDestination(state: ExplorationState): ExplorationNode | null {
  const { seed, current } = state;
  if (selectionRandom(seed, current.gridX, current.gridY, 149) >= RULES.surveyWormholeChance) return null;
  const distance = Math.sqrt(current.x * current.x + current.y * current.y)
    * RULES.surveyWormholeDistanceMultiplier
    + RULES.surveyWormholeBaseDistanceLy * RULES.surveyMapUnitsPerLightYear;
  const baseX = -Math.floor(-(current.x + distance) / RULES.surveyMapUnitsPerLightYear);
  // 生成済みの未確認天体だけを出口候補にし、種類・秘密・色違いを引き直さない。
  const offsets = [[0, 0], [1, 0], [0, -1], [1, 1], [0, 1], [1, -1]] as const;
  const first = Math.floor(selectionRandom(seed, current.gridX, current.gridY, 163) * offsets.length);
  for (let index = 0; index < offsets.length; index += 1) {
    const [dx, dy] = offsets[modulo(first + index, offsets.length)]!;
    const x = baseX + dx;
    const y = current.gridY + dy;
    if (!validCoordinate(x, y)) continue;
    const node = getExplorationNode(seed, x, y);
    if (!node.secret) continue;
    // 出口は座標ごとに固定。発見後に別の出口を繰り返し引くことはできない。
    if (state.visitedIds.includes(node.id)) return null;
    const deltaY = node.y - current.y;
    // 前方へ「現在の原点距離×2＋10光年」ちょうど移動する位置に出口を置く。
    // yと正体は元の格子の値を保ち、到着後も同じIDの位置として記録する。
    return {
      ...node, x: current.x + Math.sqrt(distance * distance - deltaY * deltaY),
      shiny: node.shiny || farWormholeShiny(state),
    };
  }
  return null;
}

export function getExplorationRoutes(state: ExplorationState): ExplorationRoute[] {
  const routes: ExplorationRoute[] = [];
  const add = (node: ExplorationNode, role: ExplorationRoute['role']): void => {
    if (node.id === state.current.id) return;
    const dx = node.x - state.current.x;
    const dy = node.y - state.current.y;
    const length = Math.sqrt(dx * dx + dy * dy);
    const visited = state.visitedIds.includes(node.id);
    const route: ExplorationRoute = {
      node, role, direction: { x: dx / length, y: dy / length },
      visited, secret: node.secret && !visited,
    };
    const duplicate = routes.findIndex((candidate) => candidate.node.id === node.id);
    if (duplicate < 0) routes.push(route);
    else if (role === 'return') routes[duplicate] = route;
  };
  const addAt = (x: number, y: number, role: ExplorationRoute['role']): void => {
    if (validCoordinate(x, y)) add(nodeAt(state, x, y), role);
  };
  addAt(state.current.gridX + 1, state.current.gridY - 1, 'upper');
  addAt(state.current.gridX + 1, state.current.gridY + 1, 'lower');
  const wormhole = wormholeDestination(state);
  if (wormhole) add(wormhole, 'wormhole');
  if (state.current.gridX > 0) {
    for (const offset of [-1, 1]) {
      const x = state.current.gridX - 1;
      const y = state.current.gridY + offset;
      if (state.visitedIds.includes(`${x},${y}`)) addAt(x, y, 'return');
    }
  }
  if (state.previous) add(state.previous, 'return');
  return routes;
}

export function chooseExplorationRoute(
  state: ExplorationState, direction: { x: number; y: number },
): ExplorationRoute | null {
  if (!Number.isFinite(direction.x) || !Number.isFinite(direction.y)) return null;
  let bestDot = 0;
  let destination: ExplorationRoute | null = null;
  for (const route of getExplorationRoutes(state)) {
    const dot = direction.x * route.direction.x + direction.y * route.direction.y;
    if (dot > bestDot) {
      bestDot = dot;
      destination = route;
    }
  }
  return destination;
}

export function chooseExplorationDestination(
  state: ExplorationState, direction: { x: number; y: number },
): ExplorationNode {
  return chooseExplorationRoute(state, direction)?.node ?? state.current;
}

export function launchExploration(state: ExplorationState, direction: { x: number; y: number }): ExplorationNode {
  const route = chooseExplorationRoute(state, direction);
  const node = route?.node ?? state.current;
  state.flightViaWormhole = route?.role === 'wormhole';
  if (state.flightViaWormhole) {
    // 入力候補の複製元を変更しないよう、記録ごと差し替える。
    state.wormholePositions = { ...state.wormholePositions, [node.id]: { x: node.x, y: node.y } };
    if (farWormholeShiny(state)) {
      state.forcedShinyIds = [...state.forcedShinyIds, node.id];
      state.farWormholeShinyUsed = true;
    }
  }
  state.destination = node;
  return node;
}

export function arriveExploration(state: ExplorationState): ExplorationDiscovery {
  if (!state.destination) throw new Error('到着する天体が設定されていません');
  const node = nodeAt(state, state.destination.gridX, state.destination.gridY);
  const isNewNode = !state.visitedIds.includes(node.id);
  const isNewKind = !state.discoveredKinds.includes(node.kind);
  const definition = CELESTIAL_BY_KIND[node.kind];
  const destroyed = node.kind === 'death-star';
  const secret = isNewNode && node.secret;
  const pointsAwarded = isNewNode && !destroyed ? definition.points : 0;
  if (destroyed) state.destroyedCount += 1;
  else {
    if (node.id !== state.current.id) state.previous = state.current;
    state.current = node;
  }
  state.destination = null;
  if (isNewNode) {
    state.visitedIds.push(node.id);
    state.discoveries += 1;
    state.points += pointsAwarded;
    state.rarityCounts[definition.rarity] += 1;
    state.kindCounts[node.kind] += 1;
    if (secret) state.secretDiscoveries += 1;
  }
  if (isNewKind) state.discoveredKinds.push(node.kind);
  // 到着した見た目だけを登録し、色違いの発見で通常の図鑑を解放しない。
  const appearanceKinds = node.shiny ? state.discoveredShinyKinds : state.discoveredNormalKinds;
  if (!appearanceKinds.includes(node.kind)) appearanceKinds.push(node.kind);
  const discovery = {
    node, isNewNode, isNewKind, pointsAwarded, destroyed, secret,
    viaWormhole: state.flightViaWormhole,
    isNew: isNewNode, points: pointsAwarded,
  };
  state.lastDiscovery = discovery;
  return discovery;
}
