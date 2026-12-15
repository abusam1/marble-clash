import { randomBytes } from 'node:crypto';

const num = (v: string | undefined, d: number) => (v && !Number.isNaN(Number(v)) ? Number(v) : d);

export interface ServerConfig {
  port: number;
  clientOrigins: string[];
  guestSecret: string;
  inviteTtlMs: number;
  reconnectGraceMs: number;
  supabaseUrl?: string;
  supabaseServiceKey?: string;
}

export function loadConfig(env = process.env): ServerConfig {
  const guestSecret = env.GUEST_TOKEN_SECRET || randomBytes(32).toString('hex');
  if (!env.GUEST_TOKEN_SECRET && env.NODE_ENV === 'production') {
    console.warn('[config] GUEST_TOKEN_SECRET not set: guest sessions will not survive a server restart');
  }
  return {
    port: num(env.PORT, 3001),
    clientOrigins: (env.CLIENT_ORIGIN || 'http://localhost:5173').split(',').map((s) => s.trim()).filter(Boolean),
    guestSecret,
    inviteTtlMs: num(env.INVITE_TTL_MINUTES, 30) * 60_000,
    reconnectGraceMs: num(env.RECONNECT_GRACE_SECONDS, 30) * 1000,
    supabaseUrl: env.SUPABASE_URL || undefined,
    supabaseServiceKey: env.SUPABASE_SERVICE_ROLE_KEY || undefined,
  };
}
