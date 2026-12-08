// 宇宙・周回軌道・宇宙船と、飛び出す瞬間の破片を描く。描画は呼び出された時だけ行う。
import { RULES } from '../config/rules';
import { CELESTIAL_BY_KIND, RARITY_LABEL } from '../config/celestials';
import type { GameState, LaunchGrade, Vec2 } from '../core/game';
import { getExplorationRoutes, type ExplorationRoute } from '../core/exploration';
import { drawCelestial } from './celestial';
import { SHINY_PALETTES } from './celestial-palette';
import { drawBestBoundary, drawDiscoveryShell, drawWormhole, drawWormholeFlight } from './feature-effects';

const WIDTH = 1280;
const HEIGHT = 720;
const TAU = Math.PI * 2;
const CAMERA_ANCHOR = { x: WIDTH / 2, y: 380 };
const DEEP_ORBIT_ZOOM = 2.25;
const DEEP_FLIGHT_ZOOM = 0.9;
const SURVEY_ORBIT_ZOOM = 1.72;
const SURVEY_FLIGHT_ZOOM = 1;
const REDUCED_MOTION_ZOOM = 1.25;

export interface RenderFrame {
  now: number;
  deltaMs: number;
  screen: 'title' | 'countdown' | 'playing' | 'finishing' | 'result';
  reducedMotion: boolean;
}

interface Star {
  x: number;
  y: number;
  size: number;
  depth: number;
  alpha: number;
}

interface Particle extends Vec2 {
  vx: number;
  vy: number;
  angle: number;
  spin: number;
  age: number;
  life: number;
  size: number;
  color: string;
  triangle: boolean;
}

interface Ring extends Vec2 {
  age: number;
  life: number;
  radius: number;
  color: string;
  thickness?: number;
  opacity?: number;
  flash?: boolean;
  glowRadius?: number;
}

interface SpeedLine extends Vec2 {
  vx: number;
  vy: number;
  direction: Vec2;
  age: number;
  life: number;
  length: number;
  width: number;
  color: string;
}

interface TrailPoint extends Vec2 {
  age: number;
}

interface DestructionEffect {
  source: Vec2;
  sourceRadius: number;
  target: Vec2;
  age: number;
  shiny: boolean;
  particles: Particle[];
}

const PALETTES = [
  { light: '#fff6ce', body: '#f8b45e', dark: '#8c402d', glow: '248,174,87' },
  { light: '#d5fff4', body: '#5ed8cd', dark: '#155d73', glow: '94,216,205' },
  { light: '#f3e3ff', body: '#b197ed', dark: '#443c86', glow: '174,147,234' },
  { light: '#ffe9dd', body: '#f18e7d', dark: '#8c344e', glow: '241,142,125' },
];

function wrap(value: number, maximum: number): number {
  return ((value % maximum) + maximum) % maximum;
}

function disk(ctx: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

function randomSource(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function colorComponents(hex: string): string {
  return `${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)}`;
}

export class Renderer {
  private readonly ctx: CanvasRenderingContext2D;
  private readonly backdrop: HTMLCanvasElement;
  private readonly planetSprites: HTMLCanvasElement[];
  private readonly stars: Star[] = [];
  private readonly random = randomSource(487123);
  private readonly camera: Vec2 = { x: 0, y: 0 };
  private readonly drawOrigin: Vec2 = { x: 0, y: 0 };
  private readonly surveyBackdrop: Vec2 = { x: 0, y: 0 };
  private readonly previousSurveyCamera: Vec2 = { x: 0, y: 0 };
  private cameraZoom = DEEP_ORBIT_ZOOM;
  private flightAnchor: Vec2 | null = null;
  private readonly trail: TrailPoint[] = [];
  private readonly particles: Particle[] = [];
  private readonly rings: Ring[] = [];
  private readonly speedLines: SpeedLine[] = [];
  private readonly lastShipScreen: Vec2 = { ...CAMERA_ANCHOR };
  private destruction: DestructionEffect | null = null;
  private destructionSnapshot: HTMLCanvasElement | null = null;
  private viewportWidth = WIDTH;
  private viewportHeight = HEIGHT;
  private pixelRatio = 1;
  private scale = 1;
  private offsetX = 0;
  private offsetY = 0;
  private impactAge = 10;
  private captureAge = 1;
  private perfectChain = 0;
  private personalBestLy = 0;
  private bestCrossed = false;
  private bestBoundary: Vec2 | null = null;
  private discoveryReveal: { id: string; x: number; y: number; age: number; shiny: boolean } | null = null;
  private impactGrade: LaunchGrade = 'normal';
  private reducedMotion = false;
  private cameraReady = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('このブラウザではゲーム画面を描画できません。');
    this.ctx = ctx;
    this.backdrop = this.createBackdrop();
    this.planetSprites = PALETTES.map((_, i) => this.createPlanet(i));
    for (let i = 0; i < 180; i += 1) {
      this.stars.push({
        x: this.random() * WIDTH,
        y: this.random() * HEIGHT,
        size: 0.45 + this.random() * 1.25,
        depth: 0.2 + this.random() * 0.8,
        alpha: 0.18 + this.random() * 0.66,
      });
    }
    this.resize();
  }

  resize(): void {
    const bounds = this.canvas.getBoundingClientRect();
    this.viewportWidth = Math.max(1, bounds.width);
    this.viewportHeight = Math.max(1, bounds.height);
    this.pixelRatio = Math.min(3, window.devicePixelRatio || 1);
    this.canvas.width = Math.round(this.viewportWidth * this.pixelRatio);
    this.canvas.height = Math.round(this.viewportHeight * this.pixelRatio);
    this.scale = Math.min(this.viewportWidth / WIDTH, this.viewportHeight / HEIGHT);
    this.offsetX = (this.viewportWidth - WIDTH * this.scale) / 2;
    this.offsetY = (this.viewportHeight - HEIGHT * this.scale) / 2;
  }

  reset(game: GameState, personalBestLy = 0): void {
    this.perfectChain = 0;
    this.personalBestLy = game.mode === 'deep' && Number.isFinite(personalBestLy)
      ? Math.max(0, personalBestLy) : 0;
    this.bestCrossed = false;
    this.bestBoundary = null;
    this.discoveryReveal = null;
    this.camera.x = game.star.x;
    this.camera.y = game.star.y;
    this.surveyBackdrop.x = this.camera.x;
    this.surveyBackdrop.y = this.camera.y;
    this.previousSurveyCamera.x = this.camera.x;
    this.previousSurveyCamera.y = this.camera.y;
    this.cameraZoom = this.orbitZoom(game);
    this.flightAnchor = null;
    this.cameraReady = true;
    this.trail.length = 0;
    this.particles.length = 0;
    this.rings.length = 0;
    this.speedLines.length = 0;
    this.impactAge = 10;
    this.captureAge = 1;
    this.impactGrade = 'normal';
    this.destruction = null;
    this.lastShipScreen.x = CAMERA_ANCHOR.x + (game.position.x - game.star.x) * this.cameraZoom;
    this.lastShipScreen.y = CAMERA_ANCHOR.y + (game.position.y - game.star.y) * this.cameraZoom;
  }

  launch(game: GameState, grade: LaunchGrade, perfectChain = 0): void {
    this.perfectChain = game.mode === 'deep' && (grade === 'perfect' || grade === 'good')
      ? Math.max(0, perfectChain) : 0;
    this.bestBoundary = this.locateBestBoundary(game);
    this.anchorFlightCamera(game, true);
    if (grade === 'failed') {
      this.failedLaunch(game);
      return;
    }
    const perfect = grade === 'perfect';
    const rewarded = grade === 'good' || grade === 'perfect';
    const count = this.reducedMotion ? (perfect ? 26 : 16) : perfect ? 204 : rewarded ? 110 : 28;
    const colors = perfect && this.perfectChain >= 5
      ? ['#fff6b3', '#ffb6ec', '#cbb4ff', '#a0fff2', '#ffffff']
      : perfect && this.perfectChain >= 3
        ? ['#ffeaa8', '#c9adff', '#a8f8ff', '#ffffff', '#ffcf8e']
      : perfect
      ? ['#fffdf2', '#ffdf8f', '#fff2bb', '#97fff0', '#fffef9']
      : rewarded
        ? ['#ecfff7', '#95ffe1', '#5de5dd', '#ffe5aa', '#b9abff']
        : ['#b7fff3', '#59cacc', '#eefcff'];
    const launchAngle = Math.atan2(game.direction.y, game.direction.x);
    for (let i = 0; i < count; i += 1) {
      const angle = perfect && i % 3 === 0
        ? launchAngle + Math.PI + (this.random() - 0.5) * 1.1
        : this.random() * TAU;
      const speed = (perfect ? 140 : rewarded ? 110 : 50)
        + this.random() * (perfect ? 640 : rewarded ? 460 : 180);
      this.particles.push({
        x: game.position.x,
        y: game.position.y,
        vx: Math.cos(angle) * speed - game.direction.x * speed * 0.32,
        vy: Math.sin(angle) * speed - game.direction.y * speed * 0.32,
        angle,
        spin: (this.random() - 0.5) * 12,
        age: 0,
        life: (perfect ? 0.5 : 0.45) + this.random() * (perfect ? 0.7 : 0.65),
        size: (perfect ? 4 : rewarded ? 3 : 2) + this.random() * (perfect ? 9 : rewarded ? 7 : 3),
        color: colors[i % colors.length]!,
        triangle: i % 2 === 0,
      });
    }
    this.rings.push({
      x: game.position.x,
      y: game.position.y,
      age: 0,
      life: perfect ? 0.75 : rewarded ? 0.7 : 0.4,
      radius: perfect ? 270 : rewarded ? 210 : 90,
      color: perfect ? '255,225,157' : rewarded ? '151,255,225' : '145,218,230',
      thickness: perfect ? 3.5 : 2,
      glowRadius: perfect ? 135 : 85,
    });
    if (perfect && this.perfectChain >= 3) {
      // 連続成功は得点を変えず、外へ重なる光輪と航跡の色で手応えを増す。
      const level = this.perfectChain >= 5 ? 2 : 1;
      for (let i = 0; i < level + 1; i += 1) {
        this.rings.push({
          ...game.position, age: -0.09 * i, life: 0.7, radius: 300 + i * 60,
          color: i % 2 === 0 ? '211,173,255' : '255,224,147',
          thickness: 2.5 + level, flash: false, opacity: this.reducedMotion ? 0.25 : 0.7,
        });
      }
    }
    if (perfect) {
      // 二つの追い波と射出方向の光条で、GOODより大きな解放感を出す。
      this.rings.push({
        ...game.position, age: -0.055, life: 0.65, radius: 210,
        color: '255,254,240', thickness: 2.4, flash: false,
      });
      if (!this.reducedMotion) {
        this.rings.push({
          ...game.position, age: -0.11, life: 0.55, radius: 155,
          color: '148,255,231', thickness: 1.8, flash: false,
        });
        const side = { x: -game.direction.y, y: game.direction.x };
        for (let i = 0; i < 22; i += 1) {
          const lateral = (this.random() - 0.5) * 160;
          const along = (this.random() - 0.65) * 70;
          const speed = 220 + this.random() * 520;
          this.speedLines.push({
            x: game.position.x + side.x * lateral + game.direction.x * along,
            y: game.position.y + side.y * lateral + game.direction.y * along,
            vx: -game.direction.x * speed + side.x * lateral * 1.3,
            vy: -game.direction.y * speed + side.y * lateral * 1.3,
            direction: { ...game.direction }, age: 0,
            life: 0.18 + this.random() * 0.24,
            length: 35 + this.random() * 100,
            width: 0.8 + this.random() * 1.8,
            color: i % 3 === 0 ? '#9affed' : i % 2 === 0 ? '#fff5d4' : '#ffe29c',
          });
        }
      }
    }
    if (rewarded) {
      this.impactAge = 0;
      this.impactGrade = grade;
    }
    if (this.particles.length > 300) this.particles.splice(0, this.particles.length - 300);
    if (this.speedLines.length > 44) this.speedLines.splice(0, this.speedLines.length - 44);
  }

  private failedLaunch(game: GameState): void {
    // 失敗しても航行は続く。少量の暖色の破片と薄い輪で、加速がなかったことだけを伝える。
    const count = this.reducedMotion ? 4 : 12;
    const angle = Math.atan2(game.direction.y, game.direction.x) + Math.PI;
    const colors = ['#d0a175', '#b88f80', '#e7b589'];
    for (let i = 0; i < count; i += 1) {
      const spread = angle + (this.random() - 0.5) * 1.8;
      const speed = (22 + this.random() * 58) * (this.reducedMotion ? 0.6 : 1);
      this.particles.push({
        ...game.position,
        vx: Math.cos(spread) * speed,
        vy: Math.sin(spread) * speed,
        angle: spread,
        spin: (this.random() - 0.5) * 4,
        age: 0,
        life: 0.22 + this.random() * 0.28,
        size: 1.5 + this.random() * 2,
        color: colors[i % colors.length]!,
        triangle: i % 2 === 0,
      });
    }
    this.rings.push({
      ...game.position, age: 0, life: 0.32, radius: 55,
      color: '201,151,113', thickness: 0.8, opacity: 0.28, flash: false,
    });
    this.impactAge = 10;
    this.impactGrade = 'failed';
    if (this.particles.length > 300) this.particles.splice(0, this.particles.length - 300);
  }

  capture(game: GameState): void {
    this.flightAnchor = null;
    if (game.mode === 'deep') {
      // 次の天体を上の判定帯から横切らせず、周回の中心と判定帯を先に固定する。
      this.camera.x = game.star.x;
      this.camera.y = game.star.y;
      this.cameraZoom = this.orbitZoom(game);
      this.captureAge = this.reducedMotion ? 1 : 0;
      this.trail.length = 0;
    }
    const discovery = game.exploration?.lastDiscovery;
    this.discoveryReveal = game.mode === 'survey' && discovery?.secret && !discovery.destroyed
      ? { id: discovery.node.id, x: discovery.node.x, y: discovery.node.y, age: 0, shiny: discovery.node.shiny }
      : null;
    if (game.mode === 'survey' && discovery?.destroyed) {
      this.beginDestruction(game);
    }
    this.rings.push({
      x: game.star.x,
      y: game.star.y,
      age: 0,
      life: 0.65,
      radius: RULES.orbitRadius + 65,
      color: game.mode === 'survey' && game.exploration
        ? colorComponents(game.exploration.current.shiny
          ? SHINY_PALETTES[game.exploration.current.kind].middle
          : CELESTIAL_BY_KIND[game.exploration.current.kind].color)
        : PALETTES[game.starIndex % PALETTES.length]!.glow,
    });
    this.trail.splice(0, Math.max(0, this.trail.length - 8));
  }

  hasEffects(): boolean {
    return this.particles.length > 0 || this.rings.length > 0
      || this.speedLines.length > 0 || this.impactAge < 0.23 || this.destruction !== null
      || this.discoveryReveal !== null;
  }

  render(game: GameState, frame: RenderFrame): void {
    const ctx = this.ctx;
    const dt = Math.max(0, Math.min(50, frame.deltaMs)) / 1000;
    const active = frame.screen === 'playing';
    const title = frame.screen === 'title';
    const survey = game.mode === 'survey' && game.exploration !== null;
    this.reducedMotion = frame.reducedMotion;
    if (!this.cameraReady) this.reset(game);
    this.updateEffects(dt);
    if (frame.screen === 'title' || frame.screen === 'finishing' || frame.screen === 'result') {
      this.discoveryReveal = null;
      this.bestBoundary = null;
    }
    if (active && game.mode === 'deep' && this.personalBestLy > 0 && !this.bestCrossed
      && game.maxDistanceLy > this.personalBestLy) {
      this.bestCrossed = true;
      this.breakBestBoundary(game);
      this.bestBoundary = null;
    }
    this.captureAge = Math.min(1, this.captureAge + dt);

    if (!title && frame.screen !== 'result' && frame.screen !== 'finishing') {
      this.updateCamera(game, dt, frame.screen === 'countdown');
    }

    const centerX = title ? game.star.x + CAMERA_ANCHOR.x - 945 : this.camera.x;
    const centerY = title ? game.star.y + CAMERA_ANCHOR.y - 435 : this.camera.y;
    // 探索では描画直前に原点を移し、遠方の絶対座標でCanvasの精度を失わないようにする。
    this.drawOrigin.x = survey ? centerX : 0;
    this.drawOrigin.y = survey ? centerY : 0;
    const origin = this.drawOrigin;
    const zoom = title ? 1 : this.cameraZoom;
    const cameraX = centerX - CAMERA_ANCHOR.x;
    const cameraY = centerY - CAMERA_ANCHOR.y;
    ctx.setTransform(this.pixelRatio, 0, 0, this.pixelRatio, 0, 0);
    ctx.fillStyle = '#030911';
    ctx.fillRect(0, 0, this.viewportWidth, this.viewportHeight);
    ctx.translate(this.offsetX, this.offsetY);
    ctx.scale(this.scale, this.scale);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, WIDTH, HEIGHT);
    ctx.clip();
    ctx.drawImage(this.backdrop, 0, 0);
    if (survey) {
      // 遠距離ワープでも背景星を毎コマ飛び散らせず、視差の移動だけ滑らかにする。
      const dx = centerX - this.previousSurveyCamera.x;
      const dy = centerY - this.previousSurveyCamera.y;
      const distance = Math.hypot(dx, dy);
      const ratio = distance > 0 ? Math.min(1, 1_800 * dt / distance) : 0;
      this.surveyBackdrop.x += dx * ratio;
      this.surveyBackdrop.y += dy * ratio;
      this.previousSurveyCamera.x = centerX;
      this.previousSurveyCamera.y = centerY;
      this.drawStars(game, this.surveyBackdrop.x - CAMERA_ANCHOR.x,
        this.surveyBackdrop.y - CAMERA_ANCHOR.y, active, frame.now, frame.reducedMotion);
    } else this.drawStars(game, cameraX, cameraY, active, frame.now, frame.reducedMotion);
    if (!survey) this.drawDistantWorlds(cameraX, cameraY);

    const impactProgress = Math.min(1, this.impactAge / 0.23);
    const shake = !frame.reducedMotion && impactProgress < 1
      ? (1 - impactProgress) * (this.impactGrade === 'perfect' ? 6 : 4) : 0;
    const shakeX = this.impactGrade === 'perfect'
      ? Math.sin(impactProgress * TAU) * shake : Math.sin(frame.now * 0.071) * shake;
    const shakeY = this.impactGrade === 'perfect'
      ? Math.sin(impactProgress * Math.PI) * shake * 0.3 : Math.cos(frame.now * 0.093) * shake;
    ctx.save();
    ctx.translate(CAMERA_ANCHOR.x + shakeX, CAMERA_ANCHOR.y + shakeY);
    ctx.scale(zoom, zoom);
    ctx.translate(origin.x - centerX, origin.y - centerY);

    if (active) this.rememberTrail(game.position, dt);
    if (active && game.phase === 'flight' && this.bestBoundary && !this.bestCrossed) {
      const boundaryX = CAMERA_ANCHOR.x + (this.bestBoundary.x - centerX) * zoom;
      if (boundaryX > -70 && boundaryX < WIDTH + 70) {
        const boundaryY = CAMERA_ANCHOR.y + (this.bestBoundary.y - centerY) * zoom;
        drawBestBoundary(ctx, this.bestBoundary.x, this.bestBoundary.y, boundaryY < 245);
      }
    }
    if (active && game.phase === 'flight' && game.exploration?.flightViaWormhole) {
      drawWormholeFlight(ctx, game.position.x - origin.x, game.position.y - origin.y,
        game.direction, game.flightMs, frame.reducedMotion);
    }
    this.drawTrail(game, frame.reducedMotion);

    if (game.phase === 'orbit' || title || frame.screen === 'countdown') {
      this.drawOrbit(game, title);
    }
    if (survey && game.exploration) {
      const { current, destination } = game.exploration;
      if (destination && destination.id !== current.id) {
        if (destination.secret && !game.exploration.visitedIds.includes(destination.id)) {
          this.drawUnknownCelestial(destination.x - origin.x, destination.y - origin.y, 58);
        } else {
          drawCelestial(ctx, destination.kind, destination.x - origin.x, destination.y - origin.y,
            58, frame.now, frame.reducedMotion, destination.shiny);
        }
      }
      const reveal = this.discoveryReveal;
      ctx.save();
      if (reveal?.id === current.id && !frame.reducedMotion) {
        ctx.globalAlpha = Math.min(1, Math.max(0, (reveal.age - 0.06) / 0.15));
      }
      drawCelestial(ctx, current.kind, game.star.x - origin.x, game.star.y - origin.y,
        58, frame.now, frame.reducedMotion, current.shiny);
      ctx.restore();
      if (reveal) drawDiscoveryShell(ctx, reveal.x - origin.x, reveal.y - origin.y,
        61, reveal.age, reveal.shiny, frame.reducedMotion);
    } else {
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.captureAge / 0.18);
      this.drawPlanet(game.star.x, game.star.y, game.starIndex, title ? 1.3 : 1);
      ctx.restore();
    }
    this.drawRings();
    this.drawSpeedLines();
    this.drawParticles();
    this.drawShip(game, frame.now, active);
    this.lastShipScreen.x = CAMERA_ANCHOR.x + shakeX + (game.position.x - centerX) * zoom;
    this.lastShipScreen.y = CAMERA_ANCHOR.y + shakeY + (game.position.y - centerY) * zoom;
    ctx.restore();

    if (survey && game.phase === 'orbit' && !title
      && frame.screen !== 'result' && frame.screen !== 'finishing') {
      this.drawExplorationRoutes(game, frame, centerX, centerY, zoom);
    }
    if (this.destruction) this.drawDestruction(frame);

    const vignette = ctx.createRadialGradient(640, 360, 180, 640, 360, 730);
    vignette.addColorStop(0, 'rgba(1,5,12,0)');
    vignette.addColorStop(1, 'rgba(1,5,12,0.48)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    if (frame.screen === 'countdown' || frame.screen === 'result') {
      ctx.fillStyle = frame.screen === 'countdown' ? 'rgba(2,7,15,0.4)' : 'rgba(2,7,15,0.67)';
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    }
    ctx.restore();
  }

  private locateBestBoundary(game: GameState): Vec2 | null {
    if (game.mode !== 'deep' || this.personalBestLy <= 0 || this.bestCrossed || game.direction.x <= 0) return null;
    const distanceX = game.direction.x * game.physics.distanceLy;
    const fraction = (this.personalBestLy - game.flightOriginLy.x) / distanceX;
    if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) return null;
    // 光年と描画座標は尺度が違うため、今回の飛行の到達割合を介して同じ地点に置く。
    const visualSpeed = RULES.visualFlightSpeed + RULES.visualFlightSpeedPerSwingby
      * Math.min(game.successfulSwingbys, RULES.visualFlightSpeedMaxSwingbys);
    const distance = visualSpeed * game.flightDurationMs / 1_000 * fraction;
    return {
      x: game.flightOrigin.x + game.direction.x * distance,
      y: game.flightOrigin.y + game.direction.y * distance,
    };
  }

  private breakBestBoundary(game: GameState): void {
    const point = this.bestBoundary ?? game.position;
    const count = this.reducedMotion ? 10 : 64;
    for (let i = 0; i < count; i += 1) {
      const angle = this.random() * TAU;
      const speed = this.reducedMotion ? 25 : 90 + this.random() * 200;
      this.particles.push({
        x: point.x, y: point.y + (this.random() - 0.5) * (this.reducedMotion ? 50 : 340),
        vx: Math.cos(angle) * speed + 80, vy: Math.sin(angle) * speed,
        angle, spin: (this.random() - 0.5) * 8, age: 0, life: 0.5 + this.random() * 0.35,
        size: 3 + this.random() * 5, color: i % 3 === 0 ? '#a2ffeb' : '#ffedb3', triangle: i % 2 === 0,
      });
    }
    this.rings.push({ ...point, age: 0, life: 0.65, radius: this.reducedMotion ? 80 : 220,
      color: '255,231,164', thickness: 3, flash: false });
    if (this.particles.length > 300) this.particles.splice(0, this.particles.length - 300);
  }

  private orbitZoom(game: GameState): number {
    return this.reducedMotion ? REDUCED_MOTION_ZOOM
      : game.mode === 'deep' ? DEEP_ORBIT_ZOOM : SURVEY_ORBIT_ZOOM;
  }

  private flightZoom(game: GameState): number {
    return this.reducedMotion ? REDUCED_MOTION_ZOOM
      : game.mode === 'deep' ? DEEP_FLIGHT_ZOOM : SURVEY_FLIGHT_ZOOM;
  }

  private anchorFlightCamera(game: GameState, beginPullback: boolean): void {
    if (!this.cameraReady) this.reset(game);
    // 射出時の画面位置を保つ。真右への飛行がカメラの移動で下向きに見えないようにする。
    this.flightAnchor = {
      x: CAMERA_ANCHOR.x + (game.position.x - this.camera.x) * this.cameraZoom,
      y: CAMERA_ANCHOR.y + (game.position.y - this.camera.y) * this.cameraZoom,
    };
    if (beginPullback && !this.reducedMotion) {
      const launchKick = game.mode === 'deep' ? 0.14 : 0.075;
      this.zoomAroundShip(game.position, Math.max(this.flightZoom(game), this.cameraZoom - launchKick));
    }
  }

  private zoomAroundShip(position: Vec2, zoom: number): void {
    const ratio = this.cameraZoom / zoom;
    this.camera.x = position.x - (position.x - this.camera.x) * ratio;
    this.camera.y = position.y - (position.y - this.camera.y) * ratio;
    this.cameraZoom = zoom;
  }

  private updateCamera(game: GameState, dt: number, countdown: boolean): void {
    const flying = game.phase === 'flight';
    if (flying && !this.flightAnchor) this.anchorFlightCamera(game, false);
    if (!flying) this.flightAnchor = null;

    const targetZoom = flying ? this.flightZoom(game) : this.orbitZoom(game);
    const zoomEase = countdown || this.reducedMotion ? 1 : 1 - Math.exp(-dt * (flying ? 14 : 5));
    const zoom = this.cameraZoom + (targetZoom - this.cameraZoom) * zoomEase;

    if (flying) {
      // 拡縮の支点を機体に固定し、ズームそのものによる横滑り・上下動を打ち消す。
      this.zoomAroundShip(game.position, zoom);
      const anchor = this.flightAnchor!;
      const targetX = game.position.x - (anchor.x - CAMERA_ANCHOR.x) / this.cameraZoom;
      const targetY = game.position.y - (anchor.y - CAMERA_ANCHOR.y) / this.cameraZoom;
      // 探索は実際の航路が長くなるため、帰路も含めて機体を画面内の支点へ追従する。
      // 寄り引きは上のzoom補間で保ち、深宇宙探検の追従速度は変えない。
      const follow = game.mode === 'survey' ? 1 : 1 - Math.exp(-dt * 9);
      this.camera.x += (targetX - this.camera.x) * follow;
      this.camera.y += (targetY - this.camera.y) * follow;
    } else {
      this.cameraZoom = zoom;
      const follow = countdown ? 1 : 1 - Math.exp(-dt * 5);
      this.camera.x += (game.star.x - this.camera.x) * follow;
      this.camera.y += (game.star.y - this.camera.y) * follow;
    }
  }

  private createBackdrop(): HTMLCanvasElement {
    const canvas = document.createElement('canvas');
    canvas.width = WIDTH;
    canvas.height = HEIGHT;
    const ctx = canvas.getContext('2d')!;
    const gradient = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
    gradient.addColorStop(0, '#07121c');
    gradient.addColorStop(0.5, '#050c17');
    gradient.addColorStop(1, '#0c1021');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const cloud = (x: number, y: number, radius: number, color: string, strength: number) => {
      const haze = ctx.createRadialGradient(x, y, 0, x, y, radius);
      haze.addColorStop(0, `rgba(${color},${strength})`);
      haze.addColorStop(0.35, `rgba(${color},${strength * 0.6})`);
      haze.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = haze;
      ctx.fillRect(0, 0, WIDTH, HEIGHT);
    };
    cloud(1090, 200, 510, '31,98,105', 0.18);
    cloud(230, 600, 500, '72,48,102', 0.21);
    cloud(870, 540, 290, '30,59,91', 0.13);
    const random = randomSource(72139);
    for (let i = 0; i < 1500; i += 1) {
      const x = random() * WIDTH;
      const y = random() * HEIGHT;
      ctx.fillStyle = `rgba(144,173,196,${random() * 0.025})`;
      ctx.fillRect(x, y, 1, 1);
    }
    return canvas;
  }

  private createPlanet(index: number): HTMLCanvasElement {
    const palette = PALETTES[index]!;
    const canvas = document.createElement('canvas');
    canvas.width = 384;
    canvas.height = 384;
    const ctx = canvas.getContext('2d')!;
    ctx.translate(192, 192);

    const aura = ctx.createRadialGradient(0, 0, 40, 0, 0, 178);
    aura.addColorStop(0, `rgba(${palette.glow},0.26)`);
    aura.addColorStop(0.35, `rgba(${palette.glow},0.09)`);
    aura.addColorStop(1, `rgba(${palette.glow},0)`);
    ctx.fillStyle = aura;
    disk(ctx, 0, 0, 178);
    ctx.fill();

    const surface = ctx.createRadialGradient(-19, -24, 3, 9, 14, 76);
    surface.addColorStop(0, palette.light);
    surface.addColorStop(0.28, palette.body);
    surface.addColorStop(0.74, palette.dark);
    surface.addColorStop(1, '#111b2a');
    ctx.fillStyle = surface;
    disk(ctx, 0, 0, 58);
    ctx.fill();

    ctx.save();
    disk(ctx, 0, 0, 58);
    ctx.clip();
    const random = randomSource(94851 + index * 479);
    for (let i = 0; i < 48; i += 1) {
      const y = -65 + i * 2.7;
      ctx.beginPath();
      ctx.moveTo(-65, y);
      ctx.bezierCurveTo(-26, y - 12 - random() * 6, 18, y + 10, 65, y - 4);
      ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,246,219,0.14)' : 'rgba(31,31,44,0.1)';
      ctx.lineWidth = 1 + random() * 3;
      ctx.stroke();
    }
    for (let i = 0; i < 65; i += 1) {
      const x = random() * 116 - 58;
      const y = random() * 116 - 58;
      ctx.fillStyle = `rgba(255,250,228,${random() * 0.07})`;
      disk(ctx, x, y, 2 + random() * 8);
      ctx.fill();
    }
    ctx.restore();
    ctx.beginPath();
    ctx.arc(0, 0, 58, -Math.PI * 0.98, -Math.PI * 0.06);
    ctx.strokeStyle = palette.light;
    ctx.lineWidth = 1.15;
    ctx.globalAlpha = 0.72;
    ctx.stroke();
    ctx.globalAlpha = 1;
    return canvas;
  }

  private drawStars(game: GameState, cameraX: number, cameraY: number, active: boolean,
    now: number, reducedMotion: boolean): void {
    const ctx = this.ctx;
    const flying = active && game.phase === 'flight';
    const acceleratedSwingbys = game.mode === 'survey' ? game.swingbys : game.successfulSwingbys;
    const streak = flying && !reducedMotion ? 9 + Math.min(acceleratedSwingbys, 18) * 3.5 : 0;
    for (let i = 0; i < this.stars.length; i += 1) {
      const star = this.stars[i]!;
      const x = wrap(star.x - cameraX * star.depth * 0.24, WIDTH);
      const y = wrap(star.y - cameraY * star.depth * 0.24, HEIGHT);
      const twinkle = active && !reducedMotion ? 0.87 + Math.sin(now * 0.001 + i * 2) * 0.13 : 1;
      ctx.globalAlpha = star.alpha * twinkle;
      ctx.strokeStyle = i % 5 === 0 ? '#a5c8d9' : '#b4d9e5';
      ctx.fillStyle = i % 5 === 0 ? '#c1b8d5' : '#c2d9df';
      if (streak > 0) {
        const length = streak * star.depth;
        ctx.lineWidth = star.size * 0.7;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.lineTo(x - game.direction.x * length, y - game.direction.y * length);
        ctx.stroke();
      } else {
        ctx.fillRect(x, y, star.size, star.size);
        if (i % 31 === 0) {
          ctx.globalAlpha *= 0.33;
          ctx.fillRect(x - 3, y + 0.5, 7, 0.6);
          ctx.fillRect(x + 0.5, y - 3, 0.6, 7);
        }
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawDistantWorlds(cameraX: number, cameraY: number): void {
    const ctx = this.ctx;
    const x = wrap(1120 - cameraX * 0.025, WIDTH + 160) - 80;
    const y = wrap(170 - cameraY * 0.025, HEIGHT + 100) - 50;
    ctx.save();
    ctx.globalAlpha = 0.18;
    ctx.translate(x, y);
    ctx.rotate(-0.3);
    ctx.strokeStyle = '#537685';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.ellipse(0, 0, 32, 7, 0, 0, TAU);
    ctx.stroke();
    const surface = ctx.createLinearGradient(-10, -15, 12, 18);
    surface.addColorStop(0, '#508992');
    surface.addColorStop(1, '#102333');
    ctx.fillStyle = surface;
    disk(ctx, 0, 0, 15);
    ctx.fill();
    ctx.restore();
  }

  private drawPlanet(x: number, y: number, index: number, scale: number): void {
    const sprite = this.planetSprites[index % this.planetSprites.length]!;
    this.ctx.drawImage(sprite, x - 192 * scale, y - 192 * scale, 384 * scale, 384 * scale);
  }

  private drawOrbit(game: GameState, title: boolean): void {
    const ctx = this.ctx;
    const x = game.star.x - this.drawOrigin.x;
    const y = game.star.y - this.drawOrigin.y;
    const r = RULES.orbitRadius;
    ctx.save();
    ctx.strokeStyle = 'rgba(151,211,213,0.18)';
    ctx.lineWidth = 1;
    ctx.setLineDash([2, 8]);
    disk(ctx, x, y, r);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.strokeStyle = 'rgba(151,211,213,0.055)';
    disk(ctx, x, y, r + 19);
    ctx.stroke();

    for (let i = 0; i < 12; i += 1) {
      const angle = i * TAU / 12;
      const c = Math.cos(angle);
      const s = Math.sin(angle);
      ctx.beginPath();
      ctx.moveTo(x + c * (r + 18), y + s * (r + 18));
      ctx.lineTo(x + c * (r + 22), y + s * (r + 22));
      ctx.strokeStyle = 'rgba(151,211,213,0.2)';
      ctx.stroke();
    }

    if (game.mode !== 'survey') {
      const targetAngle = -Math.PI / 2;
      const perfectWindow = Math.acos(RULES.perfectCos);
      const goodWindow = Math.acos(RULES.goodCos);
      // 深宇宙探検だけに判定帯を描き、探索では行き先の選択に集中できるようにする。
      for (const side of [-1, 1]) {
        const start = side < 0 ? targetAngle - goodWindow : targetAngle + perfectWindow;
        const end = side < 0 ? targetAngle - perfectWindow : targetAngle + goodWindow;
        ctx.beginPath();
        ctx.arc(x, y, r, start, end);
        ctx.lineWidth = 8;
        ctx.strokeStyle = 'rgba(132,255,216,0.12)';
        ctx.stroke();
        ctx.lineWidth = 2.5;
        ctx.strokeStyle = '#92f8d7';
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(x, y, r, targetAngle - perfectWindow, targetAngle + perfectWindow);
      ctx.lineWidth = 10;
      ctx.strokeStyle = 'rgba(255,223,143,0.2)';
      ctx.stroke();
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#ffdf8f';
      ctx.stroke();
      ctx.lineWidth = 1;
      ctx.strokeStyle = '#fffbed';
      ctx.stroke();
    }
    if (!title && game.phase === 'orbit') {
      // 接線を細い点線で示し、押した瞬間の飛ぶ向きを伝える。
      ctx.beginPath();
      const shipX = game.position.x - this.drawOrigin.x;
      const shipY = game.position.y - this.drawOrigin.y;
      ctx.moveTo(shipX + game.direction.x * 22, shipY + game.direction.y * 22);
      ctx.lineTo(shipX + game.direction.x * 93, shipY + game.direction.y * 93);
      ctx.strokeStyle = game.mode === 'survey' ? 'rgba(176,234,230,0.48)'
        : game.direction.x >= RULES.perfectCos ? 'rgba(255,237,185,0.82)'
          : game.direction.x >= RULES.goodCos ? 'rgba(155,255,224,0.62)' : 'rgba(181,219,232,0.22)';
      ctx.setLineDash([3, 6]);
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.setLineDash([]);

    }
    ctx.restore();
  }

  private drawExplorationRoutes(game: GameState, frame: RenderFrame,
    centerX: number, centerY: number, zoom: number): void {
    if (!game.exploration) return;
    const routes = getExplorationRoutes(game.exploration);
    let best: ExplorationRoute | null = null;
    let bestDot = 0;
    for (const route of routes) {
      const dot = route.direction.x * game.direction.x + route.direction.y * game.direction.y;
      if (dot > bestDot) {
        bestDot = dot;
        best = route;
      }
    }
    const star = {
      x: CAMERA_ANCHOR.x + (game.star.x - centerX) * zoom,
      y: CAMERA_ANCHOR.y + (game.star.y - centerY) * zoom,
    };
    const hasWormhole = routes.some((route) => route.role === 'wormhole');
    for (const route of routes) {
      this.drawRoutePreview(route, route === best, star, zoom, frame, hasWormhole);
    }
  }

  private drawRoutePreview(route: ExplorationRoute, selected: boolean, star: Vec2,
    zoom: number, frame: RenderFrame, hasWormhole: boolean): void {
    const ctx = this.ctx;
    const wormhole = route.role === 'wormhole';
    const definition = route.secret || wormhole ? null : CELESTIAL_BY_KIND[route.node.kind];
    // 実際の方角を保ちながら画面端に余白を取り、近接カメラでも分岐を見渡せるようにする。
    const previewDistance = wormhole ? 450 : 380;
    const x = Math.max(180, Math.min(1_100, star.x + route.direction.x * previewDistance));
    const y = Math.max(175, Math.min(540, star.y + route.direction.y * previewDistance));
    const besideWormhole = hasWormhole && (route.role === 'upper' || route.role === 'lower');
    const radius = Math.max(26, Math.min(wormhole ? 30 : 37, 10 / this.scale));
    const nameSize = Math.max(16, Math.min(hasWormhole ? 32 : 35, 10 / this.scale));
    const detailSize = Math.max(12, Math.min(hasWormhole ? 27 : 30, 8.5 / this.scale));
    const labelX = wormhole ? 1_140 : besideWormhole ? x - 55 : x;
    const dx = x - star.x;
    const dy = y - star.y;
    const distance = Math.hypot(dx, dy);
    const routeColor = wormhole ? (selected ? '#cbb4ff' : '#9d83d2')
      : selected ? '#b7fff0' : route.visited ? '#778b9a' : '#627f91';
    ctx.save();
    if (distance > 1) {
      const start = Math.min(distance * 0.72, (RULES.orbitRadius + 25) * zoom);
      const end = Math.max(start, distance - radius - 14);
      ctx.beginPath();
      ctx.moveTo(star.x + dx / distance * start, star.y + dy / distance * start);
      ctx.lineTo(star.x + dx / distance * end, star.y + dy / distance * end);
      ctx.setLineDash(selected ? [3, 6] : [2, 10]);
      ctx.lineWidth = selected ? 1.6 : 1;
      ctx.strokeStyle = routeColor;
      ctx.globalAlpha = selected ? 0.62 : 0.27;
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.globalAlpha = selected ? 1 : route.visited ? 0.65 : 0.82;
    if (wormhole) {
      drawWormhole(ctx, x, y, radius, frame.now, frame.reducedMotion);
    } else if (route.secret) {
      this.drawUnknownCelestial(x, y, radius);
    } else {
      drawCelestial(ctx, route.node.kind, x, y, radius, frame.now, frame.reducedMotion, route.node.shiny);
    }
    ctx.strokeStyle = routeColor;
    ctx.lineWidth = selected ? 1.7 : 0.8;
    disk(ctx, x, y, radius + 12);
    ctx.stroke();
    if (selected) {
      ctx.strokeStyle = 'rgba(183,255,240,0.13)';
      ctx.lineWidth = 5;
      disk(ctx, x, y, radius + 14);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'alphabetic';
    ctx.font = `600 ${nameSize}px "Noto Sans JP", sans-serif`;
    ctx.fillStyle = selected ? '#edfff8' : '#b2c6d2';
    // 近い方角の分岐名と重ならないよう、入口の文字は中央側へ寄せる。
    const nameY = wormhole && Math.abs(y - star.y) > 70
      ? Math.max(330, Math.min(400, star.y - 10))
      : wormhole && route.direction.y > 0
        ? y - radius - detailSize - 23 : y + radius + nameSize + 8;
    if (wormhole && Math.abs(y - star.y) > 70) {
      ctx.beginPath();
      const below = nameY > y;
      ctx.moveTo(x, y + (below ? radius + 16 : -radius - 16));
      ctx.lineTo(labelX, below ? nameY - nameSize - 8 : nameY + detailSize + 15);
      ctx.strokeStyle = 'rgba(172,144,225,0.3)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
    const routeName = wormhole ? 'ワームホール'
      : definition ? `${definition.name}${route.node.shiny ? '・色違い' : ''}` : '未確認天体';
    ctx.fillText(routeName, labelX, nameY, hasWormhole ? 200 : 240);
    ctx.font = `${detailSize}px "Noto Sans JP", sans-serif`;
    ctx.fillStyle = route.visited || !definition ? '#92a5b3'
      : route.node.shiny ? SHINY_PALETTES[route.node.kind].middle : definition.color;
    const detail = wormhole ? '未確認の天体へ' : !definition ? '到着すると判明'
      : route.visited ? `${RARITY_LABEL[definition.rarity]} · 訪問済み · 0 pt`
        : `${RARITY_LABEL[definition.rarity]} · ${definition.points.toLocaleString('ja-JP')} pt`;
    ctx.fillText(detail, labelX, nameY + detailSize + 7, hasWormhole ? 200 : 240);
    if (!wormhole && (route.role === 'return' || selected)) {
      ctx.fillStyle = selected ? '#a5e6d7' : '#8c9fae';
      ctx.fillText(route.role === 'return' ? '戻る' : '行き先', x, y - radius - 22, 200);
    }
    ctx.restore();
  }

  private drawUnknownCelestial(x: number, y: number, radius: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = '#010307';
    ctx.strokeStyle = '#6e7885';
    ctx.lineWidth = Math.max(1, radius * 0.026);
    disk(ctx, x, y, radius);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#c8d1db';
    ctx.font = `600 ${radius * 1.15}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('？', x, y + radius * 0.04);
    ctx.restore();
  }

  private beginDestruction(game: GameState): void {
    const destroyed = game.exploration?.lastDiscovery?.node;
    if (!destroyed) return;
    // 到着直前の場面を短く残し、撃墜のあとに出発元へ戻る理由を絵で伝える。
    this.destructionSnapshot ??= document.createElement('canvas');
    this.destructionSnapshot.width = WIDTH;
    this.destructionSnapshot.height = HEIGHT;
    const snapshot = this.destructionSnapshot.getContext('2d');
    snapshot?.drawImage(this.canvas,
      this.offsetX * this.pixelRatio, this.offsetY * this.pixelRatio,
      WIDTH * this.scale * this.pixelRatio, HEIGHT * this.scale * this.pixelRatio,
      0, 0, WIDTH, HEIGHT);
    const target = { ...this.lastShipScreen };
    const source = {
      x: CAMERA_ANCHOR.x + (destroyed.x - this.camera.x) * this.cameraZoom,
      y: CAMERA_ANCHOR.y + (destroyed.y - this.camera.y) * this.cameraZoom,
    };
    const particles: Particle[] = [];
    const colors = ['#fff3d2', '#ffbc76', '#ef725d', '#c0d2e7'];
    const count = this.reducedMotion ? 12 : 44;
    for (let i = 0; i < count; i += 1) {
      const angle = this.random() * TAU;
      const speed = (this.reducedMotion ? 25 : 70) + this.random() * (this.reducedMotion ? 50 : 230);
      particles.push({
        ...target, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed,
        angle, spin: (this.random() - 0.5) * 9, age: 0,
        life: 0.35 + this.random() * 0.4,
        size: 2 + this.random() * 5, color: colors[i % colors.length]!, triangle: i % 2 === 0,
      });
    }
    this.destruction = { source, sourceRadius: 58 * this.cameraZoom, target, age: 0, shiny: destroyed.shiny, particles };
    // 戻り先まで長距離パンせず、短い撃墜場面が消える下で周回を再開する。
    this.camera.x = game.star.x;
    this.camera.y = game.star.y;
    this.cameraZoom = this.orbitZoom(game);
    this.trail.length = 0;
    this.particles.length = 0;
    this.speedLines.length = 0;
  }

  private drawDestruction(frame: RenderFrame): void {
    const effect = this.destruction;
    if (!effect) return;
    const ctx = this.ctx;
    const sceneAlpha = Math.max(0, Math.min(1, (0.46 - effect.age) / 0.28));
    ctx.save();
    if (this.destructionSnapshot && sceneAlpha > 0) {
      ctx.globalAlpha = sceneAlpha;
      ctx.drawImage(this.destructionSnapshot, 0, 0);
      drawCelestial(ctx, 'death-star', effect.source.x, effect.source.y,
        effect.sourceRadius, frame.now, frame.reducedMotion, effect.shiny);
    }
    const beamAlpha = Math.max(0, 1 - effect.age / 0.24);
    if (beamAlpha > 0) {
      ctx.globalAlpha = beamAlpha * (frame.reducedMotion ? 0.5 : 0.85);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(effect.source.x, effect.source.y);
      ctx.lineTo(effect.target.x, effect.target.y);
      ctx.strokeStyle = '#ed756b';
      ctx.lineWidth = frame.reducedMotion ? 2 : 9;
      ctx.stroke();
      ctx.strokeStyle = '#fff0cb';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    for (const particle of effect.particles) {
      const remaining = Math.max(0, 1 - particle.age / particle.life);
      if (remaining === 0) continue;
      ctx.save();
      ctx.translate(particle.x, particle.y);
      ctx.rotate(particle.angle);
      ctx.globalAlpha = remaining * remaining;
      ctx.fillStyle = particle.color;
      if (particle.triangle) {
        ctx.beginPath();
        ctx.moveTo(particle.size, 0);
        ctx.lineTo(-particle.size * 0.5, particle.size * 0.7);
        ctx.lineTo(-particle.size * 0.5, -particle.size * 0.7);
        ctx.fill();
      } else {
        ctx.fillRect(-particle.size / 2, -particle.size / 2, particle.size, particle.size);
      }
      ctx.restore();
    }
    ctx.restore();
  }

  private rememberTrail(position: Vec2, dt: number): void {
    for (const point of this.trail) point.age += dt;
    while (this.trail[0] && this.trail[0].age > 0.85) this.trail.shift();
    const last = this.trail[this.trail.length - 1];
    if (!last || Math.hypot(last.x - position.x, last.y - position.y) > 2) {
      if (last && Math.hypot(last.x - position.x, last.y - position.y) > 400) this.trail.length = 0;
      this.trail.push({ x: position.x, y: position.y, age: 0 });
    }
    if (this.trail.length > 72) this.trail.shift();
  }

  private drawTrail(game: GameState, reducedMotion: boolean): void {
    const ctx = this.ctx;
    const points = this.trail;
    if (points.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < points.length; i += 1) {
      const current = points[i]!;
      const previous = points[i - 1]!;
      const strength = (i / points.length) * Math.max(0, 1 - current.age / 0.85);
      ctx.beginPath();
      ctx.moveTo(previous.x - this.drawOrigin.x, previous.y - this.drawOrigin.y);
      ctx.lineTo(current.x - this.drawOrigin.x, current.y - this.drawOrigin.y);
      const color = this.perfectChain >= 5 ? '218,169,255' : this.perfectChain >= 3 ? '255,216,139' : '95,228,217';
      ctx.strokeStyle = `rgba(${color},${strength * (reducedMotion ? 0.2 : 0.47)})`;
      ctx.lineWidth = (game.phase === 'flight' ? 5 : 3) * strength;
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawShip(game: GameState, now: number, active: boolean): void {
    const ctx = this.ctx;
    const angle = Math.atan2(game.direction.y, game.direction.x);
    const flying = game.phase === 'flight';
    const flicker = active && !this.reducedMotion ? Math.sin(now * 0.05) * 0.18 + 1 : 1;
    ctx.save();
    ctx.translate(game.position.x - this.drawOrigin.x, game.position.y - this.drawOrigin.y);
    ctx.rotate(angle);

    const acceleratedSwingbys = game.mode === 'survey' ? game.swingbys : game.successfulSwingbys;
    const plumeLength = (flying ? 38 + acceleratedSwingbys * 1.8 : 22) * flicker;
    const plume = ctx.createLinearGradient(-8, 0, -plumeLength, 0);
    plume.addColorStop(0, 'rgba(205,255,245,0.95)');
    plume.addColorStop(0.27, this.perfectChain >= 5 ? 'rgba(219,165,255,0.85)'
      : this.perfectChain >= 3 ? 'rgba(255,211,126,0.85)' : 'rgba(96,240,221,0.7)');
    plume.addColorStop(1, 'rgba(71,178,208,0)');
    ctx.fillStyle = plume;
    ctx.beginPath();
    ctx.moveTo(-7, -3.6);
    ctx.lineTo(-plumeLength, 0);
    ctx.lineTo(-7, 3.6);
    ctx.fill();

    ctx.shadowColor = '#a0fff0';
    ctx.shadowBlur = 13;
    ctx.fillStyle = '#effffb';
    ctx.beginPath();
    ctx.moveTo(14, 0);
    ctx.lineTo(-10, -8);
    ctx.lineTo(-5, 0);
    ctx.lineTo(-10, 8);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#669fae';
    ctx.beginPath();
    ctx.moveTo(9, 0);
    ctx.lineTo(-7, 6);
    ctx.lineTo(-4, 0);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#caffed';
    ctx.fillRect(-5, -1, 6, 2);
    ctx.restore();
  }

  private updateEffects(dt: number): void {
    this.impactAge += dt;
    if (this.discoveryReveal) {
      this.discoveryReveal.age += dt;
      if (this.discoveryReveal.age >= 0.52) this.discoveryReveal = null;
    }
    if (this.destruction) {
      this.destruction.age += dt;
      for (const particle of this.destruction.particles) {
        particle.age += dt;
        particle.x += particle.vx * dt;
        particle.y += particle.vy * dt;
        particle.angle += particle.spin * dt;
      }
      if (this.destruction.age >= 0.8) this.destruction = null;
    }
    for (let i = this.particles.length - 1; i >= 0; i -= 1) {
      const particle = this.particles[i]!;
      particle.age += dt;
      if (particle.age >= particle.life) {
        this.particles.splice(i, 1);
        continue;
      }
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.vx *= Math.exp(-dt * 1.5);
      particle.vy *= Math.exp(-dt * 1.5);
      particle.angle += particle.spin * dt;
    }
    for (let i = this.rings.length - 1; i >= 0; i -= 1) {
      const ring = this.rings[i]!;
      ring.age += dt;
      if (ring.age >= ring.life) this.rings.splice(i, 1);
    }
    for (let i = this.speedLines.length - 1; i >= 0; i -= 1) {
      const line = this.speedLines[i]!;
      line.age += dt;
      if (line.age >= line.life) {
        this.speedLines.splice(i, 1);
        continue;
      }
      line.x += line.vx * dt;
      line.y += line.vy * dt;
    }
  }

  private drawParticles(): void {
    const ctx = this.ctx;
    for (const particle of this.particles) {
      const remaining = 1 - particle.age / particle.life;
      ctx.save();
      ctx.translate(particle.x - this.drawOrigin.x, particle.y - this.drawOrigin.y);
      ctx.rotate(particle.angle);
      ctx.globalAlpha = remaining * remaining;
      ctx.fillStyle = particle.color;
      const size = particle.size * (0.55 + remaining * 0.45);
      if (particle.triangle) {
        ctx.beginPath();
        ctx.moveTo(size, 0);
        ctx.lineTo(-size * 0.55, size * 0.65);
        ctx.lineTo(-size * 0.55, -size * 0.65);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.fillRect(-size / 2, -size / 2, size, size);
      }
      ctx.restore();
    }
  }

  private drawRings(): void {
    const ctx = this.ctx;
    for (const ring of this.rings) {
      if (ring.age < 0) continue;
      const progress = ring.age / ring.life;
      const radius = 6 + (1 - (1 - progress) * (1 - progress)) * ring.radius;
      const x = ring.x - this.drawOrigin.x;
      const y = ring.y - this.drawOrigin.y;
      ctx.strokeStyle = `rgba(${ring.color},${(1 - progress) * (ring.opacity ?? 0.65)})`;
      ctx.lineWidth = (1 - progress) * (ring.thickness ?? 2) + 0.5;
      disk(ctx, x, y, radius);
      ctx.stroke();
      if (progress < 0.17 && !this.reducedMotion && ring.flash !== false) {
        const glowRadius = ring.glowRadius ?? 85;
        const flash = ctx.createRadialGradient(x, y, 0, x, y, glowRadius);
        flash.addColorStop(0, `rgba(${ring.color},${(1 - progress / 0.17) * 0.27})`);
        flash.addColorStop(1, `rgba(${ring.color},0)`);
        ctx.fillStyle = flash;
        disk(ctx, x, y, glowRadius);
        ctx.fill();
      }
    }
  }

  private drawSpeedLines(): void {
    if (this.reducedMotion) return;
    const ctx = this.ctx;
    ctx.save();
    ctx.lineCap = 'round';
    for (const line of this.speedLines) {
      const remaining = 1 - line.age / line.life;
      const length = line.length * (0.6 + (1 - remaining) * 0.4);
      const x = line.x - this.drawOrigin.x;
      const y = line.y - this.drawOrigin.y;
      ctx.globalAlpha = remaining * remaining * 0.8;
      ctx.strokeStyle = line.color;
      ctx.lineWidth = line.width * remaining;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x - line.direction.x * length, y - line.direction.y * length);
      ctx.stroke();
    }
    ctx.restore();
  }

}
