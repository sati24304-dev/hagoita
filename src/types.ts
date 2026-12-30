export type GameScreen = 'title' | 'playing' | 'penalty' | 'celebration' | 'gameover';
export type Side = 'player' | 'cpu';
export type InputMode = 'mouse' | 'keyboard' | 'touch' | 'gamepad';
export type HitQuality = 'perfect' | 'good';
export type Difficulty = 'easy' | 'normal' | 'hard';
export type SwingType = 'normal' | 'upper';

export type FortuneRank = '大吉' | '中吉' | '小吉' | '吉' | '末吉' | '大凶';

export interface DifficultyConfig {
  id: Difficulty;
  label: string;
  desc: string;
  cpuBaseSpeed: number;
  cpuRoundSpeedStep: number;
  reactionMin: number;
  reactionMax: number;
  baseMissChance: number;
  smashMissBonus: number;
  lobMissBonus: number;
  aimJitter: number;
  smashRate: number;
  returnFlightMult: number;
}

export const DIFFICULTY_CONFIGS: Record<Difficulty, DifficultyConfig> = {
  easy: {
    id: 'easy',
    label: 'かんたん',
    desc: 'のんびりラリー向け',
    cpuBaseSpeed: 360,
    cpuRoundSpeedStep: 20,
    reactionMin: 0.16,
    reactionMax: 0.30,
    baseMissChance: 0.22,
    smashMissBonus: 0.32,
    lobMissBonus: 0.18,
    aimJitter: 46,
    smashRate: 0.12,
    returnFlightMult: 1.12,
  },
  normal: {
    id: 'normal',
    label: 'ふつう',
    desc: 'ほどよい真剣勝負',
    cpuBaseSpeed: 490,
    cpuRoundSpeedStep: 32,
    reactionMin: 0.08,
    reactionMax: 0.19,
    baseMissChance: 0.09,
    smashMissBonus: 0.24,
    lobMissBonus: 0.15,
    aimJitter: 28,
    smashRate: 0.34,
    returnFlightMult: 1.0,
  },
  hard: {
    id: 'hard',
    label: 'むずかしい',
    desc: '手ごわい達人すみれ',
    cpuBaseSpeed: 640,
    cpuRoundSpeedStep: 42,
    reactionMin: 0.02,
    reactionMax: 0.09,
    baseMissChance: 0.03,
    smashMissBonus: 0.16,
    lobMissBonus: 0.12,
    aimJitter: 14,
    smashRate: 0.60,
    returnFlightMult: 0.89,
  },
};

export const DIFFICULTY_ORDER: readonly Difficulty[] = ['easy', 'normal', 'hard'] as const;

export type ScribbleType =
  | 'cheeks'
  | 'mustache'
  | 'glasses'
  | 'eyebrows'
  | 'x_mark';

export interface ScribbleInfo {
  type: ScribbleType;
  label: string;
}

export const SCRIBBLE_CATALOG: readonly ScribbleInfo[] = [
  { type: 'cheeks', label: 'ほっぺぐるぐる' },
  { type: 'mustache', label: 'くるりんヒゲ' },
  { type: 'glasses', label: 'まるメガネ' },
  { type: 'eyebrows', label: 'げじげじ太まゆ' },
  { type: 'x_mark', label: 'おでこに「×」印' },
] as const;

export interface GameStateSnapshot {
  screen: GameScreen;
  difficulty: Difficulty;
  score: number;
  cpuScore: number;
  round: number;
  maxRounds: number;
  rally: number;
  lives: number;
  cameraX: number;
  inputMode: InputMode;
  fortuneRank: FortuneRank;
  playerScribbles: ScribbleType[];
  cpuScribbles: ScribbleType[];
  player: {
    x: number;
    y: number;
    swinging: boolean;
    swingType: SwingType;
    charging: boolean;
    chargeRatio: number;
  };
  cpu: { x: number; y: number; swinging: boolean };
  hane: { x: number; y: number; vx: number; vy: number; active: boolean };
}

export interface GameHandle {
  state: GameStateSnapshot;
  sim(seconds: number): void;
  pause(): void;
  resume(): void;
  startMatch(): void;
  setDifficulty?(diff: Difficulty): void;
  forceRoundEnd?(loser: Side): void;
  forceMatchEnd?(playerWins: number): void;
}

declare global {
  interface Window {
    game?: GameHandle;
  }
}
