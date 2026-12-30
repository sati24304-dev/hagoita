import Phaser from 'phaser';
import { ScribbleType } from './types';

export interface Point2D {
  x: number;
  y: number;
}

export interface StrokePath {
  points: Point2D[];
  widthRatio: number; // relative to faceRadius
}

/**
 * Generates normalized stroke paths in [-1, 1] face space
 * where (0, 0) is the center of the character's face (bridge of nose / between eyes)
 * and 1.0 is the approximate half-width of the face.
 */
function buildScribblePaths(type: ScribbleType): StrokePath[] {
  const paths: StrokePath[] = [];

  if (type === 'cheeks') {
    // Left and right spiral swirls on cheeks
    const centers: Point2D[] = [
      { x: -0.44, y: 0.24 },
      { x: 0.44, y: 0.24 },
    ];
    for (const c of centers) {
      const pts: Point2D[] = [];
      const steps = 28;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const angle = t * Math.PI * 4.4;
        const r = 0.03 + t * 0.16;
        pts.push({
          x: c.x + Math.cos(angle) * r,
          y: c.y + Math.sin(angle) * r,
        });
      }
      paths.push({ points: pts, widthRatio: 0.065 });
    }
  } else if (type === 'mustache') {
    // Classic curled handlebar mustache under nose
    const leftPts: Point2D[] = [];
    const rightPts: Point2D[] = [];
    const steps = 20;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = -0.02 - t * 0.44;
      const curl = t > 0.72 ? Math.sin(((t - 0.72) / 0.28) * Math.PI) * -0.14 : 0;
      const y = 0.34 + Math.sin(t * Math.PI * 0.85) * 0.07 + curl;
      leftPts.push({ x, y });
    }
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const x = 0.02 + t * 0.44;
      const curl = t > 0.72 ? Math.sin(((t - 0.72) / 0.28) * Math.PI) * -0.14 : 0;
      const y = 0.34 + Math.sin(t * Math.PI * 0.85) * 0.07 + curl;
      rightPts.push({ x, y });
    }
    paths.push({ points: leftPts, widthRatio: 0.095 });
    paths.push({ points: rightPts, widthRatio: 0.095 });
  } else if (type === 'glasses') {
    // Left lens circle, right lens circle, and bridge
    const eyeY = -0.03;
    const eyeOffsetX = 0.31;
    const r = 0.23;
    for (const dir of [-1, 1]) {
      const pts: Point2D[] = [];
      const steps = 26;
      for (let i = 0; i <= steps; i++) {
        const a = (i / steps) * Math.PI * 2;
        pts.push({
          x: dir * eyeOffsetX + Math.cos(a) * r,
          y: eyeY + Math.sin(a) * r * 0.92,
        });
      }
      paths.push({ points: pts, widthRatio: 0.07 });
    }
    // Bridge
    paths.push({
      points: [
        { x: -0.09, y: eyeY - 0.01 },
        { x: 0.0, y: eyeY - 0.04 },
        { x: 0.09, y: eyeY - 0.01 },
      ],
      widthRatio: 0.07,
    });
  } else if (type === 'eyebrows') {
    // Super thick humorous calligraphy eyebrows
    paths.push({
      points: [
        { x: -0.52, y: -0.27 },
        { x: -0.32, y: -0.35 },
        { x: -0.11, y: -0.25 },
      ],
      widthRatio: 0.13,
    });
    paths.push({
      points: [
        { x: 0.11, y: -0.25 },
        { x: 0.32, y: -0.35 },
        { x: 0.52, y: -0.27 },
      ],
      widthRatio: 0.13,
    });
  } else if (type === 'x_mark') {
    // Bold X mark on forehead + playful ink dot on chin
    paths.push({
      points: [
        { x: -0.2, y: -0.66 },
        { x: 0.0, y: -0.52 },
        { x: 0.2, y: -0.38 },
      ],
      widthRatio: 0.11,
    });
    paths.push({
      points: [
        { x: 0.2, y: -0.66 },
        { x: 0.0, y: -0.52 },
        { x: -0.2, y: -0.38 },
      ],
      widthRatio: 0.11,
    });
    // Comedic chin ink spot
    paths.push({
      points: [
        { x: -0.03, y: 0.65 },
        { x: 0.03, y: 0.65 },
      ],
      widthRatio: 0.11,
    });
  }

  return paths;
}

const PATH_CACHE = new Map<ScribbleType, StrokePath[]>();

function getCachedPaths(type: ScribbleType): StrokePath[] {
  let cached = PATH_CACHE.get(type);
  if (!cached) {
    cached = buildScribblePaths(type);
    PATH_CACHE.set(type, cached);
  }
  return cached;
}

/**
 * Draws a single sumi-ink scribble onto a Phaser Graphics object with progress in [0, 1].
 * Returns the world/local coordinates of the active brush tip (for brush animation).
 */
export function drawScribble(
  g: Phaser.GameObjects.Graphics,
  type: ScribbleType,
  centerX: number,
  centerY: number,
  faceRadius: number,
  progress = 1,
  strokeScale = 1
): Point2D {
  const paths = getCachedPaths(type);
  const clamped = Phaser.Math.Clamp(progress, 0, 1);

  // Measure total segment count for smooth multi-stroke progression
  let totalSegs = 0;
  for (const p of paths) {
    totalSegs += Math.max(1, p.points.length - 1);
  }

  const targetSeg = clamped * totalSegs;
  let segAccum = 0;
  let tip: Point2D = { x: centerX, y: centerY };

  for (const stroke of paths) {
    const segCount = Math.max(1, stroke.points.length - 1);
    const localProgress = Phaser.Math.Clamp((targetSeg - segAccum) / segCount, 0, 1);
    segAccum += segCount;

    if (localProgress <= 0) continue;

    const lineWidth = Math.max(1.2, stroke.widthRatio * faceRadius * strokeScale);
    // Rich jet-black sumi ink with subtle warm charcoal depth
    g.lineStyle(lineWidth, 0x161214, 0.94);

    const exactIdx = localProgress * segCount;
    const fullCount = Math.floor(exactIdx);
    const frac = exactIdx - fullCount;

    g.beginPath();
    const p0 = stroke.points[0];
    const startX = centerX + p0.x * faceRadius;
    const startY = centerY + p0.y * faceRadius;
    g.moveTo(startX, startY);
    tip = { x: startX, y: startY };

    for (let i = 1; i <= fullCount && i < stroke.points.length; i++) {
      const px = centerX + stroke.points[i].x * faceRadius;
      const py = centerY + stroke.points[i].y * faceRadius;
      g.lineTo(px, py);
      tip = { x: px, y: py };
    }

    if (frac > 0 && fullCount + 1 < stroke.points.length) {
      const a = stroke.points[fullCount];
      const b = stroke.points[fullCount + 1];
      const ix = centerX + Phaser.Math.Linear(a.x, b.x, frac) * faceRadius;
      const iy = centerY + Phaser.Math.Linear(a.y, b.y, frac) * faceRadius;
      g.lineTo(ix, iy);
      tip = { x: ix, y: iy };
    }

    g.strokePath();

    // Round brush caps at start and active tip so strokes feel painted
    g.fillStyle(0x161214, 0.94);
    g.fillCircle(startX, startY, lineWidth * 0.5);
    g.fillCircle(tip.x, tip.y, lineWidth * 0.48);
  }

  return tip;
}

/**
 * Draws a list of completed scribbles onto a Phaser Graphics object.
 */
export function drawAllScribbles(
  g: Phaser.GameObjects.Graphics,
  scribbles: readonly ScribbleType[],
  centerX: number,
  centerY: number,
  faceRadius: number,
  strokeScale = 1
): void {
  for (const s of scribbles) {
    drawScribble(g, s, centerX, centerY, faceRadius, 1, strokeScale);
  }
}
