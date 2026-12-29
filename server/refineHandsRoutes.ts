// POST /api/refine-hands route.
// Split verbatim from server.ts (behaviour-preserving modularization).
import type { ServerContext } from './context.ts';
import { formatGeminiError, withRetry } from './gemini.ts';
import { ThinkingLevel, Type } from '@google/genai';
import type { Express, Request, Response } from 'express';

export function registerRefineHandsRoutes(app: Express, ctx: ServerContext): void {
  const { ai } = ctx;
app.post('/api/refine-hands', async (req: Request, res: Response) => {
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

    const armSkeletonSchema = {
      type: Type.OBJECT,
      properties: {
        shoulder: pointSchema,
        upperArmEdge: pointSchema,
        armpit: pointSchema,
        elbow: pointSchema,
        wrist: pointSchema,
        palmCenter: pointSchema,
        upperArmWidth: { type: Type.NUMBER },
        forearmWidth: { type: Type.NUMBER },
        handRadius: { type: Type.NUMBER },
        sleeveLengthRatio: { type: Type.NUMBER },
        handedness: { type: Type.STRING },
        poseClass: { type: Type.STRING },
        occludedBy: { type: Type.STRING },
        confidence: { type: Type.NUMBER },
        visible: { type: Type.BOOLEAN },
        fingerCount: { type: Type.INTEGER },
        enabledFingers: enabledFingersSchema,
        handKeypoints: hand21Schema,
      },
      required: [
        'shoulder',
        'upperArmEdge',
        'armpit',
        'elbow',
        'wrist',
        'palmCenter',
        'upperArmWidth',
        'forearmWidth',
        'handRadius',
        'sleeveLengthRatio',
        'handedness',
        'poseClass',
        'occludedBy',
        'confidence',
        'visible',
        'fingerCount',
        'enabledFingers',
        'handKeypoints',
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
              text: `Analyze the 2D character/person portrait "${speciesOrLabel || 'subject'}" in normalized 0..1000 image coordinates for HIGH-PRECISION 2D skeletal rigging and mesh skinning.
Notice limb side assignment:
- In standard frontal/3-4 portraits, assign "leftArm" to the arm rooted on the VIEWER'S LEFT shoulder (x < chestCenter.x) and "rightArm" to the arm rooted on the VIEWER'S RIGHT shoulder (x > chestCenter.x), unless arms clearly cross the torso midline ("crossed-hand").
Return:
1. Torso spine midline anchors: neck (x,y at throat/collar base), chestCenter (x,y at sternum midpoint), pelvis (x,y). If lower torso is cropped below bottom edge, extrapolate pelvis naturally below chestCenter (e.g. y 920..980).
2. hasVisibleArms (boolean): true if ANY arms, forearms, or hands (even a single cropped hand/forearm entering from the bottom/side edge with its shoulder outside the frame!) are visible; false ONLY if tight headshot with zero visible arms/hands.
3. For both leftArm and rightArm:
   - shoulder, upperArmEdge, armpit, elbow, wrist, palmCenter in normalized 0..1000 sub-pixel coordinates:
     * CRITICAL SHOULDER ROOT, UPPER EDGE & ARMPIT RIGGING RULE:
       - Place "shoulder" at the true humeral rotation pivot inside the shoulder cap (not on puffed outer sleeve fabric or collar).
       - Place "upperArmEdge" STRICTLY at the upper shoulder-root border where the top edge of the arm/shoulder cap meets the shoulder slope, collar, or neck base (inward toward neck and slightly above shoulder.y) so waving arms NEVER deform, drag, or erase neck/collar/trapezius pixels!
       - Place "armpit" STRICTLY at the exact axillary crease / underarm V-fold where the inner upper arm separates from the lateral ribcage/torso wall (inward toward chestCenter and slightly below shoulder.y). NEVER place armpit deep inside mid-chest (causes chest clothing cutouts) and NEVER place it out on the arm (causes shoulder tearing/detachment when raising arms)!
     * CRITICAL WRIST RULE: place "wrist" strictly at the anatomical carpal wrist crease / narrowest skin hinge where the palm heel & base of thumb meet the forearm — NEVER place wrist back on a sleeve cuff, watch, bracelet, glove cuff, or mid-forearm, and NEVER drift it up into mid-palm!
     * EDGE-TRUNCATED / FOREARM-ONLY / PARTIALLY CROPPED HANDS: if a hand/arm is partially cut off by the bottom/left/right edge of the image, OR if only the forearm and hand are inside the frame while shoulder/elbow are off-screen, STILL set visible=true and confidence >= 0.68! Place visible joints accurately on visible pixels, clamp cropped exit joints cleanly at the frame border (0..1000), and extrapolate off-frame shoulder/armpit/elbow naturally along the limb vector. Only set visible=false if completely out of frame or completely hidden behind torso/desk.
   - upperArmWidth, forearmWidth, handRadius (approximate half-width/radius in 0..1000 normalized units; close-up hands can have handRadius 60..130).
   - sleeveLengthRatio (0..1 fraction along shoulder->wrist where sleeve cuff ends; 0 if sleeveless, ~0.85 if long sleeve).
   - poseClass: one of open-palm, fist, pointing, counting, palm-up, waving, chin-touch, pinch, neutral.
   - occludedBy: one of none, torso, desk, clothing, crossed-hand.
   - confidence (0..1) and visible (boolean).
   - CUSTOM FINGER/DIGIT COUNT (CRITICAL FOR ANIMALS, BIRDS, CARTOONS & NON-HUMAN CHARACTERS):
     * Inspect how many distinct digits/claws/toes/fingers actually exist on this character's paw/wingtip/hand! Animals and cartoons often have 0 (smooth paw/flipper/mitten), 2, 3, or 4 digits — do NOT hallucinate 5 fingers when fewer exist!
     * Set "fingerCount" to the true integer 0..5 (5 for humans; 1..4 for animals/cartoons/birds with fewer digits; 0 for fingerless paws/mittens).
     * Set "enabledFingers" booleans { thumb, index, middle, ring, pinky } matching which slots are used (e.g. 3 digits -> thumb=true, index=true, middle=true, ring=false, pinky=false; 4 digits -> thumb..ring=true, pinky=false; 5 digits -> all true).
   - CRITICAL FINGER RIGGING (handKeypoints): populate handKeypoints (wrist matching wrist above, thumbMcp/Pip/Dip/Tip .. pinkyMcp/Pip/Dip/Tip):
     * Trace all enabled digits strictly along visible digit ridges (and place reasonable fallback coords inside palm for disabled digits).
     * Align thumbMcp at the radial thenar base near wrist, and place enabled MCPs along the palm-top knuckle arch slightly inside the palm top edge so 2D finger sub-meshes overlap the palm without seam cracks during rotation.
     * Place every PIP at the exact proximal interphalangeal bend crease and every DIP at the exact distal interphalangeal crease — NEVER collapse DIP onto Tip or PIP, even for curled or foreshortened digits!
     * Whenever fingerCount >= 5, carefully trace the 5th digit (pinky / little finger) along the outer ulnar edge opposite the thumb without stacking it onto ring.`,
            },
          ],
        },
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.HIGH },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              hasVisibleArms: { type: Type.BOOLEAN },
              overallConfidence: { type: Type.NUMBER },
              neck: pointSchema,
              chestCenter: pointSchema,
              pelvis: pointSchema,
              leftArm: armSkeletonSchema,
              rightArm: armSkeletonSchema,
            },
            required: [
              'hasVisibleArms',
              'overallConfidence',
              'neck',
              'chestCenter',
              'pelvis',
              'leftArm',
              'rightArm',
            ],
          },
        },
      })
    );

    const jsonText = (response.text ?? '{}').trim();
    const parsed = JSON.parse(jsonText);
    res.json(parsed);
  } catch (err: unknown) {
    const formatted = formatGeminiError(err, 'Failed to detect hand and arm keypoints.');
    if (formatted.quotaExceeded) {
      console.warn('[Refine Hands] Gemini free-tier quota reached.');
    } else {
      console.error('Refine hands error:', err);
    }
    res.status(formatted.status).json({
      error: formatted.message,
      quotaExceeded: formatted.quotaExceeded ?? false,
    });
  }
});

// Stage 2D: Zoomed single-hand 21-keypoint precision refinement on a high-res hand ROI
}
