// HYPER の地球。ほかの図柄と違い、あえて写真のように見える写実寄りの絵にする（作者の指定）。
// 見える半球の大陸を手で置いた輪郭（経度・緯度）で持ち、1度ごとの陸地図にしてから雑音で海岸線をにじませる。
// 正射図法の球に光・雲・海の照り返し・大気の縁を重ねて1枚の画像にし、一度だけ作って使い回す。

const DEG = Math.PI / 180;
const SIZE = 256;

type LonLat = readonly [number, number];

// 大陸・島の輪郭（経度, 緯度）。中心を東経18度・北緯12度にした半球（西経95度〜東経110度）だけを書く。
const LAND: readonly (readonly LonLat[])[] = [
  // アフリカ
  [[-5.9, 35.8], [-1, 35.2], [3, 36.8], [10, 37.2], [11, 33.5], [15, 32.3], [20, 30.5], [20.5, 32.7], [25, 31.6],
    [29, 31], [32.3, 31.3], [34.2, 31.2], [32.5, 29.9], [34, 26], [36, 22], [37.4, 18.5], [39, 15.5], [41.5, 13],
    [43.3, 11.5], [44.5, 10.4], [48, 11.2], [51.2, 11.8], [51, 10.4], [49.5, 6], [47, 4], [43, -0.5], [40.5, -2.5],
    [39.3, -5], [39.5, -8], [40.5, -10.5], [40.5, -15], [37, -17.5], [35.5, -21], [35.5, -24], [32.8, -26],
    [32.5, -28.6], [30.5, -31], [27.5, -33.5], [25, -34], [20, -34.8], [18.4, -34], [18, -31.5], [16.5, -28.6],
    [15, -26.5], [14.5, -22.5], [13, -20], [11.8, -17], [12, -13], [13.7, -10.5], [12.5, -6], [11.8, -4], [9.5, -1],
    [9.3, 1], [9.8, 3.5], [8.5, 4.5], [6, 4.3], [4.5, 6.3], [2, 6.3], [-1, 5], [-4, 5.2], [-7.5, 4.4], [-9.5, 5.5],
    [-11.5, 7], [-13.3, 9], [-15, 11], [-16.7, 12.5], [-17.4, 14.7], [-16.5, 16.5], [-16.2, 19.5], [-17, 21],
    [-15, 24], [-13.2, 27.6], [-10, 29.5], [-9.8, 31.5], [-8.5, 33.3], [-6.8, 34.1]],
  // マダガスカル
  [[49.3, -12], [50.5, -15.5], [49.5, -17.5], [48.5, -20.5], [47.2, -24.8], [45.3, -25.5], [43.7, -23.5],
    [43.4, -21.5], [44.3, -19], [44, -17], [46.5, -15.7], [48, -13.5]],
  // ユーラシア（ヨーロッパ・中東・アラビア・インド・東南アジアの西半分・北極海の岸）
  [[-5.6, 36], [-2, 36.7], [0, 38.7], [0.3, 40.3], [3.2, 41.9], [3.2, 43.3], [4.8, 43.4], [7, 43.6], [8.8, 44.4],
    [10.2, 43.9], [10.5, 42.9], [12.3, 41.7], [14, 40.8], [15.7, 40], [15.7, 38], [16.2, 38.5], [17, 39],
    [18.4, 40.1], [17, 40.6], [16, 41.5], [14, 42.6], [12.4, 44.2], [12.3, 45.3], [13.7, 45.6], [15, 44.5],
    [17, 43], [19.4, 41.9], [19.4, 40.4], [21, 38.4], [22.5, 36.5], [23.2, 38], [24, 38.2], [23, 39.4], [24, 40.8],
    [26, 40.8], [26.6, 40.3], [26.2, 39.4], [27.3, 37.4], [28.3, 36.7], [30.5, 36.3], [32.6, 36.1], [36.2, 36.6],
    [36, 35], [35.5, 33.5], [34.9, 32.3], [34.2, 31.2], [34.9, 29.5], [35.5, 27.5], [37, 25], [39, 21.5], [41, 18],
    [42.7, 15.7], [43.3, 12.7], [45, 12.8], [48.5, 14], [52, 15.8], [55, 17], [57, 18.9], [58.5, 20.5],
    [59.8, 22.5], [58.8, 23.6], [56.4, 24.9], [56.3, 26.3], [54, 24.2], [51.6, 24.5], [51.5, 25.8], [50.2, 26.5],
    [48.5, 28.4], [48, 30], [50, 30], [51, 28], [54, 26.8], [56.5, 27.1], [57.3, 25.7], [61.6, 25.2], [66.6, 25.4],
    [67.5, 24], [68.5, 23.2], [70, 21.5], [72.8, 21], [72.8, 19], [73.4, 16], [74.6, 12.8], [76.2, 9.8],
    [77.5, 8.1], [78.2, 9], [79.2, 10.3], [79.9, 12.5], [80.3, 15.5], [82.3, 16.6], [85, 19.5], [87, 21.5],
    [88.5, 22], [90, 22], [91.5, 22.4], [92.3, 20.8], [94.3, 18], [94.5, 16], [97.6, 16.5], [98.5, 13.5],
    [98.3, 10], [98.3, 8], [100.3, 6], [101, 3], [103.5, 1.3], [104.2, 1.4], [103.4, 4.5], [102.3, 6.2],
    [100.5, 7.4], [100, 12.5], [100.9, 13.5], [102.5, 12.2], [105, 10], [106.7, 10.4], [109, 11.5], [109.3, 13.5],
    [108.8, 15.5], [106.5, 18], [106, 19.8], [108, 21.5], [110, 21.3], [110, 73.6], [105, 77.7], [100, 76.5],
    [95, 76], [88, 75.5], [80, 73.5], [72, 72.8], [68, 68.5], [60, 69.8], [55, 68.5], [44, 68.5], [41, 66.5],
    [40.3, 64.5], [37, 63.8], [34.5, 65.5], [33, 66.6], [36.5, 66.5], [41, 67.7], [38, 69.1], [33, 69.4], [31, 70],
    [30, 66], [30, 61], [28, 59.5], [24, 59.4], [23.5, 59], [24.3, 57.8], [23, 57], [21, 57], [21, 56], [21.2, 55.2],
    [19.6, 54.5], [18.5, 54.8], [16, 54.3], [14.2, 53.9], [12, 54.2], [11, 54], [10.6, 57.7], [8.1, 56.8],
    [8.6, 55], [8.7, 53.9], [7, 53.5], [5, 53.4], [4, 51.9], [3, 51.3], [1.6, 50.9], [1.5, 50.1], [0, 49.6],
    [-1.2, 49.4], [-1.6, 48.7], [-4.7, 48.5], [-4.3, 47.8], [-2.5, 47.3], [-1.2, 46.2], [-1.5, 44], [-1.8, 43.4],
    [-4, 43.4], [-7, 43.6], [-8.9, 43.3], [-9.3, 42], [-8.8, 40.5], [-9.4, 39], [-8.8, 37.9], [-9, 37],
    [-7.4, 37.2], [-6.3, 36.8]],
  // スカンジナビア
  [[5, 62], [5, 59], [6.5, 58], [8, 58.1], [10.5, 59.1], [11.5, 58.5], [12.5, 56], [14.3, 55.5], [16, 56.5],
    [16.8, 58.5], [18.5, 59.5], [17.3, 61], [17.5, 62.5], [20.5, 63.8], [22.3, 65.8], [25.3, 65], [24.8, 64],
    [21.5, 62.5], [21.5, 60.8], [23, 60], [26.5, 60.5], [30, 60.5], [29.5, 61.5], [31.5, 62.8], [30, 64], [30, 66],
    [29, 69], [31, 70], [28, 71], [24, 71], [19, 70], [15, 68.5], [13, 67], [11.5, 64.8], [8, 63.3]],
  // グレートブリテン島・アイルランド・アイスランド
  [[-5.7, 50], [-3, 50.6], [1.4, 51.2], [1.7, 52.7], [0.2, 53.5], [-0.2, 54.5], [-1.6, 55.6], [-2, 57.7],
    [-3.4, 58.6], [-5, 58.6], [-6.2, 57.5], [-5.6, 56.3], [-4.9, 55], [-3.1, 54.9], [-3.4, 54.3], [-3, 53.4],
    [-4.6, 53.3], [-4.1, 52.3], [-5.2, 51.7], [-3.2, 51.4], [-4.5, 51.1]],
  [[-6, 52.2], [-6, 53.9], [-5.6, 54.7], [-7.3, 55.3], [-8.5, 54.5], [-10, 54], [-9.5, 52.7], [-10.3, 51.8],
    [-8.5, 51.6]],
  [[-22.5, 63.9], [-24, 65.5], [-22, 66.4], [-18, 66.1], [-14.5, 66.4], [-13.6, 65.1], [-15, 64.2], [-18.7, 63.4]],
  // グリーンランド・スバールバル・ノヴァヤゼムリャ
  [[-73, 78], [-60, 82], [-30, 83.5], [-20, 82], [-18, 77], [-21, 72], [-22, 70], [-26, 68.5], [-32, 68],
    [-38, 65.6], [-42, 62.5], [-44, 60], [-48, 61], [-51, 64], [-53, 66.5], [-54, 70], [-56, 72.5], [-61, 76],
    [-68, 77]],
  [[10, 78], [17, 76.5], [25, 77], [28, 79.5], [20, 80.5], [11, 79.8]],
  [[52, 71.5], [55, 70.5], [57.5, 70.8], [56, 73.5], [60, 75.5], [69, 77], [62, 76.8], [55, 75.5], [52.5, 73]],
  // スリランカ・スマトラ・ボルネオの西
  [[79.8, 9.8], [81.2, 8.5], [81.8, 7], [80.6, 5.9], [79.8, 7.5]],
  [[95.3, 5.6], [98, 4], [103.8, -1], [106, -3.2], [105.9, -5.8], [104.5, -5.8], [102, -4], [100.3, -0.8],
    [98.6, 1.7]],
  [[108.9, 1.2], [110, 1.9], [110, -3], [109.8, -1]],
  // 南アメリカ
  [[-72, 12], [-71.3, 11], [-68, 10.6], [-64, 10.6], [-61.5, 10.5], [-60, 8.5], [-57, 6], [-53, 5.5], [-51, 4],
    [-50, 1.8], [-48.5, -1], [-44.5, -2.5], [-41, -3], [-38.5, -3.8], [-35.3, -5.3], [-34.8, -7.5], [-35.5, -9.5],
    [-37.5, -12.5], [-39, -15], [-39.2, -18], [-40.5, -20.5], [-42, -23], [-44.5, -23.3], [-47.5, -25],
    [-48.6, -28], [-50.5, -31], [-53, -33.8], [-55, -35], [-57.5, -35], [-57, -37.5], [-58.5, -38.7], [-62, -39],
    [-62.3, -40.8], [-65, -42], [-63.8, -42.8], [-65, -45], [-67.5, -46.5], [-66, -48], [-68.3, -50],
    [-68.4, -52.3], [-69.5, -52.5], [-68.5, -54.5], [-74, -52], [-75.5, -48], [-74, -43], [-73.5, -37],
    [-71.6, -32], [-71.4, -28], [-70.4, -23], [-70.3, -18.5], [-72, -17], [-76, -14], [-77.2, -12], [-79, -8],
    [-81.2, -6], [-80.9, -2.5], [-80, 0], [-79.5, 1.5], [-77.8, 4], [-77.5, 7], [-79.5, 9.3], [-77, 8.8],
    [-76, 9.5], [-75.5, 10.6]],
  // 北アメリカの東岸
  [[-81, 25], [-80, 27], [-81.5, 30.7], [-79, 33.5], [-76, 35.5], [-75.5, 38], [-74, 40.6], [-70, 41.5],
    [-70, 43.7], [-66, 44.8], [-64, 45.3], [-61, 45.5], [-61.5, 47], [-64.5, 48.5], [-66, 49.2], [-59.5, 50.4],
    [-56, 51.6], [-55.7, 53], [-58, 54.5], [-61, 56], [-64, 59], [-65, 60.3], [-70, 60], [-78, 62.5], [-95, 62],
    [-95, 29.5], [-89, 30.2], [-84, 30], [-82.7, 27.5]],
  // 南極大陸
  [[-180, -90], [180, -90], [180, -70], [60, -67], [40, -69], [10, -70], [-10, -71], [-30, -76], [-45, -78],
    [-60, -74], [-62, -66], [-57, -63.3], [-60, -64], [-65, -67], [-70, -71], [-80, -73], [-100, -74], [-180, -77]],
];

// 陸の中の海（輪郭から抜く）
const INLAND_SEA: readonly (readonly LonLat[])[] = [
  // 黒海
  [[28, 41.2], [28.6, 43.4], [28.7, 44.8], [30.5, 46.5], [32, 46.4], [33.5, 44.5], [35.5, 45.2], [37, 45.3],
    [38.2, 47], [39.5, 47.2], [37.8, 44.6], [41.6, 41.5], [40, 41], [36.5, 41.3], [34, 42], [31, 41.1]],
  // カスピ海
  [[47, 44.8], [49, 46.5], [51.2, 47], [53, 46.8], [53.2, 45.3], [51.3, 44.5], [51, 42.5], [52.8, 41.5],
    [53.9, 39], [53.9, 37.3], [51, 36.7], [49, 37.6], [49.5, 40.3], [47.6, 43]],
];

// 1度ごとの陸地図（西経100度〜東経120度・南緯90度〜北緯90度）
const MAP_WEST = -100;
const MAP_WIDTH = 221;
const MAP_HEIGHT = 181;
let landMap: Uint8Array | null = null;

/** 輪郭を1度ごとの行で塗りつぶす（行ごとに辺との交点を求め、交点の間を塗る） */
function buildLandMap(): Uint8Array {
  const map = new Uint8Array(MAP_WIDTH * MAP_HEIGHT);
  const fill = (polygon: readonly LonLat[], value: number): void => {
    for (let y = 0; y < MAP_HEIGHT; y += 1) {
      const lat = 90 - y;
      const crossings: number[] = [];
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i, i += 1) {
        const [xi, yi] = polygon[i]!;
        const [xj, yj] = polygon[j]!;
        if ((yi > lat) !== (yj > lat)) crossings.push(((xj - xi) * (lat - yi)) / (yj - yi) + xi);
      }
      crossings.sort((a, b) => a - b);
      for (let k = 0; k + 1 < crossings.length; k += 2) {
        const from = Math.max(0, Math.ceil(crossings[k]! - MAP_WEST));
        const to = Math.min(MAP_WIDTH - 1, Math.floor(crossings[k + 1]! - MAP_WEST));
        for (let x = from; x <= to; x += 1) map[y * MAP_WIDTH + x] = value;
      }
    }
  };
  for (const polygon of LAND) fill(polygon, 1);
  for (const polygon of INLAND_SEA) fill(polygon, 0);
  return map;
}

function mapAt(x: number, y: number): number {
  const map = landMap!;
  const cx = Math.max(0, Math.min(MAP_WIDTH - 1, x));
  const cy = Math.max(0, Math.min(MAP_HEIGHT - 1, y));
  return map[cy * MAP_WIDTH + cx]!;
}

function hash(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 374_761_393) ^ Math.imul(y | 0, 668_265_263) ^ Math.imul(seed, 2_147_483_647);
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
}

function valueNoise(x: number, y: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = hash(xi, yi, seed);
  const b = hash(xi + 1, yi, seed);
  const c = hash(xi, yi + 1, seed);
  const d = hash(xi + 1, yi + 1, seed);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}

function fbm(x: number, y: number, seed: number, octaves = 5): number {
  let sum = 0;
  let amplitude = 0.5;
  let frequency = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += valueNoise(x * frequency, y * frequency, seed + i * 17) * amplitude;
    amplitude *= 0.5;
    frequency *= 2.03;
  }
  return sum;
}

/** 陸らしさ（0〜1）。1度ごとの陸地図を滑らかに補い、位置を少し雑音でゆがめて海岸線を自然にする */
function landAmount(lat: number, lon: number): number {
  landMap ??= buildLandMap();
  const warpLat = lat + (fbm(lon * 0.15, lat * 0.15, 3, 3) - 0.5) * 1.6;
  const warpLon = lon + (fbm(lon * 0.15, lat * 0.15, 7, 3) - 0.5) * 1.6;
  const gx = warpLon - MAP_WEST;
  const gy = 90 - warpLat;
  const x0 = Math.floor(gx);
  const y0 = Math.floor(gy);
  const tx = gx - x0;
  const ty = gy - y0;
  const top = mapAt(x0, y0) + (mapAt(x0 + 1, y0) - mapAt(x0, y0)) * tx;
  const bottom = mapAt(x0, y0 + 1) + (mapAt(x0 + 1, y0 + 1) - mapAt(x0, y0 + 1)) * tx;
  return top + (bottom - top) * ty + (fbm(lon * 0.5, lat * 0.5, 13, 3) - 0.5) * 0.2;
}


type Rgb = readonly [number, number, number];

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  const k = Math.max(0, Math.min(1, t));
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
}

function landColor(lat: number, lon: number, inverted: boolean): Rgb {
  const detail = fbm(lon * 0.25, lat * 0.25, 9);
  const absLat = Math.abs(lat);
  const forest: Rgb = [38, 74, 34];
  const green: Rgb = [74, 98, 48];
  const savanna: Rgb = [132, 120, 70];
  const desert: Rgb = [196, 162, 108];
  const tundra: Rgb = [110, 104, 88];
  // 乾燥帯（サハラ・アラビア・南部アフリカの内陸）
  const smooth = (value: number, edge: number): number => Math.max(0, Math.min(1, value / edge));
  const sahara = smooth(1 - Math.abs(lat - 23) / 11, 0.4) * smooth(lon + 18, 6) * smooth(62 - lon, 6);
  const kalahari = 0.6 * smooth(1 - Math.abs(lat + 24) / 7, 0.5) * smooth(1 - Math.abs(lon - 20) / 8, 0.5);
  // 色違い（海と陸が逆）は本物の砂漠の場所が海になるので、緯度20度あたりの帯に砂漠を置く
  const band = smooth(1 - Math.abs(Math.abs(lat) - 22) / 11, 0.5) * (0.55 + fbm(lon * 0.05, lat * 0.05, 31, 3) * 0.9);
  const dry = inverted ? band : Math.max(sahara, kalahari);
  let color: Rgb = absLat < 8 ? forest : absLat < 16 ? mix(forest, savanna, (absLat - 8) / 8) : green;
  if (absLat > 52) color = mix(green, tundra, (absLat - 52) / 14);
  color = mix(color, desert, dry * 1.3 + (detail - 0.5) * 0.4);
  return mix(color, [detail * 120, detail * 110, detail * 90], 0.18);
}

/** inverted のときは海と陸を入れ替える（色違いの地球。色はそのまま：元の陸が青い海、元の海が緑と砂色の陸になる） */
function render(inverted: boolean): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;
  const image = ctx.createImageData(SIZE, SIZE);
  const center = SIZE / 2;
  const radius = SIZE * 0.42;
  const lat0 = 12 * DEG;
  const lon0 = 18 * DEG;
  // 光は左上の手前から
  const light = [-0.55, -0.45, 0.7];
  const lightLength = Math.hypot(light[0]!, light[1]!, light[2]!);
  const L = light.map((v) => v / lightLength);
  for (let py = 0; py < SIZE; py += 1) {
    for (let px = 0; px < SIZE; px += 1) {
      const u = (px + 0.5 - center) / radius;
      const v = (py + 0.5 - center) / radius;
      const rho = Math.hypot(u, v);
      const offset = (py * SIZE + px) * 4;
      if (rho > 1.12) continue;
      if (rho > 1) {
        // 大気の縁の光
        const t = 1 - (rho - 1) / 0.12;
        const lit = Math.max(0.15, (-(u * L[0]!) - (v * L[1]!)) / rho * 0.6 + 0.55);
        image.data[offset] = 90; image.data[offset + 1] = 160; image.data[offset + 2] = 255;
        image.data[offset + 3] = Math.round(255 * t * t * 0.55 * lit);
        continue;
      }
      const z = Math.sqrt(1 - rho * rho);
      const c = Math.asin(Math.min(1, rho));
      const x = u;
      const y = -v;
      const lat = rho === 0 ? lat0 : Math.asin(Math.cos(c) * Math.sin(lat0) + (y * Math.sin(c) * Math.cos(lat0)) / rho);
      const lon = lon0 + Math.atan2(x * Math.sin(c), rho * Math.cos(c) * Math.cos(lat0) - y * Math.sin(c) * Math.sin(lat0));
      const latD = lat / DEG;
      let lonD = lon / DEG;
      if (lonD > 180) lonD -= 360;
      const land = inverted ? 1 - landAmount(latD, lonD) : landAmount(latD, lonD);
      const absLat = Math.abs(latD);
      let color: Rgb;
      let water = false;
      if (absLat > 66 + fbm(lonD * 0.1, latD * 0.1, 21) * 8 && (latD < 0 || land > 0.45)) color = [236, 241, 246];
      else if (land > 0.5) color = landColor(latD, lonD, inverted);
      else {
        water = true;
        const shallow = Math.max(0, (land - 0.25) / 0.25);
        color = mix([8, 30, 74], [26, 84, 140], shallow * 0.8 + fbm(lonD * 0.2, latD * 0.2, 5) * 0.15);
      }
      // 雲：熱帯の帯と中緯度の渦
      const swirl = fbm(lonD * 0.06 + Math.sin(latD * 0.08) * 1.4, latD * 0.11, 41, 5);
      const band = Math.exp(-((latD - 6) ** 2) / 60) * 0.18 + Math.exp(-((absLat - 50) ** 2) / 120) * 0.16;
      const cloud = Math.max(0, Math.min(1, (swirl + band - 0.52) * 3.2));
      color = mix(color, [248, 250, 252], cloud * 0.92);
      // 光と影（なだらかな昼夜の境目）、海の照り返し
      const nx = u;
      const ny = v;
      const nz = z;
      const diffuse = nx * L[0]! + ny * L[1]! + nz * L[2]!;
      const shade = Math.max(0.05, Math.min(1, diffuse * 1.1 + 0.2));
      let r = color[0] * shade;
      let g = color[1] * shade;
      let b = color[2] * shade;
      if (water && cloud < 0.4) {
        const hx = L[0]!;
        const hy = L[1]!;
        const hz = L[2]! + 1;
        const hl = Math.hypot(hx, hy, hz);
        const spec = Math.max(0, (nx * hx + ny * hy + nz * hz) / hl) ** 60 * (1 - cloud);
        r += spec * 180; g += spec * 190; b += spec * 200;
      }
      // 縁は大気で青く霞む
      const haze = Math.pow(1 - z, 2.2) * 0.7;
      r = r * (1 - haze) + 110 * haze * shade;
      g = g * (1 - haze) + 170 * haze * shade;
      b = b * (1 - haze) + 255 * haze * shade;
      image.data[offset] = Math.min(255, r);
      image.data[offset + 1] = Math.min(255, g);
      image.data[offset + 2] = Math.min(255, b);
      image.data[offset + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

const cached = new Map<boolean, HTMLCanvasElement>();

/** 本体半径1の座標系に地球を描く */
export function drawEarth(ctx: CanvasRenderingContext2D, inverted = false): void {
  let image = cached.get(inverted);
  if (!image) { image = render(inverted); cached.set(inverted, image); }
  const extent = SIZE / (SIZE * 0.42);
  ctx.drawImage(image, -extent / 2, -extent / 2, extent, extent);
}
