import type { Marble, MarbleKind } from '../../engine/types';

/** Hooks the engine calls while resolving a board. Implemented by PlayerBoard. */
export interface EffectContext {
  cellAt(col: number, row: number): Marble | undefined;
  remove(m: Marble): void;
  hitStone(m: Marble): void;
  addPoints(points: number, col: number): void;
  randomColor(): number;
  emit(ev: { e: 'explode'; ids: number[]; col: number; row: number } | { e: 'bonus'; points: number; col: number } | { e: 'crack'; id: number; broken: boolean } | { e: 'thaw'; id: number }): void;
}

/**
 * A marble type is a self-contained module. Add a new special marble by writing a
 * module and registering it in ./index.ts; the engine never switches on kinds.
 */
export interface MarbleModule {
  kind: MarbleKind;
  /** Colour this marble matches as: a colour index, 'any' (wildcard) or null (never matches). */
  matchColor(m: Marble): number | 'any' | null;
  /** True if this marble stops its column from rotating. */
  locksColumn(m: Marble): boolean;
  /** True if this marble stops the pitch line shifting while it sits on it. */
  locksPitch(m: Marble): boolean;
  /** Can a bomb blast destroy it outright? */
  blastable: boolean;
  onMatched?(ctx: EffectContext, m: Marble, col: number, row: number): void;
  onHit?(ctx: EffectContext, m: Marble): void;
  onTick?(ctx: EffectContext, m: Marble): void;
}
