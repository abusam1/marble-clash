import { moduleOf, type EffectContext } from '../entities/marbles';
import { runPoints, STONE_BREAK_POINTS, type GameConfig } from './config';
import { Rng } from './rng';
import type {
  Action, Attack, BoardSnapshot, BoardStats, Column, GameEvent, LoseReason, Marble, PendingAttack,
} from './types';

export interface Run {
  start: number; // first column (inclusive)
  end: number; // last column (inclusive)
  len: number;
}

type BoardEvent = Parameters<EffectContext['emit']>[0];

/**
 * One player's board. Pure simulation: no timers, no rendering, no networking.
 * The server runs it authoritatively; clients run it for AI / practice games.
 */
export class PlayerBoard implements EffectContext {
  cols: Column[] = [];
  score = 0;
  alive = true;
  loseReason?: LoseReason;
  level = 1;
  pending: PendingAttack[] = [];
  /** Attacks produced by this board, collected by the MatchHost. */
  outbox: Attack[] = [];
  events: GameEvent[] = [];
  stats: BoardStats = { matches: 0, attacksSent: 0, attacksReceived: 0, maxChain: 0, bestRun: 0, moves: 0 };

  private ticks = 0;
  private spawnTimer: number;
  private nextId = 1;
  /** New marbles alternate: one drops in from the top, the next pushes up from the bottom. */
  private fromBottom = false;
  private rng: Rng; // shared seed with the opponent: identical spawn sequence is fair
  private attackRng: Rng;
  // per-resolution-step scratch state
  private removing = new Set<Marble>();
  private hitThisStep = new Set<Marble>();

  constructor(readonly cfg: GameConfig, seed: number, readonly index = 0, fill = true) {
    this.rng = new Rng(seed);
    this.attackRng = new Rng(seed ^ (0x9e3779b9 * (index + 1)));
    this.spawnTimer = cfg.spawnTicks;
    if (fill) this.fillInitial();
  }

  // ---------- queries ----------

  get pitch(): (Marble | undefined)[] {
    return this.cols.map((c) => c[this.cfg.pitchRow] ?? undefined);
  }

  cellAt(col: number, row: number): Marble | undefined {
    return this.cols[col]?.[row] ?? undefined;
  }

  canRotate(col: number): boolean {
    const c = this.cols[col];
    return !!c && c.some(Boolean) && !c.some((m) => m && moduleOf(m.kind).locksColumn(m));
  }

  canShift(): boolean {
    const p = this.pitch;
    return p.some(Boolean) && !p.some((m) => m && moduleOf(m.kind).locksPitch(m));
  }

  legalActions(): Action[] {
    const out: Action[] = [];
    for (let c = 0; c < this.cfg.cols; c++) {
      if (this.canRotate(c)) out.push({ t: 'col', col: c, dir: 1 }, { t: 'col', col: c, dir: -1 });
    }
    if (this.canShift()) out.push({ t: 'shift', dir: 1 }, { t: 'shift', dir: -1 });
    return out;
  }

  /** Runs of 3+ matching marbles on the pitch line (no wrap-around). Rainbows are wildcards. */
  findRuns(): Run[] {
    const p = this.pitch;
    const runs: Run[] = [];
    let i = 0;
    while (i < p.length) {
      const first = p[i];
      if (!first || moduleOf(first.kind).matchColor(first) === null) {
        i++;
        continue;
      }
      let color: number | null = null;
      let j = i;
      for (; j < p.length; j++) {
        const m = p[j];
        if (!m) break;
        const mc = moduleOf(m.kind).matchColor(m);
        if (mc === null) break;
        if (mc === 'any') continue;
        if (color === null) color = mc;
        else if (mc !== color) break;
      }
      const len = j - i;
      if (len >= 3) {
        runs.push({ start: i, end: j - 1, len });
        i = j;
      } else {
        // restart after the first concrete marble so trailing wildcards can start a new run
        i++;
      }
    }
    return runs;
  }

  /** Number of marbles in a column. */
  count(col: number): number {
    return this.cols[col].filter(Boolean).length;
  }

  // ---------- player actions ----------

  /** Applies a validated action. Returns false (and changes nothing) if illegal. */
  apply(a: Action): boolean {
    if (!this.alive) return false;
    if (a.t === 'col') {
      if (!Number.isInteger(a.col) || (a.dir !== 1 && a.dir !== -1) || !this.canRotate(a.col)) return false;
      const c = this.cols[a.col];
      // the whole column slides one cell, empty cells included; the end cell wraps around
      if (a.dir === 1) c.unshift(c.pop()!);
      else c.push(c.shift()!);
      this.events.push({ e: 'move', p: this.index, col: a.col, dir: a.dir });
    } else if (a.t === 'shift') {
      if ((a.dir !== 1 && a.dir !== -1) || !this.canShift()) return false;
      this.shiftPitch(a.dir);
      this.events.push({ e: 'shift', p: this.index, dir: a.dir });
    } else return false;
    this.stats.moves++;
    this.resolve();
    return true;
  }

  private shiftPitch(dir: 1 | -1) {
    const pr = this.cfg.pitchRow;
    const row = this.pitch;
    const n = row.length;
    const shifted = row.map((_, i) => row[(i - dir + n) % n]); // wraps around
    for (let c = 0; c < n; c++) this.cols[c][pr] = shifted[c] ?? null; // gaps travel with the line
  }

  // ---------- simulation ----------

  tick() {
    if (!this.alive) return;
    this.ticks++;
    this.level = 1 + Math.floor(this.ticks / this.cfg.levelTicks);

    let thawed = false;
    for (const col of this.cols) {
      for (const m of col) {
        if (!m) continue;
        const mod = moduleOf(m.kind);
        if (mod.onTick) {
          const before = m.kind;
          mod.onTick(this, m);
          if (m.kind !== before) thawed = true;
        }
      }
    }
    if (thawed) this.resolve();

    for (const p of this.pending) p.ticksLeft--;
    while (this.alive && this.pending.length && this.pending[0].ticksLeft <= 0) {
      this.land(this.pending.shift()!);
    }

    if (--this.spawnTimer <= 0 && this.alive) {
      this.spawn();
      if (this.level >= this.cfg.suddenDeathLevel && this.alive) this.spawn();
      this.spawnTimer = Math.max(this.cfg.minSpawnTicks, this.cfg.spawnTicks - (this.level - 1) * 5);
    }
    // stuck = marbles on the board but none can move (an empty board is a cleared board, not a loss)
    const stuck = this.cols.some((c) => c.some(Boolean)) && !this.cols.some((c) => c.some((m) => m?.kind === 'frozen'));
    if (this.alive && stuck && this.legalActions().length === 0) {
      this.lose('blocked');
    }
  }

  receive(a: Attack) {
    if (a.count > 0) this.pending.push({ ...a, ticksLeft: this.cfg.attackDelayTicks });
  }

  lose(reason: LoseReason) {
    if (!this.alive) return;
    this.alive = false;
    this.loseReason = reason;
    this.events.push({ e: 'lose', p: this.index, reason });
  }

  private spawn() {
    // "two random choices": the marble drops into the shorter of two random columns,
    // so the board fills evenly and overflow means the whole board is genuinely crowded
    const c1 = this.rng.int(this.cfg.cols);
    const c2 = this.rng.int(this.cfg.cols);
    const col = this.count(c2) < this.count(c1) ? c2 : c1;
    const r = this.rng.next();
    const { bomb, rainbow, bonus } = this.cfg.specialOdds;
    const color = this.rng.int(this.cfg.colorCount);
    const kind = r < bomb ? 'bomb' : r < bomb + rainbow ? 'rainbow' : r < bomb + rainbow + bonus ? 'bonus' : 'normal';
    const m: Marble = { id: this.nextId++, kind, color: kind === 'rainbow' ? -1 : color };
    if (this.drop(col, m)) this.resolve();
  }

  /**
   * Adds a marble to a column, alternating top and bottom. It travels towards the pitch line
   * until it meets another marble; if the entry cell is taken it pushes the column in.
   * A completely full column overflows and loses the game.
   */
  private drop(col: number, m: Marble, attack = false): boolean {
    const c = this.cols[col];
    const { rows, pitchRow: p } = this.cfg;
    if (c.every(Boolean)) {
      this.lose('overflow');
      return false;
    }
    const from = this.fromBottom ? 'bottom' : 'top';
    this.fromBottom = !this.fromBottom;
    if (from === 'top') {
      if (c[rows - 1]) {
        let g = rows - 1;
        while (c[g]) g--; // first gap below; exists because the column is not full
        for (let r = g; r < rows - 1; r++) c[r] = c[r + 1];
        c[rows - 1] = m;
      } else {
        let r = rows - 1;
        while (r - 1 >= p && !c[r - 1]) r--;
        c[r] = m;
      }
    } else if (c[0]) {
      let g = 0;
      while (c[g]) g++;
      for (let r = g; r > 0; r--) c[r] = c[r - 1];
      c[0] = m;
    } else {
      let r = 0;
      while (r + 1 <= p && !c[r + 1]) r++;
      c[r] = m;
    }
    this.events.push({ e: 'spawn', p: this.index, id: m.id, col, from, attack });
    return true;
  }

  private land(a: PendingAttack) {
    this.stats.attacksReceived++;
    this.events.push({ e: 'attackLanded', p: this.index, attack: { type: a.type, count: a.count } });
    const r = this.attackRng;
    for (let k = 0; k < a.count && this.alive; k++) {
      if (a.type === 'freeze') {
        const targets = this.cols.flat().filter((m): m is Marble => m?.kind === 'normal');
        if (!targets.length) break;
        const t = targets[r.int(targets.length)];
        t.kind = 'frozen';
        t.frozen = this.cfg.freezeTicks;
      } else {
        const m: Marble =
          a.type === 'stone'
            ? { id: this.nextId++, kind: 'stone', color: -1, hp: this.cfg.stoneHp }
            : { id: this.nextId++, kind: 'normal', color: r.int(this.cfg.colorCount) };
        this.drop(r.int(this.cfg.cols), m, true);
      }
    }
    if (this.alive) this.resolve();
  }

  /** The matching engine: clears runs on the pitch line, cascades, scores and produces attacks. */
  resolve() {
    const pr = this.cfg.pitchRow;
    let chain = 0;
    const outgoing: Attack[] = [];
    for (;;) {
      const runs = this.findRuns();
      if (!runs.length) break;
      chain++;
      this.removing = new Set();
      this.hitThisStep = new Set();
      const touched = new Set<number>();

      for (const run of runs) {
        const marbles: Marble[] = [];
        for (let c = run.start; c <= run.end; c++) {
          const m = this.cols[c][pr]!;
          marbles.push(m);
          this.removing.add(m);
          touched.add(c);
        }
        const points = runPoints(run.len) * chain;
        this.score += points;
        this.stats.matches++;
        this.stats.bestRun = Math.max(this.stats.bestRun, run.len);
        this.events.push({
          e: 'match', p: this.index, ids: marbles.map((m) => m.id), len: run.len, chain, points,
          col: (run.start + run.end) / 2,
        });
        // stones next to a run on the pitch line crack
        for (const c of [run.start - 1, run.end + 1]) {
          const s = this.cols[c]?.[pr];
          if (s?.kind === 'stone') this.hitStone(s);
        }
        if (run.len >= 5) outgoing.push({ type: 'marbles', count: 3 + 2 * (run.len - 5) });
        else if (run.len === 4) outgoing.push({ type: 'freeze', count: 1 });
      }

      // special effects of matched marbles (bombs, bonus); may add more marbles to `removing`
      for (const m of [...this.removing]) {
        const col = this.cols.findIndex((c) => c.includes(m));
        const row = this.cols[col].indexOf(m);
        moduleOf(m.kind).onMatched?.(this, m, col, row);
      }
      for (const m of this.removing) touched.add(this.cols.findIndex((c) => c.includes(m)));
      // stones in a column that lost marbles take a hit
      for (const c of touched) for (const m of this.cols[c]) if (m?.kind === 'stone') this.hitStone(m);

      for (const c of touched) {
        this.cols[c] = this.cols[c].map((m) => (m && this.removing.has(m) ? null : m));
        this.settle(c);
      }
    }
    this.hitThisStep = new Set();
    if (chain > 0) {
      this.stats.maxChain = Math.max(this.stats.maxChain, chain);
      if (chain >= 2) outgoing.push({ type: 'stone', count: chain - 1 });
      for (const a of outgoing) this.sendAttack(a);
    }
  }

  /** After a match, marbles in that column close up towards the pitch line from both sides. */
  private settle(c: number) {
    const { rows, pitchRow: p } = this.cfg;
    const col = this.cols[c];
    const upper = col.slice(p).filter(Boolean);
    const lower = col.slice(0, p).filter(Boolean);
    const next: Column = Array(rows).fill(null);
    upper.forEach((m, i) => (next[p + i] = m));
    lower.forEach((m, i) => (next[p - lower.length + i] = m));
    this.cols[c] = next;
  }

  /** Outgoing attacks first cancel incoming ones still in their warning period. */
  private sendAttack(a: Attack) {
    let amount = a.count;
    let cancelled = 0;
    while (amount > 0 && this.pending.length) {
      const p = this.pending[0];
      const d = Math.min(p.count, amount);
      p.count -= d;
      amount -= d;
      cancelled += d;
      if (p.count <= 0) this.pending.shift();
    }
    if (cancelled) this.events.push({ e: 'attackCancelled', p: this.index, amount: cancelled });
    if (amount > 0) {
      const sent = { type: a.type, count: amount };
      this.outbox.push(sent);
      this.stats.attacksSent++;
      this.events.push({ e: 'attackSent', p: this.index, attack: sent });
    }
  }

  // ---------- EffectContext ----------

  remove(m: Marble) {
    this.removing.add(m);
  }

  hitStone(m: Marble) {
    if (this.hitThisStep.has(m)) return;
    this.hitThisStep.add(m);
    moduleOf(m.kind).onHit?.(this, m);
    if (m.kind !== 'stone') this.score += STONE_BREAK_POINTS;
  }

  addPoints(points: number) {
    this.score += points;
  }

  randomColor(): number {
    return this.attackRng.int(this.cfg.colorCount);
  }

  emit(ev: BoardEvent) {
    this.events.push({ ...ev, p: this.index } as GameEvent);
  }

  // ---------- setup / serialisation ----------

  private fillInitial() {
    const { cols, rows, startHeight, colorCount, pitchRow } = this.cfg;
    for (let c = 0; c < cols; c++) {
      // marbles start grouped around the pitch line, a little uneven
      const h = startHeight - (this.rng.next() < 0.3 ? 1 : 0);
      const first = Math.max(0, pitchRow - Math.floor(h / 2) - (this.rng.next() < 0.5 ? 1 : 0));
      const col: Column = Array(rows).fill(null);
      for (let r = first; r < Math.min(rows, first + h); r++) col[r] = { id: this.nextId++, kind: 'normal', color: this.rng.int(colorCount) };
      this.cols.push(col);
    }
    // no free matches at the start
    for (let guard = 0; guard < 100; guard++) {
      const runs = this.findRuns();
      if (!runs.length) break;
      const m = this.cols[runs[0].start + 1][pitchRow]!;
      m.color = (m.color + 1) % colorCount;
    }
  }

  snapshot(): BoardSnapshot {
    return {
      cols: this.cols.map((c) => c.map((m) => (m ? { ...m } : null))),
      score: this.score,
      alive: this.alive,
      pending: this.pending.map((p) => ({ ...p })),
      stats: { ...this.stats },
      level: this.level,
      loseReason: this.loseReason,
    };
  }

  /** Deep copy for AI look-ahead. Events/outbox of the clone are discarded by callers. */
  clone(): PlayerBoard {
    const b = new PlayerBoard(this.cfg, 0, this.index, false);
    b.cols = this.cols.map((c) => c.map((m) => (m ? { ...m } : null)));
    b.score = this.score;
    b.pending = this.pending.map((p) => ({ ...p }));
    b.level = this.level;
    return b;
  }

  /** Builds a board from explicit columns, bottom first; short columns are padded with empty cells. */
  static fromColumns(cfg: GameConfig, cols: (Marble | null)[][], seed = 1): PlayerBoard {
    const b = new PlayerBoard(cfg, seed, 0, false);
    b.cols = cols.map((c) => [...c, ...Array(Math.max(0, cfg.rows - c.length)).fill(null)]);
    b.nextId = Math.max(0, ...cols.flat().map((m) => m?.id ?? 0)) + 1;
    return b;
  }
}
