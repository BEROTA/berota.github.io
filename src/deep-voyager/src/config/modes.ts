// 二つの遊び方と、記録を混ぜないための種類ID・制限時間をまとめる。
import { RULES } from './rules';

export type GameMode = 'deep' | 'survey';

export const GAME_MODES = [
  { mode: 'deep', name: '深宇宙探検', variant: 'deep-v2', durationMs: 60_000, scoreUnit: '光年' },
  { mode: 'survey', name: '新天体探索', variant: 'survey-v2', durationMs: 120_000, scoreUnit: 'pt' },
] as const;

export function durationForMode(mode: GameMode): number {
  return mode === 'survey' ? 120_000 : 60_000;
}

export function maxLaunchesForMode(mode: GameMode): number {
  return mode === 'survey' ? 60 : 30;
}

export function flightDurationForMode(mode: GameMode, launchNumber: number): number {
  if (mode === 'deep') return RULES.flightMs;
  const progress = Math.min(1, Math.max(0,
    (launchNumber - 1) / (RULES.surveyFlightRampLaunches - 1),
  ));
  return RULES.surveyInitialFlightMs
    + (RULES.surveyMinimumFlightMs - RULES.surveyInitialFlightMs) * progress;
}

export function modeForVariant(variant: string): GameMode | null {
  if (variant === 'deep-v2') return 'deep';
  if (variant === 'survey-v2') return 'survey';
  return null;
}

export function variantForMode(mode: GameMode): string {
  return mode === 'survey' ? 'survey-v2' : 'deep-v2';
}
