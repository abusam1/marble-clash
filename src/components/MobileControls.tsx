import type { PlayerInput } from '../game/systems/PlayerInput';
import { audio } from '../game/audio/AudioEngine';

/**
 * Large touch buttons: ◀ ▶ slide the horizontal line, ▲ ▼ move the selected column.
 * Tap a column to select it; dragging on the board works too.
 */
export function MobileControls({ input }: { input: PlayerInput }) {
  const tap = (fn: () => void) => (e: React.PointerEvent) => {
    e.preventDefault();
    audio.unlock();
    fn();
  };
  return (
    <div className="pad" role="group" aria-label="Game controls">
      <button aria-label="Slide the horizontal line left" onPointerDown={tap(() => input.shift(-1))}>◀</button>
      <button aria-label="Move column up" onPointerDown={tap(() => input.move(1))}>▲</button>
      <button aria-label="Move column down" onPointerDown={tap(() => input.move(-1))}>▼</button>
      <button aria-label="Slide the horizontal line right" onPointerDown={tap(() => input.shift(1))}>▶</button>
    </div>
  );
}
