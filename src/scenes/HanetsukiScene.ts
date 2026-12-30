import Phaser from 'phaser';
import {
  ensureFortuneCalligraphyTexture,
  getFortuneForWins,
} from '../calligraphyRenderer';
import { GameAudio } from '../gameAudio';
import { MultiInputManager } from '../inputManager';
import { drawAllScribbles, drawScribble } from '../inkRenderer';
import {
  DIFFICULTY_CONFIGS,
  DIFFICULTY_ORDER,
  Difficulty,
  GameScreen,
  GameStateSnapshot,
  HitQuality,
  SCRIBBLE_CATALOG,
  ScribbleInfo,
  ScribbleType,
  Side,
  SwingType,
} from '../types';

const WORLD_W = 2240;
const WORLD_H = 720;
const GROUND_Y = 616;
const CENTER_X = 1120;

const PLAYER_MIN_X = 180;
const PLAYER_MAX_X = 1020;
const CPU_MIN_X = 1220;
const CPU_MAX_X = 2060;
const PLAYER_HOME_X = 640;
const CPU_HOME_X = 1600;
const PLAYER_RESULT_X = CENTER_X - 185;
const CPU_RESULT_X = CENTER_X + 185;

const PARALLAX_FAR = 0.18;
const PARALLAX_MID = 0.52;
const PARALLAX_FG = 1.32;

const MAX_ROUNDS = 5;
const HANE_GRAVITY = 540;
const HANE_AIR_DRAG_X = 0.22;

const MAX_CHARGE_TIME = 0.72;
const QUICK_TAP_THRESHOLD = 0.14;

const TRAIL_POOL_SIZE = 22;
const GHOST_POOL_SIZE = 4;
const WIND_POOL_SIZE = 16;
const BURST_POOL_SIZE = 84;
const CONFETTI_POOL_SIZE = 32;
const CALLOUT_POOL_SIZE = 6;

const CONFETTI_COLORS = [0xff4b3e, 0xffd24d, 0xfff7e6, 0xff94b8, 0x56d896, 0x70d6ff];

const FONT_DISPLAY =
  '"Hiragino Mincho ProN", "Yu Mincho", "Hiragino Kaku Gothic ProN", "Yu Gothic", "IPAPGothic", "WenQuanYi Zen Hei", serif';
const FONT_UI =
  '"Hiragino Kaku Gothic ProN", "Yu Gothic", "IPAPGothic", "WenQuanYi Zen Hei", sans-serif';

interface Petal {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  rotSpeed: number;
  swayPhase: number;
}

interface ConfettiPiece {
  sprite: Phaser.GameObjects.Image;
  vx: number;
  vy: number;
  rotSpeed: number;
  swayPhase: number;
  flutterSpeed: number;
  baseScale: number;
}

interface FloatingCallout {
  text: Phaser.GameObjects.Text;
  active: boolean;
  vy: number;
  life: number;
  maxLife: number;
}

interface BurstParticle {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  vx: number;
  vy: number;
  gravity: number;
  life: number;
  maxLife: number;
  startScale: number;
  rotSpeed: number;
}

interface WindStreak {
  sprite: Phaser.GameObjects.Image;
  active: boolean;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  startScaleX: number;
  startScaleY: number;
}

interface FaceAnchor {
  x: number; // source-frame pixel X (0..512) of face center
  y: number; // source-frame pixel Y (0..512) of face center
  rx: number; // horizontal face radius in source pixels (foreshortened for 3/4 view)
  ry: number; // vertical face radius in source pixels
}

const CHAR_FRAME_SIZE = 512;
const CHAR_INK_BASE_RADIUS = 28;

// Measured per-frame face centers & radii on player_akane_sheet_4x1.png (frames 0..3)
const AKANE_FACE_ANCHORS: readonly FaceAnchor[] = [
  { x: 266, y: 253, rx: 20, ry: 30 }, // 0: idle
  { x: 286, y: 258, rx: 20, ry: 30 }, // 1: run
  { x: 253, y: 255, rx: 24, ry: 31 }, // 2: swing
  { x: 257, y: 250, rx: 24, ry: 31 }, // 3: flinch
];

// Measured per-frame face centers & radii on cpu_sumire_sheet_4x1.png (frames 0..3)
const SUMIRE_FACE_ANCHORS: readonly FaceAnchor[] = [
  { x: 256, y: 244, rx: 22, ry: 29 }, // 0: idle
  { x: 232, y: 248, rx: 22, ry: 29 }, // 1: run
  { x: 267, y: 240, rx: 24, ry: 30 }, // 2: swing
  { x: 268, y: 238, rx: 24, ry: 30 }, // 3: flinch
];

// Measured per-frame face centers & radii on player_akane_scoop_2x1.png (frames 0: prep, 1: follow)
const AKANE_SCOOP_FACE_ANCHORS: readonly FaceAnchor[] = [
  { x: 305, y: 263, rx: 19, ry: 30 }, // 0: scoop prep (low crouch)
  { x: 299, y: 235, rx: 19, ry: 30 }, // 1: scoop follow-through (upward lift)
];

// Measured per-frame face centers & radii on cpu_sumire_scoop_2x1.png (frames 0: prep, 1: follow)
const SUMIRE_SCOOP_FACE_ANCHORS: readonly FaceAnchor[] = [
  { x: 220, y: 259, rx: 18, ry: 29 }, // 0: scoop prep (low crouch)
  { x: 231, y: 226, rx: 20, ry: 30 }, // 1: scoop follow-through (upward lift)
];

// Measured per-frame face centers & radii on player_akane_result_2x1.png (frames 0: victory, 1: defeat)
const AKANE_RESULT_FACE_ANCHORS: readonly FaceAnchor[] = [
  { x: 261, y: 235, rx: 22, ry: 28 }, // 0: victory jump
  { x: 269, y: 244, rx: 21, ry: 28 }, // 1: defeat slump
];

// Measured per-frame face centers & radii on cpu_sumire_result_2x1.png (frames 0: victory, 1: defeat)
const SUMIRE_RESULT_FACE_ANCHORS: readonly FaceAnchor[] = [
  { x: 270, y: 232, rx: 22, ry: 28 }, // 0: victory jump
  { x: 255, y: 244, rx: 21, ry: 28 }, // 1: defeat slump
];

export class HanetsukiScene extends Phaser.Scene {
  private audio!: GameAudio;
  private inputMgr!: MultiInputManager;

  // Single-camera GPU architecture: worldRoot is scaled/positioned inside cameras.main,
  // uiRoot renders 1:1 on the same camera with zero dual-camera overhead.
  private worldRoot!: Phaser.GameObjects.Container;
  private uiRoot!: Phaser.GameObjects.Container;
  private worldZoom = 1;
  private worldOffsetX = 0;
  private worldOffsetY = 0;

  // Dynamic camera pan & parallax layers (zero extra cameras — pure Container X transforms)
  private camX = CENTER_X;
  private camMinX = CENTER_X;
  private camMaxX = CENTER_X;
  private farLayer!: Phaser.GameObjects.Container;
  private farSkyImage!: Phaser.GameObjects.Image;
  private midLayer!: Phaser.GameObjects.Container;
  private midShrineImages: Phaser.GameObjects.Image[] = [];
  private groundImages: Phaser.GameObjects.Image[] = [];
  private fgLayer!: Phaser.GameObjects.Container;
  private fgSilhouetteImages: Phaser.GameObjects.Image[] = [];

  // World entities (pure GPU sprites — zero per-frame Graphics tessellation)
  private courtMarkings!: Phaser.GameObjects.Graphics;
  private playerSprite!: Phaser.GameObjects.Sprite;
  private cpuSprite!: Phaser.GameObjects.Sprite;
  private playerFaceInkGfx!: Phaser.GameObjects.Graphics;
  private cpuFaceInkGfx!: Phaser.GameObjects.Graphics;
  private playerShadow!: Phaser.GameObjects.Image;
  private cpuShadow!: Phaser.GameObjects.Image;
  private haneSprite!: Phaser.GameObjects.Image;
  private haneShadow!: Phaser.GameObjects.Image;
  private timingRingSprite!: Phaser.GameObjects.Image;
  private impactRingSprite!: Phaser.GameObjects.Image;
  private impactRing2Sprite!: Phaser.GameObjects.Image;
  private impactFlashSprite!: Phaser.GameObjects.Image;
  private inkSplashSprite!: Phaser.GameObjects.Image;
  private impactRingTimer = 0;
  private impactRingMaxTimer = 0.28;
  private impactRingMaxScale = 2.4;
  private impactRing2Timer = 0;
  private impactRing2MaxTimer = 0.36;
  private impactRing2MaxScale = 3.1;
  private impactFlashTimer = 0;
  private inkSplashTimer = 0;
  private playerSwingArcSprite!: Phaser.GameObjects.Image;
  private cpuSwingArcSprite!: Phaser.GameObjects.Image;
  private playerArcTimer = 0;
  private playerArcMaxTimer = 0.22;
  private playerArcType: SwingType = 'normal';
  private playerArcBaseScale = 1;
  private playerArcStartX = 0;
  private playerArcStartY = 0;
  private cpuArcTimer = 0;
  private cpuArcMaxTimer = 0.18;
  private cpuArcType: SwingType = 'normal';
  private cpuArcBaseScale = 1;
  private cpuArcStartX = 0;
  private cpuArcStartY = 0;

  // Ambient lantern glows & post-match character celebration VFX
  private lanternGlows: { sprite: Phaser.GameObjects.Image; baseAlpha: number; phase: number }[] = [];
  private winnerAuraSprite!: Phaser.GameObjects.Image;
  private loserGloomSprite!: Phaser.GameObjects.Image;
  private loserSweatSprite!: Phaser.GameObjects.Image;
  private confettiContainer!: Phaser.GameObjects.Container;
  private confettiPool: ConfettiPiece[] = [];

  // Charge gauge (GPU rectangles + label at player's feet)
  private chargeContainer!: Phaser.GameObjects.Container;
  private chargeBarBg!: Phaser.GameObjects.Rectangle;
  private chargeBarFill!: Phaser.GameObjects.Rectangle;
  private chargeBarFrame!: Phaser.GameObjects.Rectangle;
  private chargeMaxLabel!: Phaser.GameObjects.Text;

  // Pooled GPU sprites (zero runtime allocation / GC spikes)
  private haneTrailSprites: Phaser.GameObjects.Image[] = [];
  private haneGhostSprites: Phaser.GameObjects.Image[] = [];
  private haneTrailPoints: { x: number; y: number; rot: number }[] = [];
  private windPool: WindStreak[] = [];
  private haneWindEmitTimer = 0;
  private petals: Petal[] = [];
  private fgPetals: Petal[] = [];
  private calloutPool: FloatingCallout[] = [];
  private burstPool: BurstParticle[] = [];

  // Off-screen indicators (CPU & high-lob shuttlecock)
  private cpuOffscreenContainer!: Phaser.GameObjects.Container;
  private cpuOffscreenBg!: Phaser.GameObjects.Graphics;
  private cpuOffscreenPortrait!: Phaser.GameObjects.Image;
  private cpuOffscreenArrow!: Phaser.GameObjects.Text;
  private cpuOffscreenLabel!: Phaser.GameObjects.Text;
  private haneOffscreenContainer!: Phaser.GameObjects.Container;
  private haneOffscreenBg!: Phaser.GameObjects.Graphics;
  private haneOffscreenIcon!: Phaser.GameObjects.Image;

  // Match state
  private screen: GameScreen = 'title';
  private difficulty: Difficulty = 'normal';
  private paused = false;
  private round = 1;
  private playerScore = 0;
  private cpuScore = 0;
  private rally = 0;
  private nextServer: Side = 'player';
  private playerScribbles: ScribbleType[] = [];
  private cpuScribbles: ScribbleType[] = [];

  // Character kinematics
  private playerX = PLAYER_HOME_X;
  private playerVx = 0;
  private playerPrevVx = 0;
  private playerDustTimer = 0;
  private playerSwingTimer = 0;
  private playerSwingDuration = 0.26;
  private playerSwingActive = 0;
  private playerSwingCooldown = 0;
  private playerSwingHitUsed = false;
  private playerSwingType: SwingType = 'normal';
  private playerSwingPower = 0; // 0..1 charge power of current swing
  private playerFlinchTimer = 0;

  // Charge state
  private isCharging = false;
  private chargeType: SwingType = 'normal';
  private chargeTime = 0;
  private chargeMaxNotified = false;
  private chargeSparkTimer = 0;

  private cpuX = CPU_HOME_X;
  private cpuVx = 0;
  private cpuPrevVx = 0;
  private cpuDustTimer = 0;
  private cpuSwingTimer = 0;
  private cpuSwingDuration = 0.26;
  private cpuSwingType: SwingType = 'normal';
  private cpuSwingActive = 0;
  private cpuSwingCooldown = 0;
  private cpuSwingHitUsed = false;
  private cpuFlinchTimer = 0;
  private cpuTargetX = CPU_HOME_X;
  private cpuReactionDelay = 0;
  private cpuMissBias = 0;

  // Post-match celebration & result stamp animation state
  private celebrationTimer = 0;
  private celebrationJumpCount = 0;
  private celebrationSparkTimer = 0;
  private resultRevealTimer = 0;
  private resultStampPlayed = false;
  private resultFortuneSprite?: Phaser.GameObjects.Image;
  private resultFortuneAura?: Phaser.GameObjects.Image;
  private resultFortuneBaseScale = 1;
  private resultFortuneX = 0;
  private resultFortuneY = 0;

  // Shuttlecock kinematics
  private haneX = PLAYER_HOME_X + 58;
  private haneY = 420;
  private haneVx = 0;
  private haneVy = 0;
  private haneGravityMult = 1;
  private haneDragMult = 1;
  private haneActive = false;
  private haneLastHitter: Side = 'player';
  private haneIsSmash = false;
  private haneIsPower = false;
  private haneIsLob = false;

  // Round phase & timing
  private serveTimer = 0;
  private hitStopTimer = 0;
  private shakeTimer = 0;
  private shakeMaxTimer = 0.16;
  private shakeIntensity = 0;
  private elapsedTime = 0;

  // Penalty animation state
  private penaltyLoser: Side = 'player';
  private penaltyScribble!: ScribbleInfo;
  private penaltyTimer = 0;
  private penaltyBrushPlayed = false;
  private penaltyDone = false;
  private penaltyOldInkDirty = true;
  private penaltyNewInkFinished = false;
  private penaltyStampSplash?: Phaser.GameObjects.Image;

  // UI Containers
  private hudContainer!: Phaser.GameObjects.Container;
  private hudBg!: Phaser.GameObjects.Graphics;
  private hudRoundText!: Phaser.GameObjects.Text;
  private hudRallyText!: Phaser.GameObjects.Text;
  private hudPlayerScoreText!: Phaser.GameObjects.Text;
  private hudCpuScoreText!: Phaser.GameObjects.Text;
  private hudPlayerName!: Phaser.GameObjects.Text;
  private hudCpuName!: Phaser.GameObjects.Text;
  private hudPlayerPortrait!: Phaser.GameObjects.Image;
  private hudCpuPortrait!: Phaser.GameObjects.Image;
  private hudPlayerInkGfx!: Phaser.GameObjects.Graphics;
  private hudCpuInkGfx!: Phaser.GameObjects.Graphics;
  private hudHintBg!: Phaser.GameObjects.Graphics;
  private hudHintText!: Phaser.GameObjects.Text;

  // Mute button (top-right)
  private muteBtnContainer!: Phaser.GameObjects.Container;
  private muteBtnBg!: Phaser.GameObjects.Graphics;
  private muteBtnText!: Phaser.GameObjects.Text;
  private muteBtnRect = new Phaser.Geom.Rectangle(0, 0, 48, 48);

  // Touch buttons (bottom-right: normal swing + upper lob swing, both support hold-to-charge)
  private touchSwingContainer!: Phaser.GameObjects.Container;
  private touchSwingBg!: Phaser.GameObjects.Graphics;
  private touchSwingText!: Phaser.GameObjects.Text;
  private touchSwingRect = new Phaser.Geom.Rectangle(0, 0, 84, 84);
  private touchSwingPointerId: number | null = null;

  private touchUpperContainer!: Phaser.GameObjects.Container;
  private touchUpperBg!: Phaser.GameObjects.Graphics;
  private touchUpperText!: Phaser.GameObjects.Text;
  private touchUpperRect = new Phaser.Geom.Rectangle(0, 0, 76, 76);
  private touchUpperPointerId: number | null = null;

  // Center banner (round start / point scored / match result)
  private bannerContainer!: Phaser.GameObjects.Container;
  private bannerBg!: Phaser.GameObjects.Graphics;
  private bannerText!: Phaser.GameObjects.Text;
  private bannerTimer = 0;

  // Title overlay
  private titleContainer!: Phaser.GameObjects.Container;
  private lastTitleLayoutKey = '';
  private titleStartBtnRect = new Phaser.Geom.Rectangle(0, 0, 260, 64);
  private titleDiffBtnRects: Record<Difficulty, Phaser.Geom.Rectangle> = {
    easy: new Phaser.Geom.Rectangle(0, 0, 100, 44),
    normal: new Phaser.Geom.Rectangle(0, 0, 100, 44),
    hard: new Phaser.Geom.Rectangle(0, 0, 100, 44),
  };

  // Penalty overlay
  private penaltyContainer!: Phaser.GameObjects.Container;
  private penaltyPortrait!: Phaser.GameObjects.Image;
  private penaltyOldInkGfx!: Phaser.GameObjects.Graphics;
  private penaltyNewInkGfx!: Phaser.GameObjects.Graphics;
  private penaltyBrush!: Phaser.GameObjects.Image;
  private penaltyTitleText!: Phaser.GameObjects.Text;
  private penaltyDescText!: Phaser.GameObjects.Text;
  private penaltyContinueText!: Phaser.GameObjects.Text;
  private penaltyPortraitSize = 230;
  private penaltyPortraitY = 12;

  // Result overlay
  private resultContainer!: Phaser.GameObjects.Container;
  private resultReplayBtnRect = new Phaser.Geom.Rectangle(0, 0, 260, 62);
  private resultTitleBtnRect = new Phaser.Geom.Rectangle(0, 0, 140, 44);

  constructor() {
    super({ key: 'HanetsukiScene' });
  }

  init(data?: { audio?: GameAudio }): void {
    if (data?.audio) {
      this.audio = data.audio;
    } else if (!this.audio) {
      this.audio = new GameAudio();
      void this.audio.preload();
    }
    this.screen = 'title';
    this.difficulty = 'normal';
    this.paused = false;
    this.round = 1;
    this.playerScore = 0;
    this.cpuScore = 0;
    this.rally = 0;
    this.playerScribbles = [];
    this.cpuScribbles = [];
    this.midShrineImages = [];
    this.groundImages = [];
    this.fgSilhouetteImages = [];
    this.lanternGlows = [];
    this.confettiPool = [];
    this.petals = [];
    this.fgPetals = [];
    this.calloutPool = [];
    this.burstPool = [];
    this.windPool = [];
    this.haneTrailSprites = [];
    this.haneGhostSprites = [];
    this.haneTrailPoints = [];
    this.elapsedTime = 0;
    this.camX = CENTER_X;
    this.playerX = PLAYER_HOME_X;
    this.playerVx = 0;
    this.playerPrevVx = 0;
    this.playerDustTimer = 0;
    this.cpuX = CPU_HOME_X;
    this.cpuVx = 0;
    this.cpuPrevVx = 0;
    this.cpuDustTimer = 0;
    this.cpuTargetX = CPU_HOME_X;
    this.cpuMissBias = 0;
    this.haneGravityMult = 1;
    this.haneDragMult = 1;
    this.isCharging = false;
    this.chargeTime = 0;
    this.chargeMaxNotified = false;
    this.playerArcTimer = 0;
    this.playerArcType = 'normal';
    this.cpuArcTimer = 0;
    this.cpuArcType = 'normal';
    this.cpuSwingType = 'normal';
    this.cpuSwingDuration = 0.26;
    this.impactRingTimer = 0;
    this.impactRing2Timer = 0;
    this.impactFlashTimer = 0;
    this.inkSplashTimer = 0;
    this.haneWindEmitTimer = 0;
    this.touchSwingPointerId = null;
    this.touchUpperPointerId = null;
    this.lastTitleLayoutKey = '';
    this.celebrationTimer = 0;
    this.celebrationJumpCount = 0;
    this.celebrationSparkTimer = 0;
    this.resultRevealTimer = 0;
    this.resultStampPlayed = false;
    this.resultFortuneSprite = undefined;
    this.resultFortuneAura = undefined;
    this.penaltyStampSplash = undefined;
  }

  create(): void {
    // Single-camera world + UI containers
    this.worldRoot = this.add.container(0, 0);
    this.uiRoot = this.add.container(0, 0);

    this.cameras.main.setScroll(0, 0);
    this.cameras.main.setZoom(1);

    this.buildWorld();
    this.buildHud();
    this.buildConfettiOverlay();
    this.buildBanner();
    this.buildTitleOverlay();
    this.buildPenaltyOverlay();
    this.buildResultOverlay();
    this.uiRoot.bringToTop(this.confettiContainer);
    this.uiRoot.bringToTop(this.resultContainer);
    this.uiRoot.bringToTop(this.bannerContainer);
    this.uiRoot.bringToTop(this.muteBtnContainer);

    // Multi-input manager with fast linear screen->world X projection
    this.inputMgr = new MultiInputManager(
      this,
      () => {
        this.audio.unlock();
      },
      (sx, sy) => this.isPointOnHudControl(sx, sy),
      (sx) => (sx - this.worldOffsetX) / Math.max(this.worldZoom, 0.001)
    );

    // Layout & resize listener
    this.layoutAll(this.scale.width, this.scale.height);
    const onResize = (gameSize: Phaser.Structs.Size) => {
      this.layoutAll(gameSize.width, gameSize.height);
    };
    this.scale.on('resize', onResize);

    // Pause cleanly when backgrounded to save battery & CPU
    const onVisibility = () => {
      if (document.hidden) {
        this.inputMgr?.clearHolds();
        this.cancelCharge();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    this.events.once('shutdown', () => {
      this.scale.off('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
    });

    this.setScreen('title');
    this.registerWindowHandle();
  }

  private buildWorld(): void {
    // 1. Far Background Layer (遠景: 朝焼けの空・富士山・遠くの山並み, parallax = 0.18)
    this.farLayer = this.add.container(0, 0);
    this.farSkyImage = this.add.image(CENTER_X, 195, 'bg_far_sky');
    this.farSkyImage.setDisplaySize(1920, 960);
    this.farLayer.add(this.farSkyImage);
    this.worldRoot.add(this.farLayer);

    // 2. Midground Layer (中景: 鳥居・社殿・五重塔・梅の木, parallax = 0.52, seamless 3-tile loop)
    this.midLayer = this.add.container(0, 0);
    const midTileW = 1280;
    const midTileH = 640;
    for (let i = 0; i < 3; i++) {
      const mx = CENTER_X + (i - 1) * midTileW;
      const midImg = this.add.image(mx, 228, 'bg_mid_shrine');
      midImg.setDisplaySize(midTileW, midTileH);
      this.midLayer.add(midImg);
      this.midShrineImages.push(midImg);
    }

    // Warm swaying New Year lantern & morning sunbeam glows in midground (additive GPU sprites)
    const glowSpots = [
      { x: CENTER_X - 540, y: 210, scale: 1.5, alpha: 0.24, phase: 0.2 },
      { x: CENTER_X - 110, y: 170, scale: 1.85, alpha: 0.28, phase: 1.7 },
      { x: CENTER_X + 260, y: 195, scale: 1.6, alpha: 0.24, phase: 3.1 },
      { x: CENTER_X + 610, y: 220, scale: 1.45, alpha: 0.22, phase: 4.6 },
    ];
    for (const gSpot of glowSpots) {
      const glow = this.add.image(gSpot.x, gSpot.y, 'lantern_glow_tex');
      glow.setScale(gSpot.scale);
      glow.setAlpha(gSpot.alpha);
      glow.setBlendMode(Phaser.BlendModes.ADD);
      this.midLayer.add(glow);
      this.lanternGlows.push({ sprite: glow, baseAlpha: gSpot.alpha, phase: gSpot.phase });
    }
    this.worldRoot.add(this.midLayer);

    // 3. Ground / Courtyard Layer (地面・コート, parallax = 1.0, world-locked so feet never slip)
    const groundTileW = 1560;
    const groundTileH = 780;
    for (let i = 0; i < 2; i++) {
      const gx = CENTER_X + (i === 0 ? -groundTileW / 2 : groundTileW / 2);
      const gImg = this.add.image(gx, 344, 'bg_ground_court');
      gImg.setDisplaySize(groundTileW, groundTileH);
      this.worldRoot.add(gImg);
      this.groundImages.push(gImg);
    }

    // Static court markings (drawn once, never rebuilt per frame)
    this.courtMarkings = this.add.graphics();
    this.drawCourtMarkings();
    this.worldRoot.add(this.courtMarkings);

    // Pre-baked GPU ground shadows (Image sprites keep everything in one WebGL batch)
    this.playerShadow = this.add.image(this.playerX, GROUND_Y + 4, 'shadow_tex');
    this.playerShadow.setDisplaySize(96, 24);
    this.cpuShadow = this.add.image(this.cpuX, GROUND_Y + 4, 'shadow_tex');
    this.cpuShadow.setDisplaySize(96, 24);
    this.haneShadow = this.add.image(this.haneX, GROUND_Y + 4, 'shadow_tex');
    this.haneShadow.setDisplaySize(38, 12);
    this.haneShadow.setVisible(false);
    this.worldRoot.add([this.playerShadow, this.cpuShadow, this.haneShadow]);

    // Winner radiant golden aura behind characters during post-match celebration
    this.winnerAuraSprite = this.add.image(CENTER_X, GROUND_Y - 115, 'aura_glow_tex');
    this.winnerAuraSprite.setBlendMode(Phaser.BlendModes.ADD);
    this.winnerAuraSprite.setScale(1.35);
    this.winnerAuraSprite.setVisible(false);
    this.worldRoot.add(this.winnerAuraSprite);

    // Pre-baked timing ring, double shockwave rings, radial impact flash, & ground ink splash
    this.timingRingSprite = this.add.image(this.haneX, this.haneY, 'timing_ring_tex');
    this.timingRingSprite.setVisible(false);
    this.impactRingSprite = this.add.image(0, 0, 'impact_ring_tex');
    this.impactRingSprite.setVisible(false);
    this.impactRing2Sprite = this.add.image(0, 0, 'impact_ring_tex');
    this.impactRing2Sprite.setVisible(false);
    this.impactFlashSprite = this.add.image(0, 0, 'aura_glow_tex');
    this.impactFlashSprite.setBlendMode(Phaser.BlendModes.ADD);
    this.impactFlashSprite.setVisible(false);
    this.inkSplashSprite = this.add.image(0, 0, 'ink_splash_tex');
    this.inkSplashSprite.setVisible(false);
    this.worldRoot.add([
      this.timingRingSprite,
      this.impactRingSprite,
      this.impactRing2Sprite,
      this.impactFlashSprite,
      this.inkSplashSprite,
    ]);

    // Pooled trail dots (22 sprites for blazing long trails)
    for (let i = 0; i < TRAIL_POOL_SIZE; i++) {
      const dot = this.add.image(0, 0, 'trail_dot_tex');
      dot.setVisible(false);
      this.worldRoot.add(dot);
      this.haneTrailSprites.push(dot);
    }

    // Pooled shuttlecock afterimage ghosts for charged power shots
    for (let i = 0; i < GHOST_POOL_SIZE; i++) {
      const ghost = this.add.image(0, 0, 'hane');
      ghost.setScale(0.24);
      ghost.setVisible(false);
      this.worldRoot.add(ghost);
      this.haneGhostSprites.push(ghost);
    }

    // Pooled wind-cut / speed-line streaks
    for (let i = 0; i < WIND_POOL_SIZE; i++) {
      const sp = this.add.image(0, 0, 'wind_streak_tex');
      sp.setVisible(false);
      this.worldRoot.add(sp);
      this.windPool.push({
        sprite: sp,
        active: false,
        vx: 0,
        vy: 0,
        life: 0,
        maxLife: 0.25,
        startScaleX: 1,
        startScaleY: 1,
      });
    }

    // Player character (Akane - red/pink floral kimono, facing right)
    this.playerSprite = this.add.sprite(this.playerX, GROUND_Y, 'player_akane', 0);
    this.playerSprite.setOrigin(0.45, 0.99);
    this.playerSprite.setScale(0.66);

    // Sumi-ink scribble layer anchored to Akane's face (redrawn only when scribbles change)
    this.playerFaceInkGfx = this.add.graphics();
    this.playerFaceInkGfx.setVisible(false);

    // CPU character (Sumire - indigo/purple kimono, facing left)
    this.cpuSprite = this.add.sprite(this.cpuX, GROUND_Y, 'cpu_sumire', 0);
    this.cpuSprite.setOrigin(0.55, 0.99);
    this.cpuSprite.setScale(0.66);

    // Sumi-ink scribble layer anchored to Sumire's face (redrawn only when scribbles change)
    this.cpuFaceInkGfx = this.add.graphics();
    this.cpuFaceInkGfx.setVisible(false);

    // Comic gloom lines & sweat drop for the defeated character
    this.loserGloomSprite = this.add.image(0, 0, 'gloom_lines_tex');
    this.loserGloomSprite.setScale(0.85);
    this.loserGloomSprite.setVisible(false);
    this.loserSweatSprite = this.add.image(0, 0, 'sweat_drop_tex');
    this.loserSweatSprite.setScale(0.46);
    this.loserSweatSprite.setVisible(false);

    // Reusable pre-baked swing arc sprites (normal & upper)
    this.playerSwingArcSprite = this.add.image(this.playerX + 52, GROUND_Y - 118, 'swing_arc_side_tex');
    this.playerSwingArcSprite.setVisible(false);
    this.cpuSwingArcSprite = this.add.image(this.cpuX - 52, GROUND_Y - 118, 'swing_arc_side_tex');
    this.cpuSwingArcSprite.setFlipX(true);
    this.cpuSwingArcSprite.setVisible(false);

    // Shuttlecock (hane)
    this.haneSprite = this.add.image(this.haneX, this.haneY, 'hane');
    this.haneSprite.setScale(0.24);
    this.haneSprite.setVisible(false);

    this.worldRoot.add([
      this.playerSprite,
      this.playerFaceInkGfx,
      this.cpuSprite,
      this.cpuFaceInkGfx,
      this.loserGloomSprite,
      this.loserSweatSprite,
      this.playerSwingArcSprite,
      this.cpuSwingArcSprite,
      this.haneSprite,
    ]);

    // Charge gauge near player's feet (pure GPU rectangles + label)
    this.chargeContainer = this.add.container(this.playerX, GROUND_Y + 28);
    const barW = 104;
    const barH = 12;
    this.chargeBarBg = this.add.rectangle(0, 0, barW + 4, barH + 4, 0x26100d, 0.88);
    this.chargeBarFill = this.add.rectangle(-barW / 2, 0, barW, barH, 0xffe066, 1).setOrigin(0, 0.5);
    this.chargeBarFrame = this.add
      .rectangle(0, 0, barW + 4, barH + 4)
      .setStrokeStyle(2, 0xffdf85, 0.95);
    this.chargeMaxLabel = this.add
      .text(0, -16, 'MAX！', {
        fontFamily: FONT_DISPLAY,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#ffe86b',
        stroke: '#5a120a',
        strokeThickness: 4,
      })
      .setOrigin(0.5);
    this.chargeMaxLabel.setVisible(false);
    this.chargeContainer.add([
      this.chargeBarBg,
      this.chargeBarFill,
      this.chargeBarFrame,
      this.chargeMaxLabel,
    ]);
    this.chargeContainer.setVisible(false);
    this.worldRoot.add(this.chargeContainer);

    // Pre-allocate burst particle pool (zero GC during gameplay)
    for (let i = 0; i < BURST_POOL_SIZE; i++) {
      const sp = this.add.image(0, 0, 'spark_tex');
      sp.setVisible(false);
      this.worldRoot.add(sp);
      this.burstPool.push({
        sprite: sp,
        active: false,
        vx: 0,
        vy: 0,
        gravity: 340,
        life: 0,
        maxLife: 0.4,
        startScale: 1,
        rotSpeed: 0,
      });
    }

    // Pre-allocate floating callout pool (zero HTML5 canvas creation during gameplay)
    for (let i = 0; i < CALLOUT_POOL_SIZE; i++) {
      const txt = this.add
        .text(0, 0, 'カーン！', {
          fontFamily: FONT_DISPLAY,
          fontSize: '26px',
          fontStyle: 'bold',
          color: '#fff5dc',
          stroke: '#3a120d',
          strokeThickness: 5,
        })
        .setOrigin(0.5)
        .setVisible(false);
      this.worldRoot.add(txt);
      this.calloutPool.push({
        text: txt,
        active: false,
        vy: -65,
        life: 0,
        maxLife: 0.65,
      });
    }

    // Gentle drifting New Year sakura & plum petals in midground plane
    for (let i = 0; i < 16; i++) {
      const sp = this.add.image(
        Phaser.Math.Between(0, WORLD_W),
        Phaser.Math.Between(0, WORLD_H),
        'petal_tex'
      );
      sp.setScale(Phaser.Math.FloatBetween(0.45, 0.85));
      sp.setAlpha(Phaser.Math.FloatBetween(0.45, 0.8));
      if (i % 3 === 0) sp.setTint(0xfff0f5);
      this.worldRoot.add(sp);
      this.petals.push({
        sprite: sp,
        vx: Phaser.Math.FloatBetween(-28, -10),
        vy: Phaser.Math.FloatBetween(18, 42),
        rotSpeed: Phaser.Math.FloatBetween(-1.4, 1.4),
        swayPhase: Phaser.Math.FloatBetween(0, Math.PI * 2),
      });
    }

    // 4. Foreground Parallax Layer (近景: 手前の梅の枝・提灯・柵/石灯籠シルエット + 大きめ花びら, parallax = 1.32)
    this.fgLayer = this.add.container(0, 0);
    const fgTileW = 1600;
    const fgTileH = 800;
    for (let i = 0; i < 3; i++) {
      const fx = CENTER_X + (i - 1) * fgTileW;
      const fgImg = this.add.image(fx, 365, 'bg_fg_silhouettes');
      fgImg.setDisplaySize(fgTileW, fgTileH);
      fgImg.setAlpha(0.92);
      this.fgLayer.add(fgImg);
      this.fgSilhouetteImages.push(fgImg);
    }

    // Larger foreground petals sweeping past at 1.32x parallax for vivid 3D depth
    for (let i = 0; i < 7; i++) {
      const sp = this.add.image(
        Phaser.Math.Between(-200, WORLD_W + 200),
        Phaser.Math.Between(0, WORLD_H),
        'petal_tex'
      );
      sp.setScale(Phaser.Math.FloatBetween(1.0, 1.45));
      sp.setAlpha(Phaser.Math.FloatBetween(0.55, 0.85));
      this.fgLayer.add(sp);
      this.fgPetals.push({
        sprite: sp,
        vx: Phaser.Math.FloatBetween(-42, -22),
        vy: Phaser.Math.FloatBetween(30, 56),
        rotSpeed: Phaser.Math.FloatBetween(-2.0, 2.0),
        swayPhase: Phaser.Math.FloatBetween(0, Math.PI * 2),
      });
    }
    this.worldRoot.add(this.fgLayer);
  }

  private buildConfettiOverlay(): void {
    this.confettiContainer = this.add.container(0, 0);
    this.confettiContainer.setVisible(false);
    this.uiRoot.add(this.confettiContainer);

    const w = Math.max(800, this.scale.width);
    const h = Math.max(600, this.scale.height);
    for (let i = 0; i < CONFETTI_POOL_SIZE; i++) {
      const isPetal = i % 3 === 0;
      const sp = this.add.image(
        Phaser.Math.Between(0, w),
        Phaser.Math.Between(-h, h),
        isPetal ? 'petal_tex' : 'confetti_tex'
      );
      if (!isPetal) {
        sp.setTint(CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
      } else {
        sp.setTint(i % 6 === 0 ? 0xffd6e6 : 0xffb3cc);
      }
      const baseScale = isPetal
        ? Phaser.Math.FloatBetween(0.65, 1.15)
        : Phaser.Math.FloatBetween(0.45, 0.85);
      sp.setScale(baseScale);
      sp.setAlpha(Phaser.Math.FloatBetween(0.75, 0.96));
      this.confettiContainer.add(sp);
      this.confettiPool.push({
        sprite: sp,
        vx: Phaser.Math.FloatBetween(-36, 36),
        vy: Phaser.Math.FloatBetween(68, 150),
        rotSpeed: Phaser.Math.FloatBetween(-4.2, 4.2),
        swayPhase: Phaser.Math.FloatBetween(0, Math.PI * 2),
        flutterSpeed: Phaser.Math.FloatBetween(4, 9),
        baseScale,
      });
    }
  }

  private drawCourtMarkings(): void {
    const g = this.courtMarkings;
    g.clear();
    const leftEdge = PLAYER_MIN_X - 45;
    const rightEdge = CPU_MAX_X + 45;

    // Court baseline across expanded courtyard
    g.lineStyle(3, 0xfff3dc, 0.6);
    g.lineBetween(leftEdge, GROUND_Y + 6, rightEdge, GROUND_Y + 6);

    // Subtle baseline end-ticks and distance markers so horizontal pan reads crisply
    g.lineStyle(2.5, 0xfff3dc, 0.48);
    g.lineBetween(leftEdge, GROUND_Y - 2, leftEdge, GROUND_Y + 14);
    g.lineBetween(rightEdge, GROUND_Y - 2, rightEdge, GROUND_Y + 14);
    for (let dx = 280; dx <= 840; dx += 280) {
      g.lineStyle(2, 0xffe8c2, 0.35);
      g.lineBetween(CENTER_X - dx, GROUND_Y + 1, CENTER_X - dx, GROUND_Y + 11);
      g.lineBetween(CENTER_X + dx, GROUND_Y + 1, CENTER_X + dx, GROUND_Y + 11);
    }

    // Festive red-and-white center marker post
    g.fillStyle(0xd93829, 0.88);
    g.fillRoundedRect(CENTER_X - 6, GROUND_Y - 14, 12, 28, 4);
    g.fillStyle(0xfff8ec, 0.95);
    g.fillRect(CENTER_X - 6, GROUND_Y - 4, 12, 8);
  }

  private buildHud(): void {
    this.hudContainer = this.add.container(0, 0);
    this.uiRoot.add(this.hudContainer);

    this.hudBg = this.add.graphics();
    this.hudContainer.add(this.hudBg);

    this.hudPlayerPortrait = this.add.image(0, 0, 'player_portrait');
    this.hudCpuPortrait = this.add.image(0, 0, 'cpu_portrait');
    this.hudPlayerInkGfx = this.add.graphics();
    this.hudCpuInkGfx = this.add.graphics();

    this.hudPlayerName = this.add
      .text(0, 0, 'あかね', {
        fontFamily: FONT_UI,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#ffe8d6',
      })
      .setOrigin(0, 0.5);

    this.hudCpuName = this.add
      .text(0, 0, 'すみれ', {
        fontFamily: FONT_UI,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#e5dcff',
      })
      .setOrigin(1, 0.5);

    this.hudPlayerScoreText = this.add
      .text(0, 0, '0', {
        fontFamily: FONT_DISPLAY,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffdf85',
        stroke: '#3c1410',
        strokeThickness: 4,
      })
      .setOrigin(0.5);

    this.hudCpuScoreText = this.add
      .text(0, 0, '0', {
        fontFamily: FONT_DISPLAY,
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffdf85',
        stroke: '#1e163a',
        strokeThickness: 4,
      })
      .setOrigin(0.5);

    this.hudRoundText = this.add
      .text(0, 0, '第1戦 / 全5戦', {
        fontFamily: FONT_UI,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#fff6e3',
      })
      .setOrigin(0.5);

    this.hudRallyText = this.add
      .text(0, 0, 'ラリー 0', {
        fontFamily: FONT_UI,
        fontSize: '13px',
        color: '#ffd996',
      })
      .setOrigin(0.5);

    this.hudHintBg = this.add.graphics();
    this.hudHintText = this.add
      .text(0, 0, '', {
        fontFamily: FONT_UI,
        fontSize: '14px',
        color: '#fff6e8',
        align: 'center',
      })
      .setOrigin(0.5);

    this.hudContainer.add([
      this.hudPlayerPortrait,
      this.hudPlayerInkGfx,
      this.hudCpuPortrait,
      this.hudCpuInkGfx,
      this.hudPlayerName,
      this.hudCpuName,
      this.hudPlayerScoreText,
      this.hudCpuScoreText,
      this.hudRoundText,
      this.hudRallyText,
      this.hudHintBg,
      this.hudHintText,
    ]);

    // Off-screen CPU indicator badge (shown at screen edge when Sumire is outside camera view)
    this.cpuOffscreenContainer = this.add.container(0, 0);
    this.cpuOffscreenBg = this.add.graphics();
    this.cpuOffscreenBg.fillStyle(0x2d1844, 0.9);
    this.cpuOffscreenBg.fillCircle(0, 0, 26);
    this.cpuOffscreenBg.lineStyle(3, 0xffd97d, 1);
    this.cpuOffscreenBg.strokeCircle(0, 0, 26);
    this.cpuOffscreenPortrait = this.add.image(0, 0, 'cpu_portrait');
    this.cpuOffscreenPortrait.setDisplaySize(44, 44);
    this.cpuOffscreenArrow = this.add
      .text(30, 0, '▶', {
        fontFamily: FONT_UI,
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#ffe47a',
        stroke: '#2d1844',
        strokeThickness: 4,
      })
      .setOrigin(0.5);
    this.cpuOffscreenLabel = this.add
      .text(0, 34, 'すみれ', {
        fontFamily: FONT_UI,
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#efe5ff',
        stroke: '#241236',
        strokeThickness: 4,
      })
      .setOrigin(0.5);
    this.cpuOffscreenContainer.add([
      this.cpuOffscreenBg,
      this.cpuOffscreenPortrait,
      this.cpuOffscreenArrow,
      this.cpuOffscreenLabel,
    ]);
    this.cpuOffscreenContainer.setVisible(false);
    this.uiRoot.add(this.cpuOffscreenContainer);

    // Off-screen high-lob shuttlecock indicator (top edge)
    this.haneOffscreenContainer = this.add.container(0, 0);
    this.haneOffscreenBg = this.add.graphics();
    this.haneOffscreenBg.fillStyle(0x3a1814, 0.86);
    this.haneOffscreenBg.fillCircle(0, 0, 18);
    this.haneOffscreenBg.lineStyle(2.5, 0x8ef0ff, 1);
    this.haneOffscreenBg.strokeCircle(0, 0, 18);
    this.haneOffscreenIcon = this.add.image(0, 0, 'hane');
    this.haneOffscreenIcon.setScale(0.11);
    this.haneOffscreenContainer.add([this.haneOffscreenBg, this.haneOffscreenIcon]);
    this.haneOffscreenContainer.setVisible(false);
    this.uiRoot.add(this.haneOffscreenContainer);

    // Mute toggle button (top-right)
    this.muteBtnContainer = this.add.container(0, 0);
    this.muteBtnBg = this.add.graphics();
    this.muteBtnText = this.add
      .text(0, 0, '音ON', {
        fontFamily: FONT_UI,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffe8b8',
      })
      .setOrigin(0.5);
    this.muteBtnContainer.add([this.muteBtnBg, this.muteBtnText]);
    this.uiRoot.add(this.muteBtnContainer);

    // Touch Normal Swing Button (bottom-right)
    this.touchSwingContainer = this.add.container(0, 0);
    this.touchSwingBg = this.add.graphics();
    this.touchSwingText = this.add
      .text(0, 0, '打つ！\n(長押し)', {
        fontFamily: FONT_DISPLAY,
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#fff9ee',
        stroke: '#5a1610',
        strokeThickness: 4,
        align: 'center',
      })
      .setOrigin(0.5);
    this.touchSwingContainer.add([this.touchSwingBg, this.touchSwingText]);
    this.uiRoot.add(this.touchSwingContainer);

    // Touch Upper Lob Button (left of normal swing button)
    this.touchUpperContainer = this.add.container(0, 0);
    this.touchUpperBg = this.add.graphics();
    this.touchUpperText = this.add
      .text(0, 0, 'すくい\n上げ', {
        fontFamily: FONT_DISPLAY,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#eef9ff',
        stroke: '#16344a',
        strokeThickness: 4,
        align: 'center',
      })
      .setOrigin(0.5);
    this.touchUpperContainer.add([this.touchUpperBg, this.touchUpperText]);
    this.uiRoot.add(this.touchUpperContainer);

    // Pointer clicks on HUD & overlay buttons
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      if (this.muteBtnRect.contains(p.x, p.y)) {
        this.audio.unlock();
        const muted = this.audio.toggleMute();
        this.muteBtnText.setText(muted ? '音OFF' : '音ON');
        return;
      }

      if (this.screen === 'playing' && this.touchSwingContainer.visible) {
        if (this.touchSwingRect.contains(p.x, p.y)) {
          this.touchSwingPointerId = p.id;
          this.inputMgr.startTouchButtonHold('normal');
          return;
        }
        if (this.touchUpperRect.contains(p.x, p.y)) {
          this.touchUpperPointerId = p.id;
          this.inputMgr.startTouchButtonHold('upper');
          return;
        }
      }

      if (this.screen === 'title') {
        for (const diff of DIFFICULTY_ORDER) {
          if (this.titleDiffBtnRects[diff].contains(p.x, p.y)) {
            this.audio.unlock();
            this.setDifficulty(diff);
            this.audio.playUiClick();
            return;
          }
        }
        if (this.titleStartBtnRect.contains(p.x, p.y)) {
          this.audio.unlock();
          this.audio.playUiClick();
          this.startMatch();
          return;
        }
      }

      if (this.screen === 'gameover') {
        if (this.resultReplayBtnRect.contains(p.x, p.y)) {
          this.audio.unlock();
          this.audio.playUiClick();
          this.startMatch();
          return;
        }
        if (this.resultTitleBtnRect.contains(p.x, p.y)) {
          this.audio.unlock();
          this.audio.playUiClick();
          this.setScreen('title');
          return;
        }
      }

      if (this.screen === 'celebration' && this.celebrationTimer >= 0.75) {
        this.audio.playUiClick();
        this.enterGameOverScreen();
        return;
      }

      if (this.screen === 'penalty' && this.penaltyDone) {
        this.audio.playUiClick();
        this.advanceAfterPenalty();
      }
    });

    this.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (this.touchSwingPointerId === p.id) {
        this.touchSwingPointerId = null;
        this.inputMgr.endTouchButtonHold('normal');
      }
      if (this.touchUpperPointerId === p.id) {
        this.touchUpperPointerId = null;
        this.inputMgr.endTouchButtonHold('upper');
      }
    });
  }

  private buildBanner(): void {
    this.bannerContainer = this.add.container(0, 0);
    this.bannerBg = this.add.graphics();
    this.bannerText = this.add
      .text(0, 0, '', {
        fontFamily: FONT_DISPLAY,
        fontSize: '36px',
        fontStyle: 'bold',
        color: '#fff9ed',
        stroke: '#5e1410',
        strokeThickness: 6,
        align: 'center',
      })
      .setOrigin(0.5);
    this.bannerContainer.add([this.bannerBg, this.bannerText]);
    this.bannerContainer.setVisible(false);
    this.uiRoot.add(this.bannerContainer);
  }

  private buildTitleOverlay(): void {
    this.titleContainer = this.add.container(0, 0);
    this.uiRoot.add(this.titleContainer);
  }

  public setDifficulty(diff: Difficulty): void {
    if (this.difficulty === diff) return;
    this.difficulty = diff;
    if (this.screen === 'title') {
      this.rebuildTitleOverlay(this.scale.width, this.scale.height);
    }
    this.updateHudTexts();
  }

  private rebuildTitleOverlay(w: number, h: number): void {
    const rw = Math.round(w);
    const rh = Math.round(h);
    const layoutKey = `${rw}x${rh}:${this.difficulty}`;
    if (this.lastTitleLayoutKey === layoutKey && this.titleContainer.length > 0) {
      return;
    }
    this.lastTitleLayoutKey = layoutKey;
    this.titleContainer.removeAll(true);
    const isNarrow = rw < 560;
    const isShort = rh < 480;

    const backdrop = this.add.graphics();
    backdrop.fillStyle(0x1f0e0a, 0.36);
    backdrop.fillRect(0, 0, rw, rh);
    this.titleContainer.add(backdrop);

    const cardW = Math.round(Math.min(rw - 28, isNarrow ? 364 : 590));
    const cardH = Math.round(isShort ? Math.min(rh - 18, 360) : isNarrow ? 470 : 448);
    const cx = Math.round(rw / 2);
    const cy = Math.round(rh / 2);
    const topY = Math.round(cy - cardH / 2);

    const card = this.add.graphics();
    card.fillStyle(0x3a1411, 0.93);
    card.fillRoundedRect(cx - cardW / 2, topY, cardW, cardH, 20);
    card.lineStyle(4, 0xe8b954, 1);
    card.strokeRoundedRect(cx - cardW / 2, topY, cardW, cardH, 20);
    card.lineStyle(1.5, 0xfff0c8, 0.45);
    card.strokeRoundedRect(cx - cardW / 2 + 8, topY + 8, cardW - 16, cardH - 16, 14);
    this.titleContainer.add(card);

    const badgeY = topY + (isShort ? 22 : 30);
    const badge = this.add
      .text(cx, badgeY, '🎍 お正月 五本勝負 🎍', {
        fontFamily: FONT_UI,
        fontSize: isShort ? '13px' : '15px',
        fontStyle: 'bold',
        color: '#ffd97d',
      })
      .setOrigin(0.5);

    const titleSize = isNarrow ? '30px' : isShort ? '32px' : '42px';
    const titleText = this.add
      .text(cx, badgeY + (isShort ? 32 : 44), '新春！墨塗り羽子板', {
        fontFamily: FONT_DISPLAY,
        fontSize: titleSize,
        fontStyle: 'bold',
        color: '#fff9ed',
        stroke: '#8a1c14',
        strokeThickness: 6,
      })
      .setOrigin(0.5);

    const subText = this.add
      .text(
        cx,
        badgeY + (isShort ? 64 : 88),
        '羽を打ち返して５本勝負！負けると顔に墨で落書き！？',
        {
          fontFamily: FONT_UI,
          fontSize: isNarrow ? '13px' : '15px',
          color: '#ffe9cc',
          align: 'center',
        }
      )
      .setOrigin(0.5);

    this.titleContainer.add([badge, titleText, subText]);

    // 3-tier Difficulty Selector above Start CTA
    const diffLabelY = badgeY + (isShort ? 92 : 124);
    const diffHeader = this.add
      .text(cx, diffLabelY, `難易度：${DIFFICULTY_CONFIGS[this.difficulty].desc}`, {
        fontFamily: FONT_UI,
        fontSize: isShort ? '12px' : '14px',
        fontStyle: 'bold',
        color: '#ffdf8a',
      })
      .setOrigin(0.5);
    this.titleContainer.add(diffHeader);

    const diffBtnGap = isNarrow ? 8 : 14;
    const diffTotalW = Math.min(cardW - 44, isNarrow ? 320 : 420);
    const diffBtnW = (diffTotalW - diffBtnGap * 2) / 3;
    const diffBtnH = isShort ? 38 : 44;
    const diffBtnY = diffLabelY + (isShort ? 32 : 38);

    const diffGfx = this.add.graphics();
    this.titleContainer.add(diffGfx);

    DIFFICULTY_ORDER.forEach((diff, idx) => {
      const cfg = DIFFICULTY_CONFIGS[diff];
      const bx = cx - diffTotalW / 2 + idx * (diffBtnW + diffBtnGap) + diffBtnW / 2;
      const selected = this.difficulty === diff;

      this.titleDiffBtnRects[diff].setTo(bx - diffBtnW / 2, diffBtnY - diffBtnH / 2, diffBtnW, diffBtnH);

      if (selected) {
        const fillCol = diff === 'easy' ? 0x2e8b57 : diff === 'normal' ? 0xd96b1f : 0xb81d24;
        diffGfx.fillStyle(fillCol, 1);
        diffGfx.fillRoundedRect(bx - diffBtnW / 2, diffBtnY - diffBtnH / 2, diffBtnW, diffBtnH, 10);
        diffGfx.lineStyle(3, 0xffe484, 1);
        diffGfx.strokeRoundedRect(bx - diffBtnW / 2, diffBtnY - diffBtnH / 2, diffBtnW, diffBtnH, 10);
      } else {
        diffGfx.fillStyle(0x260d0b, 0.85);
        diffGfx.fillRoundedRect(bx - diffBtnW / 2, diffBtnY - diffBtnH / 2, diffBtnW, diffBtnH, 10);
        diffGfx.lineStyle(1.5, 0xa88246, 0.7);
        diffGfx.strokeRoundedRect(bx - diffBtnW / 2, diffBtnY - diffBtnH / 2, diffBtnW, diffBtnH, 10);
      }

      const lbl = this.add
        .text(bx, diffBtnY, cfg.label, {
          fontFamily: FONT_UI,
          fontSize: isNarrow ? '14px' : '16px',
          fontStyle: 'bold',
          color: selected ? '#fffdf5' : '#ccb296',
        })
        .setOrigin(0.5);
      this.titleContainer.add(lbl);
    });

    // Start CTA button
    const btnW = Math.min(cardW - 56, 260);
    const btnH = isShort ? 48 : 58;
    const btnY = diffBtnY + (isShort ? 56 : 68);
    this.titleStartBtnRect.setTo(cx - btnW / 2, btnY - btnH / 2, btnW, btnH);

    const btnGfx = this.add.graphics();
    btnGfx.fillStyle(0xd93829, 1);
    btnGfx.fillRoundedRect(cx - btnW / 2, btnY - btnH / 2, btnW, btnH, 14);
    btnGfx.lineStyle(3, 0xffe08a, 1);
    btnGfx.strokeRoundedRect(cx - btnW / 2, btnY - btnH / 2, btnW, btnH, 14);

    const btnLabel = this.add
      .text(cx, btnY, '勝負開始！', {
        fontFamily: FONT_DISPLAY,
        fontSize: isShort ? '23px' : '27px',
        fontStyle: 'bold',
        color: '#fffdf7',
        stroke: '#5e120d',
        strokeThickness: 4,
      })
      .setOrigin(0.5);

    // Multi-input control guide including right-click upper & charge
    const guideY = topY + cardH - (isShort ? 34 : 46);
    const guideText = this.add
      .text(
        cx,
        guideY,
        isNarrow
          ? '長押しで力チャージ！ 左：横振り ／ 右・上スワイプ：すくい上げ\nタッチ・マウス・キーボード・コントローラー対応'
          : '左クリック / Space：横振り　｜　右クリック / X・Shift：下からすくい上げ\nボタン長押しでパワーチャージ！　移動：マウス / ←→・AD / タッチ / パッド',
        {
          fontFamily: FONT_UI,
          fontSize: isNarrow ? '11px' : '12.5px',
          color: '#f5d9b5',
          align: 'center',
          lineSpacing: 5,
        }
      )
      .setOrigin(0.5);

    this.titleContainer.add([btnGfx, btnLabel, guideText]);
  }

  private buildPenaltyOverlay(): void {
    this.penaltyContainer = this.add.container(0, 0);
    this.penaltyContainer.setVisible(false);
    this.uiRoot.add(this.penaltyContainer);
  }

  private rebuildPenaltyOverlay(w: number, h: number): void {
    this.penaltyContainer.removeAll(true);
    const isShort = h < 440;
    const isNarrow = w < 520;

    const dim = this.add.graphics();
    dim.fillStyle(0x160a08, 0.62);
    dim.fillRect(0, 0, w, h);
    this.penaltyContainer.add(dim);

    const cardW = Math.min(w - 32, isNarrow ? 344 : 460);
    const cardH = Math.min(h - 24, isShort ? 330 : 420);
    const cx = w / 2;
    const cy = h / 2;

    const card = this.add.graphics();
    card.fillStyle(0xfbf2e1, 0.98);
    card.fillRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 20);
    card.lineStyle(5, 0xc92c20, 1);
    card.strokeRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 20);
    card.lineStyle(2, 0xd4a238, 0.9);
    card.strokeRoundedRect(cx - cardW / 2 + 8, cy - cardH / 2 + 8, cardW - 16, cardH - 16, 14);
    this.penaltyContainer.add(card);

    this.penaltyTitleText = this.add
      .text(cx, cy - cardH / 2 + (isShort ? 28 : 36), '罰ゲーム！墨塗り落書き', {
        fontFamily: FONT_DISPLAY,
        fontSize: isNarrow ? '22px' : '26px',
        fontStyle: 'bold',
        color: '#a81c14',
      })
      .setOrigin(0.5);

    this.penaltyPortraitSize = isShort ? 172 : 228;
    this.penaltyPortraitY = cy - (isShort ? 2 : 6);

    const plate = this.add.graphics();
    plate.fillStyle(0xfffaf0, 1);
    plate.fillCircle(cx, this.penaltyPortraitY, this.penaltyPortraitSize * 0.48);
    plate.lineStyle(4, 0xd9a83e, 1);
    plate.strokeCircle(cx, this.penaltyPortraitY, this.penaltyPortraitSize * 0.48);

    const portraitKey = this.penaltyLoser === 'player' ? 'player_portrait' : 'cpu_portrait';
    this.penaltyPortrait = this.add.image(cx, this.penaltyPortraitY, portraitKey);
    this.penaltyPortrait.setDisplaySize(this.penaltyPortraitSize, this.penaltyPortraitSize);

    this.penaltyOldInkGfx = this.add.graphics();
    this.penaltyNewInkGfx = this.add.graphics();
    this.penaltyOldInkDirty = true;
    this.penaltyNewInkFinished = false;

    this.penaltyBrush = this.add.image(cx, this.penaltyPortraitY, 'ink_brush');
    this.penaltyBrush.setOrigin(0.84, 0.87);
    this.penaltyBrush.setScale(isShort ? 0.44 : 0.56);

    this.penaltyStampSplash = this.add.image(cx, this.penaltyPortraitY, 'ink_splash_tex');
    this.penaltyStampSplash.setScale(isShort ? 1.0 : 1.35);
    this.penaltyStampSplash.setAlpha(0);
    this.penaltyStampSplash.setVisible(false);

    this.penaltyDescText = this.add
      .text(cx, cy + cardH / 2 - (isShort ? 50 : 62), '', {
        fontFamily: FONT_UI,
        fontSize: isNarrow ? '16px' : '19px',
        fontStyle: 'bold',
        color: '#2d1c15',
        align: 'center',
      })
      .setOrigin(0.5);

    this.penaltyContinueText = this.add
      .text(cx, cy + cardH / 2 - (isShort ? 22 : 26), 'タップ・クリック・キーで次へ', {
        fontFamily: FONT_UI,
        fontSize: '13px',
        color: '#7a5a48',
      })
      .setOrigin(0.5);
    this.penaltyContinueText.setVisible(false);

    this.penaltyContainer.add([
      this.penaltyTitleText,
      plate,
      this.penaltyPortrait,
      this.penaltyOldInkGfx,
      this.penaltyNewInkGfx,
      this.penaltyStampSplash,
      this.penaltyBrush,
      this.penaltyDescText,
      this.penaltyContinueText,
    ]);
  }

  private buildResultOverlay(): void {
    this.resultContainer = this.add.container(0, 0);
    this.resultContainer.setVisible(false);
    this.uiRoot.add(this.resultContainer);
  }

  private rebuildResultOverlay(w: number, h: number): void {
    this.resultContainer.removeAll(true);
    this.resultFortuneSprite = undefined;
    this.resultFortuneAura = undefined;

    const isShort = h < 450;
    const isNarrow = w < 640;

    // Lighter dim so the joyfully jumping winner & slumped loser remain subtly visible behind!
    const dim = this.add.graphics();
    dim.fillStyle(0x1b0b08, 0.52);
    dim.fillRect(0, 0, w, h);
    this.resultContainer.add(dim);

    const cardW = Math.min(w - 24, isNarrow ? 368 : 690);
    const cardH = Math.min(h - 16, isShort ? 368 : isNarrow ? 560 : 492);
    const cx = w / 2;
    const cy = h / 2;

    const card = this.add.graphics();
    card.fillStyle(0xfdf4e4, 0.96);
    card.fillRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 22);
    card.lineStyle(5, 0xd9a134, 1);
    card.strokeRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 22);
    card.lineStyle(2, 0xc92c20, 0.85);
    card.strokeRoundedRect(cx - cardW / 2 + 9, cy - cardH / 2 + 9, cardW - 18, cardH - 18, 15);
    this.resultContainer.add(card);

    const playerWon = this.playerScore > this.cpuScore;
    const fortune = getFortuneForWins(this.playerScore);
    const fortuneTexKey = ensureFortuneCalligraphyTexture(this, this.playerScore);

    const headerMsg = playerWon ? '🎊 勝利！あかねの勝ち！ 🎊' : '🖌️ 惜敗…すみれの勝ち！ 🖌️';

    const title = this.add
      .text(cx, cy - cardH / 2 + (isShort ? 24 : 34), headerMsg, {
        fontFamily: FONT_DISPLAY,
        fontSize: isNarrow ? '21px' : isShort ? '24px' : '30px',
        fontStyle: 'bold',
        color: playerWon ? '#b81f16' : '#3a2b70',
      })
      .setOrigin(0.5);

    const diffLabel = DIFFICULTY_CONFIGS[this.difficulty].label;
    const scoreLine = this.add
      .text(
        cx,
        cy - cardH / 2 + (isShort ? 50 : 66),
        `最終結果（${diffLabel}）　あかね ${this.playerScore} － ${this.cpuScore} すみれ`,
        {
          fontFamily: FONT_UI,
          fontSize: isNarrow ? '13px' : '16px',
          fontStyle: 'bold',
          color: '#3c2419',
        }
      )
      .setOrigin(0.5);

    this.resultContainer.add([title, scoreLine]);

    // Responsive placement for Colorful New Year Calligraphy Fortune + Portraits
    const pSize = isShort ? 108 : isNarrow ? 108 : 148;
    const offsetX = isNarrow ? cardW * 0.25 : cardW * 0.345;
    const pY = isNarrow
      ? cy + (isShort ? 42 : 76)
      : cy + (isShort ? 4 : 6);

    this.resultFortuneX = cx;
    this.resultFortuneY = isNarrow
      ? cy - cardH / 2 + (isShort ? 116 : 148)
      : cy - (isShort ? 4 : 6);
    this.resultFortuneBaseScale = isShort ? 0.56 : isNarrow ? 0.68 : 0.66;

    // Golden rotating aura behind lucky calligraphy fortune
    if (fortune.isLucky) {
      const aura = this.add.image(this.resultFortuneX, this.resultFortuneY, 'aura_glow_tex');
      aura.setScale(this.resultFortuneBaseScale * 1.45);
      aura.setAlpha(0.75);
      this.resultContainer.add(aura);
      this.resultFortuneAura = aura;
    }

    // Portraits with accumulated sumi-ink scribbles
    const entries: {
      side: Side;
      x: number;
      key: string;
      name: string;
      scribbles: ScribbleType[];
      isWinner: boolean;
    }[] = [
      {
        side: 'player',
        x: cx - offsetX,
        key: 'player_portrait',
        name: 'あかね',
        scribbles: this.playerScribbles,
        isWinner: playerWon,
      },
      {
        side: 'cpu',
        x: cx + offsetX,
        key: 'cpu_portrait',
        name: 'すみれ',
        scribbles: this.cpuScribbles,
        isWinner: !playerWon,
      },
    ];

    for (const e of entries) {
      const frame = this.add.graphics();
      frame.fillStyle(e.isWinner ? 0xfff8dc : 0xf4ebe1, 1);
      frame.fillCircle(e.x, pY, pSize * 0.49);
      frame.lineStyle(4, e.isWinner ? 0xe5a928 : 0x7b6a60, 1);
      frame.strokeCircle(e.x, pY, pSize * 0.49);

      const img = this.add.image(e.x, pY, e.key);
      img.setDisplaySize(pSize, pSize);

      const inkGfx = this.add.graphics();
      const faceCenterY = pY + pSize * 0.02;
      const faceRad = pSize * 0.205;
      drawAllScribbles(inkGfx, e.scribbles, e.x, faceCenterY, faceRad);

      const badgeText = e.isWinner
        ? `👑 勝者（落書き ${e.scribbles.length}）`
        : e.scribbles.length >= 3
          ? `🖌️ 墨まみれ！（${e.scribbles.length}）`
          : `🖌️ 敗者（落書き ${e.scribbles.length}）`;

      const lbl = this.add
        .text(e.x, pY + pSize * 0.53, `${e.name}\n${badgeText}`, {
          fontFamily: FONT_UI,
          fontSize: isNarrow ? '12px' : '14px',
          fontStyle: 'bold',
          color: e.isWinner ? '#9c5f00' : '#3a2720',
          align: 'center',
          lineSpacing: 2,
        })
        .setOrigin(0.5, 0);

      this.resultContainer.add([frame, img, inkGfx, lbl]);
    }

    // Colorful New Year Calligraphy Fortune Plaque (習字・おみくじ)
    const fortuneSprite = this.add.image(this.resultFortuneX, this.resultFortuneY, fortuneTexKey);
    const alreadyRevealed = this.resultRevealTimer >= 0.45;
    fortuneSprite.setScale(
      alreadyRevealed ? this.resultFortuneBaseScale : this.resultFortuneBaseScale * 2.15
    );
    fortuneSprite.setAlpha(alreadyRevealed ? 1 : 0);
    this.resultFortuneSprite = fortuneSprite;
    this.resultContainer.add(fortuneSprite);

    const fortuneSubY = this.resultFortuneY + 192 * this.resultFortuneBaseScale * 0.5 + (isShort ? 8 : 13);
    const fortuneSub = this.add
      .text(cx, fortuneSubY, fortune.subtitle, {
        fontFamily: FONT_DISPLAY,
        fontSize: isNarrow ? '13px' : isShort ? '13px' : '15px',
        fontStyle: 'bold',
        color: fortune.wins === 0 ? '#7a1622' : '#7a2b14',
        align: 'center',
      })
      .setOrigin(0.5);
    this.resultContainer.add(fortuneSub);

    // Play again & Title buttons side by side
    const btnY = cy + cardH / 2 - (isShort ? 30 : 40);
    const replayW = isNarrow ? 174 : 210;
    const titleW = isNarrow ? 124 : 150;
    const gap = 14;
    const totalBtnsW = replayW + titleW + gap;
    const replayX = cx - totalBtnsW / 2 + replayW / 2;
    const titleBtnX = cx + totalBtnsW / 2 - titleW / 2;
    const btnH = isShort ? 42 : 50;

    this.resultReplayBtnRect.setTo(replayX - replayW / 2, btnY - btnH / 2, replayW, btnH);
    this.resultTitleBtnRect.setTo(titleBtnX - titleW / 2, btnY - btnH / 2, titleW, btnH);

    const btnGfx = this.add.graphics();
    btnGfx.fillStyle(0xd93829, 1);
    btnGfx.fillRoundedRect(replayX - replayW / 2, btnY - btnH / 2, replayW, btnH, 13);
    btnGfx.lineStyle(3, 0xffe08a, 1);
    btnGfx.strokeRoundedRect(replayX - replayW / 2, btnY - btnH / 2, replayW, btnH, 13);

    btnGfx.fillStyle(0x4b2a22, 1);
    btnGfx.fillRoundedRect(titleBtnX - titleW / 2, btnY - btnH / 2, titleW, btnH, 13);
    btnGfx.lineStyle(2.5, 0xd9a84e, 1);
    btnGfx.strokeRoundedRect(titleBtnX - titleW / 2, btnY - btnH / 2, titleW, btnH, 13);

    const replayLabel = this.add
      .text(replayX, btnY, 'もう一度遊ぶ', {
        fontFamily: FONT_DISPLAY,
        fontSize: isNarrow ? '18px' : '22px',
        fontStyle: 'bold',
        color: '#fffdf7',
        stroke: '#5e120d',
        strokeThickness: 4,
      })
      .setOrigin(0.5);

    const titleBtnLabel = this.add
      .text(titleBtnX, btnY, 'タイトルへ', {
        fontFamily: FONT_UI,
        fontSize: isNarrow ? '14px' : '17px',
        fontStyle: 'bold',
        color: '#ffecc8',
      })
      .setOrigin(0.5);

    this.resultContainer.add([btnGfx, replayLabel, titleBtnLabel]);
  }

  private isPointOnHudControl(sx: number, sy: number): boolean {
    if (this.muteBtnRect.contains(sx, sy)) return true;
    if (this.screen === 'playing' && this.touchSwingContainer.visible) {
      if (this.touchSwingRect.contains(sx, sy) || this.touchUpperRect.contains(sx, sy)) {
        return true;
      }
    }
    if (this.screen !== 'playing') return true;
    return false;
  }

  private layoutAll(w: number, h: number): void {
    this.cameras.main.setViewport(0, 0, w, h);

    // Responsive world transform via worldRoot (single camera, 100% GPU matrix transform)
    const isPortrait = h > w;
    const zoomX = isPortrait ? w / 780 : w / 1220;
    const zoomY = isPortrait ? h / 700 : h / 670;
    this.worldZoom = Math.min(zoomX, zoomY);

    const visibleW = w / this.worldZoom;
    const visibleH = h / this.worldZoom;
    if (visibleW >= WORLD_W) {
      this.camMinX = CENTER_X;
      this.camMaxX = CENTER_X;
    } else {
      this.camMinX = visibleW * 0.5;
      this.camMaxX = WORLD_W - visibleW * 0.5;
    }
    this.camX = Phaser.Math.Clamp(this.camX, this.camMinX, this.camMaxX);

    const centerY = isPortrait ? 355 : 365;
    this.worldOffsetY = h / 2 - centerY * this.worldZoom;
    this.worldRoot.setScale(this.worldZoom);

    // Ensure far sky covers full viewport height/width across all aspect ratios (including tall portrait)
    const skyScale = Math.max((visibleW + 520) / 2048, (visibleH + 180) / 1024);
    this.farSkyImage.setScale(skyScale);
    this.farSkyImage.setPosition(CENTER_X, isPortrait ? 215 : 195);

    this.applyCameraTransform(0, 0);

    // Top-right mute button
    const muteSize = 46;
    const muteX = w - 16 - muteSize / 2;
    const muteY = 16 + muteSize / 2;
    this.muteBtnContainer.setPosition(muteX, muteY);
    this.muteBtnRect.setTo(muteX - muteSize / 2, muteY - muteSize / 2, muteSize, muteSize);
    this.muteBtnBg.clear();
    this.muteBtnBg.fillStyle(0x3a1814, 0.85);
    this.muteBtnBg.fillRoundedRect(-muteSize / 2, -muteSize / 2, muteSize, muteSize, 12);
    this.muteBtnBg.lineStyle(2, 0xe8b954, 0.95);
    this.muteBtnBg.strokeRoundedRect(-muteSize / 2, -muteSize / 2, muteSize, muteSize, 12);

    // Top-center Scoreboard HUD
    const isNarrow = w < 540;
    const hudW = Math.min(w - 140, isNarrow ? 310 : 480);
    const hudH = isNarrow ? 64 : 74;
    const hudX = w / 2;
    const hudY = 14 + hudH / 2;

    this.hudBg.clear();
    this.hudBg.fillStyle(0x331410, 0.88);
    this.hudBg.fillRoundedRect(hudX - hudW / 2, hudY - hudH / 2, hudW, hudH, 16);
    this.hudBg.lineStyle(2.5, 0xe8b954, 0.95);
    this.hudBg.strokeRoundedRect(hudX - hudW / 2, hudY - hudH / 2, hudW, hudH, 16);

    const miniSize = isNarrow ? 44 : 54;
    const leftPortraitX = hudX - hudW / 2 + miniSize * 0.62;
    const rightPortraitX = hudX + hudW / 2 - miniSize * 0.62;

    this.hudPlayerPortrait.setPosition(leftPortraitX, hudY);
    this.hudPlayerPortrait.setDisplaySize(miniSize, miniSize);

    this.hudCpuPortrait.setPosition(rightPortraitX, hudY);
    this.hudCpuPortrait.setDisplaySize(miniSize, miniSize);

    this.hudPlayerName.setVisible(!isNarrow);
    this.hudCpuName.setVisible(!isNarrow);
    this.hudPlayerName.setPosition(leftPortraitX + miniSize * 0.56, hudY - 14);
    this.hudCpuName.setPosition(rightPortraitX - miniSize * 0.56, hudY - 14);

    this.hudPlayerScoreText.setFontSize(isNarrow ? '24px' : '30px');
    this.hudCpuScoreText.setFontSize(isNarrow ? '24px' : '30px');
    this.hudPlayerScoreText.setPosition(
      isNarrow ? leftPortraitX + miniSize * 0.72 : leftPortraitX + miniSize * 0.95,
      isNarrow ? hudY : hudY + 12
    );
    this.hudCpuScoreText.setPosition(
      isNarrow ? rightPortraitX - miniSize * 0.72 : rightPortraitX - miniSize * 0.95,
      isNarrow ? hudY : hudY + 12
    );

    this.hudRoundText.setFontSize(isNarrow ? '12px' : '15px');
    this.hudRoundText.setPosition(hudX, hudY - 11);
    this.hudRallyText.setFontSize(isNarrow ? '11px' : '13px');
    this.hudRallyText.setPosition(hudX, hudY + 13);

    this.refreshHudInk();
    this.updateHintBar(w, h);

    // Touch buttons (bottom-right: normal swing + upper lob)
    const showTouchBtn =
      this.screen === 'playing' &&
      (this.inputMgr?.getMode() === 'touch' || window.matchMedia?.('(pointer: coarse)').matches);
    this.touchSwingContainer.setVisible(showTouchBtn);
    this.touchUpperContainer.setVisible(showTouchBtn);

    const swingR = 42;
    const swingX = w - 20 - swingR;
    const swingY = h - 54 - swingR;
    this.touchSwingContainer.setPosition(swingX, swingY);
    this.touchSwingRect.setTo(swingX - swingR, swingY - swingR, swingR * 2, swingR * 2);
    this.touchSwingBg.clear();
    this.touchSwingBg.fillStyle(0xd93829, 0.88);
    this.touchSwingBg.fillCircle(0, 0, swingR);
    this.touchSwingBg.lineStyle(3.5, 0xffe08a, 1);
    this.touchSwingBg.strokeCircle(0, 0, swingR);

    const upperR = 38;
    const upperX = swingX - swingR - upperR - 14;
    const upperY = swingY + 8;
    this.touchUpperContainer.setPosition(upperX, upperY);
    this.touchUpperRect.setTo(upperX - upperR, upperY - upperR, upperR * 2, upperR * 2);
    this.touchUpperBg.clear();
    this.touchUpperBg.fillStyle(0x23689b, 0.9);
    this.touchUpperBg.fillCircle(0, 0, upperR);
    this.touchUpperBg.lineStyle(3, 0x9ce8ff, 1);
    this.touchUpperBg.strokeCircle(0, 0, upperR);

    this.bannerContainer.setPosition(w / 2, h * 0.36);

    if (this.screen === 'title') {
      this.rebuildTitleOverlay(w, h);
    }
    if (this.screen === 'penalty') {
      this.rebuildPenaltyOverlay(w, h);
      this.renderPenaltyInkState();
    }
    if (this.screen === 'gameover') {
      this.rebuildResultOverlay(w, h);
    }
  }

  private applyCameraTransform(shakeX: number, shakeY: number): void {
    const w = this.scale.width;
    this.worldOffsetX = w / 2 - this.camX * this.worldZoom;
    this.worldRoot.setPosition(this.worldOffsetX + shakeX, this.worldOffsetY + shakeY);

    // Pure Container X parallax offsets (zero extra cameras, zero per-frame texture work)
    const camDelta = this.camX - CENTER_X;
    this.farLayer.x = (1 - PARALLAX_FAR) * camDelta;
    this.midLayer.x = (1 - PARALLAX_MID) * camDelta;
    this.fgLayer.x = (1 - PARALLAX_FG) * camDelta;
  }

  private updateCameraPan(dt: number): void {
    let desiredX = CENTER_X;
    let panSpeed = 6.2;

    if (this.screen === 'title') {
      // Gentle scenic drift across the shrine courtyard to showcase parallax depth
      desiredX = CENTER_X + Math.sin(this.elapsedTime * 0.38) * 180;
      panSpeed = 3.0;
    } else if (this.screen === 'celebration' || this.screen === 'gameover') {
      // Frame both Akane and Sumire cleanly side-by-side in the courtyard center
      desiredX = CENTER_X;
      panSpeed = 8.0;
    } else if (this.screen === 'playing') {
      if (this.haneActive) {
        if (this.haneLastHitter === 'player') {
          // Track the player's shot dramatically across the wide courtyard toward Sumire
          desiredX = Phaser.Math.Linear(this.playerX + 180, this.haneX, 0.72);
          panSpeed = this.haneIsPower ? 11.5 : 7.5;
        } else {
          // Keep Akane and the incoming shuttlecock comfortably framed for sharp timing
          desiredX = Phaser.Math.Linear(this.playerX + 150, this.haneX, 0.44);
          panSpeed = 7.2;
        }
      } else {
        desiredX =
          this.nextServer === 'player' ? this.playerX + 220 : this.cpuX - 240;
        panSpeed = 5.0;
      }
    }

    desiredX = Phaser.Math.Clamp(desiredX, this.camMinX, this.camMaxX);
    const alpha = 1 - Math.exp(-dt * panSpeed);
    this.camX = Phaser.Math.Linear(this.camX, desiredX, alpha);
  }

  private updateOffscreenIndicators(): void {
    if (this.screen !== 'playing') {
      this.cpuOffscreenContainer.setVisible(false);
      this.haneOffscreenContainer.setVisible(false);
      return;
    }

    const w = this.scale.width;
    const h = this.scale.height;

    // 1. CPU off-screen badge (left/right edge with portrait + pulsing arrow)
    const cpuScreenX = this.worldOffsetX + this.cpuX * this.worldZoom;
    const maxBadgeY = this.touchSwingContainer.visible
      ? Math.min(h - 95, this.touchSwingRect.y - 46)
      : h - 95;
    const cpuScreenY = Phaser.Math.Clamp(
      this.worldOffsetY + (GROUND_Y - 125) * this.worldZoom,
      108,
      Math.max(108, maxBadgeY)
    );
    const margin = 38;
    if (cpuScreenX > w - 18) {
      const pulse = Math.sin(this.elapsedTime * 10) * 3;
      this.cpuOffscreenContainer.setVisible(true);
      this.cpuOffscreenContainer.setPosition(w - margin, cpuScreenY);
      this.cpuOffscreenArrow.setText('▶');
      this.cpuOffscreenArrow.setPosition(28 + pulse, 0);
    } else if (cpuScreenX < 18) {
      const pulse = Math.sin(this.elapsedTime * 10) * 3;
      this.cpuOffscreenContainer.setVisible(true);
      this.cpuOffscreenContainer.setPosition(margin, cpuScreenY);
      this.cpuOffscreenArrow.setText('◀');
      this.cpuOffscreenArrow.setPosition(-28 - pulse, 0);
    } else {
      this.cpuOffscreenContainer.setVisible(false);
    }

    // 2. High-lob shuttlecock top-edge indicator if hane rises above top of screen
    if (this.haneActive) {
      const haneScreenX = this.worldOffsetX + this.haneX * this.worldZoom;
      const haneScreenY = this.worldOffsetY + this.haneY * this.worldZoom;
      if (haneScreenY < 20) {
        this.haneOffscreenContainer.setVisible(true);
        this.haneOffscreenContainer.setPosition(
          Phaser.Math.Clamp(haneScreenX, 34, w - 34),
          104
        );
      } else {
        this.haneOffscreenContainer.setVisible(false);
      }
    } else {
      this.haneOffscreenContainer.setVisible(false);
    }
  }

  private updateHintBar(w: number, h: number): void {
    const mode = this.inputMgr ? this.inputMgr.getMode() : 'mouse';
    let msg = '左クリック：横振り ／ 右クリック：下からすくい上げ ／ 長押し：力チャージ';
    if (mode === 'keyboard') {
      msg = '←→・AD：移動 ／ Space・Z：横振り ／ X・Shift：すくい上げ（長押しチャージ）';
    } else if (mode === 'touch') {
      msg = 'なぞって移動 ／ ボタン長押しでチャージ ／ 上スワイプですくい上げ';
    } else if (mode === 'gamepad') {
      msg = 'スティック：移動 ／ A・X：横振り ／ B・Y：すくい上げ（長押しチャージ）';
    }
    this.hudHintText.setText(msg);
    this.hudHintText.setFontSize(w < 540 ? '11px' : '13px');

    const padX = 14;
    const bw = Math.min(w - 20, this.hudHintText.width + padX * 2);
    const bh = 28;
    const bx = w / 2;
    const by = h - 14 - bh / 2;
    this.hudHintText.setPosition(bx, by);
    this.hudHintBg.clear();
    this.hudHintBg.fillStyle(0x28130e, 0.72);
    this.hudHintBg.fillRoundedRect(bx - bw / 2, by - bh / 2, bw, bh, 12);
    this.hudHintBg.lineStyle(1.5, 0xe8b954, 0.5);
    this.hudHintBg.strokeRoundedRect(bx - bw / 2, by - bh / 2, bw, bh, 12);
  }

  private refreshHudInk(): void {
    const pSize = this.hudPlayerPortrait.displayWidth;
    this.hudPlayerInkGfx.clear();
    drawAllScribbles(
      this.hudPlayerInkGfx,
      this.playerScribbles,
      this.hudPlayerPortrait.x,
      this.hudPlayerPortrait.y - pSize * 0.015,
      pSize * 0.21
    );

    const cSize = this.hudCpuPortrait.displayWidth;
    this.hudCpuInkGfx.clear();
    drawAllScribbles(
      this.hudCpuInkGfx,
      this.cpuScribbles,
      this.hudCpuPortrait.x,
      this.hudCpuPortrait.y + cSize * 0.02,
      cSize * 0.205
    );
  }

  /**
   * Re-renders the sumi-ink scribble Graphics for both playable sprites in local face space.
   * Called only when scribbles change (match reset or penalty completion) so per-frame updates
   * use pure GPU matrix transforms with zero Graphics tessellation overhead.
   */
  private refreshCharacterFaceInk(): void {
    if (this.playerFaceInkGfx) {
      this.playerFaceInkGfx.clear();
      if (this.playerScribbles.length > 0) {
        drawAllScribbles(
          this.playerFaceInkGfx,
          this.playerScribbles,
          0,
          0,
          CHAR_INK_BASE_RADIUS,
          0.72
        );
      }
    }
    if (this.cpuFaceInkGfx) {
      this.cpuFaceInkGfx.clear();
      if (this.cpuScribbles.length > 0) {
        drawAllScribbles(
          this.cpuFaceInkGfx,
          this.cpuScribbles,
          0,
          0,
          CHAR_INK_BASE_RADIUS,
          0.72
        );
      }
    }
    this.syncCharacterFaceInk();
  }

  private setCharacterPose(
    sprite: Phaser.GameObjects.Sprite,
    textureKey: string,
    frame: number
  ): void {
    if (sprite.texture.key !== textureKey) {
      sprite.setTexture(textureKey, frame);
    } else if (Number(sprite.frame?.name ?? -1) !== frame) {
      sprite.setFrame(frame);
    }
  }

  private syncCharacterFaceInk(): void {
    const pKey = this.playerSprite?.texture?.key;
    const playerAnchors =
      pKey === 'player_akane_result'
        ? AKANE_RESULT_FACE_ANCHORS
        : pKey === 'player_akane_scoop'
          ? AKANE_SCOOP_FACE_ANCHORS
          : AKANE_FACE_ANCHORS;
    const cKey = this.cpuSprite?.texture?.key;
    const cpuAnchors =
      cKey === 'cpu_sumire_result'
        ? SUMIRE_RESULT_FACE_ANCHORS
        : cKey === 'cpu_sumire_scoop'
          ? SUMIRE_SCOOP_FACE_ANCHORS
          : SUMIRE_FACE_ANCHORS;

    this.syncOneCharacterFaceInk(
      this.playerSprite,
      this.playerFaceInkGfx,
      playerAnchors,
      this.playerScribbles
    );
    this.syncOneCharacterFaceInk(
      this.cpuSprite,
      this.cpuFaceInkGfx,
      cpuAnchors,
      this.cpuScribbles
    );
  }

  private syncOneCharacterFaceInk(
    sprite: Phaser.GameObjects.Sprite | undefined,
    inkGfx: Phaser.GameObjects.Graphics | undefined,
    anchors: readonly FaceAnchor[],
    scribbles: readonly ScribbleType[]
  ): void {
    if (!sprite || !inkGfx) return;
    if (scribbles.length === 0 || !sprite.visible) {
      inkGfx.setVisible(false);
      return;
    }

    const frameIdx = Number(sprite.frame?.name ?? 0);
    const anchor = anchors[frameIdx] ?? anchors[0];
    const signX = sprite.flipX ? -1 : 1;

    const localX = (anchor.x - sprite.originX * CHAR_FRAME_SIZE) * sprite.scaleX * signX;
    const localY = (anchor.y - sprite.originY * CHAR_FRAME_SIZE) * sprite.scaleY;
    const cos = Math.cos(sprite.rotation);
    const sin = Math.sin(sprite.rotation);

    inkGfx.setVisible(true);
    inkGfx.setPosition(
      sprite.x + localX * cos - localY * sin,
      sprite.y + localX * sin + localY * cos
    );
    inkGfx.setScale(
      (anchor.rx / CHAR_INK_BASE_RADIUS) * sprite.scaleX * signX,
      (anchor.ry / CHAR_INK_BASE_RADIUS) * sprite.scaleY
    );
    inkGfx.setRotation(sprite.rotation);
  }

  private setScreen(next: GameScreen): void {
    this.screen = next;
    this.titleContainer.setVisible(next === 'title');
    this.hudContainer.setVisible(next === 'playing' || next === 'penalty' || next === 'celebration');
    this.penaltyContainer.setVisible(next === 'penalty');
    this.resultContainer.setVisible(next === 'gameover');
    this.confettiContainer.setVisible(next === 'celebration' || next === 'gameover');

    const isPostMatch = next === 'celebration' || next === 'gameover';
    if (!isPostMatch) {
      this.winnerAuraSprite.setVisible(false);
      this.loserGloomSprite.setVisible(false);
      this.loserSweatSprite.setVisible(false);
    }

    const showTouch =
      next === 'playing' &&
      (this.inputMgr?.getMode() === 'touch' || window.matchMedia?.('(pointer: coarse)').matches);
    this.touchSwingContainer.setVisible(showTouch);
    this.touchUpperContainer.setVisible(showTouch);

    if (next !== 'playing') {
      this.cancelCharge();
      this.inputMgr?.clearHolds();
      this.cpuOffscreenContainer.setVisible(false);
      this.haneOffscreenContainer.setVisible(false);
      if (next !== 'celebration' && next !== 'gameover') {
        this.shakeTimer = 0;
        this.bannerTimer = 0;
        this.bannerContainer.setVisible(false);
      }
      this.playerArcTimer = 0;
      this.cpuArcTimer = 0;
      this.impactRingTimer = 0;
      this.impactRing2Timer = 0;
      this.impactFlashTimer = 0;
      this.playerSwingArcSprite.setVisible(false);
      this.cpuSwingArcSprite.setVisible(false);
      this.impactRingSprite.setVisible(false);
      this.impactRing2Sprite.setVisible(false);
      this.impactFlashSprite.setVisible(false);
    }

    if (next === 'title') {
      this.playerX = PLAYER_HOME_X;
      this.cpuX = CPU_HOME_X;
      this.rebuildTitleOverlay(this.scale.width, this.scale.height);
    } else if (next === 'gameover') {
      this.rebuildResultOverlay(this.scale.width, this.scale.height);
    }
  }

  public startMatch(): void {
    this.audio.unlock();
    this.audio.startBgm();

    this.round = 1;
    this.playerScore = 0;
    this.cpuScore = 0;
    this.rally = 0;
    this.nextServer = 'player';
    this.playerScribbles = [];
    this.cpuScribbles = [];
    this.playerX = PLAYER_HOME_X;
    this.cpuX = CPU_HOME_X;
    this.playerVx = 0;
    this.playerPrevVx = 0;
    this.cpuVx = 0;
    this.cpuPrevVx = 0;
    this.camX = Phaser.Math.Clamp(PLAYER_HOME_X + 220, this.camMinX, this.camMaxX);
    this.applyCameraTransform(0, 0);
    this.setCharacterPose(this.playerSprite, 'player_akane', 0);
    this.playerSprite.setRotation(0);
    this.playerSprite.clearTint();
    this.setCharacterPose(this.cpuSprite, 'cpu_sumire', 0);
    this.cpuSprite.setRotation(0);
    this.cpuSprite.clearTint();
    this.inputMgr.resetPointerTarget();
    this.inputMgr.clearHolds();
    this.cancelCharge();

    this.setScreen('playing');
    this.updateHudTexts();
    this.refreshHudInk();
    this.refreshCharacterFaceInk();
    this.beginRound();
  }

  private beginRound(): void {
    this.rally = 0;
    this.playerSwingTimer = 0;
    this.playerSwingActive = 0;
    this.playerSwingCooldown = 0;
    this.playerFlinchTimer = 0;
    this.cpuSwingTimer = 0;
    this.cpuSwingActive = 0;
    this.cpuSwingCooldown = 0;
    this.cpuFlinchTimer = 0;
    this.cancelCharge();

    this.haneActive = false;
    this.haneIsSmash = false;
    this.haneIsPower = false;
    this.haneIsLob = false;
    this.haneGravityMult = 1;
    this.haneDragMult = 1;
    this.haneSprite.setVisible(false);
    this.haneShadow.setVisible(false);
    this.timingRingSprite.setVisible(false);
    this.clearHaneTrail();

    this.serveTimer = 0.88;
    this.audio.playRoundStart();
    const bannerLabel = this.round === 1 ? '勝負開始！ 第1戦' : `第 ${this.round} 戦！`;
    this.showBanner(bannerLabel, 0.98);
    // Celebratory sakura petal swirl in the courtyard at round start
    this.spawnCelebrationBurst(this.camX, GROUND_Y - 190, 10, true);
    this.updateHudTexts();
  }

  private clearHaneTrail(): void {
    this.haneTrailPoints.length = 0;
    for (let i = 0; i < this.haneTrailSprites.length; i++) {
      this.haneTrailSprites[i].setVisible(false);
    }
    for (let i = 0; i < this.haneGhostSprites.length; i++) {
      this.haneGhostSprites[i].setVisible(false);
    }
  }

  private cancelCharge(): void {
    this.isCharging = false;
    this.chargeTime = 0;
    this.chargeMaxNotified = false;
    this.chargeSparkTimer = 0;
    if (this.chargeContainer) {
      this.chargeContainer.setVisible(false);
    }
    if (this.playerSprite) {
      this.playerSprite.clearTint();
    }
  }

  /** Computes exact initial (vx, vy) to arrive at (targetX, targetY) in flightTime under exponential air drag */
  private solveBallisticVelocity(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    flightTime: number,
    gravityMult: number,
    dragMult: number
  ): { vx: number; vy: number } {
    const g = HANE_GRAVITY * gravityMult;
    const d = HANE_AIR_DRAG_X * dragMult;
    const effectiveTimeX = d > 0.001 ? (1 - Math.exp(-d * flightTime)) / d : flightTime;
    const vx = (targetX - startX) / Math.max(0.05, effectiveTimeX);
    const vy = (targetY - startY - 0.5 * g * flightTime * flightTime) / flightTime;
    return { vx, vy };
  }

  /** Picks a target X within front (ネット寄り/手前), mid (中央), or deep (奥) of the specified court half */
  private pickCourtZoneX(targetSide: Side, zone: 'front' | 'mid' | 'deep'): number {
    if (targetSide === 'player') {
      if (zone === 'front') return Phaser.Math.Between(835, 1015);
      if (zone === 'mid') return Phaser.Math.Between(545, 825);
      return Phaser.Math.Between(270, 535);
    }
    if (zone === 'front') return Phaser.Math.Between(1225, 1405);
    if (zone === 'mid') return Phaser.Math.Between(1415, 1695);
    return Phaser.Math.Between(1705, 1955);
  }

  private launchServe(): void {
    this.haneActive = true;
    this.haneIsSmash = false;
    this.haneIsPower = false;
    this.haneIsLob = false;
    this.haneGravityMult = 1.0;
    this.haneDragMult = 1.05;
    this.clearHaneTrail();
    this.haneSprite.setVisible(true);
    this.haneShadow.setVisible(true);

    if (this.nextServer === 'player') {
      this.haneLastHitter = 'player';
      this.haneX = this.playerX + 58;
      this.haneY = GROUND_Y - 145;
      const targetX = Phaser.Math.Clamp(this.cpuX - 110, 1340, 1680);
      const vel = this.solveBallisticVelocity(
        this.haneX,
        this.haneY,
        targetX,
        GROUND_Y - 76,
        1.18,
        this.haneGravityMult,
        this.haneDragMult
      );
      this.haneVx = vel.vx;
      this.haneVy = vel.vy;
      this.playerSwingType = 'normal';
      this.playerSwingDuration = 0.22;
      this.playerSwingTimer = 0.22;
      this.setCharacterPose(this.playerSprite, 'player_akane', 2);
      this.audio.playHit('good');
      this.spawnHitBurst(this.haneX, this.haneY, false, false);
    } else {
      this.haneLastHitter = 'cpu';
      this.haneX = this.cpuX - 58;
      this.haneY = GROUND_Y - 145;
      const targetX = Phaser.Math.Clamp(this.playerX + 110, 560, 900);
      const vel = this.solveBallisticVelocity(
        this.haneX,
        this.haneY,
        targetX,
        GROUND_Y - 76,
        1.22,
        this.haneGravityMult,
        this.haneDragMult
      );
      this.haneVx = vel.vx;
      this.haneVy = vel.vy;
      this.cpuSwingType = 'normal';
      this.cpuSwingDuration = 0.22;
      this.cpuSwingTimer = 0.22;
      this.setCharacterPose(this.cpuSprite, 'cpu_sumire', 2);
      this.audio.playHit('good');
      this.spawnHitBurst(this.haneX, this.haneY, false, false);
    }
    this.syncCharacterFaceInk();
    this.planCpuReturn();
  }

  private showBanner(text: string, duration = 1.0): void {
    const viewW = this.scale.width;
    const isNarrow = viewW < 520;
    this.bannerText.setFontSize(isNarrow ? '23px' : '36px');
    this.bannerText.setText(text);
    const padX = isNarrow ? 44 : 86;
    const bw = Math.min(viewW - 44, Math.max(isNarrow ? 210 : 250, this.bannerText.width + padX));
    const bh = isNarrow ? 58 : 74;
    const tail = isNarrow ? 12 : 22;
    this.bannerBg.clear();
    // Expressive Japanese ink-brush ribbon backing with tapered brush tails
    this.bannerBg.fillStyle(0x160a08, 0.72);
    this.bannerBg.fillRoundedRect(-bw / 2 - tail, -bh / 2 + 7, bw + tail * 2, bh - 14, 10);
    this.bannerBg.fillStyle(0x521511, 0.94);
    this.bannerBg.fillRoundedRect(-bw / 2, -bh / 2, bw, bh, 16);
    // Gold double frame + festive corner diamond accents
    this.bannerBg.lineStyle(3.5, 0xffd97d, 1);
    this.bannerBg.strokeRoundedRect(-bw / 2, -bh / 2, bw, bh, 16);
    this.bannerBg.lineStyle(1.5, 0xfff5d6, 0.55);
    this.bannerBg.strokeRoundedRect(-bw / 2 + 6, -bh / 2 + 6, bw - 12, bh - 12, 11);
    this.bannerBg.fillStyle(0xffd97d, 0.95);
    this.bannerBg.fillCircle(-bw / 2 + 14, 0, isNarrow ? 4 : 5);
    this.bannerBg.fillCircle(bw / 2 - 14, 0, isNarrow ? 4 : 5);

    this.bannerContainer.setVisible(true);
    this.bannerContainer.setScale(1.22, 0.72);
    this.bannerContainer.setAlpha(1);
    this.bannerTimer = duration;
  }

  private updateHudTexts(): void {
    const diffLabel = DIFFICULTY_CONFIGS[this.difficulty].label;
    this.hudRoundText.setText(`第${Math.min(this.round, MAX_ROUNDS)}戦 / 全${MAX_ROUNDS}戦（${diffLabel}）`);
    this.hudRallyText.setText(`ラリー ${this.rally}`);
    this.hudPlayerScoreText.setText(String(this.playerScore));
    this.hudCpuScoreText.setText(String(this.cpuScore));
  }

  update(_time: number, deltaMs: number): void {
    if (this.paused) return;
    const dt = Math.min(deltaMs / 1000, 0.05);
    this.stepSimulation(dt);
  }

  public stepSimulation(dt: number): void {
    this.elapsedTime += dt;
    this.updateLanternGlows();
    this.updatePetals(dt);
    this.updateCallouts(dt);
    this.updateBursts(dt);
    this.updateWindStreaks(dt);
    this.updateImpactRing(dt);
    this.updateInkSplash(dt);
    this.updateSwingArcs(dt);

    const prevMode = this.inputMgr.getMode();
    const input = this.inputMgr.poll();
    if (input.mode !== prevMode) {
      this.updateHintBar(this.scale.width, this.scale.height);
      const showTouch =
        this.screen === 'playing' &&
        (input.mode === 'touch' || window.matchMedia?.('(pointer: coarse)').matches);
      this.touchSwingContainer.setVisible(showTouch);
      this.touchUpperContainer.setVisible(showTouch);
    }

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      this.bannerContainer.setScale(
        Phaser.Math.Linear(this.bannerContainer.scaleX, 1, Math.min(1, dt * 16)),
        Phaser.Math.Linear(this.bannerContainer.scaleY, 1, Math.min(1, dt * 16))
      );
      if (this.bannerTimer < 0.18) {
        this.bannerContainer.setAlpha(Math.max(0, this.bannerTimer / 0.18));
      }
      if (this.bannerTimer <= 0) {
        this.bannerContainer.setVisible(false);
        this.bannerContainer.setAlpha(1);
      }
    }

    // Smooth camera pan + screen shake on worldRoot (single camera, zero matrix overhead)
    this.updateCameraPan(dt);
    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      const ratio = this.shakeTimer / Math.max(this.shakeMaxTimer, 0.01);
      const mag = this.shakeIntensity * ratio * this.worldZoom;
      shakeX = (Math.random() - 0.5) * mag * 2;
      shakeY = (Math.random() - 0.5) * mag * 2;
    }
    this.applyCameraTransform(shakeX, shakeY);
    this.updateOffscreenIndicators();

    if (this.screen === 'title') {
      this.animateIdlePose();
      if (input.menuDir !== 0) {
        const idx = DIFFICULTY_ORDER.indexOf(this.difficulty);
        const nextIdx = Phaser.Math.Clamp(idx + input.menuDir, 0, DIFFICULTY_ORDER.length - 1);
        if (nextIdx !== idx) {
          this.setDifficulty(DIFFICULTY_ORDER[nextIdx]);
          this.audio.playUiClick();
        }
      }
      if (input.confirmPressed) {
        this.audio.unlock();
        this.audio.playUiClick();
        this.startMatch();
      }
      return;
    }

    if (this.screen === 'celebration') {
      this.celebrationTimer += dt;
      this.updateConfetti(dt);
      this.updateCelebrationCharacters(dt);
      if (
        this.celebrationTimer >= 2.45 ||
        (this.celebrationTimer >= 0.75 &&
          (input.confirmPressed || input.swingReleaseType !== null))
      ) {
        this.enterGameOverScreen();
      }
      return;
    }

    if (this.screen === 'gameover') {
      this.updateConfetti(dt);
      this.updateCelebrationCharacters(dt);
      this.updateResultStampAnimation(dt);
      if (input.confirmPressed) {
        this.audio.playUiClick();
        this.startMatch();
      }
      return;
    }

    if (this.screen === 'penalty') {
      this.updatePenaltyAnimation(dt, input.confirmPressed || input.swingReleaseType !== null);
      return;
    }

    // Playing state
    if (this.hitStopTimer > 0) {
      this.hitStopTimer = Math.max(0, this.hitStopTimer - dt);
      return;
    }

    if (this.serveTimer > 0) {
      this.serveTimer -= dt;
      this.updatePlayerMovement(dt, input);
      this.updateCpuAI(dt);
      this.syncCharacterSprites();
      if (this.serveTimer <= 0) {
        this.launchServe();
      }
      return;
    }

    this.updatePlayerMovement(dt, input);
    this.updatePlayerChargeAndSwing(dt, input.chargeHoldType, input.swingReleaseType);
    this.updateCpuAI(dt);
    this.updateCpuSwing(dt);
    this.updateHane(dt);
    this.syncCharacterSprites();
  }

  private updateLanternGlows(): void {
    for (let i = 0; i < this.lanternGlows.length; i++) {
      const g = this.lanternGlows[i];
      const wave = 0.86 + Math.sin(this.elapsedTime * 2.2 + g.phase) * 0.14;
      g.sprite.setAlpha(g.baseAlpha * wave);
    }
  }

  private updateConfetti(dt: number): void {
    const w = this.scale.width;
    const h = this.scale.height;
    for (let i = 0; i < this.confettiPool.length; i++) {
      const c = this.confettiPool[i];
      c.swayPhase += dt * 2.8;
      c.sprite.x += (c.vx + Math.sin(c.swayPhase) * 42) * dt;
      c.sprite.y += c.vy * dt;
      c.sprite.rotation += c.rotSpeed * dt;
      // 3D tumbling flutter effect via Y scale oscillation
      const flutter = 0.35 + Math.abs(Math.sin(this.elapsedTime * c.flutterSpeed + c.swayPhase)) * 0.65;
      c.sprite.setScale(c.baseScale, c.baseScale * flutter);
      if (c.sprite.y > h + 28) {
        c.sprite.y = -24;
        c.sprite.x = Phaser.Math.Between(0, w);
      }
      if (c.sprite.x < -30) c.sprite.x = w + 24;
      if (c.sprite.x > w + 30) c.sprite.x = -24;
    }
  }

  private beginMatchCelebration(): void {
    this.celebrationTimer = 0;
    this.celebrationJumpCount = 0;
    this.celebrationSparkTimer = 0;
    this.playerX = PLAYER_RESULT_X;
    this.cpuX = CPU_RESULT_X;
    this.haneActive = false;
    this.haneSprite.setVisible(false);
    this.haneShadow.setVisible(false);
    this.timingRingSprite.setVisible(false);
    this.clearHaneTrail();

    // Reset confetti across top of screen for dramatic celebratory shower
    const w = this.scale.width;
    const h = this.scale.height;
    for (let i = 0; i < this.confettiPool.length; i++) {
      this.confettiPool[i].sprite.setPosition(
        Phaser.Math.Between(0, w),
        Phaser.Math.Between(-h * 0.4, h * 0.6)
      );
    }

    this.setScreen('celebration');
    const playerWon = this.playerScore > this.cpuScore;
    if (playerWon) {
      this.audio.playVictory();
      this.showBanner('🎊 決着！あかねの勝利！ 🎊', 2.2);
      this.spawnCelebrationBurst(this.playerX, GROUND_Y - 140, 22, true);
    } else {
      this.audio.playDefeat();
      this.showBanner('🖌️ 決着！すみれの勝利！ 🖌️', 2.2);
      this.spawnCelebrationBurst(this.cpuX, GROUND_Y - 140, 20, true);
    }
    this.updateCelebrationCharacters(0);
  }

  private enterGameOverScreen(): void {
    this.resultRevealTimer = 0;
    this.resultStampPlayed = false;
    this.bannerTimer = 0;
    this.bannerContainer.setVisible(false);
    this.setScreen('gameover');
    this.updateCelebrationCharacters(0);
  }

  /**
   * Animates the post-match Winner (joyful repeated jumps with squash-and-stretch,
   * golden aura, and celebratory bursts) and Loser (dejected slumped sighing with
   * comic gloom lines, dripping sweat drop, and ink-covered face clearly visible).
   */
  private updateCelebrationCharacters(dt: number): void {
    const playerWon = this.playerScore > this.cpuScore;
    const winnerSprite = playerWon ? this.playerSprite : this.cpuSprite;
    const winnerShadow = playerWon ? this.playerShadow : this.cpuShadow;
    const winnerTex = playerWon ? 'player_akane_result' : 'cpu_sumire_result';
    const winnerX = playerWon ? this.playerX : this.cpuX;

    const loserSprite = playerWon ? this.cpuSprite : this.playerSprite;
    const loserShadow = playerWon ? this.cpuShadow : this.playerShadow;
    const loserTex = playerWon ? 'cpu_sumire_result' : 'player_akane_result';
    const loserX = playerWon ? this.cpuX : this.playerX;

    // 1. Winner: Energetic rhythmic victory jumps!
    const jumpPeriod = 0.62;
    const jumpIdx = Math.floor(this.elapsedTime / jumpPeriod);
    const phase = (this.elapsedTime % jumpPeriod) / jumpPeriod;

    let wy = GROUND_Y;
    let wsx = 0.66;
    let wsy = 0.66;
    let wrot = 0;
    let heightNorm = 0;

    if (phase < 0.16) {
      // Anticipation crouch before leaping
      const c = Math.sin((phase / 0.16) * Math.PI);
      wy = GROUND_Y + c * 5;
      wsx = 0.66 + c * 0.055;
      wsy = 0.66 - c * 0.055;
      wrot = 0;
    } else if (phase < 0.84) {
      // Joyful mid-air arc
      const airT = (phase - 0.16) / 0.68;
      heightNorm = Math.sin(airT * Math.PI);
      wy = GROUND_Y - heightNorm * 76;
      const stretch = Math.sin(airT * Math.PI) * 0.04;
      wsx = 0.66 - stretch * 0.6;
      wsy = 0.66 + stretch;
      wrot = Math.sin(airT * Math.PI) * (jumpIdx % 2 === 0 ? -0.055 : 0.055);
    } else {
      // Bouncy landing squash
      const l = Math.sin(((phase - 0.84) / 0.16) * Math.PI);
      wy = GROUND_Y + l * 4;
      wsx = 0.66 + l * 0.05;
      wsy = 0.66 - l * 0.045;
      wrot = 0;
    }

    // Trigger celebratory sparkles & dust puff on each new jump takeoff
    if (this.screen === 'celebration' && phase >= 0.16 && phase < 0.24 && this.celebrationJumpCount <= jumpIdx) {
      this.celebrationJumpCount = jumpIdx + 1;
      this.spawnDustPuff(winnerX, GROUND_Y + 2, 0);
      this.spawnCelebrationBurst(winnerX, GROUND_Y - 150, 12, false);
      if (this.celebrationTimer < 2.1) {
        this.audio.playJumpCheer();
      }
    }

    this.setCharacterPose(winnerSprite, winnerTex, 0);
    winnerSprite.clearTint();
    winnerSprite.setPosition(winnerX, wy);
    winnerSprite.setScale(wsx, wsy);
    winnerSprite.setRotation(wrot);

    winnerShadow.setPosition(winnerX, GROUND_Y + 4);
    winnerShadow.setDisplaySize(96 * (1 - heightNorm * 0.36), 24 * (1 - heightNorm * 0.36));
    winnerShadow.setAlpha(0.95 - heightNorm * 0.45);

    // Radiant golden aura behind winner
    this.winnerAuraSprite.setVisible(true);
    this.winnerAuraSprite.setPosition(winnerX, wy - 115);
    this.winnerAuraSprite.setRotation(this.elapsedTime * 0.7);
    const auraPulse = 1.28 + Math.sin(this.elapsedTime * 5.2) * 0.14;
    this.winnerAuraSprite.setScale(auraPulse);
    this.winnerAuraSprite.setAlpha(0.62);

    // Periodic ambient sparkles around winner during celebration
    this.celebrationSparkTimer -= dt;
    if (this.celebrationSparkTimer <= 0) {
      this.celebrationSparkTimer = 0.22;
      this.spawnChargeSpark(
        winnerX + Phaser.Math.Between(-58, 58),
        wy - Phaser.Math.Between(50, 210),
        Math.random() < 0.5 ? 0xffe46b : 0xffb3cc
      );
    }

    // 2. Loser: Slumped shoulders & hanging head (項垂れて残念がる) + comic gloom lines & sweat drop
    const sigh = 0.5 + 0.5 * Math.sin(this.elapsedTime * 3.4);
    const tremble = Math.sin(this.elapsedTime * 22) * 0.6;
    const leanSign = playerWon ? -1 : 1; // droop slightly inward
    this.setCharacterPose(loserSprite, loserTex, 1);
    loserSprite.clearTint();
    loserSprite.setPosition(loserX + tremble, GROUND_Y + sigh * 3);
    loserSprite.setScale(0.66 + sigh * 0.018, 0.66 - sigh * 0.024);
    loserSprite.setRotation(leanSign * (0.02 + sigh * 0.028));

    loserShadow.setPosition(loserX, GROUND_Y + 4);
    loserShadow.setDisplaySize(98, 24);
    loserShadow.setAlpha(0.95);

    // Comic gloom lines (|||) gently pulsing above/beside the slumped loser's head
    this.loserGloomSprite.setVisible(true);
    this.loserGloomSprite.setPosition(loserX + (playerWon ? 16 : -16), GROUND_Y - 216 + sigh * 6);
    this.loserGloomSprite.setAlpha(0.76 + sigh * 0.2);

    // Animated comic sweat drop sliding down beside the loser's temple
    const sweatCycle = (this.elapsedTime * 0.85) % 1;
    const sweatAlpha = sweatCycle < 0.15 ? sweatCycle / 0.15 : sweatCycle > 0.78 ? (1 - sweatCycle) / 0.22 : 1;
    this.loserSweatSprite.setVisible(true);
    this.loserSweatSprite.setPosition(
      loserX + (playerWon ? 36 : -36),
      GROUND_Y - 196 + sweatCycle * 34
    );
    this.loserSweatSprite.setAlpha(Math.max(0, sweatAlpha * 0.92));

    this.syncCharacterFaceInk();
  }

  /** Dramatic slam-in calligraphy fortune stamp animation on the Result Screen */
  private updateResultStampAnimation(dt: number): void {
    this.resultRevealTimer += dt;
    if (this.resultFortuneAura) {
      this.resultFortuneAura.setRotation(this.elapsedTime * 0.65);
      this.resultFortuneAura.setScale(
        this.resultFortuneBaseScale * (1.38 + Math.sin(this.elapsedTime * 4.5) * 0.1)
      );
    }

    const sp = this.resultFortuneSprite;
    if (!sp) return;

    const stampStart = 0.14;
    const stampDur = 0.26;
    if (this.resultRevealTimer < stampStart) {
      sp.setAlpha(0);
      sp.setScale(this.resultFortuneBaseScale * 2.15);
      return;
    }

    const p = Phaser.Math.Clamp((this.resultRevealTimer - stampStart) / stampDur, 0, 1);
    // Back-out overshoot curve for crisp hanko/calligraphy stamp feel
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const eased = 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2);
    const scaleMult = Phaser.Math.Linear(2.15, 1.0, eased);
    sp.setScale(this.resultFortuneBaseScale * Math.max(0.88, scaleMult));
    sp.setAlpha(Math.min(1, p * 3.5));

    if (!this.resultStampPlayed && p >= 0.78) {
      this.resultStampPlayed = true;
      this.audio.playFortuneStamp(this.playerScore);
      this.shakeMaxTimer = 0.18;
      this.shakeTimer = 0.18;
      this.shakeIntensity = this.playerScore >= 4 ? 9 : 6;
      const worldX = (this.resultFortuneX - this.worldOffsetX) / Math.max(this.worldZoom, 0.001);
      const worldY = (this.resultFortuneY - this.worldOffsetY) / Math.max(this.worldZoom, 0.001);
      this.spawnCelebrationBurst(worldX, worldY, this.playerScore === 0 ? 12 : 18, this.playerScore > 0);
    }
  }

  private animateIdlePose(): void {
    const bob = Math.sin(this.elapsedTime * 3.2) * 0.012;
    this.setCharacterPose(this.playerSprite, 'player_akane', 0);
    this.playerSprite.setPosition(this.playerX, GROUND_Y);
    this.playerSprite.setScale(0.66 - bob, 0.66 + bob);
    this.playerSprite.setRotation(0);
    this.playerShadow.setPosition(this.playerX, GROUND_Y + 4);
    this.playerShadow.setDisplaySize(96, 24);
    this.playerShadow.setAlpha(1);
    this.setCharacterPose(this.cpuSprite, 'cpu_sumire', 0);
    this.cpuSprite.setPosition(this.cpuX, GROUND_Y);
    this.cpuSprite.setScale(0.66 + bob, 0.66 - bob);
    this.cpuSprite.setRotation(0);
    this.cpuShadow.setPosition(this.cpuX, GROUND_Y + 4);
    this.cpuShadow.setDisplaySize(96, 24);
    this.cpuShadow.setAlpha(1);
    this.syncCharacterFaceInk();
  }

  private updatePlayerMovement(
    dt: number,
    input: { moveAxis: number; targetWorldX: number | null }
  ): void {
    const baseSpeed = 680;
    const maxSpeed = this.isCharging ? baseSpeed * 0.76 : baseSpeed;
    const prevX = this.playerX;

    if (Math.abs(input.moveAxis) > 0.01) {
      this.playerX += input.moveAxis * maxSpeed * dt;
    } else if (input.targetWorldX !== null) {
      const desired = Phaser.Math.Clamp(input.targetWorldX, PLAYER_MIN_X, PLAYER_MAX_X);
      const diff = desired - this.playerX;
      const step = Math.sign(diff) * Math.min(Math.abs(diff), maxSpeed * 1.45 * dt);
      this.playerX += step;
    }

    this.playerX = Phaser.Math.Clamp(this.playerX, PLAYER_MIN_X, PLAYER_MAX_X);
    this.playerPrevVx = this.playerVx;
    this.playerVx = (this.playerX - prevX) / Math.max(dt, 0.001);

    // Dynamic court dust puffs on sprinting or sharp direction changes
    this.playerDustTimer = Math.max(0, this.playerDustTimer - dt);
    const speed = Math.abs(this.playerVx);
    const reversed = this.playerPrevVx * this.playerVx < -25000;
    if ((reversed || speed > 290) && this.playerDustTimer <= 0) {
      this.playerDustTimer = reversed ? 0.1 : 0.16;
      this.spawnDustPuff(this.playerX, GROUND_Y + 2, -Math.sign(this.playerVx));
    }
  }

  private updatePlayerChargeAndSwing(
    dt: number,
    chargeHoldType: SwingType | null,
    swingReleaseType: SwingType | null
  ): void {
    // 1. Trigger swing on release (or quick tap/swipe)
    if (swingReleaseType !== null) {
      const rawRatio = this.isCharging
        ? Phaser.Math.Clamp(this.chargeTime / MAX_CHARGE_TIME, 0, 1)
        : 0;
      const effectivePower = this.chargeTime >= QUICK_TAP_THRESHOLD ? rawRatio : 0;
      this.cancelCharge();
      this.tryStartPlayerSwing(swingReleaseType, effectivePower);
    } else if (chargeHoldType !== null && this.playerSwingCooldown <= 0) {
      // 2. Accumulate charge while holding
      if (!this.isCharging || this.chargeType !== chargeHoldType) {
        this.isCharging = true;
        this.chargeType = chargeHoldType;
        this.chargeTime = 0;
        this.chargeMaxNotified = false;
      }
      this.chargeTime = Math.min(MAX_CHARGE_TIME, this.chargeTime + dt);
      const ratio = this.chargeTime / MAX_CHARGE_TIME;

      if (ratio >= 0.98 && !this.chargeMaxNotified) {
        this.chargeMaxNotified = true;
        this.audio.playChargeMax();
      }

      // Show charge gauge once held past quick-tap threshold
      if (this.chargeTime >= 0.09) {
        this.chargeContainer.setVisible(true);
        this.chargeContainer.setPosition(this.playerX, GROUND_Y + 28);
        this.chargeBarFill.setScale(Math.max(0.02, ratio), 1);

        if (ratio >= 0.92) {
          const pulse = Math.sin(this.elapsedTime * 28) > 0;
          this.chargeBarFill.setFillStyle(pulse ? 0xfff49c : 0xffb82e, 1);
          this.chargeMaxLabel.setVisible(true);
          this.chargeMaxLabel.setText(this.chargeType === 'upper' ? 'MAX ロブ！' : 'MAX！');
          this.chargeMaxLabel.setColor(this.chargeType === 'upper' ? '#8ef0ff' : '#ffe86b');

          // Emit subtle rising sparks at MAX charge
          this.chargeSparkTimer -= dt;
          if (this.chargeSparkTimer <= 0) {
            this.chargeSparkTimer = 0.08;
            this.spawnChargeSpark(
              this.playerX + Phaser.Math.Between(-36, 36),
              GROUND_Y - Phaser.Math.Between(20, 110),
              this.chargeType === 'upper' ? 0x7ee8ff : 0xffe266
            );
          }
        } else {
          this.chargeMaxLabel.setVisible(false);
          const col =
            this.chargeType === 'upper'
              ? ratio > 0.5
                ? 0x45d6ff
                : 0x8be9ff
              : ratio > 0.5
                ? 0xff7b29
                : 0xffe066;
          this.chargeBarFill.setFillStyle(col, 1);
        }
      }
    } else if (this.isCharging) {
      this.cancelCharge();
    }

    // 3. Advance active swing timers
    if (this.playerSwingTimer > 0) {
      this.playerSwingTimer = Math.max(0, this.playerSwingTimer - dt);
    }
    if (this.playerSwingActive > 0) {
      this.playerSwingActive = Math.max(0, this.playerSwingActive - dt);
      if (!this.playerSwingHitUsed && this.haneActive && this.haneLastHitter === 'cpu') {
        this.checkPlayerHit();
      }
    }
    if (this.playerSwingCooldown > 0) {
      this.playerSwingCooldown = Math.max(0, this.playerSwingCooldown - dt);
    }
    if (this.playerFlinchTimer > 0) {
      this.playerFlinchTimer = Math.max(0, this.playerFlinchTimer - dt);
    }
  }

  private tryStartPlayerSwing(type: SwingType, power: number): void {
    if (this.playerSwingCooldown > 0) return;
    this.playerSwingType = type;
    this.playerSwingPower = power;
    this.playerSwingDuration = type === 'upper' ? 0.34 : 0.26;
    this.playerSwingTimer = this.playerSwingDuration;
    this.playerSwingActive = type === 'upper' ? 0.24 : 0.21;
    this.playerSwingCooldown = type === 'upper' ? 0.36 : 0.32;
    this.playerSwingHitUsed = false;

    this.audio.playSwing(type, power);
    this.showSwingArc('player', type, power);

    // Check immediate hit on the first frame so tight timing feels razor-sharp
    if (this.haneActive && this.haneLastHitter === 'cpu') {
      this.checkPlayerHit();
    }
  }

  private showSwingArc(side: Side, type: SwingType, power: number): void {
    const isUpper = type === 'upper';
    if (side === 'player') {
      const sp = this.playerSwingArcSprite;
      sp.setTexture(isUpper ? 'swing_arc_upper_tex' : 'swing_arc_side_tex');
      sp.setFlipX(false);
      this.playerArcType = type;
      this.playerArcMaxTimer = isUpper ? 0.28 : 0.22;
      this.playerArcTimer = this.playerArcMaxTimer;
      this.playerArcBaseScale = (isUpper ? 0.86 : 1.0) + power * 0.32;
      this.playerArcStartX = this.playerX + (isUpper ? 54 : 52);
      this.playerArcStartY = GROUND_Y - (isUpper ? 102 : 118);

      sp.setPosition(this.playerArcStartX, this.playerArcStartY);
      sp.setScale(isUpper ? this.playerArcBaseScale * 0.78 : this.playerArcBaseScale);
      sp.setRotation(isUpper ? 0.34 : 0);
      const tint =
        power >= 0.92
          ? isUpper
            ? 0x7ef6ff
            : 0xffc83b
          : isUpper
            ? 0x7ce8ff
            : 0xffe17d;
      sp.setTint(tint);
      sp.setAlpha(0.96);
      sp.setVisible(true);

      if (isUpper) {
        this.spawnScoopArcSparks(this.playerX + 34, GROUND_Y - 72, 1, tint, power);
      }
    } else {
      const sp = this.cpuSwingArcSprite;
      sp.setTexture(isUpper ? 'swing_arc_upper_tex' : 'swing_arc_side_tex');
      sp.setFlipX(true);
      this.cpuArcType = type;
      this.cpuArcMaxTimer = isUpper ? 0.28 : 0.18;
      this.cpuArcTimer = this.cpuArcMaxTimer;
      this.cpuArcBaseScale = isUpper ? 0.84 : 1.0;
      this.cpuArcStartX = this.cpuX - (isUpper ? 54 : 52);
      this.cpuArcStartY = GROUND_Y - (isUpper ? 102 : 118);

      sp.setPosition(this.cpuArcStartX, this.cpuArcStartY);
      sp.setScale(isUpper ? this.cpuArcBaseScale * 0.78 : this.cpuArcBaseScale);
      sp.setRotation(isUpper ? -0.34 : 0);
      const tint = isUpper ? 0xb4dcff : 0xd0b8ff;
      sp.setTint(tint);
      sp.setAlpha(0.92);
      sp.setVisible(true);

      if (isUpper) {
        this.spawnScoopArcSparks(this.cpuX - 34, GROUND_Y - 72, -1, tint, 0.2);
      }
    }
  }

  private spawnScoopArcSparks(
    originX: number,
    originY: number,
    dir: 1 | -1,
    tint: number,
    power: number
  ): void {
    const count = power >= 0.5 ? 5 : 3;
    for (let i = 0; i < count; i++) {
      const b = this.acquireBurst();
      if (!b) break;
      const frac = i / Math.max(1, count - 1);
      // Sample along a low-to-high scooping curve in front of the character
      const angle = Phaser.Math.Linear(Math.PI * 0.48, -Math.PI * 0.34, frac);
      const r = 56 + frac * 34;
      const sx = originX + Math.cos(angle) * r * dir;
      const sy = originY + Math.sin(angle) * r;

      b.active = true;
      b.vx = dir * Phaser.Math.FloatBetween(55, 130);
      b.vy = Phaser.Math.FloatBetween(-260, -150) - power * 70;
      b.gravity = 120;
      b.life = 0;
      b.maxLife = 0.28 + frac * 0.1;
      b.startScale = 0.55 + power * 0.35;
      b.sprite.setTexture('spark_tex');
      b.sprite.setTint(tint);
      b.sprite.setPosition(sx, sy);
      b.sprite.setScale(b.startScale);
      b.sprite.setAlpha(0.92);
      b.sprite.setVisible(true);
    }
  }

  private updateSwingArcs(dt: number): void {
    if (this.playerArcTimer > 0) {
      this.playerArcTimer = Math.max(0, this.playerArcTimer - dt);
      const p = 1 - this.playerArcTimer / Math.max(this.playerArcMaxTimer, 0.01);
      if (this.playerArcType === 'upper') {
        const easeOut = 1 - (1 - p) * (1 - p);
        this.playerSwingArcSprite.setPosition(
          this.playerArcStartX + easeOut * 16,
          this.playerArcStartY - easeOut * 46
        );
        this.playerSwingArcSprite.setRotation(Phaser.Math.Linear(0.34, -0.22, easeOut));
        this.playerSwingArcSprite.setScale(
          this.playerArcBaseScale * Phaser.Math.Linear(0.78, 1.12, easeOut)
        );
        const alpha = p < 0.2 ? Phaser.Math.Linear(0.45, 0.98, p / 0.2) : (1 - (p - 0.2) / 0.8) * 0.98;
        this.playerSwingArcSprite.setAlpha(Math.max(0, alpha));
      } else {
        this.playerSwingArcSprite.setAlpha(1 - p);
      }
      if (this.playerArcTimer <= 0) {
        this.playerSwingArcSprite.setVisible(false);
      }
    }
    if (this.cpuArcTimer > 0) {
      this.cpuArcTimer = Math.max(0, this.cpuArcTimer - dt);
      const p = 1 - this.cpuArcTimer / Math.max(this.cpuArcMaxTimer, 0.01);
      if (this.cpuArcType === 'upper') {
        const easeOut = 1 - (1 - p) * (1 - p);
        this.cpuSwingArcSprite.setPosition(
          this.cpuArcStartX - easeOut * 16,
          this.cpuArcStartY - easeOut * 46
        );
        this.cpuSwingArcSprite.setRotation(Phaser.Math.Linear(-0.34, 0.22, easeOut));
        this.cpuSwingArcSprite.setScale(
          this.cpuArcBaseScale * Phaser.Math.Linear(0.78, 1.12, easeOut)
        );
        const alpha = p < 0.2 ? Phaser.Math.Linear(0.45, 0.94, p / 0.2) : (1 - (p - 0.2) / 0.8) * 0.94;
        this.cpuSwingArcSprite.setAlpha(Math.max(0, alpha));
      } else {
        this.cpuSwingArcSprite.setAlpha(1 - p);
      }
      if (this.cpuArcTimer <= 0) {
        this.cpuSwingArcSprite.setVisible(false);
      }
    }
  }

  private checkPlayerHit(): void {
    const isUpper = this.playerSwingType === 'upper';
    // Upper scoop has a lower, more generous pickup zone for low shuttles
    const strikeX = this.playerX + (isUpper ? 54 : 60);
    const strikeY = GROUND_Y - (isUpper ? 84 : 116);
    const maxRange = isUpper ? 148 : 132;
    const dx = this.haneX - strikeX;
    const dy = this.haneY - strikeY;
    const dist = Math.hypot(dx, dy);

    if (dist > maxRange) return;

    this.playerSwingHitUsed = true;
    const power = this.playerSwingPower;
    const isMaxCharge = power >= 0.92;
    const isCharged = power >= 0.25;
    const isPerfect = isUpper
      ? dist < 74
      : dist < 62 && this.haneY < GROUND_Y - 56;
    const quality: HitQuality = isPerfect || isMaxCharge ? 'perfect' : 'good';

    this.rally += 1;
    this.haneLastHitter = 'player';
    this.haneIsPower = isMaxCharge || (isCharged && isPerfect);
    this.haneIsSmash = !isUpper && (isPerfect || isCharged);
    this.haneIsLob = isUpper;

    const rallyBoost = Math.min(this.rally * 14, 160);
    const cpuFrontThreshold = CPU_HOME_X - 40;
    const dropTargetY = GROUND_Y - 56;
    const driveTargetY = GROUND_Y - 76;

    if (isUpper) {
      // Underhand scoop lob: soaring high arc that drops steeply into front, mid, or deep court
      const lobZone: 'front' | 'mid' | 'deep' = isCharged
        ? this.cpuX >= cpuFrontThreshold
          ? 'front'
          : 'deep'
        : Math.random() < 0.55
          ? 'front'
          : Math.random() < 0.72
            ? 'mid'
            : 'deep';
      const targetCpuX = this.pickCourtZoneX('cpu', lobZone);
      // Higher gravity + realistic shuttlecock drag creates a towering arc that drops steeply at targetCpuX
      this.haneGravityMult = isMaxCharge
        ? 1.56
        : Phaser.Math.Linear(1.44, 1.54, power);
      this.haneDragMult =
        lobZone === 'front'
          ? Phaser.Math.Linear(1.55, 1.15, power)
          : lobZone === 'mid'
            ? Phaser.Math.Linear(1.25, 0.88, power)
            : Phaser.Math.Linear(0.85, 0.52, power);
      const baseFlight =
        lobZone === 'front'
          ? Phaser.Math.Linear(1.46, 1.32, power)
          : isMaxCharge
            ? 1.34
            : Phaser.Math.Linear(1.50, 1.36, power);
      const flightTime = Phaser.Math.Clamp(baseFlight - rallyBoost * 0.0006, 1.18, 1.54);
      const vel = this.solveBallisticVelocity(
        this.haneX,
        this.haneY,
        targetCpuX,
        dropTargetY,
        flightTime,
        this.haneGravityMult,
        this.haneDragMult
      );
      // Keep vx and vy strictly coupled so the lob lands accurately in the chosen front/mid/deep zone
      this.haneVx = vel.vx;
      this.haneVy = vel.vy;

      if (isMaxCharge) {
        this.hitStopTimer = 0.068;
        this.shakeMaxTimer = 0.2;
        this.shakeTimer = 0.2;
        this.shakeIntensity = 10.5;
        this.triggerImpactRing(this.haneX, this.haneY, 0x7ef6ff, 2.3, true);
        this.spawnWindStreaks(this.haneX, this.haneY, this.haneVx, this.haneVy, 0x8ef4ff, 8);
        this.spawnCallout(this.haneX, this.haneY - 52, '天空パワーロブ！', '#8ef4ff', 32);
      } else if (isCharged) {
        this.hitStopTimer = 0.04;
        this.shakeMaxTimer = 0.13;
        this.shakeTimer = 0.13;
        this.shakeIntensity = 6.0;
        this.triggerImpactRing(this.haneX, this.haneY, 0xa8f0ff, 1.65, false);
        this.spawnWindStreaks(this.haneX, this.haneY, this.haneVx, this.haneVy, 0xa8f0ff, 4);
        this.spawnCallout(this.haneX, this.haneY - 46, '高ロブ！', '#a8f0ff', 27);
      } else {
        this.spawnCallout(this.haneX, this.haneY - 40, 'すくい上げ！', '#d6f7ff', 24);
      }
    } else if (isMaxCharge) {
      // Blazing MAX-charge laser smash: ultra-high initial speed & low, razor-straight trajectory!
      const targetCpuX =
        this.cpuX >= cpuFrontThreshold
          ? Phaser.Math.Between(CPU_MIN_X + 60, CPU_MIN_X + 260)
          : Phaser.Math.Between(CPU_MAX_X - 240, CPU_MAX_X - 30);
      this.haneGravityMult = 0.24;
      this.haneDragMult = 0.16;
      const flightTime = Phaser.Math.Clamp(0.49 - rallyBoost * 0.0005, 0.39, 0.51);
      const vel = this.solveBallisticVelocity(
        this.haneX,
        this.haneY,
        targetCpuX,
        GROUND_Y - 110,
        flightTime,
        this.haneGravityMult,
        this.haneDragMult
      );
      this.haneVx = Math.max(vel.vx, 1750);
      this.haneVy = Phaser.Math.Clamp(vel.vy, -110, 45);
      this.hitStopTimer = 0.09;
      this.shakeMaxTimer = 0.26;
      this.shakeTimer = 0.26;
      this.shakeIntensity = 16;
      this.triggerImpactRing(this.haneX, this.haneY, 0xffd24d, 2.8, true);
      this.spawnWindStreaks(this.haneX, this.haneY, this.haneVx, this.haneVy, 0xffe46b, 10);
      this.spawnCallout(this.haneX, this.haneY - 54, '渾身の一撃！', '#ffdf4d', 36);
    } else if (isPerfect || isCharged) {
      // Fast, sharp drive targeting open front or deep court opposite Sumire
      const driveZone: 'front' | 'deep' =
        this.cpuX >= cpuFrontThreshold
          ? Math.random() < 0.72
            ? 'front'
            : 'deep'
          : Math.random() < 0.32
            ? 'front'
            : 'deep';
      const targetCpuX = this.pickCourtZoneX('cpu', driveZone);
      this.haneGravityMult =
        driveZone === 'front'
          ? Phaser.Math.Linear(1.02, 0.72, power)
          : isCharged
            ? Phaser.Math.Linear(0.84, 0.44, power)
            : 0.88;
      this.haneDragMult =
        driveZone === 'front'
          ? Phaser.Math.Linear(1.48, 0.95, power)
          : isCharged
            ? Phaser.Math.Linear(0.88, 0.44, power)
            : 0.86;
      const baseFlight =
        driveZone === 'front'
          ? Phaser.Math.Linear(0.94, 0.68, power)
          : isCharged
            ? Phaser.Math.Linear(0.92, 0.62, power)
            : 0.90;
      const flightTime = Phaser.Math.Clamp(baseFlight - rallyBoost * 0.0008, 0.54, 0.96);
      const vel = this.solveBallisticVelocity(
        this.haneX,
        this.haneY,
        targetCpuX,
        driveZone === 'front' ? dropTargetY : driveTargetY,
        flightTime,
        this.haneGravityMult,
        this.haneDragMult
      );
      this.haneVx = vel.vx;
      this.haneVy = vel.vy;
      this.hitStopTimer = 0.05 + power * 0.025;
      this.shakeMaxTimer = 0.17;
      this.shakeTimer = 0.17;
      this.shakeIntensity = 8.5 + power * 5;
      this.triggerImpactRing(this.haneX, this.haneY, 0xffd966, 1.75 + power * 0.55, isCharged);
      this.spawnWindStreaks(this.haneX, this.haneY, this.haneVx, this.haneVy, 0xffe885, isCharged ? 6 : 3);
      this.spawnCallout(
        this.haneX,
        this.haneY - 48,
        isCharged ? '強打！' : '会心！',
        '#ffe45e',
        30
      );
    } else {
      // Steady crisp return with rich front / mid / deep court distribution
      const frontChance = this.playerX > PLAYER_HOME_X + 80 || this.cpuX > CPU_HOME_X + 40 ? 0.52 : 0.40;
      const roll = Math.random();
      const zone: 'front' | 'mid' | 'deep' =
        roll < frontChance ? 'front' : roll < frontChance + 0.35 ? 'mid' : 'deep';
      const targetCpuX = this.pickCourtZoneX('cpu', zone);
      this.haneGravityMult = zone === 'front' ? 1.08 : zone === 'mid' ? 1.02 : 0.96;
      this.haneDragMult = zone === 'front' ? 1.55 : zone === 'mid' ? 1.15 : 0.85;
      const baseFlight = zone === 'front' ? 1.12 : zone === 'mid' ? 1.14 : 1.16;
      const flightTime = Phaser.Math.Clamp(baseFlight - rallyBoost * 0.0009, 0.88, 1.20);
      const vel = this.solveBallisticVelocity(
        this.haneX,
        this.haneY,
        targetCpuX,
        dropTargetY,
        flightTime,
        this.haneGravityMult,
        this.haneDragMult
      );
      this.haneVx = vel.vx;
      this.haneVy = vel.vy;
      this.spawnCallout(this.haneX, this.haneY - 38, 'カーン！', '#fff5dc', 24);
    }

    this.haneWindEmitTimer = 0;
    this.audio.playHit(quality, power);
    this.spawnHitBurst(this.haneX, this.haneY, quality === 'perfect', isMaxCharge);
    this.updateHudTexts();
    this.planCpuReturn();

    if (navigator.vibrate) {
      navigator.vibrate(isMaxCharge ? 35 : quality === 'perfect' ? 20 : 10);
    }
  }

  private planCpuReturn(): void {
    if (this.haneVx <= 10) {
      this.cpuTargetX = CPU_HOME_X;
      return;
    }

    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    const g = HANE_GRAVITY * this.haneGravityMult;
    const d = HANE_AIR_DRAG_X * this.haneDragMult;

    // Forward integration using the shot's exact gravity & drag multipliers
    let simX = this.haneX;
    let simY = this.haneY;
    let simVx = this.haneVx;
    let simVy = this.haneVy;
    const step = 1 / 60;
    for (let i = 0; i < 240; i++) {
      simVx *= Math.max(0, 1 - d * step);
      simVy += g * step;
      simX += simVx * step;
      simY += simVy * step;
      if (simVy > 0 && simY >= GROUND_Y - 96) {
        break;
      }
      if (simX >= CPU_MAX_X - 40 && simY >= GROUND_Y - 180) {
        break;
      }
    }

    const roundScale = (this.round - 1) * 0.015;
    const powerBonus = this.haneIsPower ? 0.16 : 0;
    const smashBonus = this.haneIsSmash ? cfg.smashMissBonus : 0;
    const lobBonus = this.haneIsLob ? cfg.lobMissBonus : 0;
    const rallyFatigue = this.rally * 0.022;

    const missChance = Phaser.Math.Clamp(
      cfg.baseMissChance + smashBonus + lobBonus + powerBonus + rallyFatigue - roundScale,
      0.02,
      0.78
    );

    const missOffset = this.difficulty === 'hard' ? 92 : 110;
    this.cpuMissBias =
      Math.random() < missChance
        ? Math.random() < 0.5
          ? -missOffset
          : missOffset
        : Phaser.Math.Between(-cfg.aimJitter, cfg.aimJitter);

    const extraDelay = (this.haneIsPower ? 0.08 : 0) + (this.haneIsLob ? 0.05 : 0);
    this.cpuReactionDelay =
      Phaser.Math.FloatBetween(cfg.reactionMin, cfg.reactionMax) +
      extraDelay +
      Math.min(this.rally * 0.003, 0.03);

    this.cpuTargetX = Phaser.Math.Clamp(simX + 54 + this.cpuMissBias, CPU_MIN_X, CPU_MAX_X);
  }

  private updateCpuAI(dt: number): void {
    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    if (this.cpuReactionDelay > 0) {
      this.cpuReactionDelay = Math.max(0, this.cpuReactionDelay - dt);
    }

    const desiredX =
      this.haneActive && this.haneLastHitter === 'player' && this.cpuReactionDelay <= 0
        ? this.cpuTargetX
        : CPU_HOME_X;

    const cpuSpeed = cfg.cpuBaseSpeed + (this.round - 1) * cfg.cpuRoundSpeedStep;
    const prevX = this.cpuX;
    const diff = desiredX - this.cpuX;
    if (Math.abs(diff) > 6) {
      this.cpuX += Math.sign(diff) * Math.min(Math.abs(diff), cpuSpeed * dt);
    }
    this.cpuX = Phaser.Math.Clamp(this.cpuX, CPU_MIN_X, CPU_MAX_X);
    this.cpuPrevVx = this.cpuVx;
    this.cpuVx = (this.cpuX - prevX) / Math.max(dt, 0.001);

    this.cpuDustTimer = Math.max(0, this.cpuDustTimer - dt);
    const cpuSpeedAbs = Math.abs(this.cpuVx);
    const cpuReversed = this.cpuPrevVx * this.cpuVx < -25000;
    if ((cpuReversed || cpuSpeedAbs > 310) && this.cpuDustTimer <= 0) {
      this.cpuDustTimer = cpuReversed ? 0.12 : 0.2;
      this.spawnDustPuff(this.cpuX, GROUND_Y + 2, -Math.sign(this.cpuVx));
    }

    if (this.haneActive && this.haneLastHitter === 'player' && this.cpuSwingCooldown <= 0) {
      const strikeX = this.cpuX - 60;
      const strikeY = GROUND_Y - 116;
      const dist = Math.hypot(this.haneX - strikeX, this.haneY - strikeY);
      // Allow CPU to swing at flat high-speed drives too (haneVy may be near 0)
      if (dist < 108 && this.haneVy > -160) {
        const useUpper =
          this.haneY > GROUND_Y - 96 ||
          (this.haneX > CPU_HOME_X + 120 && Math.random() < 0.25);
        this.cpuSwingType = useUpper ? 'upper' : 'normal';
        this.cpuSwingDuration = useUpper ? 0.34 : 0.26;
        this.cpuSwingTimer = this.cpuSwingDuration;
        this.cpuSwingActive = useUpper ? 0.22 : 0.18;
        this.cpuSwingCooldown = this.difficulty === 'hard' ? 0.34 : 0.4;
        this.cpuSwingHitUsed = false;
        this.audio.playSwing(this.cpuSwingType, 0);
        this.showSwingArc('cpu', this.cpuSwingType, 0);
      }
    }
  }

  private updateCpuSwing(dt: number): void {
    const cfg = DIFFICULTY_CONFIGS[this.difficulty];
    if (this.cpuSwingTimer > 0) {
      this.cpuSwingTimer = Math.max(0, this.cpuSwingTimer - dt);
    }
    if (this.cpuSwingActive > 0) {
      this.cpuSwingActive = Math.max(0, this.cpuSwingActive - dt);
      if (!this.cpuSwingHitUsed && this.haneActive && this.haneLastHitter === 'player') {
        const isUpper = this.cpuSwingType === 'upper';
        const strikeX = this.cpuX - (isUpper ? 54 : 60);
        const strikeY = GROUND_Y - (isUpper ? 88 : 116);
        const dist = Math.hypot(this.haneX - strikeX, this.haneY - strikeY);
        if (dist < (isUpper ? 124 : 114)) {
          this.cpuSwingHitUsed = true;
          const isPerfect = !isUpper && dist < 54 && Math.random() < cfg.smashRate;
          this.rally += 1;
          this.haneLastHitter = 'cpu';
          this.haneIsSmash = isPerfect;
          this.haneIsPower = false;
          this.haneIsLob = isUpper;

          const playerMidX = PLAYER_HOME_X + 20;
          let zone: 'front' | 'mid' | 'deep';
          if (this.difficulty === 'hard' && isPerfect) {
            zone = this.playerX < playerMidX ? 'front' : 'deep';
          } else if (this.difficulty === 'easy') {
            const roll = Math.random();
            zone = roll < 0.38 ? 'front' : roll < 0.78 ? 'mid' : 'deep';
          } else {
            // Bias toward front drops when the player camps deep, creating genuine front-back court play
            const frontWeight = this.playerX < PLAYER_HOME_X - 40 ? 0.52 : 0.38;
            const roll = Math.random();
            zone = roll < frontWeight ? 'front' : roll < frontWeight + 0.32 ? 'mid' : 'deep';
          }

          const targetPlayerX = this.pickCourtZoneX('player', zone);
          const dropTargetY = GROUND_Y - 56;
          const driveTargetY = GROUND_Y - 74;

          if (isUpper) {
            // High arc that slows horizontally and drops cleanly into front, mid, or deep player court
            this.haneGravityMult = zone === 'front' ? 1.50 : 1.44;
            this.haneDragMult = zone === 'front' ? 1.55 : zone === 'mid' ? 1.22 : 0.88;
            const rallyBoost = Math.min(this.rally * 8, 90);
            const flightTime = Phaser.Math.Clamp(
              (zone === 'front' ? 1.42 : 1.46) * cfg.returnFlightMult - rallyBoost * 0.0007,
              1.18,
              1.60
            );
            const vel = this.solveBallisticVelocity(
              this.haneX,
              this.haneY,
              targetPlayerX,
              dropTargetY,
              flightTime,
              this.haneGravityMult,
              this.haneDragMult
            );
            this.haneVx = vel.vx;
            this.haneVy = vel.vy;

            this.audio.playHit('good');
            this.spawnHitBurst(this.haneX, this.haneY, false, false);
            this.spawnCallout(this.haneX, this.haneY - 40, 'すくい上げ！', '#c8e8ff', 23);
          } else {
            this.haneGravityMult = isPerfect
              ? zone === 'front'
                ? 0.96
                : 0.78
              : zone === 'front'
                ? 1.08
                : zone === 'mid'
                  ? 1.02
                  : 0.96;
            this.haneDragMult = isPerfect
              ? zone === 'front'
                ? 1.38
                : 0.78
              : zone === 'front'
                ? 1.58
                : zone === 'mid'
                  ? 1.16
                  : 0.85;
            const rallyBoost = Math.min(this.rally * 10, 110);
            const baseFlight =
              (isPerfect
                ? zone === 'front'
                  ? 0.94
                  : 0.90
                : zone === 'front'
                  ? 1.14
                  : 1.18) * cfg.returnFlightMult;
            const flightTime = Phaser.Math.Clamp(baseFlight - rallyBoost * 0.0009, 0.76, 1.38);
            const vel = this.solveBallisticVelocity(
              this.haneX,
              this.haneY,
              targetPlayerX,
              isPerfect && zone !== 'front' ? driveTargetY : dropTargetY,
              flightTime,
              this.haneGravityMult,
              this.haneDragMult
            );
            this.haneVx = vel.vx;
            this.haneVy = vel.vy;

            this.audio.playHit(isPerfect ? 'perfect' : 'good');
            this.spawnHitBurst(this.haneX, this.haneY, isPerfect, false);
            this.spawnCallout(
              this.haneX,
              this.haneY - 40,
              isPerfect ? '鋭い！' : 'ポン！',
              isPerfect ? '#d4b8ff' : '#fff5dc',
              isPerfect ? 26 : 22
            );
          }
          this.updateHudTexts();
        }
      }
    }
    if (this.cpuSwingCooldown > 0) {
      this.cpuSwingCooldown = Math.max(0, this.cpuSwingCooldown - dt);
    }
    if (this.cpuFlinchTimer > 0) {
      this.cpuFlinchTimer = Math.max(0, this.cpuFlinchTimer - dt);
    }
  }

  private updateHane(dt: number): void {
    if (!this.haneActive) return;

    const drag = HANE_AIR_DRAG_X * this.haneDragMult;
    const gravity = HANE_GRAVITY * this.haneGravityMult;
    this.haneVx *= Math.max(0, 1 - drag * dt);
    this.haneVy += gravity * dt;
    this.haneX += this.haneVx * dt;
    this.haneY += this.haneVy * dt;

    if (this.haneX < 75) {
      this.haneX = 75;
      this.haneVx = Math.abs(this.haneVx) * 0.48;
    } else if (this.haneX > WORLD_W - 75) {
      this.haneX = WORLD_W - 75;
      this.haneVx = -Math.abs(this.haneVx) * 0.48;
    }

    const angle = Math.atan2(this.haneVy, this.haneVx) - Math.PI / 2;
    this.haneSprite.setPosition(this.haneX, this.haneY);
    this.haneSprite.setRotation(angle);

    // Subtle speed stretch on blazing power drives
    const speed = Math.hypot(this.haneVx, this.haneVy);
    if (this.haneIsPower && !this.haneIsLob && speed > 1100) {
      this.haneSprite.setScale(0.21, 0.29);
    } else {
      this.haneSprite.setScale(0.24, 0.24);
    }

    const heightRatio = Phaser.Math.Clamp((GROUND_Y - this.haneY) / 480, 0, 1);
    this.haneShadow.setPosition(this.haneX, GROUND_Y + 4);
    this.haneShadow.setScale(1 - heightRatio * 0.52);
    this.haneShadow.setAlpha(0.42 - heightRatio * 0.24);

    // Emit periodic wind-cut streaks & festive trail sparks while a blazing shot or hot rally flies
    if (this.haneIsPower || (this.haneIsSmash && speed > 1000) || this.rally >= 6) {
      this.haneWindEmitTimer -= dt;
      if (this.haneWindEmitTimer <= 0) {
        this.haneWindEmitTimer = this.haneIsPower ? 0.032 : 0.065;
        this.spawnWindStreaks(
          this.haneX,
          this.haneY,
          this.haneVx,
          this.haneVy,
          this.haneIsLob ? 0x8ef4ff : this.rally >= 8 ? 0xff7058 : 0xffe46b,
          1
        );
        if (this.haneIsPower || this.rally >= 6) {
          const b = this.acquireBurst();
          if (b) {
            const usePetal = this.rally >= 6 && Math.random() < 0.45;
            b.active = true;
            b.vx = -this.haneVx * 0.08 + Phaser.Math.FloatBetween(-40, 40);
            b.vy = -this.haneVy * 0.08 + Phaser.Math.FloatBetween(-40, 40);
            b.gravity = usePetal ? 60 : 0;
            b.life = 0;
            b.maxLife = 0.28;
            b.startScale = usePetal ? 0.55 : 0.48;
            b.rotSpeed = usePetal ? 5 : 0;
            b.sprite.setTexture(usePetal ? 'petal_tex' : 'spark_tex');
            b.sprite.setTint(
              usePetal ? 0xffb8d0 : this.haneIsLob ? 0x7ef6ff : 0xffd24d
            );
            b.sprite.setPosition(this.haneX, this.haneY);
            b.sprite.setScale(b.startScale);
            b.sprite.setAlpha(0.85);
            b.sprite.setVisible(true);
          }
        }
      }
    }

    // Pure GPU sprite trail + shuttlecock afterimages (zero per-frame Graphics tessellation)
    const maxTrail = this.haneIsPower ? TRAIL_POOL_SIZE : this.haneIsSmash || this.rally >= 6 ? 15 : 9;
    this.haneTrailPoints.push({ x: this.haneX, y: this.haneY, rot: angle });
    while (this.haneTrailPoints.length > maxTrail) {
      this.haneTrailPoints.shift();
    }

    const trailTint = this.haneIsPower
      ? this.haneIsLob
        ? 0x6ceeff
        : 0xff6b24
      : this.haneIsLob
        ? 0x7ce8ff
        : this.haneIsSmash
          ? 0xffe26a
          : this.rally >= 6
            ? 0xff9ec4
            : 0xfff5e0;
    const len = this.haneTrailPoints.length;
    for (let i = 0; i < TRAIL_POOL_SIZE; i++) {
      const dot = this.haneTrailSprites[i];
      if (i < len - 1) {
        const pt = this.haneTrailPoints[i];
        const t = (i + 1) / len;
        dot.setVisible(true);
        dot.setPosition(pt.x, pt.y);
        dot.setTint(trailTint);
        dot.setScale((this.haneIsPower ? 0.88 : this.haneIsSmash ? 0.58 : 0.36) * t);
        dot.setAlpha(t * (this.haneIsPower ? 0.86 : this.haneIsSmash ? 0.62 : 0.36));
      } else {
        dot.setVisible(false);
      }
    }

    // Shuttlecock afterimage ghosts on charged & smash shots
    const showGhosts = (this.haneIsPower || this.haneIsSmash) && len >= 4;
    for (let g = 0; g < GHOST_POOL_SIZE; g++) {
      const ghost = this.haneGhostSprites[g];
      if (showGhosts) {
        const idx = len - 1 - (g + 1) * (this.haneIsPower ? 2 : 3);
        if (idx >= 0) {
          const pt = this.haneTrailPoints[idx];
          const fade = 1 - (g + 1) / (GHOST_POOL_SIZE + 1);
          ghost.setVisible(true);
          ghost.setPosition(pt.x, pt.y);
          ghost.setRotation(pt.rot);
          ghost.setScale(0.24 * (0.92 - g * 0.06));
          ghost.setTint(this.haneIsLob ? 0x7ceeff : 0xffcc44);
          ghost.setAlpha(fade * (this.haneIsPower ? 0.62 : 0.36));
        } else {
          ghost.setVisible(false);
        }
      } else {
        ghost.setVisible(false);
      }
    }

    // Pre-baked GPU timing ring sprite
    if (this.haneLastHitter === 'cpu' && this.haneX < CENTER_X + 80) {
      const dist = Math.hypot(this.haneX - (this.playerX + 60), this.haneY - (GROUND_Y - 116));
      if (dist < 155) {
        const inSweet = dist < 60 && this.haneY < GROUND_Y - 56;
        this.timingRingSprite.setVisible(true);
        this.timingRingSprite.setPosition(this.haneX, this.haneY);
        this.timingRingSprite.setScale(inSweet ? 0.64 : 0.52);
        this.timingRingSprite.setTint(inSweet ? 0xffe14d : 0xffffff);
        this.timingRingSprite.setAlpha(inSweet ? 0.92 : 0.55);
      } else {
        this.timingRingSprite.setVisible(false);
      }
    } else {
      this.timingRingSprite.setVisible(false);
    }

    // Ground impact -> point scored
    if (this.haneY >= GROUND_Y - 12) {
      this.haneY = GROUND_Y - 12;
      this.haneSprite.setPosition(this.haneX, this.haneY);
      const loser: Side = this.haneX < CENTER_X ? 'player' : 'cpu';
      this.finishRound(loser);
    }
  }

  private syncCharacterSprites(): void {
    let py = GROUND_Y;
    let sx = 0.66;
    let sy = 0.66;
    let rot = 0;

    if (this.playerFlinchTimer > 0) {
      this.setCharacterPose(this.playerSprite, 'player_akane', 3);
      this.playerSprite.clearTint();
    } else if (this.playerSwingTimer > 0) {
      this.playerSprite.clearTint();
      const t = 1 - this.playerSwingTimer / Math.max(this.playerSwingDuration, 0.01);
      if (this.playerSwingType === 'upper') {
        // Dedicated 2-stage underhand scoop-up motion:
        // Phase 1 (t < 0.24): low crouch preparatory pose with paddle dropped low behind
        // Phase 2 (t >= 0.24): sweeping upward follow-through with arm/hagoita raised high & sleeve billowing
        if (t < 0.24) {
          const p = t / 0.24;
          this.setCharacterPose(this.playerSprite, 'player_akane_scoop', 0);
          py = GROUND_Y + (1 - p) * 5;
          rot = 0.05 * (1 - p);
          sx = 0.66 + (1 - p) * 0.02;
          sy = 0.66 - (1 - p) * 0.03;
        } else {
          const f = (t - 0.24) / 0.76;
          this.setCharacterPose(this.playerSprite, 'player_akane_scoop', 1);
          const lift = Math.sin(Math.min(1, f * 1.15) * Math.PI);
          py = GROUND_Y - lift * (12 + this.playerSwingPower * 8);
          rot = Phaser.Math.Linear(0.06, -0.07, Math.min(1, f * 1.5)) * (1 - f * 0.45);
          sx = 0.66 - lift * 0.02;
          sy = 0.66 + lift * (0.045 + this.playerSwingPower * 0.025);
        }
      } else {
        // Crisp horizontal forward swing with power lean
        this.setCharacterPose(this.playerSprite, 'player_akane', 2);
        const punch = Math.sin(t * Math.PI);
        rot = punch * (0.07 + this.playerSwingPower * 0.08);
        sx = 0.66 + punch * 0.04;
        sy = 0.66 - punch * 0.02;
      }
    } else if (this.isCharging && this.chargeTime >= 0.06) {
      // Coiled wind-up stance while charging
      const ratio = this.chargeTime / MAX_CHARGE_TIME;
      const isUpper = this.chargeType === 'upper';
      if (isUpper) {
        // Hold the dedicated low-crouch scoop preparatory pose while charging an upward lob
        this.setCharacterPose(this.playerSprite, 'player_akane_scoop', 0);
        py = GROUND_Y + 6 * ratio;
        sx = 0.66 + ratio * 0.03;
        sy = 0.66 - ratio * 0.045;
        rot = 0.06 * ratio;
      } else {
        this.setCharacterPose(this.playerSprite, 'player_akane', 0);
        py = GROUND_Y + 4 * ratio;
        sx = 0.66 + ratio * 0.045;
        sy = 0.66 - ratio * 0.055;
        rot = -0.09 * ratio;
      }
      const jitterX = ratio >= 0.92 ? Math.sin(this.elapsedTime * 55) * 2.5 : 0;
      this.playerSprite.setPosition(this.playerX + jitterX, py);
      if (ratio >= 0.92) {
        const flash = Math.sin(this.elapsedTime * 26) > 0;
        this.playerSprite.setTint(flash ? (isUpper ? 0xb8f4ff : 0xfff0a8) : 0xffffff);
      } else {
        this.playerSprite.clearTint();
      }
      this.playerSprite.setScale(sx, sy);
      this.playerSprite.setRotation(rot);
      this.playerShadow.setPosition(this.playerX, GROUND_Y + 4);
      this.syncCpuSprite();
      return;
    } else if (Math.abs(this.playerVx) > 45) {
      this.setCharacterPose(this.playerSprite, 'player_akane', 1);
      this.playerSprite.clearTint();
    } else {
      this.setCharacterPose(this.playerSprite, 'player_akane', 0);
      this.playerSprite.clearTint();
    }

    this.playerSprite.setPosition(this.playerX, py);
    this.playerSprite.setScale(sx, sy);
    this.playerSprite.setRotation(rot);
    this.playerShadow.setPosition(this.playerX, GROUND_Y + 4);

    this.syncCpuSprite();
  }

  private syncCpuSprite(): void {
    let cy = GROUND_Y;
    let sx = 0.66;
    let sy = 0.66;
    let rot = 0;

    if (this.cpuFlinchTimer > 0) {
      this.setCharacterPose(this.cpuSprite, 'cpu_sumire', 3);
    } else if (this.cpuSwingTimer > 0) {
      if (this.cpuSwingType === 'upper') {
        const t = 1 - this.cpuSwingTimer / Math.max(this.cpuSwingDuration, 0.01);
        if (t < 0.24) {
          const p = t / 0.24;
          this.setCharacterPose(this.cpuSprite, 'cpu_sumire_scoop', 0);
          cy = GROUND_Y + (1 - p) * 5;
          rot = -0.05 * (1 - p);
          sx = 0.66 + (1 - p) * 0.02;
          sy = 0.66 - (1 - p) * 0.03;
        } else {
          const f = (t - 0.24) / 0.76;
          this.setCharacterPose(this.cpuSprite, 'cpu_sumire_scoop', 1);
          const lift = Math.sin(Math.min(1, f * 1.15) * Math.PI);
          cy = GROUND_Y - lift * 12;
          rot = Phaser.Math.Linear(-0.06, 0.07, Math.min(1, f * 1.5)) * (1 - f * 0.45);
          sx = 0.66 - lift * 0.02;
          sy = 0.66 + lift * 0.045;
        }
      } else {
        this.setCharacterPose(this.cpuSprite, 'cpu_sumire', 2);
      }
    } else if (Math.abs(this.cpuVx) > 45) {
      this.setCharacterPose(this.cpuSprite, 'cpu_sumire', 1);
    } else {
      this.setCharacterPose(this.cpuSprite, 'cpu_sumire', 0);
    }

    this.cpuSprite.setPosition(this.cpuX, cy);
    this.cpuSprite.setScale(sx, sy);
    this.cpuSprite.setRotation(rot);
    this.cpuShadow.setPosition(this.cpuX, GROUND_Y + 4);
    this.syncCharacterFaceInk();
  }

  public finishRound(loser: Side): void {
    if (this.screen !== 'playing') return;

    this.haneActive = false;
    this.timingRingSprite.setVisible(false);
    this.clearHaneTrail();
    this.cancelCharge();
    this.audio.playMiss();
    this.audio.playInkSplash();
    this.triggerInkSplash(this.haneX, GROUND_Y - 10);
    this.shakeMaxTimer = 0.16;
    this.shakeTimer = 0.16;
    this.shakeIntensity = 7.5;

    if (loser === 'player') {
      this.cpuScore += 1;
      this.playerFlinchTimer = 1.5;
      this.setCharacterPose(this.playerSprite, 'player_akane', 3);
      this.playerSprite.setRotation(0);
      this.playerSprite.setScale(0.66);
      this.nextServer = 'player';
    } else {
      this.playerScore += 1;
      this.cpuFlinchTimer = 1.5;
      this.setCharacterPose(this.cpuSprite, 'cpu_sumire', 3);
      this.cpuSprite.setRotation(0);
      this.cpuSprite.setScale(0.66);
      this.nextServer = 'cpu';
    }
    this.syncCharacterFaceInk();

    const list = loser === 'player' ? this.playerScribbles : this.cpuScribbles;
    const scribbleInfo = SCRIBBLE_CATALOG[list.length % SCRIBBLE_CATALOG.length];

    this.penaltyLoser = loser;
    this.penaltyScribble = scribbleInfo;
    this.penaltyTimer = 0;
    this.penaltyBrushPlayed = false;
    this.penaltyDone = false;
    this.penaltyOldInkDirty = true;
    this.penaltyNewInkFinished = false;

    this.updateHudTexts();
    this.setScreen('penalty');
    this.rebuildPenaltyOverlay(this.scale.width, this.scale.height);

    const loserName = loser === 'player' ? 'あかね' : 'すみれ';
    this.penaltyDescText.setText(`${loserName}の顔に「${scribbleInfo.label}」！`);
    this.renderPenaltyInkState();
  }

  private renderPenaltyInkState(): void {
    const cx = this.scale.width / 2;
    const cy = this.penaltyPortraitY;
    const faceCenterY = cy + this.penaltyPortraitSize * 0.02;
    const faceRad = this.penaltyPortraitSize * 0.21;

    // Only draw existing scribbles once when entering penalty or on resize!
    if (this.penaltyOldInkDirty) {
      this.penaltyOldInkDirty = false;
      const existing = this.penaltyLoser === 'player' ? this.playerScribbles : this.cpuScribbles;
      this.penaltyOldInkGfx.clear();
      drawAllScribbles(this.penaltyOldInkGfx, existing, cx, faceCenterY, faceRad);
    }

    if (this.penaltyNewInkFinished) return;

    const drawProgress = Phaser.Math.Clamp((this.penaltyTimer - 0.25) / 1.1, 0, 1);
    this.penaltyNewInkGfx.clear();
    if (drawProgress > 0) {
      const tip = drawScribble(
        this.penaltyNewInkGfx,
        this.penaltyScribble.type,
        cx,
        faceCenterY,
        faceRad,
        drawProgress
      );
      this.penaltyBrush.setVisible(drawProgress < 1);
      this.penaltyBrush.setPosition(tip.x, tip.y);
      this.penaltyBrush.setRotation(Math.sin(this.penaltyTimer * 28) * 0.14);
      if (drawProgress >= 1) {
        this.penaltyNewInkFinished = true;
      }
    } else {
      const intro = Phaser.Math.Clamp(this.penaltyTimer / 0.25, 0, 1);
      this.penaltyBrush.setVisible(true);
      this.penaltyBrush.setPosition(
        Phaser.Math.Linear(cx + 150, cx + 10, intro),
        Phaser.Math.Linear(cy - 120, faceCenterY, intro)
      );
      this.penaltyBrush.setRotation(-0.2);
    }
  }

  private updatePenaltyAnimation(dt: number, skipPressed: boolean): void {
    this.penaltyTimer += dt;

    if (!this.penaltyBrushPlayed && this.penaltyTimer >= 0.25) {
      this.penaltyBrushPlayed = true;
      this.audio.playInkBrush();
    }

    this.renderPenaltyInkState();

    // Animate snappy ink-splash stamp right as the scribble completes
    if (this.penaltyStampSplash && this.penaltyStampSplash.visible) {
      const elapsed = Math.max(0, this.penaltyTimer - 1.4);
      const t = Phaser.Math.Clamp(elapsed / 0.35, 0, 1);
      this.penaltyStampSplash.setScale(Phaser.Math.Linear(0.7, 1.55, t));
      this.penaltyStampSplash.setAlpha(Math.max(0, (1 - t) * 0.52));
      if (t >= 1) this.penaltyStampSplash.setVisible(false);
    }

    if (!this.penaltyDone && this.penaltyTimer >= 1.4) {
      this.penaltyDone = true;
      const list = this.penaltyLoser === 'player' ? this.playerScribbles : this.cpuScribbles;
      list.push(this.penaltyScribble.type);
      this.refreshHudInk();
      this.refreshCharacterFaceInk();
      this.penaltyContinueText.setVisible(true);
      this.audio.playInkSplash();
      if (this.penaltyStampSplash) {
        this.penaltyStampSplash.setVisible(true);
        this.penaltyStampSplash.setScale(0.7);
        this.penaltyStampSplash.setAlpha(0.55);
      }
      this.shakeMaxTimer = 0.14;
      this.shakeTimer = 0.14;
      this.shakeIntensity = 6;
    }

    if (this.penaltyDone && (this.penaltyTimer >= 2.65 || skipPressed)) {
      this.advanceAfterPenalty();
    }
  }

  private advanceAfterPenalty(): void {
    if (this.round >= MAX_ROUNDS) {
      this.beginMatchCelebration();
      return;
    }

    this.round += 1;
    this.setScreen('playing');
    this.beginRound();
  }

  /** Helper for deterministic verification of any 0..5 win outcome & fortune calligraphy */
  public forceMatchEnd(playerWins: number): void {
    const wins = Phaser.Math.Clamp(Math.round(playerWins), 0, MAX_ROUNDS);
    const losses = MAX_ROUNDS - wins;
    this.round = MAX_ROUNDS;
    this.playerScore = wins;
    this.cpuScore = losses;
    this.playerScribbles = [];
    for (let i = 0; i < losses; i++) {
      this.playerScribbles.push(SCRIBBLE_CATALOG[i % SCRIBBLE_CATALOG.length].type);
    }
    this.cpuScribbles = [];
    for (let i = 0; i < wins; i++) {
      this.cpuScribbles.push(SCRIBBLE_CATALOG[i % SCRIBBLE_CATALOG.length].type);
    }
    this.updateHudTexts();
    this.refreshHudInk();
    this.refreshCharacterFaceInk();
    this.beginMatchCelebration();
  }

  private acquireBurst(): BurstParticle | null {
    for (let i = 0; i < this.burstPool.length; i++) {
      if (!this.burstPool[i].active) return this.burstPool[i];
    }
    return null;
  }

  private spawnDustPuff(x: number, y: number, dirX: number): void {
    const count = dirX === 0 ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const b = this.acquireBurst();
      if (!b) break;
      const spreadX = dirX === 0 ? Phaser.Math.FloatBetween(-90, 90) : dirX * Phaser.Math.FloatBetween(35, 95);
      b.active = true;
      b.vx = spreadX + Phaser.Math.FloatBetween(-18, 18);
      b.vy = Phaser.Math.FloatBetween(-58, -22);
      b.gravity = 90;
      b.life = 0;
      b.maxLife = Phaser.Math.FloatBetween(0.28, 0.42);
      b.startScale = Phaser.Math.FloatBetween(0.45, 0.72);
      b.rotSpeed = Phaser.Math.FloatBetween(-2.2, 2.2);
      b.sprite.setTexture('dust_puff_tex');
      b.sprite.setTint(0xf8e7cc);
      b.sprite.setPosition(x + Phaser.Math.FloatBetween(-14, 14), y);
      b.sprite.setScale(b.startScale);
      b.sprite.setAlpha(0.68);
      b.sprite.setVisible(true);
    }
  }

  private spawnCelebrationBurst(x: number, y: number, count: number, festive: boolean): void {
    for (let i = 0; i < count; i++) {
      const b = this.acquireBurst();
      if (!b) break;
      const a = (i / Math.max(1, count)) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.25, 0.25);
      const spd = Phaser.Math.FloatBetween(110, 320);
      b.active = true;
      b.vx = Math.cos(a) * spd;
      b.vy = Math.sin(a) * spd - 110;
      b.gravity = festive ? 260 : 380;
      b.life = 0;
      b.maxLife = Phaser.Math.FloatBetween(0.55, 0.95);
      b.startScale = Phaser.Math.FloatBetween(0.65, 1.15);
      b.rotSpeed = Phaser.Math.FloatBetween(-5, 5);
      if (festive) {
        const roll = i % 3;
        if (roll === 0) {
          b.sprite.setTexture('confetti_tex');
          b.sprite.setTint(CONFETTI_COLORS[i % CONFETTI_COLORS.length]);
        } else if (roll === 1) {
          b.sprite.setTexture('petal_tex');
          b.sprite.setTint(0xffbfd4);
        } else {
          b.sprite.setTexture('spark_tex');
          b.sprite.setTint(0xffe46b);
        }
      } else {
        b.sprite.setTexture(i % 2 === 0 ? 'ink_drop_tex' : 'spark_tex');
        b.sprite.setTint(i % 2 === 0 ? 0x161214 : 0xd93848);
      }
      b.sprite.setPosition(x, y);
      b.sprite.setScale(b.startScale);
      b.sprite.setAlpha(0.95);
      b.sprite.setVisible(true);
    }
  }

  private spawnChargeSpark(x: number, y: number, tint: number): void {
    const b = this.acquireBurst();
    if (!b) return;
    b.active = true;
    b.vx = Phaser.Math.FloatBetween(-30, 30);
    b.vy = Phaser.Math.FloatBetween(-130, -70);
    b.gravity = -40;
    b.life = 0;
    b.maxLife = 0.32;
    b.startScale = 0.65;
    b.rotSpeed = 0;
    b.sprite.setTexture('spark_tex');
    b.sprite.setTint(tint);
    b.sprite.setPosition(x, y);
    b.sprite.setScale(b.startScale);
    b.sprite.setAlpha(0.95);
    b.sprite.setVisible(true);
  }

  private spawnHitBurst(x: number, y: number, isPerfect: boolean, isMaxPower: boolean): void {
    const count = isMaxPower ? 22 : isPerfect ? 14 : 7;
    for (let i = 0; i < count; i++) {
      const b = this.acquireBurst();
      if (!b) break;
      const a = (i / count) * Math.PI * 2 + Phaser.Math.FloatBetween(-0.2, 0.2);
      const spd = Phaser.Math.FloatBetween(
        isMaxPower ? 185 : isPerfect ? 145 : 85,
        isMaxPower ? 410 : isPerfect ? 315 : 195
      );
      const useInk = isMaxPower && i % 4 === 0;
      const usePetal = !useInk && i % 3 === 1;
      const key = useInk ? 'ink_drop_tex' : usePetal ? 'petal_tex' : 'spark_tex';
      b.active = true;
      b.vx = Math.cos(a) * spd;
      b.vy = Math.sin(a) * spd - 45;
      b.gravity = usePetal ? 160 : 340;
      b.life = 0;
      b.maxLife = isMaxPower ? 0.54 : isPerfect ? 0.44 : 0.35;
      b.startScale = isMaxPower ? 1.2 : isPerfect ? 0.96 : 0.72;
      b.rotSpeed = usePetal ? Phaser.Math.FloatBetween(-6, 6) : 0;
      b.sprite.setTexture(key);
      if (useInk) {
        b.sprite.clearTint();
      } else if (isMaxPower && this.haneIsLob) {
        b.sprite.setTint(0x7eeeff);
      } else if (isMaxPower && !usePetal) {
        b.sprite.setTint(i % 2 === 0 ? 0xffd24d : 0xff5a36);
      } else {
        b.sprite.clearTint();
      }
      b.sprite.setPosition(x, y);
      b.sprite.setScale(b.startScale);
      b.sprite.setAlpha(1);
      b.sprite.setVisible(true);
    }
  }

  private spawnCallout(x: number, y: number, label: string, color: string, size: number): void {
    let slot: FloatingCallout | null = null;
    for (let i = 0; i < this.calloutPool.length; i++) {
      if (!this.calloutPool[i].active) {
        slot = this.calloutPool[i];
        break;
      }
    }
    if (!slot) {
      slot = this.calloutPool[0];
    }
    slot.active = true;
    slot.vy = -68;
    slot.life = 0;
    slot.maxLife = 0.68;
    slot.text.setText(label);
    slot.text.setFontSize(`${size}px`);
    slot.text.setColor(color);
    slot.text.setPosition(x, y);
    slot.text.setAlpha(1);
    slot.text.setVisible(true);
  }

  private triggerImpactRing(
    x: number,
    y: number,
    tint: number,
    maxScale: number,
    doubleRing = false
  ): void {
    this.impactRingMaxTimer = 0.28;
    this.impactRingTimer = this.impactRingMaxTimer;
    this.impactRingMaxScale = maxScale;
    this.impactRingSprite.setPosition(x, y);
    this.impactRingSprite.setTint(tint);
    this.impactRingSprite.setScale(0.35);
    this.impactRingSprite.setAlpha(0.95);
    this.impactRingSprite.setVisible(true);

    if (doubleRing) {
      this.impactRing2MaxTimer = 0.38;
      this.impactRing2Timer = this.impactRing2MaxTimer;
      this.impactRing2MaxScale = maxScale * 1.32;
      this.impactRing2Sprite.setPosition(x, y);
      this.impactRing2Sprite.setTint(0xfff5d6);
      this.impactRing2Sprite.setScale(0.2);
      this.impactRing2Sprite.setAlpha(0.82);
      this.impactRing2Sprite.setVisible(true);

      this.impactFlashTimer = 0.14;
      this.impactFlashSprite.setPosition(x, y);
      this.impactFlashSprite.setTint(tint);
      this.impactFlashSprite.setScale(1.1);
      this.impactFlashSprite.setAlpha(0.85);
      this.impactFlashSprite.setVisible(true);
    }
  }

  private updateImpactRing(dt: number): void {
    if (this.impactRingTimer > 0) {
      this.impactRingTimer = Math.max(0, this.impactRingTimer - dt);
      const t = 1 - this.impactRingTimer / Math.max(this.impactRingMaxTimer, 0.01);
      const ease = 1 - (1 - t) * (1 - t);
      this.impactRingSprite.setScale(Phaser.Math.Linear(0.35, this.impactRingMaxScale, ease));
      this.impactRingSprite.setAlpha(1 - t);
      if (this.impactRingTimer <= 0) {
        this.impactRingSprite.setVisible(false);
      }
    }
    if (this.impactRing2Timer > 0) {
      this.impactRing2Timer = Math.max(0, this.impactRing2Timer - dt);
      const t = 1 - this.impactRing2Timer / Math.max(this.impactRing2MaxTimer, 0.01);
      const ease = 1 - (1 - t) * (1 - t);
      this.impactRing2Sprite.setScale(Phaser.Math.Linear(0.2, this.impactRing2MaxScale, ease));
      this.impactRing2Sprite.setAlpha((1 - t) * 0.8);
      if (this.impactRing2Timer <= 0) {
        this.impactRing2Sprite.setVisible(false);
      }
    }
    if (this.impactFlashTimer > 0) {
      this.impactFlashTimer = Math.max(0, this.impactFlashTimer - dt);
      const ratio = this.impactFlashTimer / 0.14;
      this.impactFlashSprite.setScale(0.75 + (1 - ratio) * 0.75);
      this.impactFlashSprite.setAlpha(ratio * 0.85);
      if (this.impactFlashTimer <= 0) {
        this.impactFlashSprite.setVisible(false);
      }
    }
  }

  private triggerInkSplash(x: number, y: number): void {
    this.inkSplashTimer = 0.42;
    this.inkSplashSprite.setPosition(x, y);
    this.inkSplashSprite.setRotation(Phaser.Math.FloatBetween(0, Math.PI * 2));
    this.inkSplashSprite.setScale(0.5);
    this.inkSplashSprite.setAlpha(0.92);
    this.inkSplashSprite.setVisible(true);
    for (let i = 0; i < 8; i++) {
      const b = this.acquireBurst();
      if (!b) break;
      const ang = Phaser.Math.FloatBetween(-Math.PI * 0.92, -Math.PI * 0.08);
      const spd = Phaser.Math.FloatBetween(90, 240);
      b.active = true;
      b.vx = Math.cos(ang) * spd;
      b.vy = Math.sin(ang) * spd;
      b.gravity = 420;
      b.life = 0;
      b.maxLife = 0.42;
      b.startScale = Phaser.Math.FloatBetween(0.55, 0.95);
      b.rotSpeed = 0;
      b.sprite.setTexture('ink_drop_tex');
      b.sprite.clearTint();
      b.sprite.setPosition(x, y);
      b.sprite.setScale(b.startScale);
      b.sprite.setAlpha(0.92);
      b.sprite.setVisible(true);
    }
  }

  private updateInkSplash(dt: number): void {
    if (this.inkSplashTimer <= 0) return;
    this.inkSplashTimer = Math.max(0, this.inkSplashTimer - dt);
    const t = 1 - this.inkSplashTimer / 0.42;
    this.inkSplashSprite.setScale(Phaser.Math.Linear(0.5, 1.35, 1 - (1 - t) * (1 - t)));
    this.inkSplashSprite.setAlpha((1 - t) * 0.85);
    if (this.inkSplashTimer <= 0) {
      this.inkSplashSprite.setVisible(false);
    }
  }

  private acquireWindStreak(): WindStreak | null {
    for (let i = 0; i < this.windPool.length; i++) {
      if (!this.windPool[i].active) return this.windPool[i];
    }
    return null;
  }

  private spawnWindStreaks(
    x: number,
    y: number,
    vx: number,
    vy: number,
    tint: number,
    count: number
  ): void {
    const baseAngle = Math.atan2(vy, vx);
    const cos = Math.cos(baseAngle);
    const sin = Math.sin(baseAngle);
    for (let i = 0; i < count; i++) {
      const w = this.acquireWindStreak();
      if (!w) break;
      const spread = (Math.random() - 0.5) * 0.22;
      const ang = baseAngle + spread;
      const perp = (Math.random() - 0.5) * (count > 1 ? 66 : 36);
      const back = Phaser.Math.FloatBetween(8, count > 1 ? 52 : 28);
      const spd = Phaser.Math.FloatBetween(260, 620);

      w.active = true;
      w.vx = -Math.cos(ang) * spd;
      w.vy = -Math.sin(ang) * spd;
      w.life = 0;
      w.maxLife = Phaser.Math.FloatBetween(0.16, 0.28);
      w.startScaleX = Phaser.Math.FloatBetween(0.75, 1.55);
      w.startScaleY = Phaser.Math.FloatBetween(0.45, 0.95);

      w.sprite.setPosition(x - cos * back - sin * perp, y - sin * back + cos * perp);
      w.sprite.setRotation(ang);
      w.sprite.setTint(tint);
      w.sprite.setScale(w.startScaleX, w.startScaleY);
      w.sprite.setAlpha(0.88);
      w.sprite.setVisible(true);
    }
  }

  private updateWindStreaks(dt: number): void {
    for (let i = 0; i < this.windPool.length; i++) {
      const w = this.windPool[i];
      if (!w.active) continue;
      w.life += dt;
      w.sprite.x += w.vx * dt;
      w.sprite.y += w.vy * dt;
      const t = w.life / w.maxLife;
      w.sprite.setScale(w.startScaleX * (1 + t * 0.45), w.startScaleY * (1 - t * 0.75));
      w.sprite.setAlpha((1 - t) * 0.88);
      if (w.life >= w.maxLife) {
        w.active = false;
        w.sprite.setVisible(false);
      }
    }
  }

  private updatePetals(dt: number): void {
    for (let i = 0; i < this.petals.length; i++) {
      const p = this.petals[i];
      p.swayPhase += dt * 2.1;
      p.sprite.x += (p.vx + Math.sin(p.swayPhase) * 18) * dt;
      p.sprite.y += p.vy * dt;
      p.sprite.rotation += p.rotSpeed * dt;
      if (p.sprite.y > WORLD_H + 20) {
        p.sprite.y = -20;
        p.sprite.x = Phaser.Math.Between(0, WORLD_W + 120);
      }
      if (p.sprite.x < -30) {
        p.sprite.x = WORLD_W + 25;
      }
    }
    for (let i = 0; i < this.fgPetals.length; i++) {
      const p = this.fgPetals[i];
      p.swayPhase += dt * 2.6;
      p.sprite.x += (p.vx + Math.sin(p.swayPhase) * 28) * dt;
      p.sprite.y += p.vy * dt;
      p.sprite.rotation += p.rotSpeed * dt;
      if (p.sprite.y > WORLD_H + 40) {
        p.sprite.y = -30;
        p.sprite.x = Phaser.Math.Between(-200, WORLD_W + 240);
      }
      if (p.sprite.x < -260) {
        p.sprite.x = WORLD_W + 240;
      }
    }
  }

  private updateCallouts(dt: number): void {
    for (let i = 0; i < this.calloutPool.length; i++) {
      const c = this.calloutPool[i];
      if (!c.active) continue;
      c.life += dt;
      c.text.y += c.vy * dt;
      const t = c.life / c.maxLife;
      c.text.setAlpha(1 - t * t);
      if (c.life >= c.maxLife) {
        c.active = false;
        c.text.setVisible(false);
      }
    }
  }

  private updateBursts(dt: number): void {
    for (let i = 0; i < this.burstPool.length; i++) {
      const b = this.burstPool[i];
      if (!b.active) continue;
      b.life += dt;
      b.vy += b.gravity * dt;
      b.sprite.x += b.vx * dt;
      b.sprite.y += b.vy * dt;
      if (b.rotSpeed !== 0) {
        b.sprite.rotation += b.rotSpeed * dt;
      }
      const t = b.life / b.maxLife;
      b.sprite.setScale(b.startScale * (1 - t * 0.8));
      b.sprite.setAlpha(1 - t);
      if (b.life >= b.maxLife) {
        b.active = false;
        b.sprite.setVisible(false);
      }
    }
  }

  private getStateSnapshot(): GameStateSnapshot {
    return {
      screen: this.screen,
      difficulty: this.difficulty,
      score: this.playerScore,
      cpuScore: this.cpuScore,
      round: this.round,
      maxRounds: MAX_ROUNDS,
      rally: this.rally,
      lives: Math.max(0, MAX_ROUNDS - this.cpuScore),
      cameraX: Math.round(this.camX),
      inputMode: this.inputMgr ? this.inputMgr.getMode() : 'mouse',
      fortuneRank: getFortuneForWins(this.playerScore).rank,
      playerScribbles: [...this.playerScribbles],
      cpuScribbles: [...this.cpuScribbles],
      player: {
        x: Math.round(this.playerX),
        y: GROUND_Y,
        swinging: this.playerSwingTimer > 0,
        swingType: this.playerSwingType,
        charging: this.isCharging,
        chargeRatio: this.isCharging
          ? Number(Phaser.Math.Clamp(this.chargeTime / MAX_CHARGE_TIME, 0, 1).toFixed(2))
          : 0,
      },
      cpu: {
        x: Math.round(this.cpuX),
        y: GROUND_Y,
        swinging: this.cpuSwingTimer > 0,
      },
      hane: {
        x: Math.round(this.haneX),
        y: Math.round(this.haneY),
        vx: Math.round(this.haneVx),
        vy: Math.round(this.haneVy),
        active: this.haneActive,
      },
    };
  }

  private registerWindowHandle(): void {
    const self = this;
    window.game = {
      get state(): GameStateSnapshot {
        return self.getStateSnapshot();
      },
      sim(seconds: number): void {
        const steps = Math.max(1, Math.round(seconds * 60));
        const dt = seconds / steps;
        for (let i = 0; i < steps; i++) {
          self.stepSimulation(dt);
        }
      },
      pause(): void {
        self.paused = true;
      },
      resume(): void {
        self.paused = false;
      },
      startMatch(): void {
        self.startMatch();
      },
      setDifficulty(diff: Difficulty): void {
        self.setDifficulty(diff);
      },
      forceRoundEnd(loser: Side): void {
        self.finishRound(loser);
      },
      forceMatchEnd(playerWins: number): void {
        self.forceMatchEnd(playerWins);
      },
    };
  }
}
