// この端末に保存する表示専用の記録と天体図鑑を整える。
// 保存先への書き込みは呼び出し元に任せ、ゲームの点数計算には使わない。
import { CELESTIALS, type CelestialKind } from '../config/celestials';

export interface GameRecords {
  v: 3;
  deep: number[];
  survey: number[];
  catalog: CelestialKind[];
  shinyCatalog: CelestialKind[];
}

export interface SavedGameRecords {
  v: 3;
  deep: number[];
  survey: number[];
  catalog: number[];
  shiny: number;
  /** 51種類目以降の色違い（shiny の続き。安全な整数に収めるため分ける） */
  shiny2?: number;
}

export const RECORD_LIMIT = 10;
const KNOWN_KINDS = new Set<CelestialKind>(CELESTIALS.map(({ kind }) => kind));
// 定義の並びを変えても保存番号は変えない。先頭20種は旧色違いデータのビット位置と共通。
const CATALOG_SAVE_ORDER: readonly CelestialKind[] = [
  'star', 'brown-dwarf', 'blue-star', 'ring-star', 'sunflower-star',
  'white-dwarf', 'cat-star', 'triangle-star', 'square-star', 'red-giant',
  'american-star', 'donut-star', 'death-star', 'neutron-star', 'cyber-star',
  'mutant-star', 'crystal-star', 'kero-star', 'black-hole', 'rainbow-star',
  'red-dwarf', 'orange-star', 'ice-planet', 'ocean-planet', 'dune-planet',
  'comet', 'binary-star', 'snowman-comet', 'gear-star', 'honeycomb-star',
  'rabbit-moon', 'jellyfish-star', 'ribbon-star', 'marble-planet', 'lava-planet',
  'thunder-planet', 'planetary-nebula', 'pixel-star', 'mobius-star', 'music-box-star',
  'octopus-star', 'triple-star', 'steampunk-star', 'chandelier-star', 'hourglass-star',
  'space-whale', 'star-eater', 'white-hole', 'genesis-egg', 'dyson-sphere',
  'gas-giant', 'rocky-moon', 'asteroid', 'dust-cloud', 'ringed-planet',
  'forest-planet', 'candy-planet', 'pudding-star', 'cloud-planet', 'meteor',
  'polka-planet', 'star-cluster', 'crescent-moon', 'bubble-planet', 'aurora-planet',
  'origami-star', 'ufo-star', 'sun', 'solar-system', 'earth',
];
/** 色違いのビットを1つの数に詰める数。50を超える分は shiny2 に入れる */
const SHINY_BITS = 50;

function ownValue(value: object, key: string): unknown {
  // 設定に含まれていない継承プロパティやアクセサーを取り込まない。
  return Object.getOwnPropertyDescriptor(value, key)?.value;
}

function isScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function readScores(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  const scores: number[] = [];
  for (const entry of value) {
    if (!isScore(entry)) continue;
    // 読み込み途中も上位10件だけを保持し、大きな設定の複製を避ける。
    const score = entry === 0 ? 0 : entry;
    let index = 0;
    while (index < scores.length && scores[index] >= score) index += 1;
    if (index >= RECORD_LIMIT) continue;
    scores.splice(index, 0, score);
    if (scores.length > RECORD_LIMIT) scores.pop();
  }
  return scores;
}

function readKinds(value: unknown, migrateTetrahedron = false, compact = false): CelestialKind[] {
  if (!Array.isArray(value)) return [];
  // 旧文字列配列に混じっていた不正な数値を、新しい発見番号として読み替えない。
  const indexedValues = compact && value.every((entry) => typeof entry === 'number');
  const kinds: CelestialKind[] = [];
  for (const saved of value) {
    const indexed = indexedValues && typeof saved === 'number' && Number.isInteger(saved)
      ? CATALOG_SAVE_ORDER[saved] : saved;
    const entry = migrateTetrahedron && indexed === 'square-star' ? 'triangle-star' : indexed;
    if (typeof entry !== 'string' || !KNOWN_KINDS.has(entry as CelestialKind)) continue;
    const kind = entry as CelestialKind;
    if (!kinds.includes(kind)) kinds.push(kind);
    if (kinds.length === KNOWN_KINDS.size) break;
  }
  return kinds;
}

export function readRecords(value: unknown): GameRecords {
  const empty: GameRecords = { v: 3, deep: [], survey: [], catalog: [], shinyCatalog: [] };
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return empty;
  const version = ownValue(value, 'v');
  if (version !== 1 && version !== 2 && version !== 3) return empty;
  return {
    v: 3,
    // 後方射出でも加速できた旧深宇宙スコアは、deep-v2へ混ぜない。
    deep: version === 3 ? readScores(ownValue(value, 'deep')) : [],
    // 180秒の旧探索スコアは、120秒・可変飛行の新しい記録に混ぜない。
    survey: version === 1 ? [] : readScores(ownValue(value, 'survey')),
    catalog: readKinds(ownValue(value, 'catalog'), version === 1, version === 3),
    shinyCatalog: version === 3 ? readShinyKinds(value) : [],
  };
}

function readShinyKinds(value: object): CelestialKind[] {
  const runtime = ownValue(value, 'shinyCatalog');
  if (Array.isArray(runtime)) {
    const kinds = readKinds(runtime);
    return CATALOG_SAVE_ORDER.filter((kind) => kinds.includes(kind));
  }
  const bits = (key: string, size: number): number => {
    const saved = ownValue(value, key);
    return typeof saved === 'number' && Number.isSafeInteger(saved) && saved >= 0 && saved < 2 ** size ? saved : 0;
  };
  const first = bits('shiny', SHINY_BITS);
  const second = bits('shiny2', CATALOG_SAVE_ORDER.length - SHINY_BITS);
  // ビット演算は32bitへ切り詰めるため、正確な整数の除算を使う。
  return CATALOG_SAVE_ORDER.filter((_, index) => (index < SHINY_BITS
    ? Math.floor(first / (2 ** index)) : Math.floor(second / (2 ** (index - SHINY_BITS)))) % 2 === 1);
}

/** 通常は固定番号、色違いは50bitずつの整数に畳み、全140種とスコアを1KB以内に収める。 */
export function serializeRecords(records: GameRecords): SavedGameRecords {
  const clean = readRecords(records);
  let shiny = 0;
  let shiny2 = 0;
  CATALOG_SAVE_ORDER.forEach((kind, index) => {
    if (!clean.shinyCatalog.includes(kind)) return;
    if (index < SHINY_BITS) shiny += 2 ** index;
    else shiny2 += 2 ** (index - SHINY_BITS);
  });
  const catalog = clean.catalog.map((kind) => CATALOG_SAVE_ORDER.indexOf(kind));
  return { v: 3, deep: clean.deep, survey: clean.survey, catalog, shiny, ...(shiny2 ? { shiny2 } : {}) };
}

export function addRecord(records: GameRecords, mode: 'deep' | 'survey', score: number): GameRecords {
  const next = readRecords(records);
  if ((mode === 'deep' || mode === 'survey') && isScore(score)) {
    next[mode] = readScores([...next[mode], score]);
  }
  return next;
}

export function unlockKinds(
  records: GameRecords,
  kinds: readonly CelestialKind[],
  shinyKinds: readonly CelestialKind[] = [],
): GameRecords {
  const next = readRecords(records);
  next.catalog = readKinds([...next.catalog, ...readKinds(kinds)]);
  next.shinyCatalog = readShinyKinds({ shinyCatalog: [...next.shinyCatalog, ...readKinds(shinyKinds)] });
  return next;
}
