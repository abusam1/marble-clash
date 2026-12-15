import { io, type Socket } from 'socket.io-client';
import { useSyncExternalStore } from 'react';
import type { MatchResult } from '../game/engine';
import { accountStore } from '../services/account';

const env = import.meta.env.VITE_SERVER_URL;
/** Game server URL. Empty in the offline demo build. */
export const SERVER_URL: string = env !== undefined ? env : import.meta.env.DEV ? 'http://localhost:3001' : '';
export const onlineEnabled = !!SERVER_URL;

export interface RoomView {
  id: string;
  kind: 'private' | 'quick';
  state: 'waiting' | 'lobby' | 'playing' | 'ended';
  you: number;
  invite?: { code: string; expiresAt: number };
  players: { name: string; avatar: string; rating: number; ready: boolean; connected: boolean; guest: boolean }[];
  rematch: number[];
}

export interface MatchEnd {
  result: MatchResult;
  ratings: [number, number];
  names: string[];
  you: number;
  achievements: string[];
}

export interface NetState {
  status: 'offline' | 'connecting' | 'online' | 'error';
  error?: string;
  userId?: string;
  /** Name the server assigned/accepted for this player. */
  name?: string;
  room: RoomView | null;
  end: MatchEnd | null;
  opponentConnected: boolean;
  graceMs?: number;
  notice?: string;
  latency?: number;
}

const GUEST_KEY = 'marble-clash:guest-token';

/** Single Socket.IO connection shared by the whole app. Socket.IO handles automatic reconnection. */
class NetClient {
  socket?: Socket;
  state: NetState = { status: 'offline', room: null, end: null, opponentConnected: true };
  lastFrame?: unknown;
  private listeners = new Set<() => void>();
  private pinger?: number;

  private set(patch: Partial<NetState>) {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  subscribe = (l: () => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  get = () => this.state;

  connect(): Promise<void> {
    if (!onlineEnabled) return Promise.reject(new Error('Online play is not available in this build'));
    if (this.socket?.connected) return Promise.resolve();
    if (!this.socket) {
      this.set({ status: 'connecting', error: undefined });
      this.socket = io(SERVER_URL, {
        transports: ['websocket', 'polling'],
        // evaluated on every (re)connection, so a reconnect always presents current credentials
        auth: (cb) => {
          const a = accountStore.get();
          let guestToken: string | null = null;
          try {
            guestToken = localStorage.getItem(GUEST_KEY);
          } catch { /* ignore */ }
          cb({ guestToken, accessToken: a.accessToken, name: a.name, avatar: a.avatar });
        },
        reconnectionDelay: 500,
        reconnectionDelayMax: 3000,
      });
      this.bind(this.socket);
    }
    const s = this.socket;
    return new Promise((resolve, reject) => {
      if (s.connected) return resolve();
      const ok = () => { s.off('connect_error', bad); resolve(); };
      const bad = (e: Error) => { s.off('session', ok); reject(e); };
      s.once('session', ok);
      s.once('connect_error', bad);
      if (!s.active) s.connect();
    });
  }

  private bind(s: Socket) {
    s.on('session', (d: { userId: string; name: string; guestToken?: string }) => {
      if (d.guestToken) try { localStorage.setItem(GUEST_KEY, d.guestToken); } catch { /* ignore */ }
      this.set({ status: 'online', userId: d.userId, name: d.name, error: undefined });
    });
    s.on('connect_error', (e) => this.set({ status: 'error', error: e.message === 'too_many_connections' ? 'Too many connections from your network' : 'Cannot reach the game server' }));
    s.on('disconnect', () => this.set({ status: s.active ? 'connecting' : 'offline' }));
    s.on('room:update', (room: RoomView) => this.set({ room, ...(room.state === 'playing' ? { end: null } : {}) }));
    s.on('room:closed', (d: { reason: string }) => this.set({ room: null, notice: closeText(d.reason) }));
    s.on('invite:declined', (d: { name: string }) => this.set({ room: null, notice: `${d.name} declined your invitation.` }));
    s.on('invite:expired', () => this.set({ room: null, notice: 'Your invitation link expired.' }));
    s.on('match:end', (end: MatchEnd) => this.set({ end }));
    s.on('opponent:status', (d: { connected: boolean; graceMs?: number }) => this.set({ opponentConnected: d.connected, graceMs: d.graceMs }));
    s.on('session:replaced', () => this.set({ notice: 'You opened the game in another tab. This tab is now inactive.' }));
    s.on('frame', (f) => (this.lastFrame = f));
  }

  call<T = Record<string, unknown>>(ev: string, data: unknown = {}, timeout = 8000): Promise<T> {
    const s = this.socket;
    if (!s?.connected) return Promise.reject(new Error('Not connected'));
    return s.timeout(timeout).emitWithAck(ev, data) as Promise<T>;
  }

  emit(ev: string, data: unknown = {}) {
    this.socket?.emit(ev, data);
  }

  clearNotice() {
    this.set({ notice: undefined });
  }

  clearEnd() {
    this.set({ end: null });
  }

  startLatency() {
    window.clearInterval(this.pinger);
    this.pinger = window.setInterval(async () => {
      const t = performance.now();
      try {
        await this.call('queue:status', {}, 3000);
        this.set({ latency: Math.round(performance.now() - t) });
      } catch {
        this.set({ latency: undefined });
      }
    }, 3000);
  }

  stopLatency() {
    window.clearInterval(this.pinger);
  }

  /** Reconnect with fresh credentials (after sign-in/out or a name change). */
  reauth() {
    if (!this.socket) return;
    this.socket.disconnect();
    this.socket.connect();
  }
}

function closeText(reason: string) {
  switch (reason) {
    case 'opponent_left': return 'Your opponent left the room.';
    case 'left': return 'The other player left the room.';
    case 'expired': return 'The invitation expired.';
    default: return 'The room was closed.';
  }
}

export const net = new NetClient();
export const useNet = () => useSyncExternalStore(net.subscribe, net.get);

/** Builds the shareable invitation URL for a code. */
export function inviteUrl(code: string) {
  const base = import.meta.env.VITE_PUBLIC_URL || window.location.origin + window.location.pathname;
  return `${base.replace(/\/$/, '')}/?invite=${encodeURIComponent(code)}`;
}
