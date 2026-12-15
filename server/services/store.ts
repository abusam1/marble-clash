import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { BoardStats } from '../../src/game/engine';

export interface PlayerRecord {
  userId: string;
  guest: boolean;
  name: string;
  avatar: string;
  score: number;
  stats: BoardStats;
}

export interface MatchRecord {
  roomId: string;
  mode: 'private' | 'quick';
  players: [PlayerRecord, PlayerRecord];
  winnerIdx: number | null;
  startedAt: number;
  endedAt: number;
  abandoned: boolean;
}

export interface LeaderEntry {
  userId: string;
  name: string;
  avatar: string;
  score: number;
  wins: number;
  matches: number;
  rating: number;
}

export type Period = 'daily' | 'weekly' | 'all';

export interface PlayerSummary {
  wins: number;
  losses: number;
  totalMatches: number;
  totalScore: number;
  rating: number;
  achievements: { id: string; unlockedAt: number }[];
  history: { at: number; opponent: string; score: number; opponentScore: number; won: boolean | null; mode: string }[];
}

export interface RecordOutcome {
  ratings: [number, number];
  newAchievements: [string[], string[]];
}

export interface Store {
  verifyAccessToken(jwt: string): Promise<{ userId: string; name: string; avatar: string } | null>;
  getRating(userId: string): Promise<number>;
  recordMatch(m: MatchRecord): Promise<RecordOutcome>;
  leaderboard(period: Period): Promise<LeaderEntry[]>;
  summary(userId: string): Promise<PlayerSummary>;
  saveInvitation(inv: { code: string; roomId: string; inviterId: string; inviterName: string; status: string; expiresAt: number }): Promise<void>;
}

export const ACHIEVEMENTS = [
  { id: 'first_match', name: 'First Roll', description: 'Finish your first online match', icon: 'marble' },
  { id: 'first_win', name: 'Winner', description: 'Win an online match', icon: 'trophy' },
  { id: 'five_in_line', name: 'Full House', description: 'Match five marbles in one line', icon: 'five' },
  { id: 'chain_3', name: 'Chain Reaction', description: 'Make a 3x cascade', icon: 'chain' },
  { id: 'score_10k', name: 'High Roller', description: 'Score 10,000 points in one match', icon: 'star' },
  { id: 'ten_wins', name: 'Marble Master', description: 'Win 10 online matches', icon: 'crown' },
] as const;

export const START_RATING = 1000;

/** Standard Elo, K = 32. */
export function elo(ra: number, rb: number, resultA: 1 | 0.5 | 0): [number, number] {
  const ea = 1 / (1 + 10 ** ((rb - ra) / 400));
  const da = Math.round(32 * (resultA - ea));
  return [ra + da, rb - da];
}

function earned(p: PlayerRecord, won: boolean, winsAfter: number, matchesAfter: number): string[] {
  const out: string[] = [];
  if (matchesAfter === 1) out.push('first_match');
  if (won && winsAfter === 1) out.push('first_win');
  if (p.stats.bestRun >= 5) out.push('five_in_line');
  if (p.stats.maxChain >= 3) out.push('chain_3');
  if (p.score >= 10_000) out.push('score_10k');
  if (won && winsAfter >= 10) out.push('ten_wins');
  return out;
}

const periodStart = (p: Period) => (p === 'daily' ? Date.now() - 86_400_000 : p === 'weekly' ? Date.now() - 7 * 86_400_000 : 0);

/** In-memory store: used for guests, for development and when Supabase is not configured. */
export class MemoryStore implements Store {
  private players = new Map<string, { name: string; avatar: string; rating: number; wins: number; losses: number; matches: number; score: number; ach: Map<string, number> }>();
  private results: { userId: string; at: number; score: number; won: boolean | null; opponent: string; opponentScore: number; mode: string }[] = [];
  invitations: { code: string; status: string }[] = [];

  private p(userId: string, name = 'Player', avatar = 'marble:0') {
    let p = this.players.get(userId);
    if (!p) this.players.set(userId, (p = { name, avatar, rating: START_RATING, wins: 0, losses: 0, matches: 0, score: 0, ach: new Map() }));
    return p;
  }

  async verifyAccessToken() {
    return null;
  }

  async getRating(userId: string) {
    return this.players.get(userId)?.rating ?? START_RATING;
  }

  async recordMatch(m: MatchRecord): Promise<RecordOutcome> {
    const [a, b] = m.players;
    const pa = this.p(a.userId, a.name, a.avatar);
    const pb = this.p(b.userId, b.name, b.avatar);
    const res: 1 | 0.5 | 0 = m.winnerIdx === 0 ? 1 : m.winnerIdx === 1 ? 0 : 0.5;
    [pa.rating, pb.rating] = elo(pa.rating, pb.rating, res);
    const newAch: [string[], string[]] = [[], []];
    [pa, pb].forEach((p, i) => {
      const rec = m.players[i];
      const won = m.winnerIdx === i;
      p.name = rec.name;
      p.avatar = rec.avatar;
      p.matches++;
      p.score += rec.score;
      if (won) p.wins++;
      else if (m.winnerIdx !== null) p.losses++;
      for (const id of earned(rec, won, p.wins, p.matches)) {
        if (!p.ach.has(id)) {
          p.ach.set(id, Date.now());
          newAch[i].push(id);
        }
      }
      const other = m.players[1 - i];
      this.results.push({
        userId: rec.userId, at: m.endedAt, score: rec.score, won: m.winnerIdx === null ? null : won,
        opponent: other.name, opponentScore: other.score, mode: m.mode,
      });
    });
    return { ratings: [pa.rating, pb.rating], newAchievements: newAch };
  }

  async leaderboard(period: Period): Promise<LeaderEntry[]> {
    const since = periodStart(period);
    const agg = new Map<string, LeaderEntry>();
    for (const r of this.results) {
      if (r.at < since) continue;
      const p = this.players.get(r.userId)!;
      const e = agg.get(r.userId) ?? { userId: r.userId, name: p.name, avatar: p.avatar, score: 0, wins: 0, matches: 0, rating: p.rating };
      e.score += r.score;
      e.matches++;
      if (r.won) e.wins++;
      agg.set(r.userId, e);
    }
    return [...agg.values()].sort((x, y) => y.score - x.score).slice(0, 50);
  }

  async summary(userId: string): Promise<PlayerSummary> {
    const p = this.players.get(userId);
    return {
      wins: p?.wins ?? 0,
      losses: p?.losses ?? 0,
      totalMatches: p?.matches ?? 0,
      totalScore: p?.score ?? 0,
      rating: p?.rating ?? START_RATING,
      achievements: p ? [...p.ach].map(([id, unlockedAt]) => ({ id, unlockedAt })) : [],
      history: this.results.filter((r) => r.userId === userId).slice(-20).reverse()
        .map(({ at, opponent, score, opponentScore, won, mode }) => ({ at, opponent, score, opponentScore, won, mode })),
    };
  }

  async saveInvitation(inv: { code: string; status: string }) {
    const existing = this.invitations.find((i) => i.code === inv.code);
    if (existing) existing.status = inv.status;
    else this.invitations.push({ code: inv.code, status: inv.status });
  }
}

/**
 * Supabase-backed store for registered players (service-role key, server only).
 * Guests are not in auth.users, so their data stays in the in-memory store.
 */
export class SupabaseStore implements Store {
  private db: SupabaseClient;
  private guests = new MemoryStore();

  constructor(url: string, serviceKey: string) {
    this.db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  }

  async verifyAccessToken(jwt: string) {
    const { data, error } = await this.db.auth.getUser(jwt);
    if (error || !data.user) return null;
    const { data: prof } = await this.db.from('profiles').select('username, avatar_url').eq('id', data.user.id).maybeSingle();
    return { userId: data.user.id, name: prof?.username ?? 'Player', avatar: prof?.avatar_url ?? 'marble:0' };
  }

  async getRating(userId: string) {
    if (userId.startsWith('guest_')) return this.guests.getRating(userId);
    const { data } = await this.db.from('player_statistics').select('rating').eq('player_id', userId).maybeSingle();
    return data?.rating ?? START_RATING;
  }

  async recordMatch(m: MatchRecord): Promise<RecordOutcome> {
    const guestOutcome = await this.guests.recordMatch(m); // keeps guest stats + gives Elo for mixed games
    const [a, b] = m.players;
    const ra = await this.getRating(a.userId);
    const rb = await this.getRating(b.userId);
    const res: 1 | 0.5 | 0 = m.winnerIdx === 0 ? 1 : m.winnerIdx === 1 ? 0 : 0.5;
    const ratings = elo(ra, rb, res);
    const registered = m.players.map((p) => !p.guest);
    if (!registered.some(Boolean)) return guestOutcome;

    // one atomic RPC (see supabase/migrations): session + results + statistics + achievements
    const { data, error } = await this.db.rpc('record_match', {
      payload: {
        room_id: m.roomId,
        game_mode: m.mode,
        status: m.abandoned ? 'abandoned' : 'finished',
        started_at: new Date(m.startedAt).toISOString(),
        ended_at: new Date(m.endedAt).toISOString(),
        winner_index: m.winnerIdx,
        players: m.players.map((p, i) => ({
          id: p.guest ? null : p.userId,
          score: p.score,
          rating: ratings[i],
          matches: p.stats.matches,
          attacks: p.stats.attacksSent,
          best_run: p.stats.bestRun,
          max_chain: p.stats.maxChain,
        })),
      },
    });
    if (error) {
      console.error('[supabase] record_match failed', error.message);
      return guestOutcome;
    }
    const unlocked = (data ?? {}) as Record<string, string[]>;
    return {
      ratings: [registered[0] ? ratings[0] : guestOutcome.ratings[0], registered[1] ? ratings[1] : guestOutcome.ratings[1]],
      newAchievements: [
        registered[0] ? unlocked[a.userId] ?? [] : guestOutcome.newAchievements[0],
        registered[1] ? unlocked[b.userId] ?? [] : guestOutcome.newAchievements[1],
      ],
    };
  }

  async leaderboard(period: Period): Promise<LeaderEntry[]> {
    const { data, error } = await this.db.rpc('get_leaderboard', { period, lim: 50 });
    if (error) {
      console.error('[supabase] leaderboard', error.message);
      return [];
    }
    return (data as { player_id: string; username: string; avatar_url: string | null; score: number; wins: number; matches: number; rating: number }[])
      .map((r) => ({ userId: r.player_id, name: r.username, avatar: r.avatar_url ?? 'marble:0', score: Number(r.score), wins: Number(r.wins), matches: Number(r.matches), rating: r.rating }));
  }

  async summary(userId: string): Promise<PlayerSummary> {
    return this.guests.summary(userId); // registered players read their own data from Supabase (RLS)
  }

  async saveInvitation(inv: { code: string; roomId: string; inviterId: string; inviterName: string; status: string; expiresAt: number }) {
    const { error } = await this.db.from('game_invitations').upsert(
      {
        invitation_code: inv.code, room_id: inv.roomId, inviter_id: inv.inviterId.startsWith('guest_') ? null : inv.inviterId,
        inviter_name: inv.inviterName, status: inv.status, expires_at: new Date(inv.expiresAt).toISOString(),
      },
      { onConflict: 'invitation_code' },
    );
    if (error) console.error('[supabase] invitation', error.message);
  }
}
