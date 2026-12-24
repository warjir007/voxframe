// Four-point tongue articulation model (tip / blade / body / root) with
// compatibility mapping to the legacy tongueLift/Curl/Blade/Protrusion fields.
// Plan: tongue-articulation-plan (English-focused, American pronunciation).
import type { TongueArticulation } from '../../../core/phoneme/types';
import type { PhonemeViseme } from './types';

export type { TongueArticulation };

export const REST_TONGUE: TongueArticulation = {
  tipUp: 0.04,
  tipFront: 0.45,
  bladeUp: 0,
  bodyUp: 0.25,
  bodyFront: 0.5,
  curl: 0,
  groove: 0,
  lateral: 0,
};

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Derive the four-point model from legacy fields (old data / Mandarin /
 * custom entries that only carry tongueLift/Curl/Blade/Protrusion/Back).
 */
export function deriveTongue(v: PhonemeViseme): TongueArticulation {
  if (v.tongue) return v.tongue;
  const prot = clamp01(v.tongueProtrusion ?? 0);
  const blade = clamp01(v.tongueBlade ?? 0);
  const back = clamp01(v.tongueBack ?? 0);
  return {
    tipUp: clamp01(v.tongueLift),
    tipFront: clamp01(0.55 + prot * 0.45 - back * 0.25),
    bladeUp: blade,
    bodyUp: clamp01(Math.max(back, blade * 0.75)),
    bodyFront: clamp01(0.5 + blade * 0.4 - back * 0.45),
    curl: clamp01(v.tongueCurl ?? 0),
    groove: 0,
    lateral: 0,
  };
}

/** Write legacy fields from the four-point model so older render paths agree. */
export function applyTongueToLegacy(v: PhonemeViseme, t: TongueArticulation): void {
  v.tongue = t;
  v.tongueLift = clamp01(t.tipUp);
  v.tongueCurl = clamp01(t.curl);
  v.tongueBlade = clamp01(t.bladeUp);
  v.tongueProtrusion = clamp01((t.tipFront - 0.7) / 0.3);
  // Root raise is body height weighted toward the back of the mouth:
  // K (bodyUp 1, bodyFront 0.2) -> 0.8; Y (0.85/0.85) -> ~0.13.
  v.tongueBack = clamp01(t.bodyUp * (1 - t.bodyFront));
}

export function cloneTongue(t: TongueArticulation): TongueArticulation {
  return { ...t };
}

/**
 * Dominance-weighted tongue interpolation. Each articulator follows its own
 * curve (tip fastest ~30ms, blade ~45ms, body slowest ~80ms, scaled into the
 * caller's normalized blend): a key-contact target (TH/L/T/D/N/K/G) snaps its
 * contact articulator in and holds it on release, while the tongue body is
 * free to anticipate the next vowel during the contact.
 */
export function interpTongueInto(
  a: PhonemeViseme,
  b: PhonemeViseme,
  curves: { tip: number; blade: number; body: number },
  out: PhonemeViseme
): void {
  const ta = deriveTongue(a);
  const tb = deriveTongue(b);
  const mix = (x: number, y: number, s: number) => x + (y - x) * s;
  const t: TongueArticulation = {
    tipUp: mix(ta.tipUp, tb.tipUp, curves.tip),
    tipFront: mix(ta.tipFront, tb.tipFront, curves.tip),
    bladeUp: mix(ta.bladeUp, tb.bladeUp, curves.blade),
    bodyUp: mix(ta.bodyUp, tb.bodyUp, curves.body),
    bodyFront: mix(ta.bodyFront, tb.bodyFront, curves.body),
    curl: mix(ta.curl, tb.curl, curves.blade),
    groove: mix(ta.groove, tb.groove, curves.tip),
    lateral: mix(ta.lateral, tb.lateral, curves.tip),
  };
  out.tongue = t;
  out.tongueKey = curves.tip < 0.5 ? a.tongueKey : b.tongueKey;
}
