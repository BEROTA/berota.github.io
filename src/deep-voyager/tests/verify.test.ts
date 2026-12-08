// 深宇宙の射出順による追加倍率と後退を、操作時刻だけから再生して確認する。
import { describe, expect, it } from 'vitest';
import { RULES } from '../src/config/rules';
import {
  advanceGame, createGame, recordAction, replay, type ActionLogEntry, type GameState, type LaunchGrade,
} from '../src/core/game';
import { physicsForSwingby } from '../src/core/relativity';
import { verify } from '../src/verify';

function launchWithGrade(state: GameState, desired: LaunchGrade, log: ActionLogEntry[]): void {
  while (state.elapsedMs < RULES.durationMs) {
    const grade = state.direction.x < 0 ? 'failed'
      : state.direction.x >= RULES.perfectCos ? 'perfect'
      : state.direction.x >= RULES.goodCos ? 'good' : 'normal';
    if (state.phase === 'orbit' && grade === desired) break;
    advanceGame(state, state.elapsedMs + RULES.stepMs);
  }
  const t = state.elapsedMs;
  expect(recordAction(state, t, t)).toBe(true);
  expect(state.lastLaunchGrade).toBe(desired);
  log.push({ t, viewT: t, k: 'launch' });
}

describe('後退を含む深宇宙の再生', () => {
  it('最大30回の即射出はすべて失敗し、成功数と点数を稼げない', () => {
    const log: ActionLogEntry[] = Array.from({ length: 30 }, (_, i) => ({
      t: i * RULES.flightMs, viewT: i * RULES.flightMs, k: 'launch',
    }));
    for (const seed of [-2_147_483_648, 0, 42, 123, 4_294_967_295]) {
      const state = replay(seed, log);
      expect(state.physics).toEqual(physicsForSwingby(0));
      expect(state.energyBonus).toBe(1);
      expect(state.lastLaunchEnergyMultiplier).toBe(1);
      expect(state.xLy).toBeLessThan(0);
      expect(verify('deep-v2', seed, log)).toMatchObject({
        ok: true, score: 0, durationMs: 60_000,
        stats: { swingby: 30, success: 0, fail: 30, perfect: 0, good: 0,
          max_swingby: 30, max_success: 0, max_fail: 30 },
      });
    }
  });

  it('29回失敗した後のパーフェクトは追加倍率1.79で、加速自体は成功1回分だけになる', () => {
    const state = createGame(42);
    const log: ActionLogEntry[] = [];
    for (let attempt = 0; attempt < 29; attempt += 1) {
      const t = attempt * RULES.flightMs;
      expect(recordAction(state, t, t)).toBe(true);
      log.push({ t, viewT: t, k: 'launch' });
    }
    advanceGame(state, 58_000);
    while (state.direction.x < RULES.perfectCos && state.elapsedMs < 59_990) {
      advanceGame(state, state.elapsedMs + RULES.stepMs);
    }
    expect(state.direction.x).toBeGreaterThanOrEqual(RULES.perfectCos);
    const t = state.elapsedMs;
    expect(recordAction(state, t, t)).toBe(true);
    log.push({ t, viewT: t, k: 'launch' });
    advanceGame(state, RULES.durationMs);
    expect(state.lastLaunchEnergyMultiplier).toBe(1.79);
    expect(state.energyBonus).toBe(1.79);
    expect(state.physics).toEqual(physicsForSwingby(1, 1.79));
    expect(state.maxDistanceLy).toBeLessThanOrEqual(state.physics.distanceLy);
    expect(replay(42, log)).toEqual(state);
    expect(verify('deep-v2', 42, log)).toMatchObject({
      ok: true, score: state.maxDistanceLy,
      stats: { swingby: 30, success: 1, fail: 29, perfect: 1, good: 0 },
    });
  });

  it('表示時点では後退する入力を、未表示の120msで前進へ変えずに再現する', () => {
    const state = createGame(42);
    while (!(state.direction.x < 0 && state.direction.x > -0.1 && state.direction.y < 0)
      && state.elapsedMs < 2_000) {
      advanceGame(state, state.elapsedMs + RULES.stepMs);
    }
    expect(state.elapsedMs).toBeLessThan(2_000);
    const viewT = state.elapsedMs;
    const t = viewT + 120;
    const unseen = structuredClone(state);
    expect(recordAction(unseen, t)).toBe(true);
    expect(unseen.direction.x).toBeGreaterThan(0);
    expect(unseen.successfulSwingbys).toBe(1);
    const visibleDirection = { ...state.direction };
    expect(recordAction(state, t, viewT)).toBe(true);
    expect(state.direction).toEqual(visibleDirection);
    expect(state.lastLaunchGrade).toBe('failed');
    expect(state.physics).toEqual(physicsForSwingby(0));
    const log: ActionLogEntry[] = [{ t, viewT, k: 'launch' }];
    advanceGame(state, RULES.durationMs);
    expect(replay(42, log)).toEqual(state);
    expect(verify('deep-v2', 42, log)).toMatchObject({
      ok: true, score: 0, stats: { swingby: 1, success: 0, fail: 1 },
    });
  });

  it('成功・失敗が混在する航行でも、ボーナスと回数を時刻だけから再計算する', () => {
    const state = createGame(123);
    const log: ActionLogEntry[] = [];
    const grades = ['failed', 'normal', 'failed', 'good', 'perfect', 'failed', 'normal'] as const;
    for (const desired of grades) {
      const energyBefore = state.physics.kineticEnergyJ;
      const bonusBefore = state.energyBonus;
      launchWithGrade(state, desired, log);
      if (desired === 'failed') {
        expect(state.physics.kineticEnergyJ).toBe(energyBefore);
        expect(state.energyBonus).toBe(bonusBefore);
      }
      if (desired === 'failed' || desired === 'normal') expect(state.lastLaunchEnergyMultiplier).toBe(1);
    }
    advanceGame(state, RULES.durationMs);
    expect(state.physics).toEqual(physicsForSwingby(4, 1.23 * 1.54));
    expect(replay(123, log)).toEqual(state);
    expect(verify('deep-v2', 123, log)).toMatchObject({
      ok: true, score: state.maxDistanceLy,
      stats: { swingby: 7, success: 4, fail: 3, perfect: 1, good: 1,
        max_swingby: 7, max_success: 4, max_fail: 3 },
    });
  });

  it.each([
    { grade: 'perfect' as const, firstMultiplier: 1.5, thirdMultiplier: 1.52 },
    { grade: 'good' as const, firstMultiplier: 1.2, thirdMultiplier: 1.22 },
  ])('同じ成功3回でも $grade を後半に出すほど最終エネルギーと速度が増える', ({ grade, firstMultiplier, thirdMultiplier }) => {
    const runs = [
      { grades: [grade, 'normal', 'normal'] as const, multiplier: firstMultiplier },
      { grades: ['normal', 'normal', grade] as const, multiplier: thirdMultiplier },
    ].map(({ grades, multiplier }) => {
      const state = createGame(123);
      const log: ActionLogEntry[] = [];
      for (const desired of grades) launchWithGrade(state, desired, log);
      advanceGame(state, RULES.durationMs);
      expect(state.successfulSwingbys).toBe(3);
      expect(state.energyBonus).toBe(multiplier);
      expect(state.physics).toEqual(physicsForSwingby(3, multiplier));
      expect(replay(123, log)).toEqual(state);
      expect(verify('deep-v2', 123, log)).toMatchObject({
        ok: true, score: state.maxDistanceLy,
        stats: { swingby: 3, success: 3, fail: 0, perfect: grade === 'perfect' ? 1 : 0,
          good: grade === 'good' ? 1 : 0 },
      });
      return state;
    });
    expect(runs[1].physics.kineticEnergyJ).toBeGreaterThan(runs[0].physics.kineticEnergyJ);
    expect(runs[1].physics.beta).toBeGreaterThan(runs[0].physics.beta);
  });

  it('操作ログへ成功数や判定を書き込んでも受理しない', () => {
    for (const extra of [{ success: 1 }, { fail: 0 }, { grade: 'perfect' }, { successfulSwingbys: 30 },
      { lastLaunchEnergyMultiplier: 1.79 }]) {
      expect(verify('deep-v2', 42, [{ t: 0, viewT: 0, k: 'launch', ...extra }]).ok).toBe(false);
    }
    expect(verify('deep-v1', 42, [{ t: 0, k: 'launch' }]).ok).toBe(false);
  });
});
