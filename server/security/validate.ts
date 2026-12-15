import type { Action } from '../../src/game/engine';

/** Strict validation of untrusted action payloads coming from clients. */
export function parseAction(x: unknown): Action | null {
  if (!x || typeof x !== 'object') return null;
  const a = x as Record<string, unknown>;
  if (a.t === 'col' && Number.isInteger(a.col) && (a.col as number) >= 0 && (a.col as number) < 32 && (a.dir === 1 || a.dir === -1)) {
    return { t: 'col', col: a.col as number, dir: a.dir };
  }
  if (a.t === 'shift' && (a.dir === 1 || a.dir === -1)) return { t: 'shift', dir: a.dir };
  return null;
}

export function sanitizeName(x: unknown, fallback = 'Player'): string {
  if (typeof x !== 'string') return fallback;
  const s = x.normalize('NFKC').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 20);
  return s.length >= 2 ? s : fallback;
}

/** Avatars are either preset ids ("marble:3") or https URLs (Supabase storage). */
export function sanitizeAvatar(x: unknown): string {
  if (typeof x !== 'string') return 'marble:0';
  if (/^marble:[0-9]$/.test(x)) return x;
  if (/^https:\/\/[^\s"'<>]{1,300}$/.test(x)) return x;
  return 'marble:0';
}

export const isInviteCode = (x: unknown): x is string => typeof x === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(x);
