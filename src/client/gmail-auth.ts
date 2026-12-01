import { authStore, withInboxStore } from "./inbox-db";

const gmailScope = "https://www.googleapis.com/auth/gmail.modify";

type TokenResponse = { access_token?: string; expires_in?: number | string };
type OAuth = {
  initTokenClient(options: {
    client_id: string;
    scope: string;
    include_granted_scopes: boolean;
    callback: (response: TokenResponse) => void;
    error_callback: (error: { type: string }) => void;
  }): { requestAccessToken(options: { prompt: string }): void };
  hasGrantedAllScopes(response: TokenResponse, scope: string): boolean;
};

type Access = { token: string; expiresAt: number; clientId: string };
type SavedAccess = Access & { accountEmail: string };
type StorageType = "localStorage" | "sessionStorage";
type LegacyRecord = { storage: StorageType; value: string };
type ConnectionState = "pending" | "ready" | "manual" | "expired";

const legacyAccessKey = "inbox-triage:gmail";
export const accessStorageKey = "inbox-triage:gmail-connection";
export const accessEndEvent = "inbox-triage:disconnected";
let access: Access | null = null;
let marker: string | null | undefined;
let legacy: LegacyRecord | undefined;
let savedAccount: string | undefined;
let saving: { access: Access; accountEmail: string } | undefined;
let googleScript: Promise<void> | undefined;

function googleOAuth() {
  return (window as Window & { google?: { accounts?: { oauth2?: OAuth } } })
    .google?.accounts?.oauth2;
}

export function loadGoogleSignIn() {
  if (googleOAuth()) return Promise.resolve();
  googleScript ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://accounts.google.com/gsi/client";
    script.onload = () => resolve();
    script.onerror = () =>
      reject(
        new Error(
          "Google sign-in could not load. Reload the page and try again.",
        ),
      );
    document.head.appendChild(script);
  });
  return googleScript;
}

function readStorage(storage: StorageType, key: string) {
  try {
    return window[storage].getItem(key);
  } catch {
    return undefined;
  }
}

function readMarker() {
  return readStorage("localStorage", accessStorageKey);
}

function publish(state: ConnectionState) {
  try {
    const next = `${state}:${crypto.randomUUID()}`;
    localStorage.setItem(accessStorageKey, next);
    marker = next;
  } catch {
    // Browser storage can be disabled independently of IndexedDB.
    marker = readMarker();
  }
}

function legacyRecords() {
  return (["localStorage", "sessionStorage"] as const).flatMap((storage) => {
    const value = readStorage(storage, legacyAccessKey);
    return value == null ? [] : [{ storage, value }];
  });
}

function clearLegacy(records: LegacyRecord[]) {
  for (const { storage, value } of records) {
    try {
      if (window[storage].getItem(legacyAccessKey) === value)
        window[storage].removeItem(legacyAccessKey);
    } catch {
      // Browser storage can be disabled independently of IndexedDB.
    }
  }
}

function isAccess(value: Partial<Access> | null): value is Access {
  return (
    typeof value?.token === "string" &&
    value.token !== "" &&
    typeof value.clientId === "string" &&
    Number.isFinite(value.expiresAt) &&
    value.expiresAt! > Date.now()
  );
}

function parseAccess(record: string): Access | null {
  try {
    const value = JSON.parse(record);
    return isAccess(value) ? value : null;
  } catch {
    return null;
  }
}

function withAccess<T>(
  mode: IDBTransactionMode,
  read: (saved: SavedAccess | undefined, store: IDBObjectStore) => T,
) {
  return withInboxStore(authStore, mode, (store) => {
    return new Promise<T>((resolve, reject) => {
      const request = store.getAll(undefined, 1);
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        try {
          resolve(read(request.result[0], store));
        } catch (error) {
          reject(error);
        }
      };
    });
  });
}

export async function restoreAccess() {
  const initial = readMarker();
  marker = initial;
  if (initial && !initial.startsWith("ready:")) return null;
  const saved = await withAccess("readonly", (value) => value).catch(
    () => undefined,
  );
  if (readMarker() !== initial || access) return currentAccess();
  if (saved && isAccess(saved) && typeof saved.accountEmail === "string") {
    savedAccount = saved.accountEmail;
    access = saved;
    clearLegacy(
      legacyRecords().filter(({ value }) => {
        const previous = parseAccess(value);
        return (
          previous?.token === saved.token &&
          previous.clientId === saved.clientId &&
          previous.expiresAt === saved.expiresAt
        );
      }),
    );
  } else if (initial == null) {
    // A local sign-out record takes precedence over an older tab token.
    const [record] = legacyRecords();
    if (record) {
      access = parseAccess(record.value);
      if (access) legacy = record;
    }
  }
  return access;
}

function boundAccess() {
  if (
    readMarker() !== marker ||
    (legacy && readStorage(legacy.storage, legacyAccessKey) !== legacy.value)
  ) {
    access = null;
    legacy = undefined;
    savedAccount = undefined;
  }
  return access;
}

export function currentAccess() {
  const active = boundAccess();
  if (active && active.expiresAt <= Date.now()) {
    disconnect("expired", active);
    return null;
  }
  return active;
}

export function rememberAccount(accountEmail: string) {
  const active = currentAccess();
  if (
    !active ||
    !accountEmail ||
    accountEmail === savedAccount ||
    (saving?.access === active && saving.accountEmail === accountEmail)
  )
    return;
  const pending = { access: active, accountEmail };
  saving = pending;
  const records = legacyRecords();
  const migrating = legacy !== undefined;
  void withAccess("readwrite", (saved, store) => {
    if (currentAccess() !== active || saving !== pending) return false;
    if (migrating && saved && isAccess(saved) && saved.token !== active.token)
      return false;
    store.clear();
    const { token, expiresAt, clientId } = active;
    store.put({ accountEmail, token, expiresAt, clientId });
    return true;
  })
    .then((written) => {
      if (!written || currentAccess() !== active || saving !== pending) return;
      savedAccount = accountEmail;
      legacy = undefined;
      if (!marker?.startsWith("ready:")) publish("ready");
      // Keep the import source until the new transaction has committed.
      clearLegacy(records);
    })
    .catch(() => {
      // Continue with the in-memory connection when persistence fails.
    })
    .finally(() => {
      if (saving === pending) saving = undefined;
    });
}

export function accessChanged(event: StorageEvent) {
  if (event.key === accessStorageKey || event.key === null) return true;
  return Boolean(legacy && event.key === legacyAccessKey);
}

export function disconnect(
  reason: "manual" | "expired" = "manual",
  expected?: Access,
) {
  const active = boundAccess();
  if (expected && active !== expected) return false;
  if (active) {
    const records = legacyRecords();
    publish(reason);
    const invalidation = marker;
    access = null;
    legacy = undefined;
    savedAccount = undefined;
    clearLegacy(records);
    void withAccess("readwrite", (saved, store) => {
      if (readMarker() !== invalidation) return;
      if (
        (reason === "manual" && invalidation?.startsWith("manual:")) ||
        saved?.token === active.token
      )
        store.clear();
    }).catch(() => {});
  }
  window.dispatchEvent(new CustomEvent(accessEndEvent, { detail: reason }));
  return active !== null;
}

export function connect(clientId: string) {
  return new Promise<Access>((resolve, reject) => {
    if (!/^[\w-]+\.apps\.googleusercontent\.com$/.test(clientId)) {
      reject(new Error("Enter a Web application OAuth client ID."));
      return;
    }
    const oauth = googleOAuth();
    if (!oauth) {
      reject(
        new Error(
          "Google sign-in could not load. Reload the page and try again.",
        ),
      );
      return;
    }
    oauth
      .initTokenClient({
        client_id: clientId,
        scope: gmailScope,
        include_granted_scopes: false,
        callback(response) {
          const lifetime = Number(response.expires_in);
          if (
            !response.access_token ||
            !Number.isFinite(lifetime) ||
            lifetime <= 0 ||
            !oauth.hasGrantedAllScopes(response, gmailScope)
          ) {
            reject(
              new Error(
                "Google did not grant Gmail access. Allow Gmail access and try again.",
              ),
            );
            return;
          }
          const nextAccess = {
            token: response.access_token,
            expiresAt: Date.now() + lifetime * 1000,
            clientId,
          };
          publish("pending");
          access = nextAccess;
          legacy = undefined;
          savedAccount = undefined;
          resolve(nextAccess);
        },
        error_callback(error) {
          reject(
            new Error(
              error.type === "popup_closed"
                ? "Google sign-in was closed. Try again when you’re ready."
                : "Open this site in its own browser tab and allow Google’s pop-up.",
            ),
          );
        },
      })
      .requestAccessToken({ prompt: "" });
  });
}
