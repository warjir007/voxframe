/**
 * Client-side application of an AI per-phoneme anchor patch:
 * validate/clamp -> persist library -> sync lip-sync runtime -> log the
 * exact JSON -> notify editor surfaces (shared phoneme library reloads).
 */
import {
  appendAiPhonemeAnchorLog,
  applyAiPhonemeAnchorPatch,
  loadPhonemeLibraryStore,
  PHONEME_ANCHORS_AI_EVENT,
  savePhonemeLibraryStore,
  type AiPhonemeAnchorLogEntry,
} from '../../../core/phoneme';
import { setRuntimePhonemeLibraryStore } from './customLibrary';

export function applyAiPhonemeAnchorsClient(
  payload: unknown,
  source: AiPhonemeAnchorLogEntry['source']
): { applied: string[]; skipped: string[]; appliedJson: string } {
  const result = applyAiPhonemeAnchorPatch(loadPhonemeLibraryStore(), payload);
  if (result.applied.length > 0) {
    savePhonemeLibraryStore(result.store);
    setRuntimePhonemeLibraryStore(result.store);
  }
  appendAiPhonemeAnchorLog({
    at: new Date().toISOString(),
    source,
    applied: result.applied,
    skipped: result.skipped,
    json: result.appliedJson,
  });
  if (typeof window !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(PHONEME_ANCHORS_AI_EVENT, { detail: result })
    );
  }
  return result;
}
