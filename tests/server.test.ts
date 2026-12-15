import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { io as connect, type Socket } from 'socket.io-client';
import type { AddressInfo } from 'node:net';
import { createGameServer } from '../server/app';
import { loadConfig } from '../server/config';
import { Matchmaker } from '../server/matchmaking/Matchmaker';
import { MemoryStore } from '../server/services/store';
import { decodeSnapshot, type WireSnapshot } from '../src/game/engine';

type Frame = { snap: WireSnapshot; events: { e: string }[]; t: number };
let server: ReturnType<typeof createGameServer>;
let url = '';
const clients: Socket[] = [];

beforeAll(async () => {
  const cfg = { ...loadConfig({}), inviteTtlMs: 1500, reconnectGraceMs: 1200, clientOrigins: ['http://localhost'] };
  server = createGameServer(cfg, new MemoryStore());
  await new Promise<void>((r) => server.http.listen(0, () => r()));
  url = `http://localhost:${(server.http.address() as AddressInfo).port}`;
});
afterAll(async () => {
  clients.forEach((c) => c.close());
  await server.close();
});

function once<T = unknown>(s: Socket, ev: string, ms = 8000, pred: (x: T) => boolean = () => true): Promise<T> {
  return new Promise((res, rej) => {
    const where = new Error().stack?.split('\n').slice(3,5).join(' ')?.trim();
    const t = setTimeout(() => rej(new Error('timeout waiting for ' + ev + ' ' + where)), ms);
    const h = (x: T) => {
      if (!pred(x)) return;
      clearTimeout(t);
      s.off(ev, h);
      res(x);
    };
    s.on(ev, h);
  });
}
const call = <T = Record<string, unknown>>(s: Socket, ev: string, data?: unknown) =>
  new Promise<T>((r) => s.emit(ev, data ?? {}, (x: T) => r(x)));

async function player(name: string, guestToken?: string) {
  const s = connect(url, { auth: { name, guestToken }, transports: ['websocket'], forceNew: true, reconnection: false });
  clients.push(s);
  const session = await once<{ userId: string; guestToken?: string }>(s, 'session');
  return { s, session, token: session.guestToken ?? guestToken };
}

const playing = (f: Frame) => f.snap.phase === 'playing';

async function privateMatch() {
  const a = await player('Alice');
  const b = await player('Bob');
  const created = await call<{ ok: boolean; code: string }>(a.s, 'room:create');
  expect(created.ok).toBe(true);
  const info = await call<{ ok: boolean; inviter: { name: string } }>(b.s, 'invite:info', { code: created.code });
  expect(info.inviter.name).toBe('Alice');
  expect((await call(b.s, 'invite:accept', { code: created.code })).ok).toBe(true);
  const started = Promise.all([once<Frame>(a.s, 'frame', 8000, playing), once<Frame>(b.s, 'frame', 8000, playing)]);
  await call(a.s, 'room:ready', { ready: true });
  await call(b.s, 'room:ready', { ready: true });
  await started;
  return { a, b, code: created.code };
}

describe('private rooms and invitations', () => {
  it('creates a room, accepts the invitation, readies up and plays synchronised frames', async () => {
    const { a, b } = await privateMatch();
    // both players receive the same authoritative snapshot
    const [fa, fb] = await Promise.all([once<Frame>(a.s, 'frame'), once<Frame>(b.s, 'frame')]);
    expect(fa.snap.tick).toBe(fb.snap.tick);
    expect(JSON.stringify(fa.snap.boards)).toBe(JSON.stringify(fb.snap.boards));
    const snap = decodeSnapshot(fa.snap);
    expect(snap.boards).toHaveLength(2);

    // validated actions, duplicate protection and invalid payloads
    const movedP = once<Frame>(b.s, 'frame', 3000, (f) => f.events.some((e) => e.e === 'move'));
    expect((await call(a.s, 'action', { seq: 1, a: { t: 'col', col: 0, dir: 1 } })).ok).toBe(true);
    expect((await call(a.s, 'action', { seq: 1, a: { t: 'col', col: 0, dir: 1 } })).reason).toBe('duplicate');
    expect((await call(a.s, 'action', { seq: 2, a: { t: 'teleport' } })).reason).toBe('invalid');
    const moved = await movedP;
    expect(moved.events.find((e) => e.e === 'move')).toMatchObject({ p: 0, col: 0 });

    // flood protection
    const results = await Promise.all(Array.from({ length: 40 }, (_, i) => call(a.s, 'action', { seq: 10 + i, a: { t: 'shift', dir: 1 } })));
    expect(results.some((r) => r.reason === 'rate_limited')).toBe(true);

    // forfeit -> match end -> rematch
    const ends = Promise.all([once<{ result: { winner: number } }>(a.s, 'match:end'), once(b.s, 'match:end')]);
    a.s.emit('forfeit');
    const [end] = await ends;
    expect(end.result.winner).toBe(1);
    const restarted = once<Frame>(a.s, 'frame', 8000, (f) => f.snap.phase === 'countdown');
    await call(a.s, 'rematch');
    await call(b.s, 'rematch');
    await restarted;
    a.s.close();
    b.s.close();
  });

  it('rejects invalid, reused and own invitations', async () => {
    const a = await player('Host');
    const b = await player('Guest');
    const c = await player('Intruder');
    const { code } = await call<{ code: string }>(a.s, 'room:create');
    expect((await call(a.s, 'invite:accept', { code })).reason).toBe('own_invite');
    expect((await call(c.s, 'invite:info', { code: 'x'.repeat(24) })).ok).toBe(false);
    expect((await call(c.s, 'invite:info', { code: '<script>' })).reason).toBe('invalid');
    expect((await call(b.s, 'invite:accept', { code })).ok).toBe(true);
    expect((await call(c.s, 'invite:accept', { code })).ok).toBe(false); // room is now private to the two
    [a, b, c].forEach((p) => p.s.close());
  });

  it('declining notifies the inviter and invalidates the link', async () => {
    const a = await player('Ann');
    const b = await player('Ben');
    const { code } = await call<{ code: string }>(a.s, 'room:create');
    const declined = once<{ name: string }>(a.s, 'invite:declined');
    expect((await call(b.s, 'invite:decline', { code })).ok).toBe(true);
    expect((await declined).name).toBe('Ben');
    expect((await call(b.s, 'invite:info', { code })).ok).toBe(false);
    a.s.close();
    b.s.close();
  });

  it('invitations expire', async () => {
    const a = await player('Slow');
    const b = await player('Late');
    const { code } = await call<{ code: string }>(a.s, 'room:create');
    await once(a.s, 'invite:expired', 4000);
    expect((await call(b.s, 'invite:info', { code })).ok).toBe(false);
    a.s.close();
    b.s.close();
  });
});

describe('reconnection', () => {
  it('pauses on disconnect and resumes when the player returns', async () => {
    const { a, b } = await privateMatch();
    const gone = once<{ connected: boolean }>(a.s, 'opponent:status');
    const paused = once<Frame>(a.s, 'frame', 3000, (f) => f.snap.phase === 'paused');
    b.s.close();
    expect((await gone).connected).toBe(false);
    await paused;
    const back = once<{ connected: boolean }>(a.s, 'opponent:status');
    const b2 = await player('Bob', b.token);
    expect(b2.session.userId).toBe(b.session.userId);
    expect((await back).connected).toBe(true);
    await once<Frame>(b2.s, 'frame', 3000, (f) => f.snap.phase === 'countdown' || f.snap.phase === 'playing');
    a.s.close();
    b2.s.close();
  });

  it('awards the win when the opponent abandons the match', async () => {
    const { a, b } = await privateMatch();
    const end = once<{ result: { winner: number; reasons: string[] } }>(a.s, 'match:end', 5000);
    b.s.close();
    const r = await end;
    expect(r.result.winner).toBe(0);
    expect(r.result.reasons[1]).toBe('disconnect');
    a.s.close();
  });

  it('rejects forged guest tokens by issuing a fresh identity', async () => {
    const p = await player('Forger', 'eyJ1aWQiOiJndWVzdF9hYmNkZWYifQ.fake');
    expect(p.session.guestToken).toBeTruthy();
    expect(p.session.userId).not.toBe('guest_abcdef');
    p.s.close();
  });
});

describe('matchmaking', () => {
  it('pairs two queued players and starts automatically; cancelling works', async () => {
    const x = await player('Xena');
    const solo = await player('Solo');
    await call(solo.s, 'queue:join');
    expect((await call<{ searching: boolean }>(solo.s, 'queue:status')).searching).toBe(true);
    await call(solo.s, 'queue:leave');
    expect((await call<{ searching: boolean }>(solo.s, 'queue:status')).searching).toBe(false);

    const y = await player('Yuri');
    const found = Promise.all([once(x.s, 'match:found'), once(y.s, 'match:found')]);
    await call(x.s, 'queue:join');
    await call(y.s, 'queue:join');
    await found;
    await once<Frame>(x.s, 'frame', 8000, playing);
    [x, y, solo].forEach((p) => p.s.close());
  });

  it('prefers players with similar ratings and widens the window over time', () => {
    const pairs: string[][] = [];
    const mm = new Matchmaker((a, b) => pairs.push([a.userId, b.userId].sort()), 0);
    mm.join('a', 1000, 0);
    mm.join('b', 1600, 0);
    expect(pairs).toEqual([]); // 600 apart: too far at first
    mm.join('c', 1050, 0);
    expect(pairs).toEqual([['a', 'c']]);
    mm.tick(31_000); // after 30 s anyone is acceptable... but b is alone
    expect(mm.size).toBe(1);
    expect(Matchmaker.window(10_000)).toBe(350);
  });
});

describe('leaderboard API', () => {
  it('serves rankings for each period', async () => {
    const res = await fetch(`${url}/api/leaderboard?period=weekly`);
    const body = await res.json();
    expect(body.period).toBe('weekly');
    expect(Array.isArray(body.entries)).toBe(true);
    expect(body.entries.length).toBeGreaterThan(0); // matches above were recorded
  });
});
