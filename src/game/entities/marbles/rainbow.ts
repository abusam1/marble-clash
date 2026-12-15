import type { MarbleModule } from './module';

/** Wildcard: completes a run of any single colour (three rainbows also make a run). */
export const RainbowMarble: MarbleModule = {
  kind: 'rainbow',
  matchColor: () => 'any',
  locksColumn: () => false,
  locksPitch: () => false,
  blastable: true,
};
