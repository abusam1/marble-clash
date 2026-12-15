// Tunable game configuration. Everything balance-related lives here.

export const TICK_MS = 50; // 20 simulation ticks per second
export const TICKS_PER_SECOND = 1000 / TICK_MS;

export interface GameConfig {
  cols: number;
  rows: number;
  /** Row index (from the bottom) of the PITCH LINE. */
  pitchRow: number;
  colorCount: number;
  startHeight: number;
  /** Spawn interval at level 1, in ticks. */
  spawnTicks: number;
  /** Fastest spawn interval, in ticks. */
  minSpawnTicks: number;
  /** Ticks per level (spawn speed increases each level). */
  levelTicks: number;
  /** From this level on every spawn drops two marbles, so every match ends. */
  suddenDeathLevel: number;
  /** Warning period before an attack lands. */
  attackDelayTicks: number;
  freezeTicks: number;
  stoneHp: number;
  /** Spawn probabilities for special marbles (the rest are normal). */
  specialOdds: { bomb: number; rainbow: number; bonus: number };
  countdownTicks: number;
}

export const DEFAULT_CONFIG: GameConfig = {
  cols: 7,
  rows: 9,
  pitchRow: 4,
  colorCount: 5,
  startHeight: 6,
  spawnTicks: 50, // 2.5 s
  minSpawnTicks: 10, // 0.5 s
  levelTicks: 30 * 20, // a new level every 30 s
  suddenDeathLevel: 10, // 4.5 minutes
  attackDelayTicks: 40, // 2 s warning
  freezeTicks: 100, // 5 s
  stoneHp: 2,
  specialOdds: { bomb: 0.03, rainbow: 0.03, bonus: 0.04 },
  countdownTicks: 3 * 20, // 3, 2, 1 then GO
};

export type Difficulty = 'easy' | 'medium' | 'hard';

/** Board pace for local games. Online games always use DEFAULT_CONFIG. */
export function configFor(mode: 'ai' | 'practice' | 'online', difficulty: Difficulty = 'medium'): GameConfig {
  if (mode === 'practice') return { ...DEFAULT_CONFIG, spawnTicks: 70, minSpawnTicks: 30 };
  if (mode === 'ai' && difficulty === 'easy') return { ...DEFAULT_CONFIG, colorCount: 4, spawnTicks: 60 };
  if (mode === 'ai' && difficulty === 'hard') return { ...DEFAULT_CONFIG, colorCount: 6, spawnTicks: 44 };
  return DEFAULT_CONFIG;
}

/** Points per run length; runs longer than 7 extrapolate. */
export function runPoints(len: number): number {
  const table: Record<number, number> = { 3: 100, 4: 250, 5: 500, 6: 800, 7: 1200 };
  return table[len] ?? 1200 + (len - 7) * 400;
}

export const BONUS_MARBLE_POINTS = 500;
export const STONE_BREAK_POINTS = 150;
