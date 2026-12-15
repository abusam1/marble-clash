import { DEFAULT_CONFIG, decodeSnapshot, type Action, type GameEvent, type MatchSnapshot, type WireSnapshot } from '../game/engine';
import type { FrameListener, MatchSource, PlayerInfo } from '../game/systems/MatchSource';
import { net, type RoomView } from './NetClient';

interface Frame {
  snap: WireSnapshot;
  events: GameEvent[];
  t: number;
}

/**
 * Online match: the server simulates both boards; this class only sends intents and
 * renders the authoritative frames it receives.
 * shortcut: no client-side prediction, moves appear after one round trip; add prediction if latency complaints appear.
 */
export class OnlineMatch implements MatchSource {
  readonly kind = 'online';
  readonly canPause = false;
  readonly me: number;
  readonly players: PlayerInfo[];
  readonly cols = DEFAULT_CONFIG.cols;
  readonly rows = DEFAULT_CONFIG.rows;
  readonly pitchRow = DEFAULT_CONFIG.pitchRow;
  readonly attackDelayTicks = DEFAULT_CONFIG.attackDelayTicks;
  private listeners = new Set<FrameListener>();
  private snap: MatchSnapshot | null = null;
  private seq = Date.now(); // strictly increasing across matches and reconnects
  private onFrame = (f: Frame) => {
    this.snap = decodeSnapshot(f.snap);
    this.listeners.forEach((l) => l(this.snap!, f.events));
  };

  constructor(room: RoomView) {
    this.me = room.you;
    this.players = room.players.map((p) => ({ name: p.name, avatar: p.avatar, rating: p.rating }));
    const last = net.lastFrame as Frame | undefined;
    if (last) this.snap = decodeSnapshot(last.snap);
    net.socket?.on('frame', this.onFrame);
    net.startLatency();
  }

  latest() {
    return this.snap;
  }

  subscribe(fn: FrameListener) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  act(a: Action) {
    net.emit('action', { seq: ++this.seq, a });
  }

  pause() {}
  resume() {}

  forfeit() {
    net.emit('forfeit');
  }

  destroy() {
    net.socket?.off('frame', this.onFrame);
    net.stopLatency();
    this.listeners.clear();
  }
}
