// 操作記録から得点・称号用の回数・到着済み天体の収集記録を再計算する。
// 不正な入力を拒否し、クライアント側の点数や図鑑は使わない。
import { RULES } from './config/rules';
import { durationForMode, maxLaunchesForMode, modeForVariant } from './config/modes';
import { CELESTIALS } from './config/celestials';
import { replay, type ActionLogEntry } from './core/game';

export type VerifyResult =
  | { ok: true; score: number; durationMs: number; stats: Record<string, number>; catches?: Record<string, number> }
  | { ok: false; reason: string };

function isEntry(entry: unknown, durationMs: number): entry is ActionLogEntry {
  if (entry === null || typeof entry !== 'object' || Array.isArray(entry)) return false;
  const value = entry as Record<string, unknown>;
  const keys = Object.keys(value);
  const hasViewT = keys.includes('viewT');
  if (keys.length !== (hasViewT ? 3 : 2) || !keys.includes('t') || !keys.includes('k')
    || value.k !== 'launch' || typeof value.t !== 'number' || !Number.isInteger(value.t)
    || value.t < 0 || value.t >= durationMs) return false;
  if (!hasViewT) return value.viewT === undefined;
  return typeof value.viewT === 'number' && Number.isInteger(value.viewT)
    && value.viewT >= 0
    && Math.floor(value.viewT / RULES.stepMs) * RULES.stepMs === value.viewT
    && value.viewT <= Math.floor(value.t / RULES.stepMs) * RULES.stepMs
    && value.t - value.viewT <= RULES.maxInputViewAgeMs;
}

export function entryTimeMs(variant: string, entry: unknown): number | null {
  const mode = modeForVariant(variant);
  return mode !== null && isEntry(entry, durationForMode(mode)) ? entry.t : null;
}

export function verify(variant: string, seed: number, log: unknown): VerifyResult {
  const mode = modeForVariant(variant);
  if (mode === null) return { ok: false, reason: '種類が不正です' };
  if (!Number.isInteger(seed) || seed < -2_147_483_648 || seed > 4_294_967_295) {
    return { ok: false, reason: 'シードが不正です' };
  }
  if (!Array.isArray(log) || log.length > maxLaunchesForMode(mode)) {
    return { ok: false, reason: '操作記録が不正です' };
  }
  let previousTime = -RULES.minInputIntervalMs;
  const entries: ActionLogEntry[] = [];
  for (const entry of log) {
    if (!isEntry(entry, durationForMode(mode)) || entry.t - previousTime < RULES.minInputIntervalMs) {
      return { ok: false, reason: '操作の形または時刻が不正です' };
    }
    previousTime = entry.t;
    entries.push(entry);
  }
  if (JSON.stringify(entries).length > RULES.maxLogBytes) {
    return { ok: false, reason: '操作記録が大きすぎます' };
  }
  try {
    const state = replay(seed, entries, mode);
    const exploration = state.exploration;
    return {
      ok: true, score: exploration ? exploration.points : state.maxDistanceLy,
      durationMs: durationForMode(mode),
      // 到着した通常・色違いを別々に記録し、同じ見た目の再訪では増やさない。
      ...(exploration ? {
        catches: Object.fromEntries(CELESTIALS.flatMap(({ kind }) => [
          ...(exploration.discoveredNormalKinds.includes(kind) ? [[kind, 1]] : []),
          ...(exploration.discoveredShinyKinds.includes(kind) ? [[`${kind}-shiny`, 1]] : []),
        ])),
      } : {}),
      stats: {
        swingby: state.swingbys, perfect: state.perfects, good: state.goods,
        success: state.successfulSwingbys, fail: state.failures,
        max_swingby: state.swingbys, max_perfect: state.perfects, max_good: state.goods,
        max_success: state.successfulSwingbys, max_fail: state.failures,
        ...(exploration ? {
          discovery: exploration.discoveries, kind: exploration.discoveredKinds.length,
          secret: exploration.secretDiscoveries, destroyed: exploration.destroyedCount,
          rarity_sr: exploration.rarityCounts.SR,
          rarity_ss: exploration.rarityCounts.SS,
          rarity_ssr: exploration.rarityCounts.SSR,
          rarity_hyper: exploration.rarityCounts.HYPER,
          kero: exploration.kindCounts['kero-star'],
          max_discovery: exploration.discoveries,
          max_kind: exploration.discoveredKinds.length,
          max_secret: exploration.secretDiscoveries,
          max_destroyed: exploration.destroyedCount,
        } : {}),
      },
    };
  } catch {
    return { ok: false, reason: '実行できない操作が含まれています' };
  }
}
