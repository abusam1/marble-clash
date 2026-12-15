import { BONUS_MARBLE_POINTS } from '../../engine/config';
import type { MarbleModule } from './module';

/** Matches like its colour and awards extra points. */
export const BonusMarble: MarbleModule = {
  kind: 'bonus',
  matchColor: (m) => m.color,
  locksColumn: () => false,
  locksPitch: () => false,
  blastable: true,
  onMatched(ctx, _m, col) {
    ctx.addPoints(BONUS_MARBLE_POINTS, col);
    ctx.emit({ e: 'bonus', points: BONUS_MARBLE_POINTS, col });
  },
};
