import type { MarbleModule } from './module';

/** Locks its column and the pitch line until it thaws back into its original colour. */
export const FrozenMarble: MarbleModule = {
  kind: 'frozen',
  matchColor: () => null,
  locksColumn: () => true,
  locksPitch: () => true,
  blastable: false,
  onTick(ctx, m) {
    m.frozen = (m.frozen ?? 1) - 1;
    if (m.frozen <= 0) {
      m.kind = 'normal';
      delete m.frozen;
      ctx.emit({ e: 'thaw', id: m.id });
    }
  },
};
