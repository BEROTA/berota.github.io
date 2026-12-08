// 探索する七十種類の天体を、ゲーム画面と図鑑で共通の図柄として描く。
// 天体の図柄は平面の絵としてキャッシュし、中性子星の光だけを描画時刻から変える。
import type { CelestialKind } from '../config/celestials';
import { drawExoticCelestial } from './celestial-exotic';
import { drawNaturalCelestial } from './celestial-natural';
import { drawFantasyCelestial } from './celestial-fantasy';
import { drawExtraCelestial } from './celestial-extra';
import { drawEarth } from './celestial-earth';
import { recolorCelestial, SHINY_PALETTES } from './celestial-palette';

const TAU = Math.PI * 2;
const SPRITE_SIZE = 512;
const SPRITE_RADIUS = 112;
const MAX_CACHED_SPRITES = 32;
const sprites = new Map<string, HTMLCanvasElement>();

function circle(ctx: CanvasRenderingContext2D, radius: number): void {
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, TAU);
}

function glow(ctx: CanvasRenderingContext2D, color: string, strength: number, radius: number): void {
  const gradient = ctx.createRadialGradient(0, 0, 0.2, 0, 0, radius);
  gradient.addColorStop(0, `rgba(${color},${strength})`);
  gradient.addColorStop(0.4, `rgba(${color},${strength * 0.35})`);
  gradient.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = gradient;
  circle(ctx, radius);
  ctx.fill();
}

function sphere(ctx: CanvasRenderingContext2D, radius: number, colors: readonly string[]): void {
  const gradient = ctx.createRadialGradient(-radius * 0.26, -radius * 0.32, radius * 0.04,
    radius * 0.14, radius * 0.18, radius * 1.2);
  colors.forEach((color, index) => gradient.addColorStop(index / (colors.length - 1), color));
  ctx.fillStyle = gradient;
  circle(ctx, radius);
  ctx.fill();
}

function drawStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '255,178,75', 0.47, 2.2);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,204,117,0.2)';
  ctx.lineWidth = 0.025;
  for (let i = 0; i < 18; i += 1) {
    const angle = i * TAU / 18;
    const radius = 1.15 + (i % 3) * 0.09;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * 0.9, Math.sin(angle) * 0.9);
    ctx.quadraticCurveTo(Math.cos(angle + 0.12) * radius,
      Math.sin(angle + 0.12) * radius, Math.cos(angle + 0.19) * 0.94,
      Math.sin(angle + 0.19) * 0.94);
    ctx.stroke();
  }
  sphere(ctx, 0.94, ['#fffde2', '#ffe49a', '#f4b258', '#b7562c']);
  circle(ctx, 0.94);
  ctx.clip();
  ctx.strokeStyle = 'rgba(255,251,212,0.16)';
  ctx.lineWidth = 0.035;
  for (let i = 0; i < 14; i += 1) {
    const y = -1.05 + i * 0.16;
    ctx.beginPath();
    ctx.moveTo(-1.1, y);
    ctx.bezierCurveTo(-0.4, y - 0.2, 0.4, y + 0.2, 1.1, y - 0.04);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(255,251,211,0.66)';
  ctx.lineWidth = 0.015;
  ctx.beginPath();
  ctx.arc(0, 0, 0.94, Math.PI * 1.03, Math.PI * 1.92);
  ctx.stroke();
}

function drawWhiteDwarf(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '174,215,255', 0.48, 2.03);
  ctx.save();
  ctx.rotate(0.16);
  const rays = ctx.createRadialGradient(0, 0, 0.3, 0, 0, 1.85);
  rays.addColorStop(0, 'rgba(247,252,255,0.88)');
  rays.addColorStop(0.55, 'rgba(177,222,255,0.28)');
  rays.addColorStop(1, 'rgba(177,222,255,0)');
  ctx.fillStyle = rays;
  ctx.beginPath();
  ctx.moveTo(0, -1.85);
  ctx.lineTo(0.1, -0.11);
  ctx.lineTo(1.65, 0);
  ctx.lineTo(0.1, 0.11);
  ctx.lineTo(0, 1.85);
  ctx.lineTo(-0.1, 0.11);
  ctx.lineTo(-1.65, 0);
  ctx.lineTo(-0.1, -0.11);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
  sphere(ctx, 0.64, ['#ffffff', '#f7fbff', '#c1e1fa', '#6892c1']);
  ctx.strokeStyle = 'rgba(218,242,255,0.65)';
  ctx.lineWidth = 0.025;
  circle(ctx, 0.69);
  ctx.stroke();
}

function drawBlueStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '77,159,255', 0.5, 2.2);
  ctx.save();
  ctx.strokeStyle = 'rgba(102,210,255,0.32)';
  ctx.lineWidth = 0.035;
  for (let i = 0; i < 12; i += 1) {
    ctx.rotate(TAU / 12);
    ctx.beginPath();
    ctx.moveTo(0.83, -0.21);
    ctx.bezierCurveTo(1.32, -0.28, 1.5, 0.14, 0.92, 0.18);
    ctx.stroke();
  }
  sphere(ctx, 0.98, ['#efffff', '#9ceaff', '#348fdd', '#214595']);
  circle(ctx, 0.98);
  ctx.clip();
  ctx.strokeStyle = 'rgba(225,254,255,0.18)';
  ctx.lineWidth = 0.045;
  for (let i = 0; i < 7; i += 1) {
    ctx.beginPath();
    ctx.ellipse(-0.24, 0, 0.28 + i * 0.16, 0.85 + i * 0.07, -0.5, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
}

function drawRingStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '145,230,211', 0.23, 2.1);
  ctx.save();
  ctx.rotate(-0.44);
  const ring = (front: boolean) => {
    for (let i = 0; i < 7; i += 1) {
      const radius = 1.16 + i * 0.075;
      ctx.strokeStyle = i % 2 === 0 ? 'rgba(244,224,162,0.8)' : 'rgba(134,209,205,0.55)';
      ctx.lineWidth = i === 3 ? 0.065 : 0.035;
      ctx.beginPath();
      ctx.ellipse(0, 0, radius, radius * 0.37, 0, 0, front ? Math.PI : TAU);
      ctx.stroke();
    }
  };
  ring(false);
  sphere(ctx, 0.8, ['#eaffda', '#b1dcbf', '#66a5a0', '#346277']);
  ctx.save();
  circle(ctx, 0.8);
  ctx.clip();
  ctx.lineWidth = 0.07;
  ctx.strokeStyle = 'rgba(241,246,196,0.2)';
  for (let i = 0; i < 5; i += 1) {
    ctx.beginPath();
    ctx.ellipse(0, -0.52 + i * 0.22, 0.92, 0.2, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
  ring(true);
  ctx.restore();
}

function drawSunflowerStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '255,182,48', 0.3, 2.05);
  ctx.save();
  for (let i = 0; i < 16; i += 1) {
    ctx.save();
    ctx.rotate(i * TAU / 16);
    const petal = ctx.createLinearGradient(0.33, 0, 1.4, 0);
    petal.addColorStop(0, '#c76d20');
    petal.addColorStop(0.48, i % 2 === 0 ? '#ffe374' : '#ffd049');
    petal.addColorStop(1, '#eaaa2e');
    ctx.fillStyle = petal;
    ctx.beginPath();
    ctx.moveTo(0.35, 0);
    ctx.bezierCurveTo(0.68, -0.3, 1.14, -0.23, 1.4, 0);
    ctx.bezierCurveTo(1.14, 0.23, 0.68, 0.3, 0.35, 0);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,242,168,0.45)';
    ctx.lineWidth = 0.018;
    ctx.beginPath();
    ctx.moveTo(0.6, 0);
    ctx.lineTo(1.24, 0);
    ctx.stroke();
    ctx.restore();
  }
  sphere(ctx, 0.61, ['#bb7844', '#7b4b2c', '#4a2f28']);
  ctx.fillStyle = '#dfad69';
  for (let i = 0; i < 45; i += 1) {
    const angle = i * 2.399963;
    const radius = Math.sqrt(i / 45) * 0.52;
    ctx.beginPath();
    ctx.arc(Math.cos(angle) * radius, Math.sin(angle) * radius, 0.026, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawRedGiant(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '255,76,46', 0.45, 2.2);
  ctx.save();
  ctx.strokeStyle = 'rgba(255,132,72,0.4)';
  ctx.lineWidth = 0.04;
  for (let i = 0; i < 5; i += 1) {
    ctx.rotate(TAU / 5);
    ctx.beginPath();
    ctx.moveTo(0.87, -0.36);
    ctx.bezierCurveTo(1.49, -0.5, 1.58, 0.28, 0.99, 0.28);
    ctx.stroke();
  }
  sphere(ctx, 1.13, ['#ffd095', '#ed7950', '#ba3c35', '#6a2131']);
  circle(ctx, 1.13);
  ctx.clip();
  for (let i = 0; i < 19; i += 1) {
    const angle = i * 2.399963;
    const radius = Math.sqrt(i / 19) * 1.04;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,180,112,0.17)' : 'rgba(98,23,34,0.14)';
    ctx.beginPath();
    ctx.ellipse(Math.cos(angle) * radius, Math.sin(angle) * radius,
      0.18 + (i % 3) * 0.04, 0.14, angle, 0, TAU);
    ctx.fill();
  }
  ctx.restore();
}

function drawNeutronSurface(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '93,191,255', 0.4, 1.8);
  ctx.save();
  ctx.rotate(-0.5);
  ctx.strokeStyle = 'rgba(100,218,255,0.28)';
  ctx.lineWidth = 0.015;
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath();
    ctx.ellipse(0, 0, 0.9 + i * 0.18, 0.27 + i * 0.14, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.restore();
  sphere(ctx, 0.47, ['#ffffff', '#dcfcff', '#66d3ff', '#205eb0']);
  ctx.strokeStyle = 'rgba(187,247,255,0.7)';
  ctx.lineWidth = 0.025;
  circle(ctx, 0.51);
  ctx.stroke();
}

function drawNeutronJets(ctx: CanvasRenderingContext2D, pulse: number, shiny: boolean): void {
  ctx.save();
  ctx.rotate(-0.5);
  const gradient = ctx.createLinearGradient(0, -2.15, 0, 2.15);
  const color = shiny ? '255,132,200' : '104,213,255';
  const light = shiny ? '255,242,255' : '226,255,255';
  gradient.addColorStop(0, `rgba(${color},0)`);
  gradient.addColorStop(0.3, `rgba(${color},${0.3 * pulse})`);
  gradient.addColorStop(0.5, `rgba(${light},${0.92 * pulse})`);
  gradient.addColorStop(0.7, `rgba(${color},${0.3 * pulse})`);
  gradient.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = gradient;
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(-0.075, side * 0.12);
    ctx.lineTo(-0.26, side * 2.15);
    ctx.lineTo(0.26, side * 2.15);
    ctx.lineTo(0.075, side * 0.12);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = gradient;
  ctx.lineWidth = 0.038;
  ctx.beginPath();
  ctx.moveTo(0, -2.15);
  ctx.lineTo(0, 2.15);
  ctx.stroke();
  ctx.restore();
}

function drawBlackHole(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '236,110,55', 0.19, 2.1);
  ctx.save();
  ctx.rotate(-0.24);
  // 奥の降着円盤を描いたあと、事象の地平面で隠し、手前の半周を重ねる。
  for (let i = 12; i >= 0; i -= 1) {
    const radius = 0.83 + i * 0.065;
    ctx.strokeStyle = `rgba(255,${130 + i * 6},${66 + i * 4},${0.11 + (12 - i) * 0.021})`;
    ctx.lineWidth = 0.035;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius, radius * 0.35, 0, 0, TAU);
    ctx.stroke();
  }
  ctx.fillStyle = '#01040a';
  circle(ctx, 0.7);
  ctx.fill();
  ctx.strokeStyle = '#ffcf89';
  ctx.lineWidth = 0.027;
  circle(ctx, 0.728);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,249,210,0.82)';
  ctx.lineWidth = 0.017;
  ctx.beginPath();
  ctx.arc(0, 0, 0.745, Math.PI * 1.03, Math.PI * 1.92);
  ctx.stroke();
  for (let i = 0; i < 11; i += 1) {
    const radius = 0.83 + i * 0.07;
    ctx.strokeStyle = i < 3 ? 'rgba(255,234,179,0.78)' : `rgba(255,167,84,${0.58 - i * 0.037})`;
    ctx.lineWidth = 0.028;
    ctx.beginPath();
    ctx.ellipse(0, 0, radius, radius * 0.35, 0, 0, Math.PI);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBrownDwarf(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '171,83,42', 0.2, 1.8);
  sphere(ctx, 0.93, ['#bb8258', '#965331', '#603321', '#281b1d']);
  ctx.save();
  circle(ctx, 0.93);
  ctx.clip();
  ctx.lineWidth = 0.12;
  for (let i = 0; i < 6; i += 1) {
    const y = -0.8 + i * 0.29;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(222,151,82,0.17)' : 'rgba(48,23,25,0.25)';
    ctx.beginPath();
    ctx.moveTo(-1.1, y);
    ctx.bezierCurveTo(-0.4, y + 0.23, 0.45, y - 0.13, 1.1, y + 0.06);
    ctx.stroke();
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(222,163,108,0.45)';
  ctx.lineWidth = 0.02;
  ctx.beginPath();
  ctx.arc(0, 0, 0.93, Math.PI * 1.05, Math.PI * 1.85);
  ctx.stroke();
}

function drawCatStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '255,188,153', 0.27, 2.1);
  ctx.save();
  ctx.strokeStyle = '#efbb87';
  ctx.lineWidth = 0.15;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(0.62, 0.65);
  ctx.bezierCurveTo(1.36, 0.87, 1.64, -0.12, 1.21, -0.28);
  ctx.bezierCurveTo(0.98, -0.37, 0.95, -0.04, 1.12, -0.01);
  ctx.stroke();
  ctx.restore();
  const fur = ctx.createLinearGradient(-0.55, -0.9, 0.65, 1);
  fur.addColorStop(0, '#fff1d1');
  fur.addColorStop(0.5, '#f6c78f');
  fur.addColorStop(1, '#bb785c');
  ctx.fillStyle = fur;
  ctx.strokeStyle = 'rgba(255,236,199,0.7)';
  ctx.lineWidth = 0.022;
  ctx.beginPath();
  ctx.moveTo(-0.78, -0.25);
  ctx.lineTo(-0.88, -1.09);
  ctx.quadraticCurveTo(-0.54, -0.98, -0.35, -0.64);
  ctx.quadraticCurveTo(0, -0.76, 0.35, -0.64);
  ctx.quadraticCurveTo(0.54, -0.98, 0.88, -1.09);
  ctx.lineTo(0.78, -0.25);
  ctx.bezierCurveTo(1.13, 0.3, 0.8, 0.86, 0, 0.94);
  ctx.bezierCurveTo(-0.8, 0.86, -1.13, 0.3, -0.78, -0.25);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#d79789';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 0.72, -0.84);
    ctx.lineTo(side * 0.69, -0.36);
    ctx.lineTo(side * 0.43, -0.6);
    ctx.closePath();
    ctx.fill();
  }
  ctx.strokeStyle = '#463a3d';
  ctx.lineWidth = 0.052;
  ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 0.52, 0.04);
    ctx.quadraticCurveTo(side * 0.35, -0.12, side * 0.18, 0.04);
    ctx.stroke();
  }
  ctx.fillStyle = '#9e5c63';
  ctx.beginPath();
  ctx.moveTo(-0.09, 0.2);
  ctx.lineTo(0.09, 0.2);
  ctx.lineTo(0, 0.28);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 0.025;
  ctx.strokeStyle = '#7d4e4b';
  ctx.beginPath();
  ctx.moveTo(0, 0.28);
  ctx.quadraticCurveTo(-0.04, 0.45, -0.18, 0.37);
  ctx.moveTo(0, 0.28);
  ctx.quadraticCurveTo(0.04, 0.45, 0.18, 0.37);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,243,212,0.78)';
  ctx.lineWidth = 0.02;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i += 1) {
      const y = 0.26 + i * 0.13;
      ctx.beginPath();
      ctx.moveTo(side * 0.38, y);
      ctx.lineTo(side * 1.03, y + (i - 1) * 0.1);
      ctx.stroke();
    }
  }
}

function drawTriangleStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '133,173,255', 0.25, 2.05);
  // 三角形を四つの小三角形に区切った、固定座標の平面アイコン。
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#8fb9ee';
  ctx.strokeStyle = '#e5f3ff';
  ctx.lineWidth = 0.028;
  ctx.beginPath();
  ctx.moveTo(0, -1.08);
  ctx.lineTo(0.94, 0.55);
  ctx.lineTo(-0.94, 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#aaa9e9';
  ctx.strokeStyle = '#e0edff';
  ctx.lineWidth = 0.02;
  ctx.beginPath();
  ctx.moveTo(-0.47, -0.265);
  ctx.lineTo(0.47, -0.265);
  ctx.lineTo(0, 0.55);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
}

function drawSquareStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '115,244,195', 0.25, 2.05);
  // 菱形に置いた正方形を、同じ塗りの八つの区画に分ける。
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#78d9c2';
  ctx.strokeStyle = '#d6fff0';
  ctx.lineWidth = 0.028;
  ctx.beginPath();
  ctx.moveTo(0, -1.05);
  ctx.lineTo(1.05, 0);
  ctx.lineTo(0, 1.05);
  ctx.lineTo(-1.05, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = '#c9ffeb';
  ctx.lineWidth = 0.02;
  ctx.beginPath();
  ctx.moveTo(0, -1.05);
  ctx.lineTo(0, 1.05);
  ctx.moveTo(-1.05, 0);
  ctx.lineTo(1.05, 0);
  ctx.moveTo(-0.525, -0.525);
  ctx.lineTo(0.525, 0.525);
  ctx.moveTo(0.525, -0.525);
  ctx.lineTo(-0.525, 0.525);
  ctx.stroke();
}

function staticSprite(kind: CelestialKind, shiny: boolean): HTMLCanvasElement {
  const key = `${kind}:${shiny ? 1 : 0}`;
  const cached = sprites.get(key);
  if (cached) {
    // 直近に表示した天体を残し、図鑑を何度めくっても保持画像を増やし続けない。
    sprites.delete(key);
    sprites.set(key, cached);
    return cached;
  }
  const canvas = document.createElement('canvas');
  canvas.width = SPRITE_SIZE;
  canvas.height = SPRITE_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('天体の画像を描画できません。');
  ctx.translate(SPRITE_SIZE / 2, SPRITE_SIZE / 2);
  ctx.scale(SPRITE_RADIUS, SPRITE_RADIUS);
  switch (kind) {
    case 'star': drawStar(ctx); break;
    case 'white-dwarf': drawWhiteDwarf(ctx); break;
    case 'neutron-star': drawNeutronSurface(ctx); break;
    case 'black-hole': drawBlackHole(ctx); break;
    case 'brown-dwarf': drawBrownDwarf(ctx); break;
    case 'cat-star': drawCatStar(ctx); break;
    case 'blue-star': drawBlueStar(ctx); break;
    case 'ring-star': drawRingStar(ctx); break;
    case 'sunflower-star': drawSunflowerStar(ctx); break;
    case 'red-giant': drawRedGiant(ctx); break;
    case 'triangle-star': drawTriangleStar(ctx); break;
    case 'square-star': drawSquareStar(ctx); break;
    // 色違いの地球は海と陸が逆
    case 'earth': drawEarth(ctx, shiny); break;
    default:
      if (!drawExoticCelestial(ctx, kind) && !drawNaturalCelestial(ctx, kind)
        && !drawFantasyCelestial(ctx, kind) && !drawExtraCelestial(ctx, kind)) drawStar(ctx);
      break;
  }
  // 色違いの地球は海と陸を逆にした絵そのもので見分けるので、染め替えない（海は青、陸は緑と砂色のまま）
  if (shiny && kind !== 'earth') recolorCelestial(canvas, kind);
  if (sprites.size >= MAX_CACHED_SPRITES) sprites.delete(sprites.keys().next().value!);
  sprites.set(key, canvas);
  return canvas;
}

/** radiusは天体本体の目安の半径。光やジェットはその約2倍まで広がる。 */
export function drawCelestial(
  ctx: CanvasRenderingContext2D,
  kind: CelestialKind,
  x: number,
  y: number,
  radius: number,
  now: number,
  reducedMotion: boolean,
  shiny = false,
): void {
  if (!Number.isFinite(radius) || radius <= 0) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(radius, radius);
  if (kind === 'neutron-star') {
    const pulse = reducedMotion ? 1 : 0.94 + Math.sin(now * 0.0023) * 0.06;
    drawNeutronJets(ctx, pulse, shiny);
  }
  const sprite = staticSprite(kind, shiny);
  const extent = SPRITE_SIZE / SPRITE_RADIUS;
  ctx.drawImage(sprite, -extent / 2, -extent / 2, extent, extent);
  if (shiny) {
    // 動かない小さな光印も添え、色の見え方だけに違いを頼らない。
    ctx.fillStyle = SHINY_PALETTES[kind].light;
    for (const [x, y, size] of [[-1.05, -1.08, 0.13], [1.06, 0.93, 0.09]] as const) {
      ctx.beginPath();
      ctx.moveTo(x, y - size);
      ctx.lineTo(x + size * 0.33, y - size * 0.33);
      ctx.lineTo(x + size, y);
      ctx.lineTo(x + size * 0.33, y + size * 0.33);
      ctx.lineTo(x, y + size);
      ctx.lineTo(x - size * 0.33, y + size * 0.33);
      ctx.lineTo(x - size, y);
      ctx.lineTo(x - size * 0.33, y - size * 0.33);
      ctx.closePath();
      ctx.fill();
    }
  }
  ctx.restore();
}

/** 図鑑や小さな行き先表示で使う、背景が透明な静止アイコンを作る。 */
export function createCelestialThumbnail(kind: CelestialKind, size = 128, shiny = false): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  const dimension = Math.max(16, Math.min(1024, Math.round(size)));
  canvas.width = dimension;
  canvas.height = dimension;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('天体のアイコンを描画できません。');
  drawCelestial(ctx, kind, dimension / 2, dimension / 2, dimension * 0.215, 0, true, shiny);
  return canvas;
}
