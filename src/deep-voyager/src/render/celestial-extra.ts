// 70種への追加天体のうち、地球以外の19種を描く。
// ほかの図柄と同じく、中心を原点・本体半径を約1にそろえた平面の絵で、ゲームと図鑑・バッジに共用する。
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

function glow(ctx: CanvasRenderingContext2D, color: string, radius = 1.85, strength = 0.25): void {
  const fill = ctx.createRadialGradient(0, 0, 0.2, 0, 0, radius);
  fill.addColorStop(0, `rgba(${color},${strength})`);
  fill.addColorStop(0.5, `rgba(${color},${strength * 0.36})`);
  fill.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = fill;
  circle(ctx, 0, 0, radius);
  ctx.fill();
}

function ball(ctx: CanvasRenderingContext2D, x: number, y: number, radius: number,
  light: string, middle: string, dark: string): void {
  const fill = ctx.createRadialGradient(x - radius * 0.35, y - radius * 0.4, radius * 0.05,
    x + radius * 0.1, y + radius * 0.15, radius * 1.15);
  fill.addColorStop(0, light);
  fill.addColorStop(0.5, middle);
  fill.addColorStop(1, dark);
  ctx.fillStyle = fill;
  circle(ctx, x, y, radius);
  ctx.fill();
}

function clipped(ctx: CanvasRenderingContext2D, radius: number, draw: () => void): void {
  ctx.save();
  circle(ctx, 0, 0, radius);
  ctx.clip();
  draw();
  ctx.restore();
}

function sparkle(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, color: string): void {
  ctx.fillStyle = color;
  polygon(ctx, [[x, y - size], [x + size * 0.28, y - size * 0.28], [x + size, y], [x + size * 0.28, y + size * 0.28],
    [x, y + size], [x - size * 0.28, y + size * 0.28], [x - size, y], [x - size * 0.28, y - size * 0.28]]);
  ctx.fill();
}

function gasGiant(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '230,168,120');
  ball(ctx, 0, 0, 0.98, '#fde3c4', '#d89a6a', '#7a4a33');
  clipped(ctx, 0.97, () => {
    const bands = ['#f4d2a8', '#b9764d', '#efc39a', '#9c5e3f', '#f7dcb9', '#c48558', '#e8b88c'];
    bands.forEach((color, index) => {
      const y = -0.9 + index * 0.28;
      ctx.fillStyle = color;
      ctx.globalAlpha = 0.75;
      ctx.beginPath();
      ctx.moveTo(-1.1, y);
      ctx.bezierCurveTo(-0.4, y - 0.08, 0.4, y + 0.08, 1.1, y);
      ctx.lineTo(1.1, y + 0.13);
      ctx.bezierCurveTo(0.4, y + 0.2, -0.4, y + 0.05, -1.1, y + 0.13);
      ctx.fill();
    });
    ctx.globalAlpha = 1;
    ctx.fillStyle = '#c4553a';
    ctx.beginPath(); ctx.ellipse(0.32, 0.3, 0.2, 0.11, 0, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#f8c9a8'; ctx.lineWidth = 0.025; ctx.stroke();
  });
}

function rockyMoon(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '190,186,180', 1.6, 0.18);
  ball(ctx, 0, 0, 0.95, '#efece6', '#aaa49c', '#4f4b47');
  clipped(ctx, 0.94, () => {
    for (const [x, y, r] of [[-0.35, -0.3, 0.2], [0.3, -0.45, 0.12], [0.4, 0.2, 0.24], [-0.2, 0.45, 0.14],
      [-0.62, 0.15, 0.1], [0.05, 0.02, 0.08], [0.68, -0.15, 0.08]] as const) {
      ctx.fillStyle = 'rgba(70,64,58,0.55)';
      circle(ctx, x, y, r); ctx.fill();
      ctx.strokeStyle = 'rgba(250,248,240,0.55)'; ctx.lineWidth = 0.03;
      ctx.beginPath(); ctx.arc(x, y, r, 2.2, 5.2); ctx.stroke();
    }
  });
}

function asteroid(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '170,140,110', 1.5, 0.15);
  const shape: Point[] = [[-0.92, -0.12], [-0.6, -0.62], [-0.08, -0.78], [0.45, -0.58], [0.88, -0.2],
    [0.82, 0.3], [0.42, 0.66], [-0.15, 0.62], [-0.62, 0.48]];
  const fill = ctx.createLinearGradient(-0.9, -0.7, 0.8, 0.6);
  fill.addColorStop(0, '#d8c3a6'); fill.addColorStop(0.5, '#8f7863'); fill.addColorStop(1, '#423428');
  ctx.fillStyle = fill;
  polygon(ctx, shape); ctx.fill();
  ctx.strokeStyle = '#e9d8bf'; ctx.lineWidth = 0.025; ctx.stroke();
  ctx.fillStyle = 'rgba(60,46,36,0.6)';
  for (const [x, y, r] of [[-0.35, -0.2, 0.15], [0.28, -0.25, 0.1], [0.2, 0.28, 0.17], [-0.4, 0.28, 0.08]] as const) {
    circle(ctx, x, y, r); ctx.fill();
  }
  ctx.fillStyle = '#9b8670';
  circle(ctx, 1.25, -0.6, 0.13); ctx.fill();
  circle(ctx, -1.2, 0.72, 0.09); ctx.fill();
}

function dustCloud(ctx: CanvasRenderingContext2D): void {
  for (const [x, y, r, color] of [[-0.45, 0.1, 0.75, '150,160,230'], [0.35, -0.2, 0.8, '190,150,230'],
    [0.2, 0.45, 0.6, '130,190,230'], [-0.15, -0.45, 0.55, '220,170,230']] as const) {
    const fill = ctx.createRadialGradient(x, y, 0.05, x, y, r);
    fill.addColorStop(0, `rgba(${color},0.7)`);
    fill.addColorStop(0.6, `rgba(${color},0.3)`);
    fill.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = fill;
    circle(ctx, x, y, r); ctx.fill();
  }
  for (const [x, y, s] of [[-0.1, 0, 0.16], [0.45, 0.2, 0.09], [-0.5, -0.25, 0.07], [0.15, -0.5, 0.06]] as const) {
    sparkle(ctx, x, y, s, '#ffffff');
  }
}

function ringedPlanet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '232,211,154');
  ctx.save();
  ctx.rotate(-0.35);
  ctx.strokeStyle = '#cdb27a'; ctx.lineWidth = 0.14;
  ctx.beginPath(); ctx.ellipse(0, 0, 1.55, 0.42, 0, Math.PI, TAU); ctx.stroke();
  ctx.restore();
  ball(ctx, 0, 0, 0.82, '#fff3cf', '#e2c27e', '#8e6c3a');
  clipped(ctx, 0.81, () => {
    ctx.strokeStyle = 'rgba(180,140,80,0.45)'; ctx.lineWidth = 0.1;
    for (const y of [-0.4, -0.05, 0.3]) {
      ctx.beginPath(); ctx.moveTo(-1, y); ctx.quadraticCurveTo(0, y + 0.1, 1, y); ctx.stroke();
    }
  });
  ctx.save();
  ctx.rotate(-0.35);
  ctx.strokeStyle = '#f2dfa7'; ctx.lineWidth = 0.14;
  ctx.beginPath(); ctx.ellipse(0, 0, 1.55, 0.42, 0, 0, Math.PI); ctx.stroke();
  ctx.strokeStyle = '#a88a52'; ctx.lineWidth = 0.03;
  ctx.beginPath(); ctx.ellipse(0, 0, 1.38, 0.36, 0, 0, Math.PI); ctx.stroke();
  ctx.restore();
}

function forestPlanet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '111,198,111');
  ball(ctx, 0, 0, 0.96, '#c9f5b0', '#4f9e4c', '#1e4a2a');
  clipped(ctx, 0.95, () => {
    ctx.fillStyle = '#2f7a3a';
    for (let i = 0; i < 16; i += 1) {
      const x = -0.85 + (i % 6) * 0.34 + (Math.floor(i / 6) % 2) * 0.17;
      const y = -0.6 + Math.floor(i / 6) * 0.5;
      polygon(ctx, [[x, y - 0.22], [x + 0.13, y + 0.08], [x - 0.13, y + 0.08]]);
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(120,200,240,0.7)';
    ctx.beginPath(); ctx.ellipse(-0.35, 0.55, 0.28, 0.12, 0.3, 0, TAU); ctx.fill();
  });
}

function candyPlanet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '255,156,207');
  ball(ctx, 0, 0, 0.95, '#ffffff', '#ffc6e2', '#e0569b');
  clipped(ctx, 0.94, () => {
    ctx.strokeStyle = '#ff5fa8'; ctx.lineWidth = 0.17;
    ctx.beginPath();
    for (let t = 0; t < 6 * Math.PI; t += 0.1) {
      const r = t * 0.05;
      const x = Math.cos(t) * r;
      const y = Math.sin(t) * r;
      if (t === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  });
  ctx.fillStyle = 'rgba(255,255,255,0.7)';
  ctx.beginPath(); ctx.ellipse(-0.38, -0.45, 0.2, 0.09, -0.6, 0, TAU); ctx.fill();
}

function puddingStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '246,207,107');
  const body = ctx.createLinearGradient(0, -0.6, 0, 0.9);
  body.addColorStop(0, '#fff3b8'); body.addColorStop(1, '#e3a93a');
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.moveTo(-0.55, -0.45); ctx.lineTo(0.55, -0.45); ctx.lineTo(0.85, 0.75);
  ctx.quadraticCurveTo(0, 0.95, -0.85, 0.75); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#7a3d14';
  ctx.beginPath();
  ctx.moveTo(-0.6, -0.42); ctx.quadraticCurveTo(-0.62, -0.78, 0, -0.8); ctx.quadraticCurveTo(0.62, -0.78, 0.6, -0.42);
  ctx.quadraticCurveTo(0.45, -0.25, 0.3, -0.38); ctx.quadraticCurveTo(0.1, -0.2, -0.1, -0.36);
  ctx.quadraticCurveTo(-0.35, -0.2, -0.6, -0.42); ctx.fill();
  ctx.fillStyle = '#5b3a1c';
  circle(ctx, -0.25, 0.2, 0.06); ctx.fill();
  circle(ctx, 0.25, 0.2, 0.06); ctx.fill();
  ctx.strokeStyle = '#5b3a1c'; ctx.lineWidth = 0.04;
  ctx.beginPath(); ctx.arc(0, 0.3, 0.1, 0.2, Math.PI - 0.2); ctx.stroke();
  ctx.fillStyle = '#e8434f';
  circle(ctx, 0, -0.92, 0.13); ctx.fill();
}

function cloudPlanet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '220,235,255');
  ball(ctx, 0, 0, 0.95, '#ffffff', '#cfe0f5', '#7f93b3');
  clipped(ctx, 0.94, () => {
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    for (const [x, y] of [[-0.5, -0.45], [0.1, -0.15], [0.55, 0.35], [-0.35, 0.45]] as const) {
      for (const [dx, r] of [[-0.18, 0.15], [0, 0.2], [0.2, 0.15]] as const) {
        circle(ctx, x + dx, y, r); ctx.fill();
      }
    }
  });
}

function meteor(ctx: CanvasRenderingContext2D): void {
  const tail = ctx.createLinearGradient(-1.6, 1.0, 0.4, -0.3);
  tail.addColorStop(0, 'rgba(255,240,160,0)');
  tail.addColorStop(1, 'rgba(255,245,190,0.95)');
  ctx.fillStyle = tail;
  polygon(ctx, [[0.42, -0.5], [-1.7, 1.1], [0.62, -0.18]]); ctx.fill();
  glow(ctx, '255,240,160', 1.2, 0.35);
  ctx.fillStyle = '#fff6b0';
  const r = 0.55;
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const a = -Math.PI / 2 + i * TAU / 10;
    const rr = i % 2 === 0 ? r : r * 0.45;
    const x = 0.45 + Math.cos(a) * rr;
    const y = -0.35 + Math.sin(a) * rr;
    if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 0.03; ctx.stroke();
}

function polkaPlanet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '127,208,255');
  ball(ctx, 0, 0, 0.95, '#d8f2ff', '#5fb7ea', '#23578f');
  clipped(ctx, 0.94, () => {
    ctx.fillStyle = '#ffffff';
    for (const [x, y, r] of [[-0.5, -0.4, 0.18], [0.2, -0.55, 0.12], [0.55, -0.05, 0.2], [-0.1, 0.05, 0.14],
      [-0.6, 0.35, 0.12], [0.2, 0.55, 0.17], [0.75, 0.55, 0.1]] as const) {
      circle(ctx, x, y, r); ctx.fill();
    }
  });
}

function starCluster(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '188,216,255', 1.7, 0.3);
  for (const [x, y, s] of [[0, 0, 0.32], [-0.5, -0.35, 0.22], [0.5, -0.45, 0.2], [0.55, 0.35, 0.24],
    [-0.45, 0.45, 0.18], [-0.1, -0.7, 0.14], [0.05, 0.65, 0.15], [-0.85, 0.05, 0.12], [0.88, -0.05, 0.12]] as const) {
    const fill = ctx.createRadialGradient(x, y, 0, x, y, s * 1.4);
    fill.addColorStop(0, 'rgba(230,240,255,0.9)');
    fill.addColorStop(1, 'rgba(150,190,255,0)');
    ctx.fillStyle = fill;
    circle(ctx, x, y, s * 1.4); ctx.fill();
    sparkle(ctx, x, y, s, '#f4f8ff');
  }
}

function crescentMoon(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '255,240,184');
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, 0.95, 0, TAU);
  ctx.arc(0.42, -0.18, 0.82, 0, TAU, true);
  const fill = ctx.createLinearGradient(-0.9, -0.6, 0.4, 0.8);
  fill.addColorStop(0, '#fffbe0'); fill.addColorStop(1, '#e6b94f');
  ctx.fillStyle = fill;
  ctx.fill('evenodd');
  ctx.restore();
  sparkle(ctx, 0.62, 0.42, 0.13, '#fff6c8');
  sparkle(ctx, 0.25, -0.6, 0.08, '#fff6c8');
}

function bubblePlanet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '200,243,255', 1.6, 0.18);
  const fill = ctx.createRadialGradient(-0.2, -0.25, 0.1, 0, 0, 0.98);
  fill.addColorStop(0, 'rgba(255,255,255,0.12)');
  fill.addColorStop(0.75, 'rgba(180,230,255,0.25)');
  fill.addColorStop(0.9, 'rgba(255,170,230,0.55)');
  fill.addColorStop(1, 'rgba(170,255,220,0.8)');
  ctx.fillStyle = fill;
  circle(ctx, 0, 0, 0.97); ctx.fill();
  const rim = ctx.createLinearGradient(-1, -1, 1, 1);
  ['#ff9ad5', '#ffe08a', '#8affc8', '#8ac8ff', '#c79aff'].forEach((color, i) => rim.addColorStop(i / 4, color));
  ctx.strokeStyle = rim; ctx.lineWidth = 0.05;
  circle(ctx, 0, 0, 0.97); ctx.stroke();
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.beginPath(); ctx.ellipse(-0.42, -0.45, 0.22, 0.1, -0.7, 0, TAU); ctx.fill();
  circle(ctx, -0.12, -0.66, 0.05); ctx.fill();
}

function auroraPlanet(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '125,255,198');
  ball(ctx, 0, 0, 0.92, '#f2fbff', '#9ab8d6', '#2c3f63');
  for (const [y, flip] of [[-0.78, 1], [0.78, -1]] as const) {
    for (let i = 0; i < 3; i += 1) {
      const fill = ctx.createLinearGradient(0, y, 0, y - flip * 0.6);
      fill.addColorStop(0, `rgba(${i === 1 ? '190,120,255' : '110,255,190'},0.85)`);
      fill.addColorStop(1, 'rgba(110,255,190,0)');
      ctx.fillStyle = fill;
      ctx.beginPath();
      const x0 = -0.75 + i * 0.12;
      ctx.moveTo(x0, y);
      ctx.bezierCurveTo(-0.3, y - flip * (0.15 + i * 0.05), 0.3, y + flip * 0.1, 0.75 - i * 0.12, y);
      ctx.lineTo(0.75 - i * 0.12, y - flip * (0.45 - i * 0.08));
      ctx.bezierCurveTo(0.3, y - flip * 0.35, -0.3, y - flip * (0.6 - i * 0.05), x0, y - flip * (0.45 - i * 0.08));
      ctx.fill();
    }
  }
}

function origamiStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '255,178,178');
  const faces: [readonly Point[], string][] = [
    [[[-1.15, -0.25], [-0.1, 0.1], [-0.35, 0.45]], '#ffd2d2'],
    [[[1.2, -0.75], [0.15, 0.1], [0.3, 0.42]], '#ff9f9f'],
    [[[-0.1, 0.1], [0.15, 0.1], [0.3, 0.42], [-0.35, 0.45]], '#ffbcbc'],
    [[[-0.35, 0.45], [0.3, 0.42], [0, 0.85]], '#e87878'],
    [[[-0.1, 0.1], [-0.55, -0.6], [-0.35, -0.65], [0.15, 0.1]], '#ffe3e3'],
    [[[-0.55, -0.6], [-0.85, -0.55], [-0.35, -0.65]], '#e87878'],
  ];
  for (const [points, color] of faces) {
    ctx.fillStyle = color;
    polygon(ctx, points); ctx.fill();
    ctx.strokeStyle = '#fff3f3'; ctx.lineWidth = 0.02; ctx.stroke();
  }
}

function ufoStar(ctx: CanvasRenderingContext2D): void {
  glow(ctx, '169,240,198');
  const beam = ctx.createLinearGradient(0, 0.2, 0, 1.4);
  beam.addColorStop(0, 'rgba(190,255,220,0.55)'); beam.addColorStop(1, 'rgba(190,255,220,0)');
  ctx.fillStyle = beam;
  polygon(ctx, [[-0.25, 0.2], [0.25, 0.2], [0.7, 1.4], [-0.7, 1.4]]); ctx.fill();
  ball(ctx, 0, -0.25, 0.45, '#eaffff', '#8fe0d0', '#2f7d74');
  const disc = ctx.createLinearGradient(0, -0.2, 0, 0.35);
  disc.addColorStop(0, '#e9eef5'); disc.addColorStop(1, '#5d6b80');
  ctx.fillStyle = disc;
  ctx.beginPath(); ctx.ellipse(0, 0.05, 1.2, 0.32, 0, 0, TAU); ctx.fill();
  ctx.strokeStyle = '#f6fbff'; ctx.lineWidth = 0.025; ctx.stroke();
  ctx.fillStyle = '#fff59a';
  for (let i = -2; i <= 2; i += 1) { circle(ctx, i * 0.4, 0.1, 0.07); ctx.fill(); }
}

function sun(ctx: CanvasRenderingContext2D): void {
  // 太陽：コロナ・プロミネンス・粒状斑・黒点。ゲームの絵柄より少し写実寄り
  const corona = ctx.createRadialGradient(0, 0, 0.8, 0, 0, 2);
  corona.addColorStop(0, 'rgba(255,214,120,0.75)');
  corona.addColorStop(0.35, 'rgba(255,170,70,0.28)');
  corona.addColorStop(1, 'rgba(255,140,40,0)');
  ctx.fillStyle = corona;
  circle(ctx, 0, 0, 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,120,60,0.85)';
  for (const [angle, size] of [[-0.9, 0.28], [2.3, 0.22], [3.9, 0.18]] as const) {
    ctx.save();
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0.92, -size * 0.6);
    ctx.bezierCurveTo(1.2 + size, -size, 1.25 + size, size, 0.92, size * 0.6);
    ctx.lineTo(0.95, size * 0.3);
    ctx.bezierCurveTo(1.12 + size * 0.5, size * 0.4, 1.12 + size * 0.5, -size * 0.4, 0.95, -size * 0.3);
    ctx.fill();
    ctx.restore();
  }
  const body = ctx.createRadialGradient(-0.15, -0.15, 0.05, 0, 0, 1);
  body.addColorStop(0, '#fffbe6'); body.addColorStop(0.45, '#ffd25a');
  body.addColorStop(0.85, '#f28a1e'); body.addColorStop(1, '#c4520f');
  ctx.fillStyle = body;
  circle(ctx, 0, 0, 1); ctx.fill();
  clipped(ctx, 0.99, () => {
    // 粒状斑：決まった擬似乱数で散らし、渦巻きの模様にならないようにする
    let seed = 7;
    const next = (): number => { seed = (seed * 16_807) % 2_147_483_647; return seed / 2_147_483_647; };
    for (let i = 0; i < 320; i += 1) {
      const a = next() * TAU;
      const r = Math.sqrt(next()) * 0.98;
      ctx.fillStyle = next() < 0.4 ? 'rgba(255,250,210,0.16)' : 'rgba(190,90,10,0.12)';
      circle(ctx, Math.cos(a) * r, Math.sin(a) * r, 0.04 + next() * 0.035); ctx.fill();
    }
    for (const [x, y, r] of [[0.32, -0.12, 0.07], [0.42, -0.05, 0.045], [-0.38, 0.35, 0.055]] as const) {
      ctx.fillStyle = 'rgba(120,50,10,0.55)'; circle(ctx, x, y, r * 1.7); ctx.fill();
      ctx.fillStyle = '#3a1606'; circle(ctx, x, y, r); ctx.fill();
    }
  });
}

function solarSystem(ctx: CanvasRenderingContext2D): void {
  // 太陽と八つの惑星。軌道は少し傾けた楕円にして、全体を本体半径の約1.9倍に収める
  glow(ctx, '255,210,122', 0.9, 0.5);
  const tilt = 0.42;
  const orbits = [0.42, 0.56, 0.72, 0.88, 1.18, 1.42, 1.64, 1.84];
  ctx.strokeStyle = 'rgba(200,220,255,0.35)'; ctx.lineWidth = 0.014;
  for (const r of orbits) { ctx.beginPath(); ctx.ellipse(0, 0, r, r * tilt, -0.2, 0, TAU); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(190,170,140,0.35)'; ctx.lineWidth = 0.05;
  ctx.beginPath(); ctx.ellipse(0, 0, 1.03, 1.03 * tilt, -0.2, 0, TAU); ctx.stroke();
  const sunFill = ctx.createRadialGradient(-0.05, -0.05, 0.02, 0, 0, 0.3);
  sunFill.addColorStop(0, '#fffbe0'); sunFill.addColorStop(0.6, '#ffc94a'); sunFill.addColorStop(1, '#f07a1a');
  ctx.fillStyle = sunFill;
  circle(ctx, 0, 0, 0.28); ctx.fill();
  const planets: [number, number, number, string, string][] = [
    [0, 2.1, 0.04, '#d8cfc4', '#7c7266'],
    [1, 0.6, 0.06, '#fff0c8', '#c9a15e'],
    [2, 4.2, 0.065, '#bfe3ff', '#2d6fb5'],
    [3, 1.3, 0.05, '#ffbf9a', '#b5502c'],
    [4, 3.4, 0.13, '#ffe7c7', '#b77b4f'],
    [5, 5.6, 0.11, '#fff0c8', '#c7a463'],
    [6, 0.2, 0.08, '#e6ffff', '#5fb9c9'],
    [7, 2.8, 0.08, '#cfe0ff', '#3a5fc4'],
  ];
  for (const [index, angle, radius, light, dark] of planets) {
    const r = orbits[index]!;
    const ex = Math.cos(angle) * r;
    const ey = Math.sin(angle) * r * tilt;
    const x = ex * Math.cos(-0.2) - ey * Math.sin(-0.2);
    const y = ex * Math.sin(-0.2) + ey * Math.cos(-0.2);
    ball(ctx, x, y, radius, light, light, dark);
    if (index === 5) {
      ctx.strokeStyle = '#e8d29a'; ctx.lineWidth = 0.025;
      ctx.beginPath(); ctx.ellipse(x, y, radius * 2, radius * 0.6, -0.3, 0, TAU); ctx.stroke();
    }
  }
}

export function drawExtraCelestial(ctx: CanvasRenderingContext2D, kind: CelestialKind): boolean {
  ctx.save();
  let drawn = true;
  switch (kind) {
    case 'gas-giant': gasGiant(ctx); break;
    case 'rocky-moon': rockyMoon(ctx); break;
    case 'asteroid': asteroid(ctx); break;
    case 'dust-cloud': dustCloud(ctx); break;
    case 'ringed-planet': ringedPlanet(ctx); break;
    case 'forest-planet': forestPlanet(ctx); break;
    case 'candy-planet': candyPlanet(ctx); break;
    case 'pudding-star': puddingStar(ctx); break;
    case 'cloud-planet': cloudPlanet(ctx); break;
    case 'meteor': meteor(ctx); break;
    case 'polka-planet': polkaPlanet(ctx); break;
    case 'star-cluster': starCluster(ctx); break;
    case 'crescent-moon': crescentMoon(ctx); break;
    case 'bubble-planet': bubblePlanet(ctx); break;
    case 'aurora-planet': auroraPlanet(ctx); break;
    case 'origami-star': origamiStar(ctx); break;
    case 'ufo-star': ufoStar(ctx); break;
    case 'sun': sun(ctx); break;
    case 'solar-system': solarSystem(ctx); break;
    default: drawn = false;
  }
  ctx.restore();
  return drawn;
}
