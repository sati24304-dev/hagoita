import Phaser from 'phaser';
import { GameAudio } from './gameAudio';
import { BootScene } from './scenes/BootScene';
import { HanetsukiScene } from './scenes/HanetsukiScene';

const audio = new GameAudio();

// GPU-accelerated WebGL configuration tuned for low frame-time and crisp 60fps
const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  parent: 'game-container',
  width: window.innerWidth,
  height: window.innerHeight,
  backgroundColor: '#2b1a14',
  scale: {
    mode: Phaser.Scale.RESIZE,
    autoCenter: Phaser.Scale.NO_CENTER,
  },
  render: {
    antialias: true,
    antialiasGL: false,
    mipmapFilter: 'LINEAR_MIPMAP_LINEAR',
    powerPreference: 'high-performance',
    batchSize: 4096,
    transparent: false,
    desynchronized: false,
  },
  input: {
    activePointers: 3,
  },
  scene: [BootScene, HanetsukiScene],
};

const game = new Phaser.Game(config);
game.registry.set('audio', audio);

// Guard against WebGL context loss gracefully
game.canvas?.addEventListener('webglcontextlost', (e) => {
  e.preventDefault();
});

// Prevent browser right-click menu on the game canvas so right-click can be used for uppercut lob
game.canvas?.addEventListener('contextmenu', (e) => {
  e.preventDefault();
});
