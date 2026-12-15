export interface QueueEntry {
  userId: string;
  rating: number;
  since: number;
}

/**
 * Skill-based queue: players are paired when their rating gap is within a window
 * that widens the longer they wait (100 points + 25 per second, open after 30 s).
 */
export class Matchmaker {
  private queue: QueueEntry[] = [];
  private timer?: NodeJS.Timeout;

  constructor(private onMatch: (a: QueueEntry, b: QueueEntry) => void, intervalMs = 1000) {
    if (intervalMs > 0) this.timer = setInterval(() => this.tick(), intervalMs);
  }

  join(userId: string, rating: number, now = Date.now()) {
    if (!this.has(userId)) this.queue.push({ userId, rating, since: now });
    this.tick(now);
  }

  leave(userId: string): boolean {
    const n = this.queue.length;
    this.queue = this.queue.filter((e) => e.userId !== userId);
    return this.queue.length !== n;
  }

  has(userId: string) {
    return this.queue.some((e) => e.userId === userId);
  }

  get size() {
    return this.queue.length;
  }

  static window(waitMs: number) {
    return waitMs >= 30_000 ? Infinity : 100 + (waitMs / 1000) * 25;
  }

  tick(now = Date.now()) {
    const q = [...this.queue].sort((a, b) => a.since - b.since); // longest waiting first
    const taken = new Set<string>();
    for (const a of q) {
      if (taken.has(a.userId)) continue;
      let best: QueueEntry | undefined;
      for (const b of q) {
        if (b === a || taken.has(b.userId)) continue;
        const gap = Math.abs(a.rating - b.rating);
        const allowed = Math.max(Matchmaker.window(now - a.since), Matchmaker.window(now - b.since));
        if (gap <= allowed && (!best || gap < Math.abs(a.rating - best.rating))) best = b;
      }
      if (best) {
        taken.add(a.userId).add(best.userId);
        this.leave(a.userId);
        this.leave(best.userId);
        this.onMatch(a, best);
      }
    }
  }

  stop() {
    if (this.timer) clearInterval(this.timer);
  }
}
