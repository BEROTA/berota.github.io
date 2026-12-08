// 合意した相対論の数値と、高速域の桁落ち対策を確認する。
import { describe, expect, it } from 'vitest';
import { physicsForSwingby } from '../src/core/relativity';

describe('相対論の航行計算', () => {
  it('開始時は質量10000kg、速度0.0001cになる', () => {
    const physics = physicsForSwingby(0);
    expect(physics.beta).toBeCloseTo(0.0001, 14);
    expect(physics.kineticEnergyJ / 4.493775927387408e12).toBeCloseTo(1, 14);
    expect(physics.distanceLy).toBeCloseTo(0.010000000025, 13);
  });

  it.each([
    [8, 5.705443325888172, 5.103103624419409],
    [10, 22.31267343507676, 0.4375875246499754],
    [12, 110.49648075671519, 0.02209487745195025],
    [15, 1235.2648391619557, 0.00024705291656891586],
    [18, 13810.679373220872, 0.000002762135853375728],
  ])('%i回目の距離と船内時間が合意した式に一致する', (n, distance, shipYears) => {
    const physics = physicsForSwingby(n);
    expect(physics.distanceLy / distance).toBeCloseTo(1, 13);
    expect(physics.shipYears / shipYears).toBeCloseTo(1, 13);
    expect(physics.earthYears).toBeCloseTo(physics.gamma * physics.shipYears, 10);
  });

  it('全回でエネルギーが10倍になり、光速との差を失わない', () => {
    let previous = physicsForSwingby(0);
    for (let n = 1; n <= 30; n += 1) {
      const physics = physicsForSwingby(n);
      expect(physics.kineticEnergyJ / previous.kineticEnergyJ).toBeCloseTo(10, 12);
      expect(physics.beta).toBeLessThan(1);
      expect(physics.oneMinusBeta).toBeGreaterThan(0);
      expect(physics.oneMinusBeta).toBeLessThan(previous.oneMinusBeta);
      expect(Number.isFinite(physics.distanceLy)).toBe(true);
      previous = physics;
    }
    expect(physicsForSwingby(18).oneMinusBeta / 1.9999999692e-20).toBeCloseTo(1, 12);
  });

  it('ボーナスは運動エネルギーに掛かり、速度・時計・距離を相対論で再計算する', () => {
    const base = physicsForSwingby(8);
    const boosted = physicsForSwingby(8, 1.5);
    expect(boosted.kineticEnergyJ / base.kineticEnergyJ).toBeCloseTo(1.5, 13);
    expect(boosted.gamma).toBeCloseTo(1 + (base.gamma - 1) * 1.5, 13);
    expect(boosted.beta).toBeGreaterThan(base.beta);
    expect(boosted.beta).toBeLessThan(1);
    expect(boosted.beta).not.toBeCloseTo(base.beta * 1.5, 6);
    expect(boosted.shipYears / base.shipYears).toBeCloseTo(Math.sqrt(base.gamma / boosted.gamma), 13);
    expect(boosted.earthYears).toBeCloseTo(boosted.gamma * boosted.shipYears, 12);
    expect(boosted.distanceLy).toBeCloseTo(boosted.earthYears * boosted.beta, 12);
    expect(physicsForSwingby(8, 1)).toEqual(base);
  });

  it('30回すべてパーフェクトでも光速未満を保ち、有限の結果になる', () => {
    let bonus = 1;
    for (let n = 0; n < 30; n += 1) bonus *= 1.5 + 0.01 * n;
    const physics = physicsForSwingby(30, bonus);
    expect(physics.beta).toBeLessThan(1);
    expect(physics.oneMinusBeta).toBeGreaterThan(0);
    expect(Number.isFinite(physics.kineticEnergyJ)).toBe(true);
    expect(Number.isFinite(physics.distanceLy)).toBe(true);
    expect(Number.isFinite(physics.earthYears)).toBe(true);
    expect(physics.shipYears).toBeGreaterThan(0);
  });

  it('不正なボーナス倍率と計算範囲を超えるエネルギーは受け付けない', () => {
    for (const bonus of [0, -1, Infinity, NaN, Number.MAX_VALUE, Number.MIN_VALUE]) {
      expect(() => physicsForSwingby(0, bonus)).toThrow();
    }
  });

  it('不正な加速回数は受け付けない', () => {
    for (const n of [-1, 1.5, Infinity, NaN, 129]) {
      expect(() => physicsForSwingby(n)).toThrow();
    }
  });
});
