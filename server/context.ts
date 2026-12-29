// Explicit dependency contract passed to every route/live module.
// Split from server.ts (behaviour-preserving modularization): modules receive
// exactly the collaborators they use instead of closing over module globals.
import type { GoogleGenAI } from '@google/genai';
import type {
  ExecFileOptions,
  ExecFileOptionsWithBufferEncoding,
} from 'node:child_process';
import type { TtsCacheState } from './ttsCache.ts';

/** promisify(execFile) as used by this server: string or Buffer stdout. */
export interface ExecFileAsync {
  (
    file: string,
    args: readonly string[],
    options: ExecFileOptionsWithBufferEncoding
  ): Promise<{ stdout: Buffer; stderr: Buffer }>;
  (
    file: string,
    args?: readonly string[] | null,
    options?: ExecFileOptions
  ): Promise<{ stdout: string; stderr: string }>;
}

export interface ServerContext {
  ai: GoogleGenAI;
  liveAi: GoogleGenAI;
  geminiApiKey: string | undefined;
  execFileAsync: ExecFileAsync;
  tts: TtsCacheState;
}
