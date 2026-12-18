// TTS response cache with temp-file persistence and quota backoff state.
// Split verbatim from server.ts (behaviour-preserving modularization); the
// former module-level `let` quota timestamp is explicit state on the object.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export interface TtsCacheState {
  cache: Map<string, { audioBase64: string; mimeType: string }>;
  quotaExhaustedUntil: number;
  save(): void;
}

export function createTtsCache(): TtsCacheState {
  const TTS_CACHE_FILE = path.join(os.tmpdir(), 'voxframe-tts-cache.json');
  const cache = new Map<string, { audioBase64: string; mimeType: string }>();

try {
  if (fs.existsSync(TTS_CACHE_FILE)) {
    const raw = JSON.parse(fs.readFileSync(TTS_CACHE_FILE, 'utf8')) as Array<
      [string, { audioBase64: string; mimeType: string }]
    >;
    if (Array.isArray(raw)) {
      for (const [k, v] of raw.slice(-24)) {
        if (typeof k === 'string' && v?.audioBase64) {
          cache.set(k, v);
        }
      }
    }
  }
} catch {
  // Ignore corrupted temp cache
}

  return {
    cache,
    quotaExhaustedUntil: 0,
    save() {
  try {
    fs.writeFileSync(
      TTS_CACHE_FILE,
      JSON.stringify(Array.from(cache.entries())),
      'utf8'
    );
  } catch {
    // Non-fatal temp cache write failure
  }
    },
  };
}
