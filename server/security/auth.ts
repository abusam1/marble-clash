import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import type { Store } from '../services/store';
import { sanitizeAvatar, sanitizeName } from './validate';

export interface Identity {
  userId: string;
  name: string;
  avatar: string;
  guest: boolean;
}

const GUEST_TTL_MS = 30 * 24 * 3600_000;

function sign(secret: string, payload: string) {
  return createHmac('sha256', secret).update(payload).digest('base64url');
}

/** Guest tokens are HMAC-signed so a guest keeps the same id across reconnects but cannot forge another id. */
export function issueGuestToken(secret: string, userId = 'guest_' + randomBytes(9).toString('base64url')) {
  const payload = Buffer.from(JSON.stringify({ uid: userId, exp: Date.now() + GUEST_TTL_MS })).toString('base64url');
  return { userId, token: `${payload}.${sign(secret, payload)}` };
}

export function verifyGuestToken(secret: string, token: unknown): string | null {
  if (typeof token !== 'string' || token.length > 400) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = Buffer.from(sign(secret, payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { uid, exp } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    return typeof uid === 'string' && /^guest_[A-Za-z0-9_-]{6,20}$/.test(uid) && exp > Date.now() ? uid : null;
  } catch {
    return null;
  }
}

export interface HandshakeAuth {
  guestToken?: unknown;
  accessToken?: unknown; // Supabase JWT for registered players
  name?: unknown;
  avatar?: unknown;
}

/**
 * Resolves who is connecting. Registered players are verified against Supabase;
 * everyone else gets (or keeps) a signed guest identity.
 */
export async function authenticate(
  auth: HandshakeAuth,
  secret: string,
  store: Store,
): Promise<{ identity: Identity; guestToken?: string }> {
  if (typeof auth.accessToken === 'string' && auth.accessToken.length < 4000) {
    const user = await store.verifyAccessToken(auth.accessToken);
    if (user) return { identity: { ...user, guest: false } };
  }
  let userId = verifyGuestToken(secret, auth.guestToken);
  let guestToken: string | undefined;
  if (!userId) ({ userId, token: guestToken } = issueGuestToken(secret));
  return {
    identity: { userId, name: sanitizeName(auth.name, 'Guest-' + userId.slice(6, 10)), avatar: sanitizeAvatar(auth.avatar), guest: true },
    guestToken,
  };
}
