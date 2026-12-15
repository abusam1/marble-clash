import type { MarbleKind } from '../../engine/types';
import type { MarbleModule } from './module';
import { NormalMarble } from './normal';
import { StoneMarble } from './stone';
import { BombMarble } from './bomb';
import { RainbowMarble } from './rainbow';
import { FrozenMarble } from './frozen';
import { BonusMarble } from './bonus';

export const MARBLE_MODULES: Record<MarbleKind, MarbleModule> = {
  normal: NormalMarble,
  stone: StoneMarble,
  bomb: BombMarble,
  rainbow: RainbowMarble,
  frozen: FrozenMarble,
  bonus: BonusMarble,
};

export const moduleOf = (kind: MarbleKind): MarbleModule => MARBLE_MODULES[kind];
export type { MarbleModule, EffectContext } from './module';
