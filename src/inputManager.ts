import Phaser from 'phaser';
import { InputMode, SwingType } from './types';

export interface PlayerInputFrame {
  /** Horizontal movement axis in [-1, 1] from keyboard or gamepad */
  moveAxis: number;
  /** Optional target world X from mouse or touch drag */
  targetWorldX: number | null;
  /** Which swing type is currently being held to charge (null if not holding) */
  chargeHoldType: SwingType | null;
  /** Non-null on the frame a swing was released/triggered */
  swingReleaseType: SwingType | null;
  /** True on the frame a confirm/start action was triggered */
  confirmPressed: boolean;
  /** Left/right menu navigation pulse (-1, 0, 1) */
  menuDir: -1 | 0 | 1;
  /** Currently active input modality */
  mode: InputMode;
}

export class MultiInputManager {
  private scene: Phaser.Scene;
  private keys!: {
    left: Phaser.Input.Keyboard.Key;
    right: Phaser.Input.Keyboard.Key;
    a: Phaser.Input.Keyboard.Key;
    d: Phaser.Input.Keyboard.Key;
    space: Phaser.Input.Keyboard.Key;
    enter: Phaser.Input.Keyboard.Key;
    z: Phaser.Input.Keyboard.Key;
    x: Phaser.Input.Keyboard.Key;
    shift: Phaser.Input.Keyboard.Key;
    up: Phaser.Input.Keyboard.Key;
    w: Phaser.Input.Keyboard.Key;
  };

  private mode: InputMode = 'mouse';
  private targetWorldX: number | null = null;

  // Hold/release tracking across all input modalities
  private mouseNormalDown = false;
  private mouseUpperDown = false;
  private kbNormalDown = false;
  private kbUpperDown = false;
  private touchNormalDown = false;
  private touchUpperDown = false;
  private padNormalDown = false;
  private padUpperDown = false;

  private activeHoldType: SwingType | null = null;
  private queuedReleaseType: SwingType | null = null;
  private confirmQueued = false;
  private menuDirQueued: -1 | 0 | 1 = 0;

  // Gamepad previous button state for edge detection
  private prevPadConfirm = false;
  private prevPadMenuDir: -1 | 0 | 1 = 0;

  // Touch drag / swipe tracking
  private activeTouchId: number | null = null;
  private touchStartX = 0;
  private touchStartY = 0;
  private touchMoved = false;
  private touchSwipedUp = false;
  private touchRightZoneId: number | null = null;

  // Callbacks
  private onGesture: () => void;
  private isHudPoint: (screenX: number, screenY: number) => boolean;
  private screenToWorldX: (screenX: number) => number;

  constructor(
    scene: Phaser.Scene,
    onGesture: () => void,
    isHudPoint: (screenX: number, screenY: number) => boolean,
    screenToWorldX: (screenX: number) => number
  ) {
    this.scene = scene;
    this.onGesture = onGesture;
    this.isHudPoint = isHudPoint;
    this.screenToWorldX = screenToWorldX;

    if (window.matchMedia?.('(pointer: coarse)').matches) {
      this.mode = 'touch';
    }

    // Disable browser context menu via Phaser as well
    this.scene.input.mouse?.disableContextMenu();

    this.bindKeyboard();
    this.bindPointer();
  }

  private bindKeyboard(): void {
    const kb = this.scene.input.keyboard;
    if (!kb) return;
    this.keys = {
      left: kb.addKey(Phaser.Input.Keyboard.KeyCodes.LEFT),
      right: kb.addKey(Phaser.Input.Keyboard.KeyCodes.RIGHT),
      a: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      d: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      space: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      enter: kb.addKey(Phaser.Input.Keyboard.KeyCodes.ENTER),
      z: kb.addKey(Phaser.Input.Keyboard.KeyCodes.Z),
      x: kb.addKey(Phaser.Input.Keyboard.KeyCodes.X),
      shift: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SHIFT),
      up: kb.addKey(Phaser.Input.Keyboard.KeyCodes.UP),
      w: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
    };

    kb.on('keydown', (ev: KeyboardEvent) => {
      if (ev.repeat) return;
      this.onGesture();
      const code = ev.code;
      if (code === 'ArrowLeft' || code === 'KeyA') {
        this.mode = 'keyboard';
        this.targetWorldX = null;
        this.menuDirQueued = -1;
      } else if (code === 'ArrowRight' || code === 'KeyD') {
        this.mode = 'keyboard';
        this.targetWorldX = null;
        this.menuDirQueued = 1;
      }

      if (code === 'Space' || code === 'Enter' || code === 'KeyZ') {
        this.mode = 'keyboard';
        this.kbNormalDown = true;
        this.activeHoldType = 'normal';
        this.confirmQueued = true;
      } else if (
        code === 'KeyX' ||
        code === 'ShiftLeft' ||
        code === 'ShiftRight' ||
        code === 'ArrowUp' ||
        code === 'KeyW'
      ) {
        this.mode = 'keyboard';
        this.kbUpperDown = true;
        this.activeHoldType = 'upper';
      }
    });

    kb.on('keyup', (ev: KeyboardEvent) => {
      const code = ev.code;
      if (code === 'Space' || code === 'Enter' || code === 'KeyZ') {
        if (this.kbNormalDown) {
          this.kbNormalDown = false;
          this.releaseHold('normal');
        }
      } else if (
        code === 'KeyX' ||
        code === 'ShiftLeft' ||
        code === 'ShiftRight' ||
        code === 'ArrowUp' ||
        code === 'KeyW'
      ) {
        if (this.kbUpperDown) {
          this.kbUpperDown = false;
          this.releaseHold('upper');
        }
      }
    });
  }

  private bindPointer(): void {
    this.scene.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch) {
        if (this.activeTouchId === p.id && p.isDown) {
          this.mode = 'touch';
          const dx = p.x - this.touchStartX;
          const dy = p.y - this.touchStartY;
          if (Math.hypot(dx, dy) > 14) {
            this.touchMoved = true;
          }
          // Upward swipe triggers an uppercut lob!
          if (!this.touchSwipedUp && dy < -44 && Math.abs(dy) > Math.abs(dx) * 1.15) {
            this.touchSwipedUp = true;
            this.queuedReleaseType = 'upper';
          }
          this.targetWorldX = this.screenToWorldX(p.x);
        }
      } else {
        this.mode = 'mouse';
        this.targetWorldX = this.screenToWorldX(p.x);
      }
    });

    this.scene.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.onGesture();
      if (this.isHudPoint(p.x, p.y)) return;

      if (p.wasTouch) {
        this.mode = 'touch';
        if (p.x < this.scene.scale.width * 0.65) {
          this.activeTouchId = p.id;
          this.touchStartX = p.x;
          this.touchStartY = p.y;
          this.touchMoved = false;
          this.touchSwipedUp = false;
          this.targetWorldX = this.screenToWorldX(p.x);
        } else {
          // Right zone hold-to-charge normal swing
          this.touchRightZoneId = p.id;
          this.touchNormalDown = true;
          this.activeHoldType = 'normal';
        }
      } else {
        this.mode = 'mouse';
        this.targetWorldX = this.screenToWorldX(p.x);
        if (p.rightButtonDown()) {
          this.mouseUpperDown = true;
          this.activeHoldType = 'upper';
        } else if (p.leftButtonDown()) {
          this.mouseNormalDown = true;
          this.activeHoldType = 'normal';
        }
      }
    });

    this.scene.input.on('pointerup', (p: Phaser.Input.Pointer) => {
      if (p.wasTouch) {
        if (this.activeTouchId === p.id) {
          if (!this.touchMoved && !this.touchSwipedUp && !this.isHudPoint(p.x, p.y)) {
            this.queuedReleaseType = 'normal';
          }
          this.activeTouchId = null;
        }
        if (this.touchRightZoneId === p.id) {
          this.touchRightZoneId = null;
          if (this.touchNormalDown) {
            this.touchNormalDown = false;
            this.releaseHold('normal');
          }
        }
      } else {
        // Button 2 = right button, button 0 = left button
        if (p.button === 2 && this.mouseUpperDown) {
          this.mouseUpperDown = false;
          this.releaseHold('upper');
        } else if (p.button === 0 && this.mouseNormalDown) {
          this.mouseNormalDown = false;
          this.releaseHold('normal');
        } else {
          // Fallback if button code wasn't preserved
          if (this.mouseUpperDown && !p.rightButtonDown()) {
            this.mouseUpperDown = false;
            this.releaseHold('upper');
          }
          if (this.mouseNormalDown && !p.leftButtonDown()) {
            this.mouseNormalDown = false;
            this.releaseHold('normal');
          }
        }
      }
    });
  }

  private releaseHold(type: SwingType): void {
    this.queuedReleaseType = type;
    if (this.activeHoldType === type) {
      // Check if the other type is still held
      const other: SwingType = type === 'normal' ? 'upper' : 'normal';
      this.activeHoldType = this.isTypeHeld(other) ? other : null;
    }
  }

  private isTypeHeld(type: SwingType): boolean {
    if (type === 'normal') {
      return this.mouseNormalDown || this.kbNormalDown || this.touchNormalDown || this.padNormalDown;
    }
    return this.mouseUpperDown || this.kbUpperDown || this.touchUpperDown || this.padUpperDown;
  }

  /** Called by dedicated mobile Swing / Upper buttons (supports hold-to-charge & release) */
  startTouchButtonHold(type: SwingType): void {
    this.onGesture();
    this.mode = 'touch';
    if (type === 'normal') {
      this.touchNormalDown = true;
    } else {
      this.touchUpperDown = true;
    }
    this.activeHoldType = type;
  }

  endTouchButtonHold(type: SwingType): void {
    if (type === 'normal' && this.touchNormalDown) {
      this.touchNormalDown = false;
      this.releaseHold('normal');
    } else if (type === 'upper' && this.touchUpperDown) {
      this.touchUpperDown = false;
      this.releaseHold('upper');
    }
  }

  clearHolds(): void {
    this.mouseNormalDown = false;
    this.mouseUpperDown = false;
    this.kbNormalDown = false;
    this.kbUpperDown = false;
    this.touchNormalDown = false;
    this.touchUpperDown = false;
    this.padNormalDown = false;
    this.padUpperDown = false;
    this.activeHoldType = null;
    this.queuedReleaseType = null;
  }

  poll(): PlayerInputFrame {
    let moveAxis = 0;

    // 1. Keyboard movement
    if (this.keys) {
      if (this.keys.left.isDown || this.keys.a.isDown) moveAxis -= 1;
      if (this.keys.right.isDown || this.keys.d.isDown) moveAxis += 1;
      if (moveAxis !== 0) {
        this.mode = 'keyboard';
        this.targetWorldX = null;
      }
    }

    // 2. Gamepad API polling
    let padNormalNow = false;
    let padUpperNow = false;
    let padConfirmNow = false;
    let padMenuDir: -1 | 0 | 1 = 0;

    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const pad of pads) {
      if (!pad) continue;
      const axisX = pad.axes[0] ?? 0;
      const dLeft = pad.buttons[14]?.pressed ?? false;
      const dRight = pad.buttons[15]?.pressed ?? false;
      let padAxis = 0;
      if (Math.abs(axisX) > 0.18) padAxis = axisX;
      if (dLeft) padAxis = -1;
      if (dRight) padAxis = 1;

      if (padAxis < -0.5) padMenuDir = -1;
      else if (padAxis > 0.5) padMenuDir = 1;

      if (Math.abs(padAxis) > 0.01) {
        moveAxis = padAxis;
        this.mode = 'gamepad';
        this.targetWorldX = null;
        this.onGesture();
      }

      // Normal swing: A (0), X (2), RB (5), RT (7)
      if (
        pad.buttons[0]?.pressed ||
        pad.buttons[2]?.pressed ||
        pad.buttons[5]?.pressed ||
        pad.buttons[7]?.pressed
      ) {
        padNormalNow = true;
        this.mode = 'gamepad';
        this.onGesture();
      }
      // Upper lob swing: B (1), Y (3), LB (4), LT (6)
      if (
        pad.buttons[1]?.pressed ||
        pad.buttons[3]?.pressed ||
        pad.buttons[4]?.pressed ||
        pad.buttons[6]?.pressed
      ) {
        padUpperNow = true;
        this.mode = 'gamepad';
        this.onGesture();
      }
      if (pad.buttons[0]?.pressed || pad.buttons[9]?.pressed) {
        padConfirmNow = true;
        this.mode = 'gamepad';
        this.onGesture();
      }
    }

    // Gamepad press/release edge detection for charge & release
    if (padNormalNow && !this.padNormalDown) {
      this.padNormalDown = true;
      this.activeHoldType = 'normal';
    } else if (!padNormalNow && this.padNormalDown) {
      this.padNormalDown = false;
      this.releaseHold('normal');
    }

    if (padUpperNow && !this.padUpperDown) {
      this.padUpperDown = true;
      this.activeHoldType = 'upper';
    } else if (!padUpperNow && this.padUpperDown) {
      this.padUpperDown = false;
      this.releaseHold('upper');
    }

    if (padConfirmNow && !this.prevPadConfirm) {
      this.confirmQueued = true;
    }
    if (padMenuDir !== 0 && this.prevPadMenuDir === 0) {
      this.menuDirQueued = padMenuDir;
    }
    this.prevPadConfirm = padConfirmNow;
    this.prevPadMenuDir = padMenuDir;

    // Ensure activeHoldType reflects actual held state
    if (this.activeHoldType && !this.isTypeHeld(this.activeHoldType)) {
      this.activeHoldType = null;
    }

    const frame: PlayerInputFrame = {
      moveAxis: Phaser.Math.Clamp(moveAxis, -1, 1),
      targetWorldX: this.mode === 'mouse' || this.mode === 'touch' ? this.targetWorldX : null,
      chargeHoldType: this.activeHoldType,
      swingReleaseType: this.queuedReleaseType,
      confirmPressed: this.confirmQueued,
      menuDir: this.menuDirQueued,
      mode: this.mode,
    };

    this.queuedReleaseType = null;
    this.confirmQueued = false;
    this.menuDirQueued = 0;
    return frame;
  }

  getMode(): InputMode {
    return this.mode;
  }

  resetPointerTarget(): void {
    this.targetWorldX = null;
  }
}
