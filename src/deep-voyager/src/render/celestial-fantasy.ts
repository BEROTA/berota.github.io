// 雷雲・生き物・人工物など十五種類の天体を、輪郭が異なる平面の図柄として描く。
// 原点を中心、本体半径を約1とする静止画。光彩も半径1.92以内に収める。
import type { CelestialKind } from '../config/celestials';

const TAU = Math.PI * 2;

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
}

function polygon(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  for (const [index, [x, y]] of points.entries()) {
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

function halo(ctx: CanvasRenderingContext2D, color: string, strength = 0.23): void {
  const gradient = ctx.createRadialGradient(0, 0, 0.1, 0, 0, 1.92);
  gradient.addColorStop(0, `rgba(${color},${strength})`);
  gradient.addColorStop(0.5, `rgba(${color},${strength * 0.28})`);
  gradient.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = gradient;
  circle(ctx, 0, 0, 1.92);
  ctx.fill();
}

function ball(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number,
  colors: readonly string[]): void {
  const gradient = ctx.createRadialGradient(x - radius * 0.3, y - radius * 0.38, radius * 0.03,
    x + radius * 0.17, y + radius * 0.2, radius * 1.15);
  colors.forEach((color, index) => gradient.addColorStop(index / (colors.length - 1), color));
  ctx.fillStyle = gradient;
  circle(ctx, x, y, radius);
  ctx.fill();
}

function glint(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, color: string): void {
  ctx.fillStyle = color;
  polygon(ctx, [[x, y - radius], [x + radius * 0.22, y - radius * 0.22],
    [x + radius, y], [x + radius * 0.22, y + radius * 0.22], [x, y + radius],
    [x - radius * 0.22, y + radius * 0.22], [x - radius, y],
    [x - radius * 0.22, y - radius * 0.22]]);
  ctx.fill();
}

function drawThunder(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '172,110,255', 0.3);
  const clouds = [[0, 0.04, 0.78], [-0.66, -0.12, 0.4], [0.65, -0.12, 0.39],
    [-0.36, -0.59, 0.43], [0.18, -0.63, 0.5], [0.61, 0.3, 0.37], [-0.58, 0.3, 0.37]];
  for (const [x, y, radius] of clouds) ball(ctx, x!, y!, radius!, ['#bea3ed', '#7756ac', '#352448']);
  ctx.strokeStyle = '#443058';
  ctx.lineWidth = 0.085;
  ctx.fillStyle = '#ffe974';
  polygon(ctx, [[0.08, -0.65], [-0.42, 0.13], [-0.03, 0.11], [-0.22, 1.03],
    [0.58, -0.09], [0.14, -0.08], [0.42, -0.65]]);
  ctx.stroke(); ctx.fill();
  ctx.strokeStyle = '#fff9cf'; ctx.lineWidth = 0.025;
  ctx.beginPath(); ctx.moveTo(0.17, -0.48); ctx.lineTo(-0.22, 0.02); ctx.lineTo(0.09, 0.02); ctx.stroke();
}

function drawNebula(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '157,169,255', 0.24);
  ctx.rotate(-0.2);
  for (const side of [-1, 1]) {
    ctx.save(); ctx.scale(side, 1);
    const gas = ctx.createLinearGradient(0.05, 0, 1.43, -0.2);
    gas.addColorStop(0, '#f2bded'); gas.addColorStop(0.28, '#bd85dd');
    gas.addColorStop(0.65, '#56b9c7'); gas.addColorStop(1, '#8ef4de');
    ctx.fillStyle = gas; ctx.strokeStyle = '#b2f9ec'; ctx.lineWidth = 0.025;
    ctx.beginPath(); ctx.moveTo(0.06, 0);
    ctx.bezierCurveTo(0.36, -0.57, 0.91, -1.08, 1.37, -0.93);
    ctx.bezierCurveTo(1.58, -0.26, 1.1, 0.18, 0.24, 0.13);
    ctx.bezierCurveTo(1.02, 0.15, 1.24, 0.6, 1.03, 0.97);
    ctx.bezierCurveTo(0.55, 1.03, 0.14, 0.5, 0.06, 0);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = 'rgba(237,255,248,0.43)'; ctx.lineWidth = 0.035;
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath(); ctx.moveTo(0.12, 0);
      ctx.bezierCurveTo(0.63, -0.16 - i * 0.13, 0.79, -0.75, 1.17, -0.83 + i * 0.2);
      ctx.stroke();
    }
    ctx.restore();
  }
  ball(ctx, 0, 0, 0.2, ['#ffffff', '#fff4ff', '#ddb6fc']);
  glint(ctx, 0, 0, 0.42, '#fff4ff');
}

function drawPixel(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '96,246,170', 0.23);
  const surface = ctx.createLinearGradient(-0.8, -1, 0.8, 1);
  surface.addColorStop(0, '#e6ffc0'); surface.addColorStop(0.48, '#80e5a8'); surface.addColorStop(1, '#278678');
  ctx.fillStyle = surface; ctx.strokeStyle = '#c2ffe0'; ctx.lineWidth = 0.035;
  polygon(ctx, [[-0.55, -1], [0.55, -1], [0.55, -0.78], [0.8, -0.78], [0.8, -0.55],
    [1, -0.55], [1, 0.55], [0.8, 0.55], [0.8, 0.78], [0.55, 0.78], [0.55, 1],
    [-0.55, 1], [-0.55, 0.78], [-0.8, 0.78], [-0.8, 0.55], [-1, 0.55], [-1, -0.55],
    [-0.8, -0.55], [-0.8, -0.78], [-0.55, -0.78]]);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f1ffd3'; ctx.fillRect(-0.56, -0.58, 0.34, 0.34); ctx.fillRect(-0.22, -0.58, 0.19, 0.17);
  ctx.fillStyle = '#2d9e86'; ctx.fillRect(0.3, 0.3, 0.31, 0.31); ctx.fillRect(0.61, 0.09, 0.19, 0.21);
  ctx.fillStyle = '#5bcfa1'; ctx.fillRect(-0.55, 0.31, 0.2, 0.2); ctx.fillRect(0.21, -0.25, 0.21, 0.21);
  ctx.fillStyle = '#bbffb8'; ctx.fillRect(-1.33, 0.27, 0.17, 0.17); ctx.fillRect(1.16, -0.64, 0.17, 0.17);
}

function drawMobius(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '133,152,255', 0.24);
  ctx.rotate(-0.22);
  const ribbon = ctx.createLinearGradient(-1.3, -0.4, 1.3, 0.4);
  ribbon.addColorStop(0, '#7ff3dd'); ribbon.addColorStop(0.42, '#acd7ff');
  ribbon.addColorStop(0.7, '#b58be7'); ribbon.addColorStop(1, '#f5bce4');
  ctx.strokeStyle = '#20354e'; ctx.lineWidth = 0.39; ctx.lineCap = 'round';
  const path = () => {
    ctx.beginPath(); ctx.moveTo(0, 0);
    ctx.bezierCurveTo(-0.51, -0.72, -1.2, -0.72, -1.2, 0);
    ctx.bezierCurveTo(-1.2, 0.72, -0.51, 0.72, 0, 0);
    ctx.bezierCurveTo(0.51, -0.72, 1.2, -0.72, 1.2, 0);
    ctx.bezierCurveTo(1.2, 0.72, 0.51, 0.72, 0, 0);
  };
  path(); ctx.stroke(); ctx.strokeStyle = ribbon; ctx.lineWidth = 0.28; ctx.stroke();
  // 交差点の一方だけを手前に重ね、帯のねじれを平面の重なりで表す。
  ctx.strokeStyle = '#293448'; ctx.lineWidth = 0.36;
  ctx.beginPath(); ctx.moveTo(-0.35, -0.38); ctx.quadraticCurveTo(0, -0.08, 0.35, 0.38); ctx.stroke();
  ctx.strokeStyle = ribbon; ctx.lineWidth = 0.25; ctx.stroke();
  ctx.strokeStyle = '#ecf5ff'; ctx.lineWidth = 0.035;
  ctx.beginPath(); ctx.moveTo(-0.35, -0.49); ctx.quadraticCurveTo(0, -0.18, 0.42, 0.36); ctx.stroke();
}

function drawMusicBox(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '239,194,111', 0.24);
  ball(ctx, 0, 0.14, 0.87, ['#fff1b3', '#dbb46c', '#8c633d']);
  ctx.strokeStyle = '#fff1c4'; ctx.lineWidth = 0.045; circle(ctx, 0, 0.14, 0.73); ctx.stroke();
  ctx.fillStyle = '#694e36'; ctx.fillRect(-0.6, 0.16, 1.2, 0.4);
  for (let i = 0; i < 8; i += 1) {
    ctx.fillStyle = i % 2 ? '#ebd69a' : '#fff0bc';
    ctx.fillRect(-0.56 + i * 0.145, 0.06 + i * 0.02, 0.09, 0.48 - i * 0.02);
  }
  ctx.strokeStyle = '#d7b46e'; ctx.lineWidth = 0.1; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-0.38, -0.43); ctx.lineTo(-0.38, -1.16);
  ctx.lineTo(0.36, -1.33); ctx.lineTo(0.36, -0.62); ctx.stroke();
  ctx.strokeStyle = '#ffefb9'; ctx.lineWidth = 0.045;
  ctx.beginPath(); ctx.moveTo(-0.37, -1.02); ctx.lineTo(0.36, -1.19); ctx.stroke();
  ctx.fillStyle = '#ffedb6';
  for (const [x, y] of [[-0.52, -0.43], [0.22, -0.62]]) {
    ctx.beginPath(); ctx.ellipse(x!, y!, 0.19, 0.13, -0.3, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = '#fff5ce'; circle(ctx, -0.27, 0.76, 0.045); ctx.fill(); circle(ctx, 0.27, 0.76, 0.045); ctx.fill();
}

function drawOctopus(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '216,101,183', 0.23);
  ctx.lineCap = 'round';
  for (let i = 0; i < 8; i += 1) {
    const x = (i - 3.5) * 0.31;
    const y = 0.82 + (i % 3) * 0.14;
    ctx.strokeStyle = i % 2 ? '#ad4f8c' : '#d96c9e'; ctx.lineWidth = 0.18;
    ctx.beginPath(); ctx.moveTo(x * 0.34, 0.05);
    ctx.bezierCurveTo(x * 0.62, 0.58, x * 1.22, y + 0.22, x, y);
    ctx.quadraticCurveTo(x + (x < 0 ? -0.11 : 0.11), y - 0.2, x + (x < 0 ? 0.08 : -0.08), y - 0.25);
    ctx.stroke();
    ctx.fillStyle = '#ffc4c5'; circle(ctx, x * 0.79, y * 0.76, 0.035); ctx.fill();
  }
  const skin = ctx.createLinearGradient(-0.4, -1, 0.3, 0.45);
  skin.addColorStop(0, '#ffb3ba'); skin.addColorStop(0.5, '#dc718d'); skin.addColorStop(1, '#91446f');
  ctx.fillStyle = skin; ctx.beginPath(); ctx.ellipse(0, -0.38, 0.66, 0.76, 0, 0, TAU); ctx.fill();
  for (const side of [-1, 1]) {
    ball(ctx, side * 0.24, -0.22, 0.15, ['#fff5d2', '#f0ddaf']);
    ctx.fillStyle = '#3c2b4b'; circle(ctx, side * 0.24, -0.19, 0.075); ctx.fill();
    ctx.fillStyle = '#ffffff'; circle(ctx, side * 0.24 - 0.025, -0.23, 0.026); ctx.fill();
  }
}

function drawTriple(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '172,180,255', 0.2);
  ctx.strokeStyle = 'rgba(170,191,228,0.52)'; ctx.lineWidth = 0.035;
  polygon(ctx, [[0, -0.76], [0.72, 0.53], [-0.72, 0.53]]); ctx.stroke();
  ctx.strokeStyle = 'rgba(178,210,255,0.22)'; ctx.lineWidth = 0.025;
  circle(ctx, 0, 0.06, 1.12); ctx.stroke();
  ball(ctx, 0, -0.69, 0.45, ['#ffe6cb', '#ed8269', '#a3365c']);
  ball(ctx, -0.65, 0.47, 0.47, ['#e7ffff', '#6ab8f2', '#35529f']);
  ball(ctx, 0.65, 0.47, 0.47, ['#fff9cb', '#f3c264', '#b56c30']);
  glint(ctx, -0.75, 0.32, 0.13, '#efffff');
  glint(ctx, 0.55, 0.31, 0.13, '#fff8d7');
}

function drawSteampunk(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '218,146,83', 0.2);
  ctx.strokeStyle = 'rgba(203,222,218,0.55)'; ctx.lineWidth = 0.12; ctx.lineCap = 'round';
  for (const x of [-0.44, 0.44]) {
    ctx.beginPath(); ctx.moveTo(x, -1.16);
    ctx.bezierCurveTo(x + 0.25, -1.35, x - 0.19, -1.4, x + 0.04, -1.56); ctx.stroke();
    ctx.fillStyle = '#80573e'; ctx.fillRect(x - 0.14, -1.14, 0.28, 0.57);
    ctx.fillStyle = '#e8b37a'; ctx.fillRect(x - 0.19, -1.16, 0.38, 0.12);
  }
  for (let i = 0; i < 10; i += 1) {
    ctx.save(); ctx.rotate(i * TAU / 10);
    ctx.fillStyle = '#a6744c'; ctx.fillRect(0.72, -0.16, 0.35, 0.32); ctx.restore();
  }
  ball(ctx, 0, 0.13, 0.87, ['#f9d6a1', '#c48c57', '#694631']);
  ctx.strokeStyle = '#f4c58b'; ctx.lineWidth = 0.04; circle(ctx, 0, 0.13, 0.74); ctx.stroke();
  for (let i = 0; i < 8; i += 1) {
    const angle = i * TAU / 8;
    ctx.fillStyle = '#ffe0a8'; circle(ctx, Math.cos(angle) * 0.69, 0.13 + Math.sin(angle) * 0.69, 0.055); ctx.fill();
  }
  ball(ctx, -0.15, 0.05, 0.34, ['#b7e9db', '#5e9d96', '#284b55']);
  ctx.strokeStyle = '#6d4831'; ctx.lineWidth = 0.075; circle(ctx, -0.15, 0.05, 0.36); ctx.stroke();
  ctx.fillStyle = '#f1ddae'; circle(ctx, 0.4, 0.41, 0.15); ctx.fill();
  ctx.strokeStyle = '#714b37'; ctx.lineWidth = 0.035;
  ctx.beginPath(); ctx.moveTo(0.4, 0.41); ctx.lineTo(0.48, 0.34); ctx.stroke();
}

function drawChandelier(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '255,227,159', 0.22);
  ctx.strokeStyle = '#c8a25b'; ctx.lineWidth = 0.12; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, -0.99); ctx.lineTo(0, 0.89); ctx.stroke();
  for (const [x, y] of [[-1.02, -0.3], [-0.54, -0.78], [0, -1.09], [0.54, -0.78], [1.02, -0.3]]) {
    ctx.strokeStyle = '#d9b765'; ctx.lineWidth = 0.1;
    ctx.beginPath(); ctx.moveTo(0, 0.56);
    ctx.bezierCurveTo(x! * 0.92, 0.71, x!, 0.22, x!, y! + 0.17); ctx.stroke();
    ctx.fillStyle = '#e7c984'; ctx.fillRect(x! - 0.16, y! + 0.12, 0.32, 0.08);
    ball(ctx, x!, y!, 0.17, ['#ffffff', '#fff7d4', '#eabf67']);
    glint(ctx, x!, y! - 0.04, 0.26, '#fff9df');
  }
  ctx.fillStyle = '#ffe3a3'; polygon(ctx, [[0, 0.71], [0.16, 0.95], [0, 1.18], [-0.16, 0.95]]); ctx.fill();
}

function drawHourglass(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '220,176,112', 0.2);
  const glass = ctx.createLinearGradient(-0.7, 0, 0.7, 0);
  glass.addColorStop(0, '#354f68'); glass.addColorStop(0.45, '#92bbc3');
  glass.addColorStop(0.62, '#6a8f9d'); glass.addColorStop(1, '#263d58');
  ctx.fillStyle = glass; ctx.strokeStyle = '#b7dadd'; ctx.lineWidth = 0.045;
  ctx.beginPath(); ctx.moveTo(-0.7, -0.83); ctx.lineTo(0.7, -0.83);
  ctx.bezierCurveTo(0.66, -0.35, 0.14, -0.21, 0.1, 0);
  ctx.bezierCurveTo(0.14, 0.21, 0.66, 0.35, 0.7, 0.83); ctx.lineTo(-0.7, 0.83);
  ctx.bezierCurveTo(-0.66, 0.35, -0.14, 0.21, -0.1, 0);
  ctx.bezierCurveTo(-0.14, -0.21, -0.66, -0.35, -0.7, -0.83); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f5d38c'; polygon(ctx, [[-0.48, -0.51], [0.48, -0.51], [0, -0.1]]); ctx.fill();
  polygon(ctx, [[-0.57, 0.78], [0, 0.39], [0.57, 0.78]]); ctx.fill();
  for (let i = 0; i < 3; i += 1) { circle(ctx, 0, 0.02 + i * 0.11, 0.025); ctx.fill(); }
  ctx.fillStyle = '#c89c58'; ctx.fillRect(-0.87, -1.01, 1.74, 0.18); ctx.fillRect(-0.87, 0.83, 1.74, 0.18);
  ctx.fillStyle = '#ffe7aa'; ctx.fillRect(-0.87, -1.01, 1.74, 0.045); ctx.fillRect(-0.87, 0.83, 1.74, 0.045);
}

function drawWhale(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '82,155,230', 0.25);
  const skin = ctx.createLinearGradient(-0.4, -0.5, 0.5, 0.8);
  skin.addColorStop(0, '#739cc2'); skin.addColorStop(0.4, '#3d658d'); skin.addColorStop(1, '#20344f');
  ctx.fillStyle = skin; ctx.strokeStyle = '#95b9d7'; ctx.lineWidth = 0.035;
  ctx.beginPath(); ctx.moveTo(-1.17, 0.02);
  ctx.bezierCurveTo(-1.04, -0.58, -0.16, -0.69, 0.48, -0.2);
  ctx.bezierCurveTo(0.83, 0.05, 1.05, 0, 1.22, -0.24);
  ctx.lineTo(1.04, -0.75); ctx.quadraticCurveTo(1.48, -0.65, 1.48, -0.25);
  ctx.quadraticCurveTo(1.78, -0.13, 1.58, 0.24); ctx.lineTo(1.18, 0.02);
  ctx.bezierCurveTo(0.76, 0.88, -0.66, 0.93, -1.12, 0.44);
  ctx.quadraticCurveTo(-1.27, 0.3, -1.17, 0.02); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#a3c5cf';
  ctx.beginPath(); ctx.moveTo(-1.13, 0.32); ctx.bezierCurveTo(-0.5, 0.71, 0.54, 0.63, 0.99, 0.26);
  ctx.bezierCurveTo(0.4, 0.94, -0.6, 0.84, -1.13, 0.32); ctx.fill();
  ctx.fillStyle = '#446b92'; polygon(ctx, [[-0.27, 0.37], [0.13, 0.99], [0.34, 0.6], [0.18, 0.37]]); ctx.fill();
  ctx.fillStyle = '#f3f6e6'; circle(ctx, -0.83, 0.05, 0.073); ctx.fill();
  ctx.fillStyle = '#1d2b44'; circle(ctx, -0.83, 0.05, 0.035); ctx.fill();
  ctx.strokeStyle = '#afecf3'; ctx.lineWidth = 0.055; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(-0.55, -0.4); ctx.quadraticCurveTo(-0.45, -1.12, -0.91, -1.17);
  ctx.moveTo(-0.55, -0.4); ctx.quadraticCurveTo(-0.44, -1.02, -0.12, -1.07); ctx.stroke();
  glint(ctx, -0.94, -1.2, 0.16, '#d6fbff'); glint(ctx, -0.1, -1.09, 0.13, '#c8faff');
  for (const [x, y] of [[-0.3, -0.18], [0.04, -0.02], [0.41, 0.17]]) glint(ctx, x!, y!, 0.05, '#d6f3f8');
}

function drawStarEater(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '235,91,166', 0.24);
  for (let i = 0; i < 9; i += 1) {
    ctx.save(); ctx.rotate(i * TAU / 9);
    const petal = ctx.createLinearGradient(0.3, 0, 1.33, 0);
    petal.addColorStop(0, '#672b5e'); petal.addColorStop(0.6, i % 2 ? '#d9538b' : '#a84e9e');
    petal.addColorStop(1, '#ff9caf'); ctx.fillStyle = petal;
    ctx.beginPath(); ctx.moveTo(0.26, -0.12);
    ctx.bezierCurveTo(0.55, -0.42, 1.01, -0.34, 1.37, -0.18);
    ctx.bezierCurveTo(0.98, -0.04, 0.79, 0.34, 0.3, 0.18); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ed8bb3'; ctx.lineWidth = 0.022;
    ctx.beginPath(); ctx.moveTo(0.5, -0.02); ctx.lineTo(1.15, -0.15); ctx.stroke(); ctx.restore();
  }
  ball(ctx, 0, 0, 0.57, ['#3d214c', '#0d1021', '#050714']);
  ctx.strokeStyle = '#f288bd'; ctx.lineWidth = 0.045; circle(ctx, 0, 0, 0.57); ctx.stroke();
  ctx.fillStyle = '#fff2d6';
  for (let i = 0; i < 7; i += 1) {
    ctx.save(); ctx.rotate(i * TAU / 7);
    polygon(ctx, [[0.43, -0.1], [0.48, 0.08], [0.22, 0.03]]); ctx.fill(); ctx.restore();
  }
  glint(ctx, -0.05, -0.03, 0.1, '#ac90e9');
}

function drawWhiteHole(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '219,239,255', 0.45);
  ctx.lineCap = 'round';
  for (let i = 0; i < 12; i += 1) {
    ctx.save(); ctx.rotate(i * TAU / 12);
    ctx.fillStyle = i % 2 ? '#a5d9ee' : '#fff8d5';
    polygon(ctx, [[0.77, -0.06], [1.56 + (i % 2) * 0.17, 0], [0.77, 0.06]]); ctx.fill(); ctx.restore();
  }
  ctx.strokeStyle = 'rgba(198,233,250,0.51)'; ctx.lineWidth = 0.032;
  circle(ctx, 0, 0, 1.03); ctx.stroke(); circle(ctx, 0, 0, 1.31); ctx.stroke();
  ctx.fillStyle = '#081726'; circle(ctx, 0, 0, 0.77); ctx.fill();
  ball(ctx, 0, 0, 0.66, ['#ffffff', '#ffffff', '#f0fcff', '#cae8f5']);
  ctx.strokeStyle = '#effaff'; ctx.lineWidth = 0.025; circle(ctx, 0, 0, 0.82); ctx.stroke();
}

function eggPath(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath(); ctx.moveTo(0, -1.21);
  ctx.bezierCurveTo(0.42, -1.21, 0.87, -0.26, 0.83, 0.35);
  ctx.bezierCurveTo(0.78, 1.26, -0.78, 1.26, -0.83, 0.35);
  ctx.bezierCurveTo(-0.87, -0.26, -0.42, -1.21, 0, -1.21); ctx.closePath();
}

function drawGenesis(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '188,145,227', 0.24);
  const shell = ctx.createLinearGradient(-0.7, -1, 0.7, 1);
  shell.addColorStop(0, '#383345'); shell.addColorStop(0.5, '#141827'); shell.addColorStop(1, '#080e1d');
  ctx.fillStyle = shell; ctx.strokeStyle = '#c7a96b'; ctx.lineWidth = 0.045;
  eggPath(ctx); ctx.fill(); ctx.stroke();
  ctx.save();
  polygon(ctx, [[0.02, -0.84], [0.34, -0.44], [0.22, -0.13], [0.43, 0.2], [0.24, 0.7],
    [-0.06, 0.89], [-0.31, 0.48], [-0.23, 0.17], [-0.42, -0.11], [-0.16, -0.43]]);
  ctx.clip();
  ball(ctx, 0, 0, 0.84, ['#fff3c6', '#a688ce', '#454c8b', '#151e38']);
  ctx.strokeStyle = '#92dce4'; ctx.lineWidth = 0.13;
  ctx.beginPath(); ctx.ellipse(0, 0.02, 0.52, 0.17, -0.55, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#d7b5e7'; ctx.lineWidth = 0.055;
  ctx.beginPath(); ctx.ellipse(0, 0.02, 0.7, 0.25, -0.55, 0, TAU); ctx.stroke();
  glint(ctx, 0, 0.02, 0.22, '#fff6d2'); ctx.restore();
  ctx.strokeStyle = '#ffe3a1'; ctx.lineWidth = 0.055; ctx.lineJoin = 'round';
  polygon(ctx, [[0.02, -0.84], [0.34, -0.44], [0.22, -0.13], [0.43, 0.2], [0.24, 0.7],
    [-0.06, 0.89], [-0.31, 0.48], [-0.23, 0.17], [-0.42, -0.11], [-0.16, -0.43]]); ctx.stroke();
  ctx.lineWidth = 0.035; ctx.beginPath(); ctx.moveTo(0.02, -0.84); ctx.lineTo(-0.08, -1.1);
  ctx.moveTo(0.34, -0.44); ctx.lineTo(0.58, -0.53); ctx.lineTo(0.65, -0.3);
  ctx.moveTo(-0.31, 0.48); ctx.lineTo(-0.64, 0.57); ctx.lineTo(-0.58, 0.78); ctx.stroke();
}

function drawDyson(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '244,184,78', 0.3);
  ball(ctx, 0, 0, 1, ['#fff3bf', '#f3c16a', '#b77c37']);
  for (let i = 0; i < 10; i += 1) {
    const a = i * TAU / 10 - Math.PI / 2;
    const b = a + TAU / 10 - 0.075;
    const polar = (angle: number, radius: number) => [Math.cos(angle) * radius, Math.sin(angle) * radius] as const;
    ctx.fillStyle = i % 2 ? '#172533' : '#2d3036'; ctx.strokeStyle = '#d8b976'; ctx.lineWidth = 0.026;
    polygon(ctx, [polar(a, 0.98), polar(b, 0.98), polar(b - 0.06, 0.48), polar(a + 0.06, 0.48)]);
    ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#67706e'; ctx.lineWidth = 0.018;
    ctx.beginPath(); ctx.moveTo(...polar(a + 0.17, 0.88)); ctx.lineTo(...polar(a + 0.17, 0.58)); ctx.stroke();
  }
  ctx.strokeStyle = '#edd6a2'; ctx.lineWidth = 0.045; circle(ctx, 0, 0, 1.02); ctx.stroke();
  ball(ctx, 0, 0, 0.34, ['#ffffff', '#fff0b1', '#ecb55d']);
  ctx.strokeStyle = '#5b513e'; ctx.lineWidth = 0.055;
  ctx.beginPath(); ctx.ellipse(0, 0, 1.1, 0.32, -0.43, 0, Math.PI); ctx.stroke();
  ctx.strokeStyle = '#ffe5a7'; ctx.lineWidth = 0.02; ctx.stroke();
}

/** 担当する特殊天体を描けばtrue、それ以外の種類ならfalseを返す。 */
export function drawFantasyCelestial(ctx: CanvasRenderingContext2D, kind: CelestialKind): boolean {
  ctx.save();
  try {
    switch (kind) {
      case 'thunder-planet': drawThunder(ctx); break;
      case 'planetary-nebula': drawNebula(ctx); break;
      case 'pixel-star': drawPixel(ctx); break;
      case 'mobius-star': drawMobius(ctx); break;
      case 'music-box-star': drawMusicBox(ctx); break;
      case 'octopus-star': drawOctopus(ctx); break;
      case 'triple-star': drawTriple(ctx); break;
      case 'steampunk-star': drawSteampunk(ctx); break;
      case 'chandelier-star': drawChandelier(ctx); break;
      case 'hourglass-star': drawHourglass(ctx); break;
      case 'space-whale': drawWhale(ctx); break;
      case 'star-eater': drawStarEater(ctx); break;
      case 'white-hole': drawWhiteHole(ctx); break;
      case 'genesis-egg': drawGenesis(ctx); break;
      case 'dyson-sphere': drawDyson(ctx); break;
      default: return false;
    }
    return true;
  } finally {
    ctx.restore();
  }
}
