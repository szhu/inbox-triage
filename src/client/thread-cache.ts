import type { ThreadRecord } from "../shared/mail";
import { createInboxStore, threadsStore, withInboxStore } from "./inbox-db";

const retentionMs = 30 * 24 * 60 * 60 * 1000;

export interface CachedThread extends ThreadRecord {
  accountEmail: string;
  lastConfirmedAt: number;
}

function accountKeys(accountEmail: string) {
  // Array keys sort after strings and numbers in the second position.
  return IDBKeyRange.bound([accountEmail], [accountEmail, []]);
}

function scan<C extends IDBCursor>(
  request: IDBRequest<C | null>,
  visit: (cursor: C) => void,
  finish?: () => void,
) {
  return new Promise<void>((resolve, reject) => {
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      try {
        const cursor = request.result;
        if (cursor) {
          visit(cursor);
          cursor.continue();
        } else {
          finish?.();
          resolve();
        }
      } catch (error) {
        reject(error);
      }
    };
  });
}

function readRow(store: IDBObjectStore, key: IDBValidKey) {
  return new Promise<CachedThread | undefined>((resolve, reject) => {
    const request = store.get(key);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

function createThreadCache(withStore: typeof withInboxStore) {
  async function loadCachedThreads(
    accountEmail: string,
    signal?: AbortSignal,
    checkSession?: () => void,
  ) {
    const keys = accountKeys(accountEmail);
    const cutoff = Date.now() - retentionMs;
    await withStore(
      threadsStore,
      "readwrite",
      (store) => {
        checkSession?.();
        store.delete(IDBKeyRange.upperBound(keys.lower, true));
        store.delete(IDBKeyRange.lowerBound(keys.upper, true));
        return scan(
          store
            .index("byAccountAndConfirmation")
            .openKeyCursor(
              IDBKeyRange.bound([accountEmail], [accountEmail, cutoff]),
            ),
          (cursor) => store.delete(cursor.primaryKey),
        );
      },
      signal,
    );
    return withStore(
      threadsStore,
      "readonly",
      async (store) => {
        const cached: CachedThread[] = [];
        await scan(store.openCursor(keys), (cursor) =>
          cached.push(cursor.value),
        );
        return cached;
      },
      signal,
    );
  }

  function readCachedThreads(
    accountEmail: string,
    threadIds: string[],
    signal?: AbortSignal,
  ) {
    return withStore(
      threadsStore,
      "readonly",
      async (store) => {
        const cutoff = Date.now() - retentionMs;
        const cached = await Promise.all(
          threadIds.map((id) => readRow(store, [accountEmail, id])),
        );
        const threads = new Map<string, CachedThread>();
        for (const thread of cached) {
          if (thread && thread.lastConfirmedAt > cutoff)
            threads.set(thread.threadId, thread);
        }
        return threads;
      },
      signal,
    );
  }

  async function saveCachedThreads(
    accountEmail: string,
    threads: ThreadRecord[],
    signal?: AbortSignal,
    checkSession?: () => void,
  ) {
    if (threads.length === 0) return;
    const lastConfirmedAt = Date.now();

    const write = () =>
      withStore(
        threadsStore,
        "readwrite",
        (store) => {
          checkSession?.();
          for (const thread of threads) {
            store.put({ ...thread, accountEmail, lastConfirmedAt });
          }
        },
        signal,
      );

    try {
      await write();
    } catch (error) {
      if (
        !(error instanceof DOMException) ||
        error.name !== "QuotaExceededError"
      )
        throw error;
      await withStore(
        threadsStore,
        "readwrite",
        (store) => {
          checkSession?.();
          const keys: IDBValidKey[] = [];
          return scan(
            store
              .index("byAccountAndConfirmation")
              .openKeyCursor(accountKeys(accountEmail)),
            (cursor) => keys.push(cursor.primaryKey),
            () => {
              const count = Math.ceil(keys.length / 2);
              for (const key of keys.slice(0, count)) store.delete(key);
            },
          );
        },
        signal,
      );
      await write();
    }
  }

  function clearCachedThreads(accountEmail?: string) {
    return withStore(threadsStore, "readwrite", (store) => {
      if (accountEmail === undefined) store.clear();
      else store.delete(accountKeys(accountEmail));
    });
  }

  return {
    loadCachedThreads,
    readCachedThreads,
    saveCachedThreads,
    clearCachedThreads,
  };
}

export type ThreadCache = ReturnType<typeof createThreadCache>;
export const threadCache = createThreadCache(withInboxStore);
export const demoThreadCache = createThreadCache(
  createInboxStore("inbox-triage-demo"),
);
