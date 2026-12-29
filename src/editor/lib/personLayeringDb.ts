// IndexedDB auto-draft persistence for 512x512 person layering label maps.
// Saves only the compact 262KB label buffer + joints (not heavy PNG strings).
import type { Point2D } from '../../core/types';

const DB_NAME = 'voxframe_person_layering';
const DB_VERSION = 1;
const STORE_NAME = 'drafts';

export interface LayeringDraftRecord {
  key: string;
  width: number;
  height: number;
  labels: Uint8Array;
  joints: Record<string, Point2D>;
  updatedAt: number;
}

/** Derive a stable, compact draft key from portrait src (length + prefix/suffix hash). */
export function portraitDraftKey(src: string): string {
  let h = 2166136261;
  const step = Math.max(1, Math.floor(src.length / 512));
  for (let i = 0; i < src.length; i += step) {
    h ^= src.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `draft_${src.length}_${(h >>> 0).toString(36)}`;
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'key' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export async function saveLayeringDraft(draft: LayeringDraftRecord): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put({
        ...draft,
        labels: draft.labels.slice(),
      });
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
      tx.onabort = () => { db.close(); resolve(); };
    } catch {
      db.close();
      resolve();
    }
  });
}

export async function loadLayeringDraft(key: string): Promise<LayeringDraftRecord | null> {
  const db = await openDb();
  if (!db) return null;
  return new Promise<LayeringDraftRecord | null>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(key);
      req.onsuccess = () => {
        const res = req.result as LayeringDraftRecord | undefined;
        db.close();
        if (!res || !(res.labels instanceof Uint8Array)) {
          resolve(null);
          return;
        }
        resolve(res);
      };
      req.onerror = () => { db.close(); resolve(null); };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

export async function deleteLayeringDraft(key: string): Promise<void> {
  const db = await openDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(key);
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = () => { db.close(); resolve(); };
    } catch {
      db.close();
      resolve();
    }
  });
}
