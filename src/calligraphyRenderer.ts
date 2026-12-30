import Phaser from 'phaser';
import { FortuneRank } from './types';

export interface FortuneInfo {
  wins: number;
  rank: FortuneRank;
  subtitle: string;
  sealChar: string;
  gradTop: string;
  gradMid: string;
  gradBot: string;
  strokeColor: string;
  outlineGlow: string;
  bannerTint: string;
  accentColor: number;
  isLucky: boolean;
}

const FORTUNE_TABLE: readonly FortuneInfo[] = [
  {
    wins: 0,
    rank: '大凶',
    subtitle: '墨まみれ！ここから運気大逆転！',
    sealChar: '墨',
    gradTop: '#2c222a',
    gradMid: '#6e1626',
    gradBot: '#c92a3e',
    strokeColor: '#120b0e',
    outlineGlow: '#ff6b7a',
    bannerTint: '#2b1822',
    accentColor: 0xd93848,
    isLucky: false,
  },
  {
    wins: 1,
    rank: '末吉',
    subtitle: '墨もまた一興！伸びしろ十分！',
    sealChar: '運',
    gradTop: '#6c34a8',
    gradMid: '#b056d1',
    gradBot: '#ff96c5',
    strokeColor: '#2d1047',
    outlineGlow: '#ffe0f0',
    bannerTint: '#f7ecff',
    accentColor: 0xc26ce6,
    isLucky: false,
  },
  {
    wins: 2,
    rank: '吉',
    subtitle: 'あと一歩！次の一打で運気上昇！',
    sealChar: '運',
    gradTop: '#1f49a6',
    gradMid: '#4888e8',
    gradBot: '#ffd266',
    strokeColor: '#102454',
    outlineGlow: '#e8f4ff',
    bannerTint: '#eef5ff',
    accentColor: 0x5c9eff,
    isLucky: false,
  },
  {
    wins: 3,
    rank: '小吉',
    subtitle: '接戦を制す！堅実な開運の兆し！',
    sealChar: '福',
    gradTop: '#127a52',
    gradMid: '#3bbf7f',
    gradBot: '#ffe278',
    strokeColor: '#0c3b28',
    outlineGlow: '#e6fff0',
    bannerTint: '#edfff5',
    accentColor: 0x4ad68c,
    isLucky: true,
  },
  {
    wins: 4,
    rank: '中吉',
    subtitle: '見事な腕前！福が舞い込む一年！',
    sealChar: '福',
    gradTop: '#d41e45',
    gradMid: '#ff6685',
    gradBot: '#ffe070',
    strokeColor: '#5c0c1f',
    outlineGlow: '#fff4d6',
    bannerTint: '#fff0f2',
    accentColor: 0xff6b8b,
    isLucky: true,
  },
  {
    wins: 5,
    rank: '大吉',
    subtitle: '五戦全勝！今年一番の最強運！',
    sealChar: '福',
    gradTop: '#ff2414',
    gradMid: '#ff9614',
    gradBot: '#fff078',
    strokeColor: '#660e06',
    outlineGlow: '#fff9d1',
    bannerTint: '#fff7e0',
    accentColor: 0xffd24d,
    isLucky: true,
  },
];

export function getFortuneForWins(wins: number): FortuneInfo {
  const idx = Phaser.Math.Clamp(Math.round(wins), 0, 5);
  return FORTUNE_TABLE[idx];
}

/**
 * Generates (and caches) a rich, colorful Japanese New Year calligraphy (習字・筆文字)
 * plaque texture for the given win count (0..5), complete with dry-brush backdrop,
 * gold leaf flecks, expressive multi-layered brush kanji, ink splatters, and red hanko seal.
 */
export function ensureFortuneCalligraphyTexture(scene: Phaser.Scene, wins: number): string {
  const info = getFortuneForWins(wins);
  const key = `fortune_calligraphy_${info.wins}`;
  if (scene.textures.exists(key)) return key;

  const W = 384;
  const H = 192;
  const canvasTex = scene.textures.createCanvas(key, W, H);
  if (!canvasTex) return key;
  const ctx = canvasTex.getContext();
  ctx.clearRect(0, 0, W, H);

  // Deterministic pseudo-random helper so each fortune looks art-directed every time
  let seed = (info.wins + 1) * 7919 + 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // 1. Expressive horizontal washi-brush ribbon backdrop with dry-brush ends
  ctx.save();
  const isDaikyo = info.wins === 0;
  const padX = 24;
  const padY = 18;
  const rw = W - padX * 2;
  const rh = H - padY * 2;

  // Soft outer glow behind plaque
  const auraGrad = ctx.createRadialGradient(W / 2, H / 2, 16, W / 2, H / 2, W * 0.48);
  auraGrad.addColorStop(0, isDaikyo ? 'rgba(217, 43, 58, 0.35)' : 'rgba(255, 215, 102, 0.42)');
  auraGrad.addColorStop(1, 'rgba(255, 215, 102, 0)');
  ctx.fillStyle = auraGrad;
  ctx.fillRect(0, 0, W, H);

  // Main washi scroll card with rounded corners & gold double border
  const drawRoundedRect = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  };

  drawRoundedRect(padX, padY, rw, rh, 18);
  const bgGrad = ctx.createLinearGradient(padX, padY, padX, padY + rh);
  if (isDaikyo) {
    bgGrad.addColorStop(0, '#2a161c');
    bgGrad.addColorStop(0.5, '#3b1b24');
    bgGrad.addColorStop(1, '#1e0e14');
  } else {
    bgGrad.addColorStop(0, '#fffcf2');
    bgGrad.addColorStop(0.55, info.bannerTint);
    bgGrad.addColorStop(1, '#fae8c8');
  }
  ctx.fillStyle = bgGrad;
  ctx.fill();

  // Subtle decorative horizontal gold/vermilion brush sweep across the washi card
  ctx.save();
  ctx.clip();
  for (let i = 0; i < 6; i++) {
    const sy = padY + 26 + i * 24 + (rand() - 0.5) * 10;
    ctx.strokeStyle = isDaikyo
      ? `rgba(217, 43, 58, ${0.09 + rand() * 0.08})`
      : `rgba(235, 178, 62, ${0.14 + rand() * 0.12})`;
    ctx.lineWidth = 4 + rand() * 10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(padX - 10, sy);
    ctx.bezierCurveTo(W * 0.35, sy - 8, W * 0.65, sy + 8, W - padX + 10, sy - 3);
    ctx.stroke();
  }

  // Gold leaf flecks (金箔) or ink drops (墨飛沫) scattered on the washi paper
  const fleckCount = info.wins >= 4 ? 32 : 20;
  for (let i = 0; i < fleckCount; i++) {
    const fx = padX + 14 + rand() * (rw - 28);
    const fy = padY + 12 + rand() * (rh - 24);
    const fw = 3 + rand() * 7;
    const fh = 2 + rand() * 5;
    ctx.save();
    ctx.translate(fx, fy);
    ctx.rotate(rand() * Math.PI);
    ctx.fillStyle = isDaikyo
      ? i % 3 === 0
        ? 'rgba(220, 50, 70, 0.45)'
        : 'rgba(15, 10, 14, 0.6)'
      : i % 4 === 0
        ? 'rgba(220, 56, 46, 0.28)'
        : `rgba(232, 178, 52, ${0.42 + rand() * 0.38})`;
    ctx.fillRect(-fw / 2, -fh / 2, fw, fh);
    ctx.restore();
  }

  // Subtle decorative New Year sunrise/wave crest behind the calligraphy
  ctx.fillStyle = isDaikyo ? 'rgba(200, 36, 54, 0.16)' : 'rgba(232, 68, 48, 0.11)';
  ctx.beginPath();
  ctx.arc(W / 2, H / 2 + 4, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Outer festive gold & vermilion double frame
  drawRoundedRect(padX, padY, rw, rh, 18);
  ctx.lineWidth = 5;
  ctx.strokeStyle = isDaikyo ? '#a82032' : '#d99e2e';
  ctx.stroke();

  drawRoundedRect(padX + 6, padY + 6, rw - 12, rh - 12, 13);
  ctx.lineWidth = 2;
  ctx.strokeStyle = isDaikyo ? '#ff6b7a' : '#d93829';
  ctx.stroke();

  // Small header tag at top-left ("新春運勢")
  ctx.fillStyle = isDaikyo ? '#ff9ea8' : '#a82419';
  ctx.font = 'bold 14px "Hiragino Mincho ProN", "Yu Mincho", "IPAPGothic", serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('新春おみくじ', padX + 16, padY + 11);

  // 2. Dynamic brush-calligraphy kanji characters (大吉 〜 大凶)
  const chars = [...info.rank];
  const isSingle = chars.length === 1;
  const fontSize = isSingle ? 114 : 104;
  const fontSpec = `900 ${fontSize}px "Hiragino Mincho ProN", "Yu Mincho", "BIZ UDMincho", "IPAPGothic", "WenQuanYi Zen Hei", serif`;

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = fontSpec;

  const charPositions = isSingle
    ? [{ x: W / 2 - 4, y: H / 2 + 6, rot: -0.04, sx: 1.06, sy: 1.04 }]
    : [
        { x: W / 2 - 58, y: H / 2 + 4, rot: -0.07, sx: 1.04, sy: 1.06 },
        { x: W / 2 + 44, y: H / 2 + 9, rot: 0.05, sx: 1.02, sy: 1.02 },
      ];

  // Decorative ink splatters around the calligraphy
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2 + rand() * 0.4;
    const dist = 58 + rand() * 52;
    const sx = W / 2 + Math.cos(ang) * dist * 1.45;
    const sy = H / 2 + Math.sin(ang) * dist * 0.62;
    const sr = 1.8 + rand() * 4.2;
    ctx.fillStyle = isDaikyo ? 'rgba(18, 10, 14, 0.85)' : info.gradTop;
    ctx.globalAlpha = 0.45 + rand() * 0.4;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  chars.forEach((ch, idx) => {
    const pos = charPositions[idx];
    ctx.save();
    ctx.translate(pos.x, pos.y);
    ctx.rotate(pos.rot);
    ctx.scale(pos.sx, pos.sy);

    // Deep sumi drop shadow for tactile brush weight
    ctx.fillStyle = 'rgba(22, 12, 10, 0.42)';
    ctx.fillText(ch, 5, 6);

    // Outer luminous cream/gold halo so colorful strokes pop cleanly
    ctx.lineJoin = 'round';
    ctx.lineWidth = 11;
    ctx.strokeStyle = info.outlineGlow;
    ctx.strokeText(ch, 0, 0);

    // Crisp sumi-ink outline giving calligraphy stroke definition
    ctx.lineWidth = 5.5;
    ctx.strokeStyle = info.strokeColor;
    ctx.strokeText(ch, 0, 0);

    // Rich New Year gradient fill
    const txtGrad = ctx.createLinearGradient(0, -fontSize * 0.52, 0, fontSize * 0.52);
    txtGrad.addColorStop(0, info.gradTop);
    txtGrad.addColorStop(0.52, info.gradMid);
    txtGrad.addColorStop(1, info.gradBot);
    ctx.fillStyle = txtGrad;
    ctx.fillText(ch, 0, 0);

    // Dry-brush bristle texture streaks overlaid lightly across the kanji
    ctx.globalCompositeOperation = 'source-atop';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.22)';
    ctx.lineWidth = 2;
    for (let b = 0; b < 5; b++) {
      const by = -42 + b * 20 + (rand() - 0.5) * 6;
      ctx.beginPath();
      ctx.moveTo(-54, by);
      ctx.lineTo(54, by - 5);
      ctx.stroke();
    }
    ctx.restore();
  });

  // 3. Traditional Vermilion Hanko Seal Stamp (落款) in bottom-right corner
  const sealX = W - padX - 36;
  const sealY = H - padY - 34;
  const sealSize = 40;
  ctx.save();
  ctx.translate(sealX, sealY);
  ctx.rotate(0.11);
  // Slight organic seal border
  ctx.fillStyle = '#c9231b';
  ctx.beginPath();
  ctx.roundRect(-sealSize / 2, -sealSize / 2, sealSize, sealSize, 5);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#ffdf9e';
  ctx.strokeRect(-sealSize / 2 + 3.5, -sealSize / 2 + 3.5, sealSize - 7, sealSize - 7);
  ctx.fillStyle = '#fff9eb';
  ctx.font = 'bold 22px "Hiragino Mincho ProN", "Yu Mincho", "IPAPGothic", serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(info.sealChar, 0, 1);
  ctx.restore();

  ctx.restore();
  canvasTex.refresh();
  return key;
}
