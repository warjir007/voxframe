/**
 * Secondary muscle motion for the chin and cheeks during speech. Everything is
 * a small offset on top of the existing soft-tissue lattice and is zero at rest.
 */
export interface FaceMuscleState {
  time: number;
  jaw: number; // under-damped copy of the aperture
  jawVel: number;
  mentalis: number; // chin pad lift: lip seal, f/v, pucker
  pressure: number; // air held behind closed lips (b p m)
}

export const createFaceMuscleState = (): FaceMuscleState => ({ time: -1, jaw: 0, jawVel: 0, mentalis: 0, pressure: 0 });

export interface FaceMuscleOffsets {
  jawLag: number; // signed, in aperture units
  mentalis: number; // 0..1
  puff: number; // 0..1
}

const ease = (x: number, target: number, up: number, down: number, dt: number) =>
  x + (target - x) * (1 - Math.exp(-dt / (target > x ? up : down)));

export function stepFaceMuscle(
  s: FaceMuscleState,
  timeSec: number,
  open: number,
  press: number,
  labio: number,
  round: number
): FaceMuscleOffsets {
  const dt = timeSec - s.time;
  s.time = timeSec;
  if (!(dt >= 0 && dt < 0.25)) {
    s.jaw = open;
    s.jawVel = s.mentalis = s.pressure = 0;
    return { jawLag: 0, mentalis: 0, puff: 0 };
  }
  // ~5 Hz, damping 0.6: the flesh trails the jaw and settles with a slight rebound.
  const w = 2 * Math.PI * 5;
  const steps = Math.max(1, Math.ceil(dt / 0.004));
  for (let i = 0; i < steps; i++) {
    const h = dt / steps;
    s.jawVel += (w * w * (open - s.jaw) - 2 * 0.6 * w * s.jawVel) * h;
    s.jaw += s.jawVel * h;
  }
  s.mentalis = ease(s.mentalis, Math.min(1, Math.max(press, labio * 0.8, round * 0.55)), 0.04, 0.12, dt);
  s.pressure = ease(s.pressure, press > 0.5 ? 1 : 0, 0.05, 0.09, dt);
  return {
    jawLag: Math.max(-0.25, Math.min(0.25, s.jaw - open)),
    mentalis: s.mentalis,
    puff: s.pressure * (1 - round),
  };
}
