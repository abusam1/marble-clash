import type { MarbleModule } from './module';

/** Never matches and locks its column. Matches in its column (or next to it on the pitch line) crack it. */
export const StoneMarble: MarbleModule = {
  kind: 'stone',
  matchColor: () => null,
  locksColumn: () => true,
  locksPitch: () => true,
  blastable: false,
  onHit(ctx, m) {
    m.hp = (m.hp ?? 1) - 1;
    const broken = m.hp <= 0;
    if (broken) {
      // A broken stone becomes an ordinary marble that can be matched away.
      m.kind = 'normal';
      m.color = ctx.randomColor();
      delete m.hp;
    }
    ctx.emit({ e: 'crack', id: m.id, broken });
  },
};
