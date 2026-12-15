import { describe, expect, it } from 'vitest';
import { AIController, AI_PROFILES, simulate } from '../src/game/ai/AIController';
import { DEFAULT_CONFIG, MatchHost, PlayerBoard, type Marble } from '../src/game/engine';

let id = 1;
const cfg = { ...DEFAULT_CONFIG, pitchRow: 2 };
const board = (cols: number[][]) =>
  PlayerBoard.fromColumns(cfg, cols.map((c) => c.map((color): Marble => ({ id: id++, kind: 'normal', color }))));

/** Plays a full headless match between two AIs and returns the winner index. */
function playAI(a: 'easy' | 'medium' | 'hard', b: 'easy' | 'medium' | 'hard', seed: number) {
  const host = new MatchHost(DEFAULT_CONFIG, seed);
  const ais = [new AIController(a, seed + 1), new AIController(b, seed + 2)];
  for (let t = 0; t < 20 * 60 * 6 && host.phase !== 'ended'; t++) {
    host.step();
    ais.forEach((ai, i) => {
      const act = ai.update(host.boards[i]);
      if (act) host.act(i, act);
    });
  }
  return host;
}

describe('AI', () => {
  it('only produces legal actions', () => {
    const b = board([[0, 1, 2], [1, 2, 3], [2, 3, 4], [3, 4, 0], [4, 0, 1], [0, 1, 2], [1, 2, 3]]);
    for (const d of ['easy', 'medium', 'hard'] as const) {
      const ai = new AIController(d, 5);
      for (let i = 0; i < 20; i++) {
        const a = ai.choose(b)!;
        expect(b.legalActions()).toContainEqual(a);
      }
    }
  });

  it('medium and hard take an available match; hard prefers a five-marble attack', () => {
    // pitch row: 1 1 0 1 1 2 2. Rotating column 2 down brings a 1 onto the pitch line -> five 1s.
    const b = board([[9, 8, 1], [8, 9, 1], [8, 9, 0, 1], [9, 8, 1], [8, 9, 1], [9, 8, 2], [8, 9, 2]]);
    const hard = new AIController('hard', 1).choose(b)!;
    expect(simulate(b, hard).outbox.some((a) => a.type === 'marbles')).toBe(true);
    const med = new AIController('medium', 1).choose(b)!;
    expect(simulate(b, med).score).toBeGreaterThan(b.score);
  });

  it('difficulty profiles are genuinely different', () => {
    expect(AI_PROFILES.easy.thinkTicks).toBeGreaterThan(AI_PROFILES.hard.thinkTicks);
    expect(AI_PROFILES.easy.depth).toBeLessThan(AI_PROFILES.hard.depth);
    expect(AI_PROFILES.easy.mistakeRate).toBeGreaterThan(AI_PROFILES.hard.mistakeRate);
  });

  it('hard beats easy in full headless matches', () => {
    let hardWins = 0;
    for (const seed of [11, 22, 33]) {
      const h = playAI('hard', 'easy', seed);
      expect(h.phase).toBe('ended');
      if (h.winner === 0) hardWins++;
    }
    expect(hardWins).toBeGreaterThanOrEqual(2);
  });
});
