import type { Action, GameEvent, MatchSnapshot } from '../engine';

export interface PlayerInfo {
  name: string;
  avatar: string;
  rating?: number;
  isAI?: boolean;
}

export type FrameListener = (snap: MatchSnapshot, events: GameEvent[]) => void;

/**
 * Everything the renderer and HUD need from a match, whether it runs locally
 * (AI, practice, test mode) or on the authoritative server (online).
 */
export interface MatchSource {
  readonly kind: 'ai' | 'practice' | 'online' | 'local2p';
  /** Index of the board controlled by this device's (first) player. */
  readonly me: number;
  readonly players: PlayerInfo[];
  readonly cols: number;
  readonly rows: number;
  readonly pitchRow: number;
  readonly attackDelayTicks: number;
  latest(): MatchSnapshot | null;
  subscribe(fn: FrameListener): () => void;
  /** Sends an action for `player` (defaults to `me`). Only local test mode controls another board. */
  act(a: Action, player?: number): void;
  readonly canPause: boolean;
  pause(): void;
  resume(): void;
  forfeit(): void;
  destroy(): void;
}
