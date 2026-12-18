// Pick the best browser speech-synthesis voice for a language.
// Split from App.tsx (behaviour-preserving modularization); moved verbatim.
import { type DefaultLanguage } from '../../types';

export const pickVoiceForLanguage = (voices: SpeechSynthesisVoice[], lang: DefaultLanguage) => {
  if (voices.length === 0) return '';
  if (lang !== 'auto') {
    const prefix = lang.split('-')[0].toLowerCase();
    const exact = voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase());
    if (exact) return exact.voiceURI;
    const partial = voices.find((v) => v.lang.toLowerCase().startsWith(prefix));
    if (partial) return partial.voiceURI;
  }
  const def =
    voices.find((v) => v.lang.startsWith('en') || v.lang.startsWith('zh')) ||
    voices[0];
  return def ? def.voiceURI : '';
};
