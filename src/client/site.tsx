import { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { Inbox } from "./client";
import {
  accessStorageKey,
  connect,
  currentAccess,
  disconnect,
  disconnectedAccessMarker,
  loadGoogleSignIn,
} from "./gmail-auth";
import { gmail } from "./gmail-web";
import { threadCache } from "./thread-cache";

declare const GOOGLE_OAUTH_CLIENT_ID: string;
const configuredId = GOOGLE_OAUTH_CLIENT_ID;

function reload() {
  window.location.reload();
}

function Site() {
  const [clientId, setClientId] = useState(
    () => configuredId || currentAccess()?.clientId || "",
  );
  const [access, setAccess] = useState(() => {
    const current = currentAccess();
    return current && (!configuredId || current.clientId === configuredId)
      ? current
      : null;
  });
  const [inboxVersion, setInboxVersion] = useState(0);
  const mailSession = useMemo(() => new AbortController(), [access]);
  const [ready, setReady] = useState(false);
  const [connecting, setConnecting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (access) return;
    void loadGoogleSignIn().then(
      () => setReady(true),
      (reason: Error) => setError(reason.message),
    );
  }, [access]);

  useEffect(() => {
    const onDisconnect = () => {
      mailSession.abort();
      setAccess(null);
    };
    function onStorage(event: StorageEvent) {
      if (
        event.storageArea !== window.localStorage ||
        (event.key !== accessStorageKey && event.key !== null) ||
        currentAccess()
      )
        return;
      onDisconnect();
      if (
        event.newValue === null ||
        event.newValue === disconnectedAccessMarker
      )
        setInboxVersion((version) => version + 1);
    }
    window.addEventListener("inbox-triage:disconnected", onDisconnect);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener("inbox-triage:disconnected", onDisconnect);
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
        disconnect();
        void threadCache.clearCachedThreads().catch(() => {});
        setInboxVersion((version) => version + 1);
      }}
    >
      Disconnect
    </button>
  ) : (
    <form
      className="gmail-connection"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!ready || connecting) return;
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
      <button className="toggle-btn" disabled={!ready || connecting}>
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
      mailAvailable={access !== null}
      reload={reload}
      senderFooter={senderFooter}
    />
  );
}

createRoot(document.getElementById("app")!).render(<Site />);
