// 周回の予告音を一度だけ取り出し、非表示中や遅れたフレームの音をまとめて鳴らさない。
import type { GameState } from '../core/game';
import { RULES } from '../config/rules';

type CueState = Pick<GameState, 'phase' | 'elapsedMs' | 'lastOrbitCueAt' | 'orbitCueLevel' | 'direction' | 'orbitOmega'>;

export class OrbitCueTracker {
  private lastAt = -1;

  reset(): void { this.lastAt = -1; }

  take(state: CueState, visible: boolean): number | null {
    const at = state.lastOrbitCueAt;
    if (at === this.lastAt) return null;
    this.lastAt = at;
    const age = state.elapsedMs - at;
    if (!visible || state.phase !== 'orbit' || at < 0 || age < 0 || age > 100) return null;
    // 発音予約の8msも含め、パーフェクトに入ってから予告音を鳴らさない。
    const angleBeforePerfect = Math.atan2(-state.direction.y, state.direction.x);
    if (angleBeforePerfect <= Math.acos(RULES.perfectCos) + state.orbitOmega * 0.008) return null;
    return state.orbitCueLevel;
  }
}
