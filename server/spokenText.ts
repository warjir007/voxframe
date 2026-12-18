// Spoken-sentence text sanitization.
// Split verbatim from server.ts (behaviour-preserving modularization).

export function sanitizeSpokenSentenceText(raw: string): string {
  return raw
    .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/gi, '$1')
    .replace(/https?:\/\/[^\s)>\]]+/gi, '')
    .replace(/\*[^*]*\*/g, '')
    .replace(/\[[^\]]*\]/g, '')
    .replace(/[#_`]/g, '')
    .replace(/\s+/g, ' ');
}
