import type { MarbleModule } from './module';

/** Matches like its colour; when matched, clears the 3x3 area around it and damages stones. */
export const BombMarble: MarbleModule = {
  kind: 'bomb',
  matchColor: (m) => m.color,
  locksColumn: () => false,
  locksPitch: () => false,
  blastable: true,
  onMatched(ctx, _m, col, row) {
    const ids: number[] = [];
    for (let c = col - 1; c <= col + 1; c++) {
      for (let r = row - 1; r <= row + 1; r++) {
        const t = ctx.cellAt(c, r);
        if (!t) continue;
        if (t.kind === 'stone') ctx.hitStone(t);
        else if (t.kind !== 'frozen') {
          ctx.remove(t);
          ids.push(t.id);
        }
      }
    }
    ctx.emit({ e: 'explode', ids, col, row });
  },
};
