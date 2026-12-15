import { PlayerBoard } from './board';
import { TICK_MS, type GameConfig } from './config';
import type { Action, GameEvent, LoseReason, MatchPhase, MatchResult, MatchSnapshot } from './types';

/**
 * Runs a whole match (1 board for practice, 2 for versus). Owns the countdown,
 * attack delivery between boards and the win/lose decision.
 * Used authoritatively by the server and locally by the client for AI/practice.
 */
export class MatchHost {
  boards: PlayerBoard[];
  phase: MatchPhase = 'countdown';
  tick = 0;
  playTicks = 0;
  winner: number | null = null;
  private countdownLeft: number;
  private events: GameEvent[] = [];

  constructor(readonly cfg: GameConfig, readonly seed: number, players: 1 | 2 = 2) {
    this.boards = Array.from({ length: players }, (_, i) => new PlayerBoard(cfg, seed, i));
    this.countdownLeft = cfg.countdownTicks;
    this.events.push({ e: 'countdown', n: 3 });
  }

  /** Advances the simulation by one tick (TICK_MS). */
  step() {
    if (this.phase === 'paused' || this.phase === 'ended') return;
    this.tick++;
    if (this.phase === 'countdown') {
      this.countdownLeft--;
      const perStep = this.cfg.countdownTicks / 3;
      if (this.countdownLeft <= 0) {
        this.phase = 'playing';
        this.events.push({ e: 'countdown', n: 0 }, { e: 'start' });
      } else if (this.countdownLeft % perStep === 0) {
        this.events.push({ e: 'countdown', n: this.countdownLeft / perStep });
      }
      return;
    }
    this.playTicks++;
    for (const b of this.boards) b.tick();
    this.afterChange();
  }

  /** Applies a player's action if the match is running and the action is legal. */
  act(player: number, action: Action): boolean {
    if (this.phase !== 'playing') return false;
    const b = this.boards[player];
    if (!b || !b.apply(action)) return false;
    this.afterChange();
    return true;
  }

  forfeit(player: number, reason: LoseReason = 'forfeit') {
    if (this.phase === 'ended') return;
    this.boards[player]?.lose(reason);
    this.afterChange(true);
  }

  pause() {
    if (this.phase === 'playing' || this.phase === 'countdown') this.phase = 'paused';
  }

  /** Resumes through a fresh 3-2-1 countdown so nobody is caught off guard. */
  resume() {
    if (this.phase !== 'paused') return;
    this.phase = 'countdown';
    this.countdownLeft = this.cfg.countdownTicks;
    this.events.push({ e: 'countdown', n: 3 });
  }

  private afterChange(force = false) {
    // deliver attacks
    if (this.boards.length === 2) {
      for (let i = 0; i < 2; i++) {
        const from = this.boards[i];
        const to = this.boards[1 - i];
        for (const a of from.outbox) to.receive(a);
        from.outbox = [];
      }
    } else this.boards[0].outbox = [];
    for (const b of this.boards) {
      if (b.events.length) {
        this.events.push(...b.events);
        b.events = [];
      }
    }
    if (this.phase !== 'playing' && !force) return;
    const dead = this.boards.filter((b) => !b.alive);
    if (!dead.length) return;
    if (this.boards.length === 1) this.winner = null;
    else if (dead.length === 2) {
      const [a, b] = this.boards;
      this.winner = a.score === b.score ? null : a.score > b.score ? 0 : 1;
    } else this.winner = this.boards.findIndex((b) => b.alive);
    this.phase = 'ended';
    this.events.push({ e: 'end', winner: this.winner });
  }

  drainEvents(): GameEvent[] {
    const e = this.events;
    this.events = [];
    return e;
  }

  get elapsedMs(): number {
    return this.playTicks * TICK_MS;
  }

  snapshot(): MatchSnapshot {
    return {
      phase: this.phase,
      tick: this.tick,
      countdown: Math.ceil(this.countdownLeft / (this.cfg.countdownTicks / 3)),
      boards: this.boards.map((b) => b.snapshot()),
      winner: this.winner,
      elapsedMs: this.elapsedMs,
    };
  }

  result(): MatchResult {
    return {
      winner: this.winner,
      scores: this.boards.map((b) => b.score),
      stats: this.boards.map((b) => ({ ...b.stats })),
      durationMs: this.elapsedMs,
      reasons: this.boards.map((b) => b.loseReason),
    };
  }
}
