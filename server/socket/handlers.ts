import type { Server, Socket } from 'socket.io';
import type { ServerConfig } from '../config';
import { Matchmaker } from '../matchmaking/Matchmaker';
import type { RoomManager } from '../rooms/RoomManager';
import { authenticate, type HandshakeAuth, type Identity } from '../security/auth';
import { ConnectionLimiter, TokenBucket } from '../security/rateLimit';
import type { Store } from '../services/store';

type Ack = (res: unknown) => void;
const ackOf = (x: unknown): Ack => (typeof x === 'function' ? (x as Ack) : () => {});

export function registerSocketHandlers(io: Server, rooms: RoomManager, store: Store, cfg: ServerConfig) {
  const sockets = new Map<string, { socket: Socket; identity: Identity }>(); // userId -> latest socket
  const limiter = new ConnectionLimiter(20);

  const matchmaker = new Matchmaker((a, b) => {
    const pa = sockets.get(a.userId);
    const pb = sockets.get(b.userId);
    if (!pa || !pb) {
      // one of them vanished: put the other back in the queue
      if (pa) matchmaker.join(a.userId, a.rating);
      if (pb) matchmaker.join(b.userId, b.rating);
      return;
    }
    void rooms.createQuick(pa, pb);
  });

  // authentication middleware: every socket has a verified identity before any event is handled
  io.use(async (socket, next) => {
    const ip = (socket.handshake.headers['x-forwarded-for'] as string | undefined)?.split(',')[0].trim() || socket.handshake.address;
    if (!limiter.acquire(ip)) return next(new Error('too_many_connections'));
    socket.once('disconnect', () => limiter.release(ip));
    try {
      const { identity, guestToken } = await authenticate((socket.handshake.auth ?? {}) as HandshakeAuth, cfg.guestSecret, store);
      socket.data.identity = identity;
      socket.data.guestToken = guestToken;
      next();
    } catch (e) {
      console.error('[auth]', e);
      next(new Error('auth_failed'));
    }
  });

  io.on('connection', (socket) => {
    const identity: Identity = socket.data.identity;
    const events = new TokenBucket(10, 3); // non-gameplay events (room creation, invites...)
    const limited = (ack: Ack) => {
      if (events.take()) return false;
      ack({ ok: false, reason: 'rate_limited' });
      return true;
    };

    const prev = sockets.get(identity.userId);
    if (prev && prev.socket.id !== socket.id) prev.socket.emit('session:replaced');
    sockets.set(identity.userId, { socket, identity });

    socket.emit('session', { userId: identity.userId, name: identity.name, avatar: identity.avatar, guest: identity.guest, guestToken: socket.data.guestToken });
    const resumed = rooms.reconnected(identity, socket);
    socket.emit('session:room', { resumed });

    socket.on('room:create', async (_d, ack) => {
      const a = ackOf(ack);
      if (limited(a)) return;
      matchmaker.leave(identity.userId);
      a({ ok: true, ...(await rooms.createPrivate(identity, socket)) });
    });
    socket.on('invite:info', (d, ack) => {
      const a = ackOf(ack);
      if (!limited(a)) a(rooms.inviteInfo(d?.code));
    });
    socket.on('invite:accept', async (d, ack) => {
      const a = ackOf(ack);
      if (limited(a)) return;
      matchmaker.leave(identity.userId);
      a(await rooms.acceptInvite(d?.code, identity, socket));
    });
    socket.on('invite:decline', (d, ack) => {
      const a = ackOf(ack);
      if (!limited(a)) a(rooms.declineInvite(d?.code, identity));
    });
    socket.on('room:ready', (d, ack) => ackOf(ack)(rooms.setReady(identity, d?.ready === true)));
    socket.on('room:leave', (_d, ack) => {
      rooms.leave(identity.userId);
      ackOf(ack)({ ok: true });
    });
    socket.on('rematch', (_d, ack) => ackOf(ack)(rooms.rematch(identity)));
    socket.on('forfeit', () => rooms.forfeit(identity));
    socket.on('action', (d, ack) => rooms.action(identity, d, typeof ack === 'function' ? ack : undefined));

    socket.on('queue:join', async (_d, ack) => {
      const a = ackOf(ack);
      if (limited(a)) return;
      rooms.leave(identity.userId);
      const rating = await store.getRating(identity.userId);
      a({ ok: true, rating });
      matchmaker.join(identity.userId, rating);
    });
    socket.on('queue:leave', (_d, ack) => ackOf(ack)({ ok: matchmaker.leave(identity.userId) }));
    socket.on('queue:status', (_d, ack) => ackOf(ack)({ searching: matchmaker.has(identity.userId), queued: matchmaker.size, online: sockets.size }));

    socket.on('profile:summary', async (_d, ack) => {
      const a = ackOf(ack);
      if (!limited(a)) a({ ok: true, summary: await store.summary(identity.userId) });
    });

    socket.on('disconnect', () => {
      if (sockets.get(identity.userId)?.socket.id !== socket.id) return; // replaced by a newer connection
      sockets.delete(identity.userId);
      matchmaker.leave(identity.userId);
      rooms.disconnected(identity.userId, socket.id);
    });
  });

  return { matchmaker };
}
