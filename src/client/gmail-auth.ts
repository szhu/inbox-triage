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
const sessionKey = "inbox-triage:gmail";
let access: Access | null = null;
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

function saveAccess(value: Access | null) {
  access = value;
  try {
    if (value) sessionStorage.setItem(sessionKey, JSON.stringify(value));
    else sessionStorage.removeItem(sessionKey);
  } catch {
    // Tab storage can be disabled. Keep access in memory in that case.
  }
}

export function currentAccess() {
  if (!access) {
    try {
      access = JSON.parse(sessionStorage.getItem(sessionKey) ?? "null");
    } catch {
      saveAccess(null);
    }
  }

  if (access?.token && access.expiresAt > Date.now()) return access;
  saveAccess(null);
  return null;
}

export function disconnect() {
  saveAccess(null);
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
