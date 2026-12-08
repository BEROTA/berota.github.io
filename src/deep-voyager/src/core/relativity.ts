// 運動エネルギーから速度と二つの時計、飛行距離を計算する。
// 光速直前の桁落ちを避け、距離は速度の丸め値に依存させない。
import { RULES } from '../config/rules';

export interface FlightPhysics {
  beta: number;
  gamma: number;
  oneMinusBeta: number;
  kineticEnergyJ: number;
  shipYears: number;
  earthYears: number;
  distanceLy: number;
}

export function physicsForSwingby(swingbys: number, energyBonus = 1): FlightPhysics {
  if (!Number.isInteger(swingbys) || swingbys < 0 || swingbys > 128) {
    throw new Error('加速回数が範囲外です');
  }
  if (!Number.isFinite(energyBonus) || energyBonus <= 0) {
    throw new Error('エネルギー倍率が範囲外です');
  }
  const betaSquared = RULES.initialBeta * RULES.initialBeta;
  const initialRoot = Math.sqrt(1 - betaSquared);
  let energyRatio = betaSquared / (initialRoot * (1 + initialRoot));
  let timeScale = RULES.initialShipYears;
  const sqrtTwo = Math.sqrt(2);
  for (let i = 0; i < swingbys; i += 1) {
    energyRatio *= RULES.energyMultiplier;
    timeScale /= sqrtTwo;
  }
  energyRatio *= energyBonus;
  const gamma = 1 + energyRatio;
  const properSpeed = Math.sqrt(energyRatio * (energyRatio + 2));
  const kineticEnergyJ = energyRatio * RULES.massKg * RULES.lightSpeedMetersPerSecond
    * RULES.lightSpeedMetersPerSecond;
  if (energyRatio <= 0 || !Number.isFinite(properSpeed) || !Number.isFinite(kineticEnergyJ)) {
    throw new Error('エネルギーが計算可能な範囲を超えています');
  }
  const rawBeta = properSpeed / gamma;
  const shipYears = timeScale / Math.sqrt(gamma);
  return {
    // 表示側には別途、正確な「光速との差」も渡す。
    beta: Math.min(rawBeta, 0.9999999999999999),
    gamma,
    oneMinusBeta: (1 / gamma) / (gamma * (1 + rawBeta)),
    kineticEnergyJ,
    shipYears,
    earthYears: gamma * shipYears,
    distanceLy: shipYears * properSpeed,
  };
}
