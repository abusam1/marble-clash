import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;

/** Browser client with the public anon key only. The service-role key lives on the server. */
export const supabase: SupabaseClient | null = url && anon ? createClient(url, anon) : null;
export const accountsEnabled = !!supabase;

export interface Profile {
  id: string;
  username: string;
  avatar_url: string | null;
}

export async function currentSession(): Promise<Session | null> {
  return supabase ? (await supabase.auth.getSession()).data.session : null;
}

export async function signUp(email: string, password: string, username: string) {
  if (!supabase) throw new Error('Accounts are not configured');
  const { error } = await supabase.auth.signUp({ email, password, options: { data: { username } } });
  if (error) throw error;
}

export async function signIn(email: string, password: string) {
  if (!supabase) throw new Error('Accounts are not configured');
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function signOut() {
  await supabase?.auth.signOut();
}

export async function loadProfile(id: string): Promise<Profile | null> {
  if (!supabase) return null;
  const { data } = await supabase.from('profiles').select('id, username, avatar_url').eq('id', id).maybeSingle();
  return data;
}

export async function updateProfile(id: string, patch: { username?: string; avatar_url?: string }) {
  if (!supabase) return;
  const { error } = await supabase.from('profiles').update(patch).eq('id', id);
  if (error) throw error;
}

/** Uploads an avatar image to the public `avatars` bucket under the user's own folder (enforced by storage policy). */
export async function uploadAvatar(id: string, file: File): Promise<string> {
  if (!supabase) throw new Error('Accounts are not configured');
  if (!/^image\/(png|jpeg|webp|gif)$/.test(file.type) || file.size > 1_000_000) throw new Error('Use a PNG/JPEG/WebP image under 1 MB');
  const path = `${id}/avatar-${Date.now()}`;
  const { error } = await supabase.storage.from('avatars').upload(path, file, { upsert: true, contentType: file.type });
  if (error) throw error;
  return supabase.storage.from('avatars').getPublicUrl(path).data.publicUrl;
}

export async function loadAccountStats(id: string) {
  if (!supabase) return null;
  const [stats, achievements, history] = await Promise.all([
    supabase.from('player_statistics').select('wins, losses, total_matches, total_score, rating').eq('player_id', id).maybeSingle(),
    supabase.from('player_achievements').select('achievement_id, unlocked_at').eq('player_id', id),
    supabase
      .from('match_results')
      .select('score, won, created_at, opponent_name, opponent_score, game_mode')
      .eq('player_id', id)
      .order('created_at', { ascending: false })
      .limit(20),
  ]);
  return {
    wins: stats.data?.wins ?? 0,
    losses: stats.data?.losses ?? 0,
    totalMatches: stats.data?.total_matches ?? 0,
    totalScore: Number(stats.data?.total_score ?? 0),
    rating: stats.data?.rating ?? 1000,
    achievements: (achievements.data ?? []).map((a) => ({ id: a.achievement_id as string, unlockedAt: Date.parse(a.unlocked_at) })),
    history: (history.data ?? []).map((h) => ({
      at: Date.parse(h.created_at), score: h.score, won: h.won, opponent: h.opponent_name ?? 'Guest', opponentScore: h.opponent_score ?? 0, mode: h.game_mode,
    })),
  };
}
