// 10ミリ秒の固定刻みで周回・射出・次の星への捕獲を進める。
// 画面や実時計に触れず、同じシードと入力から必ず同じ航行を再現する。
import { RULES } from '../config/rules';
import { durationForMode, flightDurationForMode, maxLaunchesForMode, type GameMode } from '../config/modes';
import { physicsForSwingby, type FlightPhysics } from './relativity';
import {
  arriveExploration, launchExploration, createExploration,
  type ExplorationState,
} from './exploration';

export type { FlightPhysics } from './relativity';
export type { GameMode } from '../config/modes';

export interface Vec2 { x: number; y: number }
export type LaunchGrade = 'perfect' | 'good' | 'normal' | 'failed';
export interface ActionLogEntry { t: number; k: 'launch'; viewT?: number }
export interface GameState {
  seed: number;
  mode: GameMode;
  exploration: ExplorationState | null;
  phase: 'orbit' | 'flight' | 'ended';
  elapsedMs: number;
  swingbys: number;
  successfulSwingbys: number;
  failures: number;
  xLy: number;
  yLy: number;
  maxDistanceLy: number;
  earthYears: number;
  shipYears: number;
  perfects: number;
  goods: number;
  energyBonus: number;
  position: Vec2;
  direction: Vec2;
  star: Vec2;
  starIndex: number;
  radial: Vec2;
  orbitTurns: number;
  orbitOmega: number;
  orbitCueCount: number;
  lastOrbitCueAt: number;
  orbitCueLevel: number;
  flightMs: number;
  flightDurationMs: number;
  lastLaunchPerfect: boolean;
  lastLaunchGrade: LaunchGrade;
  lastLaunchEnergyMultiplier: number;
  lastLaunchAt: number;
  captureAt: number;
  physics: FlightPhysics;
  lastActionMs: number;
  flightOrigin: Vec2;
  flightOriginLy: Vec2;
  flightOriginEarthYears: number;
  flightOriginShipYears: number;
  flightTarget: Vec2 | null;
  flightArrivalRadial: Vec2 | null;
}

function startingRadial(seed: number): Vec2 {
  // 小さな線形合同法。積を整数の安全範囲に収める。
  const modulus = 2_147_483_647;
  let value = Math.floor(seed);
  value -= Math.floor(value / modulus) * modulus;
  value = Math.max(1, value);
  value *= 48_271;
  value -= Math.floor(value / modulus) * modulus;
  const x = (value / modulus) * 2 - 1;
  value *= 48_271;
  value -= Math.floor(value / modulus) * modulus;
  const y = (value / modulus) * 2 - 1;
  const length = Math.sqrt(x * x + y * y);
  return length > 0 ? { x: x / length, y: y / length } : { x: -1, y: 0 };
}

function deepStartingRadial(seed: number): Vec2 {
  // 深宇宙では右下の約9〜81度から始め、捕獲直後の連打は後退になる。
  const modulus = 2_147_483_647;
  let value = Math.floor(seed);
  value -= Math.floor(value / modulus) * modulus;
  value = Math.max(1, value);
  for (let step = 0; step < 2; step += 1) {
    value *= 48_271;
    value -= Math.floor(value / modulus) * modulus;
  }
  const halfTangent = RULES.deepCaptureHalfTangentMin
    + (RULES.deepCaptureHalfTangentMax - RULES.deepCaptureHalfTangentMin) * value / modulus;
  const squared = halfTangent * halfTangent;
  return { x: (1 - squared) / (1 + squared), y: 2 * halfTangent / (1 + squared) };
}

function maximumOmega(swingbys: number, mode: GameMode): number {
  if (mode === 'survey') {
    const progress = Math.min(1, Math.max(0, swingbys / RULES.surveyOrbitRampLaunches));
    return RULES.orbitBaseOmega + (RULES.surveyOrbitMaxOmega - RULES.orbitBaseOmega) * progress;
  }
  const late = Math.max(0, swingbys - RULES.orbitLateStartSwingby);
  return Math.min(
    RULES.orbitMaxOmega,
    RULES.orbitBaseOmega + RULES.orbitOmegaPerSwingby * swingbys
      + RULES.orbitLateAcceleration * late * late,
  );
}

function startingOmega(swingbys: number, mode: GameMode): number {
  return maximumOmega(swingbys, mode) * RULES.orbitStartingRatio;
}

function cueCosForOmega(omega: number): number {
  const progress = Math.min(1, Math.max(0,
    (omega - RULES.orbitCueFastStartOmega) / (RULES.orbitMaxOmega - RULES.orbitCueFastStartOmega),
  ));
  return RULES.orbitCueCos + (RULES.orbitCueFastCos - RULES.orbitCueCos) * progress;
}

export function createGame(seed: number, mode: GameMode = 'deep'): GameState {
  if (!Number.isInteger(seed) || seed < -2_147_483_648 || seed > 4_294_967_295) {
    throw new Error('シードが範囲外です');
  }
  if (mode !== 'deep' && mode !== 'survey') throw new Error('モードが不正です');
  const radial = mode === 'deep' ? deepStartingRadial(seed) : startingRadial(seed);
  const position = { x: radial.x * RULES.orbitRadius, y: radial.y * RULES.orbitRadius };
  return {
    seed, mode, exploration: mode === 'survey' ? createExploration(seed) : null,
    phase: 'orbit', elapsedMs: 0, swingbys: 0, successfulSwingbys: 0, failures: 0,
    xLy: 0, yLy: 0, maxDistanceLy: 0,
    earthYears: 0, shipYears: 0, perfects: 0, goods: 0, energyBonus: 1,
    position, direction: { x: -radial.y, y: radial.x },
    star: { x: 0, y: 0 }, starIndex: 0, radial,
    orbitTurns: 0, orbitOmega: startingOmega(0, mode), flightMs: 0,
    flightDurationMs: flightDurationForMode(mode, 1),
    orbitCueCount: 0, lastOrbitCueAt: -1, orbitCueLevel: 0,
    lastLaunchPerfect: false, lastLaunchGrade: 'normal', lastLaunchEnergyMultiplier: 1,
    lastLaunchAt: -1, captureAt: 0,
    physics: physicsForSwingby(0), lastActionMs: -1,
    flightOrigin: { ...position }, flightOriginLy: { x: 0, y: 0 },
    flightOriginEarthYears: 0, flightOriginShipYears: 0,
    flightTarget: null, flightArrivalRadial: null,
  };
}

function advanceOrbit(state: GameState): void {
  const previousDirectionX = state.direction.x;
  const previousCueCos = cueCosForOmega(state.orbitOmega);
  const maximum = maximumOmega(state.successfulSwingbys, state.mode);
  const charge = Math.min(1, state.orbitTurns / RULES.orbitChargeTurns);
  state.orbitOmega = maximum * (
    RULES.orbitStartingRatio + (1 - RULES.orbitStartingRatio) * charge
  );
  const angle = state.orbitOmega * RULES.stepMs / 1_000;
  // 有理式による回転。三角関数を使わず、単位ベクトルの長さを保つ。
  const half = angle / 2;
  const denominator = 1 + half * half;
  const real = (1 - half * half) / denominator;
  const imaginary = 2 * half / denominator;
  const x = state.radial.x * real - state.radial.y * imaginary;
  const y = state.radial.x * imaginary + state.radial.y * real;
  const length = Math.sqrt(x * x + y * y);
  state.radial = { x: x / length, y: y / length };
  state.direction = { x: -state.radial.y, y: state.radial.x };
  state.position = {
    x: state.star.x + state.radial.x * RULES.orbitRadius,
    y: state.star.y + state.radial.y * RULES.orbitRadius,
  };
  state.orbitTurns += angle / RULES.tau;
  // 低速時は45度、高速時は最大90度手前で予告し、描画後も反応する余地を残す。
  const cueCos = cueCosForOmega(state.orbitOmega);
  if (previousDirectionX < previousCueCos && state.direction.x >= cueCos
    && state.direction.y < 0) {
    state.orbitCueCount += 1;
    state.lastOrbitCueAt = state.elapsedMs;
    state.orbitCueLevel = Math.min(3, state.orbitCueCount);
  }
}

function capture(state: GameState): void {
  state.phase = 'orbit';
  if (state.exploration) {
    const arrival = arriveExploration(state.exploration);
    state.star = { x: state.exploration.current.x, y: state.exploration.current.y };
    state.radial = state.flightArrivalRadial
      ?? startingRadial(state.seed + state.swingbys * 1_000_003);
    if (arrival.destroyed) {
      state.position = {
        x: state.star.x + state.radial.x * RULES.orbitRadius,
        y: state.star.y + state.radial.y * RULES.orbitRadius,
      };
    }
  } else {
    // 成否にかかわらず射出回数で位相を変え、右下から次の周回を始める。
    state.radial = deepStartingRadial(state.seed + state.swingbys * 1_000_003);
    state.star = {
      x: state.position.x - state.radial.x * RULES.orbitRadius,
      y: state.position.y - state.radial.y * RULES.orbitRadius,
    };
  }
  state.direction = { x: -state.radial.y, y: state.radial.x };
  state.starIndex += 1;
  state.captureAt = state.elapsedMs;
  state.orbitTurns = 0;
  state.orbitOmega = startingOmega(state.successfulSwingbys, state.mode);
  state.orbitCueCount = 0;
  state.lastOrbitCueAt = -1;
  state.orbitCueLevel = 0;
}

function advanceFlight(state: GameState): void {
  state.flightMs = Math.min(state.flightDurationMs, state.flightMs + RULES.stepMs);
  const fraction = state.flightMs / state.flightDurationMs;
  const distance = state.physics.distanceLy * fraction;
  state.xLy = state.flightOriginLy.x + state.direction.x * distance;
  state.yLy = state.flightOriginLy.y + state.direction.y * distance;
  state.maxDistanceLy = Math.max(state.maxDistanceLy, state.xLy);
  state.earthYears = state.flightOriginEarthYears + state.physics.earthYears * fraction;
  state.shipYears = state.flightOriginShipYears + state.physics.shipYears * fraction;
  const visualSpeed = RULES.visualFlightSpeed + RULES.visualFlightSpeedPerSwingby
    * Math.min(state.successfulSwingbys, RULES.visualFlightSpeedMaxSwingbys);
  const visualDistance = visualSpeed * state.flightMs / 1_000;
  state.position = state.flightTarget ? {
    x: state.flightOrigin.x + (state.flightTarget.x - state.flightOrigin.x) * fraction,
    y: state.flightOrigin.y + (state.flightTarget.y - state.flightOrigin.y) * fraction,
  } : {
    x: state.flightOrigin.x + state.direction.x * visualDistance,
    y: state.flightOrigin.y + state.direction.y * visualDistance,
  };
  if (state.flightMs === state.flightDurationMs) capture(state);
}

export function advanceGame(state: GameState, targetElapsedMs: number): void {
  if (!Number.isFinite(targetElapsedMs)) return;
  const duration = durationForMode(state.mode);
  const target = Math.min(duration, Math.max(0, targetElapsedMs));
  while (state.phase !== 'ended' && state.elapsedMs + RULES.stepMs <= target) {
    state.elapsedMs += RULES.stepMs;
    if (state.phase === 'orbit') advanceOrbit(state);
    else advanceFlight(state);
    if (state.elapsedMs === duration) state.phase = 'ended';
  }
}

export function launch(state: GameState): boolean {
  if (state.phase !== 'orbit' || state.elapsedMs >= durationForMode(state.mode)
    || state.swingbys >= maxLaunchesForMode(state.mode)) return false;
  state.direction = { x: -state.radial.y, y: state.radial.x };
  state.lastLaunchGrade = state.mode === 'survey' ? 'normal'
    : state.direction.x < 0 ? 'failed'
    : state.direction.x >= RULES.perfectCos ? 'perfect'
    : state.direction.x >= RULES.goodCos ? 'good' : 'normal';
  state.lastLaunchPerfect = state.lastLaunchGrade === 'perfect';
  // 今回より前の全射出回数を使う。失敗も数えるが、失敗した射出自体は加速しない。
  const bonusIncrease = RULES.bonusEnergyPerSwingby * state.swingbys;
  state.lastLaunchEnergyMultiplier = 1;
  if (state.lastLaunchGrade === 'perfect') {
    state.perfects += 1;
    state.lastLaunchEnergyMultiplier = RULES.perfectEnergyMultiplier + bonusIncrease;
  } else if (state.lastLaunchGrade === 'good') {
    state.goods += 1;
    state.lastLaunchEnergyMultiplier = RULES.goodEnergyMultiplier + bonusIncrease;
  }
  state.energyBonus *= state.lastLaunchEnergyMultiplier;
  state.swingbys += 1;
  state.flightDurationMs = flightDurationForMode(state.mode, state.swingbys);
  if (state.lastLaunchGrade === 'failed') state.failures += 1;
  else {
    state.successfulSwingbys += 1;
    state.physics = physicsForSwingby(state.successfulSwingbys, state.energyBonus);
  }
  if (state.exploration) {
    const destination = launchExploration(state.exploration, state.direction);
    state.flightArrivalRadial = startingRadial(state.seed + state.swingbys * 1_000_003);
    state.flightTarget = {
      x: destination.x + state.flightArrivalRadial.x * RULES.orbitRadius,
      y: destination.y + state.flightArrivalRadial.y * RULES.orbitRadius,
    };
    const x = state.flightTarget.x - state.position.x;
    const y = state.flightTarget.y - state.position.y;
    const length = Math.sqrt(x * x + y * y);
    if (length > 0) state.direction = { x: x / length, y: y / length };
  }
  state.phase = 'flight';
  state.flightMs = 0;
  state.lastLaunchAt = state.elapsedMs;
  state.flightOrigin = { ...state.position };
  state.flightOriginLy = { x: state.xLy, y: state.yLy };
  state.flightOriginEarthYears = state.earthYears;
  state.flightOriginShipYears = state.shipYears;
  return true;
}

export function recordAction(state: GameState, timeMs: number, viewT?: number): boolean {
  if (!Number.isInteger(timeMs) || timeMs < state.elapsedMs || timeMs < 0
    || timeMs >= durationForMode(state.mode) || timeMs <= state.lastActionMs) return false;
  if (viewT !== undefined) {
    const inputTick = Math.floor(timeMs / RULES.stepMs) * RULES.stepMs;
    if (!Number.isInteger(viewT) || Math.floor(viewT / RULES.stepMs) * RULES.stepMs !== viewT
      || viewT < state.elapsedMs || viewT > inputTick || timeMs - viewT > RULES.maxInputViewAgeMs) {
      return false;
    }
    // 探索の訪問記録も複製し、候補状態が拒否されても元の状態は変えない。
    const candidate = {
      ...state,
      exploration: state.exploration ? {
        ...state.exploration,
        visitedIds: [...state.exploration.visitedIds],
        discoveredKinds: [...state.exploration.discoveredKinds],
        discoveredNormalKinds: [...state.exploration.discoveredNormalKinds],
        discoveredShinyKinds: [...state.exploration.discoveredShinyKinds],
        rarityCounts: { ...state.exploration.rarityCounts },
        kindCounts: { ...state.exploration.kindCounts },
      } : null,
    };
    advanceGame(candidate, viewT);
    if (candidate.phase !== 'orbit') return false;
    // 未描画の周回だけを止め、入力時刻と残り時間は実際の時計に合わせる。
    candidate.elapsedMs = inputTick;
    if (!launch(candidate)) return false;
    candidate.lastActionMs = timeMs;
    Object.assign(state, candidate);
    return true;
  }
  advanceGame(state, timeMs);
  if (!launch(state)) return false;
  state.lastActionMs = timeMs;
  return true;
}

export function replay(seed: number, log: readonly ActionLogEntry[], mode: GameMode = 'deep'): GameState {
  const state = createGame(seed, mode);
  for (const action of log) {
    if (!recordAction(state, action.t, action.viewT)) throw new Error('実行できない操作です');
  }
  advanceGame(state, durationForMode(mode));
  return state;
}
