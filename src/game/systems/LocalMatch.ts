import { AIController } from '../ai/AIController';
import { configFor, MatchHost, TICK_MS, type Action, type Difficulty, type GameEvent, type MatchSnapshot } from '../engine';
import type { FrameListener, MatchSource, PlayerInfo } from './MatchSource';

/** Runs the same engine as the server, in the browser: vs AI, practice and the local two-player test mode. */
export class LocalMatch implements MatchSource {
  readonly me = 0;
  readonly canPause = true;
  readonly host: MatchHost;
  private ai?: AIController;
  private listeners = new Set<FrameListener>();
  private timer?: number;
  private last = 0;
  private acc = 0;
  private snap: MatchSnapshot | null = null;

  constructor(
    readonly kind: 'ai' | 'practice' | 'local2p',
    readonly players: PlayerInfo[],
    difficulty: Difficulty = 'medium',
    seed = Math.floor(Math.random() * 2 ** 31),
  ) {
    const cfg = configFor(kind === 'practice' ? 'practice' : kind === 'ai' ? 'ai' : 'online', difficulty);
    this.host = new MatchHost(cfg, seed, kind === 'practice' ? 1 : 2);
    if (kind === 'ai') this.ai = new AIController(difficulty, seed ^ 0x5bd1e995);
    this.last = performance.now();
    this.timer = window.setInterval(() => this.loop(), TICK_MS / 2);
    this.emit([]);
  }

  get cols() { return this.host.cfg.cols; }
  get rows() { return this.host.cfg.rows; }
  get pitchRow() { return this.host.cfg.pitchRow; }
  get attackDelayTicks() { return this.host.cfg.attackDelayTicks; }

  private loop() {
    const now = performance.now();
    this.acc = Math.min(this.acc + now - this.last, 500);
    this.last = now;
    let stepped = false;
    while (this.acc >= TICK_MS) {
      this.acc -= TICK_MS;
      this.host.step();
      if (this.ai && this.host.phase === 'playing') {
        const a = this.ai.update(this.host.boards[1]);
        if (a) this.host.act(1, a);
      }
      stepped = true;
    }
    if (stepped) this.emit(this.host.drainEvents());
    if (this.host.phase === 'ended') window.clearInterval(this.timer);
  }

  private emit(events: GameEvent[]) {
    this.snap = this.host.snapshot();
    this.listeners.forEach((l) => l(this.snap!, events));
  }

  latest() { return this.snap; }

  subscribe(fn: FrameListener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  act(a: Action, player = 0) {
    if (player === 1 && this.kind !== 'local2p') return; // the AI board is never controlled by the player
    if (this.host.act(player, a)) this.emit(this.host.drainEvents());
  }

  pause() {
    this.host.pause();
    this.emit(this.host.drainEvents());
  }

  resume() {
    this.host.resume();
    this.last = performance.now();
    this.emit(this.host.drainEvents());
  }

  forfeit() {
    this.host.forfeit(0, 'forfeit');
    this.emit(this.host.drainEvents());
  }

  destroy() {
    window.clearInterval(this.timer);
    this.listeners.clear();
  }
}
