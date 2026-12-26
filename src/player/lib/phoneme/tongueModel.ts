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

/** Zero-alloc copy of TongueArticulation fields into a caller-owned scratch object. */
export function copyTongueInto(src: TongueArticulation, dst: TongueArticulation): TongueArticulation {
  dst.tipUp = src.tipUp;
  dst.tipFront = src.tipFront;
  dst.bladeUp = src.bladeUp;
  dst.bodyUp = src.bodyUp;
  dst.bodyFront = src.bodyFront;
  dst.curl = src.curl;
  dst.groove = src.groove;
  dst.lateral = src.lateral;
  return dst;
}

/** Zero-alloc derivation of four-point tongue fields from a PhonemeViseme into dst. */
export function writeDerivedTongueInto(v: PhonemeViseme, dst: TongueArticulation): TongueArticulation {
  if (v.tongue) return copyTongueInto(v.tongue, dst);
  const prot = clamp01(v.tongueProtrusion ?? 0);
  const blade = clamp01(v.tongueBlade ?? 0);
  const back = clamp01(v.tongueBack ?? 0);
  dst.tipUp = clamp01(v.tongueLift);
  dst.tipFront = clamp01(0.55 + prot * 0.45 - back * 0.25);
  dst.bladeUp = blade;
  dst.bodyUp = clamp01(Math.max(back, blade * 0.75));
  dst.bodyFront = clamp01(0.5 + blade * 0.4 - back * 0.45);
  dst.curl = clamp01(v.tongueCurl ?? 0);
  dst.groove = 0;
  dst.lateral = 0;
  return dst;
}

const _taScratch: TongueArticulation = { ...REST_TONGUE };
const _tbScratch: TongueArticulation = { ...REST_TONGUE };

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
  const ta = a.tongue ? a.tongue : writeDerivedTongueInto(a, _taScratch);
  const tb = b.tongue ? b.tongue : writeDerivedTongueInto(b, _tbScratch);
  const cTip = curves.tip;
  const cBlade = curves.blade;
  const cBody = curves.body;
  const dst =
    out.tongue && out.tongue !== REST_TONGUE && out.tongue !== a.tongue && out.tongue !== b.tongue
      ? out.tongue
      : {
          tipUp: 0,
          tipFront: 0,
          bladeUp: 0,
          bodyUp: 0,
          bodyFront: 0,
          curl: 0,
          groove: 0,
          lateral: 0,
        };
  dst.tipUp = ta.tipUp + (tb.tipUp - ta.tipUp) * cTip;
  dst.tipFront = ta.tipFront + (tb.tipFront - ta.tipFront) * cTip;
  dst.bladeUp = ta.bladeUp + (tb.bladeUp - ta.bladeUp) * cBlade;
  dst.bodyUp = ta.bodyUp + (tb.bodyUp - ta.bodyUp) * cBody;
  dst.bodyFront = ta.bodyFront + (tb.bodyFront - ta.bodyFront) * cBody;
  dst.curl = ta.curl + (tb.curl - ta.curl) * cBlade;
  dst.groove = ta.groove + (tb.groove - ta.groove) * cTip;
  dst.lateral = ta.lateral + (tb.lateral - ta.lateral) * cTip;
  out.tongue = dst;
  out.tongueKey = cTip < 0.5 ? a.tongueKey : b.tongueKey;
}
