export type OfflineKind = 'inventory_sale' | 'credit_sale' | 'manual_transaction' | 'credit_payment';
export type OfflineStatus = 'waiting' | 'syncing' | 'failed' | 'synced';

export interface OfflineEntry {
  id: string;
  userId: string;
  businessId: string;
  kind: OfflineKind;
  recordedAt: string;
  businessDate: string;
  status: OfflineStatus;
  payload: Record<string, unknown>;
  syncedAt: string | null;
  error: string | null;
  result?: Record<string, unknown> | null;
}

export interface OfflineScope {
  userId: string;
  businessId: string;
  canCreateSales: boolean;
  businessProfile?: Record<string, unknown>;
  savedAt: string;
}

const DB_NAME = 'monietar-offline-v1';
const DB_VERSION = 1;
const ENTRY_STORE = 'entries';
const SCOPE_STORE = 'scopes';
const SNAPSHOT_STORE = 'snapshots';
const QUEUE_EVENT = 'monietar:offline-queue-changed';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser does not support safe offline storage.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(ENTRY_STORE)) {
        const entries = db.createObjectStore(ENTRY_STORE, { keyPath: 'id' });
        entries.createIndex('scope', ['userId', 'businessId'], { unique: false });
        entries.createIndex('userId', 'userId', { unique: false });
        entries.createIndex('recordedAt', 'recordedAt', { unique: false });
      }
      if (!db.objectStoreNames.contains(SCOPE_STORE)) {
        db.createObjectStore(SCOPE_STORE, { keyPath: 'userId' });
      }
      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE, { keyPath: 'key' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Offline storage could not be opened.'));
    request.onblocked = () => reject(new Error('Close other Monietar tabs, then try again.'));
  });
}

function announceQueueChange() {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(QUEUE_EVENT));
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Offline data could not be read.'));
  });
}

export function onOfflineQueueChange(callback: () => void): () => void {
  if (typeof window === 'undefined') return () => {};
  window.addEventListener(QUEUE_EVENT, callback);
  return () => window.removeEventListener(QUEUE_EVENT, callback);
}

export async function saveOfflineScope(scope: OfflineScope): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(SCOPE_STORE, 'readwrite');
    tx.objectStore(SCOPE_STORE).put(scope);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function getOfflineScope(userId: string): Promise<OfflineScope | null> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(SCOPE_STORE, 'readonly');
    return await requestResult(tx.objectStore(SCOPE_STORE).get(userId)) ?? null;
  } finally { db.close(); }
}

export async function saveOfflineSnapshot<T>(userId: string, businessId: string, name: string, value: T): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
    tx.objectStore(SNAPSHOT_STORE).put({ key: `${userId}:${businessId}:${name}`, value, savedAt: new Date().toISOString() });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally { db.close(); }
}

export async function getOfflineSnapshot<T>(userId: string, businessId: string, name: string): Promise<T | null> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(SNAPSHOT_STORE, 'readonly');
    const row = await requestResult(tx.objectStore(SNAPSHOT_STORE).get(`${userId}:${businessId}:${name}`));
    return (row as { value?: T } | undefined)?.value ?? null;
  } finally { db.close(); }
}

export async function enqueueOfflineEntry(entry: OfflineEntry): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(ENTRY_STORE, 'readwrite');
    tx.objectStore(ENTRY_STORE).add(entry);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    announceQueueChange();
  } finally { db.close(); }
}

export async function listOfflineEntries(userId: string, businessId: string): Promise<OfflineEntry[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(ENTRY_STORE, 'readonly');
    const rows = await requestResult(tx.objectStore(ENTRY_STORE).index('scope').getAll(IDBKeyRange.only([userId, businessId])));
    return (rows as OfflineEntry[]).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  } finally { db.close(); }
}

export async function getOfflineEntry(id: string): Promise<OfflineEntry | null> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(ENTRY_STORE, 'readonly');
    return await requestResult(tx.objectStore(ENTRY_STORE).get(id)) as OfflineEntry | undefined ?? null;
  } finally { db.close(); }
}

export async function listUserOfflineEntries(userId: string): Promise<OfflineEntry[]> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(ENTRY_STORE, 'readonly');
    const rows = await requestResult(tx.objectStore(ENTRY_STORE).index('userId').getAll(IDBKeyRange.only(userId)));
    return (rows as OfflineEntry[]).sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  } finally { db.close(); }
}

export async function claimNextOfflineEntry(userId: string, businessId: string): Promise<OfflineEntry | null> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(ENTRY_STORE, 'readwrite');
    const store = tx.objectStore(ENTRY_STORE);
    const rows = await requestResult(store.index('scope').getAll(IDBKeyRange.only([userId, businessId]))) as OfflineEntry[];
    rows.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
    const next = rows.find((entry) => entry.status !== 'synced');
    if (!next || next.status === 'syncing') {
      await new Promise<void>((resolve, reject) => {
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      });
      return null;
    }
    next.status = 'syncing';
    next.error = null;
    store.put(next);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    announceQueueChange();
    return next;
  } finally { db.close(); }
}

export async function updateOfflineEntry(id: string, update: Partial<OfflineEntry>): Promise<void> {
  const db = await openDatabase();
  try {
    const tx = db.transaction(ENTRY_STORE, 'readwrite');
    const store = tx.objectStore(ENTRY_STORE);
    const current = await requestResult(store.get(id)) as OfflineEntry | undefined;
    if (!current) return;
    store.put({ ...current, ...update });
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    announceQueueChange();
  } finally { db.close(); }
}

export async function recoverInterruptedEntries(userId: string, businessId: string): Promise<void> {
  const rows = await listOfflineEntries(userId, businessId);
  await Promise.all(rows.filter((entry) => entry.status === 'syncing').map((entry) =>
    updateOfflineEntry(entry.id, { status: 'waiting', error: null })
  ));
}
