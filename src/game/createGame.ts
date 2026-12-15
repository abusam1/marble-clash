import Phaser from 'phaser';
import { GameScene, type SceneData } from './scenes/GameScene';

/**
 * Boots Phaser inside `parent`. The canvas is rendered at device-pixel resolution
 * (capped at 2x) and zoomed back down, so marbles stay crisp on phones and retina screens.
 */
export function createGame(parent: HTMLElement, data: SceneData): Phaser.Game {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const size = () => [Math.max(1, Math.floor(parent.clientWidth * dpr)), Math.max(1, Math.floor(parent.clientHeight * dpr))];
  const [width, height] = size();
  const game = new Phaser.Game({
    type: Phaser.AUTO,
    parent,
    transparent: true,
    scale: { mode: Phaser.Scale.NONE, width, height, zoom: 1 / dpr },
    render: { antialias: true, powerPreference: 'high-performance' },
    fps: { target: 60 },
    input: { activePointers: 2 },
    banner: false,
    audio: { noAudio: true }, // all sound goes through our own Web Audio engine
  });
  const ro = new ResizeObserver(() => {
    const [w, h] = size();
    if (w !== game.scale.width || h !== game.scale.height) game.scale.resize(w, h);
  });
  ro.observe(parent);
  game.events.once('destroy', () => ro.disconnect());
  game.scene.add('game', GameScene, true, data);
  return game;
}

export function getScene(game: Phaser.Game): GameScene | undefined {
  return game.scene.getScene('game') as GameScene | undefined;
}
