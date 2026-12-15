import type { MatchSource } from './MatchSource';

/**
 * Selection state + intent for one local player. Shared by keyboard, pointer/touch
 * gestures (in the Phaser scene) and the on-screen buttons (React).
 */
export class PlayerInput {
  selected = 3;
  private listeners = new Set<() => void>();

  constructor(private source: MatchSource, readonly board: number) {
    this.selected = Math.floor(source.cols / 2);
  }

  onChange(fn: () => void) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  private changed() {
    this.listeners.forEach((l) => l());
  }

  select(col: number) {
    const n = this.source.cols;
    this.selected = ((col % n) + n) % n;
    this.changed();
  }
  selectBy(d: number) {
    this.select(this.selected + d);
  }
  move(dir: 1 | -1) {
    this.source.act({ t: 'col', col: this.selected, dir }, this.board);
  }
  shift(dir: 1 | -1) {
    this.source.act({ t: 'shift', dir }, this.board);
  }
}
