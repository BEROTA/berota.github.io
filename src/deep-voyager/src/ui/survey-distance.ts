// 探索マップ上の航路位置を、原点からの光年表示へ変換する。
// 天体の周回では値を固定し、航行中だけ現在地と目的地の間を補間する。
import type { GameState } from '../core/game';
import { RULES } from '../config/rules';

export function surveyDistanceLy(game: GameState): number {
  const survey = game.exploration;
  if (!survey) return 0;
  const { current, destination } = survey;
  const progress = destination
    ? Math.max(0, Math.min(1, game.flightMs / game.flightDurationMs)) : 0;
  const x = current.x + ((destination?.x ?? current.x) - current.x) * progress;
  const y = current.y + ((destination?.y ?? current.y) - current.y) * progress;
  return Math.hypot(x, y) / RULES.surveyMapUnitsPerLightYear;
}
