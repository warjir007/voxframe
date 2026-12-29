// POST /api/refine-hand-zoom route.
// Split verbatim from server.ts (behaviour-preserving modularization).
import type { ServerContext } from './context.ts';
import { formatGeminiError, withRetry } from './gemini.ts';
import type { Point2D } from './landmarks.ts';
import { ThinkingLevel, Type } from '@google/genai';
import type { Express, Request, Response } from 'express';

export function registerRefineHandZoomRoutes(app: Express, ctx: ServerContext): void {
  const { ai } = ctx;
app.post('/api/refine-hand-zoom', async (req: Request, res: Response) => {
  try {
    const {
      imageBase64,
      mimeType,
      sideLabel,
      viewerSideLabel,
      speciesOrLabel,
      elbowHint,
      edgeTruncatedHint,
      fingerCountHint,
      enabledFingersHint,
    } = req.body as {
      imageBase64?: string;
      mimeType?: string;
      sideLabel?: string;
      viewerSideLabel?: string;
      speciesOrLabel?: string;
      elbowHint?: Point2D;
      edgeTruncatedHint?: string;
      fingerCountHint?: number;
      enabledFingersHint?: Record<string, boolean>;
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

    const hand21Schema = {
      type: Type.OBJECT,
      properties: {
        wrist: pointSchema,
        thumbMcp: pointSchema,
        thumbPip: pointSchema,
        thumbDip: pointSchema,
        thumbTip: pointSchema,
        indexMcp: pointSchema,
        indexPip: pointSchema,
        indexDip: pointSchema,
        indexTip: pointSchema,
        middleMcp: pointSchema,
        middlePip: pointSchema,
        middleDip: pointSchema,
        middleTip: pointSchema,
        ringMcp: pointSchema,
        ringPip: pointSchema,
        ringDip: pointSchema,
        ringTip: pointSchema,
        pinkyMcp: pointSchema,
        pinkyPip: pointSchema,
        pinkyDip: pointSchema,
        pinkyTip: pointSchema,
      },
      required: [
        'wrist',
        'thumbMcp',
        'thumbPip',
        'thumbDip',
        'thumbTip',
        'indexMcp',
        'indexPip',
        'indexDip',
        'indexTip',
        'middleMcp',
        'middlePip',
        'middleDip',
        'middleTip',
        'ringMcp',
        'ringPip',
        'ringDip',
        'ringTip',
        'pinkyMcp',
        'pinkyPip',
        'pinkyDip',
        'pinkyTip',
      ],
    };

    const enabledFingersSchema = {
      type: Type.OBJECT,
      properties: {
        thumb: { type: Type.BOOLEAN },
        index: { type: Type.BOOLEAN },
        middle: { type: Type.BOOLEAN },
        ring: { type: Type.BOOLEAN },
        pinky: { type: Type.BOOLEAN },
      },
      required: ['thumb', 'index', 'middle', 'ring', 'pinky'],
    };

    const forearmCtx =
      elbowHint && Number.isFinite(elbowHint.x) && Number.isFinite(elbowHint.y)
        ? `The forearm approaches from the direction of crop coordinate (${Math.round(elbowHint.x)}, ${Math.round(elbowHint.y)}).`
        : '';
    const truncCtx = edgeTruncatedHint
      ? `IMPORTANT BORDER CONTEXT: ${edgeTruncatedHint}.`
      : '';
    const digitHintCtx =
      typeof fingerCountHint === 'number' && Number.isFinite(fingerCountHint)
        ? `USER DIGIT COUNT HINT: This character has ${Math.max(0, Math.min(5, Math.round(fingerCountHint)))} active digit(s)${
            enabledFingersHint
              ? ` (${Object.entries(enabledFingersHint)
                  .filter(([, on]) => on)
                  .map(([k]) => k)
                  .join(', ') || 'none'})`
              : ''
          }. Prioritize matching these active digits accurately.`
        : '';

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
              text: `This is a zoomed-in close-up crop of a single ${sideLabel || 'character'} hand/paw/claw (${viewerSideLabel || 'on screen'}, subject: "${speciesOrLabel || 'subject'}") in normalized 0..1000 crop coordinates (x=0 left to 1000 right, y=0 top to 1000 bottom).
${forearmCtx} ${truncCtx} ${digitHintCtx}
Carefully inspect the actual visible pixels and locate every anatomical landmark with sub-pixel accuracy:
1. First check poseClass, fingerCount (integer 0..5 counting how many distinct fingers/claws/digits actually exist on this character's hand/paw — 5 for humans, 1..4 for animals/birds/cartoons with fewer digits, 0 for smooth paws/mittens), enabledFingers ({ thumb, index, middle, ring, pinky } booleans matching the visible digits), pinkyVisible (boolean), and edgeTruncated (boolean: true if any finger/palm/wrist touches or is cut off by the photo border).
2. sleeveCuffCenter: if a shirt/jacket sleeve cuff, watch, or bracelet sits on the forearm before the hand, record its center here; otherwise set equal to wrist. Keeping sleeveCuffCenter separate prevents mistakenly placing wrist on clothing cuffs!
3. palmCenter: exact geometric center of the palm (midway between the carpal wrist crease and knuckle arch).
4. handRadius: approximate half-width/radius of the palm/hand in 0..1000 crop coordinates.
5. wrist (and handKeypoints.wrist at the EXACT same coordinates): exact midpoint of the anatomical carpal wrist crease / narrowest wrist neck right between the radial base of the thumb/inner heel and the outer ulnar heel of the palm.
   - CRITICAL WRIST ACCURACY: NEVER place wrist back on sleeveCuffCenter, a watch, or mid-forearm, and NEVER push wrist forward into the center of the flat palm! Look specifically for the narrowest pinch / skin bend crease where forearm meets palm heel.
6. handKeypoints: keypoints directly on the skin/fur/gloves/feathers for clean independent 2D digit bone skinning (populate visible enabled digits accurately, and provide neutral inside-palm coordinates for any disabled slots when fingerCount < 5):
   - First trace the THUMB (if enabled: thumbMcp right at radial thenar/carpometacarpal root near wrist -> thumbPip at thumb knuckle -> thumbDip at distal crease -> thumbTip at tip).
   - Then trace the enabled outer digits' MCP knuckles across the top of the palm in radial-to-ulnar order (indexMcp, middleMcp, ringMcp, pinkyMcp) along the transverse arch, anchored slightly inside the palm-top edge so each finger sub-mesh overlaps the palm root cleanly without gaps during planar rotation.
   - CRITICAL PHALANX JOINT RULE (PIP / DIP / Tip): locate each enabled digit's PIP (proximal interphalangeal crease) and DIP (distal interphalangeal crease) strictly at the visible joint bends along the bone centerline, maintaining realistic segment ratios (Mcp->Pip > Pip->Dip >= Dip->Tip). NEVER stack DIP onto Tip or PIP, and for curled/foreshortened fingers trace the true projected 2D bend arc instead of drawing a straight line!
   - CRITICAL OUTERMOST DIGIT RULE: when fingerCount >= 5, always trace pinkyMcp -> pinkyPip -> pinkyDip -> pinkyTip along the outermost ulnar finger ridge without collapsing onto ring; for 2–4 digit paws/claws, space the enabled digits faithfully onto the true visible claws/fingers without leaving phantom joints outside the silhouette.
   - CRITICAL TRUNCATED / CROPPED RULE: if fingers, palm side, or wrist are cut off at the clipped photo border, place all visible proximal joints accurately on visible pixels and terminate clipped distal joints right along the visible cut boundary (0..1000) rather than bunching them into the palm.`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              poseClass: { type: Type.STRING },
              fingerCount: { type: Type.INTEGER },
              enabledFingers: enabledFingersSchema,
              pinkyVisible: { type: Type.BOOLEAN },
              edgeTruncated: { type: Type.BOOLEAN },
              sleeveCuffCenter: pointSchema,
              palmCenter: pointSchema,
              handRadius: { type: Type.NUMBER },
              wrist: pointSchema,
              handKeypoints: hand21Schema,
              confidence: { type: Type.NUMBER },
            },
            required: [
              'poseClass',
              'fingerCount',
              'enabledFingers',
              'pinkyVisible',
              'edgeTruncated',
              'sleeveCuffCenter',
              'palmCenter',
              'handRadius',
              'wrist',
              'handKeypoints',
              'confidence',
            ],
          },
        },
      })
    );

    const jsonText = (response.text ?? '{}').trim();
    res.json(JSON.parse(jsonText));
  } catch (err: unknown) {
    const formatted = formatGeminiError(err, 'Failed to refine zoomed hand keypoints.');
    if (formatted.quotaExceeded) {
      console.warn('[Refine Hand Zoom] Gemini free-tier quota reached.');
    } else {
      console.error('Refine hand zoom error:', err);
    }
    res.status(formatted.status).json({
      error: formatted.message,
      quotaExceeded: formatted.quotaExceeded ?? false,
    });
  }
});

// Generate speech audio via Gemini 3.8 Flash Lite TTS for script-driven lip sync
}
