import type { MarbleModule } from './module';

export const NormalMarble: MarbleModule = {
  kind: 'normal',
  matchColor: (m) => m.color,
  locksColumn: () => false,
  locksPitch: () => false,
  blastable: true,
};
