/**
 * Synthetic syllable train for the in-panel 测试说话 drive.
 * The 3D panel is full-screen on phones, so the main stage's TTS/Live
 * controls are unreachable while it is open and the shared mouth refs sit
 * at 0 — this gives the panel its own talking drive for testing.
 */
export function testSpeechMouth(now: number) {
  const t = now * 4.6;
  const gate = Math.max(0, Math.sin(t)) ** 1.5;
  const phrase = 0.55 + 0.45 * Math.sin(now * 1.7);
  return {
    openness: Math.min(1, gate * phrase * (0.65 + 0.35 * Math.sin(t * 2.3))),
    spread: 0.45 * Math.max(0, Math.sin(now * 2.3)),
    roundness: 0.55 * Math.max(0, Math.sin(now * 2.3 + Math.PI)),
  };
}
