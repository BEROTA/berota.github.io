// 予告音がフレームごとに重複せず、復帰時に古い音を連続再生しないことを確認する。
import { describe, expect, it } from 'vitest';
import { OrbitCueTracker } from '../src/ui/orbit-cue';

const cue = (at: number, level = 1) => ({
  phase: 'orbit' as const, elapsedMs: at + 10, lastOrbitCueAt: at, orbitCueLevel: level,
  direction: { x: Math.SQRT1_2, y: -Math.SQRT1_2 }, orbitOmega: 9,
});

describe('周回の予告音', () => {
  it('同じ通過は一度だけ鳴らし、次の周では音程を更新する', () => {
    const tracker = new OrbitCueTracker();
    expect(tracker.take(cue(100), true)).toBe(1);
    expect(tracker.take(cue(100), true)).toBeNull();
    expect(tracker.take(cue(800, 2), true)).toBe(2);
    expect(tracker.take(cue(1400, 3), true)).toBe(3);
  });

  it('非表示の間の通過は、再表示しても鳴らさない', () => {
    const tracker = new OrbitCueTracker();
    expect(tracker.take(cue(100), false)).toBeNull();
    expect(tracker.take(cue(100), true)).toBeNull();
    expect(tracker.take(cue(800, 2), true)).toBe(2);
  });

  it('古い通過と飛行中の通過を破棄する', () => {
    const tracker = new OrbitCueTracker();
    expect(tracker.take({ ...cue(100), elapsedMs: 500 }, true)).toBeNull();
    expect(tracker.take({ ...cue(800), phase: 'flight' }, true)).toBeNull();
    expect(tracker.take(cue(800), true)).toBeNull();
  });

  it('新しいプレイでは最初の音から鳴らす', () => {
    const tracker = new OrbitCueTracker();
    tracker.take(cue(100), true);
    tracker.reset();
    expect(tracker.take(cue(100), true)).toBe(1);
  });

  it('高速域で判定に入った、通過した、発音前に入る音を破棄する', () => {
    for (const y of [-0.08, 0.2, -0.2]) {
      const tracker = new OrbitCueTracker();
      expect(tracker.take({ ...cue(100), orbitOmega: 24,
        direction: { x: Math.sqrt(1 - y * y), y } }, true)).toBeNull();
      expect(tracker.take(cue(100), true)).toBeNull();
    }
  });

  it('最高速でも発音後に余裕がある予告は鳴らす', () => {
    const tracker = new OrbitCueTracker();
    expect(tracker.take({ ...cue(100, 3), orbitOmega: 24,
      direction: { x: Math.sqrt(0.75), y: -0.5 } }, true)).toBe(3);
  });
});
