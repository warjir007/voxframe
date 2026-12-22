/**
 * Shared reactive bridge for the editable per-language phoneme library,
 * active phoneme selection, and lip-edge anchor selection across OralDebugStudio
 * (inline SentencePhonemeTester / PhonemeLibraryPanel) and the Fullscreen Anchor Editor.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  getOrCreateLanguageLibrary,
  loadPhonemeLibraryStore,
  savePhonemeLibraryStore,
  type LanguagePhonemeLibrary,
  type PhonemeEntry,
  type PhonemeLanguageCode,
  type PhonemeLibraryStore,
} from '../../core/phoneme';
import { hasDirtyVisemeEdgeAnchors } from '../../core/anchors/mouthConfig';
import { PHONEME_ANCHORS_AI_EVENT } from '../../core/phoneme/aiAnchors';
import type { VisemeEdgeAnchorKey, VisemeEdgeAnchors } from '../../core/types';
import {
  setPreviewPhonemeEdgeAnchors,
  setRuntimePhonemeLibraryStore,
} from '../../player/api/phonemeVisemes';

export type MouthEdgeEditMode = 'off' | 'phoneme' | 'viseme';

export type EdgeAnchorTarget =
  | { kind: 'canon'; key: VisemeEdgeAnchorKey }
  | { kind: 'extra'; id: string };

let _initialized = false;
let _store: PhonemeLibraryStore | null = null;
let _selectedId = '';
let _selectedEdgeTarget: EdgeAnchorTarget = { kind: 'canon', key: 'ul' };
let _edgeSymmetry = true;
let _edgeAddMode = false;
let _testSentence = '';

let _persistTimer: number | null = null;
let _pendingPersistStore: PhonemeLibraryStore | null = null;
const _listeners = new Set<() => void>();

let _aiListenerBound = false;
function ensureInit(): PhonemeLibraryStore {
  if (!_aiListenerBound && typeof window !== 'undefined') {
    _aiListenerBound = true;
    // AI (Live tool / chat) applied a phoneme-anchor patch and persisted it;
    // reload so every editor surface shows the AI-customized anchors.
    window.addEventListener(PHONEME_ANCHORS_AI_EVENT, () => {
      _store = loadPhonemeLibraryStore();
      setRuntimePhonemeLibraryStore(_store);
      emitChange();
    });
  }
  if (!_initialized || !_store) {
    _initialized = true;
    const loaded = loadPhonemeLibraryStore();
    _store = loaded;
    setRuntimePhonemeLibraryStore(loaded);
    const activeLib = getOrCreateLanguageLibrary(loaded, loaded.activeLanguage);
    if (!_selectedId || !activeLib.phonemes.some((p) => p.id === _selectedId)) {
      _selectedId = activeLib.phonemes[0]?.id ?? '';
    }
  }
  return _store;
}

function emitChange(): void {
  _listeners.forEach((cb) => {
    try {
      cb();
    } catch {
      // ignore subscriber errors
    }
  });
}

export function clonePhonemeLibraryStore(
  src: PhonemeLibraryStore
): PhonemeLibraryStore {
  const languages: Partial<Record<PhonemeLanguageCode, LanguagePhonemeLibrary>> = {};
  for (const [k, lib] of Object.entries(src.languages)) {
    if (!lib) continue;
    languages[k as PhonemeLanguageCode] = {
      ...lib,
      phonemes: lib.phonemes.map((p) => ({
        ...p,
        examples: [...p.examples],
        aliases: [...p.aliases],
        ...(p.edgeAnchors
          ? {
              edgeAnchors: {
                ...p.edgeAnchors,
                ...(p.edgeAnchors.extraPoints
                  ? {
                      extraPoints: p.edgeAnchors.extraPoints.map((ep) => ({
                        ...ep,
                      })),
                    }
                  : {}),
              },
            }
          : {}),
      })),
    };
  }
  return {
    version: src.version,
    activeLanguage: src.activeLanguage,
    languages,
  };
}

export function getSharedPhonemeSnapshot(): {
  store: PhonemeLibraryStore;
  selectedId: string;
  selectedEdgeTarget: EdgeAnchorTarget;
  edgeSymmetry: boolean;
  edgeAddMode: boolean;
  testSentence: string;
} {
  const store = ensureInit();
  return {
    store,
    selectedId: _selectedId,
    selectedEdgeTarget: _selectedEdgeTarget,
    edgeSymmetry: _edgeSymmetry,
    edgeAddMode: _edgeAddMode,
    testSentence: _testSentence,
  };
}

export function flushSharedPhonemeStore(): void {
  if (_persistTimer !== null) {
    window.clearTimeout(_persistTimer);
    _persistTimer = null;
  }
  if (_pendingPersistStore) {
    const toFlush = _pendingPersistStore;
    _pendingPersistStore = null;
    savePhonemeLibraryStore(toFlush);
    setRuntimePhonemeLibraryStore(toFlush);
  }
}

export function commitSharedPhonemeStore(
  nextStore: PhonemeLibraryStore,
  options?: { immediate?: boolean; selectedId?: string }
): void {
  ensureInit();
  _store = nextStore;
  if (options?.selectedId !== undefined) {
    _selectedId = options.selectedId;
  } else {
    const activeLib = getOrCreateLanguageLibrary(
      nextStore,
      nextStore.activeLanguage
    );
    if (
      _selectedId &&
      !activeLib.phonemes.some((p) => p.id === _selectedId)
    ) {
      _selectedId = activeLib.phonemes[0]?.id ?? '';
    }
  }
  setRuntimePhonemeLibraryStore(nextStore);

  const immediate = options?.immediate !== false;
  if (immediate) {
    if (_persistTimer !== null) {
      window.clearTimeout(_persistTimer);
      _persistTimer = null;
    }
    _pendingPersistStore = null;
    savePhonemeLibraryStore(nextStore);
  } else {
    _pendingPersistStore = nextStore;
    if (_persistTimer !== null) {
      window.clearTimeout(_persistTimer);
    }
    _persistTimer = window.setTimeout(flushSharedPhonemeStore, 180);
  }
  emitChange();
}

export function selectSharedPhonemeId(id: string): void {
  ensureInit();
  if (_selectedId === id) return;
  _selectedId = id;
  emitChange();
}

export function selectSharedPhonemeEntryAndPreview(id: string): PhonemeEntry | null {
  const store = ensureInit();
  const lib = getOrCreateLanguageLibrary(store, store.activeLanguage);
  const entry = lib.phonemes.find((p) => p.id === id) ?? lib.phonemes[0] ?? null;
  if (!entry) return null;
  _selectedId = entry.id;
  setPreviewPhonemeEdgeAnchors(entry.edgeAnchors ?? null, true);
  emitChange();
  return entry;
}

export function updateSharedPhonemeEntry(
  entryId: string,
  patch: Partial<PhonemeEntry>,
  immediate = false
): PhonemeEntry | null {
  const store = ensureInit();
  const lib = getOrCreateLanguageLibrary(store, store.activeLanguage);
  let updatedEntry: PhonemeEntry | null = null;
  const nextPhonemes = lib.phonemes.map((p) => {
    if (p.id !== entryId) return p;
    updatedEntry = { ...p, ...patch };
    return updatedEntry;
  });
  if (!updatedEntry) return null;
  const nextStore: PhonemeLibraryStore = {
    ...store,
    activeLanguage: lib.language,
    languages: {
      ...store.languages,
      [lib.language]: {
        ...lib,
        updatedAt: new Date().toISOString(),
        phonemes: nextPhonemes,
      },
    },
  };
  commitSharedPhonemeStore(nextStore, { immediate, selectedId: entryId });
  return updatedEntry;
}

export function updateSharedPhonemeEdgeAnchors(
  entryId: string,
  nextEdgeAnchors: VisemeEdgeAnchors | undefined,
  immediate = false
): PhonemeEntry | null {
  const cleanNext =
    nextEdgeAnchors && hasDirtyVisemeEdgeAnchors(nextEdgeAnchors)
      ? nextEdgeAnchors
      : undefined;
  setPreviewPhonemeEdgeAnchors(cleanNext ?? null, true);
  return updateSharedPhonemeEntry(entryId, { edgeAnchors: cleanNext }, immediate);
}

export function setSharedEdgeAnchorTarget(target: EdgeAnchorTarget): void {
  _selectedEdgeTarget = target;
  emitChange();
}

export function setSharedEdgeSymmetry(sym: boolean): void {
  _edgeSymmetry = sym;
  emitChange();
}

export function setSharedEdgeAddMode(add: boolean): void {
  _edgeAddMode = add;
  emitChange();
}

export function setSharedTestSentence(sentence: string): void {
  if (_testSentence === sentence) return;
  _testSentence = sentence;
  emitChange();
}

export function useSharedPhonemeLibrary() {
  const [, setVersion] = useState(0);

  useEffect(() => {
    const onChange = () => setVersion((v) => v + 1);
    _listeners.add(onChange);
    return () => {
      _listeners.delete(onChange);
    };
  }, []);

  const snap = getSharedPhonemeSnapshot();
  const activeLang = snap.store.activeLanguage;
  const activeLibrary = useMemo(
    () => getOrCreateLanguageLibrary(snap.store, activeLang),
    [snap.store, activeLang]
  );

  const selectedEntry = useMemo(
    () =>
      activeLibrary.phonemes.find((p) => p.id === snap.selectedId) ??
      activeLibrary.phonemes[0] ??
      null,
    [activeLibrary.phonemes, snap.selectedId]
  );

  return {
    store: snap.store,
    selectedId: snap.selectedId,
    activeLang,
    activeLibrary,
    selectedEntry,
    selectedEdgeTarget: snap.selectedEdgeTarget,
    edgeSymmetry: snap.edgeSymmetry,
    edgeAddMode: snap.edgeAddMode,
    testSentence: snap.testSentence,
    setSelectedId: selectSharedPhonemeId,
    commitStore: commitSharedPhonemeStore,
    flushStore: flushSharedPhonemeStore,
    setSelectedEdgeTarget: setSharedEdgeAnchorTarget,
    setEdgeSymmetry: setSharedEdgeSymmetry,
    setEdgeAddMode: setSharedEdgeAddMode,
    setTestSentence: setSharedTestSentence,
  };
}
