// POST /api/avatar-chat route.
// Split verbatim from server.ts (behaviour-preserving modularization).
import crypto from 'node:crypto';
import type { ServerContext } from './context.ts';
import { formatGeminiError, withRetry } from './gemini.ts';
import { detectFastLiveExpression } from './liveExpression.ts';
import { sanitizeSpokenSentenceText } from './spokenText.ts';
import { extractGroundingSources, fetchDirectWebSearch, looksLikeSearchRefusal, tryFetchLiveWeather } from './webSearch.ts';
import type { SearchSource } from './webSearch.ts';
import { ThinkingLevel, Type } from '@google/genai';
import type { Express, Request, Response } from 'express';

export function registerAvatarChatRoutes(app: Express, ctx: ServerContext): void {
  const { ai } = ctx;
app.post('/api/avatar-chat', async (req: Request, res: Response) => {
  try {
    const {
      message,
      history,
      persona,
      style,
      lang,
      webSearch,
      cameraFrameBase64,
      cameraMimeType,
    } = req.body as {
      message?: string;
      history?: Array<{ role?: string; text?: string }>;
      persona?: string;
      style?: string;
      lang?: string;
      webSearch?: boolean;
      cameraFrameBase64?: string;
      cameraMimeType?: string;
    };

    const cleanMessage = (message || '').trim().slice(0, 800);
    if (!cleanMessage) {
      res.status(400).json({ error: 'Message text is required.' });
      return;
    }

    const useWebSearch = webSearch !== false;
    const cleanPersona = (persona || 'Portrait Avatar').trim().slice(0, 80);
    const cleanStyle = (
      style || 'Friendly, natural, expressive, conversational'
    )
      .trim()
      .slice(0, 120);
    const cleanLang = (lang || 'auto').trim().slice(0, 16);

    const langMap: Record<string, string> = {
      'en-US': 'English',
      'zh-CN': 'Mandarin Chinese (简体中文)',
      'ja-JP': 'Japanese (日本語)',
      'ko-KR': 'Korean (한국어)',
      'es-ES': 'Spanish (Español)',
      'fr-FR': 'French (Français)',
      'de-DE': 'German (Deutsch)',
    };
    const languageRule =
      cleanLang !== 'auto' && langMap[cleanLang]
        ? `- Default Language: Reply primarily in ${langMap[cleanLang]} unless the user explicitly asks you to switch languages.`
        : '- Language: Automatically reply in whichever language the user typed.';

    const cleanCameraBase64 =
      typeof cameraFrameBase64 === 'string'
        ? cameraFrameBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '').trim()
        : '';
    const validCameraBase64 =
      cleanCameraBase64 && cleanCameraBase64.length <= 2_500_000
        ? cleanCameraBase64
        : '';
    const validCameraMime =
      cameraMimeType === 'image/png' || cameraMimeType === 'image/webp'
        ? cameraMimeType
        : 'image/jpeg';

    const nowUtc = new Date().toISOString();
    const allowedExprs = [
      'neutral',
      'happy',
      'joy',
      'sad',
      'surprise',
      'shocked',
      'thoughtful',
      'curious',
      'angry',
      'energy',
      'amused',
      'skeptical',
      'confident',
    ];

    const searchInstructionBlock = useWebSearch
      ? `LIVE WEB KNOWLEDGE:
- Current date and time (UTC): ${nowUtc}.
- You have live access to Google Search. Whenever the user asks about current events, latest news, weather, stocks/crypto/prices, sports scores, recent releases, real-world facts you should verify, or any time-sensitive knowledge, ALWAYS use Google Search to look up the latest accurate facts before answering.
- Do NOT mention search syntax, do NOT read out URLs, and do NOT cite bracketed source numbers like [1]. Speak naturally as if you just know it.`
      : `- Current date and time (UTC): ${nowUtc}.`;

    const baseSystemInstruction = `You are "${cleanPersona}", having a live face-to-face conversation with the user. Delivery style: ${cleanStyle}.
${languageRule}
${searchInstructionBlock}
BEHAVIOR & EMOTION:
- Stay naturally in character as "${cleanPersona}" while remaining warm, direct, and responsive to what the user typed.
- If a live camera image is attached to the user's message, look carefully at what is visible in the camera frame (people, objects, room, surroundings, gestures, text, lighting) and naturally talk about or respond to what you see in their world.
- Choose the single best facial expression ("neutral", "happy", "joy", "sad", "surprise", "shocked", "thoughtful", "curious", "angry", "energy", "amused", "skeptical", "confident") matching the emotional tone of your reply—it directly drives speaking tone, pace, pauses, and mouth expressiveness. IMPORTANT: Choose "amused" whenever the user compliments your looks/voice, flirts, teases you, or tries to make you blush/shy, or when you respond shyly/flattered.
STRICT OUTPUT RULES:
- Speak ONLY natural, conversational sentences addressed directly to the user, ready to be spoken aloud.
- Keep each reply concise and natural (1 to 3 spoken sentences), shaping phrasing and punctuation to match the emotion's natural rhythm: brisk short clauses for excitement, urgency, or joy; gentler commas and measured unhurried phrasing for thoughtful, sad, or tender moments; crisp firm sentences for anger or confidence.
- NEVER include raw URLs, markdown links, citation brackets like [1], stage directions, sound-effect tags, emojis, bracketed notes like [laughs] or *smiles*, markdown, bullet points, or meta-talk about being an AI.
PHONEME MOUTH ANCHORS: If (and only if) the user asks to adjust mouth shape / lip-sync / 口型 / 音素锚点 for specific sounds, append ONE json code block after your spoken reply with shape {"language":"zh-CN","phonemes":[{"id":"a","openness":0.9,"jawDrop":1.2,"cornerLift":-0.05,"edgeAnchors":{"ml":{"du":-0.04,"dv":0.02},"ll":{"du":0,"dv":0.10}}}]}. id = pinyin initial/final (a o e i u ü b p m f zh ch sh) or English phoneme id; edgeAnchors keys ml ulL ul ulR mr llR ll llL, du/dv in -0.38..0.38 normalized mouth width (dv + = down); scalars openness/spread/roundness/lipPress/labiodental/tongueLift/cornerLift(-0.5..0.5)/jawDrop(0.5..1.5); edgeAnchors:null resets a phoneme. The block is applied automatically and not spoken.`;

    const contents: Array<{
      role: 'user' | 'model';
      parts: Array<
        { text: string } | { inlineData: { mimeType: string; data: string } }
      >;
    }> = [];
    if (Array.isArray(history)) {
      for (const item of history.slice(-12)) {
        const text = typeof item?.text === 'string' ? item.text.trim().slice(0, 600) : '';
        if (!text) continue;
        const role = item.role === 'avatar' || item.role === 'model' ? 'model' : 'user';
        contents.push({ role, parts: [{ text }] });
      }
    }
    const latestParts: Array<
      { text: string } | { inlineData: { mimeType: string; data: string } }
    > = [];
    if (validCameraBase64) {
      latestParts.push({
        inlineData: {
          mimeType: validCameraMime,
          data: validCameraBase64,
        },
      });
    }
    latestParts.push({ text: cleanMessage });
    contents.push({ role: 'user', parts: latestParts });

    let rawReply = '';
    let parsedExpr = '';
    let sources: SearchSource[] = [];
    let searchQueries: string[] = [];

    if (useWebSearch) {
      const groundedInstruction = `${baseSystemInstruction}
FORMAT:
- First write your concise spoken reply (1 to 3 sentences, plain spoken text only).
- Then on a final new line output exactly: EXPRESSION: <label>`;

      const preWeather = await tryFetchLiveWeather(cleanMessage, cleanLang);
      let weatherSupplement: SearchSource[] = [];
      let weatherQueries: string[] = [];

      if (preWeather) {
        weatherSupplement = preWeather.sources;
        weatherQueries = preWeather.searchQueries;
        const enrichedContents = [
          ...contents.slice(0, -1),
          {
            role: 'user' as const,
            parts: [
              ...latestParts,
              {
                text: `\n[Verified real-time weather retrieved just now]: ${preWeather.answer}\nAnswer the user naturally in character using these exact live weather numbers.`,
              },
            ],
          },
        ];

        try {
          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: enrichedContents,
            config: {
              systemInstruction: groundedInstruction,
            },
          });
          const fullText = (response.text || '').trim();
          const exprMatch = fullText.match(
            /(?:^|\n)\s*EXPRESSION\s*:\s*([a-zA-Z_-]+)\s*$/i
          );
          if (exprMatch) {
            parsedExpr = exprMatch[1].toLowerCase().trim();
            rawReply = fullText.slice(0, exprMatch.index).trim();
          } else {
            rawReply = fullText;
          }
        } catch {
          rawReply = preWeather.answer;
          parsedExpr = 'happy';
        }
        sources = weatherSupplement;
        searchQueries = weatherQueries;
      } else {
        let geminiFailedErr: unknown = null;
        try {
          const response = await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents,
            config: {
              systemInstruction: groundedInstruction,
              tools: [{ googleSearch: {} }],
            },
          });

          const fullText = (response.text || '').trim();
          const exprMatch = fullText.match(
            /(?:^|\n)\s*EXPRESSION\s*:\s*([a-zA-Z_-]+)\s*$/i
          );
          if (exprMatch) {
            parsedExpr = exprMatch[1].toLowerCase().trim();
            rawReply = fullText.slice(0, exprMatch.index).trim();
          } else {
            rawReply = fullText;
          }

          const grounding = extractGroundingSources(response);
          sources = grounding.sources;
          searchQueries = grounding.searchQueries;
        } catch (err) {
          geminiFailedErr = err;
        }

        // If Gemini Google Search refused, returned no grounded reply, or hit an error, fallback to live HTTP search
        if (geminiFailedErr || !rawReply || looksLikeSearchRefusal(rawReply)) {
          const direct = await fetchDirectWebSearch(cleanMessage, cleanLang);
          if (direct.snippets.length > 0) {
            sources = direct.sources;
            searchQueries = direct.searchQueries;
            const summaryContext = direct.snippets.slice(0, 4).join(' ');
            if (!geminiFailedErr) {
              try {
                const retryRes = await ai.models.generateContent({
                  model: 'gemini-4-hydrogen',
                  contents: [
                    ...contents.slice(0, -1),
                    {
                      role: 'user',
                      parts: [
                        ...latestParts,
                        {
                          text: `\n[Verified live web search snippets]: ${summaryContext}\nUse these live search results to answer concisely in 1 to 3 spoken sentences. Never say you lack network access.`,
                        },
                      ],
                    },
                  ],
                  config: {
                    systemInstruction: groundedInstruction,
                  },
                });
                const retryFull = (retryRes.text || '').trim();
                const retryExprMatch = retryFull.match(
                  /(?:^|\n)\s*EXPRESSION\s*:\s*([a-zA-Z_-]+)\s*$/i
                );
                if (retryExprMatch) {
                  parsedExpr = retryExprMatch[1].toLowerCase().trim();
                  rawReply = retryFull.slice(0, retryExprMatch.index).trim();
                } else if (retryFull) {
                  rawReply = retryFull;
                }
              } catch {
                rawReply = direct.snippets.slice(0, 2).join('；');
              }
            } else {
              rawReply = direct.snippets.slice(0, 2).join('；');
            }
          } else if (geminiFailedErr) {
            throw geminiFailedErr;
          }
        }
      }
    } else {
      const response = await withRetry(() =>
        ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction: baseSystemInstruction,
            thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                reply: {
                  type: Type.STRING,
                  description: 'Concise 1-3 spoken conversational sentences addressed directly to the user.',
                },
                expression: {
                  type: Type.STRING,
                  description: 'One of: neutral, happy, joy, sad, surprise, shocked, thoughtful, curious, angry, energy, amused, skeptical, confident',
                },
              },
              required: ['reply', 'expression'],
            },
          },
        })
      );

      const parsed = JSON.parse(response.text || '{}') as {
        reply?: string;
        expression?: string;
      };
      rawReply = parsed.reply || '';
      parsedExpr = (parsed.expression || '').toLowerCase().trim();
    }

    const cleanedReply = sanitizeSpokenSentenceText(rawReply).trim();
    if (!cleanedReply) {
      res.status(502).json({ error: 'Avatar chat returned an empty reply.' });
      return;
    }

    let expression =
      parsedExpr && allowedExprs.includes(parsedExpr)
        ? parsedExpr
        : detectFastLiveExpression(cleanedReply) || 'neutral';

    // Upgrade happy/neutral to shy/amused when user compliments/teases or reply sounds bashful/flattered
    if (
      (expression === 'happy' || expression === 'joy' || expression === 'neutral') &&
      detectFastLiveExpression(`${cleanMessage} ${cleanedReply}`) === 'amused'
    ) {
      expression = 'amused';
    }

    res.json({
      reply: cleanedReply,
      expression,
      sources,
      searchQueries,
    });
  } catch (err: unknown) {
    const formatted = formatGeminiError(
      err,
      'Failed to generate avatar conversation reply.'
    );
    console.error('Avatar chat error:', err);
    res.status(formatted.status).json({
      error: formatted.message,
      quotaExceeded: formatted.quotaExceeded ?? false,
    });
  }
});

// Helper to validate Bearer token for Google Meet API proxy routes
}
