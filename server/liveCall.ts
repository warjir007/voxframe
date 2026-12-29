// Live-call WebSocket bridge to Gemini Live.
// Split verbatim from server.ts (behaviour-preserving modularization).
import http from 'node:http';
import type { ServerContext } from './context.ts';
import { formatGeminiError } from './gemini.ts';
import { classifyLiveContextExpression, detectFastLiveExpression } from './liveExpression.ts';
import type { LiveExpression } from './liveExpression.ts';
import { sanitizeSpokenSentenceText } from './spokenText.ts';
import { runGroundedWebSearch } from './webSearch.ts';
import { Behavior, FunctionResponseScheduling, Modality, Type } from '@google/genai';
import type { FunctionDeclaration, LiveServerMessage } from '@google/genai';
import { WebSocket, WebSocketServer } from 'ws';

export function attachLiveCallWebSocket(httpServer: http.Server, ctx: ServerContext): void {
  const { ai, liveAi, geminiApiKey } = ctx;
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (req, socket, head) => {
    const reqPath = (req.url || '').split('?')[0];
    if (reqPath !== '/api/live-call') {
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });

  wss.on('connection', async (clientWs, req) => {
    let closed = false;
    let session: Awaited<ReturnType<typeof liveAi.live.connect>> | null = null;
    const pendingAudioChunks: string[] = [];
    let pendingVideoFrame: { data: string; mimeType: string } | null = null;
    let userTurnAccum = '';
    let lastUserTurn = '';
    let avatarTurnAccum = '';
    let turnSeq = 0;
    let lastSentExpression: LiveExpression = 'neutral';
    let lastSentIntensity = 0.6;
    let emotionSetByToolThisTurn = false;

    const safeSend = (payload: unknown) => {
      if (!closed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const emitExpression = (
      expr: LiveExpression, intensity = 0.6, fromTool = false,
      marker?: Record<string, unknown>,
    ) => {
      const clampedIntensity = Math.max(0, Math.min(1, Number.isFinite(intensity) ? intensity : 0.6));
      if (
        fromTool ||
        expr !== lastSentExpression ||
        Math.abs(clampedIntensity - lastSentIntensity) > 0.04
      ) {
        lastSentExpression = expr;
        lastSentIntensity = clampedIntensity;
        safeSend({
          type: 'emotion',
          expression: expr,
          intensity: clampedIntensity,
          fromTool,
          // Structured VAD marker for the continuous emotion engine.
          ...(marker ? { marker } : {}),
        });
      }
    };

    try {
      if (!geminiApiKey) {
        console.warn('[Live Call] GEMINI_API_KEY is not configured.');
        safeSend({
          type: 'error',
          error:
            'Gemini API key is not configured. Add or select a valid GEMINI_API_KEY in Settings > Secrets and try again.',
        });
        if (!closed && clientWs.readyState === WebSocket.OPEN) {
          clientWs.close();
        }
        return;
      }

      const reqUrl = new URL(
        req.url || '/api/live-call',
        `http://${req.headers.host || 'localhost'}`
      );
      const voiceParam = reqUrl.searchParams.get('voiceName') || 'Kore';
      const allowedVoices = ['Kore', 'Puck', 'Charon', 'Fenrir', 'Zephyr'];
      const selectedVoice = allowedVoices.includes(voiceParam)
        ? voiceParam
        : 'Kore';
      const persona = (reqUrl.searchParams.get('persona') || 'Portrait Avatar')
        .trim()
        .slice(0, 80);
      const style = (
        reqUrl.searchParams.get('style') ||
        'Friendly, natural, expressive, conversational'
      )
        .trim()
        .slice(0, 120);
      const langParam = (reqUrl.searchParams.get('lang') || 'auto')
        .trim()
        .slice(0, 16);
      const webSearchParam = reqUrl.searchParams.get('webSearch');
      const webSearchEnabled =
        webSearchParam !== '0' && webSearchParam !== 'false';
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
        langParam !== 'auto' && langMap[langParam]
          ? `- Default Language: Speak primarily in ${langMap[langParam]} unless the user explicitly asks you to switch languages.`
          : '- Language: Automatically match whichever language the user speaks.';

      const todayUtc = new Date().toISOString().slice(0, 10);
      const searchToolDecl: FunctionDeclaration = {
        name: 'searchWeb',
        description:
          'Search Google for up-to-date real-world knowledge such as today weather, breaking news, current market prices, live sports scores, or recent post-cutoff events.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            query: {
              type: Type.STRING,
              description:
                'Focused web search query to retrieve the latest accurate facts.',
            },
          },
          required: ['query'],
        },
      };

      const setEmotionDecl: FunctionDeclaration = {
        name: 'set_emotion',
        behavior: Behavior.NON_BLOCKING,
        description:
          'Set facial expression and emotional intensity asynchronously without pausing or interrupting speech. Call this BEFORE speaking the content it belongs to, so the expression lands on the right word.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            emotion: {
              type: Type.STRING,
              description:
                'Emotion name: neutral, happy, joy, excited, playful, amused, confident, surprise, shocked, shy, curious, thoughtful, angry, sad, skeptical, concern, disgust, fear. Respond to the user, do not mirror their emotion (angry user -> concern).',
            },
            intensity: {
              type: Type.NUMBER,
              description:
                'Intensity float from 0.0 to 1.0 (e.g. 0.25-0.40 for mildly pleased, 0.55-0.75 for cheerful/engaged, 0.85-1.0 for overjoyed/shocked/furious).',
            },
            v: { type: Type.NUMBER, description: 'Valence -1..1 (unpleasant..pleasant). Optional; refines the label.' },
            a: { type: Type.NUMBER, description: 'Arousal -1..1 (calm..activated). Optional.' },
            d: { type: Type.NUMBER, description: 'Dominance/control -1..1. Optional.' },
            confidence: { type: Type.NUMBER, description: 'Confidence 0..1 in this emotion read. Optional, default 0.8.' },
            reason: { type: Type.STRING, description: 'Short reason, e.g. user mentioned overtime. Optional.' },
            head_gesture: {
              type: Type.STRING,
              description: 'Optional semantic head gesture timed to the stressed word: affirm (nod), negate (shake), uncertain (tilt), enumerate, emphasis. Omit for most replies.',
            },
            gesture_delay_ms: { type: Type.NUMBER, description: 'Ms from now until the stressed word the gesture peaks on (0-3000). Optional.' },
          },
          required: ['emotion', 'intensity'],
        },
      };


      const anchorOffsetSchema = {
        type: Type.OBJECT,
        properties: {
          du: { type: Type.NUMBER, description: 'Horizontal offset -0.38..0.38 of mouth width (+ right)' },
          dv: { type: Type.NUMBER, description: 'Vertical offset -0.38..0.38 of mouth width (+ down)' },
        },
      };
      const setPhonemeAnchorsDecl: FunctionDeclaration = {
        name: 'set_phoneme_anchors',
        behavior: Behavior.NON_BLOCKING,
        description:
          'Customize fine mouth-shape anchors for specific phonemes when the user asks to adjust mouth shape/lip-sync/口型 for certain sounds. Each phoneme gets 8-point lip-contour offsets (ml left corner, ulL/ul/ulR upper lip, mr right corner, llR/ll/llL lower lip) plus scalar articulation. Changes apply immediately, persist locally, and are reused in later speech.',
        parameters: {
          type: Type.OBJECT,
          properties: {
            language: { type: Type.STRING, description: 'zh-CN or en-US' },
            phonemes: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  id: { type: Type.STRING, description: 'Pinyin initial/final (a o e i u ü b p m f zh ch sh...) or English phoneme id' },
                  openness: { type: Type.NUMBER, description: '0..1 jaw/lip opening' },
                  spread: { type: Type.NUMBER, description: '-1 pursed .. 1 retracted' },
                  roundness: { type: Type.NUMBER, description: '0..1 lip rounding' },
                  lipPress: { type: Type.NUMBER, description: '0..1 bilabial seal' },
                  labiodental: { type: Type.NUMBER, description: '0..1 lower-lip tuck (f/v)' },
                  tongueLift: { type: Type.NUMBER, description: '0..1 tongue tip lift' },
                  cornerLift: { type: Type.NUMBER, description: '-0.5..0.5 corner lift' },
                  jawDrop: { type: Type.NUMBER, description: '0.5..1.5 jaw opening multiplier' },
                  edgeAnchors: {
                    type: Type.OBJECT,
                    properties: {
                      ml: anchorOffsetSchema, ulL: anchorOffsetSchema, ul: anchorOffsetSchema,
                      ulR: anchorOffsetSchema, mr: anchorOffsetSchema, llR: anchorOffsetSchema,
                      ll: anchorOffsetSchema, llL: anchorOffsetSchema,
                    },
                  },
                },
                required: ['id'],
              },
            },
          },
          required: ['phonemes'],
        },
      };

      const webSearchRule = webSearchEnabled
        ? `\nLIVE WEB KNOWLEDGE:\n- Today's date (UTC): ${todayUtc}.\n- Use searchWeb ONLY when the user specifically asks for live or up-to-date real-world data (such as today's weather, breaking news, current prices/markets, live sports scores, or recent post-cutoff events). NEVER call searchWeb for greetings, casual banter, opinions, general knowledge, or camera conversation—answer those directly and immediately.`
        : `\n- Today's date (UTC): ${todayUtc}.`;

      const systemInstruction = `You are "${persona}", speaking directly to the user in a live one-on-one audio and video call. Delivery style: ${style}.
${languageRule}${webSearchRule}
BEHAVIOR & EMOTION:
- React with genuine human emotions matching the conversation: be cheerful when things are fun, curious when intrigued, surprised at shocking news, thoughtful on tricky questions, shy/amused when complimented or teased, and genuinely irritated or angry if provoked, disrespected, or pushed too far.
- Match your VOICE TONE, SPEAKING RATE, VOLUME, and PAUSES naturally to your current emotion like a real person: slightly faster, brighter, and livelier with brisk short pauses when happy, excited, or anxious; slower, softer, and gentler with longer breath pauses when sad, tired, shy, or thoughtful; sharper, firmer, and more clipped when angry; brief catch-breath beat and upward lift when surprised. Keep vocal changes natural and conversational—never theatrical shouting.
- When live camera video frames are streamed to you, you can see the user and the real world through their camera. Naturally notice, observe, and talk about what is visible in the camera view (people, expressions, objects held up, room surroundings, text, scenes) when relevant—and only describe what you actually see in the frames.
STRICT OUTPUT RULES:
- Speak ONLY natural, conversational sentences addressed directly to the user.
- Keep each response concise and unhurried (1 to 3 spoken sentences per turn) with natural breath pauses after phrases and a soft finish at the end of thoughts, adjusting your tempo naturally to match the emotion.
- EMOTION FUNCTION CALL: Whenever your emotional state changes (or at the beginning of an expressive reply), call set_emotion(emotion, intensity) silently in the background while speaking—for example, intensity 0.30 when mildly pleased vs. 0.92 when overjoyed.
- NEVER output text tags like [emotion:happy] or [happy] or markdown in speech or transcripts.
- PHONEME ANCHORS: When the user asks to adjust mouth shape/lip-sync/口型 for specific sounds, call set_phoneme_anchors with per-phoneme fine lip-contour offsets and scalars, then briefly confirm in speech. Do not call it unprompted.`;

      clientWs.on('message', (raw) => {
        if (closed) return;
        try {
          const parsed = JSON.parse(raw.toString()) as {
            type?: string;
            audio?: string;
            text?: string;
            video?: string;
            data?: string;
            mimeType?: string;
          };
          if (parsed.type === 'text' && typeof parsed.text === 'string') {
            const cleanText = parsed.text.trim().slice(0, 600);
            if (cleanText && session) {
              lastUserTurn = cleanText;
              session.sendRealtimeInput({ text: cleanText });
            }
            return;
          }
          const rawVideo =
            parsed.type === 'video' && typeof parsed.data === 'string'
              ? parsed.data
              : typeof parsed.video === 'string'
                ? parsed.video
                : null;
          if (rawVideo) {
            const cleanVideo = rawVideo
              .replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '')
              .trim();
            if (cleanVideo && cleanVideo.length <= 2_000_000) {
              const videoMime =
                parsed.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
              if (session) {
                session.sendRealtimeInput({
                  video: {
                    data: cleanVideo,
                    mimeType: videoMime,
                  },
                });
              } else {
                pendingVideoFrame = { data: cleanVideo, mimeType: videoMime };
              }
            }
            return;
          }
          if (parsed.audio && typeof parsed.audio === 'string') {
            if (session) {
              session.sendRealtimeInput({
                audio: {
                  data: parsed.audio,
                  mimeType: 'audio/pcm;rate=16000',
                },
              });
            } else if (pendingAudioChunks.length < 80) {
              pendingAudioChunks.push(parsed.audio);
            }
          }
        } catch {
          // Ignore malformed frame
        }
      });

      clientWs.on('close', () => {
        closed = true;
        if (session) {
          try {
            session.close();
          } catch {
            // Ignore close errors
          }
          session = null;
        }
      });

      let connectTimeoutHandle: ReturnType<typeof setTimeout> | null = null;
      const connectedSession = await Promise.race([
        liveAi.live.connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: selectedVoice },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [
              {
                functionDeclarations: [
                  ...(webSearchEnabled ? [searchToolDecl] : []),
                  setEmotionDecl,
                  setPhonemeAnchorsDecl,
                ],
              },
            ],
            systemInstruction,
          },
          callbacks: {
            onopen: () => {
              // Wait until connect resolves & buffered audio/video flush before emitting ready
            },
            onmessage: (message: LiveServerMessage) => {
              if (closed) return;

              const toolCalls = message.toolCall?.functionCalls;
              if (Array.isArray(toolCalls) && toolCalls.length > 0) {
                for (const call of toolCalls) {
                  if (call.name === 'searchWeb') {
                    const queryArg =
                      typeof (call.args as { query?: unknown })?.query === 'string'
                        ? ((call.args as { query: string }).query || '').trim()
                        : lastUserTurn;
                    safeSend({ type: 'searching', query: queryArg });
                    void (async () => {
                      let searchTimer: ReturnType<typeof setTimeout> | null = null;
                      try {
                        const result = await Promise.race([
                          runGroundedWebSearch(ai, queryArg, langParam),
                          new Promise<never>((_, reject) => {
                            searchTimer = setTimeout(() => {
                              reject(new Error('Web search exceeded 6s limit'));
                            }, 6000);
                          }),
                        ]);
                        if (!closed) {
                          safeSend({ type: 'searching', query: '' });
                          safeSend({
                            type: 'sources',
                            query: queryArg,
                            sources: result.sources,
                            searchQueries: result.searchQueries,
                          });
                        }
                        if (!closed && session) {
                          session.sendToolResponse({
                            functionResponses: [
                              {
                                id: call.id,
                                name: call.name,
                                response: {
                                  answer: result.answer,
                                  sources: result.sources.slice(0, 4),
                                },
                              },
                            ],
                          });
                        }
                      } catch (toolErr: unknown) {
                        const errMsg =
                          toolErr instanceof Error
                            ? toolErr.message
                            : 'Web search failed.';
                        if (!closed) {
                          safeSend({ type: 'searching', query: '' });
                        }
                        if (!closed && session) {
                          session.sendToolResponse({
                            functionResponses: [
                              {
                                id: call.id,
                                name: call.name,
                                response: {
                                  answer:
                                    'Live lookup was slow or unavailable right now; respond concisely from what you already know without stalling.',
                                  error: errMsg,
                                },
                              },
                            ],
                          });
                        }
                      } finally {
                        if (searchTimer) clearTimeout(searchTimer);
                      }
                    })();
                  } else if (call.name === 'set_emotion') {
                    const args = call.args as { emotion?: unknown; intensity?: unknown; v?: unknown; a?: unknown; d?: unknown; confidence?: unknown; reason?: unknown; head_gesture?: unknown; gesture_delay_ms?: unknown };
                    const rawEmotionArg =
                      typeof args?.emotion === 'string'
                        ? args.emotion.toLowerCase().trim()
                        : 'neutral';
                    const aliasMap: Record<string, LiveExpression> = {
                      joyful: 'joy',
                      overjoyed: 'joy',
                      pleased: 'happy',
                      cheerful: 'happy',
                      surprised: 'surprise',
                      thinking: 'thoughtful',
                      mad: 'angry',
                      furious: 'angry',
                      calm: 'neutral',
                      disgust: 'sarcastic',
                      disgusted: 'sarcastic',
                      fear: 'anxious',
                      afraid: 'anxious',
                      scared: 'shocked',
                    };
                    const emotionArg = aliasMap[rawEmotionArg] ?? rawEmotionArg;
                    const intensityArg =
                      typeof args?.intensity === 'number' && Number.isFinite(args.intensity)
                        ? Math.max(0, Math.min(1, args.intensity))
                        : 0.6;
                    const validExprs: LiveExpression[] = [
                      'neutral',
                      'happy',
                      'joy',
                      'excited',
                      'playful',
                      'amused',
                      'confident',
                      'surprise',
                      'shocked',
                      'shy',
                      'curious',
                      'thoughtful',
                      'angry',
                      'sad',
                      'skeptical',
                      'sarcastic',
                      'anxious',
                    ];
                    const safeExpr = validExprs.includes(emotionArg as LiveExpression)
                      ? (emotionArg as LiveExpression)
                      : 'neutral';

                    emotionSetByToolThisTurn = true;
                    emitExpression(safeExpr, intensityArg, true, {
                      emotion: safeExpr, intensity: intensityArg,
                      v: typeof args?.v === 'number' ? args.v : undefined,
                      a: typeof args?.a === 'number' ? args.a : undefined,
                      d: typeof args?.d === 'number' ? args.d : undefined,
                      confidence: typeof args?.confidence === 'number' ? args.confidence : undefined,
                      reason: typeof args?.reason === 'string' ? args.reason.slice(0, 120) : undefined,
                      headGesture: typeof args?.head_gesture === 'string' ? args.head_gesture.slice(0, 24) : undefined,
                      gestureDelayMs: typeof args?.gesture_delay_ms === 'number' ? Math.max(0, Math.min(3000, args.gesture_delay_ms)) : undefined,
                    });
                    if (!closed && session) {
                      session.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            scheduling: FunctionResponseScheduling.SILENT,
                            response: { status: 'ok', emotion: safeExpr, intensity: intensityArg },
                          },
                        ],
                      });
                    }
                  } else if (call.name === 'set_phoneme_anchors') {
                    safeSend({ type: 'phonemeAnchors', phonemeAnchors: call.args ?? {} });
                    if (!closed && session) {
                      session.sendToolResponse({
                        functionResponses: [
                          {
                            id: call.id,
                            name: call.name,
                            scheduling: FunctionResponseScheduling.SILENT,
                            response: { status: 'ok' },
                          },
                        ],
                      });
                    }
                  }
                }
              }

              const content = message.serverContent;
              if (!content) return;

              if (content.interrupted) {
                turnSeq++;
                emotionSetByToolThisTurn = false;
                avatarTurnAccum = '';
                safeSend({ type: 'interrupted' });
              }

              // Internal-only user transcription fallback when set_emotion tool wasn't triggered
              if (content.inputTranscription?.text) {
                userTurnAccum += content.inputTranscription.text;
                lastUserTurn = userTurnAccum.trim();
                if (!emotionSetByToolThisTurn) {
                  const userFastExpr = detectFastLiveExpression(lastUserTurn);
                  if (userFastExpr === 'amused' || userFastExpr === 'sad') {
                    emitExpression(userFastExpr, 0.58, false);
                  }
                }
              }

              if (content.outputTranscription?.text) {
                const rawText = content.outputTranscription.text;
                const cleaned = sanitizeSpokenSentenceText(
                  rawText.replace(/\[(?:emotion:)?[a-z]+\]/gi, '')
                );
                if (cleaned) {
                  avatarTurnAccum += (avatarTurnAccum ? ' ' : '') + cleaned;
                  if (!emotionSetByToolThisTurn) {
                    const fastExpr = detectFastLiveExpression(avatarTurnAccum);
                    if (fastExpr) {
                      if (!(lastSentExpression === 'amused' && fastExpr === 'happy')) {
                        emitExpression(fastExpr, 0.56, false);
                      }
                    }
                  }
                  safeSend({ type: 'sentence', text: cleaned });
                }
              }

              for (const part of content.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend({ type: 'audio', data: part.inlineData.data });
                }
              }

              if (content.turnComplete) {
                const seqSnapshot = ++turnSeq;
                const hadToolEmotion = emotionSetByToolThisTurn;
                emotionSetByToolThisTurn = false;
                const userSnapshot = lastUserTurn;
                const avatarSnapshot = avatarTurnAccum.trim();
                userTurnAccum = '';
                avatarTurnAccum = '';
                safeSend({ type: 'turnComplete' });

                if (!hadToolEmotion && (avatarSnapshot || userSnapshot)) {
                  void classifyLiveContextExpression(ai, userSnapshot, avatarSnapshot).then(
                    (expr) => {
                      if (
                        !closed &&
                        expr &&
                        seqSnapshot === turnSeq &&
                        !emotionSetByToolThisTurn
                      ) {
                        emitExpression(expr, 0.58, false);
                      }
                    }
                  );
                }
              }
            },
            onerror: (errEvent) => {
              const formatted = formatGeminiError(
                errEvent?.message ? new Error(errEvent.message) : errEvent,
                'Live voice call encountered a connection error.'
              );
              safeSend({
                type: 'error',
                error: formatted.message,
                quotaExceeded: formatted.quotaExceeded ?? false,
              });
            },
            onclose: (closeEvent?: { code?: number; reason?: string }) => {
              if (!closed) {
                if (closeEvent?.code && closeEvent.code !== 1000) {
                  console.warn(
                    `[Live Call] Upstream closed unexpectedly (code=${closeEvent.code}, reason=${closeEvent.reason || 'none'})`
                  );
                  safeSend({
                    type: 'error',
                    error:
                      closeEvent.reason ||
                      `Live voice session closed unexpectedly (code ${closeEvent.code}).`,
                  });
                }
                closed = true;
                if (clientWs.readyState === WebSocket.OPEN) {
                  clientWs.close();
                }
              }
            },
          },
        }),
        new Promise<never>((_, reject) => {
          connectTimeoutHandle = setTimeout(() => {
            reject(new Error('Live voice session connection timed out. Please try again.'));
          }, 12000);
        }),
      ]).finally(() => {
        if (connectTimeoutHandle) clearTimeout(connectTimeoutHandle);
      });

      session = connectedSession;

      if (closed) {
        session.close();
        session = null;
        return;
      }

      // Flush any audio buffered while Live session was opening
      while (pendingAudioChunks.length > 0 && session && !closed) {
        const chunk = pendingAudioChunks.shift()!;
        session.sendRealtimeInput({
          audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' },
        });
      }
      if (pendingVideoFrame && session && !closed) {
        session.sendRealtimeInput({
          video: pendingVideoFrame,
        });
        pendingVideoFrame = null;
      }

      safeSend({ type: 'ready' });
    } catch (err: unknown) {
      const formatted = formatGeminiError(
        err,
        'Failed to start live audio call with avatar.'
      );
      if (formatted.quotaExceeded) {
        console.warn('[Live Call] Gemini free-tier quota reached.');
      } else if (formatted.apiKeyInvalid) {
        console.warn('[Live Call] Gemini API key is missing or invalid.');
      } else {
        console.error('Live Call error:', err);
      }
      safeSend({
        type: 'error',
        error: formatted.message,
        quotaExceeded: formatted.quotaExceeded ?? false,
      });
      if (!closed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.close();
      }
    }
  });
}
