// Core data types shared by the client, the AI and the authoritative server.

export const COLOR_NAMES = ['red', 'blue', 'green', 'yellow', 'purple', 'orange', 'cyan'] as const;
export type ColorName = (typeof COLOR_NAMES)[number];

export type MarbleKind = 'normal' | 'stone' | 'bomb' | 'rainbow' | 'frozen' | 'bonus';

export interface Marble {
  id: number;
  kind: MarbleKind;
  /** Index into COLOR_NAMES; -1 for colourless marbles (stone, rainbow). */
  color: number;
  /** Stone hit points. */
  hp?: number;
  /** Frozen: ticks until it thaws back into a normal marble. */
  frozen?: number;
}

/**
 * Each column has exactly `rows` cells (index 0 = bottom); empty cells are null.
 * Columns slide freely through their empty cells, so even a single marble can be
 * moved onto the pitch line. Marbles are attracted towards the pitch line.
 */
export type Column = (Marble | null)[];

export type Action =
  | { t: 'col'; col: number; dir: 1 | -1 } // dir 1 = up, -1 = down
  | { t: 'shift'; dir: 1 | -1 }; // dir 1 = right, -1 = left

export type AttackType = 'marbles' | 'stone' | 'freeze';

export interface Attack {
  type: AttackType;
  count: number;
}

export interface PendingAttack extends Attack {
  /** Ticks before the attack lands (warning period). */
  ticksLeft: number;
}

export interface BoardStats {
  matches: number;
  attacksSent: number;
  attacksReceived: number;
  maxChain: number;
  bestRun: number;
  moves: number;
}

export type GameEvent =
  | { e: 'move'; p: number; col: number; dir: 1 | -1 }
  | { e: 'shift'; p: number; dir: 1 | -1 }
  | { e: 'match'; p: number; ids: number[]; len: number; chain: number; points: number; col: number }
  | { e: 'explode'; p: number; ids: number[]; col: number; row: number }
  | { e: 'bonus'; p: number; points: number; col: number }
  | { e: 'crack'; p: number; id: number; broken: boolean }
  | { e: 'spawn'; p: number; id: number; col: number; from: 'top' | 'bottom'; attack?: boolean }
  | { e: 'attackSent'; p: number; attack: Attack }
  | { e: 'attackCancelled'; p: number; amount: number }
  | { e: 'attackLanded'; p: number; attack: Attack }
  | { e: 'thaw'; p: number; id: number }
  | { e: 'lose'; p: number; reason: LoseReason }
  | { e: 'countdown'; n: number }
  | { e: 'start' }
  | { e: 'end'; winner: number | null };

export type LoseReason = 'overflow' | 'blocked' | 'forfeit' | 'disconnect';

export interface BoardSnapshot {
  cols: Column[];
  score: number;
  alive: boolean;
  pending: PendingAttack[];
  stats: BoardStats;
  level: number;
  loseReason?: LoseReason;
}

export type MatchPhase = 'countdown' | 'playing' | 'paused' | 'ended';

export interface MatchSnapshot {
  phase: MatchPhase;
  tick: number;
  countdown: number;
  boards: BoardSnapshot[];
  winner: number | null;
  /** Elapsed play time in ms (server clock based on ticks). */
  elapsedMs: number;
}

export interface MatchResult {
  winner: number | null;
  scores: number[];
  stats: BoardStats[];
  durationMs: number;
  reasons: (LoseReason | undefined)[];
}
