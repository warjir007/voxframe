// POST /api/generate-emotion-ocular-json route.
// Split verbatim from server.ts (behaviour-preserving modularization).
import type { ServerContext } from './context.ts';
import { formatGeminiError, withRetry } from './gemini.ts';
import { ThinkingLevel, Type } from '@google/genai';
import type { Express, Request, Response } from 'express';

// Generate structured Emotion -> Eyeball Position + Eyelid Closure JSON definitions from user rules & character context
const VALID_EMOTION_IDS = [
  'neutral',
  'happy',
  'sad',
  'angry',
  'surprise',
  'fatigued',
  'joy',
  'excited',
  'energy',
  'playful',
  'thoughtful',
  'confused',
  'sarcastic',
  'shocked',
  'shy',
  'bored',
  'confident',
  'curious',
  'amused',
  'skeptical',
  'trust',
  'anxious',
  'ashamed',
  'suspicious',
] as const;

const CORE_EMOTION_IDS = ['neutral', 'happy', 'sad', 'angry', 'surprise', 'fatigued'] as const;
export function registerEmotionRoutes(app: Express, ctx: ServerContext): void {
  const { ai } = ctx;
app.post('/api/generate-emotion-ocular-json', async (req: Request, res: Response) => {
  try {
    const {
      rule,
      context,
      scope = 'core',
      subjectLabel,
      currentMap,
    } = req.body as {
      rule?: string;
      context?: string;
      scope?: 'core' | 'all';
      subjectLabel?: string;
      currentMap?: Record<string, { pupilX?: number; pupilY?: number; eyelidClosure?: number }>;
    };

    const trimmedRule = (rule ?? '').trim();
    const trimmedContext = (context ?? '').trim();
    if (!trimmedRule && !trimmedContext) {
      res.status(400).json({
        error: 'Please provide at least a rule or context describing how emotions should map to eyeball position and eyelid closure.',
      });
      return;
    }

    const targetEmotions = scope === 'all' ? [...VALID_EMOTION_IDS] : [...CORE_EMOTION_IDS];
    const currentSnapshot = currentMap && typeof currentMap === 'object'
      ? JSON.stringify(currentMap).slice(0, 2500)
      : '{}';

    const promptText = `You are a facial rigging & character expression designer specializing in biometric realism.
Generate numeric eyeball offset, eyelid closure, and physiological ocular parameters for a 2D avatar lip-sync rig based on the user's rules and context.

Parameter specification:
- emotion: must be one of [${targetEmotions.join(', ')}]
- pupilX: horizontal eyeball/iris offset in [-1.0, 1.0]. 0 = centered, negative (-0.01..-1.0) = look toward viewer's left, positive (+0.01..1.0) = look toward viewer's right. Typical subtle gaze is -0.35..+0.35.
- pupilY: vertical eyeball/iris offset in [-1.0, 1.0]. 0 = centered, positive (+0.01..1.0) = look UP, negative (-0.01..-1.0) = look DOWN.
- eyelidClosure: eyelid closure delta in [-0.35, 1.0].
  * 0.0 = resting baseline aperture
  * negative (-0.05 to -0.35) = eyes widened / alert (e.g. surprise/shocked)
  * positive (0.10 to 0.55) = squinted / smiling crescent / heavy droopy lids (e.g. happy/sad/angry/fatigued)
  * 1.0 = eyes fully shut
- pupilDilation: pupil dilation/constriction multiplier in [0.60, 1.40] (default 1.0). Sympathetic dilation in surprise/joy/attraction (1.15..1.35); constriction in anger/glare/skepticism (0.75..0.88).
- squint: Duchenne orbicularis oculi lower-lid compression in [0.0, 1.0] (default 0.0). Warm smiling eye-crinkle or suspicious squint (0.25..0.60).
- browHeight: emotional eyebrow coupling offset in [-1.0, 1.0] (default 0.0). Upward lift (+0.15..+0.65) in surprise/curiosity; furrowed down (-0.15..-0.65) in anger/sadness.
- browArch: emotional mid-brow peak curvature in [-1.0, 1.0] (default 0.0). Positive (+0.25..+0.90) arched dome in surprise/curiosity; negative (-0.20..-0.50) flattened in anger/fatigue.
- browTilt: emotional inner-vs-outer slant in [-1.0, 1.0] (default 0.0). Negative (-0.30..-0.85) sad/worried oblique brow (inner up, tail down); positive (+0.30..+0.90) fierce V-brow (inner down, tail up).
- browPinch: emotional glabella corrugator furrow pinch in [0.0, 1.0] (default 0.0). Pulls inner corners inward toward the nose bridge.
- browLidCoupling: eyebrow-to-eyelid muscle linkage multiplier in [0.0, 2.0] (default 1.0).
- saccadeAmp: micro-saccade exploratory gaze jitter multiplier in [0.0, 2.5] (default 1.0). Locked piercing stare (0.1..0.4) vs rapid scanning (1.3..2.0).
- blinkCadence: spontaneous blink rate cadence multiplier in [0.2, 3.0] (default 1.0). Suppressed in shock/focus (0.3..0.6); fluttering in fatigue/nervousness (1.3..2.2).
- catchlight: corneal specular highlight sparkle & tear glisten multiplier in [0.4, 2.0] (default 1.0). Glistening in joy/tears (1.2..1.6); dull in fatigue (0.6..0.85).
- transitionMs: recommended exponential emotion blend duration in milliseconds (0..900, typically 220..500).

Avatar character label: ${subjectLabel || 'Portrait Avatar'}
User context / persona: ${trimmedContext || 'General expressive conversational avatar'}
User mapping rules / constraints: ${trimmedRule || 'Create anatomically expressive, physiologically realistic ocular poses for each target emotion.'}
Existing overrides for reference: ${currentSnapshot}

Return one entry for EACH emotion in [${targetEmotions.join(', ')}], strictly obeying every user rule and numerical bound. Round numbers to 2 decimal places.`;

    const response = await withRetry(() =>
      ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: promptText,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          systemInstruction:
            'Output strictly valid JSON matching the requested schema. Follow all user rules precisely without inventing unsupported emotion names.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              summary: {
                type: Type.STRING,
                description: 'Brief 1-sentence summary of the applied rule & aesthetic choices.',
              },
              transitionMs: {
                type: Type.NUMBER,
                description: 'Recommended emotion transition duration in ms (0..900).',
              },
              mappings: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    emotion: {
                      type: Type.STRING,
                      enum: [...VALID_EMOTION_IDS],
                    },
                    pupilX: { type: Type.NUMBER },
                    pupilY: { type: Type.NUMBER },
                    eyelidClosure: { type: Type.NUMBER },
                    pupilDilation: { type: Type.NUMBER },
                    squint: { type: Type.NUMBER },
                    browHeight: { type: Type.NUMBER },
                    browArch: { type: Type.NUMBER },
                    browTilt: { type: Type.NUMBER },
                    browPinch: { type: Type.NUMBER },
                    browLidCoupling: { type: Type.NUMBER },
                    saccadeAmp: { type: Type.NUMBER },
                    blinkCadence: { type: Type.NUMBER },
                    catchlight: { type: Type.NUMBER },
                  },
                  required: ['emotion', 'pupilX', 'pupilY', 'eyelidClosure'],
                },
              },
            },
            required: ['summary', 'transitionMs', 'mappings'],
          },
        },
      })
    );

    const parsed = JSON.parse((response.text ?? '{}').trim()) as {
      summary?: string;
      transitionMs?: number;
      mappings?: Array<{
        emotion?: string;
        pupilX?: number;
        pupilY?: number;
        eyelidClosure?: number;
        pupilDilation?: number;
        squint?: number;
        browHeight?: number;
        browArch?: number;
        browTilt?: number;
        browPinch?: number;
        browLidCoupling?: number;
        saccadeAmp?: number;
        blinkCadence?: number;
        catchlight?: number;
      }>;
    };

    const validSet = new Set<string>(VALID_EMOTION_IDS);
    const clampVal = (v: unknown, min: number, max: number, fb: number) =>
      typeof v === 'number' && Number.isFinite(v)
        ? Math.round(Math.max(min, Math.min(max, v)) * 100) / 100
        : fb;

    const emotionOcularMap: Record<
      string,
      {
        pupilX: number;
        pupilY: number;
        eyelidClosure: number;
        pupilDilation: number;
        squint: number;
        browHeight: number;
        browArch: number;
        browTilt: number;
        browPinch: number;
        browLidCoupling?: number;
        saccadeAmp: number;
        blinkCadence: number;
        catchlight: number;
      }
    > = {};

    for (const item of parsed.mappings ?? []) {
      const emo = typeof item.emotion === 'string' ? item.emotion.trim() : '';
      if (!validSet.has(emo)) continue;
      emotionOcularMap[emo] = {
        pupilX: clampVal(item.pupilX, -1, 1, 0),
        pupilY: clampVal(item.pupilY, -1, 1, 0),
        eyelidClosure: clampVal(item.eyelidClosure, -0.35, 1, 0),
        pupilDilation: clampVal(item.pupilDilation, 0.6, 1.4, 1.0),
        squint: clampVal(item.squint, 0, 1.0, 0.0),
        browHeight: clampVal(item.browHeight, -1, 1, 0.0),
        browArch: clampVal(item.browArch, -1, 1, 0.0),
        browTilt: clampVal(item.browTilt, -1, 1, 0.0),
        browPinch: clampVal(item.browPinch, 0, 1, 0.0),
        ...(typeof item.browLidCoupling === 'number' && Number.isFinite(item.browLidCoupling)
          ? { browLidCoupling: clampVal(item.browLidCoupling, 0, 2.0, 1.0) }
          : {}),
        saccadeAmp: clampVal(item.saccadeAmp, 0.0, 2.5, 1.0),
        blinkCadence: clampVal(item.blinkCadence, 0.2, 3.0, 1.0),
        catchlight: clampVal(item.catchlight, 0.4, 2.0, 1.0),
      };
    }

    if (Object.keys(emotionOcularMap).length === 0) {
      res.status(502).json({
        error: 'The AI returned an empty emotion mapping. Please clarify your rules and try again.',
      });
      return;
    }

    const transitionMs = Math.round(
      Math.max(0, Math.min(1000, typeof parsed.transitionMs === 'number' ? parsed.transitionMs : 320))
    );

    res.json({
      summary: typeof parsed.summary === 'string' ? parsed.summary : 'Generated emotion ocular mapping.',
      transitionMs,
      emotionOcularMap,
    });
  } catch (err: unknown) {
    const formatted = formatGeminiError(err, 'Failed to generate emotion ocular JSON.');
    if (formatted.quotaExceeded) {
      console.warn('[Emotion Ocular AI] Gemini free-tier quota reached.');
    } else {
      console.error('Generate emotion ocular JSON error:', err);
    }
    res.status(formatted.status).json({
      error: formatted.message,
      quotaExceeded: formatted.quotaExceeded ?? false,
    });
  }
});

// Stage 2C: High-precision hand & arm skeleton detection (21 keypoints per hand + shoulder/elbow/wrist)
}
