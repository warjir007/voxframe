// POST /api/refine-mouth and /api/refine-eyes routes.
// Split verbatim from server.ts (behaviour-preserving modularization).
import type { ServerContext } from './context.ts';
import { formatGeminiError, withRetry } from './gemini.ts';
import { ThinkingLevel, Type } from '@google/genai';
import type { Express, Request, Response } from 'express';

export function registerRefineFaceRoutes(app: Express, ctx: ServerContext): void {
  const { ai } = ctx;
app.post('/api/refine-mouth', async (req: Request, res: Response) => {
  try {
    const { imageBase64, mimeType, mouthStyle, speciesOrLabel, mouthPerspective } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      mouthStyle?: string;
      speciesOrLabel?: string;
      mouthPerspective?: { enabled?: boolean; yawDeg?: number } | null;
    };

    if (!imageBase64 || !mimeType) {
      res.status(400).json({ error: 'imageBase64 and mimeType are required.' });
      return;
    }

    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;

    const pointSchema = {
      type: Type.OBJECT,
      properties: {
        x: { type: Type.NUMBER },
        y: { type: Type.NUMBER },
      },
      required: ['x', 'y'],
    };

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanBase64,
              },
            },
            {
              text: `This image is a zoomed-in close-up of the mouth and lower jaw of "${speciesOrLabel || 'subject'}" (mouthStyle: ${mouthStyle || 'lips'}).
Return sub-pixel precise normalized 0..1000 decimal coordinates within THIS zoomed crop (x=0 left to 1000 right, y=0 top to 1000 bottom):
- mouthBox: tight { ymin, xmin, ymax, xmax } around ONLY the lips/mouth opening (excluding mustache, nose, and beard).
- mouthLeft / mouthRight: exact outer left and right labial commissures (corners) where upper and lower lips meet — never drift onto cheek skin, mustache tips, or shadows.
- innerCornerLeft / innerCornerRight: exact left and right inner corners of the mouth opening / wet lip line.
- upperLip: outer vermilion top midpoint of the upper lip (strictly BELOW any mustache or nose philtrum).
- upperLipLeft / upperLipRight: Cupid's bow crests along the outer upper lip edge.
- lowerLip: outer vermilion bottom midpoint of the lower lip (above any chin crease/goatee).
- lowerLipLeft / lowerLipRight: left and right outer lower lip rim mid-curves.
- upperInnerLip / lowerInnerLip: exact upper and lower INNER lip edges on the true lip tissue border. CRITICAL: Never place inner lip points onto teeth, tongue, or dark oral shadow. If the mouth is closed, upperInnerLip and lowerInnerLip must coincide on the closed lip line!
- mouthOpenCenter: anatomical stomion / center of the oral opening.
- chinBottom: bottom contour of the chin / lower jaw (above any neck/collar).
${
  mouthStyle === 'cat' || mouthStyle === 'muzzle' || mouthStyle === 'bunny' || mouthStyle === 'beak'
    ? `- ANIMAL SPECIALTY REMINDER (mouthStyle=${mouthStyle}): Keep upperLip strictly BELOW any wet nose leather/rhinarium pad (for beak: upper tomium/maxilla hinge; for cat/bunny: central Y/ω philtrum notch; for muzzle: upper muzzle slit). Never drift onto nose tip or fur ruff.\n`
    : ''
}${
  mouthPerspective?.enabled || Math.abs(mouthPerspective?.yawDeg ?? 0) >= 12
    ? `- SIDE-PROFILE / 3/4 ANGLE REMINDER (yaw=${mouthPerspective?.yawDeg ?? 0}°): Foreshorten the far lip half cleanly; for full side profiles keep the rear corner on the cheek commissure hinge and the front corner right on the outermost lip silhouette edge touching the background.\n`
    : ''
}- Also report boolean occlusion/visibility flags (mouthOccluded, teethVisible, tongueVisible) and confidence (0..1).`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              mouthBox: {
                type: Type.OBJECT,
                properties: {
                  ymin: { type: Type.NUMBER },
                  xmin: { type: Type.NUMBER },
                  ymax: { type: Type.NUMBER },
                  xmax: { type: Type.NUMBER },
                },
                required: ['ymin', 'xmin', 'ymax', 'xmax'],
              },
              mouthLeft: pointSchema,
              mouthRight: pointSchema,
              innerCornerLeft: pointSchema,
              innerCornerRight: pointSchema,
              upperLip: pointSchema,
              lowerLip: pointSchema,
              upperLipLeft: pointSchema,
              upperLipRight: pointSchema,
              lowerLipLeft: pointSchema,
              lowerLipRight: pointSchema,
              upperInnerLip: pointSchema,
              lowerInnerLip: pointSchema,
              mouthOpenCenter: pointSchema,
              chinBottom: pointSchema,
              mouthOccluded: { type: Type.BOOLEAN },
              teethVisible: { type: Type.BOOLEAN },
              tongueVisible: { type: Type.BOOLEAN },
              confidence: { type: Type.NUMBER },
            },
            required: [
              'mouthBox',
              'mouthLeft',
              'mouthRight',
              'innerCornerLeft',
              'innerCornerRight',
              'upperLip',
              'lowerLip',
              'upperLipLeft',
              'upperLipRight',
              'lowerLipLeft',
              'lowerLipRight',
              'upperInnerLip',
              'lowerInnerLip',
              'mouthOpenCenter',
              'chinBottom',
            ],
          },
        },
      })
    );

    const jsonText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(jsonText);
    res.json(parsed);
  } catch (err: unknown) {
    const formatted = formatGeminiError(err, 'Failed to refine mouth landmarks.');
    if (formatted.quotaExceeded) {
      console.warn('[Refine Mouth] Gemini free-tier quota reached.');
    } else {
      console.error('Refine mouth error:', err);
    }
    res.status(formatted.status).json({
      error: formatted.message,
      quotaExceeded: formatted.quotaExceeded ?? false,
    });
  }
});

// Stage 2B: High-precision binocular eye, iris contour, eyelid & eyebrow refinement on an upscaled eye-region ROI
app.post('/api/refine-eyes', async (req: Request, res: Response) => {
  try {
    const { imageBase64, mimeType, speciesOrLabel } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      speciesOrLabel?: string;
    };

    if (!imageBase64 || !mimeType) {
      res.status(400).json({ error: 'imageBase64 and mimeType are required.' });
      return;
    }

    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;

    const pointSchema = {
      type: Type.OBJECT,
      properties: {
        x: { type: Type.NUMBER },
        y: { type: Type.NUMBER },
      },
      required: ['x', 'y'],
    };

    const eyeDetailSchema = {
      type: Type.OBJECT,
      properties: {
        pupilCenter: pointSchema,
        irisTop: pointSchema,
        irisBottom: pointSchema,
        irisLeft: pointSchema,
        irisRight: pointSchema,
        innerCorner: pointSchema,
        outerCorner: pointSchema,
        upperLidPeak: pointSchema,
        lowerLidTrough: pointSchema,
        upperLidQ1: pointSchema,
        upperLidQ2: pointSchema,
        lowerLidQ1: pointSchema,
        lowerLidQ2: pointSchema,
        browInner: pointSchema,
        browPeak: pointSchema,
        browTail: pointSchema,
        confidence: { type: Type.NUMBER },
      },
      required: [
        'pupilCenter',
        'irisTop',
        'irisBottom',
        'irisLeft',
        'irisRight',
        'innerCorner',
        'outerCorner',
        'upperLidPeak',
        'lowerLidTrough',
        'upperLidQ1',
        'upperLidQ2',
        'lowerLidQ1',
        'lowerLidQ2',
        'browInner',
        'browPeak',
        'browTail',
      ],
    };

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType,
                data: cleanBase64,
              },
            },
            {
              text: `This image is a zoomed-in close-up of BOTH eyes and eyebrows of "${speciesOrLabel || 'subject'}".
Return sub-pixel precise normalized 0..1000 decimal coordinates within THIS zoomed crop (x=0 left to 1000 right, y=0 top to 1000 bottom) for both "leftEye" (viewer's left) and "rightEye" (viewer's right):
- pupilCenter: exact geometric center of the pupil/iris circular disk. CRITICAL: Decouple pupil center from upper/lower eyelid opening (do not shift pupil center upward or downward during squinting or partial blinks, and ignore glasses frames, corneal glare highlights, or eyelashes).
- irisTop, irisBottom, irisLeft, irisRight: the 4 cardinal boundary points of the true circular iris contour.
- innerCorner, outerCorner: exact medial and lateral canthus ends of the palpebral fissure (never on eyelashes or glasses rims).
- upperLidPeak, lowerLidTrough: apex of the upper eyelid margin and lowest point of the lower eyelid margin.
- upperLidQ1, upperLidQ2: quarter points along the upper eyelid margin between innerCorner..upperLidPeak..outerCorner.
- lowerLidQ1, lowerLidQ2: quarter points along the lower eyelid margin between innerCorner..lowerLidTrough..outerCorner.
- browInner, browPeak, browTail: medial head, arch apex, and lateral tail of the eyebrow (never snap onto dark hair bangs above the brow).
- Also report binocular flags: blinkOrSquint, bangsOccluded, glassesDetected.`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              leftEye: eyeDetailSchema,
              rightEye: eyeDetailSchema,
              blinkOrSquint: { type: Type.BOOLEAN },
              bangsOccluded: { type: Type.BOOLEAN },
              glassesDetected: { type: Type.BOOLEAN },
            },
            required: ['leftEye', 'rightEye'],
          },
        },
      })
    );

    const jsonText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(jsonText);
    res.json(parsed);
  } catch (err: unknown) {
    const formatted = formatGeminiError(err, 'Failed to refine eye landmarks.');
    if (formatted.quotaExceeded) {
      console.warn('[Refine Eyes] Gemini free-tier quota reached.');
    } else {
      console.error('Refine eyes error:', err);
    }
    res.status(formatted.status).json({
      error: formatted.message,
      quotaExceeded: formatted.quotaExceeded ?? false,
    });
  }
});
}
