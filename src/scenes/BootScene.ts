import Phaser from 'phaser';
import { GameAudio } from '../gameAudio';

export class BootScene extends Phaser.Scene {
  private audio!: GameAudio;

  constructor() {
    super({ key: 'BootScene' });
  }

  init(data?: { audio?: GameAudio }): void {
    if (data?.audio) {
      this.audio = data.audio;
    } else {
      const regAudio = this.registry.get('audio') as GameAudio | undefined;
      if (regAudio) {
        this.audio = regAudio;
      }
    }
  }

  preload(): void {
    const w = this.scale.width;
    const h = this.scale.height;

    const bg = this.add.rectangle(w / 2, h / 2, w, h, 0x2b1a14);
    bg.setDepth(0);

    const loadingText = this.add
      .text(w / 2, h / 2 - 18, '新春！墨塗り羽子板\n読み込み中…', {
        fontFamily: '"Hiragino Kaku Gothic ProN", "Yu Gothic", "IPAPGothic", sans-serif',
        fontSize: '22px',
        color: '#fff4e0',
        align: 'center',
      })
      .setOrigin(0.5);

    const barBg = this.add.rectangle(w / 2, h / 2 + 34, 240, 12, 0x4b2f24);
    const barFill = this.add.rectangle(w / 2 - 118, h / 2 + 34, 4, 8, 0xe84d3d).setOrigin(0, 0.5);

    this.load.on('progress', (val: number) => {
      barFill.width = Math.max(4, 236 * val);
    });

    this.load.image('bg_far_sky', 'assets/backgrounds/bg_far_sky.png');
    this.load.image('bg_mid_shrine', 'assets/backgrounds/bg_mid_shrine.png');
    this.load.image('bg_ground_court', 'assets/backgrounds/bg_ground_court.png');
    this.load.image('bg_fg_silhouettes', 'assets/backgrounds/bg_fg_silhouettes.png');
    this.load.spritesheet('player_akane', 'assets/sprites/player_akane_sheet_4x1.png', {
      frameWidth: 512,
      frameHeight: 512,
    });
    this.load.spritesheet('player_akane_scoop', 'assets/sprites/player_akane_scoop_2x1.png', {
      frameWidth: 512,
      frameHeight: 512,
    });
    this.load.spritesheet('cpu_sumire', 'assets/sprites/cpu_sumire_sheet_4x1.png', {
      frameWidth: 512,
      frameHeight: 512,
    });
    this.load.spritesheet('cpu_sumire_scoop', 'assets/sprites/cpu_sumire_scoop_2x1.png', {
      frameWidth: 512,
      frameHeight: 512,
    });
    this.load.image('player_portrait', 'assets/sprites/player_portrait.png');
    this.load.image('cpu_portrait', 'assets/sprites/cpu_portrait.png');
    this.load.image('hane', 'assets/sprites/hane.png');
    this.load.image('ink_brush', 'assets/sprites/ink_brush.png');

    this.load.once('complete', () => {
      loadingText.destroy();
      barBg.destroy();
      barFill.destroy();
    });
  }

  create(): void {
    this.ensureUtilityTextures();
    if (this.audio) {
      void this.audio.preload();
    }
    this.scene.start('HanetsukiScene', { audio: this.audio });
  }

  /**
   * Pre-bake all particle, shadow, ring, trail, and swing-arc textures into GPU memory once
   * so gameplay renders via pure batched WebGL sprites with zero per-frame Graphics tessellation.
   */
  private ensureUtilityTextures(): void {
    if (!this.textures.exists('petal_tex')) {
      const g = this.add.graphics();
      g.fillStyle(0xffc2d4, 1);
      g.fillEllipse(16, 16, 20, 12);
      g.fillStyle(0xffe6ee, 0.85);
      g.fillEllipse(13, 14, 10, 6);
      g.generateTexture('petal_tex', 32, 32);
      g.destroy();
    }
    if (!this.textures.exists('ink_drop_tex')) {
      const g = this.add.graphics();
      g.fillStyle(0x161214, 1);
      g.fillCircle(16, 16, 11);
      g.fillStyle(0x2e2428, 0.7);
      g.fillCircle(13, 13, 4);
      g.generateTexture('ink_drop_tex', 32, 32);
      g.destroy();
    }
    if (!this.textures.exists('spark_tex')) {
      const g = this.add.graphics();
      g.fillStyle(0xffe17d, 0.45);
      g.fillCircle(16, 16, 13);
      g.fillStyle(0xffe17d, 1);
      g.fillCircle(16, 16, 8);
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(16, 16, 4);
      g.generateTexture('spark_tex', 32, 32);
      g.destroy();
    }
    if (!this.textures.exists('shadow_tex')) {
      const g = this.add.graphics();
      g.fillStyle(0x2b1a12, 0.35);
      g.fillEllipse(64, 16, 120, 26);
      g.fillStyle(0x1d110c, 0.45);
      g.fillEllipse(64, 16, 84, 16);
      g.generateTexture('shadow_tex', 128, 32);
      g.destroy();
    }
    if (!this.textures.exists('timing_ring_tex')) {
      const g = this.add.graphics();
      g.lineStyle(6, 0xffffff, 1);
      g.strokeCircle(64, 64, 52);
      g.lineStyle(2, 0xffffff, 0.5);
      g.strokeCircle(64, 64, 44);
      g.generateTexture('timing_ring_tex', 128, 128);
      g.destroy();
    }
    if (!this.textures.exists('trail_dot_tex')) {
      const g = this.add.graphics();
      g.fillStyle(0xffffff, 0.35);
      g.fillCircle(16, 16, 14);
      g.fillStyle(0xffffff, 0.9);
      g.fillCircle(16, 16, 8);
      g.generateTexture('trail_dot_tex', 32, 32);
      g.destroy();
    }
    if (!this.textures.exists('wind_streak_tex')) {
      // Tapered aerodynamic wind-cut / speed-line streak (oriented horizontally)
      const g = this.add.graphics();
      g.fillStyle(0xffffff, 0.32);
      g.fillEllipse(64, 12, 122, 14);
      g.fillStyle(0xffffff, 0.85);
      g.fillEllipse(76, 12, 86, 6);
      g.fillStyle(0xffffff, 1);
      g.fillEllipse(94, 12, 42, 3);
      g.generateTexture('wind_streak_tex', 128, 24);
      g.destroy();
    }
    if (!this.textures.exists('impact_ring_tex')) {
      // Bold expanding shockwave ring for charged shots
      const g = this.add.graphics();
      g.lineStyle(12, 0xffffff, 0.35);
      g.strokeCircle(64, 64, 50);
      g.lineStyle(6, 0xffffff, 0.95);
      g.strokeCircle(64, 64, 50);
      g.generateTexture('impact_ring_tex', 128, 128);
      g.destroy();
    }
    if (!this.textures.exists('swing_arc_side_tex')) {
      // Horizontal/forward swing arc facing right (can be flipX for CPU)
      const g = this.add.graphics();
      g.lineStyle(14, 0xffffff, 0.35);
      g.beginPath();
      g.arc(48, 80, 62, -Math.PI * 0.52, Math.PI * 0.28, false);
      g.strokePath();
      g.lineStyle(7, 0xffffff, 0.95);
      g.beginPath();
      g.arc(48, 80, 62, -Math.PI * 0.52, Math.PI * 0.28, false);
      g.strokePath();
      g.generateTexture('swing_arc_side_tex', 128, 160);
      g.destroy();
    }
    if (!this.textures.exists('swing_arc_upper_tex')) {
      // Expressive underhand scoop/uppercut crescent sweeping from low-bottom to high-upward (256x256 POT)
      const g = this.add.graphics();
      const cx = 86;
      const cy = 136;
      const rOuter = 112;
      const rInner = 88;
      const startA = Math.PI * 0.64; // low below/behind
      const endA = -Math.PI * 0.42; // high upward-forward
      const steps = 28;

      // Soft outer glow sweep (tapered thickness peaking in the upward sweep)
      for (let i = 0; i < steps; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const a0 = Phaser.Math.Linear(startA, endA, t0);
        const a1 = Phaser.Math.Linear(startA, endA, t1);
        const tMid = (t0 + t1) * 0.5;
        // Taper: thin at bottom start, boldest along the upward lift, crisp tapered tip at top
        const env = Math.sin(Math.pow(tMid, 0.78) * Math.PI);
        const x0 = cx + Math.cos(a0) * rOuter;
        const y0 = cy + Math.sin(a0) * rOuter;
        const x1 = cx + Math.cos(a1) * rOuter;
        const y1 = cy + Math.sin(a1) * rOuter;

        g.lineStyle(Math.max(2, 34 * env), 0xffffff, 0.24 * env);
        g.lineBetween(x0, y0, x1, y1);
        g.lineStyle(Math.max(1.5, 18 * env), 0xffffff, 0.58 * env);
        g.lineBetween(x0, y0, x1, y1);
        g.lineStyle(Math.max(1, 8 * env), 0xffffff, 0.96 * Math.min(1, env * 1.25));
        g.lineBetween(x0, y0, x1, y1);
      }

      // Secondary inner wind-ribbon curve for unmistakable upward scoop motion
      for (let i = 4; i < steps - 1; i++) {
        const t0 = i / steps;
        const t1 = (i + 1) / steps;
        const a0 = Phaser.Math.Linear(startA - 0.08, endA + 0.06, t0);
        const a1 = Phaser.Math.Linear(startA - 0.08, endA + 0.06, t1);
        const tMid = (t0 + t1) * 0.5;
        const env = Math.sin(tMid * Math.PI);
        const x0 = cx + Math.cos(a0) * rInner;
        const y0 = cy + Math.sin(a0) * rInner;
        const x1 = cx + Math.cos(a1) * rInner;
        const y1 = cy + Math.sin(a1) * rInner;

        g.lineStyle(Math.max(1, 5.5 * env), 0xffffff, 0.65 * env);
        g.lineBetween(x0, y0, x1, y1);
      }

      // Crisp upward sparkle streaks near the high tip
      const tipX = cx + Math.cos(endA) * rOuter;
      const tipY = cy + Math.sin(endA) * rOuter;
      g.fillStyle(0xffffff, 0.95);
      g.fillCircle(tipX + 6, tipY - 8, 5);
      g.fillStyle(0xffffff, 0.72);
      g.fillCircle(tipX - 14, tipY - 14, 3.2);
      g.fillCircle(tipX + 18, tipY + 6, 2.8);

      g.generateTexture('swing_arc_upper_tex', 256, 256);
      g.destroy();
    }
  }
}
