import { useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Inbox } from "./client";
import {
  accessChanged,
  accessEndEvent,
  connect,
  currentAccess,
  disconnect,
  loadGoogleSignIn,
  rememberAccount,
  restoreAccess,
} from "./gmail-auth";
import { gmail } from "./gmail-web";
import { threadCache } from "./thread-cache";

declare const GOOGLE_OAUTH_CLIENT_ID: string;
const configuredId = GOOGLE_OAUTH_CLIENT_ID;

function reload() {
  window.location.reload();
}

function Site() {
  const [clientId, setClientId] = useState(configuredId);
  const [access, setAccess] =
    useState<Awaited<ReturnType<typeof restoreAccess>>>(null);
  const mailSession = useMemo(() => new AbortController(), [access]);
  const checkMailSession = useCallback(() => {
    if (!access || currentAccess() !== access)
      throw new DOMException("The Gmail connection changed.", "AbortError");
  }, [access]);
  const [inboxVersion, setInboxVersion] = useState(0);
  const [restoring, setRestoring] = useState(true);
  const [ready, setReady] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let mounted = true;
    void restoreAccess().then((saved) => {
      if (!mounted) return;
      if (saved && (!configuredId || saved.clientId === configuredId)) {
        setAccess(saved);
        setClientId(saved.clientId);
      }
      setRestoring(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (access || restoring) return;
    void loadGoogleSignIn().then(
      () => setReady(true),
      (reason: Error) => setError(reason.message),
    );
  }, [access, restoring]);

  useEffect(() => {
    function endSession(reset: boolean) {
      mailSession.abort();
      setAccess(null);
      if (reset) setInboxVersion((version) => version + 1);
    }
    function onDisconnect(event: Event) {
      endSession((event as CustomEvent<string>).detail === "manual");
    }
    function onStorage(event: StorageEvent) {
      if (accessChanged(event) && !currentAccess())
        endSession(!event.newValue?.startsWith("expired:"));
    }
    window.addEventListener(accessEndEvent, onDisconnect);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(accessEndEvent, onDisconnect);
      window.removeEventListener("storage", onStorage);
    };
  }, [mailSession]);

  useEffect(() => {
    if (!access) return;
    function checkExpiry() {
      if (!currentAccess()) setAccess(null);
    }
    const timer = window.setTimeout(checkExpiry, access.expiresAt - Date.now());
    document.addEventListener("visibilitychange", checkExpiry);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", checkExpiry);
    };
  }, [access]);

  const senderFooter = access ? (
    <button
      className="toggle-btn"
      onClick={() => {
        mailSession.abort();
        if (disconnect("manual", access)) {
          void threadCache.clearCachedThreads().catch(() => {});
        } else {
          setAccess(null);
          setInboxVersion((version) => version + 1);
        }
      }}
    >
      Disconnect
    </button>
  ) : (
    <form
      className="gmail-connection"
      onSubmit={async (event) => {
        event.preventDefault();
        if (restoring || !ready || connecting) return;
        setConnecting(true);
        setError("");
        try {
          const nextAccess = await connect(clientId.trim());
          setAccess(nextAccess);
        } catch (reason) {
          setError(reason instanceof Error ? reason.message : String(reason));
        } finally {
          setConnecting(false);
        }
      }}
    >
      {configuredId ? null : (
        <>
          <label>
            Google OAuth client ID
            <br />
            <input
              required
              value={clientId}
              autoCapitalize="off"
              spellCheck={false}
              onChange={(event) => setClientId(event.target.value)}
            />
          </label>
          <details>
            <summary>Set up a Google client ID</summary>
            <ol>
              <li>
                <a
                  href="https://console.cloud.google.com/apis/library/gmail.googleapis.com"
                  target="_blank"
                  rel="noreferrer"
                >
                  Enable the Gmail API
                </a>{" "}
                in your Google Cloud project.
              </li>
              <li>
                <a
                  href="https://console.cloud.google.com/auth/overview"
                  target="_blank"
                  rel="noreferrer"
                >
                  Set up Google Auth
                </a>{" "}
                and add your account as a test user if the app is in testing.
              </li>
              <li>
                <a
                  href="https://console.cloud.google.com/auth/clients"
                  target="_blank"
                  rel="noreferrer"
                >
                  Create a Web application client
                </a>
                , add <code>{window.location.origin}</code> under Authorized
                JavaScript origins, and paste the client ID here.
              </li>
            </ol>
          </details>
        </>
      )}
      <button
        className="toggle-btn"
        disabled={restoring || !ready || connecting}
      >
        {connecting ? "Waiting for Google…" : "Connect Gmail"}
      </button>
      {error ? <p role="alert">{error}</p> : null}
    </form>
  );

  return (
    <Inbox
      key={inboxVersion}
      mail={gmail}
      mailSession={mailSession.signal}
      checkMailSession={checkMailSession}
      onAccount={rememberAccount}
      mailAvailable={access !== null}
      reload={reload}
      senderFooter={senderFooter}
    />
  );
}

createRoot(document.getElementById("app")!).render(<Site />);
