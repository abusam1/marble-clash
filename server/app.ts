import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { Server } from 'socket.io';
import type { ServerConfig } from './config';
import { RoomManager } from './rooms/RoomManager';
import { registerSocketHandlers } from './socket/handlers';
import { TokenBucket } from './security/rateLimit';
import { MemoryStore, SupabaseStore, type Period, type Store } from './services/store';

export function createStore(cfg: ServerConfig): Store {
  if (cfg.supabaseUrl && cfg.supabaseServiceKey) return new SupabaseStore(cfg.supabaseUrl, cfg.supabaseServiceKey);
  console.warn('[store] Supabase not configured: using in-memory store (data is lost on restart)');
  return new MemoryStore();
}

export function createGameServer(cfg: ServerConfig, store: Store = createStore(cfg)) {
  const httpLimits = new Map<string, TokenBucket>();

  const http = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const origin = req.headers.origin;
    if (origin && cfg.clientOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const json = (code: number, body: unknown) => {
      res.writeHead(code, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    const ip = req.socket.remoteAddress ?? '?';
    let bucket = httpLimits.get(ip);
    if (!bucket) httpLimits.set(ip, (bucket = new TokenBucket(30, 5)));
    if (!bucket.take()) return json(429, { error: 'rate_limited' });

    const url = new URL(req.url ?? '/', 'http://x');
    if (req.method === 'GET' && url.pathname === '/api/health') return json(200, { ok: true, rooms: rooms.rooms.size });
    if (req.method === 'GET' && url.pathname === '/api/leaderboard') {
      const p = url.searchParams.get('period');
      const period: Period = p === 'daily' || p === 'weekly' ? p : 'all';
      return json(200, { period, entries: await store.leaderboard(period) });
    }
    json(404, { error: 'not_found' });
  });

  const io = new Server(http, {
    cors: { origin: cfg.clientOrigins, methods: ['GET', 'POST'] },
    maxHttpBufferSize: 16_000,
    pingInterval: 10_000,
    pingTimeout: 8_000,
    connectionStateRecovery: undefined,
  });
  const rooms = new RoomManager(io, store, cfg);
  const { matchmaker } = registerSocketHandlers(io, rooms, store, cfg);

  return {
    http,
    io,
    rooms,
    store,
    async close() {
      matchmaker.stop();
      rooms.stopAll();
      io.close();
      await new Promise((r) => http.close(() => r(null)));
    },
  };
}
