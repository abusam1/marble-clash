import type { PlayerBoard } from '../engine/board';
import { moduleOf } from '../entities/marbles';
import { Rng } from '../engine/rng';
import type { Action, Difficulty } from '../engine';

/**
 * The AI only ever produces Actions and plays through the same engine API (board.apply)
 * as humans, so it follows exactly the same rules. Tune it here without touching the engine.
 */
export interface AIProfile {
  /** Ticks between decisions (20 ticks = 1 s). */
  thinkTicks: number;
  /** Chance of playing a random legal move instead of the chosen one. */
  mistakeRate: number;
  /** 0 = greedy on immediate matches only, 1 = one-move evaluation, 2 = two-move look-ahead. */
  depth: 0 | 1 | 2;
  attackWeight: number;
  dangerWeight: number;
}

export const AI_PROFILES: Record<Difficulty, AIProfile> = {
  easy: { thinkTicks: 22, mistakeRate: 0.3, depth: 0, attackWeight: 0, dangerWeight: 0 },
  medium: { thinkTicks: 12, mistakeRate: 0.06, depth: 1, attackWeight: 120, dangerWeight: 30 },
  hard: { thinkTicks: 6, mistakeRate: 0, depth: 2, attackWeight: 260, dangerWeight: 60 },
};

export class AIController {
  readonly profile: AIProfile;
  private cooldown: number;
  private rng: Rng;

  constructor(readonly difficulty: Difficulty, seed = 1) {
    this.profile = AI_PROFILES[difficulty];
    this.rng = new Rng(seed);
    this.cooldown = this.profile.thinkTicks;
  }

  /** Call once per simulation tick. Returns an action when the AI decides to move. */
  update(board: PlayerBoard): Action | null {
    if (!board.alive || --this.cooldown > 0) return null;
    this.cooldown = this.profile.thinkTicks + this.rng.int(Math.ceil(this.profile.thinkTicks / 2));
    return this.choose(board);
  }

  choose(board: PlayerBoard): Action | null {
    const legal = board.legalActions();
    if (!legal.length) return null;
    if (this.rng.next() < this.profile.mistakeRate) return legal[this.rng.int(legal.length)];

    if (this.profile.depth === 0) {
      // basic matching detection: take any move that matches right now, else wander randomly
      const scoring = legal.filter((a) => simulate(board, a).score > board.score);
      const pool = scoring.length ? scoring : legal;
      return pool[this.rng.int(pool.length)];
    }

    let best: Action | null = null;
    let bestValue = -Infinity;
    for (const a of legal) {
      const sim = simulate(board, a);
      let value = this.evaluate(board, sim);
      if (this.profile.depth === 2) {
        // look for follow-up / consecutive matches
        let follow = -Infinity;
        for (const b of sim.legalActions()) follow = Math.max(follow, this.evaluate(board, simulate(sim, b)));
        if (follow > -Infinity) value = Math.max(value, value * 0.5 + follow * 0.85);
      }
      value += this.rng.next() * 2; // tie-breaker so the AI does not oscillate
      if (value > bestValue) {
        bestValue = value;
        best = a;
      }
    }
    return best;
  }

  /** Board evaluation: points + attacks + pitch-line potential - congestion. */
  evaluate(before: PlayerBoard, after: PlayerBoard): number {
    const p = this.profile;
    const { rows, pitchRow } = after.cfg;
    let v = after.score - before.score;
    v += after.outbox.reduce((s, a) => s + a.count, 0) * p.attackWeight;

    // incoming attacks make the AI play defensively (value clearing space more)
    const incoming = after.pending.reduce((s, a) => s + a.count, 0);
    const danger = p.dangerWeight * (1 + incoming * 0.5);
    after.cols.forEach((col, c) => {
      const over = after.count(c) - (rows - 3);
      if (over > 0) v -= over * over * danger;
      if (col.some((m) => m?.kind === 'stone')) v -= 25;
    });

    // potential: neighbouring pitch marbles of the same colour, and matching colours nearby in each column
    const pitch = after.pitch;
    const colorOf = (i: number) => {
      const m = pitch[i];
      return m ? moduleOf(m.kind).matchColor(m) : null;
    };
    for (let i = 0; i < pitch.length - 1; i++) {
      const a = colorOf(i);
      const b = colorOf(i + 1);
      if (a !== null && b !== null && (a === b || a === 'any' || b === 'any')) v += 18;
    }
    for (let i = 0; i < pitch.length; i++) {
      const left = colorOf(i - 1);
      const right = colorOf(i + 1);
      after.cols[i].forEach((m, r) => {
        if (!m || Math.abs(r - pitchRow) > 2) return;
        const c = moduleOf(m.kind).matchColor(m);
        if (c !== null && c !== 'any' && (c === left || c === right)) v += 3;
      });
    }
    return v;
  }
}

/** Applies an action to a copy of the board (no spawns, no time passing). */
export function simulate(board: PlayerBoard, a: Action): PlayerBoard {
  const sim = board.clone();
  sim.apply(a);
  return sim;
}
