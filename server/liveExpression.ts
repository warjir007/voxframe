// Live expression types, fast detection and Gemini classification.
// Split verbatim from server.ts (behaviour-preserving modularization).
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

export type LiveExpression =
  | 'neutral'
  | 'happy'
  | 'joy'
  | 'excited'
  | 'playful'
  | 'amused'
  | 'confident'
  | 'surprise'
  | 'shocked'
  | 'shy'
  | 'curious'
  | 'thoughtful'
  | 'angry'
  | 'sad'
  | 'skeptical'
  | 'sarcastic' // disgust mapping target
  | 'anxious'; // fear mapping target

export function detectFastLiveExpression(raw: string): LiveExpression | null {
  const lower = raw.toLowerCase().trim();
  if (!lower) return null;
  if (
    /(难过|伤心|想哭|流泪|眼泪|心碎|悲伤|哭了|舍不得|委屈|遗憾|对不起|好想你|孤独|失去|告别|再见了)/.test(
      lower
    ) ||
    /\b(sad|cry|crying|tears|tearful|heartbroken|heartbreak|grief|mourn|miss you|lonely|sorry|devastated|tragic|painful|weep|sobbing|goodbye)\b/.test(
      lower
    )
  ) {
    return 'sad';
  }
  if (
    /(害羞|脸红|不好意思|过奖|别夸我|别这样|好羞涩|嘴角上扬|受宠若惊|羞死|太甜了|可爱|好帅|心动)/.test(
      lower
    ) ||
    /\b(shy|blush|blushing|flattered|embarrassed|making me blush|aw stop|oh stop|stop it|you're too kind|too sweet|so sweet|bashful|giggle|cute|handsome|adorable|gorgeous|crush|butterflies)\b/.test(
      lower
    )
  ) {
    return 'amused';
  }
  if (
    /(生气|愤怒|气死|讨厌|烦死|混蛋|闭嘴|够了|凭什么|过分|可恶|荒谬|不爽|别烦我|欺人太甚|太不像话|滚开|懒得理|冒犯|放肆|发火|恼火)/.test(
      lower
    ) ||
    /\b(angry|furious|mad|pissed|hate|shut up|enough|ridiculous|unacceptable|annoying|annoyed|irritated|frustrated|outrageous|how dare|stop it|leave me alone|crossed the line|fed up)\b/.test(
      lower
    )
  ) {
    return 'angry';
  }
  if (
    /(惊讶|天哪|不会吧|真的吗|不可思议|吓死|吓一跳|哇塞|居然|竟然|怎么可能|震惊|没想到)/.test(
      lower
    ) ||
    /\b(wow|omg|oh my god|whoa|unbelievable|shocking|surprised|no way|seriously|are you kidding|incredible)\b/.test(
      lower
    ) ||
    /[!！]{2,}|[?？][!！]|[!！][?？]/.test(lower)
  ) {
    return 'surprise';
  }
  if (
    /(开心|高兴|快乐|哈哈|嘻嘻|太棒了|太好了|喜欢|爱你|谢谢|感谢|幸福|美好|精彩|棒极了|欢迎|恭喜|超棒)/.test(
      lower
    ) ||
    /\b(happy|glad|haha|hehe|lol|great|awesome|wonderful|amazing|fantastic|love|yay|excited|delighted|thank you|thanks)\b/.test(
      lower
    )
  ) {
    return 'happy';
  }
  if (
    /(思考|想想|也许|可能|难道|如果|分析|考虑|沉思|琢磨|好奇|奇怪|让我想想|究竟)/.test(
      lower
    ) ||
    /\b(hmm+|let me think|think about|wonder|maybe|perhaps|consider|curious|interesting|ponder)\b/.test(
      lower
    )
  ) {
    return 'thoughtful';
  }
  return null;
}

export async function classifyLiveContextExpression(
  ai: GoogleGenAI,
  userText: string,
  avatarText: string
): Promise<LiveExpression | null> {
  if (!avatarText.trim() && !userText.trim()) return null;
  try {
    const response = await ai.models.generateContent({
      model: 'gemini-4-hydrogen',
      contents: `Classify the avatar's current facial expression based on this live conversation turn.
User just said: ${userText.trim() || '(audio / unclear)'}
Avatar replied: ${avatarText.trim() || '(no text)'}

Pick the single best expression for the avatar's face right now:
- "sad": avatar is sorrowful, heartbroken, crying, tearful, empathetic to loss/pain, lonely, or deeply moved to tears
- "angry": avatar is annoyed, offended, scolding, frustrated, defensive, or mad
- "happy": avatar is warm, cheerful, welcoming, or pleased
- "amused": avatar is shy, blushing, bashful, flattered by a compliment/flirt/tease, or playfully smiling (PREFER "amused" over "happy" whenever complimented, called cute/handsome, or teased about blushing)
- "surprise": avatar is amazed, caught off guard, or exclaiming
- "shocked": avatar is stunned or in total disbelief
- "thoughtful": avatar is pondering, reasoning, hesitant, or explaining carefully
- "curious": avatar is intrigued or asking genuinely curious questions
- "skeptical": avatar is doubtful, suspicious, or raising an eyebrow
- "confident": avatar is proud, bold, or self-assured
- "neutral": calm everyday conversational tone`,
      config: {
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            expression: {
              type: Type.STRING,
              description:
                'One of: neutral, happy, joy, excited, playful, amused, confident, surprise, shocked, shy, curious, thoughtful, angry, sad, skeptical',
            },
          },
          required: ['expression'],
        },
      },
    });
    const parsed = JSON.parse(response.text || '{}') as { expression?: string };
    const valid: LiveExpression[] = [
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
    ];
    if (parsed.expression && valid.includes(parsed.expression as LiveExpression)) {
      return parsed.expression as LiveExpression;
    }
    return null;
  } catch {
    return null;
  }
}
