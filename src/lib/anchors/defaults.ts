// Leaf module for shared anchor config defaults.
//
// These live in their own dependency-free module because `core.ts` and
// `mouthConfig.ts` import from each other. `mouthConfig.ts` needs these values
// while its own module body is being evaluated, so reading them from `core.ts`
// there hits the temporal dead zone (`Cannot access 'DEFAULT_BIG_LAUGH_CONFIG'
// before initialization`) under native ESM, i.e. `npm run dev`.
//
// Keeping the defaults here means both modules depend on a leaf instead of on
// each other for value initialisation. Pure data, no state, no DOM.
import type { BigLaughConfig, OPuckerConfig } from '../../types';

export const DEFAULT_BIG_LAUGH_CONFIG: BigLaughConfig = {
  widthBoost: 1.35,
  cornerLift: 1.35,
  upperTeethReveal: 1.30,
  cheekLift: 1.25,
  idleAmount: 0.0,
  emotionCoupling: 0.70,
};

export const DEFAULT_O_PUCKER_CONFIG: OPuckerConfig = {
  pinchStrength: 1.35,
  ringRoundness: 1.35,
  lipProtrusion: 1.30,
  teethRecession: 0.78,
  idleAmount: 0.0,
  emotionCoupling: 0.40,
};
