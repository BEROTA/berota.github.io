// 飛び出し・星への捕獲・開始と終了の音を、外部素材なしで合成する。
// 音声の準備は最初の操作時だけ行い、短い音は終了後に接続を解放する。
import type { LaunchGrade } from '../core/game';

type AudioWindow = Window & { webkitAudioContext?: typeof AudioContext };

export class Sfx {
  private context: AudioContext | null = null;
  private master: GainNode | null = null;
  private noise: AudioBuffer | null = null;
  private volume = 0.7;
  private muted = false;

  /** 最初の画面操作のハンドラーから呼ぶ。音声が使えない場合もゲームは続ける。 */
  async unlock(): Promise<void> {
    try {
      if (!this.context) {
        const AudioContextType = window.AudioContext ?? (window as AudioWindow).webkitAudioContext;
        if (!AudioContextType) return;

        const context = new AudioContextType();
        const master = context.createGain();
        const compressor = context.createDynamicsCompressor();
        compressor.threshold.value = -12;
        compressor.knee.value = 12;
        compressor.ratio.value = 5;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.12;
        master.gain.value = this.outputVolume();
        master.connect(compressor);
        compressor.connect(context.destination);

        this.context = context;
        this.master = master;

        // 効果音専用の短いノイズ。ゲームの乱数や計算には関わらない。
        const noise = context.createBuffer(1, Math.floor(context.sampleRate * 0.8), context.sampleRate);
        const samples = noise.getChannelData(0);
        let seed = 8317;
        for (let i = 0; i < samples.length; i += 1) {
          seed = (seed * 16807) % 2147483647;
          samples[i] = (seed / 2147483647) * 2 - 1;
        }
        this.noise = noise;
      }

      if (this.context.state === 'suspended') await this.context.resume();
    } catch {
      // 音声出力が許可されなくても、操作とゲーム進行を止めない。
    }
  }

  setVolume(volume: number, muted: boolean): void {
    this.volume = Number.isFinite(volume) ? Math.max(0, Math.min(1, volume)) : 0.7;
    this.muted = muted;
    if (this.context && this.master) {
      const now = this.context.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(this.outputVolume(), now, 0.015);
    }
  }

  /** 失敗時は短い下降音、成功時は破片の音と判定に応じた上昇音を重ねる。 */
  launch(grade: LaunchGrade): void {
    const time = this.nextTime();
    if (time === null) return;

    if (grade === 'failed') {
      // 低い二音を少し重ね、長く引きずらずに失敗を伝える。
      this.tone(time, 'triangle', 130, 65, 0.14, 0.14);
      this.tone(time + 0.055, 'triangle', 100, 58, 0.12, 0.105);
      return;
    }

    const success = grade === 'good' || grade === 'perfect';
    this.sweep(time, success ? 0.29 : 0.21, success ? 0.4 : 0.23, 3200, 650);
    this.tone(time, 'sine', 120, 48, 0.23, success ? 0.26 : 0.18);
    this.tone(time + 0.012, 'triangle', 320, 1050, 0.12, 0.08);

    if (success) {
      // GOODは以前の成功音を保ち、PERFECTは和音を少し下げて上昇音の余地を作る。
      const chordVolume = grade === 'perfect' ? 0.65 : 1;
      this.sweep(time + 0.025, 0.075, 0.2, 6200, 2200);
      this.tone(time, 'square', 440, 170, 0.045, 0.035);
      this.tone(time + 0.035, 'sine', 587.33, 587.33, 0.36, 0.2 * chordVolume);
      this.tone(time + 0.095, 'sine', 880, 880, 0.33, 0.15 * chordVolume);
      this.tone(time + 0.155, 'triangle', 1174.66, 1174.66, 0.4, 0.1 * chordVolume);
    }

    if (grade === 'perfect') {
      // 「スパンッ」の後、55ms間隔の8音を軽く重ねて「テレテレレレ」と駆け上がる。
      const notes = [587.33, 739.99, 880, 1174.66, 1318.51, 1479.98, 1760, 2349.32];
      for (let i = 0; i < notes.length; i += 1) {
        const frequency = notes[i];
        this.tone(time + 0.1 + i * 0.055, 'triangle', frequency * 0.985, frequency, 0.095, 0.1);
      }
    }
  }

  /** 連続成功の段階に応じ、射出音の後ろへ明るい和音を足す。 */
  perfectChain(count: number): void {
    if (!Number.isFinite(count) || count < 3) return;
    const time = this.nextTime();
    if (time === null) return;
    const high = count >= 5;
    // 既存のパーフェクト音の頭を空け、3回から厚み、5回から高いきらめきを加える。
    this.tone(time + 0.2, 'sine', 293.66, 293.66, 0.4, 0.09);
    this.tone(time + 0.22, 'sine', 440, 440, 0.38, 0.065);
    this.tone(time + 0.24, 'triangle', 587.33, 587.33, 0.36, 0.045);
    if (high) {
      const notes = [1174.66, 1479.98, 1760, 2349.32];
      for (let i = 0; i < notes.length; i += 1) {
        this.tone(time + 0.36 + i * 0.055, 'sine', notes[i], notes[i], 0.23, 0.055);
      }
    }
  }

  /** 未確認天体が現れる柔らかい和音。色違いでは殻の音と長いきらめきを添える。 */
  reveal(shiny: boolean): void {
    const time = this.nextTime();
    if (time === null) return;
    if (!shiny) {
      // 音程を動かさず、4:5:6の長三和音を少しずつ重ねて澄んだチャイムにする。
      this.tone(time, 'sine', 392, 392, 0.32, 0.1, 0.018);
      this.tone(time + 0.065, 'sine', 490, 490, 0.32, 0.08, 0.018);
      this.tone(time + 0.13, 'sine', 588, 588, 0.36, 0.07, 0.018);
      return;
    }
    this.sweep(time, 0.055, 0.18, 5400, 2400);
    this.sweep(time + 0.05, 0.14, 0.08, 1600, 5000);
    this.tone(time + 0.055, 'triangle', 392, 784, 0.09, 0.085);
    this.tone(time + 0.12, 'sine', 784, 784, 0.34, 0.14);
    this.tone(time + 0.15, 'sine', 987.77, 987.77, 0.32, 0.085);
    this.tone(time + 0.18, 'triangle', 1174.66, 1174.66, 0.3, 0.055);
    if (shiny) {
      const notes = [1567.98, 1975.53, 2349.32, 3135.96];
      for (let i = 0; i < notes.length; i += 1) {
        this.tone(time + 0.24 + i * 0.07, 'sine', notes[i], notes[i], 0.3, 0.065);
      }
      this.tone(time + 0.24, 'sine', 392, 392, 0.5, 0.08);
    }
  }

  /** 光のトンネルへ吸い込まれる、低音から高音へ抜ける短い風切り音。 */
  wormhole(): void {
    const time = this.nextTime();
    if (time === null) return;
    this.sweep(time, 0.48, 0.23, 260, 4200);
    this.tone(time, 'sine', 110, 660, 0.36, 0.14);
    this.tone(time + 0.06, 'sine', 165, 990, 0.34, 0.075);
    this.sweep(time + 0.24, 0.26, 0.12, 5400, 1200);
  }

  /** 自己ベストの境界を越えた瞬間の、短く上向きの祝福音。 */
  personalBest(): void {
    const time = this.nextTime();
    if (time === null) return;
    const notes = [587.33, 739.99, 880, 1174.66];
    for (let i = 0; i < notes.length; i += 1) {
      this.tone(time + i * 0.075, 'triangle', notes[i], notes[i], 0.19, 0.1);
    }
    this.sweep(time + 0.24, 0.16, 0.1, 2800, 6200);
    this.tone(time + 0.3, 'sine', 587.33, 587.33, 0.42, 0.08);
    this.tone(time + 0.31, 'sine', 880, 880, 0.41, 0.06);
    this.tone(time + 0.32, 'sine', 1174.66, 1174.66, 0.4, 0.09);
  }

  /** パーフェクトの少し手前で鳴る短い和音。3周目以降は最高音を保つ。 */
  orbitCue(level: number): void {
    const time = this.nextTime();
    if (time === null) return;

    const step = Number.isFinite(level) ? Math.max(1, Math.min(3, Math.floor(level))) : 1;
    const root = [261.63, 349.23, 440][step - 1];

    // 数ミリ秒ずつずらした長三和音と短い打音で、弦を弾くような「ジャン」を作る。
    this.sweep(time, 0.035, 0.075, 2400, 1300);
    this.tone(time, 'triangle', root, root, 0.18, 0.1);
    this.tone(time + 0.006, 'triangle', root * 1.25, root * 1.25, 0.174, 0.07);
    this.tone(time + 0.012, 'triangle', root * 1.5, root * 1.5, 0.168, 0.085);
    this.tone(time + 0.018, 'sine', root * 2, root * 2, 0.162, 0.045);
  }

  capture(): void {
    const time = this.nextTime();
    if (time === null) return;
    this.sweep(time, 0.13, 0.09, 420, 1500);
    this.tone(time, 'sine', 659.25, 659.25, 0.2, 0.13);
    this.tone(time + 0.11, 'sine', 987.77, 987.77, 0.28, 0.1);
  }

  start(): void {
    const time = this.nextTime();
    if (time === null) return;
    this.tone(time, 'triangle', 440, 440, 0.18, 0.13);
    this.tone(time + 0.09, 'triangle', 659.25, 659.25, 0.22, 0.12);
    this.tone(time + 0.18, 'sine', 880, 880, 0.35, 0.16);
  }

  finish(): void {
    const time = this.nextTime();
    if (time === null) return;

    // 高く駆け上がるファンファーレから、明るい長三和音ときらめきへつなぐ。
    const notes = [523.25, 659.25, 783.99, 1046.5, 1318.51];
    for (let i = 0; i < notes.length; i += 1) {
      const frequency = notes[i];
      this.tone(time + i * 0.1, 'triangle', frequency, frequency, 0.19, 0.12);
      this.tone(time + i * 0.1, 'sine', frequency * 0.5, frequency * 0.5, 0.17, 0.05);
    }
    const chordTime = time + 0.53;
    this.sweep(chordTime, 0.48, 0.14, 4800, 7600);
    this.tone(chordTime, 'sine', 130.81, 130.81, 0.8, 0.17);
    this.tone(chordTime, 'triangle', 523.25, 523.25, 0.88, 0.1);
    this.tone(chordTime + 0.012, 'triangle', 659.25, 659.25, 0.87, 0.075);
    this.tone(chordTime + 0.024, 'triangle', 783.99, 783.99, 0.86, 0.085);
    this.tone(chordTime + 0.035, 'sine', 1046.5, 1046.5, 0.85, 0.08);
    this.tone(chordTime + 0.12, 'sine', 1567.98, 1567.98, 0.66, 0.055);
    this.tone(chordTime + 0.24, 'sine', 2093, 2093, 0.55, 0.045);
  }

  /** 兵器星のビームと破片。長く引きずらず、再出発の操作を邪魔しない。 */
  destroyed(): void {
    const time = this.nextTime();
    if (time === null) return;
    this.tone(time, 'sawtooth', 1650, 95, 0.18, 0.045);
    this.sweep(time + 0.065, 0.31, 0.22, 3800, 350);
    this.tone(time + 0.075, 'sine', 105, 34, 0.32, 0.16);
    this.sweep(time + 0.16, 0.12, 0.09, 6800, 1500);
  }

  tick(): void {
    const time = this.nextTime();
    if (time === null) return;
    this.tone(time, 'sine', 720, 620, 0.065, 0.09);
  }

  private outputVolume(): number {
    return this.muted ? 0 : this.volume * 0.5;
  }

  private nextTime(): number | null {
    if (!this.context || this.context.state !== 'running' || this.muted || this.volume === 0) return null;
    return this.context.currentTime + 0.008;
  }

  private tone(
    time: number,
    type: OscillatorType,
    frequency: number,
    endFrequency: number,
    duration: number,
    volume: number,
    attack = 0.005,
  ): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master) return;

    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, time);
    oscillator.frequency.exponentialRampToValueAtTime(endFrequency, time + duration);
    this.envelope(envelope.gain, time, duration, volume, attack);
    oscillator.connect(envelope);
    envelope.connect(master);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
    };
    oscillator.start(time);
    oscillator.stop(time + duration + 0.01);
  }

  private sweep(time: number, duration: number, volume: number, from: number, to: number, attack = 0.005): void {
    const context = this.context;
    const master = this.master;
    if (!context || !master || !this.noise) return;

    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    const envelope = context.createGain();
    source.buffer = this.noise;
    filter.type = 'bandpass';
    filter.Q.value = 0.65;
    filter.frequency.setValueAtTime(from, time);
    filter.frequency.exponentialRampToValueAtTime(to, time + duration);
    this.envelope(envelope.gain, time, duration, volume, attack);
    source.connect(filter);
    filter.connect(envelope);
    envelope.connect(master);
    source.onended = () => {
      source.disconnect();
      filter.disconnect();
      envelope.disconnect();
    };
    source.start(time);
    source.stop(time + duration + 0.01);
  }

  private envelope(parameter: AudioParam, time: number, duration: number, volume: number, attack = 0.005): void {
    // 音の前後を短く滑らかにつなぎ、クリックノイズを抑える。
    parameter.setValueAtTime(0, time);
    parameter.linearRampToValueAtTime(volume, time + attack);
    parameter.exponentialRampToValueAtTime(0.0001, time + duration);
    parameter.linearRampToValueAtTime(0, time + duration + 0.005);
  }
}
