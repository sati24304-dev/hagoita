import { createAudio, type AudioManager } from '@pillowfort/web-kit/audio';
import { HitQuality, SwingType } from './types';

export class GameAudio {
  private mgr: AudioManager;
  private loaded = false;
  private bgmWanted = false;

  constructor() {
    this.mgr = createAudio({
      bgmVolume: 0.42,
      sfxVolume: 0.85,
      muteStorageKey: 'hanetsuki_muted',
      defaultSfxMinGapMs: 40,
    });
  }

  async preload(): Promise<void> {
    if (this.loaded) return;
    this.loaded = true;
    await this.mgr.load({
      bgm: 'assets/audio/bgm_newyear.mp3',
      hit_good: 'assets/audio/sfx_hit_good.wav',
      hit_perfect: 'assets/audio/sfx_hit_perfect.wav',
      swing: 'assets/audio/sfx_swing.wav',
      miss: 'assets/audio/sfx_miss.wav',
      ink_brush: 'assets/audio/sfx_ink_brush.wav',
      round_start: 'assets/audio/sfx_round_start.wav',
      victory: 'assets/audio/sfx_victory.wav',
      defeat: 'assets/audio/sfx_defeat.wav',
      ui_click: 'assets/audio/sfx_ui_click.wav',
    });
    if (this.bgmWanted) {
      this.mgr.playBgm('bgm', { loop: true, volume: 0.42, fadeMs: 400 });
    }
  }

  unlock(): void {
    this.mgr.unlock();
    if (this.bgmWanted) {
      this.mgr.playBgm('bgm', { loop: true, volume: 0.42, fadeMs: 300 });
    }
  }

  startBgm(): void {
    this.bgmWanted = true;
    this.mgr.playBgm('bgm', { loop: true, volume: 0.42, fadeMs: 400 });
  }

  stopBgm(): void {
    this.bgmWanted = false;
    this.mgr.stopBgm();
  }

  playHit(quality: HitQuality, chargeRatio = 0): void {
    if (chargeRatio >= 0.9) {
      this.mgr.playSfx('hit_perfect', { volume: 1.0, rate: 1.18, jitter: 0.02 });
      this.mgr.playSfx('swing', { volume: 0.72, rate: 1.48, minGapMs: 60 });
      this.mgr.playSfx('ink_brush', { volume: 0.45, rate: 1.42, minGapMs: 80 });
      this.playPowerImpactSynth(1.0);
    } else if (quality === 'perfect' || chargeRatio >= 0.25) {
      this.mgr.playSfx('hit_perfect', {
        volume: 0.95,
        rate: 1.02 + chargeRatio * 0.14,
        jitter: 0.04,
      });
      if (chargeRatio >= 0.25) {
        this.mgr.playSfx('swing', { volume: 0.45 + chargeRatio * 0.22, rate: 1.32, minGapMs: 60 });
        this.playPowerImpactSynth(chargeRatio);
      }
    } else {
      this.mgr.playSfx('hit_good', { volume: 0.85, jitter: 0.06 });
    }
  }

  /** Layered low-end thump + crisp air-cut sweep routed into the shared sfxGain bus */
  private playPowerImpactSynth(intensity: number): void {
    const ctx = this.mgr.context;
    const bus = this.mgr.sfxGain;
    if (!ctx || !bus || this.mgr.isMuted()) return;

    const now = ctx.currentTime;
    // 1. Punchy sub-thump (taiko-like impact)
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(165 + intensity * 45, now);
    osc.frequency.exponentialRampToValueAtTime(48, now + 0.16);
    oscGain.gain.setValueAtTime(0.32 * intensity, now);
    oscGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    osc.connect(oscGain);
    oscGain.connect(bus);
    osc.start(now);
    osc.stop(now + 0.19);

    // 2. High-velocity air-slice whoosh (short bandpass-filtered noise burst)
    const len = Math.floor(ctx.sampleRate * 0.22);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / len);
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.2, now);
    filter.frequency.setValueAtTime(1800 + intensity * 900, now);
    filter.frequency.exponentialRampToValueAtTime(520, now + 0.21);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(0.28 * intensity, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(bus);
    noise.start(now);
    noise.stop(now + 0.23);
  }

  /** Dramatic taiko stamp + Japanese pentatonic koto chime (or comical low shamisen for 大凶) */
  playFortuneStamp(wins: number): void {
    const ctx = this.mgr.context;
    const bus = this.mgr.sfxGain;
    if (!ctx || !bus || this.mgr.isMuted()) return;

    const now = ctx.currentTime;
    // Resonant taiko stamp boom
    const boom = ctx.createOscillator();
    const boomGain = ctx.createGain();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(150, now);
    boom.frequency.exponentialRampToValueAtTime(44, now + 0.28);
    boomGain.gain.setValueAtTime(0.38, now);
    boomGain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);
    boom.connect(boomGain);
    boomGain.connect(bus);
    boom.start(now);
    boom.stop(now + 0.34);

    if (wins >= 3) {
      // Bright Japanese pentatonic koto arpeggio (D5, E5, G5, A5, D6)
      const notes = wins === 5 ? [587.3, 659.3, 784.0, 880.0, 1174.7] : [587.3, 784.0, 880.0];
      notes.forEach((freq, i) => {
        const t = now + 0.04 + i * 0.055;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.18, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
        osc.connect(g);
        g.connect(bus);
        osc.start(t);
        osc.stop(t + 0.45);
      });
    } else if (wins === 0) {
      // Comical descending shamisen/gong pluck for 大凶
      const notes = [293.7, 261.6, 207.7];
      notes.forEach((freq, i) => {
        const t = now + 0.05 + i * 0.09;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(freq, t);
        osc.frequency.exponentialRampToValueAtTime(freq * 0.88, t + 0.25);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(900, t);
        g.gain.setValueAtTime(0.12, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        osc.connect(lp);
        lp.connect(g);
        g.connect(bus);
        osc.start(t);
        osc.stop(t + 0.3);
      });
    } else {
      // Gentle warm 2-note wooden hyoshigi/koto accent for 吉 / 末吉
      [440, 587.3].forEach((freq, i) => {
        const t = now + 0.05 + i * 0.07;
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, t);
        g.gain.setValueAtTime(0.15, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
        osc.connect(g);
        g.connect(bus);
        osc.start(t);
        osc.stop(t + 0.32);
      });
    }
  }

  /** Crisp ink-brush splash stamp accent on round end / penalty finish */
  playInkSplash(): void {
    const ctx = this.mgr.context;
    const bus = this.mgr.sfxGain;
    if (!ctx || !bus || this.mgr.isMuted()) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(220, now);
    osc.frequency.exponentialRampToValueAtTime(68, now + 0.14);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(bus);
    osc.start(now);
    osc.stop(now + 0.17);
  }

  /** Light celebratory hop chime when winner jumps for joy */
  playJumpCheer(): void {
    const ctx = this.mgr.context;
    const bus = this.mgr.sfxGain;
    if (!ctx || !bus || this.mgr.isMuted()) return;

    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(880, now + 0.11);
    g.gain.setValueAtTime(0.12, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    osc.connect(g);
    g.connect(bus);
    osc.start(now);
    osc.stop(now + 0.15);
  }

  playSwing(type: SwingType = 'normal', chargeRatio = 0): void {
    const baseRate = type === 'upper' ? 1.24 : 1.0;
    this.mgr.playSfx('swing', {
      volume: 0.65 + chargeRatio * 0.22,
      rate: baseRate - chargeRatio * 0.12,
      jitter: 0.06,
    });
  }

  playChargeMax(): void {
    this.mgr.playSfx('ui_click', { volume: 0.5, rate: 1.55, minGapMs: 120 });
  }

  playMiss(): void {
    this.mgr.playSfx('miss', { volume: 0.85 });
  }

  playInkBrush(): void {
    this.mgr.playSfx('ink_brush', { volume: 0.9 });
  }

  playRoundStart(): void {
    this.mgr.playSfx('round_start', { volume: 0.85 });
  }

  playVictory(): void {
    this.mgr.playSfx('victory', { volume: 0.92 });
  }

  playDefeat(): void {
    this.mgr.playSfx('defeat', { volume: 0.88 });
  }

  playUiClick(): void {
    this.mgr.playSfx('ui_click', { volume: 0.7 });
  }

  toggleMute(): boolean {
    return this.mgr.toggleMute();
  }

  isMuted(): boolean {
    return this.mgr.isMuted();
  }

  dispose(): void {
    this.mgr.dispose();
  }
}
