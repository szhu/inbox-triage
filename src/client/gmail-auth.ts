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
export const accessStorageKey = "inbox-triage:gmail";
export const disconnectedAccessMarker = "null";
const expiredAccessMarker = "expired";
let access: Access | null | undefined;
let storedAccess: string | null = null;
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

function saveAccess(
  value: Access | null,
  reason: "manual" | "expired" = "manual",
) {
  access = value;
  const record = value
    ? JSON.stringify(value)
    : reason === "expired"
      ? expiredAccessMarker
      : disconnectedAccessMarker;
  try {
    localStorage.setItem(accessStorageKey, record);
    storedAccess = record;
  } catch {
    try {
      sessionStorage.setItem(accessStorageKey, record);
    } catch {
      // Keep access in memory when browser storage is unavailable.
    }
    return;
  }
  clearTabToken();
}

function clearTabToken() {
  try {
    sessionStorage.removeItem(accessStorageKey);
  } catch {
    // Browser settings can block tab storage.
  }
}

function parseAccess(record: string | null): Access | null {
  if (!record || record === expiredAccessMarker) return null;
  try {
    const value = JSON.parse(record);
    if (
      typeof value?.token === "string" &&
      value.token &&
      typeof value.clientId === "string" &&
      Number.isFinite(value.expiresAt)
    )
      return value;
  } catch {
    // An unreadable record cannot be used to connect to Gmail.
  }
  return null;
}

function loadAccess(): Access | null {
  try {
    storedAccess = localStorage.getItem(accessStorageKey);
  } catch {
    // Try tab storage when persistent storage is blocked.
  }
  // A saved sign-out or expiry takes precedence over an older tab's token.
  if (storedAccess !== null) {
    clearTabToken();
    return parseAccess(storedAccess);
  }
  try {
    const previous = parseAccess(sessionStorage.getItem(accessStorageKey));
    if (previous && previous.expiresAt > Date.now()) {
      saveAccess(previous);
      return previous;
    }
  } catch {
    // Tab storage is optional.
  }
  return null;
}

export function currentAccess() {
  if (access === undefined) access = loadAccess();
  try {
    // Requests from an open inbox must stay bound to its original mailbox.
    if (access && localStorage.getItem(accessStorageKey) !== storedAccess)
      access = null;
  } catch {
    // The in-memory token remains available when storage is blocked.
  }
  if (access?.token && access.expiresAt > Date.now()) return access;
  if (access) saveAccess(null, "expired");
  return null;
}

export function disconnect(reason: "manual" | "expired" = "manual") {
  if (reason === "manual" || currentAccess()) saveAccess(null, reason);
  window.dispatchEvent(new Event("inbox-triage:disconnected"));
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
          saveAccess(nextAccess);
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
