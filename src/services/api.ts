import { SERVER_URL } from '../multiplayer/NetClient';

export interface LeaderEntry {
  userId: string;
  name: string;
  avatar: string;
  score: number;
  wins: number;
  matches: number;
  rating: number;
}

export async function fetchLeaderboard(period: 'daily' | 'weekly' | 'all'): Promise<LeaderEntry[]> {
  if (!SERVER_URL) return [];
  const res = await fetch(`${SERVER_URL}/api/leaderboard?period=${period}`);
  if (!res.ok) throw new Error('Leaderboard unavailable');
  return (await res.json()).entries;
}
