// ワームホール・未確認天体の開封・自己ベスト境界を平面図形だけで描く。
// 呼び出し元の描画状態を戻し、ゲームの計算や時計には触れない。
const TAU = Math.PI * 2;

export function drawWormhole(
  ctx: CanvasRenderingContext2D, x: number, y: number, radius: number,
  now: number, reducedMotion: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  const turn = reducedMotion ? 0 : now * 0.00065;
  ctx.fillStyle = '#080615';
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.83, 0, TAU);
  ctx.fill();
  for (let i = 0; i < 4; i += 1) {
    ctx.beginPath();
    ctx.arc(0, 0, radius * (0.6 + i * 0.16), turn + i * 1.8, turn + i * 1.8 + Math.PI * 1.42);
    ctx.lineWidth = radius * (0.075 - i * 0.009);
    ctx.strokeStyle = i % 2 === 0 ? '#ad88ff' : '#85ffe8';
    ctx.stroke();
  }
  ctx.fillStyle = '#f4eaff';
  ctx.font = `600 ${radius * 0.85}px sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('？', 0, radius * 0.02);
  ctx.restore();
}

export function drawWormholeFlight(
  ctx: CanvasRenderingContext2D, x: number, y: number, direction: { x: number; y: number },
  flightMs: number, reducedMotion: boolean,
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(direction.y, direction.x));
  ctx.globalAlpha = reducedMotion ? 0.27 : 0.48;
  for (let i = 0; i < 6; i += 1) {
    const side = i % 2 === 0 ? 1 : -1;
    const offset = reducedMotion ? i * 19 : (flightMs * 0.22 + i * 73) % 260;
    ctx.beginPath();
    ctx.moveTo(45 - offset, side * (25 + i * 5));
    ctx.quadraticCurveTo(-60 - offset, side * (39 + i * 7), -130 - offset, side * (27 + i * 5));
    ctx.strokeStyle = i % 3 === 0 ? '#c4a7ff' : '#76fce9';
    ctx.lineWidth = i % 3 === 0 ? 2.1 : 1.1;
    ctx.stroke();
  }
  ctx.restore();
}

export function drawDiscoveryShell(
  ctx: CanvasRenderingContext2D, x: number, y: number, radius: number,
  age: number, shiny: boolean, reducedMotion: boolean,
): void {
  const progress = Math.min(1, age / 0.52);
  if (progress >= 1) return;
  ctx.save();
  ctx.translate(x, y);
  if (!reducedMotion) {
    const opening = Math.max(0, (progress - 0.18) / 0.82);
    ctx.globalAlpha = 1 - opening;
    for (let i = 0; i < 7; i += 1) {
      const angle = i * TAU / 7;
      const middle = angle + TAU / 14;
      const offset = radius * opening * 0.6;
      ctx.save();
      ctx.translate(Math.cos(middle) * offset, Math.sin(middle) * offset);
      ctx.beginPath();
      ctx.moveTo(Math.cos(middle) * radius * 0.08, Math.sin(middle) * radius * 0.08);
      ctx.lineTo(Math.cos(angle + 0.08) * radius * 0.38, Math.sin(angle + 0.08) * radius * 0.38);
      ctx.arc(0, 0, radius, angle, angle + TAU / 7);
      ctx.lineTo(Math.cos(angle + TAU / 7 - 0.08) * radius * 0.45,
        Math.sin(angle + TAU / 7 - 0.08) * radius * 0.45);
      ctx.closePath();
      ctx.fillStyle = '#02040a';
      ctx.fill();
      ctx.strokeStyle = shiny ? '#ffe8a2' : '#9de8ee';
      ctx.lineWidth = 0.7 + opening;
      ctx.stroke();
      ctx.restore();
    }
  }
  ctx.globalAlpha = (1 - progress) * (reducedMotion ? 0.55 : 0.85);
  ctx.strokeStyle = shiny ? '#fff0b1' : '#b8fff0';
  ctx.lineWidth = shiny ? 2.4 : 1.2;
  ctx.beginPath();
  ctx.arc(0, 0, radius * (reducedMotion ? 1.25 : 1.02 + progress * 0.65), 0, TAU);
  ctx.stroke();
  if (shiny) {
    for (let i = 0; i < 8; i += 1) {
      const angle = i * TAU / 8 + 0.2;
      const length = radius * (reducedMotion ? 1.32 : 1.08 + progress * 0.55);
      const px = Math.cos(angle) * length;
      const py = Math.sin(angle) * length;
      const size = (i % 2 === 0 ? 7 : 4) * (1 - progress * 0.5);
      ctx.beginPath();
      ctx.moveTo(px - size, py);
      ctx.lineTo(px + size, py);
      ctx.moveTo(px, py - size);
      ctx.lineTo(px, py + size);
      ctx.stroke();
    }
  }
  ctx.restore();
}

export function drawBestBoundary(ctx: CanvasRenderingContext2D, x: number, y: number, labelBelow: boolean): void {
  ctx.save();
  ctx.translate(x, y);
  const glow = ctx.createLinearGradient(-18, 0, 18, 0);
  glow.addColorStop(0, 'rgba(255,225,142,0)');
  glow.addColorStop(0.5, 'rgba(255,225,142,0.16)');
  glow.addColorStop(1, 'rgba(255,225,142,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(-18, -180, 36, 360);
  ctx.strokeStyle = '#ffe6a4';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([10, 9]);
  ctx.beginPath();
  ctx.moveTo(0, -180);
  ctx.lineTo(0, 180);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.fillStyle = '#fff0bd';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(0, side * 181);
    ctx.lineTo(-5, side * 190);
    ctx.lineTo(5, side * 190);
    ctx.closePath();
    ctx.fill();
  }
  ctx.font = '600 17px "Noto Sans JP", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('自己ベスト', 0, labelBelow ? 215 : -202);
  ctx.restore();
}
