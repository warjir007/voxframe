// POST /api/analyze-face route.
// Split verbatim from server.ts (behaviour-preserving modularization).
import type { ServerContext } from './context.ts';
import { formatGeminiError, withRetry } from './gemini.ts';
import { sanitizeLandmarks } from './landmarks.ts';
import { ThinkingLevel, Type } from '@google/genai';
import type { Express, Request, Response } from 'express';

export function registerAnalyzeFaceRoutes(app: Express, ctx: ServerContext): void {
  const { ai } = ctx;
app.post('/api/analyze-face', async (req: Request, res: Response) => {
  try {
    const { imageBase64, mimeType } = req.body as {
      imageBase64?: string;
      mimeType?: string;
    };

    if (!imageBase64 || !mimeType) {
      res.status(400).json({ error: 'imageBase64 and mimeType are required.' });
      return;
    }

    const cleanBase64 = imageBase64.includes(',')
      ? imageBase64.split(',')[1]
      : imageBase64;

    const boxSchema = {
      type: Type.OBJECT,
      properties: {
        ymin: { type: Type.NUMBER },
        xmin: { type: Type.NUMBER },
        ymax: { type: Type.NUMBER },
        xmax: { type: Type.NUMBER },
      },
      required: ['ymin', 'xmin', 'ymax', 'xmax'],
    };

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
              text: `Locate facial landmarks on this square portrait (human, animal, or stylized/3D character) in normalized 0..1000 coordinates (x=0 left to 1000 right, y=0 top to 1000 bottom).

First locate tight bounding boxes (ymin, xmin, ymax, xmax) for faceBox, leftEyeBox, rightEyeBox, and mouthBox, then derive exact landmark points:
- leftEye / rightEye: exact center of each pupil/iris inside any glasses frames (viewer's left = leftEye, viewer's right = rightEye). Never place on eyebrows or frames.
- leftBrow / rightBrow: center arch of the left and right eyebrow directly above each eye (or upper brow ridge for animals/characters).
- upperLip: exact center of the upper lip edge (if there is a mustache, place upperLip BELOW the mustache directly on the top lip/teeth edge, never on the mustache or nose!).
- upperLipLeft / upperLipRight: left and right upper lip peaks (Cupid's bow crests, roughly halfway between upperLip and mouthLeft/mouthRight along the upper lip border).
- lowerLip: exact center of the outer lower lip rim below the mouth opening (above any goatee/beard).
- lowerLipLeft / lowerLipRight: left and right lower lip outer curve points (roughly halfway between lowerLip and mouthLeft/mouthRight along the lower lip rim).
- mouthLeft / mouthRight: exact left and right commissures (corners) where the upper and lower lips meet—never extend out to mustache tips or cheeks.
- chinBottom: bottom edge of the chin/jaw (below any small goatee, above any collar/scarf).
- Outer Face & Jaw Perimeter (to keep head turns rigid and tear-free):
  * chinJawLeft / chinJawRight: left and right jawline angles (gonion corners) tapering from the ears/lower cheeks toward chinBottom (strictly above neck/collar).
  * faceCheekLeft / faceCheekRight: outermost left and right cheek/zygomatic skin contour edges (at upper-lip/nose level, NOT protruding onto ears, background air, or loose hair).
  * faceTempleLeft / faceTempleRight: left and right outer temple edges near brow/eye level along the true face skin border.
  * faceTop: top forehead / front hairline midpoint of the face boundary (or upper head crown border for bald/stylized/animal faces without hair volume above).
- Animals: for cats ("cat") and bunnies ("bunny"), upperLip is the central philtrum notch below the nose pad, upperLipLeft/upperLipRight sit on the twin curved whisker-pad lobes flanking it, lowerLip is the lower lip edge, and mouthLeft/mouthRight are the outer mouth slit corners. For dog/fox muzzles ("muzzle"), upperLip is below the nose pad on the mouth split, lowerLip is the lower lip edge, mouthLeft/mouthRight are the lip slit corners, and upperLipLeft/Right + lowerLipLeft/Right follow the upper/lower muzzle slit curves. For birds ("beak"), upperLip is the upper beak hinge/split, lowerLip is the lower mandible tip, mouthLeft/mouthRight are the beak split corners.
- Side-Profile & 3/4 Oblique Portraits: if the head is turned 3/4 or side-facing, foreshorten the far half cleanly (do NOT force upperLip/lowerLip to stay midway between mouthLeft and mouthRight) and hug the far-side faceTemple/faceCheek/chinJaw right along the visible front-facing silhouette edge. In a full side profile, place the rear mouth corner at the back cheek commissure and place the front mouth corner right on the outermost closed-lip silhouette tip touching background air; never place an occluded far eye onto the nose bridge or background.

Choose mouthStyle ("lips" for realistic humans, "cat" for cats/felines/neko, "bunny" for rabbits/hamsters, "muzzle" for dogs/foxes/wolves/furry snouts, "beak" for birds/owls, "anime" for 2D anime, "chibi" for Q-version, "cartoon" for stylized cartoons) and a fitting suggestedVoice ("Kore", "Puck", "Charon", "Fenrir", "Zephyr").`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              detected: {
                type: Type.BOOLEAN,
                description: 'Whether a clear human, animal, or character face was detected.',
              },
              subjectType: {
                type: Type.STRING,
                description: 'One of: human, animal, stylized',
              },
              speciesOrLabel: {
                type: Type.STRING,
                description: 'Short label like Human Portrait, Blueberry Mascot, Golden Retriever, Tabby Cat, Barn Owl.',
              },
              mouthStyle: {
                type: Type.STRING,
                description: 'One of: lips, cat, muzzle, bunny, beak, anime, chibi, cartoon',
              },
              suggestedVoice: {
                type: Type.STRING,
                description: 'One of: Kore, Puck, Charon, Fenrir, Zephyr',
              },
              confidence: {
                type: Type.NUMBER,
                description: 'Detection confidence between 0 and 1.',
              },
              faceBox: boxSchema,
              leftEyeBox: boxSchema,
              rightEyeBox: boxSchema,
              mouthBox: boxSchema,
              landmarks: {
                type: Type.OBJECT,
                properties: {
                  leftEye: pointSchema,
                  rightEye: pointSchema,
                  leftBrow: pointSchema,
                  rightBrow: pointSchema,
                  mouthLeft: pointSchema,
                  mouthRight: pointSchema,
                  upperLip: pointSchema,
                  lowerLip: pointSchema,
                  upperLipLeft: pointSchema,
                  upperLipRight: pointSchema,
                  lowerLipLeft: pointSchema,
                  lowerLipRight: pointSchema,
                  chinJawLeft: pointSchema,
                  chinJawRight: pointSchema,
                  chinBottom: pointSchema,
                  faceTop: pointSchema,
                  faceTempleLeft: pointSchema,
                  faceTempleRight: pointSchema,
                  faceCheekLeft: pointSchema,
                  faceCheekRight: pointSchema,
                },
                required: [
                  'leftEye',
                  'rightEye',
                  'leftBrow',
                  'rightBrow',
                  'mouthLeft',
                  'mouthRight',
                  'upperLip',
                  'lowerLip',
                  'upperLipLeft',
                  'upperLipRight',
                  'lowerLipLeft',
                  'lowerLipRight',
                  'chinBottom',
                ],
              },
            },
            required: [
              'detected',
              'subjectType',
              'speciesOrLabel',
              'mouthStyle',
              'suggestedVoice',
              'confidence',
              'mouthBox',
              'landmarks',
            ],
          },
        },
      })
    );

    const jsonText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(jsonText);
    parsed.landmarks = sanitizeLandmarks(
      parsed.landmarks,
      parsed.leftEyeBox,
      parsed.rightEyeBox
    );
    res.json(parsed);
  } catch (err: unknown) {
    const formatted = formatGeminiError(err, 'Failed to analyze face landmarks.');
    if (formatted.quotaExceeded) {
      console.warn('[Analyze Face] Gemini free-tier quota reached.');
    } else {
      console.error('Analyze face error:', err);
    }
    res.status(formatted.status).json({
      error: formatted.message,
      quotaExceeded: formatted.quotaExceeded ?? false,
    });
  }
});

// Stage 2A: High-precision mouth & jaw refinement on an upscaled lower-face ROI crop
}
