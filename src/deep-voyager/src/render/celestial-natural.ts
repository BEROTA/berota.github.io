// 恒星・惑星・彗星などの追加15天体を、輪郭と大きな模様で描き分ける。
// 中心を原点、本体半径を約1にそろえた平面の絵で、ゲームと小さなバッジに共用する。
import type { CelestialKind } from '../config/celestials';

const TAU = Math.PI * 2;
type Point = readonly [number, number];

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
}

function polygon(ctx: CanvasRenderingContext2D, points: readonly Point[]): void {
  ctx.beginPath();
  points.forEach(([x, y], index) => index === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y));
  ctx.closePath();
}

function glow(ctx: CanvasRenderingContext2D, color: string, radius = 1.85): void {
  const fill = ctx.createRadialGradient(0, 0, 0.2, 0, 0, radius);
  fill.addColorStop(0, `rgba(${color},0.25)`);
  fill.addColorStop(0.5, `rgba(${color},0.09)`);
  fill.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = fill;
  circle(ctx, 0, 0, radius);
  ctx.fill();
}

function disk(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number,
  light: string, middle: string, dark: string): void {
  const fill = ctx.createLinearGradient(x - radius, y - radius, x + radius, y + radius);
  fill.addColorStop(0, light);
  fill.addColorStop(0.48, middle);
  fill.addColorStop(1, dark);
  ctx.fillStyle = fill;
  circle(ctx, x, y, radius);
  ctx.fill();
  ctx.strokeStyle = light;
  ctx.lineWidth = 0.018;
  ctx.stroke();
}

function redDwarf(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '245,58,67');
  ctx.fillStyle = '#ec5263';
  for (let i = 0; i < 8; i += 1) {
    ctx.save();
    ctx.rotate(i * TAU / 8 + 0.12);
    ctx.beginPath();
    ctx.moveTo(0.62, -0.19);
    ctx.quadraticCurveTo(1.12, -0.33, 1.09, 0.08);
    ctx.quadraticCurveTo(0.96, -0.04, 0.68, 0.2);
    ctx.fill();
    ctx.restore();
  }
  disk(ctx, 0, 0, 0.78, '#ffad91', '#b93348', '#631e3e');
  ctx.fillStyle = '#592338';
  for (const [x, y, radius] of [[-0.27, -0.18, 0.14], [0.29, 0.19, 0.19], [-0.18, 0.43, 0.09]] as const) {
    circle(ctx, x, y, radius); ctx.fill();
  }
}

function orangeStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '255,149,52');
  ctx.strokeStyle = '#f7ae55';
  ctx.lineWidth = 0.05;
  circle(ctx, 0, 0, 1.06); ctx.stroke();
  disk(ctx, 0, 0, 0.86, '#fff0b4', '#ee9c42', '#b5532c');
  ctx.fillStyle = '#ffdf94';
  for (let i = 0; i < 7; i += 1) {
    const angle = i * TAU / 7;
    circle(ctx, Math.cos(angle) * 1.19, Math.sin(angle) * 1.19, i % 2 === 0 ? 0.07 : 0.04);
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,240,184,0.45)';
  for (const [x, y] of [[-0.33, -0.15], [0.21, 0.32], [0.35, -0.39]] as const) {
    circle(ctx, x, y, 0.07); ctx.fill();
  }
}

function icePlanet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '129,223,255');
  disk(ctx, 0, 0, 0.96, '#f0ffff', '#8ed9ed', '#508fac');
  ctx.save();
  circle(ctx, 0, 0, 0.95); ctx.clip();
  ctx.strokeStyle = '#3b94b7';
  ctx.lineWidth = 0.08;
  ctx.beginPath();
  ctx.moveTo(-0.61, -0.9); ctx.lineTo(-0.37, -0.34); ctx.lineTo(0.15, -0.08);
  ctx.lineTo(-0.13, 0.36); ctx.lineTo(0.22, 1.02);
  ctx.moveTo(0.15, -0.08); ctx.lineTo(0.47, -0.46); ctx.lineTo(0.95, -0.57);
  ctx.moveTo(-0.13, 0.36); ctx.lineTo(-0.68, 0.46); ctx.lineTo(-0.99, 0.77);
  ctx.stroke();
  ctx.strokeStyle = '#eeffff'; ctx.lineWidth = 0.025; ctx.stroke();
  ctx.fillStyle = 'rgba(240,255,255,0.42)';
  polygon(ctx, [[-0.78, -0.32], [-0.22, -0.12], [-0.43, 0.14], [-0.8, 0.1]]); ctx.fill();
  polygon(ctx, [[0.26, 0.23], [0.74, -0.16], [0.91, 0.21], [0.48, 0.59]]); ctx.fill();
  ctx.restore();
}

function oceanPlanet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '50,144,224');
  disk(ctx, 0, 0, 0.96, '#96dfff', '#2581bd', '#214974');
  const islands: readonly (readonly Point[])[] = [
    [[-0.72, -0.37], [-0.31, -0.65], [-0.07, -0.46], [-0.22, -0.19], [-0.61, -0.07]],
    [[0.3, -0.25], [0.67, -0.16], [0.78, 0.09], [0.51, 0.34], [0.18, 0.17]],
    [[-0.42, 0.38], [-0.14, 0.27], [0.02, 0.56], [-0.18, 0.77], [-0.48, 0.64]],
  ];
  ctx.fillStyle = '#9ad28a'; ctx.strokeStyle = '#bce8b5'; ctx.lineWidth = 0.03;
  for (const points of islands) { polygon(ctx, points); ctx.fill(); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(206,246,255,0.66)'; ctx.lineWidth = 0.025;
  ctx.beginPath(); ctx.arc(-0.08, 0.06, 0.61, 3.1, 4.1); ctx.stroke();
  ctx.beginPath(); ctx.arc(0.02, -0.05, 0.71, 0.02, 0.68); ctx.stroke();
}

function dunePlanet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '226,173,100');
  disk(ctx, 0, 0, 0.96, '#fff0bd', '#d5ae6b', '#a56d3e');
  ctx.save(); circle(ctx, 0, 0, 0.95); ctx.clip();
  for (let i = 0; i < 5; i += 1) {
    const y = -0.76 + i * 0.34;
    ctx.strokeStyle = i % 2 === 0 ? '#f6d697' : '#a86e41'; ctx.lineWidth = 0.13;
    ctx.beginPath(); ctx.moveTo(-1.1, y);
    ctx.bezierCurveTo(-0.32, y - 0.47, 0.18, y + 0.43, 1.1, y - 0.04); ctx.stroke();
    ctx.strokeStyle = '#ffe4ab'; ctx.lineWidth = 0.02; ctx.stroke();
  }
  ctx.restore();
}

function comet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '115,201,255');
  const fill = ctx.createLinearGradient(-1.55, 0.45, 0.65, -0.15);
  fill.addColorStop(0, 'rgba(76,145,231,0)'); fill.addColorStop(0.52, '#47aee2'); fill.addColorStop(1, '#e7ffff');
  ctx.fillStyle = fill;
  polygon(ctx, [[0.5, -0.56], [-1.62, -0.31], [-0.64, 0.09], [0.59, 0.21]]); ctx.fill();
  polygon(ctx, [[0.55, -0.46], [-1.58, 0.64], [-0.34, 0.37], [0.63, 0.18]]); ctx.fill();
  polygon(ctx, [[0.59, -0.28], [-1.05, 1.09], [0.2, 0.48], [0.75, 0.11]]); ctx.fill();
  disk(ctx, 0.59, -0.19, 0.45, '#ffffff', '#bfeaff', '#689dc8');
  circle(ctx, 0.7, -0.27, 0.12); ctx.fillStyle = '#f6ffff'; ctx.fill();
}

function binaryStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '175,191,247');
  ctx.strokeStyle = '#8ec6ea'; ctx.lineWidth = 0.17;
  ctx.beginPath(); ctx.moveTo(-0.55, 0.18); ctx.quadraticCurveTo(0, -0.47, 0.55, -0.18); ctx.stroke();
  ctx.strokeStyle = '#fff1bd'; ctx.lineWidth = 0.045; ctx.stroke();
  disk(ctx, -0.55, 0.19, 0.57, '#fff7c8', '#f7c46e', '#bd713b');
  disk(ctx, 0.6, -0.25, 0.49, '#efffff', '#89d1f7', '#4385bb');
  ctx.strokeStyle = 'rgba(188,220,255,0.45)'; ctx.lineWidth = 0.022;
  ctx.beginPath(); ctx.ellipse(0, 0, 1.28, 0.72, -0.35, 0.13, Math.PI * 1.04); ctx.stroke();
}

function snowmanComet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '173,220,255');
  ctx.strokeStyle = 'rgba(162,211,250,0.55)'; ctx.lineWidth = 0.1; ctx.lineCap = 'round';
  for (let i = 0; i < 3; i += 1) {
    ctx.beginPath(); ctx.moveTo(-0.27 + i * 0.18, 0.35);
    ctx.quadraticCurveTo(-0.54 + i * 0.14, 0.94, -1.26 + i * 0.35, 1.17 + i * 0.1); ctx.stroke();
  }
  disk(ctx, -0.09, 0.23, 0.61, '#ffffff', '#c6e2ed', '#8aaaba');
  disk(ctx, 0.16, -0.56, 0.4, '#ffffff', '#e0eff6', '#9ebfcf');
  ctx.fillStyle = '#405c79';
  for (const [x, y, r] of [[0.06, -0.61, 0.041], [0.29, -0.54, 0.041], [-0.03, 0.12, 0.046], [-0.11, 0.37, 0.046]] as const) {
    circle(ctx, x, y, r); ctx.fill();
  }
  ctx.fillStyle = '#ed9d5d'; polygon(ctx, [[0.17, -0.48], [0.41, -0.39], [0.16, -0.39]]); ctx.fill();
  ctx.strokeStyle = '#78abd1'; ctx.lineWidth = 0.1;
  ctx.beginPath(); ctx.moveTo(-0.17, -0.17); ctx.quadraticCurveTo(0.05, -0.04, 0.32, -0.02); ctx.stroke();
}

function gearStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '227,173,78');
  const teeth: Point[] = [];
  for (let i = 0; i < 48; i += 1) {
    const angle = i * TAU / 48;
    const radius = i % 4 === 1 || i % 4 === 2 ? 1.08 : 0.86;
    teeth.push([Math.cos(angle) * radius, Math.sin(angle) * radius]);
  }
  ctx.fillStyle = '#cfa15c'; ctx.strokeStyle = '#f8dda1'; ctx.lineWidth = 0.03;
  polygon(ctx, teeth); ctx.fill(); ctx.stroke();
  circle(ctx, 0, 0, 0.71); ctx.fillStyle = '#654d3a'; ctx.fill();
  ctx.strokeStyle = '#e8bd76'; ctx.lineWidth = 0.13;
  for (let i = 0; i < 6; i += 1) {
    const angle = i * TAU / 6;
    ctx.beginPath(); ctx.moveTo(Math.cos(angle) * 0.32, Math.sin(angle) * 0.32);
    ctx.lineTo(Math.cos(angle) * 0.72, Math.sin(angle) * 0.72); ctx.stroke();
  }
  disk(ctx, 0, 0, 0.39, '#ffc5a7', '#ec7166', '#9d394d');
}

function honeycombStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '255,204,90');
  for (let cell = 0; cell < 7; cell += 1) {
    const angle = (cell - 1) * TAU / 6;
    const x = cell === 0 ? 0 : Math.cos(angle) * 0.69;
    const y = cell === 0 ? 0 : Math.sin(angle) * 0.69;
    const points: Point[] = [];
    for (let i = 0; i < 6; i += 1) points.push([x + Math.cos((i + 0.5) * TAU / 6) * 0.4,
      y + Math.sin((i + 0.5) * TAU / 6) * 0.4]);
    ctx.fillStyle = cell === 0 ? '#fff0a0' : cell % 2 === 0 ? '#e5ad43' : '#f6cd61';
    ctx.strokeStyle = '#9b672a'; ctx.lineWidth = 0.035;
    polygon(ctx, points); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#ffedaa'; ctx.lineWidth = 0.02;
    ctx.beginPath(); ctx.moveTo(x - 0.25, y - 0.13); ctx.lineTo(x, y - 0.29); ctx.lineTo(x + 0.25, y - 0.13); ctx.stroke();
  }
}

function rabbitMoon(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '223,217,255');
  ctx.fillStyle = '#d9d8ee'; ctx.strokeStyle = '#f5f3ff'; ctx.lineWidth = 0.025;
  ctx.beginPath(); ctx.moveTo(0.47, -0.71);
  ctx.bezierCurveTo(-0.12, -0.99, -0.96, -0.64, -0.92, 0.13);
  ctx.bezierCurveTo(-0.87, 0.99, 0.04, 1.14, 0.69, 0.57);
  ctx.bezierCurveTo(-0.04, 0.7, -0.38, 0.26, -0.22, -0.21);
  ctx.quadraticCurveTo(-0.05, -0.6, 0.47, -0.71); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#eae9f9';
  ctx.beginPath(); ctx.ellipse(-0.48, -0.82, 0.15, 0.44, -0.2, 0, TAU); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-0.05, -0.86, 0.14, 0.42, 0.16, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#c39ecb'; ctx.lineWidth = 0.06; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-0.5, -0.92); ctx.lineTo(-0.47, -0.7);
  ctx.moveTo(-0.03, -1.04); ctx.lineTo(-0.08, -0.79); ctx.stroke();
  disk(ctx, 0.66, 0.5, 0.22, '#ffffff', '#e5e3f7', '#c2bfdc');
  circle(ctx, -0.57, -0.29, 0.044); ctx.fillStyle = '#75658b'; ctx.fill();
}

function jellyfishStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '131,218,246');
  ctx.lineCap = 'round';
  for (let i = 0; i < 4; i += 1) {
    const x = -0.49 + i * 0.32;
    ctx.strokeStyle = i % 2 === 0 ? '#9fe7ef' : '#c3b5f2'; ctx.lineWidth = 0.08;
    ctx.beginPath(); ctx.moveTo(x, 0.07);
    ctx.bezierCurveTo(x - 0.32, 0.51, x + 0.32, 0.78, x - 0.07, 1.15 - (i % 2) * 0.12); ctx.stroke();
  }
  const fill = ctx.createLinearGradient(0, -1.02, 0, 0.23);
  fill.addColorStop(0, '#e5faff'); fill.addColorStop(0.55, '#9ed8eb'); fill.addColorStop(1, '#839ed5');
  ctx.fillStyle = fill; ctx.strokeStyle = '#dbfaff'; ctx.lineWidth = 0.025;
  ctx.beginPath(); ctx.moveTo(-0.91, 0.04);
  ctx.bezierCurveTo(-0.92, -1.29, 0.92, -1.29, 0.91, 0.04);
  ctx.quadraticCurveTo(0.61, 0.24, 0.31, 0.09); ctx.quadraticCurveTo(0, 0.29, -0.31, 0.09);
  ctx.quadraticCurveTo(-0.61, 0.24, -0.91, 0.04); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(246,255,255,0.75)'; ctx.lineWidth = 0.025;
  ctx.beginPath(); ctx.moveTo(-0.61, -0.13); ctx.quadraticCurveTo(-0.6, -0.74, -0.13, -0.8); ctx.stroke();
  circle(ctx, 0, -0.31, 0.15); ctx.fillStyle = '#e7dcff'; ctx.fill();
}

function ribbonStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '246,155,199');
  ctx.fillStyle = '#da739b'; ctx.strokeStyle = '#ffcedf'; ctx.lineWidth = 0.025;
  for (const side of [-1, 1]) {
    ctx.save(); ctx.scale(side, 1);
    polygon(ctx, [[0.11, 0.12], [0.38, 1.13], [0.56, 0.84], [0.88, 0.91], [0.48, 0.07]]); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f0a2c2';
    ctx.beginPath(); ctx.moveTo(0.09, -0.06);
    ctx.bezierCurveTo(0.46, -0.49, 0.89, -0.89, 1.02, -0.69);
    ctx.quadraticCurveTo(1.18, -0.26, 0.97, 0.36);
    ctx.quadraticCurveTo(0.67, 0.61, 0.09, 0.05); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#c95b8b'; ctx.lineWidth = 0.035;
    ctx.beginPath(); ctx.moveTo(0.24, -0.02); ctx.quadraticCurveTo(0.65, -0.3, 0.85, -0.36); ctx.stroke();
    ctx.restore();
  }
  ctx.fillStyle = '#fff0f7'; ctx.strokeStyle = '#ffcedf';
  ctx.beginPath(); ctx.ellipse(0, -0.04, 0.24, 0.28, 0, 0, TAU); ctx.fill(); ctx.stroke();
}

function marblePlanet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '119,171,244');
  disk(ctx, 0, 0, 0.96, '#c6f3ff', '#579bc3', '#254b88');
  ctx.save(); circle(ctx, 0, 0, 0.95); ctx.clip();
  ctx.lineCap = 'round'; ctx.strokeStyle = '#ef797a'; ctx.lineWidth = 0.23;
  ctx.beginPath(); ctx.moveTo(-0.56, -1.1);
  ctx.bezierCurveTo(0.6, -0.43, -0.75, 0.28, 0.65, 1.08); ctx.stroke();
  ctx.strokeStyle = '#f4dd77'; ctx.lineWidth = 0.18;
  ctx.beginPath(); ctx.moveTo(0.5, -1.06);
  ctx.bezierCurveTo(-0.63, -0.29, 0.77, 0.31, -0.47, 1.07); ctx.stroke();
  ctx.restore();
  ctx.strokeStyle = '#edfdff'; ctx.lineWidth = 0.065; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 0, 0.76, 3.53, 4.5); ctx.stroke();
}

function lavaPlanet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '248,106,43');
  disk(ctx, 0, 0, 0.96, '#59444c', '#302734', '#171e30');
  ctx.save(); circle(ctx, 0, 0, 0.95); ctx.clip();
  ctx.lineJoin = 'round'; ctx.strokeStyle = '#e76837'; ctx.lineWidth = 0.1;
  ctx.beginPath();
  ctx.moveTo(-0.5, -1.1); ctx.lineTo(-0.35, -0.52); ctx.lineTo(0.12, -0.25);
  ctx.lineTo(-0.07, 0.19); ctx.lineTo(0.39, 0.65); ctx.lineTo(0.21, 1.1);
  ctx.moveTo(0.12, -0.25); ctx.lineTo(0.53, -0.53); ctx.lineTo(1.06, -0.31);
  ctx.moveTo(-0.07, 0.19); ctx.lineTo(-0.68, 0.29); ctx.lineTo(-1.04, 0.68);
  ctx.moveTo(0.39, 0.65); ctx.lineTo(1.01, 0.73); ctx.stroke();
  ctx.strokeStyle = '#ffcc6d'; ctx.lineWidth = 0.035; ctx.stroke();
  ctx.fillStyle = '#fd9e4d';
  circle(ctx, -0.29, -0.48, 0.07); ctx.fill();
  circle(ctx, 0.48, 0.61, 0.06); ctx.fill();
  ctx.restore();
}

export function drawNaturalCelestial(ctx: CanvasRenderingContext2D, kind: CelestialKind): boolean {
  ctx.save();
  let drawn = true;
  switch (kind) {
    case 'red-dwarf': redDwarf(ctx); break;
    case 'orange-star': orangeStar(ctx); break;
    case 'ice-planet': icePlanet(ctx); break;
    case 'ocean-planet': oceanPlanet(ctx); break;
    case 'dune-planet': dunePlanet(ctx); break;
    case 'comet': comet(ctx); break;
    case 'binary-star': binaryStar(ctx); break;
    case 'snowman-comet': snowmanComet(ctx); break;
    case 'gear-star': gearStar(ctx); break;
    case 'honeycomb-star': honeycombStar(ctx); break;
    case 'rabbit-moon': rabbitMoon(ctx); break;
    case 'jellyfish-star': jellyfishStar(ctx); break;
    case 'ribbon-star': ribbonStar(ctx); break;
    case 'marble-planet': marblePlanet(ctx); break;
    case 'lava-planet': lavaPlanet(ctx); break;
    default: drawn = false; break;
  }
  ctx.restore();
  return drawn;
}
