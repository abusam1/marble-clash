import { randomBytes, randomInt } from 'node:crypto';
import type { Server, Socket } from 'socket.io';
import type { MatchResult } from '../../src/game/engine';
import type { ServerConfig } from '../config';
import { MatchRunner } from '../game/MatchRunner';
import type { Identity } from '../security/auth';
import { TokenBucket } from '../security/rateLimit';
import { isInviteCode, parseAction } from '../security/validate';
import type { Store } from '../services/store';

export interface Seat extends Identity {
  rating: number;
  socketId: string | null;
  connected: boolean;
  ready: boolean;
  lastSeq: number;
  actions: TokenBucket;
  grace?: NodeJS.Timeout;
}

export type RoomState = 'waiting' | 'lobby' | 'playing' | 'ended';

export interface Room {
  id: string;
  kind: 'private' | 'quick';
  state: RoomState;
  seats: Seat[];
  invite?: { code: string; expiresAt: number; status: 'pending' | 'accepted' | 'declined' | 'expired' };
  inviteTimer?: NodeJS.Timeout;
  runner?: MatchRunner;
  startedAt?: number;
  rematch: Set<number>;
  lastResult?: unknown;
}

/** Public, sanitised view of a room for clients. */
export function roomView(room: Room, you: number) {
  return {
    id: room.id,
    kind: room.kind,
    state: room.state,
    you,
    invite: room.invite && you === 0 && room.invite.status === 'pending' ? { code: room.invite.code, expiresAt: room.invite.expiresAt } : undefined,
    players: room.seats.map((s) => ({ name: s.name, avatar: s.avatar, rating: s.rating, ready: s.ready, connected: s.connected, guest: s.guest })),
    rematch: [...room.rematch],
  };
}

type Ack = (res: Record<string, unknown>) => void;

/**
 * Owns every room, invitation and running match. All game state changes go through
 * here and are validated server-side; clients only ever send intents.
 */
export class RoomManager {
  rooms = new Map<string, Room>();
  private byUser = new Map<string, string>();
  private byCode = new Map<string, string>();

  constructor(private io: Server, private store: Store, private cfg: ServerConfig) {}

  roomOf(userId: string): Room | undefined {
    const id = this.byUser.get(userId);
    return id ? this.rooms.get(id) : undefined;
  }

  private seatIndex(room: Room, userId: string) {
    return room.seats.findIndex((s) => s.userId === userId);
  }

  private async seat(identity: Identity, socket: Socket, ready = false): Promise<Seat> {
    return {
      ...identity,
      rating: await this.store.getRating(identity.userId),
      socketId: socket.id,
      connected: true,
      ready,
      lastSeq: 0,
      actions: new TokenBucket(12, 12), // max ~12 moves/s sustained: faster than humans, blocks spam
    };
  }

  private newRoom(kind: Room['kind'], seats: Seat[], state: RoomState): Room {
    const room: Room = { id: randomBytes(8).toString('base64url'), kind, state, seats, rematch: new Set() };
    this.rooms.set(room.id, room);
    for (const s of seats) {
      this.byUser.set(s.userId, room.id);
      if (s.socketId) this.io.sockets.sockets.get(s.socketId)?.join(room.id);
    }
    return room;
  }

  broadcast(room: Room) {
    room.seats.forEach((s, i) => s.socketId && this.io.to(s.socketId).emit('room:update', roomView(room, i)));
  }

  private emitTo(room: Room, idx: number, ev: string, data?: unknown) {
    const id = room.seats[idx]?.socketId;
    if (id) this.io.to(id).emit(ev, data);
  }

  // ---------- private rooms & invitations ----------

  async createPrivate(identity: Identity, socket: Socket) {
    this.leave(identity.userId);
    const room = this.newRoom('private', [await this.seat(identity, socket)], 'waiting');
    const code = randomBytes(18).toString('base64url');
    room.invite = { code, expiresAt: Date.now() + this.cfg.inviteTtlMs, status: 'pending' };
    this.byCode.set(code, room.id);
    room.inviteTimer = setTimeout(() => this.expireInvite(room), this.cfg.inviteTtlMs);
    void this.store.saveInvitation({ code, roomId: room.id, inviterId: identity.userId, inviterName: identity.name, status: 'pending', expiresAt: room.invite.expiresAt });
    this.broadcast(room);
    return { roomId: room.id, code, expiresAt: room.invite.expiresAt };
  }

  private expireInvite(room: Room) {
    if (room.invite?.status !== 'pending') return;
    room.invite.status = 'expired';
    this.byCode.delete(room.invite.code);
    void this.store.saveInvitation({ code: room.invite.code, roomId: room.id, inviterId: room.seats[0].userId, inviterName: room.seats[0].name, status: 'expired', expiresAt: room.invite.expiresAt });
    this.emitTo(room, 0, 'invite:expired');
    this.close(room, 'expired');
  }

  private lookupInvite(code: unknown): { room?: Room; reason?: string } {
    if (!isInviteCode(code)) return { reason: 'invalid' };
    const room = this.rooms.get(this.byCode.get(code) ?? '');
    if (!room || !room.invite || room.invite.code !== code) return { reason: 'invalid' };
    if (room.invite.status !== 'pending') return { reason: room.invite.status === 'expired' ? 'expired' : 'used' };
    if (Date.now() > room.invite.expiresAt) {
      this.expireInvite(room);
      return { reason: 'expired' };
    }
    return { room };
  }

  inviteInfo(code: unknown) {
    const { room, reason } = this.lookupInvite(code);
    if (!room) return { ok: false, reason };
    const host = room.seats[0];
    return { ok: true, inviter: { name: host.name, avatar: host.avatar, rating: host.rating }, expiresAt: room.invite!.expiresAt };
  }

  async acceptInvite(code: unknown, identity: Identity, socket: Socket) {
    const { room, reason } = this.lookupInvite(code);
    if (!room) return { ok: false, reason };
    if (room.seats[0].userId === identity.userId) return { ok: false, reason: 'own_invite' };
    this.leave(identity.userId);
    // re-check after any await: the invitation may have been used meanwhile
    const seat = await this.seat(identity, socket);
    if (room.invite?.status !== 'pending' || room.seats.length !== 1) return { ok: false, reason: 'used' };
    room.invite.status = 'accepted';
    this.byCode.delete(room.invite.code);
    clearTimeout(room.inviteTimer);
    room.seats.push(seat);
    room.state = 'lobby';
    this.byUser.set(identity.userId, room.id);
    socket.join(room.id);
    void this.store.saveInvitation({ code: room.invite.code, roomId: room.id, inviterId: room.seats[0].userId, inviterName: room.seats[0].name, status: 'accepted', expiresAt: room.invite.expiresAt });
    this.broadcast(room);
    return { ok: true, roomId: room.id };
  }

  declineInvite(code: unknown, identity: Identity) {
    const { room, reason } = this.lookupInvite(code);
    if (!room) return { ok: false, reason };
    if (room.seats[0].userId === identity.userId) return { ok: false, reason: 'own_invite' };
    room.invite!.status = 'declined';
    this.byCode.delete(room.invite!.code);
    void this.store.saveInvitation({ code: room.invite!.code, roomId: room.id, inviterId: room.seats[0].userId, inviterName: room.seats[0].name, status: 'declined', expiresAt: room.invite!.expiresAt });
    this.emitTo(room, 0, 'invite:declined', { name: identity.name });
    this.close(room, 'declined');
    return { ok: true };
  }

  // ---------- quick match ----------

  async createQuick(a: { identity: Identity; socket: Socket }, b: { identity: Identity; socket: Socket }) {
    this.leave(a.identity.userId);
    this.leave(b.identity.userId);
    const room = this.newRoom('quick', [await this.seat(a.identity, a.socket, true), await this.seat(b.identity, b.socket, true)], 'lobby');
    room.seats.forEach((_, i) => this.emitTo(room, i, 'match:found', { roomId: room.id }));
    this.startMatch(room); // quick matches start automatically
  }

  // ---------- lobby & match ----------

  setReady(identity: Identity, ready: boolean) {
    const room = this.roomOf(identity.userId);
    if (!room || room.state !== 'lobby') return { ok: false };
    room.seats[this.seatIndex(room, identity.userId)].ready = !!ready;
    this.broadcast(room);
    if (room.seats.length === 2 && room.seats.every((s) => s.ready && s.connected)) this.startMatch(room);
    return { ok: true };
  }

  private startMatch(room: Room) {
    room.runner?.stop();
    room.state = 'playing';
    room.rematch.clear();
    room.startedAt = Date.now();
    room.seats.forEach((s) => (s.lastSeq = 0));
    room.runner = new MatchRunner(
      randomInt(1, 2 ** 31),
      (frame) => this.io.to(room.id).emit('frame', frame),
      (result) => void this.finish(room, result),
    );
    this.broadcast(room);
    room.runner.start();
  }

  action(identity: Identity, payload: unknown, ack?: Ack) {
    const room = this.roomOf(identity.userId);
    const idx = room ? this.seatIndex(room, identity.userId) : -1;
    const reply = (ok: boolean, reason?: string, seq?: number) => typeof ack === 'function' && ack({ ok, reason, seq });
    if (!room || idx < 0 || room.state !== 'playing' || !room.runner) return reply(false, 'not_playing');
    const p = payload as { seq?: unknown; a?: unknown } | null;
    const seq = p?.seq;
    const seat = room.seats[idx];
    if (!Number.isInteger(seq) || (seq as number) <= seat.lastSeq) return reply(false, 'duplicate', seq as number); // replay/duplicate protection
    if (!seat.actions.take()) return reply(false, 'rate_limited', seq as number);
    const action = parseAction(p?.a);
    if (!action) return reply(false, 'invalid', seq as number);
    seat.lastSeq = seq as number;
    reply(room.runner.act(idx, action), undefined, seq as number);
  }

  forfeit(identity: Identity) {
    const room = this.roomOf(identity.userId);
    if (room?.state === 'playing') room.runner?.forfeit(this.seatIndex(room, identity.userId), 'forfeit');
  }

  private async finish(room: Room, result: MatchResult) {
    room.state = 'ended';
    room.seats.forEach((s) => (s.ready = false));
    const [a, b] = room.seats;
    const outcome = await this.store
      .recordMatch({
        roomId: room.id,
        mode: room.kind,
        players: [a, b].map((s, i) => ({ userId: s.userId, guest: s.guest, name: s.name, avatar: s.avatar, score: result.scores[i], stats: result.stats[i] })) as never,
        winnerIdx: result.winner,
        startedAt: room.startedAt ?? Date.now(),
        endedAt: Date.now(),
        abandoned: result.reasons.some((r) => r === 'disconnect'),
      })
      .catch((e) => {
        console.error('[store] recordMatch', e);
        return { ratings: [a.rating, b.rating] as [number, number], newAchievements: [[], []] as [string[], string[]] };
      });
    room.seats.forEach((s, i) => (s.rating = outcome.ratings[i]));
    room.lastResult = { result, ratings: outcome.ratings, names: room.seats.map((s) => s.name) };
    room.seats.forEach((_, i) => this.emitTo(room, i, 'match:end', { ...(room.lastResult as object), you: i, achievements: outcome.newAchievements[i] }));
    this.broadcast(room);
  }

  rematch(identity: Identity) {
    const room = this.roomOf(identity.userId);
    if (!room || room.state !== 'ended' || room.seats.length !== 2) return { ok: false };
    const idx = this.seatIndex(room, identity.userId);
    room.rematch.add(idx);
    this.broadcast(room);
    if (room.rematch.size === 2 && room.seats.every((s) => s.connected)) this.startMatch(room);
    return { ok: true };
  }

  // ---------- leaving, disconnects, reconnection ----------

  leave(userId: string) {
    const room = this.roomOf(userId);
    if (!room) return;
    const idx = this.seatIndex(room, userId);
    if (room.state === 'playing') room.runner?.forfeit(idx, 'forfeit');
    this.close(room, 'left', idx);
  }

  private close(room: Room, reason: string, leaver = -1) {
    room.runner?.stop();
    clearTimeout(room.inviteTimer);
    if (room.invite) this.byCode.delete(room.invite.code);
    room.seats.forEach((s, i) => {
      clearTimeout(s.grace);
      if (i !== leaver) this.emitTo(room, i, 'room:closed', { reason });
      if (s.socketId) this.io.sockets.sockets.get(s.socketId)?.leave(room.id);
      if (this.byUser.get(s.userId) === room.id) this.byUser.delete(s.userId);
    });
    this.rooms.delete(room.id);
  }

  disconnected(userId: string, socketId: string) {
    const room = this.roomOf(userId);
    if (!room) return;
    const idx = this.seatIndex(room, userId);
    const seat = room.seats[idx];
    if (seat.socketId !== socketId) return; // an older socket of a player who already reconnected
    seat.socketId = null;
    seat.connected = false;
    seat.ready = false;
    if (room.state === 'playing') room.runner?.pause();
    this.emitTo(room, 1 - idx, 'opponent:status', { connected: false, graceMs: this.cfg.reconnectGraceMs });
    this.broadcast(room);
    seat.grace = setTimeout(() => {
      if (seat.connected) return;
      if (room.state === 'playing') room.runner?.forfeit(idx, 'disconnect'); // abandonment: opponent wins
      else this.close(room, 'opponent_left', idx);
    }, this.cfg.reconnectGraceMs);
  }

  /** Called on every new authenticated connection: puts a returning player back in their room. */
  reconnected(identity: Identity, socket: Socket): boolean {
    const room = this.roomOf(identity.userId);
    if (!room) return false;
    const idx = this.seatIndex(room, identity.userId);
    const seat = room.seats[idx];
    const old = seat.socketId;
    if (old && old !== socket.id) this.io.sockets.sockets.get(old)?.emit('session:replaced');
    clearTimeout(seat.grace);
    seat.socketId = socket.id;
    seat.connected = true;
    socket.join(room.id);
    this.emitTo(room, 1 - idx, 'opponent:status', { connected: true });
    this.broadcast(room);
    if (room.runner?.lastFrame) socket.emit('frame', room.runner.lastFrame);
    if (room.state === 'ended' && room.lastResult) socket.emit('match:end', { ...(room.lastResult as object), you: idx, achievements: [] });
    if (room.state === 'playing' && room.seats.every((s) => s.connected)) room.runner?.resume();
    return true;
  }

  stopAll() {
    for (const room of this.rooms.values()) {
      room.runner?.stop();
      clearTimeout(room.inviteTimer);
      room.seats.forEach((s) => clearTimeout(s.grace));
    }
  }

}
