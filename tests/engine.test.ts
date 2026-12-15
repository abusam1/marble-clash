import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG, MatchHost, PlayerBoard, runPoints, type GameConfig, type Marble } from '../src/game/engine';

let id = 1;
const n = (color: number): Marble => ({ id: id++, kind: 'normal', color });
const s = (): Marble => ({ id: id++, kind: 'stone', color: -1, hp: 2 });
const cfg: GameConfig = { ...DEFAULT_CONFIG, cols: 7, rows: 9, pitchRow: 2 };
/** Builds columns from bottom-to-top colour lists; -1 = stone. */
const board = (cols: (number | null)[][], c = cfg) =>
  PlayerBoard.fromColumns(c, cols.map((col) => col.map((x) => (x === null ? null : x === -1 ? s() : n(x)))));
const pitchColors = (b: PlayerBoard) => b.pitch.map((m) => (m ? m.color : null));
/** Colours of a column, bottom first, null for empty cells. */
const colors = (b: PlayerBoard, c: number) => b.cols[c].map((m) => (m ? m.color : null));
const _ = null;

describe('column movement', () => {
  it('moves a column up and down (wrapping inside the column)', () => {
    const b = board([[0, 1, 2], [1, 2, 3], [2, 3, 4], [3, 4, 0], [4, 0, 1], [0, 1, 2], [1, 2, 3]]);
    expect(b.apply({ t: 'col', col: 0, dir: 1 })).toBe(true);
    expect(colors(b, 0)).toEqual([_, 0, 1, 2, _, _, _, _, _]); // the whole column slides through empty cells
    expect(b.apply({ t: 'col', col: 0, dir: -1 })).toBe(true);
    expect(b.apply({ t: 'col', col: 0, dir: -1 })).toBe(true);
    expect(colors(b, 0)).toEqual([1, 2, _, _, _, _, _, _, 0]); // the bottom marble wraps to the top
  });

  it('a column with a single marble can be moved onto the pitch line', () => {
    const b = board([[5], [1, 2, 3], [2, 3, 4], [3, 4, 0], [4, 0, 1], [0, 1, 2], [1, 2, 3]]);
    b.apply({ t: 'col', col: 0, dir: 1 });
    b.apply({ t: 'col', col: 0, dir: 1 });
    expect(b.pitch[0]?.color).toBe(5);
    expect(b.count(0)).toBe(1);
  });

  it('rejects movement of a column locked by a stone, and invalid input', () => {
    const b = board([[0, -1, 2], [1, 2, 3], [2, 3, 4], [3, 4, 0], [4, 0, 1], [0, 1, 2], [1, 2, 3]]);
    expect(b.apply({ t: 'col', col: 0, dir: 1 })).toBe(false);
    expect(b.apply({ t: 'col', col: 99, dir: 1 })).toBe(false);
    expect(b.apply({ t: 'col', col: 1, dir: 2 as 1 })).toBe(false);
    expect(b.stats.moves).toBe(0);
  });
});

describe('pitch line movement', () => {
  it('shifts right and wraps around', () => {
    const b = board([[9, 9, 0], [9, 9, 1], [9, 9, 2], [9, 9, 3], [9, 9, 4], [9, 9, 0], [9, 9, 1]]);
    expect(b.apply({ t: 'shift', dir: 1 })).toBe(true);
    expect(pitchColors(b)).toEqual([1, 0, 1, 2, 3, 4, 0]);
    expect(b.apply({ t: 'shift', dir: -1 })).toBe(true);
    expect(pitchColors(b)).toEqual([0, 1, 2, 3, 4, 0, 1]);
  });

  it('gaps travel with the line and nothing above or below moves', () => {
    const b = board([[9, 9, 0, 5], [9, 9], [9, 9, 2], [9, 9, 3], [9, 9, 4], [9, 9, 0], [9, 9, 1]]);
    b.apply({ t: 'shift', dir: 1 });
    expect(pitchColors(b)).toEqual([1, 0, _, 2, 3, 4, 0]);
    expect(colors(b, 0).slice(0, 4)).toEqual([9, 9, 1, 5]);
  });
});

describe('matching engine', () => {
  it('detects and removes a run of three, with score, exactly once', () => {
    const b = board([[9, 9, 0], [9, 9, 1], [9, 9, 1], [9, 9, 2, 1], [9, 9, 3], [9, 9, 4], [9, 9, 0]]);
    b.apply({ t: 'col', col: 3, dir: 1 }); // the 1 on top wraps to the bottom... not to the pitch
    expect(b.stats.matches).toBe(0);
    b.apply({ t: 'col', col: 3, dir: -1 });
    b.apply({ t: 'col', col: 3, dir: -1 }); // bring the top 1 down to the pitch row
    // column 3 is now [9,2,1,9]: pitch row = 1 -> run of three 1s
    expect(b.stats.matches).toBe(1);
    expect(b.score).toBe(runPoints(3));
    expect(b.findRuns()).toEqual([]);
  });

  it('treats rainbow marbles as wildcards', () => {
    const b = board([[9, 9, 0], [9, 9, 3], [9, 9, 3], [9, 9, 3], [9, 9, 3], [9, 9, 1], [9, 9, 2]]);
    b.cols[2][2] = { id: 999, kind: 'rainbow', color: -1 };
    b.cols[0][2] = { id: 998, kind: 'normal', color: 3 };
    expect(b.findRuns()).toEqual([{ start: 0, end: 4, len: 5 }]);
  });

  it('never matches stones or frozen marbles', () => {
    const b = board([[9, 9, 1], [9, 9, 1], [9, 9, -1], [9, 9, 1], [9, 9, 1], [9, 9, 2], [9, 9, 3]]);
    expect(b.findRuns()).toEqual([]);
    b.cols[2][2] = { id: 997, kind: 'frozen', color: 1, frozen: 5 };
    expect(b.findRuns()).toEqual([]);
  });

  it('cascades: a second match after gravity counts as a chain and sends a stone', () => {
    // pitch row = index 2. Column 3 has a 0 above its pitch 1; removing the 1-run drops 0s into place.
    const c = board([[9, 9, 2, 5], [9, 9, 4, 5], [9, 9, 1, 5], [9, 9, 1], [9, 9, 1], [9, 9, 3], [9, 9, 0]]);
    c.resolve(); // 1-run at cols 2..4 clears; col 2's 5 drops: pitch = 2,4,5,_,_ — no chain
    expect(c.stats.maxChain).toBe(1);
    const d = board([[9, 9, 1, 5], [9, 9, 1, 5], [9, 9, 1, 5], [9, 9, 2], [9, 9, 3], [9, 9, 4], [9, 9, 0]]);
    d.resolve(); // 1-run clears, the 5s drop into the pitch row -> chain 2
    expect(d.stats.maxChain).toBe(2);
    expect(d.outbox).toEqual([{ type: 'stone', count: 1 }]);
    expect(d.score).toBe(runPoints(3) + runPoints(3) * 2);
  });
});

describe('attacks', () => {
  it('a five-marble match sends a marble attack', () => {
    const b = board([[9, 9, 2], [9, 9, 2], [9, 9, 2], [9, 9, 2], [9, 9, 2], [9, 9, 4], [9, 9, 0]]);
    b.resolve();
    expect(b.outbox).toEqual([{ type: 'marbles', count: 3 }]);
    expect(b.stats.attacksSent).toBe(1);
  });

  it('a four-marble match sends a freeze attack', () => {
    const b = board([[9, 9, 2], [9, 9, 2], [9, 9, 2], [9, 9, 2], [9, 9, 3], [9, 9, 4], [9, 9, 0]]);
    b.resolve();
    expect(b.outbox).toEqual([{ type: 'freeze', count: 1 }]);
  });

  it('attacks land after the warning period and an outgoing attack cancels pending ones', () => {
    const b = board([[9, 9, 0], [9, 9, 1], [9, 9, 2], [9, 9, 3], [9, 9, 4], [9, 9, 0], [9, 9, 1]], { ...cfg, spawnTicks: 10_000, attackDelayTicks: 3 });
    b.receive({ type: 'marbles', count: 3 });
    expect(b.pending[0].ticksLeft).toBe(3);
    b.tick(); b.tick();
    expect(b.cols.flat().filter(Boolean).length).toBe(21);
    b.tick();
    expect(b.cols.flat().filter(Boolean).length).toBe(24);
    expect(b.stats.attacksReceived).toBe(1);

    const c = board([[9, 9, 2], [9, 9, 2], [9, 9, 2], [9, 9, 2], [9, 9, 2], [9, 9, 4], [9, 9, 0]]);
    c.receive({ type: 'marbles', count: 5 });
    c.resolve(); // sends 3 -> cancels 3 of the 5 incoming
    expect(c.outbox).toEqual([]);
    expect(c.pending[0].count).toBe(2);
  });

  it('the match host delivers attacks to the opponent', () => {
    const h = new MatchHost({ ...DEFAULT_CONFIG, countdownTicks: 3 }, 42);
    for (let i = 0; i < 3; i++) h.step();
    expect(h.phase).toBe('playing');
    const a = h.boards[0];
    const pr = DEFAULT_CONFIG.pitchRow;
    for (let c = 0; c < 5; c++) a.cols[c][pr] = { id: 4000 + c, kind: 'normal', color: 0 };
    for (let c = 5; c < 7; c++) a.cols[c] = a.cols[c].map((m, r) => (r === pr ? { id: 5000 + c, kind: 'stone', color: -1, hp: 9 } : r > pr ? null : m));
    for (let c = 0; c < 5; c++) for (let r = pr + 1; r < DEFAULT_CONFIG.rows; r++) a.cols[c][r] = null;
    a.resolve();
    h.step();
    expect(h.boards[1].pending.length).toBeGreaterThan(0);
    expect(h.drainEvents().some((e) => e.e === 'attackSent')).toBe(true);
  });
});

describe('special marbles', () => {
  it('bomb clears the 3x3 area around it', () => {
    const b = board([[9, 8, 7, 6], [9, 8, 1, 6], [9, 8, 1, 6], [9, 8, 2, 6], [9, 8, 3, 6], [9, 8, 4], [9, 8, 0]]);
    b.cols[3][2] = { id: 900, kind: 'bomb', color: 1 };
    b.resolve();
    // run of three 1s at cols 1..3; bomb at col 3 clears cols 2..4 rows 1..3
    expect(colors(b, 4).filter((x) => x !== null)).toEqual([9]);
    expect(b.events.some((e) => e.e === 'explode')).toBe(true);
  });

  it('bonus marble awards extra points', () => {
    const b = board([[9, 9, 2], [9, 9, 2], [9, 9, 2], [9, 9, 3], [9, 9, 4], [9, 9, 0], [9, 9, 1]]);
    b.cols[1][2] = { id: 901, kind: 'bonus', color: 2 };
    b.resolve();
    expect(b.score).toBe(runPoints(3) + 500);
  });

  it('stones crack from neighbouring matches and break into normal marbles', () => {
    const b = board([[9, 9, 2], [9, 9, 2], [9, 9, 2], [9, 9, -1], [9, 9, 4], [9, 9, 0], [9, 9, 1]]);
    b.resolve();
    const stone = b.cols[3][2]!;
    expect(stone.kind).toBe('stone');
    expect(stone.hp).toBe(1);
    b.hitStone(stone); // a fresh step would hit again
    expect(b.cols[3][2]!.kind).toBe('normal');
  });

  it('frozen marbles lock movement and thaw after their timer', () => {
    const b = board([[9, 9, 0], [9, 9, 1], [9, 9, 2], [9, 9, 3], [9, 9, 4], [9, 9, 0], [9, 9, 1]], { ...cfg, spawnTicks: 10_000 });
    b.cols[0][1] = { id: 902, kind: 'frozen', color: 9, frozen: 2 };
    expect(b.apply({ t: 'col', col: 0, dir: 1 })).toBe(false);
    b.tick(); b.tick();
    expect(b.cols[0][1]!.kind).toBe('normal');
    expect(b.apply({ t: 'col', col: 0, dir: 1 })).toBe(true);
  });
});

describe('marble entry', () => {
  it('new marbles alternate between the top and the bottom of a column', () => {
    const b = board([[9, 9, 0], [9, 9, 1], [9, 9, 2], [9, 9, 3], [9, 9, 4], [9, 9, 0], [9, 9, 1]], { ...cfg, spawnTicks: 1, minSpawnTicks: 1, specialOdds: { bomb: 0, rainbow: 0, bonus: 0 } });
    b.tick();
    b.tick();
    const spawns = b.events.filter((e) => e.e === 'spawn') as { id: number; col: number; from: string }[];
    expect(spawns.map((e) => e.from)).toEqual(['top', 'bottom']);
    const [top, bottom] = spawns;
    expect(b.cols[bottom.col][0]!.id).toBe(bottom.id); // pushed in under the column
    expect(b.cols[top.col].findIndex((m) => m?.id === top.id)).toBe(3); // fell until it met a marble
  });

  it('marbles travel towards the pitch line and stop there', () => {
    const b = board([[], [9, 9, 1], [9, 9, 2], [9, 9, 3], [9, 9, 4], [9, 9, 0], [9, 9, 1]]);
    const drop = (b as unknown as { drop(c: number, m: Marble): boolean }).drop.bind(b);
    drop(0, n(7)); // from the top into an empty column
    expect(b.pitch[0]?.color).toBe(7);
    drop(0, n(8)); // from the bottom: rises until it meets the marble on the line
    expect(colors(b, 0)).toEqual([_, 8, 7, _, _, _, _, _, _]);
  });

  it('after a match the column closes up towards the pitch line', () => {
    const b = board([[9, 9, 1, 5, _, 6], [9, 9, 1], [9, 9, 1], [9, 9, 2], [9, 9, 3], [9, 9, 4], [9, 9, 0]] ); 
    b.resolve();
    expect(colors(b, 0)).toEqual([9, 9, 5, 6, _, _, _, _, _]);
  });
});

describe('winning conditions', () => {
  it('overflowing a column loses, and the other player wins', () => {
    const h = new MatchHost({ ...DEFAULT_CONFIG, countdownTicks: 3 }, 7);
    for (let i = 0; i < 3; i++) h.step();
    const b = h.boards[1];
    b.cols = b.cols.map((col, c) => col.map((m, r) => m ?? { id: 1e6 + c * 10 + r, kind: 'stone', color: -1, hp: 9 }));
    for (let i = 0; i < 200 && h.phase === 'playing'; i++) h.step();
    expect(h.phase).toBe('ended');
    expect(h.winner).toBe(0);
    expect(h.result().reasons[1]).toBeDefined();
  });

  it('a forfeit ends the match for the opponent', () => {
    const h = new MatchHost(DEFAULT_CONFIG, 3);
    h.forfeit(0, 'disconnect');
    expect(h.phase).toBe('ended');
    expect(h.winner).toBe(1);
  });

  it('runs the countdown 3-2-1-GO and is deterministic for a seed', () => {
    const h1 = new MatchHost(DEFAULT_CONFIG, 1234);
    const h2 = new MatchHost(DEFAULT_CONFIG, 1234);
    const counts: number[] = [];
    for (let i = 0; i < 400; i++) {
      h1.step(); h2.step();
      for (const e of h1.drainEvents()) if (e.e === 'countdown') counts.push(e.n);
    }
    expect(counts).toEqual([3, 2, 1, 0]);
    expect(JSON.stringify(h1.snapshot())).toBe(JSON.stringify(h2.snapshot()));
    // both players get the same starting board
    expect(JSON.stringify(h1.boards[0].cols)).toBe(JSON.stringify(h1.boards[1].cols));
  });
});
