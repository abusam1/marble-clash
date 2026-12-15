import type { BoardSnapshot, Marble, MarbleKind, MatchSnapshot } from './types';

// Compact wire format for snapshots: each marble is [id, kind, color, extra].
const KINDS: MarbleKind[] = ['normal', 'stone', 'bomb', 'rainbow', 'frozen', 'bonus'];
type WireMarble = [number, number, number, number];
export type WireBoard = Omit<BoardSnapshot, 'cols'> & { c: (WireMarble | null)[][] };
export type WireSnapshot = Omit<MatchSnapshot, 'boards'> & { boards: WireBoard[] };

const encM = (m: Marble): WireMarble => [m.id, KINDS.indexOf(m.kind), m.color, m.hp ?? m.frozen ?? 0];
function decM([id, k, color, x]: WireMarble): Marble {
  const kind = KINDS[k] ?? 'normal';
  const m: Marble = { id, kind, color };
  if (kind === 'stone') m.hp = x;
  if (kind === 'frozen') m.frozen = x;
  return m;
}

export function encodeSnapshot(s: MatchSnapshot): WireSnapshot {
  return { ...s, boards: s.boards.map(({ cols, ...b }) => ({ ...b, c: cols.map((col) => col.map((m) => (m ? encM(m) : null))) })) };
}

export function decodeSnapshot(w: WireSnapshot): MatchSnapshot {
  return { ...w, boards: w.boards.map(({ c, ...b }) => ({ ...b, cols: c.map((col) => col.map((m) => (m ? decM(m) : null))) })) };
}
