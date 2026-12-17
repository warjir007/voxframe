// Shared renderer constants, pure helpers and scratch state.
// Leaf module: deliberately imports NOTHING from sibling renderer modules.
//
// Why this file exists:
//   `math.ts` and `mouth.ts` each need constants that the other defines.
//   Importing them from each other creates a circular import, and under
//   native ESM (the Vite dev server) a module that reads a sibling's
//   module-scope `const` during initialisation hits the temporal dead zone:
//       ReferenceError: Cannot access 'CHEEK_VERTS' before initialization
//   The production bundle happens to order the modules favourably and so
//   appears to work, which makes the bug invisible in `npm run build`.
//
//   Keeping the shared values in this leaf breaks the cycle entirely while
//   preserving the existing public API: both `math.ts` and `mouth.ts`
//   re-export these symbols, so no call site has to change.
export const CHEEK_GRID_NX = 24;

export const CHEEK_GRID_NY = 20;

export const CHEEK_GRID_STRIDE = CHEEK_GRID_NX + 1;

export const CHEEK_VERTS = CHEEK_GRID_STRIDE * (CHEEK_GRID_NY + 1);

export const LUT_BELL_N = 256;

export const MAX_CUSTOM_TEETH = 16;

// Temporal Predictive Buffer for High-Frequency Articulation Stabilization (zero per-frame alloc)
export const TEMPORAL_BUF_CAP = 6;

export const TEMPORAL_CHANNELS = 9;

export const NUM_NAT_SAMPLES = 48;

// Shared scratch record for the cheek soft-tissue solver.
// Mutated in place by `stepCheekSoftTissueInto` (mouth.ts) and read by the
// renderer, so it must be a single shared object across modules.
export const _cheekSoftOut = {
  openness: 0,
  spread: 0,
  roundness: 0,
  cornerLift: 0,
  labioPress: 0,
  smileGate: 0,
};

// Precomputed tooth layout tables (zero per-frame allocations in drawUpperTeethLocal / drawLowerTeethLocal)
export function buildTeethLayout(weights: readonly number[]) {
  const count = weights.length;
  const weightSum = weights.reduce((a, b) => a + b, 0);
  const order: number[] = [];
  for (let i = 0; i < count; i++) order.push(i);
  order.sort((a, b) => Math.abs(b + 0.5 - count / 2) - Math.abs(a + 0.5 - count / 2));
  const cumS = new Float64Array(count + 1);
  let accW = 0;
  for (let i = 0; i < count; i++) {
    accW += weights[i] / weightSum;
    cumS[i + 1] = accW;
  }
  return { weights, count, order, cumS };
}

export const UPPER_MUZZLE_TEETH = buildTeethLayout([0.82, 0.98, 1.1, 1.1, 0.98, 0.82]);
