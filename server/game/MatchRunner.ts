import { DEFAULT_CONFIG, encodeSnapshot, MatchHost, TICK_MS, type Action, type GameEvent, type LoseReason, type MatchResult, type WireSnapshot } from '../../src/game/engine';

export interface Frame {
  snap: WireSnapshot;
  events: GameEvent[];
  /** Server timestamp (ms) so clients can display authoritative time. */
  t: number;
}

/**
 * Drives an authoritative MatchHost in real time and streams validated frames.
 * Frames go out whenever something happened, plus a heartbeat every 500 ms.
 */
export class MatchRunner {
  readonly host: MatchHost;
  private timer?: NodeJS.Timeout;
  private last = 0;
  private acc = 0;
  private lastFrameTick = 0;
  private ended = false;
  lastFrame?: Frame;

  constructor(seed: number, private onFrame: (f: Frame) => void, private onEnd: (r: MatchResult) => void) {
    this.host = new MatchHost(DEFAULT_CONFIG, seed);
  }

  start() {
    this.last = performance.now();
    this.flush(true);
    this.timer = setInterval(() => this.loop(), TICK_MS / 2);
  }

  private loop() {
    const now = performance.now();
    this.acc = Math.min(this.acc + now - this.last, 1000); // never spiral after a stall
    this.last = now;
    while (this.acc >= TICK_MS) {
      this.acc -= TICK_MS;
      this.host.step();
      this.flush(false);
    }
  }

  act(player: number, action: Action): boolean {
    const ok = this.host.act(player, action);
    if (ok) this.flush(true);
    return ok;
  }

  pause() {
    this.host.pause();
    this.flush(true);
  }

  resume() {
    this.host.resume();
    this.flush(true);
  }

  forfeit(player: number, reason: LoseReason) {
    this.host.forfeit(player, reason);
    this.flush(true);
  }

  private flush(force: boolean) {
    const events = this.host.drainEvents();
    if (force || events.length || this.host.tick - this.lastFrameTick >= 10) {
      this.lastFrameTick = this.host.tick;
      this.lastFrame = { snap: encodeSnapshot(this.host.snapshot()), events, t: Date.now() };
      this.onFrame(this.lastFrame);
    }
    if (this.host.phase === 'ended' && !this.ended) {
      this.ended = true;
      this.stop();
      this.onEnd(this.host.result());
    }
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
    this.timer = undefined;
  }
}
