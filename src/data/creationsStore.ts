import { CharacterDraft, SavedCreation } from '../types';

const DB_NAME = 'sugar_glow_creations_v1';
const DB_VERSION = 1;
const DRAFTS_STORE = 'drafts';
const CREATIONS_STORE = 'creations';
const MAX_SAVED_CREATIONS = 60;

// Safe in-memory fallback when IndexedDB is unavailable (e.g. strict private browsing)
const memDrafts = new Map<string, CharacterDraft>();
const memCreations = new Map<string, SavedCreation>();

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(DRAFTS_STORE)) {
            db.createObjectStore(DRAFTS_STORE, { keyPath: 'characterId' });
          }
          if (!db.objectStoreNames.contains(CREATIONS_STORE)) {
            db.createObjectStore(CREATIONS_STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

function txDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
    tx.onabort = () => resolve();
  });
}

function reqResult<T>(req: IDBRequest<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => resolve(undefined);
  });
}

export async function saveDraft(draft: CharacterDraft): Promise<void> {
  memDrafts.set(draft.characterId, draft);
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(DRAFTS_STORE, 'readwrite');
    tx.objectStore(DRAFTS_STORE).put(draft);
    await txDone(tx);
  } catch {
    // fallback already populated
  }
}

export async function getDraft(characterId: string): Promise<CharacterDraft | null> {
  const db = await openDb();
  if (!db) return memDrafts.get(characterId) ?? null;
  try {
    const tx = db.transaction(DRAFTS_STORE, 'readonly');
    const res = await reqResult<CharacterDraft>(
      tx.objectStore(DRAFTS_STORE).get(characterId)
    );
    return res ?? memDrafts.get(characterId) ?? null;
  } catch {
    return memDrafts.get(characterId) ?? null;
  }
}

export async function getAllDrafts(): Promise<CharacterDraft[]> {
  const db = await openDb();
  if (!db) {
    return Array.from(memDrafts.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }
  try {
    const tx = db.transaction(DRAFTS_STORE, 'readonly');
    const res = await reqResult<CharacterDraft[]>(tx.objectStore(DRAFTS_STORE).getAll());
    const list = res ?? Array.from(memDrafts.values());
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return Array.from(memDrafts.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }
}

export async function deleteDraft(characterId: string): Promise<void> {
  memDrafts.delete(characterId);
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(DRAFTS_STORE, 'readwrite');
    tx.objectStore(DRAFTS_STORE).delete(characterId);
    await txDone(tx);
  } catch {
    // ignore
  }
}

export async function saveCreation(creation: SavedCreation): Promise<void> {
  memCreations.set(creation.id, creation);
  const db = await openDb();
  if (!db) {
    const sorted = Array.from(memCreations.values()).sort(
      (a, b) => b.updatedAt - a.updatedAt
    );
    for (const stale of sorted.slice(MAX_SAVED_CREATIONS)) {
      memCreations.delete(stale.id);
    }
    return;
  }
  try {
    const tx = db.transaction(CREATIONS_STORE, 'readwrite');
    const store = tx.objectStore(CREATIONS_STORE);
    store.put(creation);
    const all = (await reqResult<SavedCreation[]>(store.getAll())) ?? [];
    if (all.length > MAX_SAVED_CREATIONS) {
      const sorted = all.sort((a, b) => b.updatedAt - a.updatedAt);
      for (const stale of sorted.slice(MAX_SAVED_CREATIONS)) {
        store.delete(stale.id);
        memCreations.delete(stale.id);
      }
    }
    await txDone(tx);
  } catch {
    // fallback already populated
  }
}

export async function getAllCreations(): Promise<SavedCreation[]> {
  const db = await openDb();
  if (!db) {
    return Array.from(memCreations.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }
  try {
    const tx = db.transaction(CREATIONS_STORE, 'readonly');
    const res = await reqResult<SavedCreation[]>(
      tx.objectStore(CREATIONS_STORE).getAll()
    );
    const list = res ?? Array.from(memCreations.values());
    return list.sort((a, b) => b.updatedAt - a.updatedAt);
  } catch {
    return Array.from(memCreations.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  }
}

export async function deleteCreation(id: string): Promise<void> {
  memCreations.delete(id);
  const db = await openDb();
  if (!db) return;
  try {
    const tx = db.transaction(CREATIONS_STORE, 'readwrite');
    tx.objectStore(CREATIONS_STORE).delete(id);
    await txDone(tx);
  } catch {
    // ignore
  }
}
