/** Token bucket: `capacity` burst, refilled at `perSecond`. */
export class TokenBucket {
  private tokens: number;
  private last = Date.now();
  constructor(private capacity: number, private perSecond: number) {
    this.tokens = capacity;
  }
  take(n = 1): boolean {
    const now = Date.now();
    this.tokens = Math.min(this.capacity, this.tokens + ((now - this.last) / 1000) * this.perSecond);
    this.last = now;
    if (this.tokens < n) return false;
    this.tokens -= n;
    return true;
  }
}

/** Limits concurrent connections per IP. */
export class ConnectionLimiter {
  private counts = new Map<string, number>();
  constructor(private max: number) {}
  acquire(ip: string): boolean {
    const c = this.counts.get(ip) ?? 0;
    if (c >= this.max) return false;
    this.counts.set(ip, c + 1);
    return true;
  }
  release(ip: string) {
    const c = (this.counts.get(ip) ?? 1) - 1;
    if (c <= 0) this.counts.delete(ip);
    else this.counts.set(ip, c);
  }
}
