// 模様・輪郭・配色で見分けられる、八種類の特殊な天体を描く。
// 中心を原点、本体半径を約1とする座標で描き、呼び出し側の画像キャッシュで再利用する。
import type { CelestialKind } from '../config/celestials';

const TAU = Math.PI * 2;

function circle(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number): void {
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, TAU);
}

function halo(ctx: CanvasRenderingContext2D, color: string, strength = 0.25): void {
  const gradient = ctx.createRadialGradient(0, 0, 0.25, 0, 0, 2.1);
  gradient.addColorStop(0, `rgba(${color},${strength})`);
  gradient.addColorStop(0.45, `rgba(${color},${strength * 0.35})`);
  gradient.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = gradient;
  circle(ctx, 0, 0, 2.1);
  ctx.fill();
}

function polygon(ctx: CanvasRenderingContext2D, points: readonly (readonly [number, number])[]): void {
  ctx.beginPath();
  points.forEach(([x, y], index) => {
    if (index === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

function regularPolygon(ctx: CanvasRenderingContext2D, sides: number, radius: number, angle = 0): void {
  polygon(ctx, Array.from({ length: sides }, (_, index) => {
    const theta = angle + index * TAU / sides;
    return [Math.cos(theta) * radius, Math.sin(theta) * radius] as const;
  }));
}

function starPath(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number, inner = 0.46): void {
  polygon(ctx, Array.from({ length: 10 }, (_, index) => {
    const angle = -Math.PI / 2 + index * Math.PI / 5;
    const distance = radius * (index % 2 === 0 ? 1 : inner);
    return [x + Math.cos(angle) * distance, y + Math.sin(angle) * distance] as const;
  }));
}

function drawAmerican(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '119,155,255', 0.24);
  ctx.save();
  ctx.rotate(-0.14);
  circle(ctx, 0, 0, 0.97);
  ctx.clip();
  ctx.fillStyle = '#f2eee4';
  ctx.fillRect(-1, -1, 2, 2);
  ctx.fillStyle = '#d85b64';
  for (let i = 0; i < 7; i += 1) ctx.fillRect(-1, -1 + i * 0.29, 2, 0.145);
  ctx.fillStyle = '#355a9e';
  ctx.fillRect(-1, -1, 1.12, 1.08);
  ctx.fillStyle = '#f2f5e7';
  for (let row = 0; row < 4; row += 1) {
    for (let column = 0; column < 4; column += 1) {
      starPath(ctx, -0.84 + column * 0.25, -0.83 + row * 0.24, 0.075);
      ctx.fill();
    }
  }
  const shadow = ctx.createRadialGradient(-0.4, -0.5, 0.05, 0.25, 0.3, 1.35);
  shadow.addColorStop(0, 'rgba(255,255,255,0.22)');
  shadow.addColorStop(0.5, 'rgba(15,25,56,0)');
  shadow.addColorStop(1, 'rgba(13,20,40,0.6)');
  ctx.fillStyle = shadow;
  ctx.fillRect(-1, -1, 2, 2);
  ctx.restore();
  ctx.strokeStyle = 'rgba(206,226,255,0.7)';
  ctx.lineWidth = 0.025;
  circle(ctx, 0, 0, 0.97);
  ctx.stroke();
}

function drawDonut(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '250,142,180', 0.18);
  ctx.save();
  ctx.rotate(-0.14);
  const dough = ctx.createLinearGradient(-0.6, -0.9, 0.7, 1);
  dough.addColorStop(0, '#ffd59c');
  dough.addColorStop(0.65, '#d69055');
  dough.addColorStop(1, '#8e583c');
  ctx.fillStyle = dough;
  ctx.beginPath();
  ctx.arc(0, 0, 1.03, 0, TAU);
  ctx.arc(0, 0, 0.35, 0, TAU);
  ctx.fill('evenodd');
  const icing = ctx.createLinearGradient(-0.5, -1, 0.5, 1);
  icing.addColorStop(0, '#ffd1dc');
  icing.addColorStop(0.55, '#f28eac');
  icing.addColorStop(1, '#c15d89');
  ctx.fillStyle = icing;
  ctx.beginPath();
  for (let i = 0; i <= 90; i += 1) {
    const angle = i * TAU / 90;
    const radius = 0.91 + Math.sin(angle * 7 + 0.4) * 0.055 + Math.sin(angle * 3) * 0.022;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius - 0.035;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.moveTo(0.39, -0.035);
  ctx.arc(0, -0.035, 0.39, 0, TAU);
  ctx.fill('evenodd');
  const colors = ['#ffefac', '#a9e4ef', '#fff3dc', '#af9ee9', '#7e5773'];
  ctx.lineCap = 'round';
  ctx.lineWidth = 0.038;
  for (let i = 0; i < 26; i += 1) {
    const angle = i * 2.399963;
    const radius = 0.5 + (i % 5) * 0.073;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius - 0.035;
    ctx.strokeStyle = colors[i % colors.length]!;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(angle + 0.7) * 0.1, y + Math.sin(angle + 0.7) * 0.1);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,237,226,0.6)';
  ctx.lineWidth = 0.025;
  ctx.beginPath();
  ctx.arc(0, 0, 0.94, Math.PI * 1.1, Math.PI * 1.7);
  ctx.stroke();
  ctx.restore();
}

function drawDeath(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '255,68,81', 0.26);
  // 黒曜石の装甲と四本の砲塔をもつ、角張った独自の兵器天体。
  for (let i = 0; i < 4; i += 1) {
    ctx.save();
    ctx.rotate(Math.PI / 4 + i * Math.PI / 2);
    ctx.fillStyle = '#302338';
    ctx.strokeStyle = '#a35c71';
    ctx.lineWidth = 0.025;
    polygon(ctx, [[0.5, -0.16], [1.16, -0.16], [1.38, -0.09], [1.38, 0.09], [1.16, 0.16], [0.5, 0.16]]);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#fd6f7f';
    ctx.fillRect(1.2, -0.08, 0.13, 0.16);
    ctx.strokeStyle = '#f69e99';
    ctx.beginPath();
    ctx.moveTo(0.84, -0.075);
    ctx.lineTo(1.15, -0.075);
    ctx.stroke();
    ctx.restore();
  }
  const armor = ctx.createLinearGradient(-0.75, -1, 0.75, 1);
  armor.addColorStop(0, '#5b5269');
  armor.addColorStop(0.42, '#302d42');
  armor.addColorStop(1, '#141927');
  ctx.fillStyle = armor;
  ctx.strokeStyle = '#9a6f84';
  ctx.lineWidth = 0.035;
  regularPolygon(ctx, 8, 0.96, Math.PI / 8);
  ctx.fill();
  ctx.stroke();
  for (let i = 0; i < 8; i += 1) {
    const angle = Math.PI / 8 + i * TAU / 8;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(142,110,145,0.16)' : 'rgba(5,9,19,0.25)';
    polygon(ctx, [[Math.cos(angle) * 0.94, Math.sin(angle) * 0.94],
      [Math.cos(angle + TAU / 8) * 0.94, Math.sin(angle + TAU / 8) * 0.94], [0, 0]]);
    ctx.fill();
  }
  ctx.strokeStyle = '#e66378';
  ctx.lineWidth = 0.02;
  regularPolygon(ctx, 4, 0.58, 0);
  ctx.stroke();
  const core = ctx.createLinearGradient(-0.2, -0.3, 0.25, 0.35);
  core.addColorStop(0, '#ffd7b7');
  core.addColorStop(0.35, '#ff6c76');
  core.addColorStop(1, '#b8285a');
  ctx.fillStyle = core;
  regularPolygon(ctx, 4, 0.33, 0);
  ctx.fill();
}

function drawCyber(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '65,232,235', 0.27);
  const core = ctx.createLinearGradient(-0.8, -1, 0.8, 1);
  core.addColorStop(0, '#254e65');
  core.addColorStop(0.5, '#102d43');
  core.addColorStop(1, '#091925');
  ctx.fillStyle = core;
  ctx.strokeStyle = '#72eee8';
  ctx.lineWidth = 0.035;
  regularPolygon(ctx, 6, 1.06, -Math.PI / 6);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = 'rgba(86,177,210,0.65)';
  ctx.lineWidth = 0.018;
  regularPolygon(ctx, 6, 0.87, -Math.PI / 6);
  ctx.stroke();
  for (let i = 0; i < 6; i += 1) {
    ctx.save();
    ctx.rotate(i * TAU / 6);
    ctx.strokeStyle = i % 2 === 0 ? '#6cf7e3' : '#77b9ff';
    ctx.lineWidth = 0.025;
    ctx.beginPath();
    ctx.moveTo(0.24, -0.08);
    ctx.lineTo(0.46, -0.08);
    ctx.lineTo(0.6, -0.24);
    ctx.lineTo(0.79, -0.24);
    ctx.moveTo(0.35, 0.17);
    ctx.lineTo(0.64, 0.17);
    ctx.lineTo(0.72, 0.28);
    ctx.stroke();
    ctx.fillStyle = '#b6fff0';
    circle(ctx, 0.79, -0.24, 0.045);
    ctx.fill();
    ctx.fillStyle = '#74c1f3';
    circle(ctx, 0.72, 0.28, 0.028);
    ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = '#72efdf';
  ctx.strokeStyle = '#d1fff2';
  ctx.lineWidth = 0.015;
  regularPolygon(ctx, 4, 0.22, Math.PI / 4);
  ctx.fill();
  ctx.stroke();
}

function drawMutant(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '178,88,230', 0.25);
  for (let i = 0; i < 7; i += 1) {
    ctx.save();
    ctx.rotate(i * TAU / 7);
    ctx.lineCap = 'round';
    ctx.strokeStyle = i % 2 === 0 ? '#9264b6' : '#6f4c99';
    ctx.lineWidth = 0.2;
    ctx.beginPath();
    ctx.moveTo(0.45, 0);
    ctx.bezierCurveTo(1.13, -0.28, 1.37, 0.42, 1.48, 0.12);
    ctx.bezierCurveTo(1.53, -0.03, 1.31, -0.13, 1.32, 0.02);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(221,166,238,0.45)';
    ctx.lineWidth = 0.027;
    ctx.beginPath();
    ctx.moveTo(0.65, -0.02);
    ctx.bezierCurveTo(1.07, -0.1, 1.25, 0.27, 1.44, 0.18);
    ctx.stroke();
    ctx.restore();
  }
  const skin = ctx.createRadialGradient(-0.25, -0.3, 0.04, 0.1, 0.18, 1);
  skin.addColorStop(0, '#c992d8');
  skin.addColorStop(0.6, '#9c63bd');
  skin.addColorStop(1, '#503675');
  ctx.fillStyle = skin;
  ctx.beginPath();
  for (let i = 0; i <= 70; i += 1) {
    const angle = i * TAU / 70;
    const radius = 0.77 + Math.sin(angle * 5 + 0.6) * 0.07;
    const x = Math.cos(angle) * radius;
    const y = Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();
  for (const eye of [{ x: 0.03, y: 0, radius: 0.32 },
    { x: -0.38, y: -0.35, radius: 0.12 }, { x: 0.4, y: 0.37, radius: 0.11 }]) {
    ctx.fillStyle = '#f0edb5';
    circle(ctx, eye.x, eye.y, eye.radius);
    ctx.fill();
    ctx.fillStyle = '#83bba1';
    circle(ctx, eye.x + eye.radius * 0.14, eye.y + eye.radius * 0.08, eye.radius * 0.62);
    ctx.fill();
    ctx.fillStyle = '#26354a';
    circle(ctx, eye.x + eye.radius * 0.2, eye.y + eye.radius * 0.07, eye.radius * 0.31);
    ctx.fill();
    ctx.fillStyle = '#fffde4';
    circle(ctx, eye.x - eye.radius * 0.05, eye.y - eye.radius * 0.22, eye.radius * 0.16);
    ctx.fill();
  }
}

function drawCrystal(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '155,183,255', 0.3);
  const shard = (x: number, y: number, height: number, angle: number,
    left: string, right: string, light: string) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = left;
    polygon(ctx, [[0, -height], [-0.29, -height * 0.55], [-0.24, 0.6], [0, 0.83]]);
    ctx.fill();
    ctx.fillStyle = right;
    polygon(ctx, [[0, -height], [0.29, -height * 0.55], [0.24, 0.6], [0, 0.83]]);
    ctx.fill();
    ctx.strokeStyle = light;
    ctx.lineWidth = 0.022;
    polygon(ctx, [[0, -height], [-0.29, -height * 0.55], [-0.24, 0.6],
      [0, 0.83], [0.24, 0.6], [0.29, -height * 0.55]]);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -height);
    ctx.lineTo(0, 0.83);
    ctx.moveTo(-0.29, -height * 0.55);
    ctx.lineTo(0, -height * 0.38);
    ctx.lineTo(0.29, -height * 0.55);
    ctx.stroke();
    ctx.restore();
  };
  shard(-0.5, 0.14, 0.87, -0.48, '#7a89cc', '#454d94', '#b7ceff');
  shard(0.49, 0.14, 1, 0.42, '#9ecce4', '#597cbb', '#d3f9ff');
  shard(-0.12, -0.08, 1.32, -0.08, '#c5d6ff', '#8293cc', '#efffff');
  shard(0.25, 0.37, 0.55, 0.12, '#ac9ddd', '#5b679d', '#dfd8ff');
}

function drawKero(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '134,219,109', 0.25);
  const skin = ctx.createLinearGradient(-0.5, -1, 0.5, 0.9);
  skin.addColorStop(0, '#c5e997');
  skin.addColorStop(0.5, '#83bd69');
  skin.addColorStop(1, '#418265');
  ctx.fillStyle = skin;
  for (const side of [-1, 1]) {
    circle(ctx, side * 0.54, -0.56, 0.41);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.ellipse(0, 0.13, 0.98, 0.73, 0, 0, TAU);
  ctx.fill();
  for (const side of [-1, 1]) {
    ctx.fillStyle = '#f1f5d1';
    circle(ctx, side * 0.54, -0.6, 0.27);
    ctx.fill();
    ctx.fillStyle = '#2f4a47';
    circle(ctx, side * 0.54, -0.58, 0.14);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    circle(ctx, side * 0.54 - 0.045, -0.64, 0.047);
    ctx.fill();
    ctx.fillStyle = 'rgba(234,170,132,0.66)';
    ctx.beginPath();
    ctx.ellipse(side * 0.68, 0.24, 0.15, 0.09, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#547f59';
    circle(ctx, side * 0.14, 0.05, 0.026);
    ctx.fill();
  }
  ctx.strokeStyle = '#335b4c';
  ctx.lineWidth = 0.038;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-0.48, 0.29);
  ctx.quadraticCurveTo(0, 0.64, 0.48, 0.29);
  ctx.stroke();
}

function drawRainbow(ctx: CanvasRenderingContext2D): void {
  halo(ctx, '189,142,255', 0.27);
  const rainbow = ctx.createLinearGradient(0, -1.3, 0, 1.15);
  const colors = ['#ff7b8d', '#ffb16d', '#ffec91', '#a4e8ad', '#82d6ef', '#97b5ff', '#caa0ef'];
  colors.forEach((color, index) => rainbow.addColorStop(index / (colors.length - 1), color));
  ctx.save();
  ctx.rotate(-0.1);
  ctx.fillStyle = rainbow;
  ctx.strokeStyle = 'rgba(255,248,255,0.85)';
  ctx.lineWidth = 0.035;
  ctx.lineJoin = 'round';
  starPath(ctx, 0, 0, 1.25, 0.56);
  ctx.fill();
  ctx.stroke();
  ctx.save();
  starPath(ctx, 0, 0, 1.25, 0.56);
  ctx.clip();
  const shine = ctx.createLinearGradient(-0.65, -0.9, 0.55, 0.95);
  shine.addColorStop(0, 'rgba(255,255,255,0.55)');
  shine.addColorStop(0.45, 'rgba(255,255,255,0)');
  shine.addColorStop(1, 'rgba(44,41,89,0.21)');
  ctx.fillStyle = shine;
  ctx.fillRect(-1.3, -1.3, 2.6, 2.6);
  ctx.restore();
  ctx.restore();
}

/** 特殊天体を描いた場合はtrue、別の描画担当の種類ならfalseを返す。 */
export function drawExoticCelestial(ctx: CanvasRenderingContext2D, kind: CelestialKind): boolean {
  let drawn = true;
  ctx.save();
  switch (kind) {
    case 'american-star': drawAmerican(ctx); break;
    case 'donut-star': drawDonut(ctx); break;
    case 'death-star': drawDeath(ctx); break;
    case 'cyber-star': drawCyber(ctx); break;
    case 'mutant-star': drawMutant(ctx); break;
    case 'crystal-star': drawCrystal(ctx); break;
    case 'kero-star': drawKero(ctx); break;
    case 'rainbow-star': drawRainbow(ctx); break;
    default: drawn = false; break;
  }
  ctx.restore();
  return drawn;
}
