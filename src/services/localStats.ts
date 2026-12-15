/** Results of local (AI / practice) games. Kept on this device only: they are not server-verified, so they never affect rankings. */
export interface LocalGame {
  at: number;
  mode: 'ai' | 'practice';
  difficulty?: string;
  won: boolean | null;
  score: number;
  opponentScore?: number;
  durationMs: number;
}

const KEY = 'marble-clash:local-games';

export function loadLocalGames(): LocalGame[] {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '[]');
  } catch {
    return [];
  }
}

export function recordLocalGame(g: LocalGame) {
  try {
    localStorage.setItem(KEY, JSON.stringify([g, ...loadLocalGames()].slice(0, 50)));
  } catch {
    /* storage unavailable */
  }
}
