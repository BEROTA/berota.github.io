// 時間切れ・捕獲境界・逆方向への飛行と、表示と記録再生の一致を確認する。
import { describe, expect, it } from 'vitest';
import { RULES } from '../src/config/rules';
import {
  advanceGame, createGame, launch, recordAction, replay,
  type ActionLogEntry, type GameState,
} from '../src/core/game';
import { physicsForSwingby } from '../src/core/relativity';
import { entryTimeMs, verify } from '../src/verify';

function pointDirection(state: GameState, x: number, ySign = 1): void {
  const y = ySign * Math.sqrt(1 - x * x);
  state.radial = { x: y, y: -x };
  state.direction = { x, y };
  state.position = {
    x: state.star.x + state.radial.x * RULES.orbitRadius,
    y: state.star.y + state.radial.y * RULES.orbitRadius,
  };
}

function pointRight(state: GameState): void {
  pointDirection(state, 1);
}

describe('周回と飛行', () => {
  it('2000ms後に初めて次の星が現れ、位置を維持して新しい周回方向に変わる', () => {
    const state = createGame(42);
    pointRight(state);
    expect(launch(state)).toBe(true);
    const previousStar = { ...state.star };
    const flightDirection = { ...state.direction };
    advanceGame(state, RULES.flightMs - RULES.stepMs);
    expect(state.phase).toBe('flight');
    expect(state.star).toEqual(previousStar);
    const beforeCapture = { ...state.position };
    advanceGame(state, RULES.flightMs);
    expect(state.phase).toBe('orbit');
    expect(state.captureAt).toBe(2_000);
    expect(state.star).not.toEqual(previousStar);
    const finalStepDistance = (RULES.visualFlightSpeed + RULES.visualFlightSpeedPerSwingby)
      * RULES.stepMs / 1_000;
    expect(state.position.x - beforeCapture.x).toBeCloseTo(flightDirection.x * finalStepDistance);
    expect(state.position.y - beforeCapture.y).toBeCloseTo(flightDirection.y * finalStepDistance);
    expect(state.direction).not.toEqual(flightDirection);
    expect(state.direction).toEqual({ x: -state.radial.y, y: state.radial.x });
    expect(state.position.x).toBeCloseTo(state.star.x + state.radial.x * RULES.orbitRadius);
    expect(state.position.y).toBeCloseTo(state.star.y + state.radial.y * RULES.orbitRadius);
    expect(state.xLy).toBe(physicsForSwingby(1, 1.5).distanceLy);
    expect(state.shipYears).toBe(state.physics.shipYears);
  });

  it('最初がパーフェクトでも、到着直後の即射出を繰り返すだけでは連続成功しない', () => {
    for (const seed of [0, 1, 42, 123, 2_147_483_647]) {
      const state = createGame(seed);
      pointRight(state);
      expect(launch(state)).toBe(true);
      expect(state.perfects).toBe(1);
      const captureDirections: string[] = [];
      for (let arrival = 1; arrival < RULES.maxLaunches; arrival += 1) {
        advanceGame(state, arrival * RULES.flightMs);
        expect(state.phase).toBe('orbit');
        expect(state.orbitTurns).toBe(0);
        captureDirections.push(JSON.stringify(state.direction));
        expect(launch(state)).toBe(true);
      }
      expect(state.swingbys).toBe(RULES.maxLaunches);
      expect(state.perfects).toBeLessThan(state.swingbys);
      expect(new Set(captureDirections).size).toBe(captureDirections.length);
    }
  });

  it('捕獲位相は入力した方向に依存せず、同じシードと到着回数から再現する', () => {
    const right = createGame(42);
    const left = createGame(42);
    pointRight(right);
    left.radial = { x: 0, y: 1 };
    launch(right);
    launch(left);
    advanceGame(right, RULES.flightMs);
    advanceGame(left, RULES.flightMs);
    expect(right.direction).toEqual(left.direction);
    expect(right.radial).toEqual(left.radial);
    expect(right.position).not.toEqual(left.position);
    expect(Math.sqrt(right.radial.x * right.radial.x + right.radial.y * right.radial.y))
      .toBeCloseTo(1, 14);
  });

  it('逆向きの射出では物理量を据え置き、最高到達距離は減らない', () => {
    const state = createGame(42);
    pointRight(state);
    launch(state);
    advanceGame(state, RULES.flightMs);
    const best = state.maxDistanceLy;
    const firstPhysics = state.physics;
    state.radial = { x: 0, y: 1 };
    launch(state);
    advanceGame(state, 2 * RULES.flightMs);
    expect(state.xLy).toBeCloseTo(0, 14);
    expect(state.maxDistanceLy).toBe(best);
    expect(state.physics).toBe(firstPhysics);
    expect(state.lastLaunchGrade).toBe('failed');
    expect(state.successfulSwingbys).toBe(1);
    expect(state.failures).toBe(1);
  });

  it('60秒で終了し、飛行途中の距離と時計だけを加算する', () => {
    const state = createGame(5);
    advanceGame(state, 59_000);
    pointRight(state);
    launch(state);
    advanceGame(state, 65_000);
    expect(state.phase).toBe('ended');
    expect(state.elapsedMs).toBe(60_000);
    expect(state.flightMs).toBe(1_000);
    expect(state.maxDistanceLy).toBeCloseTo(state.physics.distanceLy / 2, 14);
    expect(state.shipYears).toBeCloseTo(state.physics.shipYears / 2, 12);
    expect(state.earthYears).toBeCloseTo(state.physics.earthYears / 2, 12);
    const ended = structuredClone(state);
    advanceGame(state, 99_000);
    expect(launch(state)).toBe(false);
    expect(state).toEqual(ended);
  });

  it('判定はエネルギーを増やすが、射出方向を補正しない', () => {
    const perfect = createGame(4);
    const good = createGame(4);
    pointRight(perfect);
    const expectedX = 0.97;
    const expectedY = Math.sqrt(1 - expectedX * expectedX);
    pointDirection(good, expectedX);
    launch(perfect);
    launch(good);
    expect(perfect.perfects).toBe(1);
    expect(good.goods).toBe(1);
    expect(good.perfects).toBe(0);
    expect(perfect.physics.kineticEnergyJ / good.physics.kineticEnergyJ).toBeCloseTo(1.5 / 1.2, 12);
    expect(good.direction).toEqual({ x: expectedX, y: expectedY });
    advanceGame(good, RULES.flightMs);
    expect(good.xLy).toBeCloseTo(good.physics.distanceLy * expectedX, 14);
  });

  it.each([
    [RULES.perfectCos + 0.000000001, 'perfect', 1.5],
    [RULES.perfectCos, 'perfect', 1.5],
    [RULES.perfectCos - 0.000000001, 'good', 1.2],
    [RULES.goodCos + 0.000000001, 'good', 1.2],
    [RULES.goodCos, 'good', 1.2],
    [RULES.goodCos - 0.000000001, 'normal', 1],
    [-1, 'failed', 1],
    [-0.000000001, 'failed', 1],
    [0, 'normal', 1],
  ] as const)('方向成分%fの上下両側を%sとして判定する', (x, grade, bonus) => {
    for (const ySign of [-1, 1]) {
      const state = createGame(42);
      pointDirection(state, x, ySign);
      launch(state);
      expect(state.lastLaunchGrade).toBe(grade);
      expect(state.lastLaunchPerfect).toBe(grade === 'perfect');
      expect(state.lastLaunchEnergyMultiplier).toBe(bonus);
      expect(state.energyBonus).toBe(bonus);
      expect(state.perfects).toBe(grade === 'perfect' ? 1 : 0);
      expect(state.goods).toBe(grade === 'good' ? 1 : 0);
    }
  });

  it('初回パーフェクト15倍・次のグッド12.1倍・通常10倍を累積する', () => {
    const state = createGame(42);
    expect(state.lastLaunchEnergyMultiplier).toBe(1);
    const initialEnergy = state.physics.kineticEnergyJ;
    pointRight(state);
    launch(state);
    expect(state.physics.kineticEnergyJ / initialEnergy).toBeCloseTo(15, 12);
    expect(state.lastLaunchEnergyMultiplier).toBe(1.5);
    expect(state.energyBonus).toBe(1.5);
    advanceGame(state, RULES.flightMs);
    const afterPerfect = state.physics.kineticEnergyJ;
    pointDirection(state, 0.97);
    launch(state);
    expect(state.lastLaunchEnergyMultiplier).toBeCloseTo(1.21, 12);
    expect(state.physics.kineticEnergyJ / afterPerfect).toBeCloseTo(12.1, 12);
    expect(state.energyBonus).toBeCloseTo(1.815, 12);
    advanceGame(state, 2 * RULES.flightMs);
    const afterGood = state.physics.kineticEnergyJ;
    pointDirection(state, 0);
    launch(state);
    expect(state.lastLaunchGrade).toBe('normal');
    expect(state.lastLaunchEnergyMultiplier).toBe(1);
    expect(state.energyBonus).toBeCloseTo(1.815, 12);
    expect(state.physics.kineticEnergyJ / afterGood).toBeCloseTo(10, 12);
    expect(state.physics.kineticEnergyJ / initialEnergy).toBeCloseTo(1_815, 10);
    expect(state.perfects).toBe(1);
    expect(state.goods).toBe(1);
  });

  it('初期星は2秒以内に2周を終えて最高速度になり、後の星ではさらに速くなる', () => {
    const state = createGame(5);
    const firstOmega = state.orbitOmega;
    while (state.orbitOmega < RULES.orbitBaseOmega && state.elapsedMs < 2_000) {
      advanceGame(state, state.elapsedMs + RULES.stepMs);
    }
    expect(state.elapsedMs).toBeLessThan(2_000);
    expect(state.orbitTurns).toBeGreaterThanOrEqual(2);
    expect(state.orbitTurns).toBeLessThan(3);
    expect(state.orbitOmega).toBe(RULES.orbitBaseOmega);
    pointRight(state);
    launch(state);
    advanceGame(state, state.elapsedMs + RULES.flightMs);
    expect(state.orbitTurns).toBe(0);
    expect(state.orbitOmega).toBeGreaterThan(firstOmega);
    expect(state.orbitOmega).toBeLessThan(RULES.orbitBaseOmega);
  });

  it('同じシードを再現し、別のシードでは開始位相が変わる', () => {
    expect(createGame(42)).toEqual(createGame(42));
    expect(createGame(42).radial).not.toEqual(createGame(45).radial);
  });

  it('最初の5回までは周回速度を維持し、その後の増加と上限を適用する', () => {
    const observed: number[] = [];
    for (const swingbys of [0, 1, 2, 3, 4, 5, 6, 10, 20, 30]) {
      const state = createGame(42);
      state.swingbys = swingbys;
      state.successfulSwingbys = swingbys;
      state.orbitTurns = RULES.orbitChargeTurns;
      advanceGame(state, RULES.stepMs);
      observed.push(state.orbitOmega);
      if (swingbys <= 5) expect(state.orbitOmega).toBeCloseTo(9 + 0.4 * swingbys, 12);
      else expect(state.orbitOmega).toBeGreaterThan(Math.min(14, 9 + 0.4 * swingbys));
      expect(state.orbitOmega).toBeLessThanOrEqual(16);
    }
    expect(observed.slice(-2)).toEqual([16, 16]);
    // 最高速の10msでも、パーフェクト範囲の全幅14度より小さく進む。
    expect(RULES.orbitMaxOmega * RULES.stepMs / 1_000).toBeLessThan(14 * RULES.tau / 360);
  });
});

describe('深宇宙の後退と加速段階', () => {
  it.each([
    [0, 1, 'perfect', 1.50], [0, 0.97, 'good', 1.20],
    [1, 1, 'perfect', 1.51], [1, 0.97, 'good', 1.21],
    [9, 1, 'perfect', 1.59], [9, 0.97, 'good', 1.29],
    [29, 1, 'perfect', 1.79], [29, 0.97, 'good', 1.49],
  ] as const)('過去の失敗%i回を含む射出順で方向%fの%s倍率を%fにする', (failures, x, grade, multiplier) => {
    const state = createGame(42);
    const initialPhysics = state.physics;
    for (let i = 0; i < failures; i += 1) {
      expect(launch(state)).toBe(true);
      expect(state.lastLaunchGrade).toBe('failed');
      expect(state.lastLaunchEnergyMultiplier).toBe(1);
      expect(state.energyBonus).toBe(1);
      expect(state.physics).toBe(initialPhysics);
      advanceGame(state, state.elapsedMs + RULES.flightMs);
    }
    pointDirection(state, x);
    expect(launch(state)).toBe(true);
    expect(state.lastLaunchGrade).toBe(grade);
    expect(state.swingbys).toBe(failures + 1);
    expect(state.failures).toBe(failures);
    expect(state.successfulSwingbys).toBe(1);
    expect(state.lastLaunchEnergyMultiplier).toBeCloseTo(multiplier, 12);
    expect(state.energyBonus).toBeCloseTo(multiplier, 12);
    expect(state.physics.kineticEnergyJ / initialPhysics.kineticEnergyJ)
      .toBeCloseTo(10 * multiplier, 12);
  });

  it('複数シードの初期・全捕獲位置は右下に入り、最高速でも100ms以内の射出は失敗になる', () => {
    const seeds = [-2_147_483_648, -1, 0, 1, 42, 2_147_483_647, 4_294_967_295,
      ...Array.from({ length: 32 }, (_, i) => 97_409 + i * 13_007)];
    const positions = new Set<string>();
    for (const seed of seeds) {
      const state = createGame(seed);
      for (let attempt = 0; attempt < RULES.maxLaunches; attempt += 1) {
        expect(state.phase).toBe('orbit');
        expect(state.radial.x).toBeGreaterThan(0);
        expect(state.radial.y).toBeGreaterThan(0);
        expect(state.radial.x * state.radial.x + state.radial.y * state.radial.y).toBeCloseTo(1, 14);
        const halfTangent = state.radial.y / (1 + state.radial.x);
        expect(halfTangent).toBeGreaterThanOrEqual(RULES.deepCaptureHalfTangentMin);
        expect(halfTangent).toBeLessThanOrEqual(RULES.deepCaptureHalfTangentMax);
        positions.add(JSON.stringify(state.radial));
        for (const delay of [0, 50, 100]) {
          const early = structuredClone(state);
          const priorPhysics = early.physics;
          advanceGame(early, early.elapsedMs + delay);
          expect(early.direction.x).toBeLessThan(0);
          expect(launch(early)).toBe(true);
          expect(early.lastLaunchGrade).toBe('failed');
          expect(early.physics).toBe(priorPhysics);
          expect(early.successfulSwingbys).toBe(state.successfulSwingbys);
        }
        // 成功段階を上げて、終盤の最大周回速度でも同じ開始範囲を調べる。
        pointRight(state);
        launch(state);
        advanceGame(state, state.elapsedMs + RULES.flightMs);
      }
    }
    expect(positions.size).toBeGreaterThan(1_000);
  });

  it.each([0, 100])('捕獲から%i ms後の連打を60秒続けても、加速せず後方に飛ぶ', (delay) => {
    const state = createGame(123);
    const initialPhysics = state.physics;
    while (state.phase !== 'ended') {
      advanceGame(state, state.elapsedMs + delay);
      if (state.elapsedMs >= RULES.durationMs) break;
      expect(state.direction.x).toBeLessThan(0);
      expect(launch(state)).toBe(true);
      expect(state.lastLaunchGrade).toBe('failed');
      expect(state.physics).toBe(initialPhysics);
      expect(state.energyBonus).toBe(1);
      advanceGame(state, state.elapsedMs + RULES.flightMs);
    }
    expect(state.swingbys).toBeGreaterThanOrEqual(29);
    expect(state.failures).toBe(state.swingbys);
    expect(state.successfulSwingbys).toBe(0);
    expect(state.perfects).toBe(0);
    expect(state.goods).toBe(0);
    expect(state.maxDistanceLy).toBe(0);
    expect(state.xLy).toBeLessThan(0);
  });

  it.each([
    [100, -0.3, 'failed', 0],
    [-100, 0.3, 'normal', 1],
    [-100, 0, 'normal', 1],
    [100, 0, 'normal', 1],
  ] as const)('現在距離%fではなく今回の水平方向%fで%sを判定する', (xLy, directionX, grade, successes) => {
    const state = createGame(42);
    state.xLy = xLy;
    state.maxDistanceLy = Math.max(0, xLy);
    const initialEnergy = state.physics.kineticEnergyJ;
    pointDirection(state, directionX);
    launch(state);
    expect(state.lastLaunchGrade).toBe(grade);
    expect(state.successfulSwingbys).toBe(successes);
    expect(state.failures).toBe(1 - successes);
    expect(state.physics.kineticEnergyJ / initialEnergy).toBeCloseTo(successes ? 10 : 1, 12);
    advanceGame(state, RULES.flightMs);
    expect(state.xLy).toBeCloseTo(xLy + state.physics.distanceLy * directionX, 12);
    expect(Math.sign(state.xLy)).toBe(Math.sign(xLy));
  });

  it('失敗中の物理・描画速度・周回難度を据え置き、次の成功でだけ次段階へ進む', () => {
    const state = createGame(42);
    const initialEnergy = state.physics.kineticEnergyJ;
    pointRight(state);
    launch(state);
    advanceGame(state, RULES.flightMs);
    const previousPhysics = state.physics;
    const previousOmega = state.orbitOmega;
    pointDirection(state, -0.5);
    launch(state);
    expect(state.lastLaunchEnergyMultiplier).toBe(1);
    const departure = { ...state.position };
    advanceGame(state, RULES.flightMs + 1_000);
    const dx = state.position.x - departure.x;
    const dy = state.position.y - departure.y;
    expect(Math.sqrt(dx * dx + dy * dy))
      .toBeCloseTo(RULES.visualFlightSpeed + RULES.visualFlightSpeedPerSwingby, 12);
    expect(state.shipYears).toBeCloseTo(previousPhysics.shipYears * 1.5, 12);
    advanceGame(state, 2 * RULES.flightMs);
    expect(state.physics).toBe(previousPhysics);
    expect(state.orbitOmega).toBe(previousOmega);
    expect(state.shipYears).toBeCloseTo(previousPhysics.shipYears * 2, 12);
    expect(state.energyBonus).toBe(1.5);
    pointDirection(state, 0.97);
    launch(state);
    expect(state.swingbys).toBe(3);
    expect(state.successfulSwingbys).toBe(2);
    expect(state.failures).toBe(1);
    expect(state.lastLaunchEnergyMultiplier).toBeCloseTo(1.22, 12);
    expect(state.physics).toEqual(physicsForSwingby(2, 1.5 * 1.22));
    expect(state.physics.kineticEnergyJ / initialEnergy).toBeCloseTo(183, 10);
  });
});

describe('周回の予告イベント', () => {
  it('予告位置の直後から始めても、丸め誤差に関係なく最初の音は段階1になる', () => {
    const state = createGame(42);
    const directionX = RULES.orbitCueCos + 0.000000001;
    const directionY = -Math.sqrt(1 - directionX * directionX);
    state.direction = { x: directionX, y: directionY };
    state.radial = { x: directionY, y: -directionX };
    state.position = {
      x: state.star.x + state.radial.x * RULES.orbitRadius,
      y: state.star.y + state.radial.y * RULES.orbitRadius,
    };
    const levels: number[] = [];
    const turns: number[] = [];
    while (levels.length < 3 && state.elapsedMs < 5_000) {
      const previousCount = state.orbitCueCount;
      advanceGame(state, state.elapsedMs + RULES.stepMs);
      if (state.orbitCueCount === previousCount) continue;
      levels.push(state.orbitCueLevel);
      turns.push(state.orbitTurns);
    }
    // 固定刻みの到達時刻では1周をわずかに越えても、初回の音を飛ばさない。
    expect(turns[0]).toBeGreaterThan(1);
    expect(levels).toEqual([1, 2, 3]);
    expect(state.orbitOmega).toBe(RULES.orbitBaseOmega);
  });

  it('右向き45度手前で1周に1回発火し、3周目から最高段階を保つ', () => {
    const state = createGame(42);
    state.radial = { x: -1, y: 0 };
    state.direction = { x: 0, y: -1 };
    const cueTurns: number[] = [];
    const cueLevels: number[] = [];
    while (state.elapsedMs < 5_000) {
      const previousX = state.direction.x;
      const previousCount = state.orbitCueCount;
      advanceGame(state, state.elapsedMs + RULES.stepMs);
      if (state.orbitCueCount === previousCount) continue;
      expect(state.orbitCueCount).toBe(previousCount + 1);
      expect(previousX).toBeLessThan(RULES.orbitCueCos);
      expect(state.direction.x).toBeGreaterThanOrEqual(RULES.orbitCueCos);
      expect(state.direction.x).toBeLessThan(RULES.perfectCos);
      expect(state.direction.y).toBeLessThan(0);
      expect(state.lastOrbitCueAt).toBe(state.elapsedMs);
      cueTurns.push(state.orbitTurns);
      cueLevels.push(state.orbitCueLevel);
    }
    expect(cueTurns.length).toBeGreaterThanOrEqual(5);
    for (let i = 1; i < cueTurns.length; i += 1) {
      expect(cueTurns[i] - cueTurns[i - 1]).toBeCloseTo(1, 1);
    }
    expect(cueLevels.slice(0, 3)).toEqual([1, 2, 3]);
    expect(cueLevels.slice(3).every((level) => level === 3)).toBe(true);
  });

  it('飛行中は発火せず、次の星に捕まると回数・時刻・段階をリセットする', () => {
    const state = createGame(42);
    advanceGame(state, 3_000);
    expect(state.orbitCueCount).toBeGreaterThan(0);
    expect(state.orbitCueLevel).toBe(3);
    const beforeFlight = {
      count: state.orbitCueCount, time: state.lastOrbitCueAt, level: state.orbitCueLevel,
    };
    launch(state);
    const captureTime = 3_000 + RULES.flightMs;
    advanceGame(state, captureTime - RULES.stepMs);
    expect(state.phase).toBe('flight');
    expect(state.orbitCueCount).toBe(beforeFlight.count);
    expect(state.lastOrbitCueAt).toBe(beforeFlight.time);
    expect(state.orbitCueLevel).toBe(beforeFlight.level);
    advanceGame(state, captureTime);
    expect(state.phase).toBe('orbit');
    expect(state.orbitCueCount).toBe(0);
    expect(state.lastOrbitCueAt).toBe(-1);
    expect(state.orbitCueLevel).toBe(0);
    while (state.orbitCueCount === 0) advanceGame(state, state.elapsedMs + RULES.stepMs);
    expect(state.orbitCueCount).toBe(1);
    expect(state.orbitCueLevel).toBe(1);
    expect(state.lastOrbitCueAt).toBeGreaterThan(captureTime);
  });

  it('描画の呼び出し間隔が異なっても予告時刻と段階が完全一致する', () => {
    function collectCues(intervals: number[]) {
      const state = createGame(123);
      const cues: { t: number; level: number }[] = [];
      let target = 0;
      let frame = 0;
      while (target < 5_000) {
        target = Math.min(5_000, target + intervals[frame % intervals.length]);
        frame += 1;
        const previousCount = state.orbitCueCount;
        advanceGame(state, target);
        if (state.orbitCueCount !== previousCount) {
          cues.push({ t: state.lastOrbitCueAt, level: state.orbitCueLevel });
        }
      }
      return { state, cues };
    }
    const smooth = collectCues([10]);
    const irregular = collectCues([16, 17, 33, 120, 7, 250]);
    expect(smooth.cues.length).toBeGreaterThan(3);
    expect(irregular).toEqual(smooth);
  });

  it('最高速では90度手前で予告し、30・50msの不規則描画後もパーフェクトより前になる', () => {
    for (const intervals of [[30, 50], [50, 30, 50], [50]]) {
      const state = createGame(42);
      state.swingbys = 30;
      state.successfulSwingbys = 30;
      state.orbitTurns = RULES.orbitChargeTurns;
      state.orbitOmega = RULES.orbitMaxOmega;
      pointDirection(state, -0.5, -1);
      let target = 0;
      let frame = 0;
      let cueCount = 0;
      while (target < 3_000) {
        target = Math.min(3_000, target + intervals[frame % intervals.length]);
        frame += 1;
        const previousCount = state.orbitCueCount;
        advanceGame(state, target);
        if (state.orbitCueCount === previousCount) continue;
        cueCount += 1;
        expect(state.direction.y).toBeLessThan(0);
        expect(state.direction.x).toBeGreaterThanOrEqual(0);
        expect(state.direction.x).toBeLessThan(RULES.perfectCos);
        const nextPerfect = structuredClone(state);
        while (nextPerfect.direction.x < RULES.perfectCos
          && nextPerfect.elapsedMs < state.elapsedMs + 200) {
          advanceGame(nextPerfect, nextPerfect.elapsedMs + RULES.stepMs);
        }
        expect(nextPerfect.direction.x).toBeGreaterThanOrEqual(RULES.perfectCos);
        expect(nextPerfect.elapsedMs).toBeGreaterThan(state.elapsedMs);
        expect(nextPerfect.elapsedMs - state.lastOrbitCueAt).toBeGreaterThanOrEqual(50);
      }
      expect(cueCount).toBeGreaterThanOrEqual(6);
    }
  });

  it('14rad/sでは45度を保ち、14〜16rad/sの間で予告位置を段階的に早める', () => {
    const cueDirections: number[] = [];
    for (const swingbys of [9, 10, 15, 30]) {
      const state = createGame(42);
      state.swingbys = swingbys;
      state.successfulSwingbys = swingbys;
      state.orbitTurns = RULES.orbitChargeTurns;
      advanceGame(state, RULES.stepMs);
      pointDirection(state, -0.5, -1);
      const initialCount = state.orbitCueCount;
      while (state.orbitCueCount === initialCount && state.elapsedMs < 500) {
        advanceGame(state, state.elapsedMs + RULES.stepMs);
      }
      expect(state.orbitCueCount).toBe(initialCount + 1);
      expect(state.direction.y).toBeLessThan(0);
      cueDirections.push(state.direction.x);
    }
    expect(cueDirections[0]).toBeGreaterThanOrEqual(RULES.orbitCueCos);
    expect(cueDirections[2]).toBeLessThan(cueDirections[1]);
    expect(cueDirections[3]).toBeLessThan(RULES.orbitCueCos);
    expect(cueDirections[3]).toBeGreaterThanOrEqual(RULES.orbitCueFastCos);
  });
});

describe('画面に表示した姿勢での射出', () => {
  it('最高速で未描画の120msがあっても、見えていた右向きから射出する', () => {
    const visible = createGame(42);
    visible.swingbys = 20;
    visible.successfulSwingbys = 20;
    visible.orbitTurns = RULES.orbitChargeTurns;
    visible.orbitOmega = RULES.orbitMaxOmega;
    pointRight(visible);
    const previousBehavior = structuredClone(visible);
    const displayedPosition = { ...visible.position };
    expect(recordAction(previousBehavior, 120)).toBe(true);
    expect(previousBehavior.direction.x).toBeLessThan(0);
    expect(previousBehavior.direction.y).toBeGreaterThan(0);
    expect(previousBehavior.lastLaunchGrade).toBe('failed');
    expect(recordAction(visible, 120, 0)).toBe(true);
    expect(visible.direction).toEqual({ x: 1, y: 0 });
    expect(visible.position).toEqual(displayedPosition);
    expect(visible.lastLaunchGrade).toBe('perfect');
    expect(visible.elapsedMs).toBe(120);
    expect(visible.lastLaunchAt).toBe(120);
    expect(visible.lastActionMs).toBe(120);
    expect(visible.orbitTurns).toBe(RULES.orbitChargeTurns);
  });

  it('飛行は表示時刻ではなく入力時刻から2秒間続く', () => {
    const state = createGame(42);
    pointRight(state);
    expect(recordAction(state, 120, 0)).toBe(true);
    advanceGame(state, 120 + RULES.flightMs - RULES.stepMs);
    expect(state.phase).toBe('flight');
    expect(state.flightMs).toBe(RULES.flightMs - RULES.stepMs);
    advanceGame(state, 120 + RULES.flightMs);
    expect(state.phase).toBe('orbit');
    expect(state.captureAt).toBe(2_120);
    expect(state.xLy).toBe(state.physics.distanceLy);
    expect(state.shipYears).toBe(state.physics.shipYears);
  });

  it('未描画区間も制限時間に含め、60秒で飛行途中の距離を確定する', () => {
    const state = createGame(42);
    advanceGame(state, 59_000);
    pointRight(state);
    expect(recordAction(state, 59_120, 59_000)).toBe(true);
    advanceGame(state, 65_000);
    expect(state.phase).toBe('ended');
    expect(state.elapsedMs).toBe(60_000);
    expect(state.flightMs).toBe(880);
    expect(state.maxDistanceLy).toBeCloseTo(state.physics.distanceLy * 880 / RULES.flightMs, 14);
    expect(state.earthYears).toBeCloseTo(state.physics.earthYears * 880 / RULES.flightMs, 12);
  });

  it.each([
    [130, 140], [129, 130], [130, 105], [130, 110.5],
    [400, 100], [130, 90], [130, -10], [130, NaN], [130, Infinity],
  ])('不正な表示時刻t=%i/viewT=%iを元の状態を変えずに拒否する', (t, viewT) => {
    const state = createGame(42);
    advanceGame(state, 100);
    const original = structuredClone(state);
    expect(recordAction(state, t, viewT)).toBe(false);
    expect(state).toEqual(original);
  });

  it('表示時点が飛行中なら、候補時刻の計算結果を元の状態へ反映しない', () => {
    const state = createGame(42);
    launch(state);
    const original = structuredClone(state);
    expect(recordAction(state, 120, 100)).toBe(false);
    expect(state).toEqual(original);
  });

  it('表示の古さ250msは許容し、251msは状態を変えずに拒否する', () => {
    const valid = createGame(42);
    const invalid = createGame(42);
    expect(recordAction(valid, 250, 0)).toBe(true);
    const original = structuredClone(invalid);
    expect(recordAction(invalid, 251, 0)).toBe(false);
    expect(invalid).toEqual(original);
  });

  it('表示時刻付きのログを再生しても、画面の点数・姿勢・時計と完全一致する', () => {
    const entries: ActionLogEntry[] = [
      { t: 127, viewT: 100, k: 'launch' },
      { t: 2_349, viewT: 2_300, k: 'launch' },
      { t: 4_513, viewT: 4_480, k: 'launch' },
      { t: 59_001, viewT: 58_920, k: 'launch' },
    ];
    const state = createGame(123);
    for (const entry of entries) {
      const viewT = entry.viewT!;
      for (let t = state.elapsedMs + 17; t < viewT; t += 17) advanceGame(state, t);
      advanceGame(state, viewT);
      expect(recordAction(state, entry.t, viewT)).toBe(true);
    }
    advanceGame(state, RULES.durationMs);
    expect(replay(123, entries)).toEqual(state);
    expect(verify('deep-v2', 123, entries)).toMatchObject({
      ok: true, score: state.maxDistanceLy, durationMs: RULES.durationMs,
      stats: { swingby: state.swingbys, perfect: state.perfects, good: state.goods },
    });
  });

  it.each([
    { t: 123, k: 'launch', viewT: 130 },
    { t: 123, k: 'launch', viewT: 105 },
    { t: 400, k: 'launch', viewT: 100 },
    { t: 123, k: 'launch', viewT: -10 },
    { t: 123, k: 'launch', viewT: undefined },
    { t: 123, k: 'launch', viewT: '100' },
    { t: 123, k: 'launch', viewT: NaN },
    { t: 123, k: 'launch', viewT: Infinity },
    { t: 123, k: 'launch', viewT: 100, score: 1 },
    { t: 123, k: 'launch', displayed: 100 },
  ])('不正な表示情報を記録検証と時刻検証の両方で拒否する: %j', (entry) => {
    expect(entryTimeMs('deep-v2', entry)).toBeNull();
    expect(verify('deep-v2', 123, [entry]).ok).toBe(false);
  });

  it('ログでは実入力時刻を返し、過去の入力より前の表示時刻を再生時に拒否する', () => {
    expect(entryTimeMs('deep-v2', { t: 123, viewT: 100, k: 'launch' })).toBe(123);
    const staleEntries: ActionLogEntry[] = [
      { t: 100, viewT: 0, k: 'launch' }, { t: 200, viewT: 90, k: 'launch' },
    ];
    expect(verify('deep-v2', 123, staleEntries).ok).toBe(false);
  });
});

describe('操作記録と検証', () => {
  const log: ActionLogEntry[] = [
    { t: 637, k: 'launch' }, { t: 4_109, k: 'launch' },
    { t: 8_246, k: 'launch' }, { t: 13_159, k: 'launch' },
    { t: 59_001, k: 'launch' },
  ];

  it('描画頻度が変わっても、画面と再生とverifyの点数が一致する', () => {
    const state = createGame(123);
    for (const entry of log) {
      for (let t = state.elapsedMs + 17; t < entry.t; t += 17) advanceGame(state, t);
      expect(recordAction(state, entry.t)).toBe(true);
    }
    advanceGame(state, 60_000);
    expect(state).toEqual(replay(123, log));
    const result = verify('deep-v2', 123, log);
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.score).toBe(state.maxDistanceLy);
      expect(result.durationMs).toBe(60_000);
      expect(result.stats.swingby).toBe(log.length);
      expect(result.stats.perfect).toBe(state.perfects);
      expect(result.stats.good).toBe(state.goods);
    }
  });

  it('判定ボーナスとグッド回数を操作時刻だけから再現できる', () => {
    const state = createGame(42);
    const entries: ActionLogEntry[] = [];
    for (const desired of ['perfect', 'good', 'normal'] as const) {
      let released = false;
      while (state.elapsedMs < RULES.durationMs) {
        const grade = state.direction.x < 0 ? 'failed'
          : state.direction.x >= RULES.perfectCos ? 'perfect'
          : state.direction.x >= RULES.goodCos ? 'good' : 'normal';
        if (state.phase === 'orbit' && grade === desired) {
          const entry: ActionLogEntry = { t: state.elapsedMs, k: 'launch' };
          expect(recordAction(state, entry.t)).toBe(true);
          entries.push(entry);
          released = true;
          break;
        }
        advanceGame(state, state.elapsedMs + RULES.stepMs);
      }
      expect(released).toBe(true);
    }
    advanceGame(state, RULES.durationMs);
    expect(state.energyBonus).toBeCloseTo(1.815, 12);
    const result = verify('deep-v2', 42, entries);
    expect(result).toMatchObject({
      ok: true, score: state.maxDistanceLy, stats: { swingby: 3, perfect: 1, good: 1 },
    });
    expect(replay(42, entries)).toEqual(state);
  });

  it('飛行中の操作、時間の逆転、過剰な入力、不正な形を拒否する', () => {
    const invalidLogs: unknown[] = [
      [{ t: 0, k: 'launch' }, { t: 100, k: 'launch' }],
      [{ t: 3_000, k: 'launch' }, { t: 0, k: 'launch' }],
      [{ t: 0, k: 'launch' }, { t: 20, k: 'launch' }],
      [{ t: 60_000, k: 'launch' }],
      [{ t: -1, k: 'launch' }], [{ t: 1.5, k: 'launch' }],
      [{ t: NaN, k: 'launch' }], [{ t: Infinity, k: 'launch' }],
      [{ t: 100, k: 'cheat' }], [{ t: 100, k: 'launch', score: 100 }],
      [null], {}, null, new Array(31).fill({ t: 0, k: 'launch' }),
    ];
    for (const invalid of invalidLogs) expect(verify('deep-v2', 42, invalid).ok).toBe(false);
    expect(verify('other', 42, []).ok).toBe(false);
    expect(verify('deep-v2', Infinity, []).ok).toBe(false);
  });

  it('ログなしなら0点、最大30回の正当な射出は小さなログで検証できる', () => {
    expect(verify('deep-v2', 42, [])).toMatchObject({ ok: true, score: 0, durationMs: 60_000 });
    const maximumLog: ActionLogEntry[] = Array.from({ length: 30 }, (_, i) => ({
      t: i * RULES.flightMs, k: 'launch',
    }));
    expect(JSON.stringify(maximumLog).length).toBeLessThan(RULES.maxLogBytes);
    expect(verify('deep-v2', 42, maximumLog)).toMatchObject({ ok: true, stats: { swingby: 30 } });
  });

  it('操作時刻の窓口も同じ形を確認する', () => {
    expect(entryTimeMs('deep-v2', { t: 123, k: 'launch' })).toBe(123);
    expect(entryTimeMs('deep-v2', { t: 123.5, k: 'launch' })).toBeNull();
    expect(entryTimeMs('deep-v2', { t: 60_000, k: 'launch' })).toBeNull();
    expect(entryTimeMs('other', { t: 0, k: 'launch' })).toBeNull();
  });
});
