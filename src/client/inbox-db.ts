export const threadsStore = "threads";
export const authStore = "auth";

export function createInboxStore(databaseName: string, storeAuth = false) {
  let connection: Promise<IDBDatabase> | undefined;

  function open() {
    if (connection) return connection;
    const opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName, storeAuth ? 2 : 1);
      let blocked = false;
      const forgetConnection = () => {
        if (connection === opening) connection = undefined;
      };

      request.onupgradeneeded = (event) => {
        if (event.oldVersion < 1) {
          const threads = request.result.createObjectStore(threadsStore, {
            keyPath: ["accountEmail", "threadId"],
          });
          threads.createIndex("byAccountAndConfirmation", [
            "accountEmail",
            "lastConfirmedAt",
          ]);
        }
        if (storeAuth && event.oldVersion < 2)
          request.result.createObjectStore(authStore, {
            keyPath: "accountEmail",
          });
      };
      request.onerror = () => reject(request.error);
      request.onblocked = () => {
        blocked = true;
        reject(
          new DOMException("Inbox storage upgrade is blocked.", "AbortError"),
        );
      };
      request.onsuccess = () => {
        const database = request.result;
        if (blocked) {
          database.close();
          forgetConnection();
          return;
        }
        database.onversionchange = () => {
          database.close();
          forgetConnection();
        };
        database.onclose = forgetConnection;
        resolve(database);
      };
    });
    connection = opening;
    void opening.catch(() => {
      if (connection === opening) connection = undefined;
    });
    return opening;
  }

  return async function withInboxStore<T>(
    storeName: string,
    mode: IDBTransactionMode,
    use: (store: IDBObjectStore) => T | Promise<T>,
    signal?: AbortSignal,
  ): Promise<T> {
    signal?.throwIfAborted();
    const database = await open();
    signal?.throwIfAborted();
    const transaction = database.transaction(storeName, mode);
    let requestError: DOMException | null = null;
    const completion = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onerror = (event) => {
        requestError ??= (event.target as IDBRequest).error;
      };
      transaction.onabort = () =>
        reject(
          signal?.reason ??
            transaction.error ??
            requestError ??
            new DOMException(
              "Inbox storage transaction was aborted.",
              "AbortError",
            ),
        );
    });
    void completion.catch(() => {});

    function abort() {
      try {
        transaction.abort();
      } catch {
        // A transaction can finish before its caller cancels it.
      }
    }

    signal?.addEventListener("abort", abort, { once: true });
    try {
      const value = await use(transaction.objectStore(storeName));
      await completion;
      signal?.throwIfAborted();
      return value;
    } catch (error) {
      abort();
      await completion.catch(() => {});
      throw error;
    } finally {
      signal?.removeEventListener("abort", abort);
    }
  };
}

export const withInboxStore = createInboxStore("inbox-triage", true);
