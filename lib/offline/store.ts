
export type OfflineKind =
  | 'inventory_sale'
  | 'credit_sale'
  | 'manual_transaction'
  | 'credit_payment';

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
  queueOrder?: number;
}

export interface OfflineScope {
  userId: string;
  businessId: string;
  canCreateSales: boolean;
  businessProfile?: Record<string, unknown>;
  savedAt: string;
}

const DB_NAME = 'monietar-offline-v1';
const DB_VERSION = 3;
const ENTRY_STORE = 'entries';
const SCOPE_STORE = 'scopes_v2';
const LEGACY_SCOPE_STORE = 'scopes';
const SNAPSHOT_STORE = 'snapshots';
const USER_SNAPSHOT_SCOPE = '__user__';
const QUEUE_EVENT = 'monietar:offline-queue-changed';

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(
        new Error('This browser does not support safe offline storage.')
      );
      return;
    }

    const request = indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (event) => {
      const db = request.result;
      const transaction = request.transaction;
      const oldVersion = (event as IDBVersionChangeEvent).oldVersion;

      if (!transaction) return;

      if (!db.objectStoreNames.contains(ENTRY_STORE)) {
        const entries = db.createObjectStore(ENTRY_STORE, {
          keyPath: 'id',
        });

        entries.createIndex('scope', ['userId', 'businessId'], {
          unique: false,
        });

        entries.createIndex('userId', 'userId', {
          unique: false,
        });

        entries.createIndex('recordedAt', 'recordedAt', {
          unique: false,
        });
      }

      // Assign persistent queue order to entries already on the device.
      // Existing records and their statuses are preserved.
      if (
        oldVersion < 3 &&
        db.objectStoreNames.contains(ENTRY_STORE)
      ) {
        const entries = transaction.objectStore(ENTRY_STORE);
        const existingEntriesRequest = entries.getAll();

        existingEntriesRequest.onsuccess = () => {
          const existingEntries =
            existingEntriesRequest.result as OfflineEntry[];

          existingEntries.sort((a, b) => {
            const timestampOrder =
              a.recordedAt.localeCompare(b.recordedAt);

            if (timestampOrder !== 0) return timestampOrder;

            return a.id.localeCompare(b.id);
          });

          existingEntries.forEach((entry, index) => {
            entries.put({
              ...entry,
              queueOrder: index + 1,
            });
          });
        };
      }

      if (!db.objectStoreNames.contains(SCOPE_STORE)) {
        const scopes = db.createObjectStore(SCOPE_STORE, {
          keyPath: ['userId', 'businessId'],
        });

        scopes.createIndex('userId', 'userId', {
          unique: false,
        });

        scopes.createIndex('savedAt', 'savedAt', {
          unique: false,
        });

        // Preserve existing scopes from the previous database version.
        if (db.objectStoreNames.contains(LEGACY_SCOPE_STORE)) {
          const legacyScopes = transaction.objectStore(
            LEGACY_SCOPE_STORE
          );

          const cursorRequest = legacyScopes.openCursor();

          cursorRequest.onsuccess = () => {
            const cursor = cursorRequest.result;

            if (!cursor) return;

            const oldScope = cursor.value as OfflineScope;

            if (oldScope.userId && oldScope.businessId) {
              scopes.put(oldScope);
            }

            cursor.continue();
          };
        }
      }

      if (!db.objectStoreNames.contains(SNAPSHOT_STORE)) {
        db.createObjectStore(SNAPSHOT_STORE, {
          keyPath: 'key',
        });
      }
    };

    request.onsuccess = () => {
      resolve(request.result);
    };

    request.onerror = () => {
      reject(
        request.error ??
          new Error('Offline storage could not be opened.')
      );
    };

    request.onblocked = () => {
      reject(
        new Error('Close other Monietar tabs, then try again.')
      );
    };
  });
}

function announceQueueChange() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(QUEUE_EVENT));
  }
}

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);

    request.onerror = () => {
      reject(
        request.error ??
          new Error('Offline data could not be read.')
      );
    };
  });
}

function transactionComplete(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();

    tx.onerror = () => {
      reject(
        tx.error ?? new Error('Offline storage operation failed.')
      );
    };

    tx.onabort = () => {
      reject(
        tx.error ?? new Error('Offline storage operation was cancelled.')
      );
    };
  });
}

function compareQueueOrder(
  a: OfflineEntry,
  b: OfflineEntry
): number {
  const aOrder = a.queueOrder ?? Number.MAX_SAFE_INTEGER;
  const bOrder = b.queueOrder ?? Number.MAX_SAFE_INTEGER;

  if (aOrder !== bOrder) {
    return aOrder - bOrder;
  }

  const timestampOrder = a.recordedAt.localeCompare(b.recordedAt);

  if (timestampOrder !== 0) {
    return timestampOrder;
  }

  return a.id.localeCompare(b.id);
}

export function onOfflineQueueChange(
  callback: () => void
): () => void {
  if (typeof window === 'undefined') return () => {};

  window.addEventListener(QUEUE_EVENT, callback);

  return () => {
    window.removeEventListener(QUEUE_EVENT, callback);
  };
}

export async function saveOfflineScope(
  scope: OfflineScope
): Promise<void> {
  if (!scope.userId || !scope.businessId) {
    throw new Error(
      'A user and business are required to save offline access.'
    );
  }

  const db = await openDatabase();

  try {
    const tx = db.transaction(SCOPE_STORE, 'readwrite');
    const done = transactionComplete(tx);

    tx.objectStore(SCOPE_STORE).put(scope);

    await done;
  } finally {
    db.close();
  }
}

export async function getOfflineScope(
  userId: string,
  businessId?: string
): Promise<OfflineScope | null> {
  const db = await openDatabase();

  try {
    const tx = db.transaction(SCOPE_STORE, 'readonly');
    const store = tx.objectStore(SCOPE_STORE);

    if (businessId) {
      const scope = await requestResult(
        store.get([userId, businessId])
      );

      return (scope as OfflineScope | undefined) ?? null;
    }

    const rows = (await requestResult(
      store.index('userId').getAll(
        IDBKeyRange.only(userId)
      )
    )) as OfflineScope[];

    rows.sort((a, b) =>
      b.savedAt.localeCompare(a.savedAt)
    );

    return rows[0] ?? null;
  } finally {
    db.close();
  }
}

export async function listOfflineScopes(
  userId: string
): Promise<OfflineScope[]> {
  const db = await openDatabase();

  try {
    const tx = db.transaction(SCOPE_STORE, 'readonly');

    const rows = (await requestResult(
      tx.objectStore(SCOPE_STORE)
        .index('userId')
        .getAll(IDBKeyRange.only(userId))
    )) as OfflineScope[];

    return rows.sort((a, b) =>
      b.savedAt.localeCompare(a.savedAt)
    );
  } finally {
    db.close();
  }
}

export async function saveOfflineSnapshot<T>(
  userId: string,
  businessId: string,
  name: string,
  value: T
): Promise<void> {
  const db = await openDatabase();

  try {
    const tx = db.transaction(SNAPSHOT_STORE, 'readwrite');
    const done = transactionComplete(tx);

    tx.objectStore(SNAPSHOT_STORE).put({
      key: `${userId}:${businessId}:${name}`,
      value,
      savedAt: new Date().toISOString(),
    });

    await done;
  } finally {
    db.close();
  }
}

export async function getOfflineSnapshot<T>(
  userId: string,
  businessId: string,
  name: string
): Promise<T | null> {
  const db = await openDatabase();

  try {
    const tx = db.transaction(SNAPSHOT_STORE, 'readonly');

    const row = await requestResult(
      tx.objectStore(SNAPSHOT_STORE).get(
        `${userId}:${businessId}:${name}`
      )
    );

    return (row as { value?: T } | undefined)?.value ?? null;
  } finally {
    db.close();
  }
}

export async function saveUserOfflineSnapshot<T>(
  userId: string,
  name: string,
  value: T
): Promise<void> {
  return saveOfflineSnapshot(userId, USER_SNAPSHOT_SCOPE, name, value);
}

export async function getUserOfflineSnapshot<T>(
  userId: string,
  name: string
): Promise<T | null> {
  return getOfflineSnapshot(userId, USER_SNAPSHOT_SCOPE, name);
}

export async function enqueueOfflineEntry(
  entry: OfflineEntry
): Promise<void> {
  if (!entry.id || !entry.userId || !entry.businessId) {
    throw new Error(
      'A valid entry, user and business are required for offline storage.'
    );
  }

  const db = await openDatabase();

  try {
    const tx = db.transaction(ENTRY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    const store = tx.objectStore(ENTRY_STORE);

    // Read and insert inside the same read/write transaction.
    const rowsRequest = store.index('scope').getAll(
      IDBKeyRange.only([entry.userId, entry.businessId])
    );

    rowsRequest.onsuccess = () => {
      const rows = rowsRequest.result as OfflineEntry[];

      const highestOrder = rows.reduce((highest, row) => {
        const order = row.queueOrder;

        return typeof order === 'number' &&
          Number.isFinite(order)
          ? Math.max(highest, order)
          : highest;
      }, 0);

      store.add({
        ...entry,
        queueOrder: highestOrder + 1,
      });
    };

    await done;

    announceQueueChange();
  } finally {
    db.close();
  }
}

export async function listOfflineEntries(
  userId: string,
  businessId: string
): Promise<OfflineEntry[]> {
  const db = await openDatabase();

  try {
    const tx = db.transaction(ENTRY_STORE, 'readonly');

    const rows = await requestResult(
      tx.objectStore(ENTRY_STORE)
        .index('scope')
        .getAll(
          IDBKeyRange.only([userId, businessId])
        )
    );

    return (rows as OfflineEntry[]).sort(compareQueueOrder);
  } finally {
    db.close();
  }
}

export async function getOfflineEntry(
  id: string
): Promise<OfflineEntry | null> {
  const db = await openDatabase();

  try {
    const tx = db.transaction(ENTRY_STORE, 'readonly');

    const entry = await requestResult(
      tx.objectStore(ENTRY_STORE).get(id)
    );

    return (entry as OfflineEntry | undefined) ?? null;
  } finally {
    db.close();
  }
}

export async function listUserOfflineEntries(
  userId: string
): Promise<OfflineEntry[]> {
  const db = await openDatabase();

  try {
    const tx = db.transaction(ENTRY_STORE, 'readonly');

    const rows = await requestResult(
      tx.objectStore(ENTRY_STORE)
        .index('userId')
        .getAll(IDBKeyRange.only(userId))
    );

    return (rows as OfflineEntry[]).sort((a, b) => {
      const timestampOrder =
        a.recordedAt.localeCompare(b.recordedAt);

      if (timestampOrder !== 0) {
        return timestampOrder;
      }

      return compareQueueOrder(a, b);
    });
  } finally {
    db.close();
  }
}

export async function claimNextOfflineEntry(
  userId: string,
  businessId: string
): Promise<OfflineEntry | null> {
  const db = await openDatabase();

  try {
    const tx = db.transaction(ENTRY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    const store = tx.objectStore(ENTRY_STORE);

    const rows = (await requestResult(
      store.index('scope').getAll(
        IDBKeyRange.only([userId, businessId])
      )
    )) as OfflineEntry[];

    rows.sort(compareQueueOrder);

    const next = rows.find(
      (entry) => entry.status !== 'synced'
    );

    if (!next || next.status === 'syncing') {
      await done;
      return null;
    }

    next.status = 'syncing';
    next.error = null;

    store.put(next);

    await done;

    announceQueueChange();

    return next;
  } finally {
    db.close();
  }
}

export async function updateOfflineEntry(
  id: string,
  update: Partial<OfflineEntry>
): Promise<void> {
  const db = await openDatabase();

  try {
    const tx = db.transaction(ENTRY_STORE, 'readwrite');
    const done = transactionComplete(tx);
    const store = tx.objectStore(ENTRY_STORE);

    const current = (await requestResult(
      store.get(id)
    )) as OfflineEntry | undefined;

    if (!current) {
      await done;
      return;
    }

    store.put({
      ...current,
      ...update,
      queueOrder: current.queueOrder,
    });

    await done;

    announceQueueChange();
  } finally {
    db.close();
  }
}

export async function recoverInterruptedEntries(
  userId: string,
  businessId: string
): Promise<void> {
  const rows = await listOfflineEntries(userId, businessId);

  await Promise.all(
    rows
      .filter((entry) => entry.status === 'syncing')
      .map((entry) =>
        updateOfflineEntry(entry.id, {
          status: 'waiting',
          error: null,
        })
      )
  );
}
